// Slipstream GP — race state: countdown, lap timing, positions, finish.
// The grid forms behind the start line; the race is CONFIG.totalLaps laps.
import { CONFIG } from './config.js';

export class Race {
  constructor(drivers, onLap, onFinish) {
    this.drivers = drivers;
    this.onLap = onLap; // (driver, lapTime) when a lap is completed
    this.onFinish = onFinish; // (results) when the player finishes
    this.state = 'menu'; // menu | countdown | racing | finished | paused
    this.prevState = 'menu';
    this.countdownT = 0;
    this.raceTime = 0;
    this.clockOffset = null; // raceTime at the player's first line crossing
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.lastLap = null;
    this.playerLapSeen = 0;
    this.results = null;
    // Sector splits (S1/S2/S3 by lap distance): the last completed lap's
    // splits and the best split per sector. _sectorStartT is the raceTime
    // the current sector started; _curSplits holds the current lap's
    // finished sectors.
    this.bestSectors = [null, null, null];
    this.lastSectors = null;
    this._sectorIdx = 0;
    this._sectorStartT = null;
    this._curSplits = [null, null, null];
    // Slipstream chain: how many duel engagements this race — every time
    // the player tucks inside the 15 m duel range behind the car ahead,
    // the chain grows by one. Counted on the rising edge of the duel flag
    // (hud.js calls noteDuel every frame), so one long duel counts once
    // and the number can never disagree with the duel line above it.
    this.chain = 0;
    this._prevDuel = false;
  }

  // Count a duel engagement on the rising edge of the duel flag.
  noteDuel(duelNow) {
    if (duelNow && !this._prevDuel) this.chain++;
    this._prevDuel = duelNow;
  }

  // The time the HUD, the banner and the results table all show: the clock
  // starts at the first line crossing, so it is exactly the sum of the lap
  // times and can never disagree with them.
  displayTime() {
    return this.raceTime - (this.clockOffset ?? 0);
  }

  // The sector (1-3) the player is in right now, from lap position.
  currentSector() {
    const p = this.player();
    if (!p) return 1;
    return Math.min(3, Math.floor(p.u * 3) + 1);
  }

  // Seconds spent in the current sector so far.
  sectorElapsed() {
    if (this._sectorStartT === null) return this.displayTime();
    return Math.max(0, this.raceTime - this._sectorStartT);
  }

  player() {
    return this.drivers.find((d) => d.isPlayer);
  }

  start() {
    // Grid: four cars, staggered like a real grid — each row sits a
    // car-length behind the one ahead, so no two cars start abreast.
    // The player is last, so there is a field to fight.
    const slots = [
      { u: 0.9965, lateral: -2.6 },
      { u: 0.994, lateral: 2.6 },
      { u: 0.9925, lateral: -2.6 },
      { u: 0.991, lateral: 2.6 }, // player: clearly last on the grid
    ];
    const order = [...this.drivers.filter((d) => !d.isPlayer), this.player()];
    order.forEach((d, i) => d.reset(slots[i].u, slots[i].lateral));
    this.state = 'countdown';
    this.countdownT = 3.6;
    this.raceTime = 0;
    this.clockOffset = null;
    this.lapStart = 0;
    this.lapStartSet = false;
    this.lapTimes = [];
    this.bestLap = null;
    this.lastLap = null;
    this.playerLapSeen = 0;
    this.results = null;
    this.bestSectors = [null, null, null];
    this.lastSectors = null;
    this._sectorIdx = 0;
    this._sectorStartT = null;
    this._curSplits = [null, null, null];
    this.chain = 0;
    this._prevDuel = false;
  }

  positions() {
    return [...this.drivers]
      .sort((a, b) => b.totalProgress - a.totalProgress)
      .map((d, i) => ({ driver: d, pos: i + 1 }));
  }

  playerPosition() {
    return this.positions().find((p) => p.driver.isPlayer).pos;
  }

  update(dt) {
    if (this.state === 'countdown') {
      this.countdownT -= dt;
      if (this.countdownT <= 0) this.state = 'racing';
      return;
    }
    if (this.state !== 'racing') return;
    this.raceTime += dt;
    const player = this.player();
    // Every driver gets a lap clock of their own, starting at their first
    // line crossing — the results table's best laps read these.
    for (const d of this.drivers) {
      if (d.lapStartT === null && d.crossedLine) d.lapStartT = this.raceTime;
      if (d.lap > d.lapSeen) {
        const lt = this.raceTime - (d.lapStartT ?? this.raceTime);
        d.lapSeen = d.lap;
        d.lapStartT = this.raceTime;
        d.lapTimes.push(lt);
        if (d.bestLap === null || lt < d.bestLap) d.bestLap = lt;
      }
      d.crossedLine = false;
    }
    // The race clock starts when the player first crosses the line, so the
    // displayed time is exactly the sum of the player's lap times.
    if (!this.lapStartSet && player.lapStartT !== null) {
      this.clockOffset = player.lapStartT;
      this.lapStart = player.lapStartT;
      this.lapStartSet = true;
    }
    if (player.lap > this.playerLapSeen) {
      const lapTime = this.raceTime - this.lapStart;
      this.playerLapSeen = player.lap;
      this.lapStart = this.raceTime;
      this.lastLap = lapTime;
      this.lapTimes.push(lapTime);
      if (this.bestLap === null || lapTime < this.bestLap) this.bestLap = lapTime;
      // The final sector ends at the line: close the lap's splits and
      // keep the best split per sector.
      if (this._sectorStartT !== null) {
        const s3 = this.raceTime - this._sectorStartT;
        if (s3 > 0) this._curSplits[2] = s3;
      }
      this.lastSectors = [...this._curSplits];
      for (let s = 0; s < 3; s++) {
        const v = this._curSplits[s];
        if (v !== null && (this.bestSectors[s] === null || v < this.bestSectors[s])) {
          this.bestSectors[s] = v;
        }
      }
      this._curSplits = [null, null, null];
      this._sectorIdx = 0;
      this._sectorStartT = this.raceTime;
      if (this.onLap) this.onLap(player, lapTime);
    }
    // Mid-lap sector crossings: a split is the time since the sector
    // started. Staged shot values can make a split negative; never record
    // one — a missing split reads as a dash, a negative one as a bug.
    if (this.state === 'racing' && this.lapStartSet) {
      const idx = Math.min(2, Math.floor(player.u * 3));
      if (this._sectorStartT === null) {
        this._sectorStartT = this.raceTime;
        this._sectorIdx = idx;
      } else if (idx > this._sectorIdx) {
        const split = this.raceTime - this._sectorStartT;
        if (split > 0) this._curSplits[this._sectorIdx] = split;
        this._sectorStartT = this.raceTime;
        this._sectorIdx = idx;
      }
    }
    if (player.lap >= CONFIG.totalLaps) {
      this.state = 'finished';
      const order = this.positions();
      const leader = order[0].driver;
      // Slipstream Cup standings: points scored from THIS race's result
      // (25/18/15/12 for P1-P4), so the cup table is computed, never
      // invented. Medals are earned from real race data only: the win,
      // the fastest best lap of the race, and a sector sweep (all three
      // best sectors adding up to the best lap — i.e. one perfect lap).
      const cupPoints = CONFIG.cup.points;
      const allBest = order.map((p) => p.driver.bestLap).filter((v) => v !== null);
      const fastestLap = allBest.length ? Math.min(...allBest) : null;
      const sectorSum =
        this.bestSectors[0] !== null
          ? this.bestSectors[0] + this.bestSectors[1] + this.bestSectors[2]
          : null;
      const playerPos = order.find((p) => p.driver.isPlayer).pos;
      const medals = [];
      if (playerPos === 1) medals.push({ kind: 'win', value: null });
      if (this.bestLap !== null && fastestLap !== null && this.bestLap <= fastestLap + 1e-6) {
        medals.push({ kind: 'fastest', value: this.bestLap });
      }
      if (
        sectorSum !== null &&
        this.bestLap !== null &&
        Math.abs(sectorSum - this.bestLap) < 0.001
      ) {
        medals.push({ kind: 'sweep', value: sectorSum });
      }
      this.results = {
        position: playerPos,
        totalTime: this.displayTime(),
        bestLap: this.bestLap,
        laps: this.lapTimes.slice(),
        bestSectors: this.bestSectors.slice(),
        cupTable: order.map((p) => ({
          name: p.driver.def.name,
          number: p.driver.def.number,
          color: p.driver.def.color,
          pos: p.pos,
          points: cupPoints[p.pos - 1] ?? 0,
        })),
        medals,
        // Standings table: the leader shows the total time, everyone else
        // shows the gap in seconds — the same formula as the live tower
        // (leader distance / leader speed), so the two can never disagree.
        table: order.map((p) => ({
          name: p.driver.def.name,
          number: p.driver.def.number,
          color: p.driver.def.color,
          pos: p.pos,
          bestLap: p.driver.bestLap,
          gap:
            p.driver === leader
              ? null
              : ((leader.totalProgress - p.driver.totalProgress) * p.driver.track.length) /
                Math.max(leader.speed, 5),
        })),
      };
      if (this.onFinish) this.onFinish(this.results);
    }
  }

  pause() {
    if (this.state === 'racing' || this.state === 'countdown') {
      this.prevState = this.state;
      this.state = 'paused';
    }
  }

  resume() {
    if (this.state === 'paused') this.state = this.prevState;
  }
}
