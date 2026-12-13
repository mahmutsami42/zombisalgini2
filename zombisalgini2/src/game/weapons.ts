import * as THREE from 'three';

export type WeaponId = 'bar' | 'axe' | 'pistol' | 'shotgun' | 'sniper' | 'chainsaw' | 'minigun';
export type AmmoType = 'pistol' | 'shell' | 'rifle' | 'minigun';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  slot: number;
  kind: 'melee' | 'gun' | 'saw';
  auto: boolean;
  damage: number;
  pellets: number;
  spread: number; // degrees
  interval: number; // seconds between shots
  mag: number;
  reload: number; // seconds (per shell for shotgun)
  recoil: number; // degrees kick
  range: number;
  noise: number; // metres
  reach: number; // melee reach
  ammo: AmmoType | null;
  swingDelay: number;
  headshot: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  bar: { id: 'bar', name: 'Demir Çubuk', slot: 1, kind: 'melee', auto: true, damage: 34, pellets: 1, spread: 0, interval: 0.75, mag: 0, reload: 0, recoil: 0, range: 0, noise: 9, reach: 2.1, ammo: null, swingDelay: 0.22, headshot: 1.3 },
  axe: { id: 'axe', name: 'Balta', slot: 2, kind: 'melee', auto: true, damage: 62, pellets: 1, spread: 0, interval: 1.05, mag: 0, reload: 0, recoil: 0, range: 0, noise: 11, reach: 1.95, ammo: null, swingDelay: 0.32, headshot: 1.5 },
  pistol: { id: 'pistol', name: 'Tabanca', slot: 3, kind: 'gun', auto: false, damage: 30, pellets: 1, spread: 0.5, interval: 0.28, mag: 12, reload: 1.5, recoil: 1.6, range: 90, noise: 48, reach: 0, ammo: 'pistol', swingDelay: 0, headshot: 2.4 },
  shotgun: { id: 'shotgun', name: 'Pompalı Tüfek', slot: 4, kind: 'gun', auto: false, damage: 13, pellets: 9, spread: 5.5, interval: 0.95, mag: 6, reload: 0.55, recoil: 5, range: 28, noise: 62, reach: 0, ammo: 'shell', swingDelay: 0, headshot: 1.5 },
  sniper: { id: 'sniper', name: 'Kartal KN-9 Nişancı Tüfeği', slot: 5, kind: 'gun', auto: false, damage: 150, pellets: 1, spread: 0.05, interval: 1.35, mag: 5, reload: 2.8, recoil: 4.5, range: 250, noise: 85, reach: 0, ammo: 'rifle', swingDelay: 0, headshot: 2.0 },
  chainsaw: { id: 'chainsaw', name: 'Motorlu Testere', slot: 6, kind: 'saw', auto: true, damage: 20, pellets: 1, spread: 0, interval: 0.11, mag: 0, reload: 0, recoil: 0.3, range: 0, noise: 70, reach: 1.9, ammo: null, swingDelay: 0, headshot: 1 },
  minigun: { id: 'minigun', name: 'Monte Mini Top', slot: 7, kind: 'gun', auto: true, damage: 15, pellets: 1, spread: 2.2, interval: 0.055, mag: 0, reload: 0, recoil: 0.4, range: 100, noise: 72, reach: 0, ammo: 'minigun', swingDelay: 0, headshot: 1.6 },
};

export const SLOT_ORDER: WeaponId[] = ['bar', 'axe', 'pistol', 'shotgun', 'sniper', 'chainsaw'];

export interface WeaponModel {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  barrel?: THREE.Object3D;
  pump?: THREE.Object3D;
  offset: THREE.Vector3;
}

let wm: Record<string, THREE.MeshStandardMaterial> | null = null;
function wmat(): Record<string, THREE.MeshStandardMaterial> {
  if (wm) return wm;
  wm = {
    metal: new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.35, metalness: 0.9 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8a8e94, roughness: 0.3, metalness: 0.95 }),
    rust: new THREE.MeshStandardMaterial({ color: 0x6a4a3a, roughness: 0.8, metalness: 0.7 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6a4428, roughness: 0.6, metalness: 0 }),
    black: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.7, metalness: 0.2 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x2c2620, roughness: 0.9, metalness: 0 }),
    orange: new THREE.MeshStandardMaterial({ color: 0xd9640a, roughness: 0.5, metalness: 0.2 }),
    red: new THREE.MeshStandardMaterial({ color: 0x9a1818, roughness: 0.5, metalness: 0.2 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x4a5238, roughness: 0.6, metalness: 0.4 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x203050, roughness: 0.05, metalness: 0.9, emissive: 0x0a1020 }),
  };
  return wm;
}

function bx(g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}
function cyl(g: THREE.Object3D, r1: number, r2: number, len: number, m: THREE.Material, x: number, y: number, z: number, axis: 'z' | 'y' | 'x' = 'z'): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 12), m);
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  if (axis === 'x') mesh.rotation.z = Math.PI / 2;
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}
function hands(g: THREE.Object3D, p1: [number, number, number], p2: [number, number, number]): void {
  const m = wmat();
  bx(g, 0.09, 0.09, 0.14, m.glove, ...p1);
  bx(g, 0.09, 0.09, 0.14, m.glove, ...p2);
  // forearms
  const a = bx(g, 0.07, 0.07, 0.5, m.glove, p1[0] + 0.02, p1[1] - 0.06, p1[2] + 0.3);
  a.rotation.x = -0.15;
  const b = bx(g, 0.07, 0.07, 0.5, m.glove, p2[0] - 0.02, p2[1] - 0.06, p2[2] + 0.3);
  b.rotation.x = -0.15;
}

export function buildWeaponModel(id: WeaponId): WeaponModel {
  const m = wmat();
  const g = new THREE.Group();
  const muzzle = new THREE.Object3D();
  let barrel: THREE.Object3D | undefined;
  let pump: THREE.Object3D | undefined;
  let offset = new THREE.Vector3(0.2, -0.22, -0.42);
  switch (id) {
    case 'bar': {
      const rod = cyl(g, 0.018, 0.02, 0.95, m.rust, 0, 0.1, -0.1, 'y');
      rod.rotation.x = 0.35;
      rod.rotation.z = -0.15;
      bx(g, 0.1, 0.1, 0.12, m.glove, 0, -0.05, 0.05);
      muzzle.position.set(0, 0.5, -0.3);
      offset = new THREE.Vector3(0.25, -0.28, -0.5);
      break;
    }
    case 'axe': {
      cyl(g, 0.022, 0.026, 0.9, m.wood, 0, 0.1, -0.05, 'y').rotation.x = 0.25;
      bx(g, 0.04, 0.2, 0.28, m.steel, 0, 0.5, -0.22);
      bx(g, 0.03, 0.14, 0.06, m.metal, 0, 0.48, -0.06);
      bx(g, 0.1, 0.1, 0.12, m.glove, 0, -0.05, 0.05);
      muzzle.position.set(0, 0.5, -0.3);
      offset = new THREE.Vector3(0.26, -0.3, -0.5);
      break;
    }
    case 'pistol': {
      bx(g, 0.05, 0.07, 0.26, m.metal, 0, 0, -0.1);
      bx(g, 0.045, 0.045, 0.2, m.steel, 0, 0.045, -0.12);
      const grip = bx(g, 0.05, 0.13, 0.06, m.black, 0, -0.09, 0.02);
      grip.rotation.x = 0.2;
      bx(g, 0.01, 0.02, 0.02, m.steel, 0, 0.08, -0.22);
      bx(g, 0.012, 0.02, 0.02, m.steel, 0, 0.075, 0.0);
      hands(g, [0.0, -0.1, 0.03], [-0.03, -0.1, 0.0]);
      muzzle.position.set(0, 0.04, -0.28);
      offset = new THREE.Vector3(0.17, -0.2, -0.4);
      break;
    }
    case 'shotgun': {
      cyl(g, 0.02, 0.02, 0.8, m.metal, 0, 0.02, -0.35);
      cyl(g, 0.017, 0.017, 0.62, m.steel, 0, -0.025, -0.28);
      bx(g, 0.06, 0.09, 0.28, m.metal, 0, -0.01, 0.02);
      const stock = bx(g, 0.055, 0.11, 0.3, m.wood, 0, -0.06, 0.28);
      stock.rotation.x = -0.12;
      pump = bx(g, 0.07, 0.06, 0.2, m.wood, 0, -0.04, -0.3);
      hands(g, [0, -0.1, 0.02], [0, -0.06, -0.3]);
      muzzle.position.set(0, 0.02, -0.76);
      offset = new THREE.Vector3(0.2, -0.22, -0.38);
      break;
    }
    case 'sniper': {
      cyl(g, 0.016, 0.016, 0.95, m.metal, 0, 0.02, -0.4);
      cyl(g, 0.026, 0.026, 0.12, m.black, 0, 0.02, -0.92);
      bx(g, 0.06, 0.09, 0.34, m.olive, 0, -0.02, -0.02);
      const stock = bx(g, 0.05, 0.12, 0.36, m.olive, 0, -0.05, 0.32);
      stock.rotation.x = -0.1;
      cyl(g, 0.026, 0.03, 0.34, m.black, 0, 0.1, -0.1);
      cyl(g, 0.034, 0.034, 0.03, m.lens, 0, 0.1, -0.28);
      cyl(g, 0.034, 0.034, 0.03, m.lens, 0, 0.1, 0.08);
      bx(g, 0.02, 0.07, 0.02, m.metal, 0, 0.05, -0.2);
      bx(g, 0.02, 0.07, 0.02, m.metal, 0, 0.05, 0.0);
      const bolt = bx(g, 0.1, 0.02, 0.02, m.steel, 0.05, 0.03, 0.05);
      bolt.rotation.z = 0.3;
      hands(g, [0, -0.08, 0.1], [0, -0.06, -0.3]);
      muzzle.position.set(0, 0.02, -0.99);
      offset = new THREE.Vector3(0.19, -0.21, -0.38);
      break;
    }
    case 'chainsaw': {
      bx(g, 0.14, 0.17, 0.32, m.orange, 0, 0, 0.05);
      bx(g, 0.03, 0.08, 0.6, m.steel, 0, 0.0, -0.4);
      const chain = bx(g, 0.04, 0.095, 0.62, m.black, 0, 0.0, -0.4);
      chain.scale.set(1, 1, 1);
      barrel = chain;
      bx(g, 0.05, 0.14, 0.05, m.black, 0, 0.12, 0.08);
      bx(g, 0.05, 0.05, 0.22, m.black, 0, 0.17, 0.0);
      bx(g, 0.12, 0.05, 0.09, m.red, 0, 0.1, 0.22);
      hands(g, [0, 0.2, 0.0], [0.0, -0.1, 0.1]);
      muzzle.position.set(0, 0, -0.7);
      offset = new THREE.Vector3(0.22, -0.2, -0.48);
      break;
    }
    case 'minigun': {
      const bar = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        cyl(bar, 0.014, 0.014, 0.8, m.metal, Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0);
      }
      cyl(bar, 0.07, 0.07, 0.04, m.steel, 0, 0, -0.38);
      cyl(bar, 0.07, 0.07, 0.04, m.steel, 0, 0, -0.1);
      bar.position.set(0, 0, -0.55);
      g.add(bar);
      barrel = bar;
      bx(g, 0.2, 0.2, 0.3, m.olive, 0, 0, 0);
      bx(g, 0.1, 0.18, 0.14, m.black, 0, -0.17, 0.0);
      bx(g, 0.05, 0.05, 0.3, m.black, 0.15, 0.0, 0.05);
      hands(g, [0.1, -0.12, 0.12], [-0.1, -0.12, 0.12]);
      muzzle.position.set(0, 0, -0.97);
      offset = new THREE.Vector3(0.12, -0.28, -0.55);
      break;
    }
  }
  g.add(muzzle);
  return { group: g, muzzle, barrel, pump, offset };
}
