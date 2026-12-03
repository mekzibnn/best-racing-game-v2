// Apex Street GP 2 — race cars: loads the Blender GLB models, spins and
// steers the wheels, and carries the cockpit rig (steering wheel + dash)
// the cockpit camera looks past. The cars face +Z in three.js; heading is
// rotation.y = atan2(tangent.x, tangent.z).
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.min.js';

const loader = new GLTFLoader();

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
    // Small roof console + rear-view mirror hanging from it on a stalk, so
    // the mirror never floats in the sky on its own. The mirror face is a
    // pale glass tone, not a black hole, and the console sits high and
    // narrow at the top edge of the view.
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.035, 0.12), dark);
    consoleBox.position.set(0, 1.3, 0.5);
    rig.add(consoleBox);
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.04, 0.02), trim);
    stalk.position.set(0, 1.27, 0.52);
    rig.add(stalk);
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.05, 0.015),
      new THREE.MeshStandardMaterial({ color: 0x9fb8cc, roughness: 0.15, metalness: 0.4 }),
    );
    mirror.position.set(0, 1.245, 0.52);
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
