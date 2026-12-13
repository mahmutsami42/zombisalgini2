import * as THREE from 'three';

interface Bucket {
  pos: number[];
  nor: number[];
  uv: number[];
  idx: number[];
}
export interface BoxMat {
  side: THREE.Material;
  top?: THREE.Material;
  bottom?: THREE.Material;
}

const FACES: { n: number[]; c: number[][] }[] = [
  { n: [1, 0, 0], c: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { n: [0, 1, 0], c: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { n: [0, -1, 0], c: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
  { n: [0, 0, 1], c: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], c: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();

/** Merges many static boxes into few draw calls, one mesh per material. World-space UVs. */
export class Batcher {
  private buckets = new Map<THREE.Material, Bucket>();

  addBox(
    cx: number, cy: number, cz: number, sx: number, sy: number, sz: number,
    mat: THREE.Material | BoxMat, rotY = 0, rotX = 0, rotZ = 0,
  ): void {
    const spec: BoxMat = mat instanceof THREE.Material ? { side: mat } : mat;
    _e.set(rotX, rotY, rotZ, 'YXZ');
    _q.setFromEuler(_e);
    _p.set(cx, cy, cz);
    _s.set(sx / 2, sy / 2, sz / 2);
    _m.compose(_p, _q, _s);
    for (const f of FACES) {
      const material = f.n[1] > 0 ? spec.top ?? spec.side : f.n[1] < 0 ? spec.bottom ?? spec.side : spec.side;
      let b = this.buckets.get(material);
      if (!b) {
        b = { pos: [], nor: [], uv: [], idx: [] };
        this.buckets.set(material, b);
      }
      const tile = (material.userData.tile as number | undefined) ?? 2;
      _n.set(f.n[0], f.n[1], f.n[2]).applyQuaternion(_q);
      const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
      const base = b.pos.length / 3;
      for (const c of f.c) {
        _v.set(c[0], c[1], c[2]).applyMatrix4(_m);
        b.pos.push(_v.x, _v.y, _v.z);
        b.nor.push(_n.x, _n.y, _n.z);
        if (ax >= ay && ax >= az) b.uv.push(_v.z / tile, _v.y / tile);
        else if (ay >= az) b.uv.push(_v.x / tile, _v.z / tile);
        else b.uv.push(_v.x / tile, _v.y / tile);
      }
      b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  build(parent: THREE.Object3D, shadows: { cast: boolean; receive: boolean }, name: string): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [material, b] of this.buckets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setIndex(new THREE.Uint32BufferAttribute(b.idx, 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      const m = new THREE.Mesh(g, material);
      m.name = name;
      m.castShadow = shadows.cast;
      m.receiveShadow = shadows.receive;
      m.matrixAutoUpdate = false;
      parent.add(m);
      out.push(m);
    }
    this.buckets.clear();
    return out;
  }
}
