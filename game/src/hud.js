// Apex Street GP 2 — the HUD: lap, position, speed, times, messages and a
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
    this.fx = this.el('speedfx');
    this.fxCtx = this.fx ? this.fx.getContext('2d') : null;
    this.resizeFx();
    // Fixed ray angles for the speed-lines effect.
    this.rays = [];
    for (let i = 0; i < 56; i++) {
      this.rays.push({ a: (i / 56) * Math.PI * 2 + (i % 7) * 0.05, len: 90 + (i % 5) * 46 });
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

  // Radial speed lines: the faster the car, the denser and brighter they
  // get — velocity you can see in a still frame, not just on the dial.
  drawSpeedFx(player) {
    if (!this.fxCtx) return;
    const ctx = this.fxCtx;
    const W = this.fx.width;
    const H = this.fx.height;
    ctx.clearRect(0, 0, W, H);
    const norm = Math.min(1, Math.abs(player.speed) / (CONFIG.player.topSpeed + 16));
    if (norm < 0.3 && !player.boosting) return;
    const cx = W / 2;
    const cy = H / 2;
    const r0 = Math.min(W, H) * 0.16;
    const alpha = 0.08 + 0.3 * norm + (player.boosting ? 0.14 : 0);
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.55, alpha).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const ray of this.rays) {
      const r1 = r0 + ray.len * (0.5 + norm);
      const c = Math.cos(ray.a);
      const s = Math.sin(ray.a);
      ctx.moveTo(cx + c * r0, cy + s * r0);
      ctx.lineTo(cx + c * r1, cy + s * r1);
    }
    ctx.stroke();
  }

  update(dt, race, drivers, cameraMode) {
    const player = drivers.find((d) => d.isPlayer);
    const lap = Math.min(player.lap + 1, CONFIG.totalLaps);
    const gimmick = CONFIG.lapGimmicks[Math.min(player.lap, CONFIG.totalLaps - 1)];
    this.lapEl.textContent = `LAP ${lap}/${CONFIG.totalLaps}`;
    this.posEl.textContent = POS_WORD[race.playerPosition() - 1] ?? '';
    this.gimmickEl.textContent = `LAP ${lap} · ${gimmick.title} — ${gimmick.desc}`;
    this.timeEl.textContent = formatTime(race.displayTime());
    const kmh = Math.round(Math.abs(player.speed) * 3.6);
    this.speedEl.innerHTML = `${kmh} <small>km/h</small>`;
    this.camEl.textContent = `CAM ${cameraMode.toUpperCase()}`;
    this.lastEl.textContent = `LAST ${formatTime(race.lastLap)}`;
    this.bestEl.textContent = `BEST ${formatTime(race.bestLap)}`;
    // Live standings: every rival's name, number and gap to the leader.
    // The gap uses the exact same formula as the results table (leader
    // distance / own speed), so the tower and the table can never disagree
    // about the same driver in the same frame.
    const order = race.positions();
    const leader = order[0].driver;
    let rows = '<div class="st-head">GAP TO LEADER</div>';
    for (const { driver: d, pos } of order) {
      let gap = 'LEADER';
      if (d !== leader) {
        const dist = (leader.totalProgress - d.totalProgress) * d.track.length;
        gap = `+${(dist / Math.max(d.speed, 5)).toFixed(3)}`;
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
    this.drawSpeedFx(player);
  }
}
