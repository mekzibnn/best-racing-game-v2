// Apex Street GP 2 — race cars: loads the Blender GLB models, spins and
// steers the wheels, and carries the cockpit rig (steering wheel + dash)
// the cockpit camera looks past. The cars face +Z in three.js; heading is
// rotation.y = atan2(tangent.x, tangent.z).
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.min.js';

const loader = new GLTFLoader();

// The rear-view mirror's face: a small painted rear view (sky, road
// receding to a vanishing point, the teal rival behind us with its
// headlights on) on an unlit canvas texture, so the mirror reads as a
// reflection instead of a flat dark slab. The scene is symmetric, so it
// reads the same from either side of the glass.
let mirrorFaceMat = null;
function mirrorFaceMaterial() {
  if (mirrorFaceMat) return mirrorFaceMat;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  // Sky.
  const sky = g.createLinearGradient(0, 0, 0, 24);
  sky.addColorStop(0, '#8fb8e8');
  sky.addColorStop(1, '#dfeefc');
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 24);
  // Distant trees on the horizon.
  g.fillStyle = '#5d7a4a';
  for (const [x, w, h] of [[18, 22, 7], [52, 14, 5], [196, 18, 6], [226, 20, 8]]) {
    g.fillRect(x, 24 - h, w, h);
  }
  // Road: a trapezoid widening from the vanishing point to the bottom.
  g.fillStyle = '#6b7280';
  g.beginPath();
  g.moveTo(118, 24);
  g.lineTo(138, 24);
  g.lineTo(236, 64);
  g.lineTo(20, 64);
  g.closePath();
  g.fill();
  // White edge lines + dashed centre line, converging to the vanishing point.
  g.strokeStyle = '#f2f5f7';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(120, 26);
  g.lineTo(34, 64);
  g.moveTo(136, 26);
  g.lineTo(222, 64);
  g.stroke();
  g.setLineDash([6, 6]);
  g.beginPath();
  g.moveTo(128, 26);
  g.lineTo(128, 64);
  g.stroke();
  g.setLineDash([]);
  // The rival behind: Storm's teal nose, headlights on, seen in the mirror.
  g.fillStyle = '#0e7c7b';
  g.fillRect(96, 34, 64, 22);
  g.fillStyle = '#10202e'; // windshield band
  g.fillRect(102, 37, 52, 8);
  g.fillStyle = '#ffe9a8'; // headlights
  g.beginPath();
  g.arc(104, 52, 3, 0, Math.PI * 2);
  g.arc(152, 52, 3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#0a0d10'; // wheels
  g.fillRect(98, 54, 10, 4);
  g.fillRect(148, 54, 10, 4);
  // Thin dark rim so the glass reads as a framed mirror.
  g.strokeStyle = 'rgba(10, 16, 24, 0.9)';
  g.lineWidth = 3;
  g.strokeRect(1, 1, 254, 62);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  mirrorFaceMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  return mirrorFaceMat;
}

export class RaceCar {
  constructor(def, track, isPlayer = false) {
    this.def = def;
    this.track = track;
    this.isPlayer = isPlayer;
    this.group = new THREE.Group();
    this.group.name = `car-${def.slug}`;
    this.wheels = []; // { mesh, pivot, front }
    this.canopy = null;
    this.steerWheel = null;
    this.cockpitRig = null;
    this.loaded = false;
  }

  async load() {
    const gltf = await loader.loadAsync(this.def.file);
    const model = gltf.scene;
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = false;
        if (obj.name === 'Canopy') this.canopy = obj;
      }
    });
    // Wrap every tyre in a pivot so the front wheels can steer while all
    // four spin around their own axle.
    const tyres = [];
    model.traverse((obj) => {
      if (obj.isMesh && obj.name.startsWith('Tire')) tyres.push(obj);
    });
    for (const tyre of tyres) {
      const pivot = new THREE.Group();
      pivot.position.copy(tyre.position);
      tyre.position.set(0, 0, 0);
      const parent = tyre.parent;
      parent.remove(tyre);
      pivot.add(tyre);
      parent.add(pivot);
      this.wheels.push({ mesh: tyre, pivot, front: pivot.position.z > 0 });
    }
    this.group.add(model);
    this.loaded = true;
    return this;
  }

  // Called once the player picks this car: build the cockpit rig (steering
  // wheel + dash) the cockpit camera looks past.
  enableCockpit() {
    this.isPlayer = true;
    if (!this.cockpitRig) this.buildCockpitRig();
  }

  buildCockpitRig() {
    const rig = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.85 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x39424c, roughness: 0.6, metalness: 0.3 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xffd21f, roughness: 0.5 });
    // Dashboard: low and narrow so the wheel shows whole above it.
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.1, 0.3), dark);
    dash.position.set(0, 0.86, 0.45);
    rig.add(dash);
    // Steering column + wheel (the wheel turns with the steering input).
    // The whole rim sits above the dash top, spokes and yellow 12-o'clock
    // marker visible, framing the road instead of blocking it.
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.26, 8), trim);
    column.position.set(0, 0.9, 0.4);
    column.rotation.x = 0.9;
    rig.add(column);
    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 10, 28), dark);
    wheel.add(rim);
    for (let a = 0; a < 3; a++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.115, 0.016), trim);
      spoke.position.set(0, -0.058, 0);
      const holder = new THREE.Group();
      holder.rotation.z = (a * Math.PI * 2) / 3;
      holder.add(spoke);
      wheel.add(holder);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), trim);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 0.02), yellow);
    marker.position.set(0, 0.13, 0);
    wheel.add(marker);
    wheel.position.set(0, 0.98, 0.44);
    wheel.rotation.x = -0.42;
    rig.add(wheel);
    this.steerWheel = wheel;
    // Roof console + rear-view mirror: a short header stub rises from the
    // console to above the top of the frame (the roof, just out of view),
    // the mirror hangs from the console on a wide light-grey stalk with a
    // ball joint, and the mirror face is a painted rear view (road + the
    // rival behind) so it reads as a reflection instead of a black slab.
    // The whole assembly sits high, near the roof line, where a mirror
    // belongs — not floating mid-sky.
    const header = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.05), dark);
    header.position.set(0, 1.6, 0.54);
    rig.add(header);
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.12), dark);
    consoleBox.position.set(0, 1.55, 0.5);
    rig.add(consoleBox);
    const mountMat = new THREE.MeshStandardMaterial({ color: 0x7d8894, roughness: 0.5, metalness: 0.2 });
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, 0.025), mountMat);
    stalk.position.set(0, 1.51, 0.52);
    rig.add(stalk);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 10), mountMat);
    joint.position.set(0, 1.492, 0.52);
    rig.add(joint);
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.06, 0.015),
      [dark, dark, dark, dark, dark, mirrorFaceMaterial()],
    );
    mirror.position.set(0, 1.46, 0.52);
    rig.add(mirror);
    rig.visible = false;
    this.group.add(rig);
    this.cockpitRig = rig;
  }

  // state: { u, lateral, speed, steer, headingOffset } — see drive.js
  updateVisual(state, dt, cameraMode) {
    const track = this.track;
    const pos = track.pointAt(state.u, state.lateral);
    this.group.position.set(pos.x, 0, pos.z);
    const heading = track.headingAt(state.u) + state.headingOffset;
    this.group.rotation.y = heading;
    // Wheels: spin by road speed, front pair steers.
    const spin = (state.speed * dt) / 0.34;
    for (const w of this.wheels) {
      w.mesh.rotation.x -= spin;
      if (w.front) w.pivot.rotation.y = -state.steer * 0.5;
    }
    if (this.steerWheel) {
      this.steerWheel.rotation.z = -state.steer * 2.4;
    }
    const cockpit = cameraMode === 'cockpit' && this.isPlayer;
    if (this.cockpitRig) this.cockpitRig.visible = cockpit;
    if (this.canopy) this.canopy.visible = !cockpit;
  }
}
