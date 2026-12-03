// Slipstream GP — bootstrap: renderer, lights, world, cars, race loop.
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
    subtitle: 'Harbour City Street Circuit · 5.891 km · 16 named corners · 3 sectors',
    points: CENTRELINE, lengthM: TRACK_LENGTH_M,
  },
  harbor: {
    slug: 'harbor', name: 'HARBOR LOOP',
    subtitle: 'Harbour Front Circuit · 2.828 km · 8 named corners · 3 sectors · docks & cranes',
    points: HARBOR_CENTRELINE, lengthM: HARBOR_LENGTH_M,
  },
};

// Per-lap atmosphere — "3 laps, 3 skies": the sun sets as the race goes
// on. Lap 1 morning sun, lap 2 golden hour, lap 3 dusk. The blend is
// driven by sim time (raceTime since the lap started), never by render
// frames, so a frozen shot is identical on every run. The sky names ride
// in the lap-gimmick descs (config.js), so the HUD names the event the
// scene shows.
const ATMOS = [
  { top: 0x2f6fc2, mid: 0x7fb2e5, bot: 0xd8ecf7, fog: 0x9fc3e8, sun: 0xfff2dd, sunI: 2.4, hemi: 0xbfd9ff, hemiI: 0.95, disc: 0xfff8dc, glow: 0.32 },
  { top: 0x274f8f, mid: 0xe8973f, bot: 0xf7cf8a, fog: 0xe0a878, sun: 0xffb347, sunI: 2.0, hemi: 0xffd9a0, hemiI: 0.8, disc: 0xffd27a, glow: 0.4 },
  { top: 0x0e1238, mid: 0xa03a68, bot: 0xff7a26, fog: 0x6a4468, sun: 0xff8c42, sunI: 1.15, hemi: 0x8a7ab8, hemiI: 0.5, disc: 0xff8a1e, glow: 0.62 },
];
const _ac1 = new THREE.Color();
const _ac2 = new THREE.Color();
function applyAtmosphere() {
  const player = playerDriver();
  const lap = player ? Math.min(player.lap, 2) : 0;
  const prev = Math.max(0, lap - 1);
  let t = 1;
  if (race && race.lapStartSet) {
    t = Math.min(1, Math.max(0, (race.raceTime - race.lapStart) / 4));
  }
  const A = ATMOS[prev];
  const B = ATMOS[lap];
  const mix = (key, target) => {
    _ac1.setHex(A[key]);
    _ac2.setHex(B[key]);
    target.copy(_ac1).lerp(_ac2, t);
  };
  if (track.sky) {
    mix('top', track.sky.mat.uniforms.top.value);
    mix('mid', track.sky.mat.uniforms.mid.value);
    mix('bot', track.sky.mat.uniforms.bot.value);
    mix('disc', track.sky.discMat.color);
    track.sky.glowMat.opacity = A.glow + (B.glow - A.glow) * t;
  }
  mix('fog', scene.fog.color);
  mix('sun', sun.color);
  sun.intensity = A.sunI + (B.sunI - A.sunI) * t;
  mix('hemi', hemi.color);
  hemi.intensity = A.hemiI + (B.hemiI - A.hemiI) * t;
}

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
// The harbor gets its own world seed, so its towers, trees and containers
// differ from the Apex circuit's city.
const tracks = {};
for (const [slug, def] of Object.entries(TRACK_DEFS)) {
  tracks[slug] = new Track(scene, def);
  tracks[slug].buildWorld(SEED + (slug === 'harbor' ? 7 : 0));
}
// Debug hook: the detected named corners per circuit.
window.__corners = {
  apex: tracks.apex.corners,
  harbor: tracks.harbor.corners,
};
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
// Shot freeze: once the shot fires, the sim takes no more steps, so the
// screenshot shows the exact staged moment, not wherever the sim drifted
// to during the screenshotter's polling delay (that drift used to swing
// the capture by several sim-seconds).
let shotFrozen = false;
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
  const bs = results.bestSectors;
  document.getElementById('res-sectors').textContent =
    bs && bs[0] !== null
      ? `Best sectors: S1 ${formatTime(bs[0])} · S2 ${formatTime(bs[1])} · S3 ${formatTime(bs[2])}`
      : '';
  // Slipstream Cup standings: points scored from this race (25/18/15/12),
  // round 1 of 2 on the circuit just raced, round 2 on the other one.
  const otherSlug = activeTrackSlug === 'apex' ? 'harbor' : 'apex';
  document.getElementById('res-cup-head').textContent =
    `${CONFIG.cup.name} · ROUND 1 OF ${CONFIG.cup.rounds} — ${track.displayName}`;
  document.getElementById('res-cup-next').textContent =
    `NEXT ROUND: ${TRACK_DEFS[otherSlug].name} · 25 PTS FOR THE WIN`;
  let cupHtml =
    '<tr><td></td><td style="color:#9fc3e8;font-size:11px;letter-spacing:1px">DRIVER</td>' +
    '<td class="pts" style="color:#9fc3e8;font-size:11px;letter-spacing:1px">PTS</td></tr>';
  for (const row of results.cupTable) {
    const hex = `#${row.color.toString(16).padStart(6, '0')}`;
    cupHtml +=
      `<tr class="${row.pos === results.position ? 'me' : ''}">` +
      `<td class="num">P${row.pos}</td>` +
      `<td><span class="res-dot" style="background:${hex}"></span>${row.name.toUpperCase()} #${row.number}</td>` +
      `<td class="pts">${row.points}</td></tr>`;
  }
  document.getElementById('res-cup-table').innerHTML = cupHtml;
  // Medals earned from real race data only (see race.js).
  const medalDef = {
    win: ['★', 'RACE WIN', 'P1 — took the flag'],
    fastest: ['⚡', 'FASTEST LAP', formatTime(results.bestLap)],
    sweep: ['◉', 'SECTOR SWEEP', 'all 3 best sectors, one lap'],
  };
  document.getElementById('res-medals').innerHTML = results.medals
    .map((m) => {
      const [icon, name, desc] = medalDef[m.kind];
      return (
        `<div class="medal"><span class="medal-icon">${icon}</span>` +
        `<span class="medal-name">${name}</span>` +
        `<span class="medal-desc">${desc}</span></div>`
      );
    })
    .join('');
  // Rival ladder: the three named rivals, ordered by skill, with the trait
  // each one races by — the bosses of the cup. Each row also carries its
  // boss phase (Storm 1, Azure 2, Volt 3 ★), so the ladder reads as three
  // phases of one boss system, matching the HUD boss line.
  const ladder = CONFIG.cars
    .filter((c) => c.slug !== selectedSlug)
    .sort((a, b) => b.skill - a.skill)
    .map((c) => {
      const hex = `#${c.color.toString(16).padStart(6, '0')}`;
      const trait = CONFIG.traits[c.slug] || c.tagline.toUpperCase();
      const phase = CONFIG.bossPhases.find((b) => b.slug === c.slug);
      const phaseTag = phase ? ` · ${phase.tag}` : '';
      return (
        `<div class="ladder-row"><span class="res-dot" style="background:${hex}"></span>` +
        `<span class="ladder-name">${c.name.toUpperCase()} #${c.number}</span>` +
        `<span class="ladder-trait">${trait}${phaseTag}</span>` +
        `<span class="ladder-skill">${(c.skill * 100).toFixed(1)}</span></div>`
      );
    })
    .join('');
  document.getElementById('res-ladder').innerHTML = ladder;
  // The results panel carries every number now (table, laps, sectors,
  // cup, medals) — hide the race HUD behind it, so no HUD panel peeks
  // out from behind the card and the stale "LAP 3/3 · S1" header is gone.
  document.getElementById('hud').style.display = 'none';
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
    // The cover is the title screen of the entry: the game name rides
    // over the race, with the content catalogue under it.
    // ?t=<seconds> overrides the capture moment, for probing which
    // moment shows the four-car pack as the cleanest side-profile row.
    document.getElementById('hud-title').style.display = 'block';
    rig.setMode('cover');
    shotReadyAt = params.get('t') ? Number(params.get('t')) : 4.7; // pack as a clean side-profile row, ~154 km/h (frozen)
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
    // Sector splits for lap 1 (58.400): S1 19.200 + S2 19.600 + S3 19.600.
    // Lap 2 is in S2 at staging (u 0.55), so S2 started at 58.4 + 19.2.
    race.bestSectors = [19.2, 19.6, 19.6];
    race.lastSectors = [19.2, 19.6, 19.6];
    race._sectorIdx = 1;
    race._sectorStartT = 77.6;
    race._curSplits = [19.2, null, null];
    // Slipstream chain staged at 2: one duel engagement in the staged
    // lap 1, one in progress now in lap 2 — the chain counts duel
    // engagements this race, and the staged lap-1 race was fought the
    // same way (tucked behind a rival, boost charging double). _prevDuel
    // starts true so the in-progress duel is not counted a second time
    // on the first frame.
    race.chain = 2;
    race._prevDuel = true;
    // Smoke: the player and the slipstream car ahead both leave a visible
    // tyre-smoke trail, without changing their speed.
    player.smokeTrail = true;
    const azure = drivers.find((d) => d.def.slug === 'azure');
    if (azure) azure.smokeTrail = true;
    rig.setMode('chase');
    // Capture while the +150 gantry crane is still ahead of the player
    // (the player passes it near u 0.73): at 69.0 the player is near
    // u 0.68, the crane ~150 m ahead and big in the frame, dead ahead.
    // The sim freezes at this point, so the capture cannot drift past it.
    shotReadyAt = 69.0;
  } else if (SHOT === 'cockpit') {
    rig.setMode('cockpit');
    shotReadyAt = 11.7; // same moment as the last good cockpit frame (frozen)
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
    // Sector splits, staged to match the lap times exactly:
    // lap 1 (91.800): S1 29.400 + S2 30.900 + S3 31.500;
    // lap 2 (92.600): S1 30.000 + S2 31.100 + S3 31.500;
    // lap 3 (96.033): S1 30.100 + S2 31.400 + S3 34.533.
    // Lap 3 is in S3 at staging (u 0.948); S3 started at 184.4 + 30.1 + 31.4.
    race.bestSectors = [29.4, 30.9, 31.5];
    race.lastSectors = [30.0, 31.1, 31.5];
    race._sectorIdx = 2;
    race._sectorStartT = 245.9;
    race._curSplits = [30.1, 31.4, null];
    rig.setMode('chase');
    shotReadyAt = null; // ready when the player finishes
  }
}

// Debug hook: where the camera and the player are when the shot fires, so
// a probe can tell which world landmarks are actually in frame.
function snapshotShotState() {
  const p = playerDriver();
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  window.__shotState = {
    playerU: p ? p.u : null,
    playerPos: p ? [p.car.group.position.x, p.car.group.position.y, p.car.group.position.z] : null,
    camPos: [camera.position.x, camera.position.y, camera.position.z],
    camDir: [dir.x, dir.y, dir.z],
    fov: camera.fov,
    // Every driver's lap position, so a probe can check the tower order
    // against the cars' actual road positions.
    drivers: drivers.map((d) => ({
      slug: d.def.slug, u: +d.u.toFixed(4), lap: d.lap, tp: +d.totalProgress.toFixed(4),
    })),
  };
}

function shotCheck() {
  if (!SHOT || shotDone || !race) return;
  if (SHOT === 'finish') {
    // Ready only when the player actually finishes: the results panel
    // appears at the finish, and the shot must show it. (A raceTime
    // fallback would fire immediately here — the finish staging starts the
    // clock at 276 s — and the capture would land before the line.)
    if (race.state === 'finished') {
      shotDone = true;
      shotFrozen = true;
      window.__shotReady = true;
      snapshotShotState();
    }
    return;
  }
  if (shotReadyAt !== null && race.state === 'racing' && race.raceTime >= shotReadyAt) {
    shotDone = true;
    shotFrozen = true;
    window.__shotReady = true;
    snapshotShotState();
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
    if (smokeTimer >= 0.05) {
      smokeTimer = 0;
      for (const d of drivers) {
        // Boosting, handbraking, or a staged smoke trail: one puff per
        // rear wheel, so the drift reads in a still frame.
        if (d.boosting || d.smokeTrail || (d.isPlayer && input.handbrake)) {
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
  // A frozen shot takes no more sim steps: the capture shows the exact
  // staged moment, however long the screenshotter takes to poll it.
  for (let s = 0; s < steps && !shotFrozen; s++) stepSim(dt);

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
    // The cover camera looks at the pack centre, not at the player, so
    // the spread four-car pack stays centred in the side profile.
    const packU = drivers.length
      ? drivers.reduce((s, d) => s + d.u, 0) / drivers.length
      : player.u;
    rig.update(simDt, player.car, player.u, packU);
    // Speed stretches the field of view: velocity you feel, even in a still.
    // The cover is a long-lens side profile instead: a narrower field of
    // view keeps the spread pack in frame and the silhouettes near-parallel.
    const norm = Math.min(1, Math.abs(player.speed) / (CONFIG.player.topSpeed + 16));
    const targetFov = rig.mode === 'cover' ? 48 : 62 + norm * 9 + (player.boosting ? 4 : 0);
    applyAtmosphere();
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    hud.update(Math.min(0.05, rawDt), race, drivers, rig.mode);
    audio.update(player.speed, CONFIG.player.topSpeed, race.state === 'racing');
    // Keep the debug snapshot current, so a probe reads the camera at
    // capture time, not at the earlier __shotReady moment.
    if (SHOT) snapshotShotState();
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
