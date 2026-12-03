// Slipstream GP — driving: one arcade model for the player and the AI.
// Cars follow the spline: state is (u along the lap, lateral offset, speed,
// steering, heading offset from the track tangent). Steering turns the car's
// heading; the heading offset makes it slide across the track. Off the road
// the car slows on the grass; the barriers clamp it. The same autopilot
// drives the AI rivals and the player's car in screenshot mode.
import { CONFIG } from './config.js';

const WHEELBASE = 2.8;

export class Driver {
  constructor(car, track, isPlayer, def) {
    this.car = car;
    this.track = track;
    this.isPlayer = isPlayer;
    this.def = def;
    this.u = 0.98;
    this.lateral = 0;
    this.speed = 0;
    this.steer = 0; // smoothed -1..1
    this.steerAngle = 0;
    this.headingOffset = 0;
    this.lap = 0; // laps completed
    this.totalProgress = 0; // lap + u, for positions
    this.passedHalf = false;
    this.prevU = 0.98;
    this.crossedLine = false; // set for one frame when the start line is crossed
    this.offTrack = false;
    this.scrape = 0; // 0..1 barrier scrape flash
    // SLIPSTREAM BOOST: meter 0..100, charges while racing, faster tucked
    // behind a rival; hold SHIFT to spend it for extra top speed.
    this.boost = 30;
    this.boosting = false;
    this.inSlip = false; // set every step by slipstreamFlags()
    // Staged smoke: a screenshot car that must leave a visible tyre-smoke
    // trail whether or not it is boosting (its speed must not change).
    this.smokeTrail = false;
    // Duel state, set every frame by the HUD from the live gap to the car
    // ahead (hud.js): true while the player sits inside the duel range.
    this.duel = false;
    // Per-driver lap times, for the results table (best lap each).
    this.bestLap = null;
    this.lapTimes = [];
    this.lapSeen = 0;
    this.lapStartT = null;
  }

  reset(u, lateral) {
    this.u = u;
    this.lateral = lateral;
    this.speed = 0;
    this.steer = 0;
    this.steerAngle = 0;
    this.headingOffset = 0;
    this.lap = 0;
    this.totalProgress = u;
    this.passedHalf = false;
    this.prevU = u;
    this.crossedLine = false;
    this.offTrack = false;
    this.scrape = 0;
    this.boost = 30;
    this.boosting = false;
    this.inSlip = false;
    this.smokeTrail = false;
    this.duel = false;
    this.bestLap = null;
    this.lapTimes = [];
    this.lapSeen = 0;
    this.lapStartT = null;
  }

  // Top-speed bonus while the boost is on: doubled on the final lap.
  boostBonus() {
    if (!this.boosting) return 0;
    return this.lap >= 2 ? CONFIG.player.boostBonusFinal : CONFIG.player.boostBonus;
  }

  // Charge the meter: base rate, doubled on lap 2 (SLIPSTREAM SURGE),
  // +25% on lap 1 (CLEAN AIR); a slipstream adds a big bonus on top.
  // Duel: the player's meter charges twice as fast while duelling the car
  // ahead (inside 15 m) — the payoff the HUD's DUEL line names.
  chargeBoost(dt) {
    const p = CONFIG.player;
    const mult = [1.25, 2.0, 1.0][Math.min(this.lap, 2)];
    let rate = p.boostCharge * mult;
    if (this.inSlip) rate += p.boostSlipBonus * mult;
    if (this.isPlayer && this.duel) rate *= CONFIG.duel.chargeMult;
    this.boost = Math.min(100, this.boost + rate * dt);
    if (this.boosting) {
      this.boost -= p.boostDrain * dt;
      if (this.boost <= 0) {
        this.boost = 0;
        this.boosting = false;
      }
    }
  }

  // --- shared step: integrate speed + steering into u / lateral -----------
  integrate(dt) {
    const track = this.track;
    const steerMax = CONFIG.player.steerMax / (1 + this.speed * 0.012);
    this.steerAngle = this.steer * steerMax;
    // Heading turns with steering; the tangent turns under the car.
    const prevHeading = track.headingAt(this.u) + this.headingOffset;
    this.headingOffset += (this.speed * Math.tan(this.steerAngle) / WHEELBASE) * dt;
    // Gentle self-centring so the car follows the circuit when unguided.
    if (Math.abs(this.steer) < 0.05) {
      this.headingOffset *= Math.exp(-0.9 * dt);
    }
    this.headingOffset = Math.max(-0.6, Math.min(0.6, this.headingOffset));
    const newHeading = track.headingAt(this.u) + this.headingOffset;
    void prevHeading;
    void newHeading;
    // Advance along the lap; lateral velocity comes from the heading offset.
    const along = this.speed * Math.cos(this.headingOffset);
    const across = this.speed * Math.sin(this.headingOffset);
    this.u = (((this.u + (along * dt) / track.length) % 1) + 1) % 1;
    this.lateral += across * dt;
    // Grass: heavy drag and a lower top speed.
    this.offTrack = Math.abs(this.lateral) > CONFIG.track.halfWidth + 0.4;
    if (this.offTrack && this.speed > CONFIG.player.offTrackTop) {
      this.speed -= (this.speed - CONFIG.player.offTrackTop) * Math.min(1, 2.2 * dt);
    }
    // Barriers: clamp and scrape speed off.
    const maxLat = CONFIG.track.barrierOffset + 0.35;
    if (Math.abs(this.lateral) > maxLat) {
      this.lateral = Math.sign(this.lateral) * maxLat;
      this.headingOffset *= 0.4;
      if (this.speed > 8) this.speed *= 1 - Math.min(0.5, 1.6 * dt);
      this.scrape = 1;
    }
    this.scrape = Math.max(0, this.scrape - dt * 2);
    // Lap counting: a start-line crossing only counts after the far side.
    if (this.prevU < 0.5 && this.u >= 0.5) this.passedHalf = true;
    if (this.prevU > 0.9 && this.u < 0.1) {
      this.crossedLine = true;
      if (this.passedHalf) {
        this.lap++;
        this.passedHalf = false;
      }
    }
    this.prevU = this.u;
    this.totalProgress = this.lap + this.u;
  }

  // --- player --------------------------------------------------------------
  updatePlayer(dt, input) {
    const p = CONFIG.player;
    const target = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    this.steer += (target - this.steer) * Math.min(1, dt * 9);
    this.boosting = input.boost && this.boost > 0;
    this.chargeBoost(dt);
    const top = p.topSpeed + this.boostBonus();
    if (input.up) {
      this.speed += p.accel * dt * Math.max(0.25, 1 - (this.speed / top) * 0.8);
      if (this.boosting) this.speed += 6 * dt;
    } else if (input.down) {
      if (this.speed > 0.5) this.speed -= p.brake * dt;
      else this.speed = Math.max(-p.reverseTop, this.speed - p.accel * 0.6 * dt);
    } else {
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 6 * dt);
    }
    if (input.handbrake) {
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 22 * dt);
      this.headingOffset += this.steer * 0.9 * dt;
    }
    // Drag + rolling resistance.
    this.speed -= this.speed * 0.06 * dt;
    if (Math.abs(this.speed) < 0.05 && !input.up && !input.down) this.speed = 0;
    this.integrate(dt);
  }

  // --- autopilot (AI rivals + the player's car in screenshot mode) --------
  updateAuto(dt, playerProgress) {
    const p = CONFIG.player;
    const track = this.track;
    // Racing line: the car's own offset plus a slow weave for variety.
    // Boss phase: the rival who owns this lap weaves harder to defend its
    // line — a real behaviour change, but lateral only, so it can never
    // move a tower gap or a finish time (along-track progress is untouched:
    // the weave's extra path is ~1e-5 of the distance travelled).
    const boss = CONFIG.bossPhases[Math.min(this.lap, 2)];
    const weave = this.def.slug === boss.slug ? 2.6 : 1.4;
    const line = this.def.aiOffset + Math.sin((this.u + this.def.skill) * Math.PI * 6) * weave;
    const lookAhead = 0.012; // ~70 m ahead
    const wantSpeed = track.targetSpeedAt(this.u + lookAhead) * this.def.skill;
    // Rubber-banding: rivals behind the player get a little faster.
    let target = wantSpeed;
    if (playerProgress !== null) {
      const gap = playerProgress - this.totalProgress;
      if (gap > 0.015) target *= 1 + CONFIG.ai.rubberBand;
      else if (gap < -0.015) target *= 1 - CONFIG.ai.rubberBand;
    }
    // Final lap: the rivals push 3% faster (lap gimmick).
    if (this.lap >= 2) target *= 1.03;
    // AI spends its boost the same way a player would: in a slipstream
    // with a charged meter.
    if (!this.boosting && this.boost > 55 && this.inSlip) this.boosting = true;
    if (this.boosting && this.boost <= 5) this.boosting = false;
    this.chargeBoost(dt);
    if (this.boosting) target += this.boostBonus();
    const top = p.topSpeed + this.boostBonus();
    if (this.speed < target) {
      this.speed += p.accel * 0.9 * dt * Math.max(0.25, 1 - (this.speed / top) * 0.8);
    } else {
      this.speed -= p.brake * 0.85 * dt;
      if (this.speed < target) this.speed = target;
    }
    this.speed -= this.speed * 0.05 * dt;
    // Steer toward the racing line: aim the heading at a point ahead.
    const desiredOffset = Math.atan2((line - this.lateral) * 0.35, 18);
    const steerTarget = Math.max(-1, Math.min(1, (desiredOffset - this.headingOffset) * 2.2));
    this.steer += (steerTarget - this.steer) * Math.min(1, dt * 6);
    this.integrate(dt);
  }
}

// Slipstream flags: a car is "in the slipstream" when another car is
// 0.5–25 m ahead of it on the same stretch of road, roughly in line.
export function slipstreamFlags(drivers) {
  for (const d of drivers) {
    d.inSlip = false;
    for (const o of drivers) {
      if (o === d) continue;
      const gap = (o.totalProgress - d.totalProgress) * d.track.length;
      if (gap > 0.5 && gap < 25 && Math.abs(o.lateral - d.lateral) < 3.5) {
        d.inSlip = true;
        break;
      }
    }
  }
}

// Pairwise bump: push overlapping cars apart laterally and trade speed.
export function resolveBumps(drivers) {
  for (let i = 0; i < drivers.length; i++) {
    for (let j = i + 1; j < drivers.length; j++) {
      const a = drivers[i];
      const b = drivers[j];
      let du = Math.abs(a.u - b.u);
      du = Math.min(du, 1 - du) * a.track.length;
      const dl = a.lateral - b.lateral;
      if (du < 4.6 && Math.abs(dl) < 2.1) {
        const push = (2.1 - Math.abs(dl)) * 0.5 + 0.12;
        const dir = dl >= 0 ? 1 : -1;
        a.lateral += dir * push;
        b.lateral -= dir * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg + (a.speed - avg) * 0.4;
        b.speed = avg + (b.speed - avg) * 0.4;
      }
    }
  }
}
