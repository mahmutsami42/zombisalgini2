import * as THREE from 'three';
import { Batcher, BoxMat } from './batcher';
import { mats, Mats, labelMaterial } from './textures';
import { Collider, Surface, World } from './world';
import { Gate, NavGraph, Who } from './nav';
import type { ZombieSpawn } from './zombies';
import { decorate } from './decor';
import { softCircleTexture } from './textures';

export const LV = [-4, 0, 4, 8, 12];
export const STOREY_H = 3.7;
export const FLOOR_NAMES = ['Bodrum', 'Zemin Kat', '2. Kat', '3. Kat', 'Çatı'];
export const BX0 = -32, BX1 = 32, BZ0 = -14, BZ1 = 14;

export type LightGroup = 'base' | 'em' | 'gen' | 'shop';
export interface DoorLock { kind: 'key' | 'card' | 'power' | 'gen' | 'jam'; item?: string; reason: string }
export interface RoomInfo { name: string; li: number; x0: number; x1: number; z0: number; z1: number }
export interface LightSpot {
  pos: THREE.Vector3; color: number; intensity: number; distance: number; group: LightGroup;
  flicker: number; seed: number; cur: number; li: number; always?: boolean;
}
export interface ItemSpawn { item: string; x: number; z: number; li: number; y?: number; amount?: number; tag?: string }
export interface PropSpawn { kind: string; x: number; z: number; li: number; y?: number; rot?: number }

export interface LevelCtx {
  has(item: string): boolean;
  power(): { em: boolean; gen: boolean };
}

// ------------------------------------------------------------------ Door
export interface DoorSpec {
  id: string; name: string; axis: 'x' | 'z'; fixed: number; c: number; w: number; y: number;
  swing: 1 | -1; mat: 'wood' | 'metal' | 'glass'; lock?: DoorLock | null;
}
export interface Barricade { hp: number; maxHp: number; mesh: THREE.Object3D | null; body: unknown }

const doorGeoCache = new Map<string, THREE.BufferGeometry>();
function leafGeo(w: number, h: number, t: number): THREE.BufferGeometry {
  const k = `${w}|${h}|${t}`;
  let g = doorGeoCache.get(k);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, t);
    g.translate(w / 2, h / 2, 0);
    g.userData.shared = true;
    doorGeoCache.set(k, g);
  }
  return g;
}
const indGeo = new THREE.BoxGeometry(0.07, 0.07, 0.03);
indGeo.userData.shared = true;
const indRed = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
const indGreen = new THREE.MeshBasicMaterial({ color: 0x30ff60 });

export class Door {
  id: string;
  name: string;
  lock: DoorLock | null;
  open = false;
  angle = 0;
  target = 0;
  pivot = new THREE.Group();
  collider: Collider;
  center = new THREE.Vector3();
  axis: 'x' | 'z';
  swing: number;
  base: number;
  width: number;
  barricade: Barricade | null = null;
  jamHits = 0;
  glass: boolean;
  indicator: THREE.Mesh | null = null;
  closeTimer = 0;

  constructor(world: World, spec: DoorSpec, root: THREE.Object3D, M: Mats) {
    this.id = spec.id;
    this.name = spec.name;
    this.lock = spec.lock ?? null;
    this.axis = spec.axis;
    this.swing = spec.swing;
    this.width = spec.w;
    this.glass = spec.mat === 'glass';
    const h = 2.4;
    const t = this.glass ? 0.05 : 0.07;
    this.base = spec.axis === 'x' ? 0 : -Math.PI / 2;
    if (spec.axis === 'x') this.pivot.position.set(spec.c - spec.w / 2, spec.y, spec.fixed);
    else this.pivot.position.set(spec.fixed, spec.y, spec.c - spec.w / 2);
    this.pivot.rotation.y = this.base;
    if (spec.mat === 'glass') {
      const frame = M.mustard;
      const bars: [number, number, number, number, number][] = [
        [spec.w, 0.12, 0.07, spec.w / 2, 0.06], [spec.w, 0.12, 0.07, spec.w / 2, h - 0.06],
        [0.1, h, 0.07, 0.05, h / 2], [0.1, h, 0.07, spec.w - 0.05, h / 2],
      ];
      for (const [sx, sy, sz, x, y] of bars) {
        const m = new THREE.Mesh(leafGeo(1, 1, 1), frame);
        m.scale.set(sx, sy, sz);
        m.position.set(x - sx / 2, y - sy / 2, 0);
        m.castShadow = false;
        this.pivot.add(m);
      }
      const pane = new THREE.Mesh(leafGeo(spec.w - 0.2, h - 0.24, 0.02), M.glass);
      pane.position.set(0.1, 0.12, 0);
      this.pivot.add(pane);
    } else {
      const m = new THREE.Mesh(leafGeo(spec.w, h, t), spec.mat === 'metal' ? M.doorMetal : M.doorWood);
      m.castShadow = true;
      this.pivot.add(m);
      // vision panel
      if (spec.mat === 'metal') {
        const v = new THREE.Mesh(leafGeo(0.25, 0.4, t + 0.02), M.glass);
        v.position.set(spec.w * 0.5 - 0.125, 1.35, 0);
        this.pivot.add(v);
      }
      const hd = new THREE.Mesh(leafGeo(0.14, 0.03, 0.14), M.steel);
      hd.position.set(spec.w - 0.2, 1.0, 0);
      this.pivot.add(hd);
    }
    if (this.lock) {
      this.indicator = new THREE.Mesh(indGeo, indRed);
      this.indicator.position.set(spec.w - 0.1, 1.3, 0.06);
      this.pivot.add(this.indicator);
      const ind2 = new THREE.Mesh(indGeo, indRed);
      ind2.position.set(spec.w - 0.1, 1.3, -0.06);
      ind2.userData.back = true;
      this.pivot.add(ind2);
    }
    root.add(this.pivot);
    const th = 0.14;
    if (spec.axis === 'x') {
      this.collider = world.addCollider(spec.c - spec.w / 2, spec.y, spec.fixed - th, spec.c + spec.w / 2, spec.y + h, spec.fixed + th, this.glass ? 'glass' : 'door', this);
      this.center.set(spec.c, spec.y + 1.1, spec.fixed);
    } else {
      this.collider = world.addCollider(spec.fixed - th, spec.y, spec.c - spec.w / 2, spec.fixed + th, spec.y + h, spec.c + spec.w / 2, this.glass ? 'glass' : 'door', this);
      this.center.set(spec.fixed, spec.y + 1.1, spec.c);
    }
  }

  setLock(l: DoorLock | null): void {
    this.lock = l;
    const mat = l ? indRed : indGreen;
    this.pivot.children.forEach((c) => {
      if (c === this.indicator || c.userData.back) (c as THREE.Mesh).material = mat;
    });
  }

  setOpen(v: boolean): void {
    this.open = v;
    this.target = v ? Math.PI / 2 * 0.95 : 0;
  }

  update(dt: number): void {
    if (this.angle !== this.target) {
      const d = this.target - this.angle;
      const step = 3.2 * dt;
      this.angle = Math.abs(d) < step ? this.target : this.angle + Math.sign(d) * step;
      this.pivot.rotation.y = this.base + this.swing * this.angle;
    }
    this.collider.active = this.barricade ? true : this.angle < 0.6;
  }
}

// ------------------------------------------------------------------ Elevator
export interface ElevLanding {
  collider: Collider;
  leafL: THREE.Mesh;
  leafR: THREE.Mesh;
  open: number;
}
export class Elevator {
  car = new THREE.Group();
  y = LV[1];
  stop = 1;
  target = 1;
  moving = false;
  dir = 1;
  surface!: Surface;
  landings: ElevLanding[] = [];
  carLeafL!: THREE.Mesh;
  carLeafR!: THREE.Mesh;
  carOpen = 0;
  buttonMat!: THREE.MeshBasicMaterial;
  onEvent: ((e: 'depart' | 'arrive') => void) | null = null;
  dwell = 0;
  enabled = false;

  call(stop: number): boolean {
    if (this.moving || stop === this.stop) {
      if (!this.moving && stop === this.stop) this.dwell = 4;
      return !this.moving;
    }
    this.target = stop;
    this.moving = true;
    this.dir = LV[stop] > this.y ? 1 : -1;
    this.dwell = 0;
    this.onEvent?.('depart');
    return true;
  }

  update(dt: number): void {
    if (this.moving) {
      // doors close first
      this.setDoors(this.stop, false, dt);
      if (this.carOpen > 0.02) {
        this.carOpen = Math.max(0, this.carOpen - dt * 1.5);
      } else {
        const ty = LV[this.target];
        const dist = Math.abs(ty - this.y);
        const sp = Math.min(2.8, 0.6 + dist * 1.2);
        this.y += this.dir * sp * dt;
        if ((this.dir > 0 && this.y >= ty) || (this.dir < 0 && this.y <= ty)) {
          this.y = ty;
          this.moving = false;
          this.stop = this.target;
          this.dwell = 4;
          this.onEvent?.('arrive');
        }
      }
    } else {
      this.carOpen = this.enabled ? Math.min(1, this.carOpen + dt * 1.5) : Math.max(0, this.carOpen - dt * 1.5);
      this.setDoors(this.stop, this.enabled, dt);
    }
    this.car.position.y = this.y;
    this.surface.y = this.y;
    this.carLeafL.position.x = -0.4 - this.carOpen * 0.75;
    this.carLeafR.position.x = 0.4 + this.carOpen * 0.75;
  }

  private setDoors(stop: number, open: boolean, dt: number): void {
    this.landings.forEach((l, i) => {
      const goal = open && i === stop ? 1 : 0;
      l.open += Math.sign(goal - l.open) * Math.min(Math.abs(goal - l.open), dt * 1.5);
      l.leafL.position.x = -0.4 - l.open * 0.75;
      l.leafR.position.x = 0.4 + l.open * 0.75;
      l.collider.active = l.open < 0.7;
    });
  }
}

// ------------------------------------------------------------------ Train
export interface TrainHandle {
  group: THREE.Group;
  dx: number;
  parts: { c: Collider; minX: number; maxX: number }[];
  surfaces: { s: Surface; x0: number; x1: number }[];
  headSpots: THREE.SpotLight[];
  cone: THREE.Mesh[];
  cabLight: THREE.PointLight;
  lampMat: THREE.MeshStandardMaterial;
  setOffset(dx: number): void;
  centerX: number;
  center: THREE.Vector3;
}

// ------------------------------------------------------------------ Level
export interface Level {
  root: THREE.Group;
  world: World;
  nav: NavGraph;
  rooms: RoomInfo[];
  doors: Door[];
  spots: LightSpot[];
  items: ItemSpawn[];
  props: PropSpawn[];
  zombies: ZombieSpawn[];
  anchors: Record<string, THREE.Vector3>;
  elev: Elevator;
  train: TrainHandle;
  obstruction: { group: THREE.Group; collider: Collider; lift: number };
  dyn: Record<string, THREE.Mesh>;
  signs: Record<string, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>;
  dispose(): void;
}

interface Gap {
  c: number; w: number; h?: number;
  door?: { id: string; name: string; lock?: DoorLock | null; swing?: 1 | -1; mat?: 'wood' | 'metal' | 'glass' };
}
interface WallOpts { gaps?: Gap[]; mat?: THREE.Material; h?: number; y?: number; thick?: number; noExt?: boolean }
interface Rect { x0: number; z0: number; x1: number; z1: number }

interface RoomDef {
  name: string; row: 'N' | 'S'; x0: number; x1: number; door?: number; open?: [number, number];
  lock?: DoorLock; dmat?: 'wood' | 'metal' | 'glass'; wall?: keyof Mats; west?: { z: number; lock?: DoorLock };
  elev?: boolean; shop?: boolean;
}

const JAM: DoorLock = { kind: 'jam', reason: 'Kapı sıkışmış — zorla açılmalı' };
const KEYLOCK: DoorLock = { kind: 'key', item: 'staffKey', reason: 'Kilitli — Personel Anahtarı gerekli' };
const CARDLOCK: DoorLock = { kind: 'card', item: 'accessCard', reason: 'Kilitli — Erişim Kartı gerekli' };

export const ROOMS: RoomDef[][] = [
  [ // basement
    { name: 'Çamaşırhane', row: 'N', x0: -32, x1: -14, door: -18, wall: 'wallTile' },
    { name: 'Morg', row: 'N', x0: -14, x1: -2, door: -8, lock: JAM, wall: 'wallTile', dmat: 'metal' },
    { name: 'Asansör', row: 'N', x0: -2, x1: 2, elev: true },
    { name: 'Depo', row: 'N', x0: 2, x1: 12, door: 7, wall: 'wallConc' },
    { name: 'Jeneratör Odası', row: 'N', x0: 12, x1: 23, door: 17, wall: 'wallConc', dmat: 'metal' },
    { name: 'Bakım Atölyesi', row: 'N', x0: 23, x1: 32, wall: 'wallConc', west: { z: -8 } },
    { name: 'Depo A', row: 'S', x0: -32, x1: -14, door: -18, wall: 'wallConc' },
    { name: 'Soğuk Depo', row: 'S', x0: -14, x1: 4, door: -6, wall: 'wallTile', dmat: 'metal' },
    { name: 'Depo B', row: 'S', x0: 4, x1: 23, door: 13, wall: 'wallConc' },
    { name: 'Servis Odası', row: 'S', x0: 23, x1: 32, wall: 'wallConc', west: { z: 8 } },
  ],
  [ // ground
    { name: 'Arşiv ve Depo', row: 'N', x0: -32, x1: -15, door: -19 },
    { name: 'Elektrik Odası', row: 'N', x0: -15, x1: -9, door: -12, lock: CARDLOCK, dmat: 'metal', wall: 'wallConc' },
    { name: 'Güvenlik Odası', row: 'N', x0: -9, x1: -2, door: -5.5, lock: KEYLOCK, dmat: 'metal' },
    { name: 'Asansör', row: 'N', x0: -2, x1: 2, elev: true },
    { name: 'İlk Yardım', row: 'N', x0: 2, x1: 14, door: 8, wall: 'wallTile' },
    { name: 'Radyoloji', row: 'N', x0: 14, x1: 32, door: 19, lock: JAM, wall: 'wallTile', dmat: 'metal' },
    { name: 'Acil Servis', row: 'S', x0: -32, x1: -12, door: -17 },
    { name: 'Lobi', row: 'S', x0: -12, x1: 10, open: [-6, 6] },
    { name: 'Kantin', row: 'S', x0: 10, x1: 23, open: [12, 18], wall: 'wallShop' },
    { name: 'ÇITIR', row: 'S', x0: 23, x1: 32, shop: true, wall: 'wallShop' },
  ],
  [ // floor 2
    { name: 'Eczane', row: 'N', x0: -32, x1: -14, door: -18, wall: 'wallTile' },
    { name: 'Hemşire Merkezi', row: 'N', x0: -14, x1: -2, open: [-12, -4] },
    { name: 'Asansör', row: 'N', x0: -2, x1: 2, elev: true },
    { name: 'Yoğun Bakım', row: 'N', x0: 2, x1: 14, door: 8, dmat: 'metal', wall: 'wallTile' },
    { name: 'Personel ve Depo', row: 'N', x0: 14, x1: 32, door: 19 },
    { name: 'Hasta Odası 201', row: 'S', x0: -32, x1: -16, door: -19 },
    { name: 'Hasta Odası 202', row: 'S', x0: -16, x1: -4, door: -10 },
    { name: 'Hasta Odası 203', row: 'S', x0: -4, x1: 8, door: 2 },
    { name: 'Hasta Odası 204', row: 'S', x0: 8, x1: 16, door: 12 },
    { name: 'Güvenlik Deposu', row: 'S', x0: 16, x1: 32, door: 19, dmat: 'metal' },
  ],
  [ // floor 3
    { name: 'Laboratuvar', row: 'N', x0: -32, x1: -14, door: -18, wall: 'wallTile', dmat: 'metal' },
    { name: 'Ameliyathane 1', row: 'N', x0: -14, x1: -2, door: -8, wall: 'wallTile', dmat: 'metal' },
    { name: 'Asansör', row: 'N', x0: -2, x1: 2, elev: true },
    { name: 'Ameliyathane 2', row: 'N', x0: 2, x1: 14, door: 6, wall: 'wallTile', dmat: 'metal' },
    { name: 'Karantina Odası', row: 'N', x0: 14, x1: 32, door: 19, dmat: 'metal', wall: 'wallTile' },
    { name: 'Kısıtlı Hasta Odası', row: 'S', x0: -32, x1: -16, door: -19 },
    { name: 'Teşhis Odası', row: 'S', x0: -16, x1: -4, door: -10, wall: 'wallTile' },
    { name: 'Karantina Kontrol', row: 'S', x0: -4, x1: 8, door: 2, dmat: 'metal' },
    { name: 'Kısıtlı Koğuş', row: 'S', x0: 8, x1: 32, door: 15 },
  ],
];

function subtractRects(base: Rect, holes: Rect[]): Rect[] {
  let out: Rect[] = [base];
  for (const h of holes) {
    const next: Rect[] = [];
    for (const r of out) {
      if (h.x1 <= r.x0 || h.x0 >= r.x1 || h.z1 <= r.z0 || h.z0 >= r.z1) {
        next.push(r);
        continue;
      }
      if (h.x0 > r.x0) next.push({ x0: r.x0, z0: r.z0, x1: h.x0, z1: r.z1 });
      if (h.x1 < r.x1) next.push({ x0: h.x1, z0: r.z0, x1: r.x1, z1: r.z1 });
      const mx0 = Math.max(r.x0, h.x0), mx1 = Math.min(r.x1, h.x1);
      if (h.z0 > r.z0) next.push({ x0: mx0, z0: r.z0, x1: mx1, z1: h.z0 });
      if (h.z1 < r.z1) next.push({ x0: mx0, z0: h.z1, x1: mx1, z1: r.z1 });
    }
    out = next;
  }
  return out;
}

const LAMP_COLOR: Record<LightGroup, number> = { base: 0xfff0d8, em: 0xfff0dc, gen: 0xe6f2ff, shop: 0xffc880 };

// ================================================================== builder
export class LevelBuilder {
  M = mats();
  world = new World();
  nav = new NavGraph();
  root = new THREE.Group();
  batch: Batcher[] = [0, 1, 2, 3, 4, 5].map(() => new Batcher());
  doors: Door[] = [];
  rooms: RoomInfo[] = [];
  spots: LightSpot[] = [];
  items: ItemSpawn[] = [];
  props: PropSpawn[] = [];
  zombies: ZombieSpawn[] = [];
  anchors: Record<string, THREE.Vector3> = {};
  dyn: Record<string, THREE.Mesh> = {};
  signs: Record<string, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial> = {};
  corridor: Map<number, Map<number, number>> = new Map();
  roomNodes: Map<string, number> = new Map();
  crossDoors: Map<number, { x: number; door: Door }[]> = new Map();
  elev = new Elevator();
  train!: TrainHandle;
  obstruction!: { group: THREE.Group; collider: Collider; lift: number };
  private planeGeo = new THREE.PlaneGeometry(1, 1);
  private signGroup = new THREE.Group();

  constructor(public ctx: LevelCtx) {
    this.planeGeo.userData.shared = true;
    this.root.add(this.signGroup);
  }

  // ---------------------------------------------------------- primitives
  solid(li: number, cx: number, cz: number, sx: number, sz: number, h: number, mat: THREE.Material | BoxMat, y0 = 0, kind: 'wall' | 'glass' = 'wall'): void {
    const base = li === 5 ? -4 : LV[li];
    this.batch[li].addBox(cx, base + y0 + h / 2, cz, sx, h, sz, mat);
    this.world.addCollider(cx - sx / 2, base + y0, cz - sz / 2, cx + sx / 2, base + y0 + h, cz + sz / 2, kind);
  }

  /** Decor box with optional collision. x,z centre; y = height above floor of its bottom. */
  box(li: number, x: number, z: number, w: number, d: number, h: number, mat: THREE.Material | BoxMat, o: { y?: number; rot?: number; col?: boolean; rx?: number; rz?: number } = {}): void {
    const base = li === 5 ? -4 : LV[li];
    const y0 = base + (o.y ?? 0);
    const rot = o.rot ?? 0;
    this.batch[li].addBox(x, y0 + h / 2, z, w, h, d, mat, rot, o.rx ?? 0, o.rz ?? 0);
    if (o.col !== false) {
      const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      const hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2;
      this.world.addCollider(x - hx, y0, z - hz, x + hx, y0 + h, z + hz, 'prop');
    }
  }
  /** Non-colliding detail. */
  detail(li: number, x: number, z: number, w: number, d: number, h: number, mat: THREE.Material | BoxMat, o: { y?: number; rot?: number; rx?: number; rz?: number } = {}): void {
    this.box(li, x, z, w, d, h, mat, { ...o, col: false });
  }

  defaultWallMat(li: number): THREE.Material {
    return li === 0 ? this.M.wallConc : this.M.wallHosp;
  }

  wall(li: number, axis: 'x' | 'z', fixed: number, a: number, b: number, o: WallOpts = {}): void {
    const T = o.thick ?? 0.3;
    const h = o.h ?? STOREY_H;
    const mat = o.mat ?? this.defaultWallMat(li);
    const y0 = o.y ?? 0;
    const gaps = [...(o.gaps ?? [])].sort((p, q) => p.c - q.c);
    let cur = a - (o.noExt ? 0 : T / 2);
    const end = b + (o.noExt ? 0 : T / 2);
    const seg = (s: number, e: number): void => {
      if (e - s < 0.02) return;
      const mid = (s + e) / 2, len = e - s;
      if (axis === 'x') this.solid(li, mid, fixed, len, T, h, mat, y0);
      else this.solid(li, fixed, mid, T, len, h, mat, y0);
    };
    for (const g of gaps) {
      seg(cur, g.c - g.w / 2);
      const gh = g.h ?? 2.45;
      if (gh < h - 0.05) {
        if (axis === 'x') this.solid(li, g.c, fixed, g.w, T, h - gh, mat, y0 + gh);
        else this.solid(li, fixed, g.c, T, g.w, h - gh, mat, y0 + gh);
      }
      if (g.door) this.makeDoor(li, axis, fixed, g, y0);
      cur = g.c + g.w / 2;
    }
    seg(cur, end);
  }

  makeDoor(li: number, axis: 'x' | 'z', fixed: number, g: Gap, y0 = 0): Door {
    const d = g.door!;
    const door = new Door(this.world, {
      id: d.id, name: d.name, axis, fixed, c: g.c, w: g.w, y: LV[li] + y0, swing: d.swing ?? 1,
      mat: d.mat ?? 'wood', lock: d.lock ?? null,
    }, this.root, this.M);
    this.doors.push(door);
    return door;
  }

  gateFor(door: Door): Gate {
    return (who: Who): string | null => {
      if (door.barricade) return null;
      const l = door.lock;
      if (!l) return null;
      if (who === 'zombie') return l.reason;
      switch (l.kind) {
        case 'key':
        case 'card': return this.ctx.has(l.item ?? '') ? null : l.reason;
        case 'power': return this.ctx.power().em ? null : l.reason;
        case 'gen': return this.ctx.power().gen ? null : l.reason;
        default: return null;
      }
    };
  }

  slab(li: number, r: Rect, topMat: THREE.Material, y?: number): void {
    const top = y ?? (li === 5 ? -4 : LV[li]);
    const M = this.M;
    this.batch[li].addBox((r.x0 + r.x1) / 2, top - 0.15, (r.z0 + r.z1) / 2, r.x1 - r.x0, 0.3, r.z1 - r.z0, { side: M.concrete, top: topMat, bottom: M.ceiling });
    this.world.addSurface({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y: top });
  }

  patch(li: number, x0: number, z0: number, x1: number, z1: number, mat: THREE.Material, dy = 0): void {
    const base = li === 5 ? -4 : LV[li];
    this.batch[li].addBox((x0 + x1) / 2, base + dy + 0.01, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0, mat);
  }

  sign(text: string, x: number, y: number, z: number, rotY: number, w: number, h: number, style = {}): THREE.Mesh {
    const m = new THREE.Mesh(this.planeGeo, labelMaterial(text, style));
    m.scale.set(w, h, 1);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    this.signGroup.add(m);
    return m;
  }

  /** Level-relative sign (y measured from that storey's floor). */
  signL(li: number, text: string, x: number, y: number, z: number, rotY: number, w: number, h: number, style = {}): THREE.Mesh {
    return this.sign(text, x, (li === 5 ? -4 : LV[li]) + y, z, rotY, w, h, style);
  }

  lamp(li: number, x: number, z: number, group: LightGroup, o: { intensity?: number; distance?: number; flicker?: number; w?: number; d?: number; light?: boolean; always?: boolean; ceil?: number } = {}): void {
    const base = li === 5 ? -4 : LV[li];
    const ceil = o.ceil ?? STOREY_H;
    const lampMat = this.M.lamp[group];
    this.batch[li].addBox(x, base + ceil - 0.04, z, o.w ?? 1.2, 0.06, o.d ?? 0.35, lampMat);
    if (o.light === false) return;
    this.spots.push({
      pos: new THREE.Vector3(x, base + ceil - 0.5, z), color: LAMP_COLOR[group],
      intensity: o.intensity ?? (group === 'shop' ? 44 : 34), distance: o.distance ?? 17, group,
      flicker: o.flicker ?? (group === 'shop' ? 0.25 : 0.1), seed: Math.random() * 100, cur: 0, li, always: o.always,
    });
  }

  roomLights(li: number, r: Rect, group: LightGroup, flicker?: number): void {
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    const nx = Math.max(1, Math.round(w / 8)), nz = Math.max(1, Math.round(d / 9));
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        this.lamp(li, r.x0 + ((i + 0.5) * w) / nx, r.z0 + ((j + 0.5) * d) / nz, group, { flicker });
      }
  }

  anchor(name: string, x: number, y: number, z: number): THREE.Vector3 {
    const v = new THREE.Vector3(x, y, z);
    this.anchors[name] = v;
    return v;
  }
  item(item: string, x: number, z: number, li: number, o: { y?: number; amount?: number; tag?: string } = {}): void {
    this.items.push({ item, x, z, li, ...o });
  }
  prop(kind: string, x: number, z: number, li: number, o: { y?: number; rot?: number } = {}): void {
    this.props.push({ kind, x, z, li, ...o });
  }
  zombie(z: ZombieSpawn): void {
    this.zombies.push(z);
  }

  corrNode(li: number, x: number): number {
    let m = this.corridor.get(li);
    if (!m) { m = new Map(); this.corridor.set(li, m); }
    const key = Math.round(x * 10);
    let id = m.get(key);
    if (id === undefined) {
      id = this.nav.add(x, LV[li], 0, 'corr');
      m.set(key, id);
    }
    return id;
  }

  /** Extra navigation node inside a room, linked to its centre node. */
  roomNode(li: number, name: string, x: number, z: number, linkTo?: string): number {
    const id = this.nav.add(x, LV[li], z, 'room');
    const other = this.roomNodes.get(`${li}:${linkTo ?? name}`);
    if (other !== undefined) this.nav.link(id, other);
    return id;
  }

  // ---------------------------------------------------------- shell
  buildShell(): void {
    const M = this.M;
    const hallA: Rect = { x0: BX0, z0: -2, x1: -23, z1: 2 };
    const hallB: Rect = { x0: 23, z0: -2, x1: BX1, z1: 2 };
    const shaft: Rect = { x0: -1.5, z0: -5.5, x1: 1.5, z1: -2.15 };
    const foot: Rect = { x0: BX0, z0: BZ0, x1: BX1, z1: BZ1 };

    // slabs
    for (let li = 0; li < 5; li++) {
      const holes: Rect[] = [];
      if (li >= 1) holes.push(hallA);
      if (li >= 2) holes.push(hallB);
      if (li >= 1 && li <= 3) holes.push(shaft);
      const top = li === 0 ? M.floorDark : li === 4 ? M.floorRoof : M.floorHosp;
      for (const r of subtractRects(foot, holes)) this.slab(li, r, top);
    }
    // penthouse ceilings above stair halls
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? BX0 - 0.15 : 22, x1 = s < 0 ? -22 : BX1 + 0.15;
      this.batch[4].addBox((x0 + x1) / 2, LV[4] + STOREY_H + 0.15, 0, x1 - x0, 0.3, 4.3, M.concrete);
    }

    // exterior ground + city
    const gnd = new THREE.Mesh(this.planeGeo, M.asphalt);
    gnd.rotation.x = -Math.PI / 2;
    gnd.scale.set(700, 700, 1);
    gnd.position.set(0, -0.32, 0);
    gnd.receiveShadow = true;
    this.root.add(gnd);
    const cityB = new Batcher();
    let seed = 7;
    const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 46; i++) {
      const ang = rnd() * Math.PI * 2, dist = 75 + rnd() * 160;
      const w = 12 + rnd() * 22, d = 12 + rnd() * 22, h = 15 + rnd() * 60;
      cityB.addBox(Math.cos(ang) * dist, h / 2 - 0.3, Math.sin(ang) * dist, w, h, d, M.city);
    }
    cityB.build(this.root, { cast: false, receive: false }, 'city');

    // per-storey shell
    for (let li = 0; li < 5; li++) this.buildStorey(li);
    this.buildStairs();
    this.buildElevator();
    this.buildNavChain();
  }

  buildStorey(li: number): void {
    const M = this.M;
    const y = LV[li];
    if (li === 4) {
      // roof parapet + penthouses
      const wm = M.concrete;
      this.wall(4, 'x', BZ0, BX0, BX1, { h: 1.1, mat: wm });
      this.wall(4, 'x', BZ1, BX0, BX1, { h: 1.1, mat: wm });
      this.wall(4, 'z', BX0, BZ0, -2, { h: 1.1, mat: wm });
      this.wall(4, 'z', BX0, 2, BZ1, { h: 1.1, mat: wm });
      this.wall(4, 'z', BX1, BZ0, -2, { h: 1.1, mat: wm });
      this.wall(4, 'z', BX1, 2, BZ1, { h: 1.1, mat: wm });
      for (const s of [-1, 1]) {
        this.wall(4, 'z', s * BX1, -2, 2, { mat: wm });
        this.wall(4, 'x', -2, Math.min(s * 22, s * 32), Math.max(s * 22, s * 32), { mat: wm });
        this.wall(4, 'x', 2, Math.min(s * 22, s * 32), Math.max(s * 22, s * 32), { mat: wm });
        this.wall(4, 'z', s * 22, -2, 2, { mat: wm, gaps: [{ c: 0, w: 1.8, door: { id: `fire_4_${s}`, name: 'Çatı Kapısı', mat: 'metal', swing: s < 0 ? 1 : -1 } }] });
      }
      return;
    }
    const rowsDef = ROOMS[li];
    const gapsN: Gap[] = [], gapsS: Gap[] = [];
    const wallMat = (r: RoomDef): THREE.Material => (r.wall ? (M[r.wall] as THREE.Material) : this.defaultWallMat(li));

    for (const r of rowsDef) {
      const zs = r.row === 'N' ? -1 : 1;
      const z0 = r.row === 'N' ? BZ0 : 2, z1 = r.row === 'N' ? -2 : BZ1;
      const xc = (r.x0 + r.x1) / 2;
      this.rooms.push({ name: r.name, li, x0: r.x0, x1: r.x1, z0, z1 });
      const rect: Rect = { x0: r.x0 + 0.15, z0: z0 + (zs < 0 ? 0.15 : 0.15), x1: r.x1 - 0.15, z1: z1 - 0.15 };
      if (r.elev) {
        (r.row === 'N' ? gapsN : gapsS).push({ c: 0, w: 1.6 });
        if (r.x0 > BX0) this.wall(li, 'z', r.x0, Math.min(z0, z1), Math.max(z0, z1), { mat: this.M.concrete });
        continue;
      }
      const gaps = r.row === 'N' ? gapsN : gapsS;
      const cn = this.nav.add(xc, y, zs * 8, 'room');
      this.roomNodes.set(`${li}:${r.name}`, cn);
      let doorX = r.door;
      if (r.open) {
        const c = (r.open[0] + r.open[1]) / 2;
        gaps.push({ c, w: r.open[1] - r.open[0], h: 2.9 });
        doorX = c;
        const dn = this.nav.add(c, y, zs * 2, 'door');
        const inn = this.nav.add(c, y, zs * 4.5, 'in');
        this.nav.link(this.corrNode(li, c), dn);
        this.nav.link(dn, inn);
        this.nav.link(inn, cn);
      } else if (r.door !== undefined) {
        const id = `d_${li}_${r.name}`;
        gaps.push({ c: r.door, w: 1.2, door: { id, name: r.name, lock: r.lock ?? null, swing: zs < 0 ? 1 : -1, mat: r.dmat ?? 'wood' } });
      }
      void doorX;
      // divider walls / west door
      if (r.x0 > BX0) {
        const wg: Gap[] = r.west ? [{ c: r.west.z, w: 1.2, door: { id: `w_${li}_${r.name}`, name: r.name, lock: r.west.lock ?? null, swing: 1, mat: 'wood' } }] : [];
        if (!r.shop) this.wall(li, 'z', r.x0, Math.min(z0, z1), Math.max(z0, z1), { mat: wallMat(r), gaps: wg });
        if (r.west) {
          const dn = this.nav.add(r.x0, y, r.west.z, 'door');
          const prev = this.roomNodes.get(`${li}:${this.rooms.filter((q) => q.li === li && q.x1 === r.x0 && ((q.z0 < 0) === (r.row === 'N')))[0]?.name}`);
          const dd = this.doors[this.doors.length - 1];
          if (prev !== undefined) this.nav.link(prev, dn, this.gateFor(dd));
          this.nav.link(dn, cn);
        }
      }
      void rect;
    }
    // corridor walls
    this.wall(li, 'x', -2, BX0, BX1, { gaps: gapsN });
    this.wall(li, 'x', 2, BX0, BX1, { gaps: gapsS });
    // doors → nav (after all doors exist)
    for (const r of rowsDef) {
      if (r.door === undefined || r.elev) continue;
      const zs = r.row === 'N' ? -1 : 1;
      const door = this.doors.find((d) => d.id === `d_${li}_${r.name}`)!;
      const dn = this.nav.add(r.door, y, zs * 2, 'door');
      const inn = this.nav.add(r.door, y, zs * 4, 'in');
      const cn = this.roomNodes.get(`${li}:${r.name}`)!;
      this.nav.link(this.corrNode(li, r.door), dn, this.gateFor(door));
      this.nav.link(dn, inn);
      this.nav.link(inn, cn);
      // door plate on corridor side
      const px = r.door + 0.95;
      this.signL(li, r.name, px > r.x1 - 0.5 ? r.door - 0.95 : px, 2.05, zs * 1.83, zs < 0 ? 0 : Math.PI, 0.8, 0.2, { fg: '#f2f2e8', bg: '#244a52', font: 'bold 52px sans-serif' });
    }

    // outer walls
    this.wall(li, 'x', BZ0, BX0, BX1, { mat: li === 0 ? M.wallConc : M.concrete });
    this.wall(li, 'x', BZ1, BX0, BX1, { mat: li === 0 ? M.wallConc : M.concrete });
    this.wall(li, 'z', BX0, BZ0, BZ1, { mat: li === 0 ? M.wallConc : M.concrete });
    this.wall(li, 'z', BX1, BZ0, BZ1, {
      mat: li === 0 ? M.wallConc : M.concrete,
      gaps: li === 0 ? [{ c: 0, w: 1.8, door: { id: 'door_metro', name: 'Metro Servis Kapısı', mat: 'metal', swing: -1, lock: { kind: 'gen', reason: 'Metro servis kapısı — jeneratör gücü gerekli' } } }] : [],
    });
    // fire doors (stair halls)
    for (const s of [-1, 1]) {
      const lock: DoorLock | null = li === 1 ? { kind: 'power', reason: 'Güvenlik kilidi — acil elektrik yok' } : null;
      const door: Gap = { c: 0, w: 1.8, door: { id: `fire_${li}_${s}`, name: 'Merdiven Kapısı', lock, mat: 'metal', swing: s < 0 ? -1 : 1 } };
      this.wall(li, 'z', s * 22, -2, 2, { gaps: [door] });
      const d = this.doors[this.doors.length - 1];
      let arr = this.crossDoors.get(li);
      if (!arr) { arr = []; this.crossDoors.set(li, arr); }
      arr.push({ x: s * 22, door: d });
      this.signL(li, s < 0 ? 'MERDİVEN A' : 'MERDİVEN B', s * 21.78, 3.0, 0, s < 0 ? Math.PI / 2 : -Math.PI / 2, 1.4, 0.3, { bg: '#0b5a2a', fg: '#ffffff', font: 'bold 56px sans-serif' });
    }
    if (li === 3) {
      this.wall(li, 'z', 10, -2, 2, { gaps: [{ c: 0, w: 1.8, door: { id: 'gate_quar', name: 'Karantina Kapısı', mat: 'metal', swing: -1, lock: { kind: 'card', item: 'quarCard', reason: 'Karantina Erişim Kartı gerekli' } } }] });
      this.quarGate = this.doors[this.doors.length - 1];
      this.signL(li, 'KARANTİNA BÖLGESİ\nYETKİSİZ GİRİŞ YASAK', 9.84, 2.8, 0, -Math.PI / 2, 1.9, 0.5, { bg: '#a81818', fg: '#fff', border: '#fff', font: 'bold 38px sans-serif' });
      this.batch[li].addBox(9.8, y + 3.3, 1.7, 0.2, 0.14, 0.14, M.emRed);
      this.spots.push({ pos: new THREE.Vector3(9.0, y + 2.9, 0), color: 0xff2010, intensity: 16, distance: 9, group: 'base', flicker: 0, seed: 0, cur: 0, li });
    }
    // elevator shaft walls
    this.wall(li, 'z', -1.65, -5.65, -2.0, { mat: M.concrete, noExt: true });
    this.wall(li, 'z', 1.65, -5.65, -2.0, { mat: M.concrete, noExt: true });
    this.wall(li, 'x', -5.65, -1.8, 1.8, { mat: M.concrete, noExt: true });
    // corridor floor stripe & signage
    this.signL(li, `${FLOOR_NAMES[li].toUpperCase()}\n${li === 0 ? '↓ METRO ↓' : 'ÇIKIŞ ←  → ÇIKIŞ'}`, 0, 3.2, -1.84, 0, 2.4, 0.5, { bg: '#16323a', fg: '#e8f4f0', border: '#7aa8a0', font: 'bold 44px sans-serif' });
    // corridor lights
    const grp: LightGroup = li === 1 ? 'em' : 'gen';
    for (let x = -18; x <= 18; x += 6) this.lamp(li, x, 0, grp);
    for (const s of [-1, 1]) {
      if (li === 0 && s > 0) {
        this.lamp(li, 27, 0, grp);
        continue;
      }
      this.lamp(li, s * 27, 0, grp, { w: 0.4, d: 1.2 });
    }
    // red emergency lamps at corridor ends (always on, dim)
    for (const x of [-20.5, 20.5]) {
      this.batch[li].addBox(x, y + 3.35, 0, 0.3, 0.14, 0.14, M.emRed);
      this.spots.push({ pos: new THREE.Vector3(x, y + 3.0, 0), color: 0xff2a14, intensity: li === 1 ? 14 : 9, distance: 9, group: 'base', flicker: 0, seed: 0, cur: 0, li, always: false });
    }
    // exit signs
    for (const s of [-1, 1]) this.batch[li].addBox(s * 21.5, y + 3.0, 1.85, 0.5, 0.2, 0.06, M.exitGreen);
    // fire extinguisher on wall
    this.detail(li, -9, 1.7, 0.16, 0.14, 0.45, M.red, { y: 0.9 });
    this.detail(li, 15, -1.7, 0.16, 0.14, 0.45, M.red, { y: 0.9 });
  }

  buildStairs(): void {
    const M = this.M;
    const stepsGeo = this.batch;
    for (const s of [-1, 1]) {
      const tag = s < 0 ? 'Merdiven A' : 'Merdiven B';
      const startI = s < 0 ? 0 : 1;
      this.stairFoyer(0, s);
      for (let i = 0; i < 4; i++) {
        const y0 = LV[i];
        if (i < startI) continue;
        // central divider
        this.wall(i, 'x', 0, Math.min(s * 23, s * 29), Math.max(s * 23, s * 29), { thick: 0.2, mat: this.M.wallConc, noExt: true });
        const lx0 = Math.min(s * 29, s * 32), lx1 = Math.max(s * 29, s * 32);
        this.world.addSurface({ x0: lx0, x1: lx1, z0: -2, z1: 2, y: y0 + 2 });
        stepsGeo[i].addBox((lx0 + lx1) / 2, y0 + 2 - 0.15, 0, lx1 - lx0, 0.3, 4, { side: M.concrete, top: M.floorHosp, bottom: M.concrete });
        const mkRamp = (zA: number, zB: number, a: number, b: number, ya: number, yb: number): void => {
          this.world.addSurface({ x0: Math.min(a, b), x1: Math.max(a, b), z0: zA, z1: zB, y: 0, ramp: { axis: 'x', a, b, y0: ya, y1: yb, n: 10 } });
          const dir = Math.sign(b - a);
          const run = Math.abs(b - a) / 10;
          for (let k = 0; k < 10; k++) {
            const top = ya + ((yb - ya) * (k + 1)) / 10;
            const cx = a + dir * (k + 0.5) * run;
            stepsGeo[i].addBox(cx, top - 0.225, (zA + zB) / 2, run, 0.45, zB - zA, { side: M.concrete, top: M.floorHosp, bottom: M.concrete });
          }
        };
        mkRamp(0.1, 1.9, s * 23, s * 29, y0, y0 + 2);
        mkRamp(-1.9, -0.1, s * 29, s * 23, y0 + 2, y0 + 4);
        // railings (decor) on the open side of landing
        // nav
        const sw = (x: number, y: number, z: number): number => this.nav.add(s * x, y, z, 'stair');
        const f0 = this.stairFoyer(i, s);
        const a1 = sw(24.2, y0 + 0.6, 1), a2 = sw(26.5, y0 + 1.2, 1), a3 = sw(28.6, y0 + 1.9, 1), lnd = sw(30.5, y0 + 2, 0), b1 = sw(28.4, y0 + 2.4, -1), b2 = sw(26, y0 + 3, -1), b3 = sw(23.9, y0 + 3.8, -1);
        const f1 = this.stairFoyer(i + 1, s);
        const fs = sw(22.8, y0 + 0.05, 0.9);
        const fn = sw(22.8, y0 + 3.95, -0.9);
        this.nav.link(f0, fs, undefined, tag);
        this.nav.link(fs, a1, undefined, tag);
        this.nav.link(a1, a2, undefined, tag);
        this.nav.link(a2, a3, undefined, tag);
        this.nav.link(a3, lnd, undefined, tag);
        this.nav.link(lnd, b1, undefined, tag);
        this.nav.link(b1, b2, undefined, tag);
        this.nav.link(b2, b3, undefined, tag);
        this.nav.link(b3, fn, undefined, tag);
        this.nav.link(fn, f1, undefined, tag);
        // lights
        this.lamp(i, s * 26.5, 1.0, i === 1 ? 'em' : 'gen', { w: 0.3, d: 0.9, light: i !== 99 });
      }
      // top of stair B / A at roof handled via foyer(4)
      this.stairFoyer(4, s);
      // top stair hall lamp at penthouse
      this.lamp(4, s * 27, 0, 'gen', { w: 0.5, d: 1.0 });
    }
  }

  private foyers = new Map<string, number>();
  stairFoyer(li: number, s: number): number {
    const key = `${li}:${s}`;
    let id = this.foyers.get(key);
    if (id === undefined) {
      id = this.nav.add(s * 22.6, LV[li], 0, 'foyer');
      this.foyers.set(key, id);
      const m = this.corridor.get(li) ?? new Map<number, number>();
      this.corridor.set(li, m);
      m.set(Math.round(s * 226), id);
    }
    return id;
  }

  buildNavChain(): void {
    for (let li = 0; li < 5; li++) {
      const m = this.corridor.get(li);
      if (!m) continue;
      for (const x of [-21, 21]) this.corrNode(li, x);
      if (li === 4) continue;
      const arr = [...m.entries()].sort((a, b) => a[0] - b[0]);
      const cd = this.crossDoors.get(li) ?? [];
      for (let k = 0; k < arr.length - 1; k++) {
        const xa = arr[k][0] / 10, xb = arr[k + 1][0] / 10;
        let gate: Gate | undefined;
        for (const c of cd) if (c.x > xa && c.x < xb) gate = this.gateFor(c.door);
        const qg = this.quarGate;
        if (li === 3 && qg && 10 > xa && 10 < xb) gate = this.gateFor(qg);
        this.nav.link(arr[k][1], arr[k + 1][1], gate);
      }
    }
  }
  quarGate: Door | null = null;

  // ---------------------------------------------------------- elevator
  buildElevator(): void {
    const M = this.M;
    const E = this.elev;
    const car = E.car;
    const mk = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = false;
      car.add(m);
      return m;
    };
    mk(2.96, 0.1, 3.3, M.metalDark, 0, -0.05, -3.8);
    mk(0.06, 2.5, 3.3, M.steel, -1.47, 1.25, -3.8);
    mk(0.06, 2.5, 3.3, M.steel, 1.47, 1.25, -3.8);
    mk(2.96, 2.5, 0.06, M.steel, 0, 1.25, -5.45);
    mk(2.96, 0.1, 3.3, M.ceiling, 0, 2.55, -3.8);
    mk(1.0, 0.04, 0.6, M.lamp.gen, 0, 2.5, -3.8);
    mk(0.65, 0.3, 0.06, M.steel, -1.1, 2.25, -2.25);
    mk(0.65, 0.3, 0.06, M.steel, 1.1, 2.25, -2.25);
    mk(0.3, 2.4, 0.06, M.steel, -1.2, 1.2, -2.25);
    mk(0.3, 2.4, 0.06, M.steel, 1.2, 1.2, -2.25);
    // panel with button
    mk(0.3, 0.6, 0.04, M.black, 1.2, 1.3, -2.3);
    E.buttonMat = new THREE.MeshBasicMaterial({ color: 0xff3020 });
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.03), E.buttonMat);
    btn.position.set(1.2, 1.3, -2.33);
    car.add(btn);
    const leafMat = M.steel;
    E.carLeafL = mk(0.8, 2.3, 0.05, leafMat, -0.4, 1.15, -2.2);
    E.carLeafR = mk(0.8, 2.3, 0.05, leafMat, 0.4, 1.15, -2.2);
    E.surface = this.world.addSurface({ x0: -1.5, x1: 1.5, z0: -5.5, z1: -2.15, y: LV[1] });
    car.position.y = LV[1];
    this.root.add(car);
    // landings
    let prevSn = -1;
    for (let li = 0; li < 4; li++) {
      const y = LV[li];
      const mkLeaf = (x: number): THREE.Mesh => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.4, 0.06), M.steel);
        m.position.set(x, y + 1.2, -1.97);
        this.root.add(m);
        return m;
      };
      const l = mkLeaf(-0.4), r = mkLeaf(0.4);
      const col = this.world.addCollider(-0.8, y, -2.1, 0.8, y + 2.4, -1.85, 'door');
      E.landings.push({ collider: col, leafL: l, leafR: r, open: li === 1 ? 0 : 0 });
      // call button + frame
      this.batch[li].addBox(1.25, y + 1.2, -1.83, 0.14, 0.24, 0.05, M.black);
      const bm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.03), E.buttonMat);
      bm.position.set(1.25, y + 1.25, -1.8);
      this.root.add(bm);
      this.sign(['B', '1', '2', '3'][li], 0, y + 2.62, -1.83, 0, 0.3, 0.26, { bg: '#111', fg: '#ff6a30', font: 'bold 90px monospace' });
      this.anchor(`elevCall${li}`, 1.1, y + 1.2, -1.7);
      // nav
      const sn = this.nav.add(0, y, -3.8, 'elev');
      const ln = this.nav.add(0, y, -1.0);
      this.nav.link(this.corrNode(li, 0), ln);
      const gate: Gate = (who) => (who === 'zombie' ? 'z' : this.ctx.power().gen ? null : 'Asansör çalışmıyor — elektrik yok');
      this.nav.link(ln, sn, gate, 'Asansör');
      if (prevSn >= 0) this.nav.link(prevSn, sn, gate, 'Asansör');
      prevSn = sn;
    }
    this.anchor('elevPanel', 1.1, 1.3, -2.6);
  }

  // ---------------------------------------------------------- nav fix-up
  private clearPath(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax, dz = bz - az;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) return true;
    const nx = -dz / dist, nz = dx / dist;
    const dir = new THREE.Vector3(dx / dist, 0, dz / dist);
    for (const off of [-0.3, 0, 0.3]) {
      const o = new THREE.Vector3(ax + nx * off, ay + 0.5, az + nz * off);
      if (this.world.raycast(o, dir, dist, { props: true })) return false;
    }
    void by;
    return true;
  }

  relocateRoomNodes(): void {
    const doorState = this.doors.map((d) => d.collider.active);
    this.doors.forEach((d) => (d.collider.active = false));
    const w = this.world;
    for (const n of this.nav.nodes) {
      if (n.tag !== 'room') continue;
      const li = LV.findIndex((y) => Math.abs(y - n.pos.y) < 0.3);
      const room = this.rooms.find((r) => r.li === li && n.pos.x >= r.x0 && n.pos.x <= r.x1 && n.pos.z >= r.z0 && n.pos.z <= r.z1);
      if (!room) continue;
      const nbrs = this.nav.adj[n.id].map((e) => this.nav.nodes[e.to]);
      const ok = (x: number, z: number): boolean => {
        const p = new THREE.Vector3(x, n.pos.y, z);
        if (w.blocked(p, 0.42, 1.8, 0.5)) return false;
        for (const q of nbrs) if (!this.clearPath(x, n.pos.y, z, q.pos.x, q.pos.y, q.pos.z)) return false;
        return true;
      };
      if (ok(n.pos.x, n.pos.z)) continue;
      let best: [number, number] | null = null;
      let bd = Infinity;
      for (let x = room.x0 + 0.9; x <= room.x1 - 0.9; x += 0.75)
        for (let z = room.z0 + 0.9; z <= room.z1 - 0.9; z += 0.75) {
          const d = Math.hypot(x - n.pos.x, z - n.pos.z);
          if (d < bd && ok(x, z)) { bd = d; best = [x, z]; }
        }
      if (best) {
        n.pos.x = best[0];
        n.pos.z = best[1];
        // keep edge weights consistent
        for (const e of this.nav.adj[n.id]) {
          e.w = n.pos.distanceTo(this.nav.nodes[e.to].pos);
          const back = this.nav.adj[e.to].find((b) => b.to === n.id);
          if (back) back.w = e.w;
        }
      }
    }
    this.doors.forEach((d, i) => (d.collider.active = doorState[i]));
  }

  // ---------------------------------------------------------- finalize
  finish(): Level {
    this.relocateRoomNodes();
    this.root.updateMatrixWorld(true);
    const shadow = { cast: true, receive: true };
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      g.name = i === 5 ? 'metro' : 'level' + i;
      this.root.add(g);
      this.batch[i].build(g, shadow, g.name);
    }
    const root = this.root;
    return {
      root, world: this.world, nav: this.nav, rooms: this.rooms, doors: this.doors, spots: this.spots,
      items: this.items, props: this.props, zombies: this.zombies, anchors: this.anchors, elev: this.elev,
      train: this.train, obstruction: this.obstruction, dyn: this.dyn, signs: this.signs,
      dispose: () => {
        root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
        });
        root.parent?.remove(root);
      },
    };
  }
}

// ================================================================== metro
export function buildMetro(b: LevelBuilder): void {
  const M = b.M;
  const Y = -4;
  const B5 = 5;
  const sk = (x0: number, z0: number, x1: number, z1: number, mat: THREE.Material): void => b.slab(B5, { x0, z0, x1, z1 }, mat, Y);
  const wallBox = (cx: number, cz: number, sx: number, sz: number, y0: number, h: number, mat: THREE.Material): void => b.solid(B5, cx, cz, sx, sz, h, mat, y0);

  // access tunnel x 32..46
  sk(32, -2.5, 46, 2.5, M.floorWet);
  wallBox(39, -2.65, 14.3, 0.3, 0, 3.6, M.wallConc);
  wallBox(39, 2.65, 14.3, 0.3, 0, 3.6, M.wallConc);
  b.batch[B5].addBox(39, Y + 3.75, 0, 14, 0.3, 5.6, M.concrete);
  // station 46..88
  sk(46, -10, 88, 10, M.floorDark);
  wallBox(46, -6.2, 0.3, 7.6, 0, 4.4, M.wallConc);
  wallBox(46, 6.2, 0.3, 7.6, 0, 4.4, M.wallConc);
  b.solid(B5, 46, 0, 0.3, 4.8, 1.0, M.wallConc, 3.4);
  wallBox(67, -10.15, 42.3, 0.3, 0, 4.4, M.wallConc);
  wallBox(67, 10.15, 42.3, 0.3, 0, 4.4, M.wallConc);
  wallBox(88, 5.25, 0.3, 9.5, 0, 4.4, M.wallConc);
  wallBox(88, -7.25, 0.3, 5.5, 0, 4.4, M.wallConc);
  b.solid(B5, 88, -2.0, 0.3, 5.0, 1.0, M.wallConc, 3.4);
  b.batch[B5].addBox(67, Y + 4.55, 0, 42, 0.3, 20.6, M.concrete);
  // east tunnel 88..200
  sk(88, -4.5, 200, 0.5, M.gravel);
  wallBox(144, -4.65, 112.3, 0.3, 0, 3.6, M.wallConc);
  wallBox(144, 0.65, 112.3, 0.3, 0, 3.6, M.wallConc);
  b.batch[B5].addBox(144, Y + 3.75, -2, 112, 0.3, 5.6, M.concrete);
  wallBox(200.2, -2, 0.3, 5.3, 0, 3.6, M.black);
  // track bed
  b.patch(B5, 46, -10, 88, 0, M.gravel, 0);
  // rails (decor)
  for (const z of [-2.35, -0.85, -9.0, -7.5]) {
    b.batch[B5].addBox(67, Y + 0.09, z, 42, 0.12, 0.1, M.steel);
  }
  for (let x = 47; x < 88; x += 1.2) b.batch[B5].addBox(x, Y + 0.04, -1.6, 0.25, 0.07, 2.6, M.woodDark);
  for (let x = 88; x < 200; x += 1.2) b.batch[B5].addBox(x, Y + 0.04, -1.6, 0.25, 0.07, 2.6, M.woodDark);
  for (const z of [-2.35, -0.85]) b.batch[B5].addBox(144, Y + 0.09, z, 112, 0.12, 0.1, M.steel);
  // platform edge strip + platform pillars
  b.batch[B5].addBox(67, Y + 0.02, 0.25, 42, 0.04, 0.5, M.yellowLine);
  for (let x = 52; x < 86; x += 8) {
    b.solid(B5, x, 6.5, 0.8, 0.8, 4.4, M.concrete);
    b.detail(5, x, 6.15, 0.5, 0.05, 0.9, M.lamp.base, { y: 2.2 });
  }
  // platform signage
  b.sign('BAKIM PERONU — METRO SERVİS HATTI', 67, Y + 3.2, 9.95, Math.PI, 5, 0.6, { bg: '#0f2c4a', fg: '#ffffff', font: 'bold 40px sans-serif' });
  b.sign('DİKKAT: RAY ALANI', 56, Y + 1.8, 9.95, Math.PI, 2.4, 0.4, { bg: '#d9b41c', fg: '#111', font: 'bold 46px sans-serif' });
  b.sign('← HASTANE', 46.2, Y + 2.4, 5.0, Math.PI / 2, 1.8, 0.4, { bg: '#16323a', fg: '#fff', font: 'bold 50px sans-serif' });
  b.sign('METRO SERVİS TÜNELİ', 33, Y + 2.7, 2.48, Math.PI, 2.6, 0.35, { bg: '#16323a', fg: '#fff', font: 'bold 44px sans-serif' });
  // lights
  for (const x of [36, 42]) b.lamp(B5, x, 0, 'gen', { distance: 11, intensity: 26, ceil: 3.6 });
  for (let x = 52; x <= 82; x += 10) for (const z of [-5, 5]) b.lamp(B5, x, z, 'gen', { distance: 16, intensity: 40, ceil: 4.4 });
  // lamp() uses STOREY_H as ceiling height; adjust spot heights for the taller station
  // east tunnel lamps
  for (let x = 96; x < 190; x += 14) b.lamp(B5, x, -2, 'gen', { distance: 10, intensity: 12, light: false, ceil: 3.6 });

  // stair B basement hall: metro door foyer nodes
  const hallNode = b.nav.add(28, Y, 0, 'hall');
  const mDoor = b.doors.find((d) => d.id === 'door_metro')!;
  const dn = b.nav.add(31.6, Y, 0);
  b.nav.link(b.stairFoyer(0, 1), hallNode);
  b.nav.link(hallNode, dn);
  const t0 = b.nav.add(34, Y, 0), t1 = b.nav.add(40, Y, 0), t2 = b.nav.add(45, Y, 0);
  b.nav.link(dn, t0, b.gateFor(mDoor));
  b.nav.link(t0, t1);
  b.nav.link(t1, t2);
  const p0 = b.nav.add(50, Y, 4), p1 = b.nav.add(56, Y, 5), p2 = b.nav.add(66, Y, 4.5), p3 = b.nav.add(75, Y, 4), p4 = b.nav.add(84, Y, 3);
  b.nav.link(t2, p0);
  b.nav.link(p0, p1);
  b.nav.link(p1, p2);
  b.nav.link(p2, p3);
  b.nav.link(p3, p4);
  const cab = b.nav.add(68, Y + 0.45, -1.6, 'train');
  const fcar = b.nav.add(58, Y + 0.45, -1.6, 'train');
  b.nav.link(p2, b.nav.add(66.7, Y, 0.4));
  const door2 = b.nav.nodes.length - 1;
  b.nav.link(door2, cab);
  b.nav.link(cab, fcar);
  b.nav.link(p1, fcar);
  const winchN = b.nav.add(76, Y, 2.0);
  b.nav.link(p3, winchN);

  // ---------------- train
  const G = new THREE.Group();
  const parts: { c: Collider; minX: number; maxX: number }[] = [];
  const surfs: { s: Surface; x0: number; x1: number }[] = [];
  const tb = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    G.add(m);
    return m;
  };
  const tcol = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: 'wall' | 'glass' = 'wall'): void => {
    parts.push({ c: b.world.addCollider(x0, y0, z0, x1, y1, z1, kind), minX: x0, maxX: x1 });
  };
  const deckY = Y + 0.45;
  // flatcar deck & chassis
  tb(14, 0.15, 2.8, M.trainBody, 57, deckY - 0.075, -1.6);
  tb(14, 0.3, 2.2, M.metalDark, 57, Y + 0.25, -1.6);
  for (const x of [52, 62]) for (const z of [-2.5, -0.7]) { const w = tb(0.1, 0.8, 0.8, M.steel, x, Y + 0.4, z); w.rotation.z = 0; }
  for (const x of [52, 53.2, 61, 62.2, 66, 68.5]) for (const z of [-2.55, -0.65]) { const w = tb(0.7, 0.7, 0.12, M.metalDark, x, Y + 0.35, z); void w; }
  // north rail
  tb(14, 0.08, 0.08, M.steel, 57, deckY + 0.95, -2.95);
  for (let x = 50.2; x < 64; x += 2.3) tb(0.08, 0.95, 0.08, M.steel, x, deckY + 0.47, -2.95);
  tcol(50, deckY, -3.0, 64, deckY + 1.0, -2.9);
  // cargo
  tb(1.6, 1.0, 1.2, M.metal, 52.5, deckY + 0.5, -2.2);
  tcol(51.7, deckY, -2.8, 53.3, deckY + 1.0, -1.6);
  tb(1.0, 0.7, 1.0, M.wood, 55.2, deckY + 0.35, -2.3);
  tcol(54.7, deckY, -2.8, 55.7, deckY + 0.7, -1.8);
  // cab
  const ch = 2.5;
  tb(6, 0.15, 2.8, M.trainBody, 67, deckY - 0.075, -1.6);
  tb(6, 0.3, 2.2, M.metalDark, 67, Y + 0.25, -1.6);
  tb(6, 0.2, 2.9, M.trainBody, 67, deckY + ch + 0.1, -1.6); // roof
  tb(6.0, ch, 0.12, M.trainBody, 67, deckY + ch / 2, -2.95); // north wall
  tcol(64, deckY, -3.0, 70, deckY + ch, -2.9);
  tb(2.6, ch, 0.12, M.trainBody, 65.3 - 0.1, deckY + ch / 2, -0.25); // south wall west part
  tb(2.2, ch, 0.12, M.trainBody, 68.9, deckY + ch / 2, -0.25); // south wall east part
  tcol(64, deckY, -0.31, 66.4 - 0.1, deckY + ch, -0.19);
  tcol(67.7, deckY, -0.31, 70, deckY + ch, -0.19);
  tb(1.3, 0.8, 0.12, M.trainBody, 67.05, deckY + ch - 0.4, -0.25); // above door
  tb(0.12, ch, 1.0, M.trainBody, 64.05, deckY + ch / 2, -2.45); // back wall with door gap
  tb(0.12, ch, 0.5, M.trainBody, 64.05, deckY + ch / 2, -0.55);
  tcol(63.95, deckY, -3.0, 64.15, deckY + ch, -2.0);
  tcol(63.95, deckY, -0.8, 64.15, deckY + ch, -0.2);
  tb(0.1, 1.4, 2.6, M.glass, 70.0, deckY + 1.5, -1.6);
  tb(0.14, 0.9, 2.8, M.trainBody, 70.0, deckY + 0.45, -1.6);
  tcol(69.9, deckY, -3.0, 70.1, deckY + ch, -0.2, 'glass');
  // control desk
  tb(0.8, 0.9, 2.2, M.metalDark, 69.2, deckY + 0.45, -1.6);
  tcol(68.8, deckY, -2.7, 69.6, deckY + 0.9, -0.5);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x201004, emissive: 0xffe0a0, emissiveIntensity: 0 });
  tb(0.6, 0.06, 0.5, lampMat, 67, deckY + ch - 0.02, -1.6);
  // seat
  tb(0.5, 0.45, 0.5, M.fabricBlue, 67.8, deckY + 0.25, -1.6);
  // battery compartment (north wall)
  tb(0.9, 0.7, 0.2, M.black, 66.0, deckY + 0.9, -2.82);
  b.dyn.batterySlot = tb(0.3, 0.2, 0.08, M.exitGreen, 66.0, deckY + 1.0, -2.7);
  b.dyn.batterySlot.material = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 1.6 });
  // headlight switch + starter
  tb(0.1, 0.3, 0.6, M.black, 68.8, deckY + 1.0, -2.2).rotation.z = 0.5;
  b.dyn.headSwitch = tb(0.08, 0.08, 0.08, M.exitGreen, 68.75, deckY + 1.18, -2.2);
  b.dyn.headSwitch.material = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 1.6 });
  tb(0.14, 0.4, 0.14, M.steel, 68.9, deckY + 1.1, -1.0).rotation.z = -0.6;
  b.dyn.starter = tb(0.2, 0.15, 0.2, M.red, 68.9, deckY + 0.95, -1.0);
  // headlights
  const hl: THREE.SpotLight[] = [];
  const cones: THREE.Mesh[] = [];
  const coneMat = new THREE.MeshBasicMaterial({ map: softCircleTexture('255,245,210'), transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  for (const z of [-2.3, -0.9]) {
    tb(0.2, 0.25, 0.3, M.lamp.base, 70.1, deckY + 0.95, z);
    const sp = new THREE.SpotLight(0xfff2d0, 0, 90, 0.38, 0.5, 1.4);
    sp.position.set(70.2, deckY + 0.95, z);
    sp.target.position.set(100, deckY + 0.2, z - 0.3);
    G.add(sp);
    G.add(sp.target);
    hl.push(sp);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(4, 38, 16, 1, true), coneMat);
    cone.rotation.z = -Math.PI / 2;
    cone.position.set(70.3 + 19, deckY + 0.95, z);
    cone.visible = false;
    G.add(cone);
    cones.push(cone);
  }
  const cabLight = new THREE.PointLight(0xffe0a0, 0, 7, 1.6);
  cabLight.position.set(67, deckY + 2.1, -1.6);
  G.add(cabLight);
  b.root.add(G);

  const train: TrainHandle = {
    group: G, dx: 0, parts, surfaces: surfs, headSpots: hl, cone: cones, cabLight, lampMat,
    centerX: 60, center: new THREE.Vector3(60, Y + 0.5, -1.6),
    setOffset(dx: number) {
      this.dx = dx;
      G.position.x = dx;
      for (const p of parts) { p.c.minX = p.minX + dx; p.c.maxX = p.maxX + dx; }
      for (const s of surfs) { s.s.x0 = s.x0 + dx; s.s.x1 = s.x1 + dx; }
      this.center.x = this.centerX + dx;
    },
  };
  const addS = (x0: number, x1: number, z0: number, z1: number, y: number): void => {
    const s = b.world.addSurface({ x0, x1, z0, z1, y });
    surfs.push({ s, x0, x1 });
  };
  addS(50, 64, -3.0, -0.2, deckY);
  addS(64, 70, -3.0, -0.2, deckY);
  b.train = train;

  // anchors
  b.anchor('trainBattery', 66.0, deckY + 0.9, -2.5);
  b.anchor('headSwitch', 68.5, deckY + 1.1, -2.2);
  b.anchor('starter', 68.6, deckY + 1.0, -1.0);
  b.anchor('trainBoard', 60, Y + 0.5, -1.6);
  b.anchor('metroPlatform', 66, Y, 3);

  // ---------------- obstruction
  const og = new THREE.Group();
  const rub = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, rot = 0): void => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.set(rot * 0.3, rot, rot * 0.2);
    m.castShadow = true;
    og.add(m);
  };
  rub(3, 4.2, 20, 79.5, Y + 2.1, 0, M.rubble);
  for (let i = 0; i < 12; i++) rub(0.8 + (i % 3) * 0.6, 0.7, 1.2 + (i % 4) * 0.4, 77.8 + (i % 4) * 0.9, Y + 0.4 + (i % 3) * 1.5, -9 + i * 0.85, M.rubble, i * 0.7);
  rub(0.3, 0.3, 9, 78.2, Y + 3.0, -4.7, M.metalDark, 0.2);
  rub(0.25, 4.2, 0.25, 78.0, Y + 2.1, -2.0, M.metalDark, 0.1);
  rub(0.25, 4.2, 0.25, 78.0, Y + 2.1, -7.0, M.metalDark, -0.1);
  const warn = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.8), labelMaterial('GEÇİT KAPALI\nENKAZ', { bg: '#a81818', fg: '#fff', font: 'bold 44px sans-serif' }));
  warn.position.set(77.9, Y + 2.2, -2.0);
  warn.rotation.y = -Math.PI / 2;
  og.add(warn);
  b.root.add(og);
  const ocol = b.world.addCollider(78, Y, -10, 81, Y + 4.4, 10, 'wall');
  b.obstruction = { group: og, collider: ocol, lift: 0 };
  // winch
  b.box(B5, 76, 1.6, 1.0, 0.8, 1.1, M.metalDark);
  b.box(B5, 76, 1.6, 0.5, 1.2, 0.35, M.steel, { y: 1.1, col: false });
  const winchLamp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 1.6 }));
  winchLamp.position.set(76.55, Y + 1.0, 1.6);
  b.root.add(winchLamp);
  b.dyn.winchLamp = winchLamp;
  b.anchor('winch', 76, Y + 1.0, 1.5);
  b.sign('VİNÇ KONTROL', 76, Y + 2.0, 2.2, Math.PI, 1.2, 0.3, { bg: '#d9b41c', fg: '#111', font: 'bold 40px sans-serif' });
  // minigun emplacement
  b.box(B5, 59, 3.2, 1.6, 0.4, 0.6, M.rubble); // sandbag walls
  b.box(B5, 57.9, 2.6, 0.4, 1.2, 0.6, M.rubble);
  b.box(B5, 60.1, 2.6, 0.4, 1.2, 0.6, M.rubble);
  b.box(B5, 59, 2.5, 0.5, 0.5, 1.0, M.metalDark);
  b.anchor('minigun', 59, Y + 1.0, 2.4);
  b.box(B5, 61.8, 2.4, 0.6, 0.5, 0.4, M.rubble);
  b.sign('SAVUNMA MEVZİİ', 59, Y + 2.0, 9.9, Math.PI, 0.01, 0.01);
}

export function buildLevel(ctx: LevelCtx): Level {
  const b = new LevelBuilder(ctx);
  b.buildShell();
  buildMetro(b);
  decorate(b);
  return b.finish();
}
