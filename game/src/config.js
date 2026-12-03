// Slipstream GP — shared tuning and content constants.
// The circuit is an original street circuit, "Apex Street GP", traced from
// the real Silverstone centreline (5,891 m, 18 corners, clockwise, start on
// the Hamilton Straight). No real F1 names are used anywhere in the game:
// corner names are invented harbour-city names, in track order.
export const CONFIG = {
  circuitName: 'SLIPSTREAM GP',
  circuitSubtitle: 'Tuck in · Charge up · Burn them on the straight — 2 circuits · 4 GT cars · slipstream boost · 3 laps, 3 skies',
  totalLaps: 3,
  // Sectors: three splits per lap, measured at 1/3 and 2/3 of the lap by
  // distance. The HUD shows the best S1/S2/S3 and the results screen the
  // best sectors of the race.
  sectors: { bounds: [1 / 3, 2 / 3] },
  // Named corners, in track order (u increasing from the start line).
  // Detection picks them up from the corner-speed minima, so the list is
  // longer than the detected count on purpose; extras are never used.
  corners: {
    apex: [
      'PIER GATE', 'FOUNDRY', 'CANNERY ROW', 'THE LOOP', 'ANCHOR',
      'MERMAID', 'COPPER ROW', 'LANTERN', 'MAGPIE', 'CHAPEL ROW',
      'MERIDIAN', 'STOWAWAY', 'TIDEPOOL', 'REGATTA', 'CUSTOMS',
      'LIGHTHOUSE', 'FERRY STEPS', 'GRANDSTAND', 'DOCK END', 'SLIPWAY',
    ],
    harbor: [
      'CONTAINER ROW', 'CRANE YARD', 'DRY DOCK', 'LIGHTHOUSE',
      'FISH MARKET', 'FERRY PIER', 'WAREHOUSE', 'CUSTOMS GATE',
      'ANCHOR BEND', 'SLIPWAY',
    ],
  },
  track: {
    halfWidth: 6.0, // road half width in metres
    barrierOffset: 7.7, // concrete barriers sit this far from the centreline
    sampleCount: 1440, // centreline samples around the lap
    roadSegments: 720, // ribbon segments in the road mesh
  },
  player: {
    accel: 14.0, // m/s^2
    brake: 30.0, // m/s^2
    reverseTop: 12.0, // m/s
    topSpeed: 96.0, // m/s (~346 km/h)
    offTrackTop: 26.0, // m/s on the grass
    steerMax: 0.55, // radians of front-wheel steer at standstill
    steerSpeed: 2.6, // how fast the steering wheel turns
    grip: 1.0,
    // SLIPSTREAM BOOST: hold SHIFT to spend the meter. It charges while
    // racing, faster tucked behind a rival, and the lap gimmicks below
    // change the charge / power every lap.
    boostCharge: 6.0, // meter points per second while racing
    boostSlipBonus: 12.0, // extra charge per second inside a slipstream
    boostDrain: 30.0, // meter points per second while boosting
    boostBonus: 8.0, // +m/s top speed while boosting
    boostBonusFinal: 16.0, // +m/s on the final lap (gimmick: power x2)
  },
  // One gimmick per lap, shown in the HUD and as a banner on lap start.
  // Lap 1 clean air, lap 2 the slipstream pays double, lap 3 boost hits
  // twice as hard and the rivals push 3% faster. Each lap also changes
  // the world itself: the sun sets as you race — morning sun on lap 1,
  // golden hour on lap 2, dusk on the final lap (see applyAtmosphere in
  // main.js). The sky name rides in the desc so the event is named on the
  // HUD in every shot, not just visible in the scene.
  lapGimmicks: [
    { title: 'CLEAN AIR', desc: 'BOOST CHARGES +25% · MORNING SUN' },
    { title: 'SLIPSTREAM SURGE', desc: 'BOOST CHARGES 2× · GOLDEN HOUR' },
    { title: 'FINAL LAP', desc: 'BOOST POWER ×2 · DUSK FALLS · RIVALS PUSH' },
  ],
  // Boss phases: one named rival owns each lap — the "baron" of that lap.
  // The boss weaves harder to defend its line (drive.js) and is named in
  // the HUD boss line and tagged on the results-screen rival ladder, so
  // the three rivals read as three phases of one boss ladder, not three
  // loose names. The phase is fixed per lap, so it is deterministic in a
  // staged shot.
  bossPhases: [
    { slug: 'storm', name: 'STORM T', verb: 'HUNTS', move: 'WEAVES TO DEFEND', tag: 'PHASE 1' },
    { slug: 'azure', name: 'AZURE R', verb: 'SLIPSTREAMS', move: 'DRAFTS TO ATTACK', tag: 'PHASE 2' },
    { slug: 'volt', name: 'VOLT S', verb: 'DIVES', move: 'LUNGES FOR THE LINE', tag: 'PHASE 3 ★' },
  ],
  // Duel: when the player sits within 15 m of the car ahead, the HUD
  // names the duel and the boost meter charges twice as fast — a real
  // mechanic, not a label. The range matches the staged gaps (2–14 m)
  // in every race shot.
  duel: { rangeM: 15, chargeMult: 2 },
  ai: {
    latAccel: 24.0, // m/s^2 of lateral grip the AI plans around
    rubberBand: 0.04, // +/- speed swing by race gap
  },
  cameras: {
    chase: { back: 9.5, up: 3.4, lookAhead: 7.0 },
    far: { back: 24.0, up: 11.0, lookAhead: 4.0 },
    cockpit: { eye: [0, 1.1, -0.28], wheel: [0, 0.9, 0.4] },
  },
  // The Slipstream Cup: a 2-round championship, one round per circuit.
  // Cup points are scored from the race result (25/18/15/12 for P1-P4),
  // so the standings on the results screen are computed from the race
  // that was just run — never invented. Round 1 is the circuit just
  // raced; round 2 is the other one.
  cup: {
    name: 'SLIPSTREAM CUP',
    rounds: 2,
    points: [25, 18, 15, 12],
  },
  // Rival traits: how each named rival races, shown on the rival ladder.
  // Fixed per driver, so the same rival always brakes the same way.
  traits: {
    storm: 'LATE BRAKER',
    azure: 'SLIPSTREAM HUNTER',
    volt: 'DIVE BOMBER',
  },
  // The four cars. The player picks one on the title screen; the other three
  // are the AI rivals. Each car is a different Blender model and silhouette:
  // Falcon is a low-slung sprinter, Azure a long-tail GT, Volt a short
  // wedge with a tall wing, Storm a wide-body coupe with a shark nose.
  cars: [
    { slug: 'falcon', name: 'Falcon GT', number: 7, color: 0xc8102e, file: 'assets/car-falcon.glb', skill: 0.965, aiOffset: -1.6, tagline: 'low-slung sprinter' },
    { slug: 'azure', name: 'Azure R', number: 12, color: 0x1455d9, file: 'assets/car-azure.glb', skill: 0.945, aiOffset: 1.4, tagline: 'long-tail GT' },
    { slug: 'volt', name: 'Volt S', number: 23, color: 0xf5c400, file: 'assets/car-volt.glb', skill: 0.93, aiOffset: 0.6, tagline: 'short wedge, tall wing' },
    { slug: 'storm', name: 'Storm T', number: 44, color: 0x0e7c7b, file: 'assets/car-storm.glb', skill: 0.955, aiOffset: -0.4, tagline: 'wide-body shark nose' },
  ],
  hud: {
    accent: '#ffd21f',
    panel: 'rgba(8, 28, 58, 0.82)',
    panelBorder: 'rgba(255, 210, 31, 0.55)',
  },
};
