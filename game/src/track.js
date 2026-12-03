// Slipstream GP — the circuit and the city around it.
// The track is a closed Catmull-Rom spline through the real 240-point
// Silverstone centreline (5,891 m). The world is an urban street circuit:
// concrete barriers with a red line, towers, street lights, trees and
// grandstands at the start. Everything is placed from one seeded RNG, so the
// world is identical on every run.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { makeRng, range, pick } from './rng.js';

// ------------------------------------------------------------ canvas textures
function canvasTexture(w, h, draw, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function speckle(ctx, w, h, count, colors, alpha) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha * (0.5 + Math.random() * 0.5);
    ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  ctx.globalAlpha = 1;
}

function asphaltTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#33363b';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 2600, ['#2b2e33', '#3d4046', '#45484e', '#2e3136'], 0.5);
    // white edge lines
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(0, 4, w, 5);
    ctx.fillRect(0, h - 9, w, 5);
    // yellow dashed centre line (one dash per tile)
    ctx.fillStyle = '#ffd21f';
    ctx.fillRect(w * 0.18, h / 2 - 3, w * 0.64, 6);
  });
}

function grassTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#5fae4e';
    ctx.fillRect(0, 0, w, h);
    // mowing stripes
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(x, 0, 32, h);
    }
    speckle(ctx, w, h, 5200, ['#54a047', '#6cba5a', '#4c9440', '#79c468'], 0.55);
    // worn darker patches and dry dirt blotches, so the grass is not one
    // flat bright green in a still frame
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 18 + Math.random() * 42;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dirt = Math.random() < 0.35;
      g.addColorStop(0, dirt ? 'rgba(122,102,62,0.5)' : 'rgba(58,110,44,0.45)');
      g.addColorStop(1, 'rgba(58,110,44,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, 30, 22);
}

function checkerTexture() {
  return canvasTexture(240, 24, (ctx, w, h) => {
    const s = 12;
    for (let x = 0; x < w / s; x++) {
      for (let y = 0; y < h / s; y++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#111111' : '#f5f5f5';
        ctx.fillRect(x * s, y * s, s, s);
      }
    }
  });
}

function barrierTexture() {
  return canvasTexture(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#b7babd';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 500, ['#a9adb0', '#c4c7ca', '#9fa3a7'], 0.5);
    // red line along the top, dark scuff at the base
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, h - 8, w, 8);
  });
}

// Three genuinely different facades, so the towers do not read as one
// window texture repeated: (0) punched window grid, (1) horizontal ribbon
// windows, (2) vertical slit windows with balcony rails. `rng` is the
// track's seeded RNG, so the lit-window pattern is deterministic.
function facadeTexture(base, windowLit, style, rng) {
  return canvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 900, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.08)'], 0.6);
    const lit = () => rng() < 0.28;
    if (style === 1) {
      // ribbon windows: 3 long horizontal strips with mullions
      for (let gy = 0; gy < 3; gy++) {
        const y = 22 + gy * 78;
        for (let gx = 0; gx < 8; gx++) {
          const on = lit();
          ctx.fillStyle = on ? windowLit : '#232d3a';
          ctx.fillRect(6 + gx * 15, y, 12, 30);
          if (on) {
            ctx.fillStyle = 'rgba(255,220,140,0.85)';
            ctx.fillRect(6 + gx * 15, y, 12, 30);
          }
        }
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(0, y + 34, w, 4);
      }
    } else if (style === 2) {
      // vertical slits with a balcony rail every two floors
      for (let gx = 0; gx < 4; gx++) {
        for (let gy = 0; gy < 10; gy++) {
          const on = lit();
          ctx.fillStyle = on ? windowLit : '#232d3a';
          ctx.fillRect(12 + gx * 30, 10 + gy * 24, 10, 18);
          if (on) {
            ctx.fillStyle = 'rgba(255,220,140,0.85)';
            ctx.fillRect(12 + gx * 30, 10 + gy * 24, 10, 18);
          }
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      for (let gy = 0; gy < 5; gy++) ctx.fillRect(0, 44 + gy * 48, w, 3);
    } else {
      // window grid, 6 across, 12 down; some windows lit warm
      for (let gx = 0; gx < 6; gx++) {
        for (let gy = 0; gy < 12; gy++) {
          const on = lit();
          ctx.fillStyle = on ? windowLit : '#232d3a';
          ctx.fillRect(8 + gx * 20, 10 + gy * 20, 13, 14);
          if (on) {
            ctx.fillStyle = 'rgba(255,220,140,0.85)';
            ctx.fillRect(8 + gx * 20, 10 + gy * 20, 13, 14);
          }
        }
      }
    }
  });
}

function waterTexture() {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#14557f';
    ctx.fillRect(0, 0, w, h);
    // long wave streaks, lighter and darker, so the water reads as water
    for (let i = 0; i < 90; i++) {
      const y = Math.random() * h;
      const len = 30 + Math.random() * 130;
      const x = Math.random() * w;
      ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(120,190,230,0.28)' : 'rgba(8,48,84,0.35)';
      ctx.lineWidth = 1 + Math.random() * 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + (Math.random() - 0.5) * 4);
      ctx.stroke();
    }
    speckle(ctx, w, h, 500, ['#7fc4e8', '#0d3f61'], 0.4);
  }, 4, 2);
}

function containerTexture(base) {
  return canvasTexture(128, 64, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    // corrugation: vertical ribs
    for (let x = 0; x < w; x += 8) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, 0, 3, h);
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(x + 3, 0, 2, h);
    }
    // rust streaks + stencil band
    speckle(ctx, w, h, 260, ['rgba(60,30,10,0.35)', 'rgba(255,255,255,0.08)'], 0.5);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('◆◆◆', w / 2, h / 2 + 7);
  });
}

function seatsTexture() {
  return canvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#2c3a4a';
    ctx.fillRect(0, 0, w, h);
    const cols = ['#d8232a', '#ffd21f', '#2a7de1', '#f2f2f2', '#37b24d'];
    for (let y = 6; y < h; y += 12) {
      for (let x = 4; x < w; x += 10) {
        ctx.fillStyle = cols[Math.floor(Math.random() * cols.length)];
        ctx.beginPath();
        ctx.arc(x, y, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function bannerTexture(text) {
  return canvasTexture(1024, 128, (ctx, w, h) => {
    ctx.fillStyle = '#0a1f3c';
    ctx.fillRect(0, 0, w, h);
    // checkered borders
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = (x / 32) % 2 === 0 ? '#f5f5f5' : '#111111';
      ctx.fillRect(x, 0, 32, 14);
      ctx.fillRect(x, h - 14, 32, 14);
    }
    ctx.fillStyle = '#ffd21f';
    ctx.font = 'bold 64px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 4);
  });
}

// ------------------------------------------------------------------- track
export class Track {
  // def: { slug, name, subtitle, points: [[x, z], ...], lengthM }
  constructor(scene, def) {
    this.scene = scene;
    this.def = def;
    this.slug = def.slug;
    this.displayName = def.name;
    this.subtitle = def.subtitle;
    this.points = def.points;
    // Everything this track builds lives in its own group, so two circuits
    // can share one scene and the active one is picked by visibility.
    this.group = new THREE.Group();
    this.group.name = `track-${def.slug}`;
    scene.add(this.group);
    const pts = this.points.map((p) => new THREE.Vector3(p[0], 0, p[1]));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
    const N = CONFIG.track.sampleCount;
    this.N = N;
    this.samples = [];
    let length = 0;
    let prev = null;
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const pos = this.curve.getPointAt(u);
      const tan = this.curve.getTangentAt(u);
      tan.y = 0;
      tan.normalize();
      const nor = new THREE.Vector3(-tan.z, 0, tan.x);
      if (prev) length += pos.distanceTo(prev);
      this.samples.push({ pos, tan, nor, cum: length });
      prev = pos;
    }
    this.length = length;
    this.scale = def.lengthM / length; // ~1: the spline is already the lap length
    this.buildTargetSpeeds();
    this.corners = this.detectCorners();
  }

  // Named corners: local minima of the corner-speed profile are the
  // apexes. Minima closer than 2% of the lap merge into one corner, and
  // the wrap-around cluster at the start line merges too. Names come from
  // CONFIG.corners[slug] in track order; anything past the list is a
  // numbered bend.
  detectCorners() {
    const N = this.N;
    const speeds = this.targetSpeeds;
    const top = CONFIG.player.topSpeed;
    const minima = [];
    for (let i = 0; i < N; i++) {
      const prev = speeds[(i - 1 + N) % N];
      const cur = speeds[i];
      const next = speeds[(i + 1) % N];
      if (cur <= prev && cur <= next && cur < top * 0.88) minima.push(i);
    }
    const clusters = [];
    for (const i of minima) {
      const u = i / N;
      const last = clusters[clusters.length - 1];
      if (last && u - last.u < 0.02) {
        if (speeds[i] < speeds[last.i]) {
          last.i = i;
          last.u = u;
        }
      } else {
        clusters.push({ i, u });
      }
    }
    // merge a cluster straddling u = 0 / 1
    if (clusters.length > 1) {
      const first = clusters[0];
      const last = clusters[clusters.length - 1];
      if (first.u < 0.02 && last.u > 0.98) {
        if (speeds[first.i] <= speeds[last.i]) clusters.pop();
        else clusters.shift();
      }
    }
    const names = CONFIG.corners[this.slug] || [];
    return clusters.map((c, k) => ({
      u: c.u,
      num: k + 1,
      name: names[k] ?? `BEND ${k + 1}`,
    }));
  }

  // The next named corner ahead of lap position u, and how far away it is.
  nextCorner(u) {
    if (!this.corners || this.corners.length === 0) return null;
    let best = null;
    let bestD = Infinity;
    for (const c of this.corners) {
      const d = (((c.u - u) % 1) + 1) % 1;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return { corner: best, distM: bestD * this.length };
  }

  buildTargetSpeeds() {
    // Corner speed from local curvature, then a backward pass so braking
    // starts early enough, then a light smoothing pass.
    const N = this.N;
    const speeds = new Float32Array(N);
    const top = CONFIG.player.topSpeed;
    for (let i = 0; i < N; i++) {
      const a = this.samples[i].tan;
      const b = this.samples[(i + 10) % N].tan;
      const angle = Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
      const dist = 10 * (this.length / N);
      const radius = angle > 1e-5 ? dist / angle : 1e9;
      speeds[i] = Math.min(top * 0.99, Math.sqrt(CONFIG.ai.latAccel * radius));
    }
    const step = this.length / N;
    const accel = 13.0;
    const brake = 26.0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = N - 1; i >= 0; i--) {
        const next = speeds[(i + 1) % N];
        speeds[i] = Math.min(speeds[i], Math.sqrt(next * next + 2 * brake * step));
      }
      for (let i = 0; i < N; i++) {
        const prev = speeds[(i - 1 + N) % N];
        speeds[i] = Math.min(speeds[i], Math.sqrt(prev * prev + 2 * accel * step));
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < N; i++) {
        speeds[i] = (speeds[(i - 1 + N) % N] + speeds[i] * 2 + speeds[(i + 1) % N]) / 4;
      }
    }
    this.targetSpeeds = speeds;
  }

  sampleAt(u) {
    const f = ((u % 1) + 1) % 1 * this.N;
    const i = Math.floor(f) % this.N;
    const j = (i + 1) % this.N;
    const t = f - Math.floor(f);
    return { i, j, t };
  }

  pointAt(u, lateral, out = new THREE.Vector3()) {
    const { i, j, t } = this.sampleAt(u);
    const a = this.samples[i];
    const b = this.samples[j];
    out.copy(a.pos).lerp(b.pos, t);
    const nx = a.nor.x + (b.nor.x - a.nor.x) * t;
    const nz = a.nor.z + (b.nor.z - a.nor.z) * t;
    out.x += nx * lateral;
    out.z += nz * lateral;
    return out;
  }

  tangentAt(u, out = new THREE.Vector3()) {
    const { i, j, t } = this.sampleAt(u);
    const a = this.samples[i].tan;
    const b = this.samples[j].tan;
    out.set(a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t).normalize();
    return out;
  }

  normalAt(u, out = new THREE.Vector3()) {
    const t = this.tangentAt(u, out);
    out.set(-t.z, 0, t.x);
    return out;
  }

  targetSpeedAt(u) {
    const { i, j, t } = this.sampleAt(u);
    return this.targetSpeeds[i] * (1 - t) + this.targetSpeeds[j] * t;
  }

  headingAt(u) {
    const t = this.tangentAt(u);
    return Math.atan2(t.x, t.z);
  }

  nearestSampleIndex(pos) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.N; i++) {
      const d = this.samples[i].pos.distanceToSquared(pos);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ world
  buildWorld(seed = 1) {
    const rng = makeRng(seed);
    const scene = this.group;
    const N = this.N;

    // Sky: gradient dome, sun disc with glow, and soft static clouds.
    this.buildSky(rng);

    // Ground: bright clean grass.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 1900),
      new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    scene.add(ground);
    // Large soft patches of darker grass and dry earth, so the infield is
    // not one flat bright green from the chase camera. A dedicated RNG
    // stream (seed + 100) so the main stream — and the harbour layout
    // that follows it — never moves.
    this.buildGroundPatches(seed);

    // Road ribbon + shoulder.
    this.buildRibbon(6.0, 0.02, asphaltTexture(), 421);
    this.buildRibbon(7.4, -0.01, null, 1, 0x77797c);

    // Start / finish checker line.
    const start = this.samples[0];
    const checker = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 1.6),
      new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.9 }),
    );
    checker.rotation.x = -Math.PI / 2;
    checker.rotation.z = -Math.atan2(start.tan.x, start.tan.z);
    checker.position.copy(start.pos);
    checker.position.y = 0.05;
    checker.receiveShadow = true;
    scene.add(checker);

    // Start gantry with banner.
    this.buildGantry(start);
    // Trackside sponsor boards near the start: "SLIPSTREAM GP" on the far
    // barrier, right behind the pack in the cover shot — the circuit's
    // name, readable in the frame instead of only in the HUD.
    this.buildStartBanners();

    // Concrete barriers with a red line, both sides.
    this.buildBarriers();

    // City: towers, street lights, trees, grandstands.
    this.buildBuildings(rng);
    this.buildLights();
    this.buildTrees(rng);
    this.buildGrandstands();
    // Pit lane on the start straight (Apex only).
    if (this.slug === 'apex') this.buildPitLane();
    // Harbor Loop gets its own world: water, docks, containers, cranes and
    // a cargo ship, so the second circuit reads as a port, not a reskin.
    if (this.slug === 'harbor') this.buildHarbor(rng);
    // Debug hook: building footprints, so a probe can tell which tower
    // occludes a landmark from a given camera.
    window.__buildings = window.__buildings || {};
    window.__buildings[this.slug] = (this._buildings || []).map((b) => ({
      x: b.position.x, z: b.position.z, w: b.scale.x, h: b.scale.y, d: b.scale.z,
    }));
  }

  // ------------------------------------------------------- harbor identity
  buildHarbor(rng) {
    const scene = this.group;
    // The basin: a streaky-water plane in the infield, clear of the road on
    // every side (nearest road ~65 m away).
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(760, 320),
      new THREE.MeshStandardMaterial({ map: waterTexture(), roughness: 0.18, metalness: 0.25 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(-40, 0.0, 0);
    water.receiveShadow = true;
    scene.add(water);
    // Cargo ship riding in the basin: dark hull, deck containers, bridge.
    const ship = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x1d2b36, roughness: 0.6, metalness: 0.4 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(96, 7, 20), hullMat);
    hull.position.y = 3.2;
    hull.castShadow = true;
    ship.add(hull);
    const bow = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 7, 4, 1), hullMat);
    bow.rotation.y = Math.PI / 4;
    bow.scale.set(1, 1, 2);
    bow.position.set(52, 3.2, 0);
    ship.add(bow);
    const boxCols = [0xb03a2e, 0x2e6db0, 0x3a7d44, 0xd8a020, 0x7a7d80];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 7; c++) {
        if (rng() < 0.2) continue;
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(10, 2.6, 8),
          new THREE.MeshStandardMaterial({
            map: containerTexture(`#${boxCols[Math.floor(rng() * boxCols.length)].toString(16).padStart(6, '0')}`),
            roughness: 0.85,
          }),
        );
        m.position.set(-38 + c * 12, 8 + r * 2.7, (rng() - 0.5) * 6);
        m.castShadow = true;
        ship.add(m);
      }
    }
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(8, 12, 16),
      new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.7 }),
    );
    bridge.position.set(-46, 12, 0);
    bridge.castShadow = true;
    ship.add(bridge);
    ship.position.set(-40, 0, 0);
    ship.rotation.y = 0.06;
    scene.add(ship);
    // Dock apron: a concrete strip along the bottom straight, south side,
    // under the container rows and cranes.
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(820, 34),
      new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.95 }),
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, 0.0, -278);
    apron.receiveShadow = true;
    scene.add(apron);
    // Container rows: corrugated boxes in port colours, stacked 1-3 high.
    const contCols = ['#b03a2e', '#2e6db0', '#3a7d44', '#d8a020', '#7a7d80', '#a03a6e'];
    const contMats = contCols.map(
      (c) => new THREE.MeshStandardMaterial({ map: containerTexture(c), roughness: 0.85 }),
    );
    const contGeo = new THREE.BoxGeometry(6.1, 2.6, 2.6);
    const rows = [
      { z: -272, x0: -360, x1: 360, step: 7.2 },
      { z: -280, x0: -330, x1: 330, step: 7.2 },
      { z: -288, x0: -300, x1: 300, step: 7.2 },
    ];
    for (const row of rows) {
      for (let x = row.x0; x <= row.x1; x += row.step) {
        if (rng() < 0.18) continue; // gaps in the row
        const stack = 1 + Math.floor(rng() * 3);
        for (let s = 0; s < stack; s++) {
          const m = new THREE.Mesh(contGeo, contMats[Math.floor(rng() * contMats.length)]);
          m.position.set(x + (rng() - 0.5) * 0.8, 1.3 + s * 2.6, row.z + (rng() - 0.5) * 0.8);
          m.rotation.y = (rng() - 0.5) * 0.06;
          m.castShadow = true;
          m.receiveShadow = true;
          scene.add(m);
        }
      }
    }
    // Two gantry cranes over the dock: yellow legs, top beam, cable + hook.
    // The yellow is bright with a warm emissive lift, so the crane still
    // reads yellow at dusk (lap 2 runs at golden hour, lap 3 at dusk) and
    // does not silhouette away against the sunset sky.
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xf5b81e, roughness: 0.55, metalness: 0.25, emissive: 0x7a4d00, emissiveIntensity: 0.55 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c3a4a, roughness: 0.7, metalness: 0.3 });
    for (const cx of [-150, 150]) {
      const crane = new THREE.Group();
      for (const [lx, lz] of [[-7, -6], [7, -6], [-7, 6], [7, 6]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 26, 1.4), craneMat);
        leg.position.set(lx, 13, lz);
        leg.castShadow = true;
        crane.add(leg);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(46, 2, 2.4), craneMat);
      beam.position.set(6, 27, 0);
      beam.castShadow = true;
      crane.add(beam);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(5, 3.4, 4), darkMat);
      cab.position.set(0, 24.5, 0);
      crane.add(cab);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 16, 6), darkMat);
      cable.position.set(18, 18, 0);
      crane.add(cable);
      const hook = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 1.6), darkMat);
      hook.position.set(18, 9.5, 0);
      hook.castShadow = true;
      crane.add(hook);
      crane.position.set(cx, 0, -272);
      scene.add(crane);
    }
  }

  buildSky(rng) {
    const scene = this.group;
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x2f6fc2) },
        mid: { value: new THREE.Color(0x7fb2e5) },
        bot: { value: new THREE.Color(0xd8ecf7) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;
        void main(){
          float h = normalize(vP).y;
          vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.65, h)) : mix(bot, mid, smoothstep(-0.08, 0.12, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1800, 24, 16), skyMat));
    // Sun disc + glow, placed along the same direction as the key light.
    const sunDir = new THREE.Vector3(0.55, 0.75, 0.35).normalize().multiplyScalar(1500);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.32, fog: false });
    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(150, 32),
      glowMat,
    );
    glow.position.copy(sunDir);
    glow.lookAt(0, 0, 0);
    scene.add(glow);
    const discMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, fog: false });
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(58, 32),
      discMat,
    );
    disc.position.copy(sunDir).multiplyScalar(0.995);
    disc.lookAt(0, 0, 0);
    scene.add(disc);
    // Kept on the track so the per-lap atmosphere (main.js) can retint
    // the sky, the sun disc and its glow as the race's light changes.
    this.sky = { mat: skyMat, glowMat, discMat };
    // Soft clouds: one canvas texture, reused on tilted billboards.
    const cloudTex = canvasTexture(256, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const blob = (x, y, r, a) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      };
      blob(70, 80, 55, 0.9);
      blob(130, 70, 65, 0.9);
      blob(190, 82, 50, 0.85);
      blob(110, 95, 60, 0.7);
    });
    const cloudMat = new THREE.MeshBasicMaterial({
      map: cloudTex, transparent: true, opacity: 0.92, fog: false, depthWrite: false,
    });
    for (let i = 0; i < 14; i++) {
      const cloud = new THREE.Mesh(new THREE.PlaneGeometry(180 + rng() * 160, 60 + rng() * 40), cloudMat);
      const a = rng() * Math.PI * 2;
      const r = 500 + rng() * 800;
      cloud.position.set(Math.cos(a) * r, 210 + rng() * 130, Math.sin(a) * r);
      cloud.lookAt(0, cloud.position.y * 0.6, 0);
      scene.add(cloud);
    }
  }

  // Big soft ground patches (darker grass, dry earth) laid over the
  // infield as decals: transparent, depthWrite off, 3 cm above the ground
  // plane so they can never z-fight with it, and below the road, water
  // and apron, which hide any patch that strays underneath them.
  buildGroundPatches(seed) {
    const rng = makeRng(seed + 100);
    const scene = this.group;
    const patchTex = (inner, mid) =>
      canvasTexture(256, 256, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, inner);
        g.addColorStop(0.65, mid);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
    const mats = [
      new THREE.MeshStandardMaterial({ map: patchTex('rgba(46,96,38,0.6)', 'rgba(46,96,38,0.35)'), transparent: true, roughness: 1, depthWrite: false }),
      new THREE.MeshStandardMaterial({ map: patchTex('rgba(122,102,62,0.55)', 'rgba(122,102,62,0.3)'), transparent: true, roughness: 1, depthWrite: false }),
    ];
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let k = 0; k < 8; k++) {
      const i = Math.floor(rng() * this.N);
      const s = this.samples[i];
      const side = rng() < 0.5 ? 1 : -1;
      const off = 26 + rng() * 60;
      const w = 50 + rng() * 70;
      const m = new THREE.Mesh(geo, mats[Math.floor(rng() * mats.length)]);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rng() * Math.PI;
      m.scale.set(w, w * (0.6 + rng() * 0.5), 1);
      m.position.set(s.pos.x + s.nor.x * side * off, -0.02, s.pos.z + s.nor.z * side * off);
      m.receiveShadow = true;
      scene.add(m);
    }
  }

  buildRibbon(halfWidth, y, map, repeatU, color = 0xffffff) {
    const SEG = CONFIG.track.roadSegments;
    const positions = new Float32Array((SEG + 1) * 2 * 3);
    const uvs = new Float32Array((SEG + 1) * 2 * 2);
    const normals = new Float32Array((SEG + 1) * 2 * 3);
    const indices = [];
    for (let s = 0; s <= SEG; s++) {
      const u = s / SEG;
      const { i, j, t } = this.sampleAt(u);
      const a = this.samples[i];
      const b = this.samples[j];
      const px = a.pos.x + (b.pos.x - a.pos.x) * t;
      const pz = a.pos.z + (b.pos.z - a.pos.z) * t;
      const nx = a.nor.x + (b.nor.x - a.nor.x) * t;
      const nz = a.nor.z + (b.nor.z - a.nor.z) * t;
      const o = s * 6;
      positions[o] = px + nx * halfWidth;
      positions[o + 1] = y;
      positions[o + 2] = pz + nz * halfWidth;
      positions[o + 3] = px - nx * halfWidth;
      positions[o + 4] = y;
      positions[o + 5] = pz - nz * halfWidth;
      normals[o + 1] = 1;
      normals[o + 4] = 1;
      uvs[s * 4] = u * repeatU;
      uvs[s * 4 + 1] = 0;
      uvs[s * 4 + 2] = u * repeatU;
      uvs[s * 4 + 3] = 1;
      if (s < SEG) {
        const r = s * 2;
        // Winding faces UP: (r, r+2, r+1) has normal (tangent)×(−nor) = +y,
        // so the asphalt is visible from above instead of backface-culled.
        indices.push(r, r + 2, r + 1, r + 1, r + 2, r + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0 });
    if (map) mat.map = map;
    else mat.color.setHex(color);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  buildGantry(start) {
    const group = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2c3a4a, roughness: 0.6, metalness: 0.4 });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 6.6, 10), postMat);
      post.position.set(side * 7.4, 3.3, 0);
      post.castShadow = true;
      group.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.7, 0.7), postMat);
    beam.position.set(0, 6.4, 0);
    beam.castShadow = true;
    group.add(beam);
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(13.5, 1.7),
      new THREE.MeshStandardMaterial({ map: bannerTexture(this.displayName), roughness: 0.7 }),
    );
    banner.position.set(0, 5.3, 0);
    group.add(banner);
    const bannerBack = banner.clone();
    bannerBack.rotation.y = Math.PI;
    group.add(bannerBack);
    group.position.copy(start.pos);
    group.rotation.y = Math.atan2(start.tan.x, start.tan.z);
    this.group.add(group);
  }

  // Sponsor boards along the far barrier by the start straight: three
  // 8 m boards centred on the pack's cover-shot position (u ≈ 0.0126),
  // alternating the game name and the circuit name. Double-sided, so they
  // read from the cover camera and from the cars. Fixed positions, no
  // RNG — the seeded stream never moves.
  buildStartBanners() {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2c3a4a, roughness: 0.6, metalness: 0.4 });
    const texts = ['SLIPSTREAM GP', this.displayName, 'SLIPSTREAM GP'];
    const us = [0.009, 0.0126, 0.0162];
    for (let i = 0; i < us.length; i++) {
      const s = this.samples[Math.floor(us[i] * this.N) % this.N];
      const group = new THREE.Group();
      // Tall posts lift the board above the cars' rooflines, so all three
      // boards read in the cover frame instead of hiding behind the pack.
      for (const px of [-3.6, 3.6]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.7, 8), postMat);
        post.position.set(px, 1.35, 0);
        post.castShadow = true;
        group.add(post);
      }
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(8, 1.3),
        new THREE.MeshStandardMaterial({ map: bannerTexture(texts[i]), roughness: 0.7 }),
      );
      board.position.set(0, 2.0, 0);
      group.add(board);
      const boardBack = board.clone();
      boardBack.rotation.y = Math.PI;
      group.add(boardBack);
      group.position.set(s.pos.x + s.nor.x * -9.0, 0, s.pos.z + s.nor.z * -9.0);
      // Width runs ALONG the track (tangent), face toward the camera side
      // (+nor): a board whose width runs across the road is edge-on to the
      // cover camera at the pack and reads as a 2 px sliver. rotation.y =
      // atan2(-tan.z, tan.x) puts the plane's width on the tangent and its
      // normal on +nor.
      group.rotation.y = Math.atan2(-s.tan.z, s.tan.x);
      this.group.add(group);
    }
  }

  // A ribbon over a lap range only (u0 → u1, wrapping past 1.0), centred
  // on a lateral offset from the centreline — for the pit lane, which runs
  // along the start straight only, not the whole lap. Same winding and
  // normals as buildRibbon, so it lights the same way.
  buildRibbonRange(halfWidth, y, map, repeatU, u0, u1, lateralOffset) {
    const SEG = 64;
    const positions = new Float32Array((SEG + 1) * 2 * 3);
    const uvs = new Float32Array((SEG + 1) * 2 * 2);
    const normals = new Float32Array((SEG + 1) * 2 * 3);
    const indices = [];
    const span = (((u1 - u0) % 1) + 1) % 1;
    for (let s = 0; s <= SEG; s++) {
      const u = (u0 + (span * s) / SEG) % 1;
      const { i, j, t } = this.sampleAt(u);
      const a = this.samples[i];
      const b = this.samples[j];
      const px = a.pos.x + (b.pos.x - a.pos.x) * t;
      const pz = a.pos.z + (b.pos.z - a.pos.z) * t;
      const nx = a.nor.x + (b.nor.x - a.nor.x) * t;
      const nz = a.nor.z + (b.nor.z - a.nor.z) * t;
      const cx = px + nx * lateralOffset;
      const cz = pz + nz * lateralOffset;
      const o = s * 6;
      positions[o] = cx + nx * halfWidth;
      positions[o + 1] = y;
      positions[o + 2] = cz + nz * halfWidth;
      positions[o + 3] = cx - nx * halfWidth;
      positions[o + 4] = y;
      positions[o + 5] = cz - nz * halfWidth;
      normals[o + 1] = 1;
      normals[o + 4] = 1;
      uvs[s * 4] = (s / SEG) * repeatU;
      uvs[s * 4 + 1] = 0;
      uvs[s * 4 + 2] = (s / SEG) * repeatU;
      uvs[s * 4 + 3] = 1;
      if (s < SEG) {
        const r = s * 2;
        // Same up-facing winding as buildRibbon (see there): the pit lane
        // and apron must be visible from above, not backface-culled.
        indices.push(r, r + 2, r + 1, r + 1, r + 2, r + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0 });
    if (map) mat.map = map;
    else mat.color.setHex(0xffffff);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  // Pit lane on the start straight (Apex only): a real pit lane reads as
  // a race venue from the low cover camera and fills the empty foreground
  // grass between the camera and the road. Everything on the near side
  // stays below the cover sight line (~1.7 m at lateral 11, ~0.99 m at
  // lateral 9.8 to the cars' wheels), so nothing can hide the cars or
  // the start banners.
  buildPitLane() {
    const scene = this.group;
    // Asphalt strip, lateral centre +13.5, 6 m wide, u 0.985 → 0.04.
    this.buildRibbonRange(3.0, 0.01, asphaltTexture(), 24, 0.985, 0.04, 13.5);
    // Paddock apron behind the pit lane, lateral +16.5–23.5: the cover
    // camera sits at lateral +26, so the foreground grass in front of it
    // is this apron instead — the bottom of the frame reads as a pit
    // area, not empty grass. Flat (y 0.008), so it can never hide
    // anything; tyre stacks on it are 0.75 m, far below every sight line.
    // (A near-side crowd was tried first and removed: people standing
    // 4–7 m from a 48° lens loom as giant pillars and cover the PIT LANE
    // board — a flat apron is the fix that cannot occlude.)
    this.buildRibbonRange(3.5, 0.008, asphaltTexture(), 24, 0.985, 0.04, 20.0);
    // Low pit wall between the road and the lane: 0.8 m tall, segmented
    // like the barriers, following the straight.
    const wallGeo = new THREE.BoxGeometry(4.0, 0.8, 0.4);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x9a9da0, roughness: 0.9 });
    const span = 0.055;
    const count = Math.floor((span * this.length) / 4.2);
    const wall = new THREE.InstancedMesh(wallGeo, wallMat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3(1, 1, 1);
    for (let k = 0; k < count; k++) {
      const u = (0.985 + (span * k) / count) % 1;
      const s = this.samples[Math.floor(u * this.N) % this.N];
      const theta = Math.atan2(-s.tan.z, s.tan.x);
      q.setFromAxisAngle(up, theta);
      pos.set(s.pos.x + s.nor.x * 9.8, 0.4, s.pos.z + s.nor.z * 9.8);
      m.compose(pos, q, scl);
      wall.setMatrixAt(k, m);
    }
    wall.instanceMatrix.needsUpdate = true;
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);
    // Tyre stacks on the lane edge.
    const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 1 });
    const tyreGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.75, 12);
    for (const tu of [0.998, 0.02, 0.03]) {
      const s = this.samples[Math.floor(tu * this.N) % this.N];
      const tyre = new THREE.Mesh(tyreGeo, tyreMat);
      tyre.position.set(s.pos.x + s.nor.x * 11.2, 0.38, s.pos.z + s.nor.z * 11.2);
      tyre.castShadow = true;
      scene.add(tyre);
    }
    // Tyre stacks on the apron, alternating the two edges: low pit
    // equipment that textures the foreground without ever looming.
    for (const [tu, lat] of [[0.995, 18], [0.01, 21], [0.02, 18], [0.03, 21], [0.037, 18]]) {
      const s = this.samples[Math.floor(tu * this.N) % this.N];
      const tyre = new THREE.Mesh(tyreGeo, tyreMat);
      tyre.position.set(s.pos.x + s.nor.x * lat, 0.38, s.pos.z + s.nor.z * lat);
      tyre.castShadow = true;
      scene.add(tyre);
    }
    // PIT LANE board under the pack (u 0.0126, the cover capture point):
    // 0.75 m tall, top at ~1.0 m — under the sight line to the cars'
    // wheels (~1.14 m at lateral 11). Double-sided like the start boards.
    const board = new THREE.Group();
    for (const px of [-2.6, 2.6]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.9, 8), wallMat);
      post.position.set(px, 0.45, 0);
      post.castShadow = true;
      board.add(post);
    }
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 0.75),
      new THREE.MeshStandardMaterial({ map: bannerTexture('PIT LANE'), roughness: 0.7 }),
    );
    face.position.set(0, 0.62, 0);
    board.add(face);
    const faceBack = face.clone();
    faceBack.rotation.y = Math.PI;
    board.add(faceBack);
    const bs = this.samples[Math.floor(0.0126 * this.N) % this.N];
    board.position.set(bs.pos.x + bs.nor.x * 11, 0, bs.pos.z + bs.nor.z * 11);
    board.rotation.y = Math.atan2(-bs.tan.z, bs.tan.x);
    scene.add(board);
  }

  buildBarriers() {
    const N = this.N;
    const geo = new THREE.BoxGeometry(4.1, 0.95, 0.45);
    const mat = new THREE.MeshStandardMaterial({ map: barrierTexture(), roughness: 0.9 });
    const mesh = new THREE.InstancedMesh(geo, mat, N * 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3(1, 1, 1);
    let k = 0;
    for (let i = 0; i < N; i++) {
      const s = this.samples[i];
      const theta = Math.atan2(-s.tan.z, s.tan.x);
      q.setFromAxisAngle(up, theta);
      for (const side of [-1, 1]) {
        pos.set(s.pos.x + s.nor.x * side * CONFIG.track.barrierOffset, 0.48, s.pos.z + s.nor.z * side * CONFIG.track.barrierOffset);
        m.compose(pos, q, scl);
        mesh.setMatrixAt(k++, m);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }

  buildBuildings(rng) {
    // Six facades: three window styles x warm/cool lit glass, so no two
    // neighbouring towers read as the same texture.
    const facades = [
      facadeTexture('#8a7f72', '#ffd98a', 0, rng),
      facadeTexture('#5d6b7a', '#ffd98a', 0, rng),
      facadeTexture('#7a4a3a', '#cfe4ff', 1, rng),
      facadeTexture('#4a5a6a', '#ffd98a', 1, rng),
      facadeTexture('#6a5a72', '#ffb08a', 2, rng),
      facadeTexture('#3f4a3a', '#cfe4ff', 2, rng),
    ];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    let placed = 0;
    let attempts = 0;
    while (placed < 42 && attempts < 400) {
      attempts++;
      const i = Math.floor(rng() * this.N);
      const s = this.samples[i];
      const side = placed % 2 === 0 ? 1 : -1;
      const offset = 30 + rng() * 32;
      const w = 12 + rng() * 14;
      const d = 12 + rng() * 14;
      const nearStart = i < 90 || i > this.N - 90;
      const h = nearStart && placed % 9 === 0 ? 55 + rng() * 30 : 9 + rng() * 34;
      const cx = s.pos.x + s.nor.x * side * offset;
      const cz = s.pos.z + s.nor.z * side * offset;
      // On Harbor Loop the dock strip south of the bottom straight belongs
      // to the containers and cranes, not to towers.
      if (this.slug === 'harbor' && cz < -255) continue;
      // Keep clear of the road everywhere.
      let clear = true;
      for (let j = 0; j < this.N; j += 4) {
        const dx = this.samples[j].pos.x - cx;
        const dz = this.samples[j].pos.z - cz;
        if (dx * dx + dz * dz < 17 * 17) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      const tex = pick(rng, facades);
      const mat = new THREE.MeshStandardMaterial({ map: tex.clone(), roughness: 0.9 });
      mat.map.repeat.set(Math.max(1, Math.round(w / 18)), Math.max(1, Math.round(h / 36)));
      mat.map.needsUpdate = true;
      const b = new THREE.Mesh(geo, mat);
      b.scale.set(w, h, d);
      b.position.set(cx, h / 2 - 0.05, cz);
      b.rotation.y = Math.atan2(s.tan.x, s.tan.z) + (rng() - 0.5) * 0.5;
      b.castShadow = true;
      b.receiveShadow = true;
      this.group.add(b);
      (this._buildings = this._buildings || []).push(b);
      placed++;
    }
    // Distant skyline: tall muted slabs far from the circuit so the horizon
    // is a city, not empty grass. Fog hazes them into the distance. Each
    // slab wears one of the six building facades (window grids), so no slab
    // reads as a plain grey board — the texture comes from the facades
    // built above, so no extra rng is drawn and the seeded stream — and
    // the harbour layout that follows it — never moves.
    let skyline = 0;
    let skyAttempts = 0;
    while (skyline < 16 && skyAttempts < 200) {
      skyAttempts++;
      const i = Math.floor(rng() * this.N);
      const s = this.samples[i];
      const side = rng() < 0.5 ? 1 : -1;
      const offset = 260 + rng() * 260;
      const w = 30 + rng() * 34;
      const d = 30 + rng() * 34;
      const h = 45 + rng() * 75;
      const cx = s.pos.x + s.nor.x * side * offset;
      const cz = s.pos.z + s.nor.z * side * offset;
      let clear = true;
      for (let j = 0; j < this.N; j += 4) {
        const dx = this.samples[j].pos.x - cx;
        const dz = this.samples[j].pos.z - cz;
        if (dx * dx + dz * dz < 30 * 30) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      const tex = facades[skyline % facades.length].clone();
      tex.repeat.set(Math.max(1, Math.round(w / 18)), Math.max(1, Math.round(h / 36)));
      tex.needsUpdate = true;
      const b = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
      b.scale.set(w, h, d);
      b.position.set(cx, h / 2 - 0.05, cz);
      b.rotation.y = rng() * Math.PI;
      this.group.add(b);
      skyline++;
    }
  }

  buildLights() {
    const step = 11; // ~45 m apart
    const count = Math.floor(this.N / step);
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 6.8, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a4148, roughness: 0.6, metalness: 0.5 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, count);
    const armGeo = new THREE.BoxGeometry(2.4, 0.09, 0.09);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, count);
    const lampGeo = new THREE.BoxGeometry(0.55, 0.12, 0.22);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0x555555, emissive: 0xfff2c0, emissiveIntensity: 1.4, roughness: 0.4,
    });
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3(1, 1, 1);
    let k = 0;
    for (let n = 0; n < count; n++) {
      const s = this.samples[(n * step) % this.N];
      const side = n % 2 === 0 ? 1 : -1;
      const off = 9.2 * side;
      const px = s.pos.x + s.nor.x * off;
      const pz = s.pos.z + s.nor.z * off;
      const theta = Math.atan2(-s.tan.z, s.tan.x);
      q.setFromAxisAngle(up, theta);
      pos.set(px, 3.4, pz);
      m.compose(pos, q, scl);
      poles.setMatrixAt(k, m);
      // arm reaches from the pole top toward the road
      const ax = px - s.nor.x * side * 1.2;
      const az = pz - s.nor.z * side * 1.2;
      pos.set(ax, 6.75, az);
      m.compose(pos, q, scl);
      arms.setMatrixAt(k, m);
      const lx = px - s.nor.x * side * 2.3;
      const lz = pz - s.nor.z * side * 2.3;
      pos.set(lx, 6.7, lz);
      m.compose(pos, q, scl);
      lamps.setMatrixAt(k, m);
      k++;
    }
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    poles.castShadow = true;
    this.group.add(poles);
    this.group.add(arms);
    this.group.add(lamps);
  }

  buildTrees(rng) {
    const count = 150;
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.19, 2.4, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const leafGeo = new THREE.IcosahedronGeometry(1.9, 1);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, count * 2);
    // Pines: a second canopy shape, so the trees do not all read as the
    // same lollipop. One in ten trees is a pine, one in nine an autumn
    // orange round tree — the type comes from the placement index, never
    // from rng(), so the seeded RNG stream (and the harbour layout that
    // follows it) never moves.
    const pineGeo = new THREE.ConeGeometry(1.7, 4.4, 8);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
    const pines = new THREE.InstancedMesh(pineGeo, pineMat, 24);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3(1, 1, 1);
    const col = new THREE.Color();
    let placed = 0;
    let leafIdx = 0;
    let pineIdx = 0;
    let guard = 0;
    while (placed < count && guard < 3000) {
      guard++;
      const i = Math.floor(rng() * this.N);
      const s = this.samples[i];
      const side = rng() < 0.5 ? 1 : -1;
      const off = 11 + rng() * 30;
      const x = s.pos.x + s.nor.x * side * off;
      const z = s.pos.z + s.nor.z * side * off;
      // Harbor dock strip stays clear for containers and cranes.
      if (this.slug === 'harbor' && z < -255) continue;
      // The Apex pit lane (u 0.985–0.04, lateral +10.5–16.5) stays clear
      // of trees: a trunk growing through the asphalt would read as a
      // bug. The check draws no rng, so the seeded stream never moves.
      if (this.slug === 'apex' && side === 1 && off <= 16.5 && (i / this.N >= 0.985 || i / this.N <= 0.04)) continue;
      let clear = true;
      for (let j = 0; j < this.N; j += 6) {
        const dx = this.samples[j].pos.x - x;
        const dz = this.samples[j].pos.z - z;
        if (dx * dx + dz * dz < 11 * 11) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      const sc = 0.8 + rng() * 0.7;
      pos.set(x, 1.2 * sc, z);
      scl.set(sc, sc, sc);
      m.compose(pos, q, scl);
      trunks.setMatrixAt(placed, m);
      // One rng() call per placed tree, exactly as before, so the stream
      // is identical whether the tree is round, pine or autumn.
      const green = 0.32 + rng() * 0.2;
      if (placed % 10 === 4) {
        col.setRGB(0.14 + green * 0.1, 0.26 + green * 0.12, 0.16);
        pos.set(x, (2.4 + 2.0) * sc, z);
        scl.set(sc, sc, sc);
        m.compose(pos, q, scl);
        pines.setMatrixAt(pineIdx, m);
        pines.setColorAt(pineIdx, col);
        pineIdx++;
      } else {
        if (placed % 9 === 7) col.setRGB(0.72 + green * 0.1, 0.38 + green * 0.08, 0.12);
        else col.setRGB(green * 0.55, green, green * 0.45);
        pos.set(x, (2.4 + 1.2) * sc, z);
        scl.set(sc, sc * 1.15, sc);
        m.compose(pos, q, scl);
        leaves.setMatrixAt(leafIdx, m);
        leaves.setColorAt(leafIdx, col);
        pos.set(x + 0.9 * sc, (2.4 + 0.4) * sc, z + 0.5 * sc);
        scl.set(sc * 0.62, sc * 0.62, sc * 0.62);
        m.compose(pos, q, scl);
        leaves.setMatrixAt(leafIdx + 1, m);
        leaves.setColorAt(leafIdx + 1, col);
        leafIdx += 2;
      }
      placed++;
    }
    trunks.count = placed;
    leaves.count = leafIdx;
    pines.count = pineIdx;
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    pines.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
    trunks.castShadow = true;
    leaves.castShadow = true;
    pines.castShadow = true;
    this.group.add(trunks);
    this.group.add(leaves);
    this.group.add(pines);
  }

  buildGrandstands() {
    const seatTex = seatsTexture();
    const standMat = new THREE.MeshStandardMaterial({ map: seatTex, roughness: 0.9 });
    const structMat = new THREE.MeshStandardMaterial({ color: 0x8f979e, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d3a5f, roughness: 0.6, metalness: 0.3 });
    const mkStand = (u, side, steps, length, dist = 17) => {
      const s = this.samples[Math.floor(u * this.N) % this.N];
      const theta = Math.atan2(s.tan.x, s.tan.z);
      const group = new THREE.Group();
      for (let st = 0; st < steps; st++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(length, 1.25, 2.6), st === 0 ? structMat : standMat);
        step.position.set(0, 0.62 + st * 1.25, st * 2.6);
        step.castShadow = true;
        step.receiveShadow = true;
        group.add(step);
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 2, 0.25, steps * 2.6 + 2), roofMat);
      roof.position.set(0, 1.25 * steps + 1.6, (steps * 2.6) / 2);
      roof.castShadow = true;
      group.add(roof);
      for (const px of [-length / 2 + 1, length / 2 - 1]) {
        for (const pz of [0.5, steps * 2.6 - 0.5]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.25 * steps + 1.6, 8), structMat);
          post.position.set(px, (1.25 * steps + 1.6) / 2, pz);
          group.add(post);
        }
      }
      const baseX = s.pos.x + s.nor.x * side * dist;
      const baseZ = s.pos.z + s.nor.z * side * dist;
      group.position.set(baseX, 0, baseZ);
      // Steps rise away from the track: local +Z must point along nor * side.
      group.rotation.y = Math.atan2(-s.tan.z * side, s.tan.x * side);
      this.group.add(group);
    };
    mkStand(0.975, 1, 5, 44);
    mkStand(0.03, -1, 3, 30);
    // Far-side stand right behind the pack at the cover capture (u ≈
    // 0.0126): a crowd fills the background behind the cars instead of
    // empty grass, so the cover reads as a race in front of a crowd.
    mkStand(0.0126, -1, 5, 44, 19);
  }
}
