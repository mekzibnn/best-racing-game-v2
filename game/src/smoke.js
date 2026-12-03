// Apex Street GP 2 — tyre smoke: a small pool of fading sprites spawned
// at the rear wheels while boosting or handbraking, so speed reads in a
// still frame. Updated on simulation time so screenshots catch the puffs.
import * as THREE from 'three';

function smokeTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(225,225,225,0.85)');
  g.addColorStop(0.6, 'rgba(205,205,205,0.35)');
  g.addColorStop(1, 'rgba(205,205,205,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Smoke {
  constructor(scene, count = 96) {
    this.tex = smokeTexture();
    this.items = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.tex, transparent: true, opacity: 0, depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      scene.add(sp);
      this.items.push({ sp, life: 0 });
    }
    this.cursor = 0;
  }

  spawn(pos) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.life = 1;
    it.sp.position.copy(pos);
    it.sp.position.y = 0.4;
    it.sp.visible = true;
    it.sp.scale.set(0.9, 0.9, 0.9);
  }

  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt * 0.55;
      if (it.life <= 0) {
        it.sp.visible = false;
        it.sp.material.opacity = 0;
        continue;
      }
      const s = 0.9 + (1 - it.life) * 3.2;
      it.sp.scale.set(s, s, s);
      it.sp.material.opacity = it.life * 0.55;
      it.sp.position.y += dt * 1.2;
    }
  }
}
