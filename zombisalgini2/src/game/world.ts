import * as THREE from 'three';

export type ColliderKind = 'wall' | 'glass' | 'door' | 'prop' | 'barricade';

export interface Collider {
  minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
  active: boolean;
  kind: ColliderKind;
  owner?: unknown;
  pushable?: boolean;
}

export interface Ramp {
  axis: 'x' | 'z';
  a: number; // coordinate where the flight starts
  b: number; // coordinate where the flight ends
  y0: number;
  y1: number;
  n: number;
}

export interface Surface {
  x0: number; x1: number; z0: number; z1: number;
  y: number;
  ramp?: Ramp;
}

export interface RayHit {
  dist: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  collider: Collider;
}

export interface RayOpts {
  glass?: boolean; // glass blocks
  props?: boolean; // props block (default true)
  ignore?: Collider | null;
}

export type PushHandler = (c: Collider, dx: number, dz: number) => number;

export const NO_GROUND = -100;

export class World {
  colliders: Collider[] = [];
  surfaces: Surface[] = [];
  pushHandler: PushHandler | null = null;

  addCollider(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, kind: ColliderKind = 'wall', owner?: unknown): Collider {
    const c: Collider = { minX, maxX, minY, maxY, minZ, maxZ, active: true, kind, owner };
    this.colliders.push(c);
    return c;
  }

  removeCollider(c: Collider): void {
    const i = this.colliders.indexOf(c);
    if (i >= 0) this.colliders.splice(i, 1);
  }

  addSurface(s: Surface): Surface {
    this.surfaces.push(s);
    return s;
  }

  surfaceY(s: Surface, x: number, z: number): number {
    const r = s.ramp;
    if (!r) return s.y;
    const p = r.axis === 'x' ? x : z;
    const t = Math.min(1, Math.max(0, (p - r.a) / (r.b - r.a)));
    const i = Math.min(r.n - 1, Math.floor(t * r.n));
    return r.y0 + ((r.y1 - r.y0) * (i + 1)) / r.n;
  }

  /** Highest walkable surface at (x,z) not above feetY+stepUp. */
  groundAt(x: number, z: number, feetY: number, stepUp: number): number {
    let best = NO_GROUND;
    const lim = feetY + stepUp;
    for (const s of this.surfaces) {
      if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
      const y = this.surfaceY(s, x, z);
      if (y <= lim && y > best) best = y;
    }
    return best;
  }

  /** Slide a vertical cylinder (feet position) horizontally. */
  moveCircle(pos: THREE.Vector3, dx: number, dz: number, r: number, h: number, stepUp: number, canPush: boolean): boolean {
    pos.x += dx;
    pos.z += dz;
    return this.resolve(pos, r, h, stepUp, canPush);
  }

  resolve(pos: THREE.Vector3, r: number, h: number, stepUp: number, canPush: boolean): boolean {
    let hit = false;
    for (let pass = 0; pass < 3; pass++) {
      let any = false;
      for (let i = 0; i < this.colliders.length; i++) {
        const c = this.colliders[i];
        if (!c.active) continue;
        if (c.maxY <= pos.y + stepUp || c.minY >= pos.y + h) continue;
        if (pos.x < c.minX - r || pos.x > c.maxX + r || pos.z < c.minZ - r || pos.z > c.maxZ + r) continue;
        const cx = pos.x < c.minX ? c.minX : pos.x > c.maxX ? c.maxX : pos.x;
        const cz = pos.z < c.minZ ? c.minZ : pos.z > c.maxZ ? c.maxZ : pos.z;
        const ox = pos.x - cx, oz = pos.z - cz;
        const d2 = ox * ox + oz * oz;
        if (d2 >= r * r) continue;
        let nx: number, nz: number, pen: number;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          nx = ox / d;
          nz = oz / d;
          pen = r - d;
        } else {
          const l = pos.x - c.minX, rr = c.maxX - pos.x, t = pos.z - c.minZ, b = c.maxZ - pos.z;
          const m = Math.min(l, rr, t, b);
          if (m === l) { nx = -1; nz = 0; pen = l + r; }
          else if (m === rr) { nx = 1; nz = 0; pen = rr + r; }
          else if (m === t) { nx = 0; nz = -1; pen = t + r; }
          else { nx = 0; nz = 1; pen = b + r; }
        }
        if (c.pushable && canPush && this.pushHandler) {
          const moved = this.pushHandler(c, -nx * pen, -nz * pen);
          pen *= 1 - moved;
        }
        if (pen > 0) {
          pos.x += nx * pen;
          pos.z += nz * pen;
        }
        any = true;
        hit = true;
      }
      if (!any) break;
    }
    return hit;
  }

  blocked(pos: THREE.Vector3, r: number, h: number, stepUp: number): boolean {
    for (const c of this.colliders) {
      if (!c.active) continue;
      if (c.maxY <= pos.y + stepUp || c.minY >= pos.y + h) continue;
      const cx = Math.min(Math.max(pos.x, c.minX), c.maxX);
      const cz = Math.min(Math.max(pos.z, c.minZ), c.maxZ);
      const dx = pos.x - cx, dz = pos.z - cz;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }

  raycast(o: THREE.Vector3, d: THREE.Vector3, maxDist: number, opts: RayOpts = {}): RayHit | null {
    let bestT = maxDist;
    let best: Collider | null = null;
    let bnx = 0, bny = 0, bnz = 0;
    const props = opts.props !== false;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (!c.active || c === opts.ignore) continue;
      if (c.kind === 'glass' && !opts.glass) continue;
      if (c.kind === 'prop' && !props) continue;
      let tmin = 0, tmax = bestT;
      let nx = 0, ny = 0, nz = 0;
      let ok = true;
      // X slab
      if (Math.abs(d.x) < 1e-9) {
        if (o.x < c.minX || o.x > c.maxX) ok = false;
      } else {
        let t1 = (c.minX - o.x) / d.x, t2 = (c.maxX - o.x) / d.x;
        let n = -1;
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; n = 1; }
        if (t1 > tmin) { tmin = t1; nx = n; ny = 0; nz = 0; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) ok = false;
      }
      if (ok) {
        if (Math.abs(d.y) < 1e-9) {
          if (o.y < c.minY || o.y > c.maxY) ok = false;
        } else {
          let t1 = (c.minY - o.y) / d.y, t2 = (c.maxY - o.y) / d.y;
          let n = -1;
          if (t1 > t2) { const t = t1; t1 = t2; t2 = t; n = 1; }
          if (t1 > tmin) { tmin = t1; nx = 0; ny = n; nz = 0; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) ok = false;
        }
      }
      if (ok) {
        if (Math.abs(d.z) < 1e-9) {
          if (o.z < c.minZ || o.z > c.maxZ) ok = false;
        } else {
          let t1 = (c.minZ - o.z) / d.z, t2 = (c.maxZ - o.z) / d.z;
          let n = -1;
          if (t1 > t2) { const t = t1; t1 = t2; t2 = t; n = 1; }
          if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = n; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) ok = false;
        }
      }
      if (ok && tmin < bestT && tmin >= 0) {
        bestT = tmin;
        best = c;
        bnx = nx; bny = ny; bnz = nz;
      }
    }
    if (!best) return null;
    return {
      dist: bestT,
      point: new THREE.Vector3(o.x + d.x * bestT, o.y + d.y * bestT, o.z + d.z * bestT),
      normal: new THREE.Vector3(bnx, bny, bnz),
      collider: best,
    };
  }

  private _dir = new THREE.Vector3();
  /** Line of sight between two points (walls and closed doors block; glass/props do not). */
  los(a: THREE.Vector3, b: THREE.Vector3, props = false): boolean {
    this._dir.subVectors(b, a);
    const dist = this._dir.length();
    if (dist < 0.01) return true;
    this._dir.multiplyScalar(1 / dist);
    return !this.raycast(a, this._dir, dist - 0.05, { props });
  }
}
