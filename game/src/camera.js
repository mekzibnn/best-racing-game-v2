// Slipstream GP — cameras: C1 rear chase, C2 cockpit POV, C3 far, plus a
// slow menu orbit and a fixed high overview used for the cover screenshot.
import * as THREE from 'three';
import { CONFIG } from './config.js';

const EYE = new THREE.Vector3(...CONFIG.cameras.cockpit.eye);

export class CameraRig {
  constructor(camera, track) {
    this.camera = camera;
    this.track = track;
    this.mode = 'chase'; // chase | cockpit | far | menu | cover
    this.smoothPos = new THREE.Vector3(0, 8, -20);
    this.smoothLook = new THREE.Vector3(0, 1, 0);
    this.menuAngle = 0.6;
    this.coverPos = new THREE.Vector3();
    this.coverLook = new THREE.Vector3();
    this.coverReady = false;
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'cover') this.coverReady = true;
  }

  cycle() {
    const order = ['chase', 'cockpit', 'far'];
    const i = order.indexOf(this.mode);
    this.setMode(order[(i + 1) % order.length]);
    return this.mode;
  }

  update(dt, playerCar, playerU = null, packU = null) {
    const cam = this.camera;
    const pos = playerCar.group.position;
    const fwd = new THREE.Vector3();
    playerCar.group.getWorldDirection(fwd);
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();

    if (this.mode === 'cockpit') {
      // Rigidly attached to the driver's seat: no smoothing, no lag.
      const eye = EYE.clone();
      playerCar.group.localToWorld(eye);
      cam.position.copy(eye);
      const ahead = new THREE.Vector3(0, 1.0, 12);
      playerCar.group.localToWorld(ahead);
      cam.lookAt(ahead);
      this.smoothPos.copy(cam.position);
      this.smoothLook.copy(ahead);
      return;
    }

    if (this.mode === 'menu') {
      this.menuAngle += dt * 0.12;
      desired.set(
        pos.x + Math.sin(this.menuAngle) * 11,
        4.2,
        pos.z + Math.cos(this.menuAngle) * 11,
      );
      look.set(pos.x, 1.0, pos.z);
    } else if (this.mode === 'cover' && this.coverReady && playerU !== null) {
      // Pure side profile: sit beside the road at the pack's centre,
      // level with the cars, looking straight across the road at them —
      // so the four cars read as a row of side silhouettes, not a 3/4
      // rear view from above. The camera sits on the + side, opposite
      // the grandstand that stands at lateral -17 near the start, and
      // looks at the pack centre (the mean lap position of all four
      // drivers, passed in as packU), so the spread pack stays centred.
      // Low (y 2.7) and tilted slightly up, so the near-side grass
      // between the camera and the road takes a small band of the frame
      // instead of half of it, and the far-side grandstand fills the
      // background behind the cars. Snapped, not smoothed: the pack
      // moves in simulation time, and smoothing would lag a full
      // straight behind.
      const u = packU !== null ? packU : playerU;
      this.track.pointAt(u, 26, desired);
      desired.y = 2.7;
      this.track.pointAt(u, 0, look);
      look.y = 1.3;
      this.smoothPos.copy(desired);
      this.smoothLook.copy(look);
      cam.position.copy(this.smoothPos);
      cam.lookAt(this.smoothLook);
      return;
    } else if (this.mode === 'far') {
      const c = CONFIG.cameras.far;
      desired.copy(pos).addScaledVector(fwd, -c.back);
      desired.y += c.up;
      look.copy(pos).addScaledVector(fwd, c.lookAhead);
      look.y = 1.2;
    } else {
      const c = CONFIG.cameras.chase;
      desired.copy(pos).addScaledVector(fwd, -c.back);
      desired.y += c.up;
      look.copy(pos).addScaledVector(fwd, c.lookAhead);
      look.y = 1.1;
    }

    const k = 1 - Math.exp(-5.5 * dt);
    this.smoothPos.lerp(desired, k);
    this.smoothLook.lerp(look, 1 - Math.exp(-8 * dt));
    cam.position.copy(this.smoothPos);
    cam.lookAt(this.smoothLook);
  }
}
