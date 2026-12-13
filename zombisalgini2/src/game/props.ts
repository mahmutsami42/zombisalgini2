import * as THREE from 'three';
import { mats } from './textures';
import { Collider, NO_GROUND, World } from './world';
import type { Sfx } from './audio';
import { buildWeaponModel, WeaponId } from './weapons';
import { softCircleTexture } from './textures';

// ------------------------------------------------------------------ items
export interface ItemDef {
  id: string;
  name: string;
  mission: boolean;
  cat: 'ammo' | 'med' | 'key' | 'misc' | 'weapon';
  desc: string;
}

export const ITEM_DEFS: Record<string, ItemDef> = {
  ammo_pistol: { id: 'ammo_pistol', name: 'Tabanca Mermisi', mission: false, cat: 'ammo', desc: '9mm' },
  ammo_shell: { id: 'ammo_shell', name: 'Pompalı Fişeği', mission: false, cat: 'ammo', desc: '12 kalibre' },
  ammo_rifle: { id: 'ammo_rifle', name: 'Tüfek Mermisi', mission: false, cat: 'ammo', desc: 'Uzun menzil' },
  ammo_minigun: { id: 'ammo_minigun', name: 'Mini Top Mühimmatı', mission: false, cat: 'ammo', desc: 'Kayışlı' },
  medkit: { id: 'medkit', name: 'İlk Yardım Çantası', mission: false, cat: 'med', desc: 'H — +55 can' },
  pills: { id: 'pills', name: 'Ağrı Kesici', mission: false, cat: 'med', desc: 'J — +22 can' },
  food: { id: 'food', name: 'Konserve Yiyecek', mission: false, cat: 'med', desc: 'K — +12 can' },
  water: { id: 'water', name: 'Su Şişesi', mission: false, cat: 'med', desc: 'K — dayanıklılık' },
  battery: { id: 'battery', name: 'Fener Pili', mission: false, cat: 'misc', desc: 'B — fener şarjı' },
  staffKey: { id: 'staffKey', name: 'Personel Anahtarı', mission: true, cat: 'key', desc: 'Güvenlik odası' },
  map: { id: 'map', name: 'Hastane Haritası', mission: true, cat: 'key', desc: 'Kat planları' },
  accessCard: { id: 'accessCard', name: 'Erişim Kartı', mission: true, cat: 'key', desc: 'Elektrik odası, dolaplar' },
  quarCard: { id: 'quarCard', name: 'Karantina Erişim Kartı', mission: true, cat: 'key', desc: '3. kat karantina kapısı' },
  fuel: { id: 'fuel', name: 'Jeneratör Yakıtı', mission: true, cat: 'key', desc: 'Bodrum jeneratörü' },
  fuse: { id: 'fuse', name: 'Büyük Sigorta', mission: true, cat: 'key', desc: 'Bodrum jeneratörü' },
  trainKey: { id: 'trainKey', name: 'Tren Anahtarı', mission: true, cat: 'key', desc: 'Metro bakım treni' },
  trainBattery: { id: 'trainBattery', name: 'Tren Aküsü', mission: true, cat: 'key', desc: 'Metro bakım treni' },
};

export function weaponItemId(w: WeaponId): string {
  return 'weapon:' + w;
}

let itemGeo: Record<string, THREE.BufferGeometry> | null = null;
let itemMat: Record<string, THREE.MeshStandardMaterial> | null = null;
let glowMat: THREE.SpriteMaterial | null = null;

function ig(): Record<string, THREE.BufferGeometry> {
  if (itemGeo) return itemGeo;
  const mk = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    g.userData.shared = true;
    return g;
  };
  itemGeo = {
    box: mk(new THREE.BoxGeometry(1, 1, 1)),
    cyl: mk(new THREE.CylinderGeometry(0.5, 0.5, 1, 14)),
  };
  return itemGeo;
}
function im(): Record<string, THREE.MeshStandardMaterial> {
  if (itemMat) return itemMat;
  itemMat = {
    olive: new THREE.MeshStandardMaterial({ color: 0x4a5238, roughness: 0.6, metalness: 0.3 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a23a, roughness: 0.3, metalness: 0.9 }),
    red: new THREE.MeshStandardMaterial({ color: 0xb02020, roughness: 0.5, metalness: 0.2 }),
    orange: new THREE.MeshStandardMaterial({ color: 0xe07a1a, roughness: 0.5, metalness: 0 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x3a6ab0, roughness: 0.3, metalness: 0.1, transparent: true, opacity: 0.85 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.6, metalness: 0.4 }),
    white: new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.5, metalness: 0 }),
    card: new THREE.MeshStandardMaterial({ color: 0x2e6aa8, roughness: 0.4, metalness: 0.2 }),
    cardY: new THREE.MeshStandardMaterial({ color: 0xd8b020, roughness: 0.4, metalness: 0.2 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xd8cfae, roughness: 0.9, metalness: 0 }),
    can: new THREE.MeshStandardMaterial({ color: 0x9a9a98, roughness: 0.3, metalness: 0.9 }),
    green: new THREE.MeshStandardMaterial({ color: 0x2f6a3a, roughness: 0.4, metalness: 0.1, transparent: true, opacity: 0.8 }),
  };
  return itemMat;
}

function part(parent: THREE.Object3D, geo: 'box' | 'cyl', mat: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(ig()[geo], mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function buildItemMesh(id: string): THREE.Object3D {
  const g = new THREE.Group();
  const m = im();
  if (id.startsWith('weapon:')) {
    const wmodel = buildWeaponModel(id.slice(7) as WeaponId);
    wmodel.group.scale.setScalar(0.85);
    wmodel.group.rotation.set(0, Math.PI / 2, 0);
    wmodel.group.position.y = 0.08;
    // strip hands (children with glove-like colours are harmless lying around)
    g.add(wmodel.group);
    return g;
  }
  switch (id) {
    case 'ammo_pistol': part(g, 'box', m.olive, 0.12, 0.05, 0.08); part(g, 'box', m.brass, 0.1, 0.01, 0.06, 0, 0.03, 0); break;
    case 'ammo_shell': for (let i = 0; i < 3; i++) { part(g, 'cyl', m.red, 0.035, 0.12, 0.035, i * 0.05 - 0.05, 0.03, 0).rotation.z = Math.PI / 2; part(g, 'cyl', m.brass, 0.036, 0.03, 0.036, i * 0.05 - 0.05, 0.03, 0.05).rotation.x = Math.PI / 2; } break;
    case 'ammo_rifle': part(g, 'box', m.black, 0.13, 0.06, 0.09); part(g, 'cyl', m.brass, 0.02, 0.1, 0.02, 0, 0.05, 0); break;
    case 'ammo_minigun': part(g, 'box', m.olive, 0.3, 0.2, 0.2); part(g, 'box', m.brass, 0.26, 0.04, 0.16, 0, 0.12, 0); break;
    case 'medkit': part(g, 'box', mats().medBox, 0.3, 0.12, 0.2); break;
    case 'pills': part(g, 'cyl', m.orange, 0.05, 0.1, 0.05); part(g, 'cyl', m.white, 0.052, 0.025, 0.052, 0, 0.06, 0); break;
    case 'food': part(g, 'cyl', m.can, 0.08, 0.1, 0.08); part(g, 'cyl', m.red, 0.082, 0.05, 0.082); break;
    case 'water': part(g, 'cyl', m.blue, 0.07, 0.22, 0.07, 0, 0.11, 0); part(g, 'cyl', m.white, 0.04, 0.03, 0.04, 0, 0.24, 0); break;
    case 'battery': part(g, 'cyl', m.black, 0.045, 0.13, 0.045, 0, 0.065, 0); part(g, 'cyl', m.brass, 0.03, 0.025, 0.03, 0, 0.14, 0); break;
    case 'staffKey': part(g, 'cyl', m.brass, 0.05, 0.01, 0.05, 0, 0.01, 0); part(g, 'box', m.brass, 0.1, 0.01, 0.02, 0.07, 0.01, 0); part(g, 'box', m.brass, 0.02, 0.01, 0.03, 0.11, 0.01, 0.02); break;
    case 'map': part(g, 'box', m.paper, 0.26, 0.015, 0.2); part(g, 'box', m.blue, 0.18, 0.017, 0.12); break;
    case 'accessCard': part(g, 'box', m.card, 0.09, 0.01, 0.06); part(g, 'box', m.white, 0.03, 0.012, 0.02, -0.02, 0, 0); break;
    case 'quarCard': part(g, 'box', m.cardY, 0.09, 0.01, 0.06); part(g, 'box', m.black, 0.03, 0.012, 0.02, -0.02, 0, 0); break;
    case 'fuel': part(g, 'box', m.red, 0.3, 0.38, 0.14, 0, 0.19, 0); part(g, 'box', m.black, 0.08, 0.06, 0.05, 0.08, 0.41, 0); break;
    case 'fuse': part(g, 'cyl', m.white, 0.06, 0.2, 0.06, 0, 0.1, 0); part(g, 'cyl', m.brass, 0.065, 0.04, 0.065, 0, 0.02, 0); part(g, 'cyl', m.brass, 0.065, 0.04, 0.065, 0, 0.18, 0); break;
    case 'trainKey': part(g, 'cyl', m.brass, 0.07, 0.015, 0.07, 0, 0.01, 0); part(g, 'box', m.brass, 0.16, 0.015, 0.03, 0.1, 0.01, 0); part(g, 'box', m.brass, 0.03, 0.015, 0.05, 0.16, 0.01, 0.03); break;
    case 'trainBattery': part(g, 'box', m.black, 0.36, 0.22, 0.2, 0, 0.11, 0); part(g, 'cyl', m.brass, 0.04, 0.04, 0.04, -0.1, 0.24, 0); part(g, 'cyl', m.red, 0.04, 0.04, 0.04, 0.1, 0.24, 0); break;
    default: part(g, 'box', m.white, 0.1, 0.1, 0.1);
  }
  const def = ITEM_DEFS[id];
  if (def?.mission) {
    if (!glowMat) glowMat = new THREE.SpriteMaterial({ map: softCircleTexture('255,220,120'), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const s = new THREE.Sprite(glowMat);
    s.scale.setScalar(0.7);
    s.position.y = 0.12;
    g.add(s);
  }
  return g;
}

// ------------------------------------------------------------------ props
export interface PropDef {
  kind: string;
  name: string;
  mass: number;
  half: [number, number, number];
  pushable: boolean;
  throwable: boolean;
  barricade: boolean;
  sound: Sfx;
  build: () => THREE.Object3D;
}

let pm: Record<string, THREE.MeshStandardMaterial> | null = null;
function P(): Record<string, THREE.MeshStandardMaterial> {
  if (pm) return pm;
  const M = mats();
  pm = {
    glassGreen: new THREE.MeshStandardMaterial({ color: 0x3a7a4a, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.7 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.9 }),
    tray: new THREE.MeshStandardMaterial({ color: 0xd0501a, roughness: 0.5 }),
    wood: M.wood,
    steel: M.steel,
    metal: M.metal,
    dark: M.metalDark,
    rubber: M.rubber,
    fabric: M.fabricBlue,
    sheet: M.sheet,
    red: new THREE.MeshStandardMaterial({ color: 0xaa1c1c, roughness: 0.4, metalness: 0.4 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x6a8aa0, roughness: 0.5 }),
    crate: new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.8 }),
    mustard: M.mustard,
  };
  return pm;
}

function b(parent: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  return part(parent, 'box', m, w, h, d, x, y, z);
}
function c(parent: THREE.Object3D, r: number, h: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  return part(parent, 'cyl', m, r * 2, h, r * 2, x, y, z);
}

function chairBuild(): THREE.Object3D {
  const g = new THREE.Group();
  const p = P();
  b(g, 0.42, 0.05, 0.42, p.plastic, 0, 0.45, 0);
  b(g, 0.42, 0.45, 0.05, p.plastic, 0, 0.7, -0.19);
  for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) b(g, 0.04, 0.45, 0.04, p.steel, x, 0.225, z);
  return g;
}

export const PROP_DEFS: Record<string, PropDef> = {
  bottle: { kind: 'bottle', name: 'Şişe', mass: 0.45, half: [0.04, 0.11, 0.04], pushable: false, throwable: true, barricade: false, sound: 'glass', build: () => { const g = new THREE.Group(); c(g, 0.035, 0.18, P().glassGreen, 0, 0, 0); c(g, 0.015, 0.08, P().glassGreen, 0, 0.12, 0); return g; } },
  cup: { kind: 'cup', name: 'Bardak', mass: 0.08, half: [0.04, 0.05, 0.04], pushable: false, throwable: true, barricade: false, sound: 'tray', build: () => { const g = new THREE.Group(); c(g, 0.04, 0.1, P().paper, 0, 0, 0); c(g, 0.041, 0.03, P().red, 0, 0.0, 0); return g; } },
  tray: { kind: 'tray', name: 'Yemek Tepsisi', mass: 0.5, half: [0.2, 0.025, 0.15], pushable: false, throwable: true, barricade: false, sound: 'tray', build: () => { const g = new THREE.Group(); b(g, 0.4, 0.03, 0.3, P().tray, 0, 0, 0); return g; } },
  stool: { kind: 'stool', name: 'Tabure', mass: 3, half: [0.2, 0.22, 0.2], pushable: false, throwable: true, barricade: true, sound: 'thud', build: () => { const g = new THREE.Group(); c(g, 0.2, 0.05, P().wood, 0, 0.17, 0); for (const [x, z] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) b(g, 0.04, 0.34, 0.04, P().steel, x, 0, z); return g; } },
  crate: { kind: 'crate', name: 'Küçük Sandık', mass: 6, half: [0.25, 0.2, 0.25], pushable: false, throwable: true, barricade: true, sound: 'thud', build: () => { const g = new THREE.Group(); b(g, 0.5, 0.4, 0.5, P().crate, 0, 0, 0); b(g, 0.52, 0.05, 0.52, P().wood, 0, 0.15, 0); b(g, 0.52, 0.05, 0.52, P().wood, 0, -0.15, 0); return g; } },
  wrench: { kind: 'wrench', name: 'İngiliz Anahtarı', mass: 1.1, half: [0.15, 0.03, 0.04], pushable: false, throwable: true, barricade: false, sound: 'clang', build: () => { const g = new THREE.Group(); b(g, 0.3, 0.03, 0.04, P().steel, 0, 0, 0); b(g, 0.07, 0.04, 0.08, P().steel, 0.15, 0, 0); return g; } },
  extinguisher: { kind: 'extinguisher', name: 'Yangın Tüpü', mass: 5, half: [0.08, 0.23, 0.08], pushable: false, throwable: true, barricade: false, sound: 'clang', build: () => { const g = new THREE.Group(); c(g, 0.08, 0.42, P().red, 0, 0, 0); b(g, 0.05, 0.05, 0.12, P().dark, 0, 0.24, 0); return g; } },
  chair: { kind: 'chair', name: 'Sandalye', mass: 4, half: [0.22, 0.45, 0.22], pushable: false, throwable: true, barricade: true, sound: 'thud', build: chairBuild },
  trolley: { kind: 'trolley', name: 'Servis Arabası', mass: 22, half: [0.4, 0.45, 0.28], pushable: true, throwable: false, barricade: true, sound: 'clang', build: () => { const g = new THREE.Group(); const p = P(); b(g, 0.8, 0.03, 0.56, p.steel, 0, 0.8, 0); b(g, 0.8, 0.03, 0.56, p.steel, 0, 0.35, 0); for (const [x, z] of [[-0.38, -0.26], [0.38, -0.26], [-0.38, 0.26], [0.38, 0.26]]) { b(g, 0.03, 0.9, 0.03, p.steel, x, 0.45, z); c(g, 0.04, 0.03, p.rubber, x, 0.04, z); } b(g, 0.04, 0.2, 0.5, p.steel, -0.4, 0.95, 0); return g; } },
  wheelchair: { kind: 'wheelchair', name: 'Tekerlekli Sandalye', mass: 14, half: [0.3, 0.45, 0.4], pushable: true, throwable: false, barricade: true, sound: 'clang', build: () => { const g = new THREE.Group(); const p = P(); b(g, 0.45, 0.05, 0.45, p.fabric, 0, 0.48, 0); b(g, 0.45, 0.45, 0.05, p.fabric, 0, 0.75, 0.22); for (const s of [-1, 1]) { const w = c(g, 0.3, 0.04, p.rubber, s * 0.27, 0.3, 0.1); w.rotation.z = Math.PI / 2; b(g, 0.03, 0.03, 0.4, p.steel, s * 0.22, 0.5, 0); c(g, 0.06, 0.03, p.rubber, s * 0.2, 0.06, -0.3).rotation.z = Math.PI / 2; } b(g, 0.4, 0.03, 0.04, p.steel, 0, 1.0, 0.26); return g; } },
  bed: { kind: 'bed', name: 'Hasta Yatağı', mass: 70, half: [0.5, 0.45, 1.0], pushable: true, throwable: false, barricade: false, sound: 'clang', build: () => { const g = new THREE.Group(); const p = P(); b(g, 0.9, 0.04, 1.95, p.steel, 0, 0.45, 0); b(g, 0.85, 0.14, 1.85, p.sheet, 0, 0.54, 0); b(g, 0.5, 0.1, 0.35, p.sheet, 0, 0.66, 0.7); for (const s of [-1, 1]) { b(g, 0.03, 0.3, 1.2, p.steel, s * 0.45, 0.75, 0.0); } b(g, 0.9, 0.5, 0.05, p.steel, 0, 0.75, 0.98); b(g, 0.9, 0.4, 0.05, p.steel, 0, 0.7, -0.98); for (const [x, z] of [[-0.4, -0.9], [0.4, -0.9], [-0.4, 0.9], [0.4, 0.9]]) { b(g, 0.04, 0.3, 0.04, p.steel, x, 0.2, z); c(g, 0.05, 0.05, p.rubber, x, 0.05, z); } return g; } },
};

export class PropBody {
  mesh: THREE.Object3D;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  spin = 0;
  held = false;
  frozen = false;
  sleeping = false;
  sleepT = 0;
  impactCd = 0;
  collider: Collider | null = null;
  barricade = false;
  grounded = false;
  constructor(public def: PropDef) {
    this.mesh = def.build();
    this.mesh.traverse((o) => { o.castShadow = false; });
  }
  get radius(): number {
    return Math.max(this.def.half[0], this.def.half[2]);
  }
}

export interface PropHostZombie {
  pos: THREE.Vector3;
  dead: boolean;
  radius: number;
  height: number;
  hitByProp(impulse: number, dir: THREE.Vector3, mass: number): void;
}
export interface PropHost {
  world: World;
  zombies(): PropHostZombie[];
  noise(pos: THREE.Vector3, radius: number, kind: string): void;
  sfx(name: Sfx, pos: THREE.Vector3, vol?: number): void;
}

export class PropSystem {
  bodies: PropBody[] = [];
  readonly cap = 70;
  constructor(private scene: THREE.Object3D, private host: PropHost) {}

  add(kind: string, x: number, y: number | null, z: number, rotY = 0): PropBody | null {
    const def = PROP_DEFS[kind];
    if (!def || this.bodies.length >= this.cap) return null;
    const body = new PropBody(def);
    const gy = this.host.world.groundAt(x, z, (y ?? 0) + 0.4, 0.6);
    body.pos.set(x, y ?? (gy === NO_GROUND ? 0 : gy) + def.half[1], z);
    if (y !== null) body.pos.y = y + def.half[1];
    body.mesh.position.copy(body.pos);
    body.mesh.position.y -= def.half[1];
    body.mesh.rotation.y = rotY;
    this.scene.add(body.mesh);
    if (def.pushable) {
      const h = def.half;
      const hx = Math.abs(Math.cos(rotY)) * h[0] + Math.abs(Math.sin(rotY)) * h[2];
      const hz = Math.abs(Math.sin(rotY)) * h[0] + Math.abs(Math.cos(rotY)) * h[2];
      body.collider = this.host.world.addCollider(x - hx, body.pos.y - h[1], z - hz, x + hx, body.pos.y + h[1], z + hz, 'prop', body);
      body.collider.pushable = true;
      body.sleeping = true;
    }
    this.bodies.push(body);
    return body;
  }

  remove(body: PropBody): void {
    const i = this.bodies.indexOf(body);
    if (i >= 0) this.bodies.splice(i, 1);
    this.scene.remove(body.mesh);
    if (body.collider) this.host.world.removeCollider(body.collider);
  }

  clear(): void {
    for (const b2 of [...this.bodies]) this.remove(b2);
  }

  /** Called by the world when the player (or an impulse) shoves a pushable collider. Returns resolved fraction. */
  push(body: PropBody, dx: number, dz: number): number {
    if (!body.collider) return 0;
    const f = 1 / (1 + body.def.mass / 70);
    const mx = dx * f, mz = dz * f;
    const c = body.collider;
    const nx0 = c.minX + mx, nx1 = c.maxX + mx, nz0 = c.minZ + mz, nz1 = c.maxZ + mz;
    for (const o of this.host.world.colliders) {
      if (o === c || !o.active || o.kind === 'glass') continue;
      if (o.maxY <= c.minY + 0.1 || o.minY >= c.maxY) continue;
      if (nx1 > o.minX && nx0 < o.maxX && nz1 > o.minZ && nz0 < o.maxZ) return 0;
    }
    c.minX = nx0; c.maxX = nx1; c.minZ = nz0; c.maxZ = nz1;
    body.pos.x += mx;
    body.pos.z += mz;
    body.mesh.position.x = body.pos.x;
    body.mesh.position.z = body.pos.z;
    body.impactCd -= 0.02;
    if (body.impactCd < -0.6) {
      body.impactCd = 0;
      this.host.sfx('scrape', body.pos, 0.35);
    }
    return f;
  }

  step(dt: number): void {
    const w = this.host.world;
    const zs = this.host.zombies();
    for (const b2 of this.bodies) {
      if (b2.held || b2.frozen || b2.sleeping) continue;
      b2.impactCd = Math.max(0, b2.impactCd - dt);
      const h = b2.def.half;
      const sub = b2.vel.length() > 14 ? 2 : 1;
      for (let s = 0; s < sub; s++) {
        const sdt = dt / sub;
        b2.vel.y -= 16 * sdt;
        b2.pos.addScaledVector(b2.vel, sdt);
        // walls
        for (const c of w.colliders) {
          if (!c.active || c.owner === b2) continue;
          if (b2.pos.x + h[0] < c.minX || b2.pos.x - h[0] > c.maxX || b2.pos.z + h[2] < c.minZ || b2.pos.z - h[2] > c.maxZ || b2.pos.y + h[1] < c.minY || b2.pos.y - h[1] > c.maxY) continue;
          const px = Math.min(b2.pos.x + h[0] - c.minX, c.maxX - (b2.pos.x - h[0]));
          const py = Math.min(b2.pos.y + h[1] - c.minY, c.maxY - (b2.pos.y - h[1]));
          const pz = Math.min(b2.pos.z + h[2] - c.minZ, c.maxZ - (b2.pos.z - h[2]));
          if (py < px && py < pz) {
            if (b2.pos.y > (c.minY + c.maxY) / 2) b2.pos.y += py; else b2.pos.y -= py;
            if (Math.abs(b2.vel.y) > 2.5) this.impact(b2, Math.abs(b2.vel.y));
            b2.vel.y *= -0.3;
            b2.vel.x *= 0.85; b2.vel.z *= 0.85;
          } else if (px < pz) {
            const dir = b2.pos.x > (c.minX + c.maxX) / 2 ? 1 : -1;
            b2.pos.x += dir * px;
            if (Math.abs(b2.vel.x) > 2.5) this.impact(b2, Math.abs(b2.vel.x));
            b2.vel.x *= -0.35;
          } else {
            const dir = b2.pos.z > (c.minZ + c.maxZ) / 2 ? 1 : -1;
            b2.pos.z += dir * pz;
            if (Math.abs(b2.vel.z) > 2.5) this.impact(b2, Math.abs(b2.vel.z));
            b2.vel.z *= -0.35;
          }
        }
        // ground
        const gh = w.groundAt(b2.pos.x, b2.pos.z, b2.pos.y - h[1], 0.25);
        b2.grounded = false;
        if (gh > NO_GROUND && b2.pos.y - h[1] <= gh) {
          b2.pos.y = gh + h[1];
          if (b2.vel.y < -2.5) this.impact(b2, -b2.vel.y);
          b2.vel.y = b2.vel.y < -1.2 ? -b2.vel.y * 0.28 : 0;
          const fr = Math.max(0, 1 - 7 * sdt);
          b2.vel.x *= fr; b2.vel.z *= fr; b2.spin *= fr;
          b2.grounded = true;
        }
      }
      if (b2.pos.y < -30) { this.remove(b2); return; }
      // zombie hits
      const speed = b2.vel.length();
      if (speed > 3.5 && b2.def.throwable) {
        for (const z of zs) {
          if (z.dead) continue;
          const dx = z.pos.x - b2.pos.x, dz = z.pos.z - b2.pos.z;
          if (dx * dx + dz * dz > (z.radius + h[0] + 0.1) ** 2) continue;
          if (b2.pos.y < z.pos.y || b2.pos.y > z.pos.y + z.height) continue;
          const impulse = b2.def.mass * speed;
          z.hitByProp(impulse, b2.vel.clone().normalize(), b2.def.mass);
          this.host.sfx('hit_flesh', b2.pos, 0.6);
          b2.vel.multiplyScalar(-0.25);
          b2.vel.y = 1.5;
          break;
        }
      }
      // visuals
      b2.mesh.position.set(b2.pos.x, b2.pos.y - h[1], b2.pos.z);
      if (speed > 2 && !b2.grounded) {
        b2.mesh.rotation.x += dt * 5 * Math.sign(b2.vel.z || 1);
        b2.mesh.rotation.z += dt * 3 * Math.sign(b2.vel.x || 1);
      } else {
        b2.mesh.rotation.x *= Math.max(0, 1 - dt * 8);
        b2.mesh.rotation.z *= Math.max(0, 1 - dt * 8);
        b2.mesh.rotation.y += b2.spin * dt;
      }
      if (b2.grounded && speed < 0.2) {
        b2.sleepT += dt;
        if (b2.sleepT > 0.5) { b2.sleeping = true; b2.mesh.rotation.x = 0; b2.mesh.rotation.z = 0; }
      } else b2.sleepT = 0;
    }
  }

  private impact(b2: PropBody, speed: number): void {
    if (b2.impactCd > 0) return;
    b2.impactCd = 0.2;
    const loud = Math.min(26, 3 + b2.def.mass * speed * 0.9);
    this.host.noise(b2.pos, loud, 'prop');
    this.host.sfx(b2.def.sound, b2.pos, Math.min(1, 0.3 + speed * 0.08));
  }
}
