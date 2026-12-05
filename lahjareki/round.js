'use strict';

// Piccolo reports which notes are sounding. A command needs a new onset on the
// individual note. A short gap in one player's tone must not issue a second command.
class PuffDetector {
  constructor(requireSilence = false) {
    this.held = Array(3).fill(requireSilence);
    this.quietSince = Array(3).fill(null);
  }
  read(levels, nowMs) {
    return levels.map((active, i) => {
      if (!active) {
        if (this.quietSince[i] === null) this.quietSince[i] = nowMs;
        if (nowMs - this.quietSince[i] >= 100) this.held[i] = false;
        return false;
      }
      const onset = !this.held[i];
      this.held[i] = true;
      this.quietSince[i] = null;
      return onset;
    });
  }
}

class GiftRound {
  static flightTime = .6;
  static giftAt(slot) {
    return (slot + Math.floor(slot / 4)) % 4;
  }
  constructor(seconds, target) {
    this.remaining = seconds;
    this.target = target;
    this.cargo = [];
    this.flights = [];
    this.result = null;
    this.elves = [0, 1, 2].map(id => ({
      id, distance:0, state:'home', walk:0, wait:0, returnFrom:1,
      stackSlot:null, gift:null, moving:false
    }));
  }
  get freeSlots() {
    const carriers = this.elves.filter(elf => elf.state === 'out').length;
    return this.target - this.cargo.length - this.flights.length - carriers;
  }
  waitingAtWorkshop(elf) {
    return (elf.state === 'home' || elf.state === 'pickup') && this.freeSlots === 0;
  }
  canThrow(elf) {
    return elf.state === 'out' && elf.distance >= .60;
  }
  advance(elapsed, puffs) {
    if (this.result || elapsed <= 0) return [];
    const dt = Math.min(elapsed, this.remaining);
    const landed = [];
    // Flights take equally long and land in launch order. Their cargo slots
    // are reserved from dispatch at the workshop until the parcel lands.
    for (const flight of this.flights) flight.age += dt;
    while (this.flights.length && this.flights[0].age >= GiftRound.flightTime) {
      const flight = this.flights.shift();
      this.cargo.push(flight.gift);
      landed.push(flight.slot);
      if (this.cargo.length === this.target) {
        this.remaining = Math.max(0, this.remaining - dt + flight.age - GiftRound.flightTime);
        this.result = 'won';
        return landed;
      }
    }
    this.remaining = Math.max(0, this.remaining - dt);
    if (this.remaining === 0) { this.result = 'time'; return landed; }

    for (const elf of this.elves) {
      elf.moving = false;
      const puff = puffs[elf.id];
      if (elf.state === 'home') {
        if (!puff) continue;
        const remaining = this.freeSlots;
        if (remaining === 0) continue;
        elf.stackSlot = remaining - 1;
        elf.gift = GiftRound.giftAt(elf.stackSlot);
        elf.state = 'out';
      } else if (puff && this.canThrow(elf)) {
        this.flights.push({
          id:elf.id, gift:elf.gift, distance:elf.distance, age:0,
          slot:this.cargo.length + this.flights.length
        });
        elf.returnFrom = elf.distance;
        elf.state = 'drop';
        elf.wait = .18;
        continue;
      }

      if (elf.state === 'out') {
        elf.moving = elf.distance < 1;
        if (elf.moving) {
          elf.walk += dt * 10;
          elf.distance = Math.min(1, elf.distance + dt / 5.4);
        }
      } else if (elf.state === 'back') {
        elf.moving = true;
        elf.walk += dt * 14;
        elf.distance = Math.max(0, elf.distance - dt / 2.85);
        if (elf.distance === 0) { elf.state = 'pickup'; elf.wait = .30; }
      } else {
        elf.wait -= dt;
        if (elf.wait <= 0) {
          if (elf.state === 'drop') elf.state = 'back';
          else { elf.stackSlot = null; elf.gift = null; elf.state = 'home'; }
        }
      }
    }
    return landed;
  }
}
