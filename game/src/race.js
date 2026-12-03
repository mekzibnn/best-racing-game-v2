// Apex Street GP 2 — race state: countdown, lap timing, positions, finish.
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
  }

  // The time the HUD, the banner and the results table all show: the clock
  // starts at the first line crossing, so it is exactly the sum of the lap
  // times and can never disagree with them.
  displayTime() {
    return this.raceTime - (this.clockOffset ?? 0);
  }

  player() {
    return this.drivers.find((d) => d.isPlayer);
  }

  start() {
    // Grid: four cars, two rows, player last so there is a field to fight.
    const slots = [
      { u: 0.9965, lateral: -2.6 },
      { u: 0.9965, lateral: 2.6 },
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
      if (this.onLap) this.onLap(player, lapTime);
    }
    if (player.lap >= CONFIG.totalLaps) {
      this.state = 'finished';
      const order = this.positions();
      const leader = order[0].driver;
      this.results = {
        position: order.find((p) => p.driver.isPlayer).pos,
        totalTime: this.displayTime(),
        bestLap: this.bestLap,
        laps: this.lapTimes.slice(),
        // Standings table: the leader shows the total time, everyone else
        // shows the gap in seconds, from live track distance and speed.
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
                Math.max(p.driver.speed, 5),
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
