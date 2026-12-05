
const NOTE_NAMES = ['G', 'A', 'H'];
const A4_HZ = 440;
const NOMINAL = Object.freeze([79, 81, 83].map(midi => A4_HZ * 2 ** ((midi - 69) / 12)));
// Relative likelihood of an unexplained spectral peak. Pitch distances in
// cents shape smooth likelihoods, never a pass/fail tuning band.
const UNKNOWN_SUPPORT = 0.16;
const bell = distance => Math.exp(-0.5 * distance * distance);
const HOLD_POWER_RATIO = 10 ** (-8 / 10);
const DEFAULT_ONSET_POWER = 10 ** (-62 / 10);
const QUIET_ONSET_POWER = 10 ** (-72 / 10);
const RELEASE_MS = 65;
const LOCK_RESPONSE_MS = 140;
const QUIET = Object.freeze({level:0, hz:null, noteHz:null, lockCents:null, sustained:false});
const centsApart = (a, b) => 1200 * Math.log2(a / b);

class Piccolo {
  constructor(rate) {
    this.rate = rate;
    this.size = Math.round(rate * 0.080);
    this.window = new Float64Array(this.size);
    this.signal = new Float64Array(this.size);
    let sum = 0;
    for (let i = 0; i < this.size; i++) {
      const t = 2 * Math.PI * i / (this.size - 1);
      const w = 0.35875 - 0.48829 * Math.cos(t) + 0.14128 * Math.cos(2*t) - 0.01168 * Math.cos(3*t);
      this.window[i] = w;
      sum += w;
    }
    this.scale = (2 / sum) ** 2;
    this.base = 650;
    this.step = 4;
    this.coeffs = Float64Array.from({length: 125}, (_, i) =>
      2 * Math.cos(2 * Math.PI * (this.base + i * this.step) / rate));
    this.power = new Float64Array(this.coeffs.length);
    this.onsetFloors = new Float64Array(this.power.length).fill(DEFAULT_ONSET_POWER);
    this.noiseSamples = null;
    this.profiles = NOMINAL.map(() => ({center:0, variance:55**2, count:0}));
    this.reset();
  }

  reset() {
    this.observations = NOMINAL.map(() => null);
    this.learning = [null, null, null];
    this.since = [null, null, null];
    this.prevHz = [null, null, null];
    this.lastTime = null;
    this.lastValid = [-Infinity, -Infinity, -Infinity];
    this.accepted = [null, null, null];
  }

  beginNoiseMeasurement() {
    this.noiseSamples = [];
    this.lastNoiseSample = null;
    // Track even soft notes during the count so a held note is not a new puff at GO.
    this.onsetFloors.fill(QUIET_ONSET_POWER);
  }

  finishNoiseMeasurement() {
    const samples = this.noiseSamples;
    if (!samples) return NOMINAL.map(() => false);
    this.noiseSamples = null;
    this.onsetFloors.fill(DEFAULT_ONSET_POWER);
    if (samples.length >= 6) {
      // Separate 80 ms windows; use the quiet third to ignore brief claps or notes.
      // A noisy frequency should not raise the threshold for the other players.
      const rank = Math.floor((samples.length - 1) / 3);
      for (let k = 0; k < this.power.length; k++) {
        const values = samples.map(p => p[k]).sort((a,b) => a-b);
        this.onsetFloors[k] = Math.max(QUIET_ONSET_POWER, 16 * values[rank]);
      }
    }
    // Exclude the measured background when latching notes across the start line.
    // Include a genuine tone even if its onset is still awaiting confirmation.
    const alreadySounding = this.since.map((start, i) => {
      const tone = this.observations[i] || this.accepted[i];
      if (start === null || !tone) return false;
      const bin = Math.round((tone.hz - this.base) / this.step);
      return tone.power >= this.onsetFloors[bin];
    });
    this.reset();
    return alreadySounding;
  }

  binPower(c) {
    let a = 0, b = 0;
    for (let i = 0; i < this.signal.length; i++) {
      const s = this.signal[i] + c * a - b;
      b = a;
      a = s;
    }
    return Math.max(0, a*a + b*b - c*a*b) * this.scale;
  }

  powerAt(hz) {
    return this.binPower(2 * Math.cos(2 * Math.PI * hz / this.rate));
  }

  hasSecondHarmonic(hz, minimum) {
    const center = 2 * hz;
    const power = this.powerAt(center);
    return power >= minimum && power >= 16 * Math.max(this.powerAt(center - 36), this.powerAt(center + 36));
  }

  scorePeak(peak, now) {
    const nominalScores = [];
    const scores = NOMINAL.map((nominal, i) => {
      const cents = centsApart(peak.hz, nominal);
      const profile = this.profiles[i];
      const reference = bell(cents / 55);
      nominalScores.push(reference);
      const learnedWeight = Math.min(0.78, profile.count / (profile.count + 1.5));
      const spread = Math.max(38, Math.sqrt(profile.variance + 24**2));
      let support = (1 - learnedWeight) * reference
        + learnedWeight * bell((cents - profile.center) / spread);
      const previous = this.accepted[i];
      const age = now - this.lastValid[i];
      if (previous && age <= RELEASE_MS) {
        const step = centsApart(peak.hz, previous.hz);
        if (peak.sustained && Math.abs(step) > 35) return -Infinity;
        // Follow a smooth bend. The nominal prior still favours a clean
        // change to the next fingering over following one track indefinitely.
        support += 2.4 * bell(step / 32) * bell(cents / 120) * Math.exp(-age / 100);
      } else if (peak.sustained) {
        return -Infinity;
      }
      return Math.log(support / UNKNOWN_SUPPORT);
    });
    peak.nominalScores = nominalScores;
    peak.scores = scores;
  }

  assign(peaks, forbiddenPeak = null, forbiddenNote = -1) {
    // Eight masks cover silence and every subset of G, A and H. Each
    // resolved peak may explain at most one note; skipping it costs nothing.
    let states = [{score:0, notes:[null,null,null]}];
    for (const peak of peaks) {
      const next = states.slice();
      for (let mask = 0; mask < states.length; mask++) {
        const state = states[mask];
        if (!state) continue;
        for (let i = 0; i < NOMINAL.length; i++) {
          const bit = 1 << i;
          if ((mask & bit) || (peak === forbiddenPeak && i === forbiddenNote)) continue;
          const weight = peak.scores[i];
          if (weight <= 0) continue;
          const score = state.score + weight;
          if (next[mask | bit] && next[mask | bit].score >= score) continue;
          const notes = state.notes.slice();
          notes[i] = peak;
          next[mask | bit] = {score, notes};
        }
      }
      states = next;
    }
    return states.reduce((best,state) => state && state.score > best.score ? state : best);
  }

  learn(i, peak, margin, now) {
    // Require independent evidence for the label, even if continuity or a
    // learned centre strongly supports it. A single held note gets one vote.
    let sample = this.learning[i];
    if (sample?.committed) return;
    const competing = Math.max(UNKNOWN_SUPPORT, ...peak.nominalScores.filter((_, n) => n !== i));
    if (peak.sustained || margin < 0.85 || peak.nominalScores[i] < 2 * competing) {
      this.learning[i] = null;
      return;
    }
    const cents = centsApart(peak.hz, NOMINAL[i]);
    if (!sample || Math.abs(cents - sample.mean) > 15 || now - sample.last > 65) {
      this.learning[i] = {start:now, last:now, mean:cents, frames:1, committed:false};
      return;
    }
    sample.last = now;
    sample.frames++;
    sample.mean += (cents - sample.mean) / sample.frames;
    if (now - sample.start < 160) return;
    const profile = this.profiles[i];
    const gain = 1 / (2 + Math.min(profile.count, 10));
    const delta = sample.mean - profile.center;
    profile.center += gain * delta;
    profile.variance = (1 - gain) * (profile.variance + gain * delta**2);
    profile.count++;
    sample.committed = true;
  }

  process(input, now) {
    if (this.lastTime !== null && (now < this.lastTime || now - this.lastTime > 140)) this.reset();
    this.lastTime = now;
    const start = input.length - this.size;
    const signal = this.signal;
    let inputPower = 0;
    for (let i = 0; i < this.size; i++) {
      const x = input[start + i];
      inputPower += x * x;
      signal[i] = x * this.window[i];
    }
    const p = this.power;
    for (let k = 0; k < p.length; k++) {
      p[k] = this.binPower(this.coeffs[k]);
    }
    // Require a resolved peak above both shoulders and above broadband input.
    // Energy at the edge of a neighbouring note's band never drives a meter.
    if (this.noiseSamples) {
      if (this.lastNoiseSample === null) this.lastNoiseSample = now;
      if (now - this.lastNoiseSample >= 80) {
        this.noiseSamples.push(p.slice());
        this.lastNoiseSample = now;
      }
    }
    const broadPower = (inputPower / this.size) * 2 * 10 ** (-34 / 10);
    this.observations.fill(null);
    const observe = (index, hz, power, reason) => {
      if (!this.observations[index] || this.observations[index].power <= power) {
        this.observations[index] = {hz, power, reason};
      }
    };
    const candidates = [];
    const shoulder = 9;
    for (let k = shoulder; k < p.length - shoulder; k++) {
      const startPower = Math.max(this.onsetFloors[k], broadPower);
      const holdPower = startPower * HOLD_POWER_RATIO;
      const tracePower = Math.max(this.onsetFloors[k] * HOLD_POWER_RATIO, holdPower * 0.1);
      if (p[k] < tracePower || p[k] <= p[k-1] || p[k] < p[k+1]) continue;
      const l = Math.log(p[k-1] || 1e-30), m = Math.log(p[k]), r = Math.log(p[k+1] || 1e-30);
      const offset = (l - r) / (2 * (l - 2*m + r));
      let hz = this.base + (k + offset) * this.step;
      // The grid locates peaks and valleys. Measure each candidate at its
      // continuous peak frequency for level, onset, sustain and tuning.
      const step = 0.25;
      const left = this.powerAt(hz - step), mid = this.powerAt(hz), right = this.powerAt(hz + step);
      const curvature = left - 2*mid + right;
      if (curvature < 0) hz += step * Math.max(-1, Math.min(1, (left - right) / (2 * curvature)));
      const power = this.powerAt(hz);
      const offsets = NOMINAL.map(nominal => Math.abs(centsApart(hz, nominal)));
      const index = offsets.indexOf(Math.min(...offsets));
      const tracking = this.accepted.some((note, i) => note && now - this.lastValid[i] <= RELEASE_MS
        && Math.abs(centsApart(hz, note.hz)) <= 35);
      const sustained = power < startPower;
      if (sustained && !tracking) {
        observe(index,hz,power,'Alle aloitustason');
        continue;
      }
      if (power < holdPower) {
        if (this.accepted.filter(Boolean).length < 2 ||
            !this.hasSecondHarmonic(hz, Math.max(startPower, 4 * power))) {
          observe(index,hz,power,'Alle ylläpitotason');
          continue;
        }
      }
      candidates.push({index, bin:k, hz, power, sustained});
    }

    // A close neighbour can land on the sample normally used as a shoulder.
    // In that direction test the valley between the two distinct maxima.
    const resolved = [];
    for (let n = 0; n < candidates.length; n++) {
      const current = candidates[n];
      const clearSide = direction => {
        if (current.power >= 25 * p[current.bin + direction * shoulder]) return true;
        const other = candidates[n + direction];
        if (!other) return false;
        if (Math.abs(other.bin - current.bin) > 3 * shoulder) return false;
        let valley = Infinity;
        for (let k = current.bin + direction; k !== other.bin; k += direction) {
          valley = Math.min(valley, p[k]);
        }
        return Math.min(current.power, other.power) >= 6.31 * valley;
      };
      if (!clearSide(-1) || !clearSide(1)) {
        observe(current.index,current.hz,current.power,'Huippu ei erotu');
        continue;
      }
      this.scorePeak(current, now);
      resolved.push(current);
    }

    const best = this.assign(resolved);
    const margins = best.notes.map((peak,i) => peak
      ? best.score - this.assign(resolved,peak,i).score : 0);
    const winners = best.notes.map((peak,i) => margins[i] >= 0.50 ? peak : null);
    const newAttack = winners.some((peak,i) => peak && !this.accepted[i]);
    for (const peak of resolved) {
      if (!winners.includes(peak)) observe(peak.index,peak.hz,peak.power,'Sävel epävarma');
    }
    return winners.map((peak, i) => {
      if (!peak) {
        const previous = this.accepted[i];
        // Never hold a second label for a peak now assigned elsewhere.
        const reused = previous && winners.some(other => other
          && Math.abs(centsApart(other.hz, previous.hz)) < 45);
        if (!reused && previous && now - this.lastValid[i] <= RELEASE_MS) {
          // A legato change can fit inside the release time. If the old
          // fundamental has vanished at a new attack, end its meter now.
          const bin = Math.round((previous.hz - this.base) / this.step);
          const holdPower = Math.max(this.onsetFloors[bin], broadPower) * HOLD_POWER_RATIO;
          if (!newAttack || this.powerAt(previous.hz) >= Math.max(holdPower, previous.power * 0.012)) return previous;
        }
        this.accepted[i] = this.learning[i] = null;
        this.since[i] = this.prevHz[i] = null;
        return QUIET;
      }
      const fresh = this.since[i] === null ||
        (!this.accepted[i] && Math.abs(centsApart(peak.hz, this.prevHz[i])) > 40);
      if (fresh) {
        this.since[i] = now;
        this.learning[i] = null;
      }
      this.prevHz[i] = peak.hz;
      this.observations[i] = {hz:peak.hz, power:peak.power, reason:'Odottaa vahvistusta'};
      const confirmationMs = margins[i] >= 1.35 ? 18 : 40;
      if (!this.accepted[i] && now - this.since[i] < confirmationMs) return QUIET;
      if (!this.noiseSamples) this.learn(i, peak, margins[i], now);
      this.observations[i].reason = 'Hyväksytty';
      const db = 10 * Math.log10(peak.power);
      const measured = centsApart(peak.hz, NOMINAL[i]);
      let lockCents = measured;
      const prior = this.accepted[i]?.lockCents;
      if (Number.isFinite(prior)) {
        const elapsed = now - this.lastValid[i];
        const response = peak.sustained ? 2 * LOCK_RESPONSE_MS : LOCK_RESPONSE_MS;
        lockCents = prior + (measured - prior) * -Math.expm1(-elapsed / response);
      }
      this.lastValid[i] = now;
      this.accepted[i] = {
        level:Math.max(1, Math.min(100, Math.round(100 * (db + 63) / 57))),
        hz:peak.hz, power:peak.power, noteHz:NOMINAL[i], cents:measured, lockCents, sustained:peak.sustained
      };
      return this.accepted[i];
    });
  }
}

