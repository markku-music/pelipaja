/* Huiluotto · 32 yksikköä neljäsosassa, kuten Pikakirjoittimen nuottimallissa. */
(function (global) {
  "use strict";
  const M = global.PikakirjoitinScoreModel;
  function meter(score) {
    const [n, d] = score.time;
    const compound = d === 8 && n >= 6;
    const full = n * 128 / d;
    const beat = compound ? 48 : 128 / d;
    const { capacity, offset } = M.positionBeforeIndex(score, score.notes.length);
    return { beat, full, beats: full / beat, remaining: capacity - offset,
      label: n + "/" + d, unit: compound ? "3/8" : "1/" + d };
  }

  // Store runs of pitch evidence, never the microphone samples. A stable transition
  // uses the first accepted block, not the end of Resonator's confirmation window.
  class Capture {
    constructor() {
      this.runs = [];
      this.hits = [];
      this.current = null;
      this.quiet = false;
    }
    input(ms, detail, displayed) {
      if (!detail.accepted) return;
      const midi = Number(detail.action);
      if (!Number.isInteger(midi) || midi < 59 || midi > 95) return;
      let r = this.current;
      if (!r || r.midi !== midi || ms - r.end > 27 || this.quiet) {
        r = { midi, start: ms - detail.blockMs, end: ms, evidence: 0,
          quiet: this.quiet, confirmed: false };
        this.runs.push(r);
        this.current = r;
      }
      this.quiet = false;
      r.end = ms;
      r.evidence += detail.blockMs;
      if (Number(displayed) === midi) r.confirmed = true;
    }
    silence() { this.quiet = true; }
    reattack(ms, midi) { this.hits.push({ ms, midi }); }
  }

  function quantize(take, opts) {
    const { step, beatMs, beat, shift, keepEnd } = opts;
    const tick = beatMs * step / beat;
    const min = Math.max(22, Math.min(42, tick * .32));
    const notes = [];
    let silent = false;
    for (const part of take.runs) {
      silent = silent || part.quiet;
      if (!part.confirmed || part.evidence < Math.min(14, min * .5)) continue;
      const p = notes[notes.length - 1];
      const gap = p ? part.start - p.end : Infinity;
      // Brief drops in periodicity during vibrato aren't new attacks.
      if (p && p.midi === part.midi && gap < (silent ? Math.min(62, tick * .39) : Math.min(112, tick * .62))) {
        p.end = part.end;
        p.evidence += part.evidence;
      } else {
        notes.push({ ...part });
      }
      silent = false;
    }
    const clean = [];
    let hitIndex = 0;
    for (const n of notes) {
      if (n.evidence < min || n.end - shift <= min * .45 || n.start < shift - Math.max(140, tick * .55)) continue;
      let start = n.start;
      while (hitIndex < take.hits.length && take.hits[hitIndex].ms < n.end) {
        const hit = take.hits[hitIndex++];
        const margin = Math.max(min, tick * .42);
        if (hit.midi === n.midi && hit.ms - start >= margin && n.end - hit.ms >= margin) {
          clean.push({ midi:n.midi, start, end:hit.ms });
          start = hit.ms;
        }
      }
      clean.push({ midi:n.midi, start, end:n.end });
    }
    // Snap to a common clock rather than rounding each length separately.
    const snap = ms => Math.max(0, Math.round((ms - shift) / tick));
    const slots = [];
    for (const n of clean) {
      const start = snap(n.start);
      const last = slots[slots.length - 1];
      if (last && last.at === start) {
        if (last.end - last.start >= n.end - n.start) continue;
        slots.pop();
      }
      slots.push({ ...n, at:start });
    }
    const result = [];
    let cursor = 0;
    function emit(midi, until) {
      if (until <= cursor) return;
      result.push({midi, units:(until - cursor) * step});
      cursor = until;
    }
    slots.forEach((n, i) => {
      const next = slots[i + 1];
      emit(null, n.at);
      let stop = Math.max(n.at + 1, snap(n.end));
      if (next) {
        if (next.start - n.end < tick * .70) stop = next.at;
        stop = Math.min(stop, next.at);
      }
      emit(n.midi, stop);
    });
    if (keepEnd && slots.length) emit(null, snap(take.end));
    return result;
  }

  const values = ["whole","half","quarter","eighth","sixteenth","thirty-second","sixty-fourth","one-hundred-twenty-eighth"]
    .flatMap(duration => [0,1].map(dots => ({duration,dots,units:M.durationUnits(duration,dots)})))
    .filter(x => Number.isInteger(x.units)).sort((a,b) => b.units - a.units);

  function append(score, events, transpose) {
    const m = meter(score);
    let left = m.remaining;
    for (const e of events) {
      let units = e.units, previous = null;
      const rest = e.midi === null;
      const pitch = rest ? null : M.spellMidiForKey(e.midi - transpose, score.key);
      while (units > 0) {
        const offset = m.full - left;
        const inBeat = offset % m.beat;
        const wholeRest = rest && left === m.full && units >= m.full;
        let limit = Math.min(left, units);
        if (inBeat && (rest || limit > m.beat)) limit = Math.min(limit, m.beat - inBeat);
        if (rest && !inBeat && limit > m.beat && limit % m.beat) limit -= limit % m.beat;
        const piece = wholeRest ? {duration:"whole", dots:0, units:m.full}
          : values.find(x => x.units <= limit && (!rest || !x.dots || x.units === m.beat || x.units === m.beat * 2));
        if (!piece) throw new Error("Invalid duration");
        const item = rest ? M.addRest(score, {...piece, measureRest:wholeRest})
          : M.addNote(score, {...piece, pitch});
        if (previous && !rest) M.addTie(score, previous.id, item.id);
        previous = item;
        units -= piece.units;
        left -= piece.units;
        if (left === 0) left = m.full;
      }
    }
  }

  function preview(score, events, transpose) {
    const m = meter(score);
    const temp = M.createScore({time:score.time, timeSymbol:score.timeSymbol, key:score.key, clef:score.clef,
      pickupDuration:m.remaining < m.full ? m.remaining / 4 : 0});
    append(temp, events, transpose);
    return temp;
  }
  global.PikakirjoitinFluteScore = { meter, Capture, quantize, append, preview };
})(window);
