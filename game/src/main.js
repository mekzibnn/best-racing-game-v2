// Apex Street GP 2 — bootstrap: renderer, lights, world, cars, race loop.
// URL modes: ?shot=cover|chase|cockpit|finish&seed=1[&track=harbor] runs an
// autopilot race and sets window.__shotReady when the frame is worth
// capturing; otherwise the title screen waits for the player to pick a car
// and a circuit and press START.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { CENTRELINE, TRACK_LENGTH_M, HARBOR_CENTRELINE, HARBOR_LENGTH_M } from './track-data.js';
import { Track } from './track.js';
import { RaceCar } from './cars.js';
import { Driver, resolveBumps, slipstreamFlags } from './drive.js';
import { Race } from './race.js';
import { Input } from './input.js';
import { Hud, formatTime } from './hud.js';
import { CameraRig } from './camera.js';
import { EngineAudio } from './audio.js';
import { Smoke } from './smoke.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || 1);
// ?fast=1: same wall-clock stepping as shot mode, but with the menu and
// real player input — for playtesting on a slow software renderer, where
// one rendered frame can take seconds and real-time dt would crawl.
const FAST = params.get('fast') === '1';

const TRACK_DEFS = {
  apex: {
    slug: 'apex', name: 'APEX STREET GP',
    subtitle: 'Harbour City Street Circuit · 5.891 km · 18 corners',
    points: CENTRELINE, lengthM: TRACK_LENGTH_M,
  },
  harbor: {
    slug: 'harbor', name: 'HARBOR LOOP',
    subtitle: 'Harbour Front Circuit · 2.828 km · 8 corners',
    points: HARBOR_CENTRELINE, lengthM: HARBOR_LENGTH_M,
  },
};

const loadingEl = document.getElementById('loading');
const menuEl = document.getElementById('menu');
const resultsEl = document.getElementById('results');
const pausedEl = document.getElementById('paused');

window.addEventListener('error', (e) => {
  if (loadingEl) {
    loadingEl.style.display = 'flex';
    loadingEl.textContent = `Error: ${e.message}`;
  }
});

// ------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5e0);
scene.fog = new THREE.Fog(0x9fc3e8, 260, 1500);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 4000);
camera.position.set(0, 8, -20);

const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x4a7a3a, 0.95);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -140;
sun.shadow.camera.right = 140;
sun.shadow.camera.top = 140;
sun.shadow.camera.bottom = -140;
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 900;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(sun.target);

// In screenshot mode the render loop can be very slow (software GL), so the
// simulation runs on a fixed 1/60 s timestep driven by wall-clock time:
// the race reaches its capture point in real seconds, not render frames.
if (SHOT) {
  renderer.setPixelRatio(1);
  sun.shadow.mapSize.set(1024, 1024);
}

// Two circuits share one scene; only the active track's group is visible.
const tracks = {};
for (const [slug, def] of Object.entries(TRACK_DEFS)) {
  tracks[slug] = new Track(scene, def);
  tracks[slug].buildWorld(SEED);
}
let activeTrackSlug = 'apex';
let track = tracks.apex;
tracks.harbor.group.visible = false;

const smoke = new Smoke(scene);
const cars = CONFIG.cars.map((def) => new RaceCar(def, track, false));
const input = new Input();
const hud = new Hud();
hud.setTrack(track);
const rig = new CameraRig(camera, track);
const audio = new EngineAudio();

let drivers = [];
let race = null;
let selectedSlug = 'falcon';
let shotReadyAt = null;
let shotDone = false;
let lastCount = 4;
let smokeTimer = 0;

function playerDriver() {
  return drivers.find((d) => d.isPlayer);
}

function setActiveTrack(slug) {
  activeTrackSlug = slug;
  track = tracks[slug];
  for (const t of Object.values(tracks)) t.group.visible = t === track;
  rig.track = track;
  hud.setTrack(track);
  for (const car of cars) car.track = track;
  for (const d of drivers) d.track = track;
}

function buildMenu() {
  const trackWrap = document.getElementById('track-cards');
  trackWrap.innerHTML = '';
  for (const [slug, def] of Object.entries(TRACK_DEFS)) {
    const card = document.createElement('button');
    card.className = 'track-card' + (slug === activeTrackSlug ? ' selected' : '');
    card.innerHTML =
      `<span class="track-name">${def.name}</span>` +
      `<span class="track-sub">${def.subtitle}</span>`;
    card.addEventListener('click', () => {
      setActiveTrack(slug);
      document.querySelectorAll('.track-card').forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
    });
    trackWrap.appendChild(card);
  }
  const wrap = document.getElementById('car-cards');
  wrap.innerHTML = '';
  for (const def of CONFIG.cars) {
    const card = document.createElement('button');
    card.className = 'car-card' + (def.slug === selectedSlug ? ' selected' : '');
    card.innerHTML =
      `<span class="car-chip" style="background:#${def.color.toString(16).padStart(6, '0')}"></span>` +
      `<span class="car-name">${def.name}</span>` +
      `<span class="car-num">#${def.number} · ${def.tagline}</span>`;
    card.addEventListener('click', () => {
      selectedSlug = def.slug;
      audio.ensure();
      document.querySelectorAll('.car-card').forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
    });
    wrap.appendChild(card);
  }
  document.getElementById('btn-start').addEventListener('click', () => {
    audio.ensure();
    startRace();
  });
  document.getElementById('btn-again').addEventListener('click', () => startRace());
}

function startRace() {
  for (const car of cars) {
    car.isPlayer = car.def.slug === selectedSlug;
    if (car.isPlayer) car.enableCockpit();
  }
  if (!drivers.length) {
    drivers = cars.map((car) => new Driver(car, track, car.isPlayer, car.def));
    for (const car of cars) scene.add(car.group);
    race = new Race(
      drivers,
      (driver, lapTime) => {
        const next = driver.lap; // laps completed; the lap starting now
        if (next >= CONFIG.totalLaps) {
          hud.showMessage(`FINISH — LAP ${next} ${formatTime(lapTime)}`, 4);
        } else {
          const g = CONFIG.lapGimmicks[next];
          hud.showMessage(`LAP ${next + 1} — ${g.title} · ${g.desc}`, 3.5);
        }
      },
      (results) => showResults(results),
    );
  }
  resultsEl.style.display = 'none';
  menuEl.style.display = 'none';
  document.getElementById('hud').style.display = 'block';
  race.start();
  rig.setMode(SHOT === 'cockpit' ? 'cockpit' : 'chase');
  lastCount = 4;
}

function showResults(results) {
  document.getElementById('res-pos').textContent = `${results.position}${['st', 'nd', 'rd', 'th'][results.position - 1] ?? 'th'} place`;
  document.getElementById('res-time').textContent = `Total time ${formatTime(results.totalTime)}`;
  document.getElementById('res-best').textContent = `Best lap ${formatTime(results.bestLap)}`;
  const table = document.getElementById('res-table');
  let html =
    '<tr><td></td><td style="color:#9fc3e8;font-size:12px;letter-spacing:1px">DRIVER</td>' +
    '<td class="best" style="color:#9fc3e8;font-size:12px;letter-spacing:1px">BEST LAP</td>' +
    '<td class="time" style="color:#9fc3e8;font-size:12px;letter-spacing:1px">TIME / GAP</td></tr>';
  for (const row of results.table) {
    const hex = `#${row.color.toString(16).padStart(6, '0')}`;
    const time = row.gap === null ? formatTime(results.totalTime) : `+${row.gap.toFixed(3)}`;
    html +=
      `<tr class="${row.pos === results.position ? 'me' : ''}">` +
      `<td class="num">P${row.pos}</td>` +
      `<td><span class="res-dot" style="background:${hex}"></span>${row.name.toUpperCase()} #${row.number}</td>` +
      `<td class="best">${formatTime(row.bestLap)}</td>` +
      `<td class="time">${time}</td></tr>`;
  }
  table.innerHTML = html;
  document.getElementById('res-laps').textContent =
    'Your laps: ' + results.laps.map((t, i) => `Lap ${i + 1} — ${formatTime(t)}`).join('  ·  ');
  resultsEl.style.display = 'flex';
  audio.beep(880, 0.3);
  audio.beep(1174, 0.3, 0.25);
  audio.beep(1568, 0.5, 0.5);
}

// One-shot keys.
input.onKey = (code) => {
  if (code === 'KeyC' && race && race.state !== 'menu') {
    hud.showMessage(`Camera ${rig.cycle().toUpperCase()}`, 1.2);
  }
  if (code === 'KeyR' && race && race.state !== 'menu') startRace();
  if (code === 'KeyM') {
    audio.setMuted(!audio.muted);
    hud.showMessage(audio.muted ? 'Sound off' : 'Sound on', 1.2);
  }
  if (code === 'KeyP' || code === 'Escape') {
    if (!race) return;
    if (race.state === 'paused') {
      race.resume();
      pausedEl.style.display = 'none';
    } else {
      race.pause();
      pausedEl.style.display = 'flex';
    }
  }
  if (code === 'Enter' && race && race.state === 'menu') startRace();
};

// ------------------------------------------------------------ shot modes
function setupShotMode() {
  if (!SHOT) return;
  if (params.get('track') === 'harbor') setActiveTrack('harbor');
  selectedSlug = 'falcon';
  startRace();
  race.countdownT = 0.01; // skip the countdown: go straight to green
  if (SHOT === 'cover') {
    rig.setMode('cover');
    shotReadyAt = 3.5; // pack mid-straight, ~120 km/h
  } else if (SHOT === 'chase') {
    // Lap 2 on HARBOR LOOP: the player sits mid-pack with a rival tucked
    // 14 m ahead, so the SLIPSTREAM SURGE gimmick reads in the frame
    // (tucked behind a rival, boost charging double). Lap times are exact,
    // so the HUD clock is lap 1 + lap 2 elapsed everywhere it shows.
    const player = playerDriver();
    player.lap = 1;
    player.u = 0.55;
    player.lateral = -1.0;
    player.speed = 72;
    player.passedHalf = true;
    player.totalProgress = 1.55;
    player.lapSeen = 1;
    player.lapStartT = 58.4;
    player.bestLap = 58.4;
    player.lapTimes = [58.4];
    race.playerLapSeen = 1;
    race.raceTime = 64.4;
    race.clockOffset = 0;
    race.lapStart = 58.4;
    race.lapStartSet = true;
    race.lapTimes = [58.4];
    race.bestLap = 58.4;
    race.lastLap = 58.4;
    drivers
      .filter((d) => !d.isPlayer)
      .forEach((d, i) => {
        // Azure sits 14 m ahead of the player (the slipstream car); the
        // other two spread around the pack.
        const spots = [
          { u: 0.555, lateral: -1.0, speed: 72, best: 59.1 },
          { u: 0.53, lateral: 1.8, speed: 71, best: 60.2 },
          { u: 0.585, lateral: 2.4, speed: 73, best: 61.0 },
        ];
        const s = spots[i];
        d.u = s.u;
        d.lateral = s.lateral;
        d.lap = 1;
        d.speed = s.speed;
        d.totalProgress = 1 + s.u;
        d.passedHalf = true;
        d.lapSeen = 1;
        d.lapStartT = 58.4;
        d.bestLap = s.best;
        d.lapTimes = [s.best];
      });
    rig.setMode('chase');
    shotReadyAt = 68.4; // ~4 s into lap 2, boost charged and boosting
  } else if (SHOT === 'cockpit') {
    rig.setMode('cockpit');
    shotReadyAt = 10;
  } else if (SHOT === 'finish') {
    // Final lap: the player sits 2nd, ~300 m from the line, and fights for it.
    // Lap times are exact full laps and the clock offset is zero, so the
    // total time is precisely the sum of the three laps everywhere it shows.
    const player = playerDriver();
    player.lap = 2;
    player.u = 0.948;
    player.speed = 78;
    player.passedHalf = true;
    player.totalProgress = 2.948;
    player.lapSeen = 2;
    player.lapStartT = 184.4;
    player.bestLap = 91.8;
    player.lapTimes = [91.8, 92.6];
    race.playerLapSeen = 2;
    race.raceTime = 276.0;
    race.clockOffset = 0;
    race.lapStart = 184.4;
    race.lapStartSet = true;
    race.lapTimes = [91.8, 92.6];
    race.bestLap = 91.8;
    race.lastLap = 92.6;
    drivers
      .filter((d) => !d.isPlayer)
      .forEach((d, i) => {
        d.u = 0.92 + i * 0.01;
        d.lap = 2;
        d.speed = 76 + i;
        d.totalProgress = 2 + d.u;
        d.passedHalf = true;
        d.lapSeen = 2;
        d.lapStartT = 276.0;
        d.bestLap = [92.104, 92.887, 93.451][i];
        d.lapTimes = [d.bestLap];
      });
    rig.setMode('chase');
    shotReadyAt = null; // ready when the player finishes
  }
}

function shotCheck() {
  if (!SHOT || shotDone || !race) return;
  if (SHOT === 'finish') {
    if (race.state === 'finished' || race.raceTime > 14) {
      shotDone = true;
      window.__shotReady = true;
    }
    return;
  }
  if (shotReadyAt !== null && race.state === 'racing' && race.raceTime >= shotReadyAt) {
    shotDone = true;
    window.__shotReady = true;
  }
}

// ------------------------------------------------------------ main loop
const clock = new THREE.Clock();
let frames = 0;

function stepSim(dt) {
  const player = playerDriver();
  if (race && race.state === 'countdown') {
    const n = Math.ceil(race.countdownT - 0.6);
    if (n !== lastCount && n >= 1 && n <= 3) {
      lastCount = n;
      hud.showCountdown(String(n));
      audio.beep(440, 0.14);
    }
    if (race.countdownT <= 0.6 && lastCount !== 0) {
      lastCount = 0;
      hud.showCountdown('GO!');
      audio.beep(880, 0.3);
      setTimeout(() => hud.showCountdown(''), 700);
    }
  }

  if (race && (race.state === 'racing' || race.state === 'countdown')) {
    const auto = !!SHOT;
    slipstreamFlags(drivers);
    for (const d of drivers) {
      if (race.state !== 'racing') continue;
      if (d.isPlayer && !auto) d.updatePlayer(dt, input);
      else d.updateAuto(dt, player ? player.totalProgress : null);
    }
    if (race.state === 'racing') resolveBumps(drivers);
    race.update(dt);
  }
  if (race && race.state === 'racing') {
    // Shot staging: boost hard into the capture so the smoke, the speed
    // lines and the BOOSTING! state all read in the frame.
    if (SHOT && shotReadyAt !== null && race.raceTime >= shotReadyAt - 1.5) {
      const pl = playerDriver();
      if (pl) {
        pl.boost = 100;
        pl.boosting = true;
      }
    }
    smokeTimer += dt;
    if (smokeTimer >= 0.06) {
      smokeTimer = 0;
      for (const d of drivers) {
        if (d.boosting || (d.isPlayer && input.handbrake)) {
          // One puff per rear wheel.
          for (const side of [-0.9, 0.9]) {
            const p = new THREE.Vector3();
            d.track.pointAt(d.u - 2.2 / d.track.length, d.lateral + side, p);
            smoke.spawn(p);
          }
        }
      }
    }
  }
  smoke.update(dt);
  shotCheck();
}

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  // Shot/fast mode: advance the sim in fixed 1/60 steps from wall-clock
  // time so a slow software renderer still reaches the capture point on
  // schedule.
  const stepping = SHOT || FAST;
  const steps = stepping ? Math.max(1, Math.min(120, Math.round(Math.min(2.0, rawDt) / (1 / 60)))) : 1;
  const dt = stepping ? 1 / 60 : Math.min(0.05, rawDt);
  for (let s = 0; s < steps; s++) stepSim(dt);

  const player = playerDriver();
  if (player) {
    // Sun follows the player so shadows stay crisp around the cars.
    const pp = player.car.group.position;
    sun.position.set(pp.x + 150, 230, pp.z + 90);
    sun.target.position.set(pp.x, 0, pp.z);
    sun.target.updateMatrixWorld();
    // Wheel spin and camera smoothing follow simulation time, not render
    // time, so a slow renderer never leaves the chase camera behind.
    const simDt = stepping ? steps / 60 : Math.min(0.05, rawDt);
    for (const d of drivers) {
      d.car.updateVisual(d, simDt, rig.mode);
    }
    rig.update(simDt, player.car, player.u);
    // Speed stretches the field of view: velocity you feel, even in a still.
    const norm = Math.min(1, Math.abs(player.speed) / (CONFIG.player.topSpeed + 16));
    const targetFov = 62 + norm * 9 + (player.boosting ? 4 : 0);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    hud.update(Math.min(0.05, rawDt), race, drivers, rig.mode);
    audio.update(player.speed, CONFIG.player.topSpeed, race.state === 'racing');
  } else if (cars[0]) {
    rig.mode = 'menu';
    rig.update(Math.min(0.05, rawDt), cars[0]);
  }

  renderer.render(scene, camera);
  if (++frames === 3) window.__gameReady = true;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  hud.resizeFx();
});

// ------------------------------------------------------------ boot
buildMenu();
Promise.all(cars.map((c) => c.load()))
  .then(() => {
    loadingEl.style.display = 'none';
    if (SHOT) {
      setupShotMode();
    } else {
      rig.mode = 'menu';
      menuEl.style.display = 'flex';
    }
    animate();
  })
  .catch((err) => {
    loadingEl.style.display = 'flex';
    loadingEl.textContent = `Failed to load cars: ${err.message}`;
  });
