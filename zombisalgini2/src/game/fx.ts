import * as THREE from 'three';
import { bloodTexture, holeTexture, softCircleTexture } from './textures';
import { NO_GROUND } from './world';

class ParticlePool {
  pos: Float32Array;
  col: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  max: Float32Array;
  base: Float32Array;
  grav: Float32Array;
  points: THREE.Points;
  next = 0;
  constructor(parent: THREE.Object3D, public count: number, size: number, additive: boolean) {
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count).fill(1);
    this.base = new Float32Array(count * 3);
    this.grav = new Float32Array(count);
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -1000;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.PointsMaterial({
      size, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, map: softCircleTexture(), fog: true,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    parent.add(this.points);
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, g: number, b: number, life: number, grav: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.count;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.base.set([r, g, b], i * 3);
    this.col.set([r, g, b], i * 3);
    this.life[i] = life;
    this.max[i] = life;
    this.grav[i] = grav;
  }
  update(dt: number, additive: boolean): void {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -1000;
        continue;
      }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (additive) {
        const f = this.life[i] / this.max[i];
        this.col[i * 3] = this.base[i * 3] * f;
        this.col[i * 3 + 1] = this.base[i * 3 + 1] * f;
        this.col[i * 3 + 2] = this.base[i * 3 + 2] * f;
      }
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
  clear(): void {
    this.life.fill(0);
    for (let i = 0; i < this.count; i++) this.pos[i * 3 + 1] = -1000;
  }
}

class DecalPool {
  meshes: THREE.Mesh[] = [];
  next = 0;
  constructor(parent: THREE.Object3D, count: number, tex: THREE.Texture, size: number, private fade: boolean) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, opacity: 0.9 });
    const geo = new THREE.PlaneGeometry(size, size);
    geo.userData.shared = false;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      parent.add(m);
      this.meshes.push(m);
    }
  }
  place(p: THREE.Vector3, n: THREE.Vector3, scale = 1, spin = true): void {
    const m = this.meshes[this.next];
    this.next = (this.next + 1) % this.meshes.length;
    m.visible = true;
    m.position.copy(p).addScaledVector(n, 0.012);
    m.lookAt(p.x + n.x, p.y + n.y, p.z + n.z);
    if (spin) m.rotateZ(Math.random() * 6.28);
    m.scale.setScalar(scale * (0.7 + Math.random() * 0.6));
  }
  clear(): void {
    for (const m of this.meshes) m.visible = false;
  }
  dispose(): void {
    (this.meshes[0]?.geometry as THREE.BufferGeometry | undefined)?.dispose();
    (this.meshes[0]?.material as THREE.Material | undefined)?.dispose();
  }
  void = this.fade;
}

interface Casing {
  m: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
  rest: boolean;
}

export class Fx {
  sparks: ParticlePool;
  dust: ParticlePool;
  bloodP: ParticlePool;
  holes: DecalPool;
  bloodD: DecalPool;
  casings: Casing[] = [];
  private casingGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.03, 6);
  private casingMat = new THREE.MeshStandardMaterial({ color: 0xc9a23a, metalness: 0.9, roughness: 0.3 });
  private nextCasing = 0;
  bloodScale = 0.6;
  ground: (x: number, z: number, y: number) => number = () => NO_GROUND;

  constructor(private scene: THREE.Object3D) {
    this.sparks = new ParticlePool(scene, 160, 0.07, true);
    this.dust = new ParticlePool(scene, 160, 0.16, false);
    this.bloodP = new ParticlePool(scene, 200, 0.07, false);
    this.holes = new DecalPool(scene, 48, holeTexture(), 0.12, false);
    this.bloodD = new DecalPool(scene, 36, bloodTexture(), 0.7, false);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(this.casingGeo, this.casingMat);
      m.visible = false;
      scene.add(m);
      this.casings.push({ m, v: new THREE.Vector3(), life: 0, rest: false });
    }
  }

  impact(p: THREE.Vector3, n: THREE.Vector3, kind: 'wall' | 'metal' = 'wall'): void {
    this.holes.place(p, n, 1);
    for (let i = 0; i < 5; i++) {
      const sp = 1.5 + Math.random() * 2.5;
      this.sparks.emit(p.x, p.y, p.z, n.x * sp + (Math.random() - 0.5) * 2, n.y * sp + (Math.random() - 0.3) * 2, n.z * sp + (Math.random() - 0.5) * 2, 1, 0.8, 0.45, 0.25 + Math.random() * 0.2, 9);
    }
    for (let i = 0; i < 3; i++) this.dust.emit(p.x, p.y, p.z, n.x * 0.6 + (Math.random() - 0.5) * 0.5, n.y * 0.6 + Math.random() * 0.4, n.z * 0.6 + (Math.random() - 0.5) * 0.5, 0.55, 0.53, 0.5, 0.5 + Math.random() * 0.4, -0.2);
    void kind;
  }

  puff(p: THREE.Vector3, n: number): void {
    for (let i = 0; i < n; i++) this.dust.emit(p.x + (Math.random() - 0.5), p.y + Math.random() * 0.5, p.z + (Math.random() - 0.5), (Math.random() - 0.5) * 0.8, Math.random() * 0.8, (Math.random() - 0.5) * 0.8, 0.5, 0.48, 0.45, 1 + Math.random(), -0.1);
  }

  blood(p: THREE.Vector3, dir: THREE.Vector3, n: number): void {
    const amt = Math.round(n * this.bloodScale * 1.6);
    if (amt <= 0) return;
    for (let i = 0; i < amt; i++) {
      const sp = 1 + Math.random() * 2.5;
      this.bloodP.emit(p.x, p.y, p.z, dir.x * sp + (Math.random() - 0.5) * 1.5, dir.y * sp + Math.random() * 1.5, dir.z * sp + (Math.random() - 0.5) * 1.5, 0.35, 0.02, 0.02, 0.5 + Math.random() * 0.4, 9);
    }
    if (Math.random() < this.bloodScale * 0.6) {
      const gy = this.ground(p.x + dir.x, p.z + dir.z, p.y);
      if (gy > NO_GROUND) this.bloodD.place(new THREE.Vector3(p.x + dir.x * 0.5, gy, p.z + dir.z * 0.5), new THREE.Vector3(0, 1, 0), 0.6 + this.bloodScale);
    }
  }

  casing(p: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3): void {
    const c = this.casings[this.nextCasing];
    this.nextCasing = (this.nextCasing + 1) % this.casings.length;
    c.m.visible = true;
    c.m.position.copy(p);
    c.v.copy(right).multiplyScalar(1.6 + Math.random()).addScaledVector(up, 1.5 + Math.random());
    c.life = 4;
    c.rest = false;
    c.m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  }

  update(dt: number): void {
    this.sparks.update(dt, true);
    this.dust.update(dt, false);
    this.bloodP.update(dt, false);
    for (const c of this.casings) {
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) { c.m.visible = false; continue; }
      if (c.rest) continue;
      c.v.y -= 9.8 * dt;
      c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += dt * 12;
      const gy = this.ground(c.m.position.x, c.m.position.z, c.m.position.y + 0.3);
      if (gy > NO_GROUND && c.m.position.y < gy + 0.01) {
        c.m.position.y = gy + 0.01;
        if (c.v.y < -1) { c.v.y *= -0.3; c.v.x *= 0.5; c.v.z *= 0.5; } else c.rest = true;
      }
    }
  }

  clear(): void {
    this.sparks.clear();
    this.dust.clear();
    this.bloodP.clear();
    this.holes.clear();
    this.bloodD.clear();
    for (const c of this.casings) { c.life = 0; c.m.visible = false; }
  }

  dispose(): void {
    for (const p of [this.sparks, this.dust, this.bloodP]) {
      this.scene.remove(p.points);
      p.points.geometry.dispose();
      (p.points.material as THREE.Material).dispose();
    }
    for (const d of [this.holes, this.bloodD]) {
      d.meshes.forEach((m) => this.scene.remove(m));
      d.dispose();
    }
    for (const c of this.casings) this.scene.remove(c.m);
    this.casingGeo.dispose();
    this.casingMat.dispose();
  }
}
