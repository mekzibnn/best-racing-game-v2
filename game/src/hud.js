// Slipstream GP — the HUD: lap, position, speed, times, messages and a
// live track map drawn from the active track's centreline. Also the
// SLIPSTREAM BOOST meter, the live standings with gaps, the per-lap
// gimmick line, and the speed-lines effect that makes velocity visible.
import { CONFIG } from './config.js';

export function formatTime(s) {
  if (s === null || s === undefined || !isFinite(s)) return '--:--.---';
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(3).padStart(6, '0')}`;
}

const POS_WORD = ['1st', '2nd', '3rd', '4th'];

export class Hud {
  constructor() {
    this.el = (id) => document.getElementById(id);
    this.lapEl = this.el('hud-lap');
    this.posEl = this.el('hud-pos');
    this.trackEl = this.el('hud-track');
    this.gimmickEl = this.el('hud-gimmick');
    this.bossEl = this.el('hud-boss');
    this.cornerEl = this.el('hud-corner');
    this.tipEl = this.el('hud-tip');
    this.gapEl = this.el('hud-gap');
    this.sectorsEl = this.el('hud-sectors');
    this.standingsEl = this.el('hud-standings');
    this.timeEl = this.el('hud-time');
    this.speedEl = this.el('hud-speed');
    this.camEl = this.el('hud-cam');
    this.lastEl = this.el('hud-last');
    this.bestEl = this.el('hud-best');
    this.msgEl = this.el('hud-msg');
    this.countEl = this.el('hud-countdown');
    this.map = this.el('hud-map');
    this.mapCtx = this.map.getContext('2d');
    this.boostFill = this.el('hud-boost-fill');
    this.boostNum = this.el('hud-boost-num');
    this.boostState = this.el('hud-boost-state');
    this.chainEl = this.el('hud-boost-chain');
    this.fx = this.el('speedfx');
    this.fxCtx = this.fx ? this.fx.getContext('2d') : null;
    this.resizeFx();
    // Fixed streak positions for the motion-blur effect: golden-ratio
    // fractions of the frame, so the pattern never repeats visibly and
    // never changes between runs.
    this.streaks = [];
    for (let i = 0; i < 44; i++) {
      this.streaks.push({
        x: (i * 0.618034) % 1,
        y: (i * 0.381966 + 0.07) % 1,
        len: ((i * 0.271) % 1) * 0.7 + 0.3,
      });
    }
    this.centreline = null;
    this.mapBounds = null;
    this.msgTimer = 0;
  }

  resizeFx() {
    if (!this.fx) return;
    this.fx.width = window.innerWidth;
    this.fx.height = window.innerHeight;
  }

  setTrack(track) {
    this.centreline = track.points;
    this.trackEl.textContent = track.displayName;
    this.corners = track.corners || [];
    this.trackLength = track.length;
    this.trackObj = track;
    const xs = this.centreline.map((p) => p[0]);
    const zs = this.centreline.map((p) => p[1]);
    this.mapBounds = {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs),
    };
  }

  mapXY(x, z) {
    const b = this.mapBounds;
    const w = this.map.width - 16;
    const h = this.map.height - 16;
    const sx = w / (b.maxX - b.minX);
    const sz = h / (b.maxZ - b.minZ);
    const s = Math.min(sx, sz);
    const ox = 8 + (w - (b.maxX - b.minX) * s) / 2;
    const oy = 8 + (h - (b.maxZ - b.minZ) * s) / 2;
    return [ox + (x - b.minX) * s, oy + (z - b.minZ) * s];
  }

  drawMap(drivers) {
    if (!this.centreline) return;
    const ctx = this.mapCtx;
    const W = this.map.width;
    const H = this.map.height;
    ctx.clearRect(0, 0, W, H);
    ctx.beginPath();
    this.centreline.forEach((p, i) => {
      const [x, y] = this.mapXY(p[0], p[1]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = '#c7d3e0';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Start line tick.
    const [sx, sy] = this.mapXY(this.centreline[0][0], this.centreline[0][1]);
    ctx.fillStyle = '#ffd21f';
    ctx.beginPath();
    ctx.arc(sx, sy, 4, 0, Math.PI * 2);
    ctx.fill();
    // Car dots.
    for (const d of drivers) {
      const p = d.car.group.position;
      const [x, y] = this.mapXY(p.x, p.z);
      ctx.beginPath();
      ctx.arc(x, y, d.isPlayer ? 5 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = `#${d.def.color.toString(16).padStart(6, '0')}`;
      ctx.fill();
      if (d.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  showMessage(text, seconds = 2.5) {
    this.msgEl.textContent = text;
    this.msgEl.style.opacity = '1';
    this.msgTimer = seconds;
  }

  showCountdown(text) {
    this.countEl.textContent = text;
    this.countEl.style.opacity = text ? '1' : '0';
  }

  // Directional motion-blur streaks: horizontal lines that stretch with
  // speed, like a camera panning past the world — velocity you can see in
  // a still frame, without the cartoon starburst the old radial rays read
  // as. Positions are fixed fractions of the frame (index-derived, never
  // Math.random), so the streaks are stable from frame to frame and
  // identical on every deterministic run. In the side-profile cover the
  // cars must stay readable, so the streaks run at half strength there.
  drawSpeedFx(player, cameraMode) {
    if (!this.fxCtx) return;
    const ctx = this.fxCtx;
    const W = this.fx.width;
    const H = this.fx.height;
    ctx.clearRect(0, 0, W, H);
    const norm = Math.min(1, Math.abs(player.speed) / (CONFIG.player.topSpeed + 16));
    if (norm < 0.3 && !player.boosting) return;
    const dim = cameraMode === 'cover' ? 0.5 : 1;
    const alpha = (0.05 + 0.16 * norm + (player.boosting ? 0.08 : 0)) * dim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const s of this.streaks) {
      const len = (50 + s.len * 260) * (0.4 + norm);
      const x0 = s.x * W - len / 2;
      const y = s.y * H;
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + len, y);
    }
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.3, alpha).toFixed(3)})`;
    ctx.stroke();
    // A second, fainter pass of shorter streaks near the top and bottom
    // edges, where the ground rushes past fastest.
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const s of this.streaks) {
      if (s.y < 0.12 || s.y > 0.88) {
        const len = (30 + s.len * 140) * (0.4 + norm);
        const x0 = ((s.x + 0.37) % 1) * W - len / 2;
        const y = s.y * H;
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + len, y);
      }
    }
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.18, alpha * 0.6).toFixed(3)})`;
    ctx.stroke();
  }

  update(dt, race, drivers, cameraMode) {
    const player = drivers.find((d) => d.isPlayer);
    const lap = Math.min(player.lap + 1, CONFIG.totalLaps);
    const gimmick = CONFIG.lapGimmicks[Math.min(player.lap, CONFIG.totalLaps - 1)];
    const sector = race.currentSector();
    this.lapEl.textContent = `LAP ${lap}/${CONFIG.totalLaps} · S${sector}`;
    this.posEl.textContent = POS_WORD[race.playerPosition() - 1] ?? '';
    this.gimmickEl.textContent = `LAP ${lap} · ${gimmick.title} — ${gimmick.desc}`;
    // Boss phase: the rival who owns this lap, named every frame — the
    // three rivals are three phases of one boss ladder, and the phase
    // changes with the lap, so the line is never stale.
    if (this.bossEl) {
      const boss = CONFIG.bossPhases[Math.min(player.lap, 2)];
      this.bossEl.textContent = `BOSS PHASE ${Math.min(player.lap, 2) + 1} · ${boss.name} ${boss.verb} — ${boss.move}`;
    }
    // Next named corner, with the distance to its apex: the corner the
    // player is about to brake for.
    let next = null;
    if (this.cornerEl && this.trackObj) {
      next = this.trackObj.nextCorner(player.u);
      if (next) {
        const d = Math.round(next.distM);
        this.cornerEl.textContent =
          d < 25
            ? `T${next.corner.num} · ${next.corner.name} — NOW`
            : `T${next.corner.num} · ${next.corner.name} — ${d} m`;
      }
    }
    // Rival braking tip: the named rival the player is racing reads the
    // next corner out loud — early or late is fixed by corner + rival
    // number, so the tip is deterministic in a staged shot and changes
    // with the corner, the rival ahead and the lap. When the player leads,
    // the tip is about the chaser behind instead.
    if (this.tipEl && next) {
      const order = race.positions();
      const myPos = order.find((p) => p.driver.isPlayer).pos;
      const rival = myPos > 1 ? order[myPos - 2].driver : order[1].driver;
      const rName = rival.def.name.toUpperCase();
      const late = (next.corner.num + rival.def.number) % 2 === 0;
      this.tipEl.textContent =
        myPos > 1
          ? late
            ? `TIP · ${rName} BRAKES LATE INTO T${next.corner.num} — RUN DEEP`
            : `TIP · ${rName} BRAKES EARLY INTO T${next.corner.num} — DIVE IN`
          : `TIP · ${rName} HUNTS YOU — DEFEND T${next.corner.num}`;
    }
    // Gap to the car directly ahead, in metres — the live duel the
    // player is actually racing. When leading, the chaser behind instead.
    // Real distance from road progress, so it can never disagree with the
    // standings tower above it. Inside the duel range the line names the
    // duel and the boost meter charges twice as fast (drive.js) — the
    // duel is a mechanic with a number, not a label.
    if (this.gapEl) {
      const order2 = race.positions();
      const myPos2 = order2.find((p) => p.driver.isPlayer).pos;
      if (myPos2 > 1) {
        const ahead = order2[myPos2 - 2].driver;
        const dist = Math.max(0, (ahead.totalProgress - player.totalProgress) * player.track.length);
        if (dist < CONFIG.duel.rangeM) {
          player.duel = true;
          this.gapEl.textContent = `DUEL · ${ahead.def.name.toUpperCase()} #${ahead.def.number} — ${Math.round(dist)} m · CHARGE ×2`;
        } else {
          player.duel = false;
          this.gapEl.textContent = `AHEAD · ${ahead.def.name.toUpperCase()} #${ahead.def.number} — ${Math.round(dist)} m`;
        }
      } else {
        player.duel = false;
        const behind = order2[1].driver;
        const dist = Math.max(0, (player.totalProgress - behind.totalProgress) * player.track.length);
        this.gapEl.textContent = `BEHIND · ${behind.def.name.toUpperCase()} #${behind.def.number} — ${Math.round(dist)} m`;
      }
      // Slipstream chain: count this duel engagement on its rising edge.
      race.noteDuel(player.duel);
    }
    this.timeEl.textContent = formatTime(race.displayTime());
    const kmh = Math.round(Math.abs(player.speed) * 3.6);
    this.speedEl.innerHTML = `${kmh} <small>km/h</small>`;
    this.camEl.textContent = `CAM ${cameraMode.toUpperCase()}`;
    this.lastEl.textContent = `LAST ${formatTime(race.lastLap)}`;
    this.bestEl.textContent = `BEST ${formatTime(race.bestLap)}`;
    // Sector splits: the best S1/S2/S3 once a lap is banked; before that,
    // the current lap's splits so far (live sector time, dashes after it).
    if (this.sectorsEl) {
      const bs = race.bestSectors;
      let secText;
      if (bs && bs[0] !== null) {
        secText = `S1 ${formatTime(bs[0])} · S2 ${formatTime(bs[1])} · S3 ${formatTime(bs[2])}`;
      } else {
        const parts = [1, 2, 3].map((s) => {
          if (s < sector) return formatTime(race._curSplits[s - 1]);
          if (s === sector) return formatTime(race.sectorElapsed());
          return '--:--.---';
        });
        secText = `S1 ${parts[0]} · S2 ${parts[1]} · S3 ${parts[2]}`;
      }
      this.sectorsEl.textContent = secText;
    }
    // Live standings: every rival's name, number and gap to the leader.
    // The gap uses the exact same formula as the results table (leader
    // distance / leader speed), so the tower and the table can never
    // disagree about the same driver in the same frame — and because the
    // divisor is one shared speed, the gaps are strictly monotonic in
    // position: P4 can never show a smaller gap than P3.
    const order = race.positions();
    const leader = order[0].driver;
    const leaderSpeed = Math.max(leader.speed, 5);
    let rows = '<div class="st-head">GAP TO LEADER</div>';
    for (const { driver: d, pos } of order) {
      let gap = 'LEADER';
      if (d !== leader) {
        const dist = (leader.totalProgress - d.totalProgress) * d.track.length;
        gap = `+${(dist / leaderSpeed).toFixed(3)}`;
      }
      const hex = `#${d.def.color.toString(16).padStart(6, '0')}`;
      rows +=
        `<div class="st-row${d.isPlayer ? ' me' : ''}">` +
        `<span class="st-pos">P${pos}</span>` +
        `<span class="st-dot" style="background:${hex}"></span>` +
        `<span class="st-name">${d.isPlayer ? 'YOU · ' : ''}${d.def.name.toUpperCase()} #${d.def.number}</span>` +
        `<span class="st-gap">${gap}</span></div>`;
    }
    this.standingsEl.innerHTML = rows;
    // Slipstream boost meter.
    const pct = Math.round(player.boost);
    this.boostFill.style.width = `${pct}%`;
    this.boostFill.className = player.boosting ? 'boosting' : '';
    this.boostNum.textContent = `${pct}%`;
    this.boostState.textContent = player.boosting
      ? 'BOOSTING!'
      : player.inSlip
        ? 'SLIPSTREAM — CHARGING ×2'
        : player.boost >= 99
          ? 'READY — HOLD SHIFT'
          : 'CHARGING';
    // Slipstream chain: how many duel engagements this race — the number
    // the duel line above it earns. Shown in the boost panel so it reads
    // in every race shot, even when the player is not in a duel right now.
    if (this.chainEl) {
      this.chainEl.textContent = race.chain >= 1 ? `SLIPSTREAM CHAIN ×${race.chain}` : '';
    }
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) this.msgEl.style.opacity = '0';
    }
    if (player.offTrack && race.state === 'racing') {
      this.showMessage('OFF TRACK — SLOWING', 0.2);
    }
    if (player.scrape > 0.6 && race.state === 'racing') {
      this.showMessage('WALL!', 0.2);
    }
    this.drawMap(drivers);
    this.drawSpeedFx(player, cameraMode);
  }
}
