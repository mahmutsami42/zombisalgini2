import * as THREE from 'three';
import { LV, LevelBuilder, LightGroup } from './level';
import { citirBoxMaterial, citirSignMaterial } from './textures';
import { makeRng } from './util';
import type { Outfit, ZType } from './zombies';

type L = number;

export function decorate(b: LevelBuilder): void {
  const M = b.M;
  const R = makeRng(4242);
  const rr = (a: number, c: number): number => a + R() * (c - a);

  // ---------------------------------------------------------------- helpers
  const col = (li: L, x: number, z: number, w: number, d: number, h: number, y = 0): void => {
    const base = li === 5 ? -4 : LV[li];
    b.world.addCollider(x - w / 2, base + y, z - d / 2, x + w / 2, base + y + h, z + d / 2, 'prop');
  };
  const table = (li: L, x: number, z: number, w: number, d: number, h = 0.76, top = M.wood): void => {
    b.detail(li, x, z, w, d, 0.05, { side: M.metal, top }, { y: h - 0.05 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.detail(li, x + sx * (w / 2 - 0.05), z + sz * (d / 2 - 0.05), 0.05, 0.05, h - 0.05, M.steel);
    col(li, x, z, w, d, h);
  };
  const chairS = (li: L, x: number, z: number, rot = 0): void => {
    b.detail(li, x, z, 0.42, 0.42, 0.05, M.fabricBlue, { y: 0.45, rot });
    b.detail(li, x + Math.sin(rot) * -0.19, z + Math.cos(rot) * -0.19, 0.42, 0.42, 0.05, M.fabricBlue, { y: 0.7, rot, rx: 0 });
    b.detail(li, x, z, 0.06, 0.06, 0.45, M.steel, { rot });
    col(li, x, z, 0.4, 0.4, 0.9);
  };
  const fallenChair = (li: L, x: number, z: number, rot: number): void => {
    b.detail(li, x, z, 0.42, 0.05, 0.42, M.fabricBlue, { y: 0.2, rot });
    b.detail(li, x + 0.2, z, 0.05, 0.42, 0.45, M.steel, { y: 0.0, rot });
  };
  const bench = (li: L, x: number, z: number, w: number, rot = 0): void => {
    const c = Math.cos(rot), s = Math.sin(rot);
    b.detail(li, x, z, w, 0.4, 0.06, M.fabricGreen, { y: 0.45, rot });
    b.detail(li, x - s * 0.18, z - c * 0.18, w, 0.06, 0.4, M.fabricGreen, { y: 0.5, rot });
    for (const k of [-0.42, 0.42]) b.detail(li, x + c * w * k, z - s * w * k, 0.05, 0.4, 0.45, M.steel, { rot });
    const hx = Math.abs(c * w) / 2 + Math.abs(s * 0.4) / 2, hz = Math.abs(s * w) / 2 + Math.abs(c * 0.4) / 2;
    col(li, x, z, hx * 2, hz * 2, 0.9);
  };
  const bedS = (li: L, x: number, z: number, rot = 0, sheet = M.sheet): void => {
    b.box(li, x, z, 0.9, 1.95, 0.08, M.steel, { y: 0.42, rot, col: false });
    b.box(li, x, z, 0.85, 1.85, 0.14, sheet, { y: 0.5, rot, col: false });
    const c = Math.cos(rot), s = Math.sin(rot);
    b.detail(li, x - s * 0.7, z - c * 0.7, 0.5, 0.35, 0.1, M.sheet, { y: 0.64, rot });
    b.detail(li, x + s * 0.98, z + c * 0.98, 0.9, 0.05, 0.5, M.steel, { y: 0.4, rot });
    b.detail(li, x - s * 0.98, z - c * 0.98, 0.9, 0.05, 0.4, M.steel, { y: 0.4, rot });
    const hx = Math.abs(s) * 0.95 + Math.abs(c) * 0.45, hz = Math.abs(c) * 0.95 + Math.abs(s) * 0.45;
    col(li, x, z, hx * 2, hz * 2, 0.7);
    // stain on sheets
    if (R() < 0.5) b.detail(li, x + s * 0.2, z + c * 0.2, 0.4, 0.5, 0.01, M.blood, { y: 0.645, rot });
  };
  const curtain = (li: L, x: number, z: number, w: number, rot = 0): void => {
    b.detail(li, x, z, w, 0.03, 1.85, M.curtain, { y: 0.3, rot });
    b.detail(li, x, z, w + 0.05, 0.04, 0.04, M.steel, { y: 2.2, rot });
  };
  const shelf = (li: L, x: number, z: number, w: number, d: number, rot = 0, full = true): void => {
    const c = Math.cos(rot), s = Math.sin(rot);
    const hx = (Math.abs(c) * w + Math.abs(s) * d) / 2, hz = (Math.abs(s) * w + Math.abs(c) * d) / 2;
    for (let k = 0; k < 5; k++) b.detail(li, x, z, w, d, 0.04, M.metal, { y: 0.15 + k * 0.45, rot });
    for (const k of [-0.5, 0.5]) b.detail(li, x + c * w * k, z - s * w * k, 0.05, d, 2.1, M.metalDark, { rot });
    b.detail(li, x, z, w, 0.03, 2.1, M.metalDark, { rot });
    col(li, x, z, hx * 2, hz * 2, 2.1);
    if (!full) return;
    const cols = [0x8a6a3a, 0x5a6a7a, 0x9a8a6a, 0x6a5a4a, 0xb0b0a0];
    for (let k = 0; k < 4; k++) {
      const n = Math.floor(w / 0.5);
      for (let i = 0; i < n; i++) {
        if (R() < 0.3) continue;
        const px = (i + 0.5) / n - 0.5;
        const bw = 0.25 + R() * 0.2, bh = 0.15 + R() * 0.22;
        const mat = new THREE.MeshStandardMaterial({ color: cols[Math.floor(R() * cols.length)], roughness: 0.9 });
        b.detail(li, x + c * w * px, z - s * w * px, bw, d * 0.8, bh, mat, { y: 0.19 + k * 0.45, rot });
      }
    }
  };
  const cabinet = (li: L, x: number, z: number, w: number, d: number, h: number, rot = 0, mat = M.white): void => {
    b.box(li, x, z, w, d, h, mat, { rot });
    const c = Math.cos(rot), s = Math.sin(rot);
    b.detail(li, x + s * (d / 2 + 0.01), z + c * (d / 2 + 0.01), w * 0.02 + 0.01, 0.01, h * 0.8, M.steel, { y: h * 0.1, rot });
    if (R() < 0.5) b.detail(li, x + s * (d / 2 + 0.01), z + c * (d / 2 + 0.01), w * 0.45, 0.01, h * 0.35, M.glass, { y: h * 0.55, rot });
  };
  const desk = (li: L, x: number, z: number, w: number, d: number, rot = 0): void => {
    b.box(li, x, z, w, d, 0.05, { side: M.woodDark, top: M.wood }, { y: 0.73, rot, col: false });
    const c = Math.cos(rot), s = Math.sin(rot);
    b.detail(li, x + c * (w / 2 - 0.05), z - s * (w / 2 - 0.05), 0.04, d - 0.06, 0.73, M.woodDark, { rot });
    b.detail(li, x - c * (w / 2 - 0.05), z + s * (w / 2 - 0.05), 0.04, d - 0.06, 0.73, M.woodDark, { rot });
    const hx = (Math.abs(c) * w + Math.abs(s) * d) / 2, hz = (Math.abs(s) * w + Math.abs(c) * d) / 2;
    col(li, x, z, hx * 2, hz * 2, 0.78);
  };
  const counter = (li: L, x: number, z: number, w: number, d: number, rot = 0, front = M.mustard): void => {
    b.box(li, x, z, w, d, 1.0, { side: front, top: M.wood }, { rot });
    b.detail(li, x, z, w + 0.05, d + 0.05, 0.05, { side: M.steel, top: M.wood }, { y: 1.0, rot });
  };
  const monitor = (li: L, x: number, y: number, z: number, rot = 0): void => {
    b.detail(li, x, z, 0.5, 0.04, 0.32, M.screen, { y, rot });
    b.detail(li, x - Math.sin(rot) * 0.04, z - Math.cos(rot) * 0.04, 0.55, 0.04, 0.36, M.black, { y: y - 0.02, rot });
    b.detail(li, x - Math.sin(rot) * 0.1, z - Math.cos(rot) * 0.1, 0.1, 0.1, y > 0.3 ? 0.05 : 0.01, M.black, { y: y - 0.04, rot });
  };
  const vending = (li: L, x: number, z: number, rot = 0): void => {
    b.box(li, x, z, 1.0, 0.8, 1.9, M.red, { rot });
    const c = Math.cos(rot), s = Math.sin(rot);
    b.detail(li, x + s * 0.41, z + c * 0.41, 0.8, 0.02, 1.2, M.lamp.base, { y: 0.5, rot });
    b.detail(li, x + s * 0.42, z + c * 0.42, 0.2, 0.02, 0.2, M.black, { y: 0.2, rot });
  };
  const locker = (li: L, x: number, z: number, n: number, rot = 0): void => {
    const c = Math.cos(rot), s = Math.sin(rot);
    b.box(li, x, z, n * 0.45, 0.5, 1.9, M.metal, { rot });
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * 0.45;
      b.detail(li, x + c * o + s * 0.26, z - s * o + c * 0.26, 0.4, 0.01, 1.8, M.metalDark, { y: 0.05, rot });
    }
  };
  const bin = (li: L, x: number, z: number): void => {
    b.box(li, x, z, 0.4, 0.4, 0.7, M.metalDark);
  };
  const crates = (li: L, x: number, z: number, n: number): void => {
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.85 });
    for (let i = 0; i < n; i++) {
      const o = i % 2 ? 0.12 : -0.08;
      b.box(li, x + o, z + (i > 1 ? 0.1 : 0), 0.8, 0.8, 0.6, mat, { y: Math.floor(i / 2) * 0.6, rot: R() * 0.3, col: i < 2 });
    }
  };
  const papers = (li: L, x0: number, z0: number, x1: number, z1: number, n: number): void => {
    for (let i = 0; i < n; i++) b.detail(li, rr(x0, x1), rr(z0, z1), 0.25, 0.32, 0.005, M.paper, { y: 0.015 + R() * 0.005, rot: R() * 6 });
  };
  const stain = (li: L, x: number, z: number, r: number): void => {
    b.detail(li, x, z, r, r * 0.8, 0.004, M.blood, { y: 0.03, rot: R() * 3 });
    b.detail(li, x + r * 0.5, z + r * 0.3, r * 0.5, r * 0.4, 0.004, M.blood, { y: 0.032, rot: R() * 3 });
  };
  const pipe = (li: L, x0: number, z0: number, x1: number, z1: number, y: number, t = 0.12): void => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const rot = Math.atan2(x1 - x0, z1 - z0);
    b.detail(li, (x0 + x1) / 2, (z0 + z1) / 2, t, len, t, M.metalDark, { y, rot });
  };
  const machine = (li: L, x: number, z: number, w: number, d: number, h: number, mat: THREE.Material, rot = 0): void => {
    b.box(li, x, z, w, d, h, mat, { rot });
  };
  const ivStand = (li: L, x: number, z: number): void => {
    b.detail(li, x, z, 0.04, 0.04, 1.9, M.steel);
    b.detail(li, x, z, 0.4, 0.04, 0.04, M.steel, { y: 1.9 });
    b.detail(li, x, z, 0.3, 0.3, 0.03, M.steel, { y: 0.02 });
    b.detail(li, x + 0.12, z, 0.08, 0.04, 0.2, M.glass, { y: 1.65 });
  };
  let curLi = 1;
  const sign = (text: string, x: number, y: number, z: number, rot: number, w = 1.2, h = 0.3, style = {}): void => {
    b.signL(curLi, text, x, y, z, rot, w, h, style);
  };
  const zomb = (li: L, type: ZType, x: number, z: number, o: { outfit?: Outfit; patrol?: boolean; tag?: string; face?: number } = {}): void => {
    b.zombie({ type, x, z, level: li === 5 ? -4 : LV[li], outfit: o.outfit, patrol: o.patrol, tag: o.tag, facing: o.face });
  };
  const wallN = (li: L, z: number, rot: number): number => (li === 0 ? z : z + rot * 0);

  // ---------------------------------------------------------------- lights for all rooms
  for (const r of b.rooms) {
    if (r.name === 'Asansör') continue;
    const li = r.li;
    let g: LightGroup = li === 1 ? 'em' : 'gen';
    if (r.name === 'Kantin') g = 'shop';
    if (r.name === 'ÇITIR') continue;
    b.roomLights(li, { x0: r.x0 + 0.6, z0: r.z0 + 0.6, x1: r.x1 - 0.6, z1: r.z1 - 0.6 }, g, r.name === 'Kantin' ? 0.2 : 0.12);
  }

  // =================================================================== LEVEL 1 (ground)
  {
    const li = 1;
    curLi = li;
    // ---------------- Lobi
    b.anchor('start', 0, 0, 8.5);
    // entrance shutter + debris
    b.box(li, 0, 13.8, 4.6, 0.18, 3.2, M.metal);
    for (let i = 0; i < 12; i++) b.detail(li, -2.25 + i * 0.4, 13.68, 0.38, 0.05, 3.2, M.metalDark, { y: 0 });
    sign('ACİL GİRİŞ', 0, 3.45, 13.65, Math.PI, 2.2, 0.4, { bg: '#a81818', fg: '#fff', font: 'bold 56px sans-serif' });
    sign('ÇIKIŞ KAPALI', 0, 2.2, 13.6, Math.PI, 2.2, 0.4, { bg: '#111', fg: '#ffcc33', font: 'bold 64px sans-serif' });
    crates(li, -2.9, 13.0, 3);
    crates(li, 2.8, 12.9, 2);
    b.box(li, 1.0, 12.3, 1.6, 0.5, 0.9, M.rubble, { rot: 0.2 });
    papers(li, -4, 8, 6, 13, 14);
    stain(li, 0.5, 11, 1.2);
    // reception
    counter(li, -6.2, 9.2, 5.4, 0.9, 0, M.wallHosp);
    desk(li, -6.2, 11.4, 5, 0.8);
    monitor(li, -7.2, 0.8, 9.9, 0);
    monitor(li, -5.2, 0.8, 9.9, 0);
    sign('RESEPSİYON', -6.2, 2.6, 13.82, Math.PI, 2.2, 0.45, { bg: '#1d4a58', fg: '#fff' });
    b.item('weapon:bar', -6.9, 9.2, li, { y: 1.05, tag: 'bar' });
    b.item('water', -4.6, 9.2, li, { y: 1.05 });
    b.prop('cup', -5.5, 9.1, li, { y: 1.0 });
    b.prop('bottle', -7.7, 9.3, li, { y: 1.0 });
    // waiting area
    for (const z of [5.0, 7.0]) bench(li, 6.5, z, 3.2, Math.PI / 2 * 0 + 0);
    bench(li, 7.0, 11.2, 3.2, 0.2);
    bench(li, 3.4, 4.2, 2.8, 0.1);
    table(li, 9.1, 8.6, 0.7, 0.7, 0.5);
    papers(li, 5, 4, 9.5, 12, 8);
    vending(li, -10.6, 5.2, Math.PI / 2);
    bin(li, -3.1, 3.2);
    bin(li, 9.2, 3.3);
    sign('KAT PLANI\nZEMİN: ACİL · KANTİN\n2: HASTA · 3: KARANTİNA\nBODRUM: JENERATÖR · METRO', 9.78, 1.9, 8, -Math.PI / 2, 1.6, 0.9, { bg: '#16323a', fg: '#e8f4f0', font: 'bold 26px sans-serif', border: '#7aa8a0', w: 512, h: 288 });
    b.prop('wheelchair', 1.5, 3.6, li, { rot: 0.4 });
    b.prop('wheelchair', -2.0, 5.4, li, { rot: 2.2 });
    b.prop('trolley', 5.2, 9.5, li, { rot: 1.1 });
    b.prop('chair', 7.8, 6.0, li, { rot: 0.5 });
    b.prop('chair', 3.0, 11.0, li, { rot: 2 });
    b.prop('bottle', 9.0, 8.6, li, { y: 0.52 });
    fallenChair(li, 4.4, 8.4, 0.5);
    zomb(li, 'patient', -8.6, 12.4, { outfit: 'gown', face: 4 });
    zomb(li, 'patient', 15.5, 0.3, { outfit: 'doctor', patrol: true });
    b.roomNode(li, 'Lobi', 0, 9, 'Lobi');

    // ---------------- Arşiv ve Depo
    for (const x of [-29.5, -26.5, -23.5, -20.5]) shelf(li, x, -9.2, 0.5, 8, Math.PI / 2 * 0 + Math.PI / 2 * 0, true);
    for (const x of [-29.5, -26.5, -23.5, -20.5]) void x;
    b.item('fuel', -25.0, -9.0, li, { tag: 'fuel' });
    b.item('battery', -18.0, -12.8, li);
    crates(li, -16.8, -12.0, 4);
    papers(li, -31, -13, -16, -3, 18);
    b.prop('crate', -17.6, -4.8, li);
    b.prop('stool', -31.0, -3.4, li);
    zomb(li, 'patient', -27.5, -4.6, { outfit: 'worker', face: 2 });
    pipe(li, -31, -13.5, -16, -13.5, 3.2);
    sign('ARŞİV', -23, 2.6, -13.82, 0, 1.5, 0.35);
    b.roomNode(li, 'Arşiv ve Depo', -18, -5, 'Arşiv ve Depo');

    // ---------------- Elektrik Odası
    for (const x of [-14.1, -11.4, -9.8]) void x;
    machine(li, -13.2, -13.55, 1.0, 0.5, 2.3, M.metalDark);
    machine(li, -9.9, -13.55, 1.0, 0.5, 2.3, M.metalDark);
    machine(li, -11.55, -13.55, 1.6, 0.5, 1.9, M.metal);
    const elecLamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.05), new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 1.8 }));
    elecLamp.position.set(-11.55, LV[li] + 1.55, -13.25);
    b.root.add(elecLamp);
    b.dyn.elecLamp = elecLamp;
    for (let i = 0; i < 6; i++) b.detail(li, -12.2 + i * 0.25, -13.28, 0.1, 0.02, 0.1, M.black, { y: 1.1 });
    b.detail(li, -11.55, -13.27, 0.5, 0.02, 0.3, M.red, { y: 0.8 });
    b.anchor('elecPanel', -11.55, LV[li] + 1.2, -12.9);
    sign('ANA PANO — ACİL DEVRE', -11.55, 2.3, -13.78, 0, 1.4, 0.3, { bg: '#d9b41c', fg: '#111', font: 'bold 36px sans-serif' });
    pipe(li, -14.5, -3, -14.5, -13.5, 3.0, 0.15);
    pipe(li, -14.5, -5, -9.5, -5, 3.1, 0.1);
    table(li, -10.5, -4.8, 1.2, 0.6);
    b.prop('wrench', -10.5, -4.8, li, { y: 0.8 });
    stain(li, -12, -8, 0.9);
    papers(li, -14, -12, -9.5, -4, 6);

    // ---------------- Güvenlik Odası
    desk(li, -5.5, -10.0, 3.2, 0.9);
    desk(li, -5.5, -6.2, 1.8, 0.8);
    for (const x of [-7.5, -6.2, -4.9, -3.6]) { monitor(li, x, 0.85, -10.3, 0); monitor(li, x, 1.45, -13.6, 0); }
    chairS(li, -5.5, -8.9, 0);
    chairS(li, -5.0, -5.1, Math.PI);
    locker(li, -8.3, -4.0, 3, Math.PI / 2);
    sign('GÜVENLİK', -5.5, 2.6, -1.84, 0, 0.01, 0.01);
    b.item('map', -5.0, -10.0, li, { y: 0.8, tag: 'map' });
    b.item('accessCard', -6.6, -10.0, li, { y: 0.8, tag: 'accessCard' });
    b.item('weapon:pistol', -5.5, -6.2, li, { y: 0.78, tag: 'pistol' });
    b.item('ammo_pistol', -5.9, -6.2, li, { y: 0.78, amount: 12 });
    b.prop('cup', -6.9, -10.1, li, { y: 0.78 });
    sign('KAMERA KAYITLARI KESİK', -5.5, 2.4, -13.8, 0, 2.0, 0.3, { bg: '#111', fg: '#ff4030', font: 'bold 30px sans-serif' });
    papers(li, -8.5, -12.5, -2.5, -3, 8);
    stain(li, -3.5, -5.5, 1.0);
    b.roomNode(li, 'Güvenlik Odası', -5.5, -7.5, 'Güvenlik Odası');

    // ---------------- İlk Yardım
    for (const x of [4.0, 6.0, 12.5]) cabinet(li, x, -13.5, 1.2, 0.5, 2.0, 0, M.white);
    bedS(li, 11.0, -9.0, 0);
    curtain(li, 9.3, -9.0, 2.2, Math.PI / 2);
    desk(li, 5.0, -4.2, 1.6, 0.7);
    b.item('medkit', 4.6, -4.2, li, { y: 0.78 });
    b.item('pills', 5.4, -4.2, li, { y: 0.78 });
    b.item('medkit', 7.0, -13.0, li, { y: 0.0 });
    b.prop('trolley', 8.0, -6.0, li, { rot: 0.3 });
    b.prop('bottle', 5.8, -4.3, li, { y: 0.78 });
    sign('İLK YARDIM', 8, 2.6, -13.8, 0, 1.5, 0.35, { bg: '#0f6a2a', fg: '#fff' });
    papers(li, 3, -12, 13, -3, 10);
    b.roomNode(li, 'İlk Yardım', 8, -8, 'İlk Yardım');

    // ---------------- Radyoloji
    machine(li, 23, -8.5, 3.0, 1.4, 0.9, M.white);
    b.detail(li, 23, -8.5, 1.4, 0.2, 2.0, M.steel, { y: 0.9 });
    b.detail(li, 23, -8.5, 2.4, 0.2, 0.3, M.steel, { y: 2.2 });
    machine(li, 17, -12.8, 0.6, 3.0, 1.6, M.metal);
    b.detail(li, 28.5, -6, 0.1, 2.0, 1.8, M.glass, { y: 0.2 });
    cabinet(li, 30.8, -12.5, 1.2, 0.5, 1.8, 0, M.white);
    b.item('battery', 30.8, -11.8, li);
    b.item('ammo_pistol', 15.2, -12.8, li, { amount: 6 });
    stain(li, 20, -6, 1.1);
    papers(li, 15, -13, 31, -3, 12);
    zomb(li, 'patient', 26.5, -10.5, { outfit: 'doctor', face: 3 });
    sign('RADYOLOJİ', 19, 2.6, -13.8, 0, 1.5, 0.35, { bg: '#2a2a5a', fg: '#fff' });
    b.roomNode(li, 'Radyoloji', 19, -6, 'Radyoloji');

    // ---------------- Acil Servis
    for (let i = 0; i < 3; i++) { bedS(li, -29.5 + i * 3.2, 12.6, 0, i === 1 ? M.fabricBlue : M.sheet); curtain(li, -29.5 + i * 3.2 + 1.6, 11.0, 2.0, Math.PI / 2); }
    bedS(li, -30.5, 5.8, Math.PI / 2);
    curtain(li, -28.9, 4.0, 2.0, 0);
    table(li, -26.8, 3.4, 1.6, 0.7);
    b.item('weapon:axe', -26.8, 3.4, li, { y: 0.8, tag: 'axe' });
    b.item('medkit', -21.5, 12.7, li);
    ivStand(li, -27.6, 10.4);
    ivStand(li, -24.6, 10.8);
    cabinet(li, -14.0, 13.5, 1.2, 0.5, 1.9, 0, M.white);
    b.prop('bed', -22.0, 8.0, li, { rot: 0.15 });
    b.prop('wheelchair', -17.5, 5.0, li, { rot: 3.0 });
    b.prop('trolley', -20.0, 11.5, li, { rot: 0.6 });
    stain(li, -25, 8, 1.6);
    stain(li, -19, 5, 1.0);
    papers(li, -31, 3, -13, 13, 14);
    zomb(li, 'patient', -28.8, 10.8, { outfit: 'gown', face: 5 });
    zomb(li, 'patient', -20.2, 6.5, { outfit: 'gown', patrol: true });
    zomb(li, 'patient', -14.8, 11.3, { outfit: 'doctor', face: 4 });
    sign('ACİL SERVİS', -17, 2.6, 1.84, Math.PI, 0.01, 0.01);
    b.roomNode(li, 'Acil Servis', -22, 5, 'Acil Servis');

    // ---------------- Kantin
    {
      const tables: [number, number][] = [[14, 5.5], [14, 10.5], [18.5, 8], [18.5, 12], [12.5, 8]];
      for (const [x, z] of tables) {
        table(li, x, z, 1.4, 0.9, 0.76, M.wood);
        for (const dz of [-0.8, 0.8]) if (R() < 0.7) chairS(li, x + rr(-0.3, 0.3), z + dz, dz > 0 ? Math.PI : 0);
      }
      b.prop('chair', 14.2, 7.0, li, { rot: 0.3 });
      b.prop('chair', 18.0, 9.8, li, { rot: 2.2 });
      b.prop('chair', 13.2, 11.8, li, { rot: 4.1 });
      b.prop('chair', 17.3, 5.2, li, { rot: 5.0 });
      b.prop('stool', 20.5, 12.3, li);
      b.prop('tray', 14, 5.4, li, { y: 0.76 });
      b.prop('cup', 14.4, 5.7, li, { y: 0.76 });
      b.prop('tray', 18.5, 8.0, li, { y: 0.76 });
      b.prop('cup', 18.3, 8.2, li, { y: 0.76 });
      b.prop('bottle', 14.1, 10.6, li, { y: 0.76 });
      b.prop('cup', 18.6, 12.1, li, { y: 0.76 });
      b.prop('tray', 15.5, 12.8, li, { rot: 1 });
      b.prop('cup', 11.5, 4.0, li);
      b.prop('bottle', 21.0, 3.8, li);
      b.prop('trolley', 21.4, 10.0, li, { rot: 0.1 });
      fallenChair(li, 16, 6.3, 1.2);
      fallenChair(li, 12.4, 12.5, 0.2);
      fallenChair(li, 19.6, 4.4, 2.2);
      vending(li, 20.2, 2.55, 0);
      vending(li, 21.4, 2.55, 0);
      bin(li, 11.0, 13.3);
      b.item('water', 21.0, 13.0, li);
      b.item('food', 12.0, 3.0, li, { y: 0.0 });
      papers(li, 10.5, 3, 22.5, 13.5, 14);
      stain(li, 15.5, 9.2, 1.4);
      stain(li, 19.5, 6.5, 0.9);
      sign('KANTİN', 15, 3.0, 1.84, Math.PI, 1.6, 0.4, { bg: '#7a3a1a', fg: '#ffe0a0' });
      sign('KANTİN', 16.5, 3.0, 13.82, Math.PI, 1.6, 0.4, { bg: '#7a3a1a', fg: '#ffe0a0' });
      b.patch(li, 10.15, 2.15, 22.85, 13.85, M.floorShop);
      // glow from the shop: warm spot outside the glass
      b.spots.push({ pos: new THREE.Vector3(21.2, LV[li] + 3.0, 6.5), color: 0xffc070, intensity: 60, distance: 14, group: 'shop', flicker: 0.1, seed: 5, cur: 0, li });
      b.roomNode(li, 'Kantin', 16, 8, 'Kantin');
    }

    // ---------------- ÇITIR FASTFOOD
    {
      const fx = 23;
      const shopSign = citirSignMaterial();
      b.signs.citir = shopSign;
      const base = LV[li];
      // front: base panel
      const frontSegs: [number, number][] = [[2.0, 5.7], [7.3, 14.0]];
      for (const [a, c] of frontSegs) b.solid(li, fx, (a + c) / 2, 0.3, c - a, 0.8, M.mustard, 0);
      // glass panes
      const panes: [number, number][] = [[2.3, 5.6], [7.4, 10.5], [10.6, 13.8]];
      for (const [a, c] of panes) {
        b.solid(li, fx, (a + c) / 2, 0.06, c - a, 1.65, M.glass, 0.8, 'glass');
      }
      // crack lines
      for (const [z, r] of [[4.2, 0.5], [9.0, -0.6], [12.4, 0.9]] as [number, number][]) {
        b.detail(li, fx - 0.04, z, 0.01, 1.3, 0.015, M.white, { y: 1.5, rx: r });
        b.detail(li, fx - 0.04, z + 0.15, 0.01, 0.7, 0.015, M.white, { y: 1.6, rx: -r * 0.6 });
      }
      // dirt on glass
      b.detail(li, fx - 0.035, 9.0, 0.01, 3.0, 0.6, M.blood, { y: 0.9 });
      // frame
      for (const z of [2.15, 5.65, 7.35, 10.55, 13.85]) b.detail(li, fx, z, 0.22, 0.2, 1.8, M.mustard, { y: 0.8 });
      b.detail(li, fx, 8.0, 0.22, 11.9, 0.1, M.mustard, { y: 2.38 });
      b.detail(li, fx, 8.0, 0.22, 11.9, 0.08, M.mustard, { y: 0.78 });
      // header with sign
      b.solid(li, fx, 8.0, 0.3, 12, 1.25, M.mustard, 2.45);
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 1.12), shopSign);
      sg.position.set(fx - 0.16, base + 3.08, 8.0);
      sg.rotation.y = -Math.PI / 2;
      b.root.add(sg);
      // hanging blade sign above entrance
      const blade = citirBoxMaterial();
      for (const rot of [0, Math.PI]) {
        const bs = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.98), blade);
        bs.position.set(fx - 0.7, base + 3.0, 6.5 + (rot === 0 ? 0.1 : -0.1));
        bs.rotation.y = rot;
        b.root.add(bs);
      }
      b.detail(li, fx - 0.7, 6.5, 0.04, 0.04, 0.7, M.steel, { y: 3.3 });
      // entrance door
      b.solid(li, fx, 6.5, 0.3, 1.6, 1.25, M.mustard, 2.45);
      b.makeDoor(li, 'z', fx, { c: 6.5, w: 1.6, door: { id: 'door_shop', name: 'ÇITIR Girişi', mat: 'glass', swing: -1 } });
      // menu / interior
      sign('MENÜ\nÇITIR TAVUK · DÖNER\nPATATES · AYRAN · ÇAY', 31.68, 2.25, 6.2, -Math.PI / 2, 2.6, 1.0, { bg: '#2a1408', fg: '#ffd070', font: 'bold 34px sans-serif', w: 512, h: 200, border: '#c98a1a' });
      b.patch(li, 23.15, 2.15, 31.85, 9.35, M.floorShop);
      b.patch(li, 23.15, 9.65, 28.35, 13.85, M.floorKitchen);
      b.patch(li, 28.65, 9.65, 31.85, 13.85, M.floorKitchen);
      // walls: kitchen divider and depo
      b.wall(li, 'x', 9.5, 23, 32, { mat: M.wallShop, gaps: [
        { c: 25.5, w: 1.1, door: { id: 'door_kitchen', name: 'Mutfak', swing: 1 } },
        { c: 30.5, w: 1.1, door: { id: 'door_staff', name: 'Servis', swing: 1 } },
      ] });
      b.wall(li, 'z', 28.5, 9.5, 14, { mat: M.wallTile, gaps: [{ c: 12, w: 1.1, door: { id: 'door_depo', name: 'Depo', swing: -1 } }] });
      // front of house
      table(li, 25.4, 3.9, 1.0, 0.8, 0.76, M.wood);
      table(li, 24.2, 8.5, 1.0, 0.8, 0.76, M.wood);
      table(li, 26.8, 6.3, 0.8, 0.8, 0.76, M.wood);
      chairS(li, 24.4, 3.9, Math.PI / 2);
      chairS(li, 26.4, 3.9, -Math.PI / 2);
      chairS(li, 24.2, 7.6, Math.PI);
      fallenChair(li, 26.6, 8.0, 0.4);
      fallenChair(li, 25.0, 5.7, 1.9);
      b.prop('chair', 26.3, 8.8, li, { rot: 3.8 });
      b.prop('chair', 24.7, 2.9, li, { rot: 0.6 });
      b.prop('chair', 27.0, 5.2, li, { rot: 2.4 });
      b.prop('stool', 27.1, 7.6, li);
      b.prop('tray', 25.4, 3.9, li, { y: 0.76 });
      b.prop('cup', 25.7, 4.1, li, { y: 0.76 });
      b.prop('tray', 26.8, 6.3, li, { y: 0.76, rot: 0.5 });
      b.prop('bottle', 25.3, 8.5, li, { y: 0.76 });
      b.prop('cup', 24.5, 6.3, li);
      b.prop('tray', 27.4, 4.2, li, { rot: 1.1 });
      // counter & serving area
      counter(li, 28.8, 5.75, 0.8, 5.2);
      b.detail(li, 28.8, 5.75, 0.9, 5.3, 0.06, M.steel, { y: 1.0 });
      machine(li, 29.2, 4.2, 0.5, 0.6, 0.45, M.metalDark);
      b.detail(li, 29.2, 4.2, 0.4, 0.4, 0.3, M.steel, { y: 1.45 });
      monitor(li, 28.8, 1.12, 6.5, Math.PI / 2);
      machine(li, 31.2, 4.0, 1.0, 0.8, 0.95, M.steel);
      machine(li, 31.2, 5.3, 1.0, 0.8, 0.95, M.steel);
      b.detail(li, 31.2, 4.0, 0.9, 0.7, 0.04, M.black, { y: 0.95 });
      cabinet(li, 31.55, 7.4, 0.6, 1.4, 1.0, -Math.PI / 2, M.metal);
      b.detail(li, 31.7, 6.0, 0.3, 4.4, 0.05, M.wood, { y: 1.7 });
      b.detail(li, 31.7, 6.0, 0.3, 4.4, 0.05, M.wood, { y: 2.1 });
      b.item('food', 28.9, 3.8, li, { y: 1.06 });
      b.item('food', 28.9, 7.2, li, { y: 1.06 });
      b.item('battery', 30.4, 3.4, li, { y: 0.0 });
      b.prop('cup', 28.8, 6.2, li, { y: 1.06 });
      b.prop('cup', 28.9, 5.0, li, { y: 1.06 });
      b.prop('tray', 28.8, 4.6, li, { y: 1.06 });
      b.prop('bottle', 29.0, 6.9, li, { y: 1.06 });
      stain(li, 30.2, 6.8, 1.0);
      papers(li, 24, 3, 31.5, 9, 10);
      // kitchen
      machine(li, 25.5, 11.7, 1.9, 0.95, 0.9, M.steel);
      b.detail(li, 25.5, 11.7, 2.0, 1.05, 0.05, M.metal, { y: 0.9 });
      machine(li, 25.0, 13.45, 2.2, 0.8, 0.9, M.metalDark);
      for (const x of [24.3, 25.3]) b.detail(li, x, 13.4, 0.4, 0.4, 0.03, M.black, { y: 0.92 });
      b.detail(li, 25.0, 13.55, 2.4, 0.9, 0.5, M.steel, { y: 2.0 });
      b.detail(li, 25.0, 13.7, 0.4, 0.4, 0.8, M.steel, { y: 2.5 });
      machine(li, 27.7, 13.4, 1.0, 0.8, 1.9, M.steel);
      b.detail(li, 23.4, 11.5, 0.3, 3.2, 0.05, M.metal, { y: 1.6 });
      b.detail(li, 23.4, 11.5, 0.3, 3.2, 0.05, M.metal, { y: 1.2 });
      b.prop('tray', 25.5, 11.7, li, { y: 0.95 });
      b.prop('cup', 26.0, 11.9, li, { y: 0.95 });
      b.prop('bottle', 24.9, 11.6, li, { y: 0.95 });
      b.item('water', 27.7, 12.6, li);
      b.prop('stool', 23.9, 10.4, li);
      stain(li, 26, 10.6, 1.4);
      stain(li, 24.4, 12.5, 0.8);
      // depo
      shelf(li, 31.5, 12.0, 0.5, 3.0, 0, true);
      shelf(li, 29.6, 13.55, 2.4, 0.5, 0, true);
      crates(li, 29.4, 10.4, 4);
      b.item('staffKey', 31.3, 10.6, li, { y: 0.0, tag: 'staffKey' });
      b.item('ammo_pistol', 29.0, 13.0, li, { amount: 6 });
      b.prop('crate', 30.3, 11.6, li);
      // lights (warm, always on)
      for (const [x, z] of [[25.6, 4.6], [25.6, 8.0], [30.4, 6.0], [25.4, 11.9], [30.2, 11.8]] as [number, number][]) b.lamp(li, x, z, 'shop', { flicker: 0.3, intensity: 40, distance: 13 });
      // nav
      const front = b.nav.add(25.6, LV[li], 6.5);
      const out = b.nav.add(21.6, LV[li], 6.5, 'door');
      const gapN = b.nav.add(28.8, LV[li], 8.85);
      const serve = b.nav.add(30.4, LV[li], 6.5);
      const kd1 = b.nav.add(25.5, LV[li], 9.5, 'door');
      const kit = b.nav.add(27.2, LV[li], 10.8);
      const kd2 = b.nav.add(30.5, LV[li], 9.5, 'door');
      const depo = b.nav.add(30.5, LV[li], 12.0);
      const dd = b.nav.add(28.5, LV[li], 12, 'door');
      const kantin = b.roomNodes.get(`${li}:Kantin`)!;
      const doorOf = (id: string) => b.doors.find((d) => d.id === id)!;
      b.nav.link(kantin, out);
      b.nav.link(out, front);
      b.nav.link(front, gapN);
      b.nav.link(gapN, serve);
      b.nav.link(front, kd1, b.gateFor(doorOf('door_kitchen')));
      b.nav.link(kd1, kit);
      b.nav.link(serve, kd2, b.gateFor(doorOf('door_staff')));
      b.nav.link(kd2, depo);
      b.nav.link(kit, dd, b.gateFor(doorOf('door_depo')));
      b.nav.link(dd, depo);
      const cn = b.roomNodes.get(`${li}:ÇITIR`);
      if (cn !== undefined) b.nav.link(cn, front);
      // thief-like zombies
      zomb(li, 'runner', 30.0, 3.0, { outfit: 'thief', tag: 'shop', face: 3 });
      zomb(li, 'runner', 25.2, 12.6, { outfit: 'thief2', tag: 'shop', face: 0 });
      zomb(li, 'runner', 30.6, 8.2, { outfit: 'thief', tag: 'shop', face: 4 });
      zomb(li, 'patient', 30.6, 12.9, { outfit: 'thief2', tag: 'shop', face: 3 });
      b.anchor('shopCenter', 27, LV[li], 6.5);
    }
  }

  // =================================================================== BASEMENT (li 0)
  {
    const li = 0;
    curLi = li;
    // Çamaşırhane
    b.patch(li, -31.8, -13.8, -14.2, -2.2, M.floorWet);
    for (let i = 0; i < 5; i++) {
      machine(li, -30.5 + i * 1.25, -13.4, 1.0, 0.8, 1.1, M.white);
      b.detail(li, -30.5 + i * 1.25, -12.98, 0.5, 0.04, 0.5, M.black, { y: 0.35 });
    }
    table(li, -22, -8, 2.4, 1.0, 0.85, M.steel);
    b.prop('trolley', -26, -6.5, li, { rot: 0.5 });
    b.prop('trolley', -18, -11, li, { rot: 2.0 });
    shelf(li, -16.5, -8, 0.5, 4, 0, false);
    crates(li, -30, -4, 3);
    b.item('battery', -22, -8, li, { y: 0.88 });
    b.item('pills', -15.4, -5, li);
    papers(li, -31, -13, -15, -3, 8);
    stain(li, -24, -10, 1.8);
    pipe(li, -31, -13.4, -15, -13.4, 3.2);
    pipe(li, -31, -3, -15, -3, 3.3, 0.1);
    zomb(li, 'crawler', -27.5, -9, { face: 1 });
    sign('ÇAMAŞIRHANE', -18, 2.6, -1.84, 0, 0.01, 0.01);
    b.roomNode(li, 'Çamaşırhane', -23, -6, 'Çamaşırhane');

    // Morg
    for (let r = 0; r < 4; r++) for (let c2 = 0; c2 < 3; c2++) {
      b.detail(li, -13.7 + c2 * 0.0, -12 + r * 1.2 - 0.0, 0.05, 1.0, 0.6, M.steel, { y: 0.2 + c2 * 0.65 });
    }
    machine(li, -13.2, -9.6, 0.9, 5.2, 2.1, M.metal);
    table(li, -8.5, -8.0, 0.9, 2.2, 0.85, M.steel);
    table(li, -5.5, -8.0, 0.9, 2.2, 0.85, M.steel);
    b.detail(li, -8.5, -8.0, 0.6, 1.8, 0.2, M.sheet, { y: 0.9 });
    for (const z of [-11.5, -10.8]) b.detail(li, -4.0, z, 0.7, 1.8, 0.2, M.white, { y: 0.0, rot: 0.3 });
    stain(li, -8, -5.5, 1.4);
    b.item('ammo_pistol', -3.6, -13.0, li, { amount: 5 });
    b.item('medkit', -12.5, -4.0, li);
    zomb(li, 'crawler', -7, -11.8, { face: 3 });
    b.roomNode(li, 'Morg', -8, -6, 'Morg');

    // Depo
    shelf(li, 3.2, -9, 0.5, 8, 0, true);
    shelf(li, 6.2, -9, 0.5, 8, 0, true);
    crates(li, 10.5, -12.6, 4);
    b.item('water', 8.2, -9, li);
    b.item('food', 10.8, -4.0, li);
    b.prop('crate', 9.2, -6, li);
    b.prop('stool', 11.0, -3.8, li);
    papers(li, 2.5, -13, 11.5, -3, 6);
    b.roomNode(li, 'Depo', 8, -6, 'Depo');

    // Generator room
    const gx = 17.2, gz = -10.2;
    machine(li, gx, gz, 4.4, 2.0, 1.7, M.metalDark);
    b.detail(li, gx, gz, 4.0, 1.6, 0.25, M.steel, { y: 1.7 });
    b.detail(li, gx - 1.4, gz, 0.4, 0.4, 2.3, M.steel, { y: 1.7 });
    machine(li, gx + 3.4, gz + 0.3, 1.2, 1.4, 1.2, M.red);
    b.detail(li, gx - 2.0, gz - 1.04, 0.1, 0.02, 0.1, M.exitGreen, { y: 1.3 });
    machine(li, 22.4, -11.6, 0.5, 1.8, 1.9, M.metal);
    const genLamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.14), new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 1.8 }));
    genLamp.position.set(22.12, LV[li] + 1.65, -11.6);
    b.root.add(genLamp);
    b.dyn.genLamp = genLamp;
    for (let i = 0; i < 5; i++) b.detail(li, 22.13, -12.3 + i * 0.35, 0.02, 0.18, 0.1, M.black, { y: 1.3 });
    b.detail(li, 22.14, -11.6, 0.02, 0.7, 0.35, M.screen, { y: 0.8 });
    b.anchor('genPanel', 21.4, LV[li] + 1.3, -11.6);
    b.anchor('generator', gx, LV[li] + 1.0, gz);
    sign('JENERATÖR KONTROL', 22.1, 2.45, -11.6, -Math.PI / 2, 1.4, 0.3, { bg: '#d9b41c', fg: '#111', font: 'bold 36px sans-serif' });
    pipe(li, 12.5, -3, 22.5, -3, 3.2);
    pipe(li, 12.5, -13.5, 22.5, -13.5, 3.0, 0.2);
    crates(li, 13.4, -12.6, 2);
    papers(li, 12.5, -13, 22, -3, 5);
    stain(li, 16, -6, 1.2);
    zomb(li, 'heavy', 15.0, -6.0, { outfit: 'worker', face: 1 });
    b.roomNode(li, 'Jeneratör Odası', 17, -5, 'Jeneratör Odası');

    // Workshop
    desk(li, 30.5, -13.3, 2.8, 0.9);
    desk(li, 26.0, -13.3, 2.4, 0.9);
    cabinet(li, 31.5, -8, 0.6, 2.0, 1.9, -Math.PI / 2, M.metalDark);
    machine(li, 26.5, -5.0, 1.6, 0.9, 0.9, M.metalDark);
    b.detail(li, 26.5, -5.0, 0.3, 0.5, 0.7, M.steel, { y: 0.9 });
    b.item('weapon:chainsaw', 30.2, -13.3, li, { y: 0.78, tag: 'chainsaw' });
    b.prop('wrench', 26.0, -13.3, li, { y: 0.78 });
    b.prop('wrench', 28.0, -4.0, li);
    b.prop('extinguisher', 24.2, -3.6, li);
    b.prop('crate', 29.5, -5.5, li);
    crates(li, 24.5, -9, 2);
    papers(li, 23.5, -13, 31.5, -3, 4);
    stain(li, 28, -9, 1.0);
    pipe(li, 23.5, -3, 31.5, -3, 3.2);
    zomb(li, 'crawler', 30.0, -10.5, { face: 3 });
    b.roomNode(li, 'Bakım Atölyesi', 28, -7, 'Bakım Atölyesi');

    // Depo A, Soğuk Depo, Depo B, Servis
    shelf(li, -30.0, 8, 0.5, 8, 0, true);
    shelf(li, -26.5, 8, 0.5, 8, 0, true);
    crates(li, -17, 12.6, 3);
    b.prop('wheelchair', -21.5, 5.6, li, { rot: 1 });
    b.item('water', -22, 10.5, li);
    zomb(li, 'crawler', -24.5, 10, { face: 2 });
    papers(li, -31, 3, -15, 13, 8);
    b.roomNode(li, 'Depo A', -22, 7, 'Depo A');
    for (let i = 0; i < 3; i++) shelf(li, -12 + i * 4.5, 12.6, 3.2, 0.6, 0, true);
    machine(li, -3.0, 7.0, 2.4, 1.0, 1.3, M.white);
    machine(li, -9.0, 7.0, 2.4, 1.0, 1.3, M.white);
    b.item('food', -12.5, 4.0, li);
    b.item('food', 2.5, 12.2, li);
    b.item('medkit', -2.5, 12.0, li);
    papers(li, -13, 3, 3, 13, 4);
    b.roomNode(li, 'Soğuk Depo', -6, 7, 'Soğuk Depo');
    for (let i = 0; i < 4; i++) shelf(li, 6.5 + i * 4.2, 11.8, 3.2, 0.6, 0, true);
    for (let i = 0; i < 3; i++) crates(li, 7 + i * 4, 6.5, 4);
    b.item('battery', 20.5, 4.4, li);
    b.item('ammo_shell', 19.5, 13.0, li, { amount: 3 });
    b.prop('crate', 12.5, 4.5, li);
    b.prop('stool', 16.0, 4.0, li);
    zomb(li, 'crawler', 17.5, 8.5, { face: 4 });
    papers(li, 4, 3, 22.5, 13, 6);
    b.roomNode(li, 'Depo B', 13, 8, 'Depo B');
    pipe(li, 24, 3, 31, 3, 3.2);
    pipe(li, 24, 13, 31, 13, 3.1, 0.2);
    machine(li, 30.4, 12.0, 1.2, 1.6, 1.5, M.metalDark);
    b.item('medkit', 24.5, 12.8, li);
    b.roomNode(li, 'Servis Odası', 27, 8, 'Servis Odası');
    // west corridor end: boiler decoration
    machine(li, -20, -1.4, 0.2, 0.2, 0.2, M.black);
    stain(li, 8, 0.5, 1.5);
    stain(li, -12, -0.8, 1.0);
    // metro hall (basement B hall) props
    sign('METRO →', 29, 2.7, 1.8, Math.PI, 1.6, 0.4, { bg: '#0f2c4a', fg: '#fff', font: 'bold 52px sans-serif' });
    b.lamp(li, 28, 0, 'gen', { w: 0.8, d: 0.5 });
    // station content
    crates(5, 56, 7.5, 3);
    b.box(5, 74, 8, 1.2, 0.6, 0.45, M.fabricGreen, { rot: 0.1 });
    bench(5, 52, 9.2, 2.6, Math.PI);
    bench(5, 72, 9.2, 2.6, Math.PI);
    bin(5, 64, 9.4);
    vending(5, 80, 9.4, Math.PI);
    b.prop('trolley', 54, 5, 5, { rot: 0.4 });
    b.prop('crate', 62, 7, 5);
    b.prop('bottle', 70, 4, 5);
    b.prop('cup', 66, 6, 5);
    papers(5, 48, 1, 86, 9, 12);
    stain(5, 70, 3, 1.4);
    for (let i = 0; i < 3; i++) b.item('ammo_minigun', 60.8 + i * 0.35, 3.3, 5, { amount: 100, y: 0.0 });
    zomb(5, 'heavy', 73.5, 6.0, { outfit: 'guard', face: 4 });
    zomb(5, 'crawler', 38.5, 1.0, { face: 0 });
    zomb(5, 'patient', 74, 2.5, { outfit: 'worker', face: 1 });
  }

  // =================================================================== FLOOR 2 (li 2)
  {
    const li = 2;
    curLi = li;
    // Eczane
    for (let i = 0; i < 4; i++) shelf(li, -30 + i * 3.3, -12.5, 3.0, 0.5, 0, true);
    counter(li, -23, -6.5, 6, 0.8, 0, M.white);
    b.detail(li, -23, -6.5, 6.2, 0.1, 1.0, M.glass, { y: 1.05 });
    cabinet(li, -31.4, -7, 0.6, 2.0, 1.9, Math.PI / 2, M.white);
    b.item('pills', -22, -7.0, li, { y: 1.06, amount: 1 });
    b.item('medkit', -29.5, -4.0, li);
    b.item('pills', -17.0, -12.8, li);
    papers(li, -31, -13, -15, -3, 10);
    stain(li, -26, -9, 1.2);
    zomb(li, 'patient', -27.5, -9.5, { outfit: 'doctor', face: 3 });
    b.roomNode(li, 'Eczane', -23, -9, 'Eczane');
    // Hemşire merkezi
    desk(li, -8, -9.5, 7.0, 1.0);
    desk(li, -11.4, -7.2, 1.0, 4.4, 0);
    desk(li, -4.6, -7.2, 1.0, 4.4, 0);
    for (const x of [-10, -8, -6]) monitor(li, x, 0.8, -9.8, 0);
    chairS(li, -8, -8.2, Math.PI);
    chairS(li, -6, -8.2, Math.PI);
    cabinet(li, -12.9, -13.5, 1.0, 0.5, 2.0, 0, M.white);
    cabinet(li, -3.5, -13.5, 1.0, 0.5, 2.0, 0, M.white);
    b.prop('chair', -9.5, -6.4, li, { rot: 0.4 });
    b.prop('trolley', -5, -4.5, li, { rot: 1.0 });
    b.item('water', -8, -9.5, li, { y: 0.78 });
    b.item('pills', -10.5, -9.5, li, { y: 0.78 });
    papers(li, -13, -13, -3, -3, 16);
    stain(li, -7, -6, 1.5);
    sign('HEMŞİRE MERKEZİ', -8, 2.6, -13.8, 0, 2.0, 0.4, { bg: '#1d6a6a', fg: '#fff' });
    zomb(li, 'patient', -6.8, -11.6, { outfit: 'gown', face: 0 });
    b.roomNode(li, 'Hemşire Merkezi', -8, -5, 'Hemşire Merkezi');
    // YBÜ
    for (let i = 0; i < 4; i++) {
      const x = 4 + i * 2.7;
      bedS(li, x, -11.0, Math.PI / 2 * 0, M.sheet);
      curtain(li, x + 1.35, -11.0, 2.4, Math.PI / 2);
      b.detail(li, x, -13.6, 0.5, 0.08, 0.35, M.screen, { y: 1.4 });
      ivStand(li, x + 0.7, -9.5);
    }
    desk(li, 5.0, -4.2, 2.0, 0.8);
    b.item('quarCard', 5.4, -4.2, li, { y: 0.8, tag: 'quarCard' });
    cabinet(li, 12.8, -3.6, 1.0, 0.5, 1.9, Math.PI, M.metalDark);
    b.item('fuse', 12.8, -4.5, li, { y: 0.0, tag: 'fuse' });
    b.prop('wheelchair', 8, -5.5, li, { rot: 0.3 });
    stain(li, 7, -8, 1.8);
    papers(li, 3, -13, 13, -3, 8);
    zomb(li, 'patient', 9.0, -8.0, { outfit: 'gown', face: 1 });
    zomb(li, 'patient', 5.5, -7.0, { outfit: 'doctor', patrol: true });
    b.roomNode(li, 'Yoğun Bakım', 8, -6, 'Yoğun Bakım');
    // Personel
    for (let i = 0; i < 3; i++) locker(li, 15.5 + i * 1.4, -13.5, 3);
    table(li, 26, -7, 2.4, 1.2);
    chairS(li, 25, -5.8, Math.PI);
    chairS(li, 27, -8.2, 0);
    b.box(li, 29.5, -11, 2.2, 0.9, 0.5, M.fabricBlue);
    b.box(li, 29.5, -11.4, 2.2, 0.2, 0.9, M.fabricBlue);
    shelf(li, 31.5, -5, 0.5, 3, 0, true);
    b.item('food', 26, -7, li, { y: 0.78 });
    b.item('food', 18, -3.8, li);
    b.item('battery', 30.5, -3.6, li);
    b.item('ammo_pistol', 21.6, -13.0, li, { amount: 6 });
    b.prop('cup', 25.5, -7.1, li, { y: 0.78 });
    b.prop('bottle', 26.5, -6.8, li, { y: 0.78 });
    b.prop('crate', 17, -5, li);
    papers(li, 15, -13, 31, -3, 8);
    zomb(li, 'heavy', 24, -11, { outfit: 'guard', face: 2 });
    b.roomNode(li, 'Personel ve Depo', 24, -7, 'Personel ve Depo');
    // patient rooms
    const prs: [string, number, number][] = [['Hasta Odası 201', -32, -16], ['Hasta Odası 202', -16, -4], ['Hasta Odası 203', -4, 8], ['Hasta Odası 204', 8, 16]];
    for (const [name, x0, x1] of prs) {
      const cx = (x0 + x1) / 2;
      const n = x1 - x0 > 12 ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const bx = x0 + 2.2 + i * ((x1 - x0 - 3.4) / Math.max(1, n - 1 || 1));
        bedS(li, n === 2 ? cx - 2 + i * 4 : bx, 11.6, 0);
        curtain(li, (n === 2 ? cx - 2 + i * 4 : bx) + 1.4, 10.2, 2.0, Math.PI / 2);
        b.box(li, (n === 2 ? cx - 2 + i * 4 : bx) - 0.9, 13.5, 0.5, 0.5, 0.6, M.white);
      }
      chairS(li, cx, 5.5, 0.3);
      ivStand(li, cx + 1, 8);
      papers(li, x0 + 1, 3, x1 - 1, 13, 6);
      if (R() < 0.7) stain(li, cx, 8, 1.2);
      b.roomNode(li, name, cx, 7, name);
    }
    b.item('pills', -28, 13, li);
    b.item('water', -9, 4.2, li);
    b.item('ammo_pistol', 13, 4.0, li, { amount: 4 });
    b.item('food', 2, 13, li);
    zomb(li, 'patient', -10, 9, { outfit: 'gown', face: 2 });
    zomb(li, 'patient', 12, 8, { outfit: 'gown', patrol: true });
    zomb(li, 'patient', -26, 8, { outfit: 'gown', face: 5 });
    b.prop('bed', -1, 6, li, { rot: 0.2 });
    // Güvenlik deposu with cabinets
    machine(li, 30.6, 12.9, 2.6, 0.6, 2.1, M.metalDark);
    for (let i = 0; i < 3; i++) b.detail(li, 29.6 + i * 0.95, 12.58, 0.8, 0.02, 1.9, M.doorMetal, { y: 0.1 });
    machine(li, 26.0, 12.9, 1.8, 0.6, 2.0, M.metal);
    machine(li, 22.0, 12.9, 1.8, 0.6, 2.0, M.metal);
    b.anchor('cabinetShotgun', 30.0, LV[li] + 1.1, 12.3);
    b.anchor('cabinetMed', 26.0, LV[li] + 1.1, 12.3);
    b.anchor('cabinetBattery', 22.0, LV[li] + 1.1, 12.3);
    sign('SİLAH DOLABI', 30.1, 2.5, 12.55, Math.PI, 1.3, 0.3, { bg: '#a81818', fg: '#fff', font: 'bold 34px sans-serif' });
    sign('MALZEME', 26, 2.4, 12.55, Math.PI, 1.0, 0.25, { bg: '#16323a', fg: '#fff', font: 'bold 34px sans-serif' });
    sign('YEDEK ŞARJ', 22, 2.4, 12.55, Math.PI, 1.0, 0.25, { bg: '#16323a', fg: '#fff', font: 'bold 30px sans-serif' });
    table(li, 24.5, 6.5, 2.6, 1.0, 0.76, M.metal);
    crates(li, 18, 4.5, 3);
    b.prop('crate', 20.5, 7.5, li);
    b.prop('extinguisher', 17.4, 12.7, li);
    papers(li, 16.5, 3, 31.5, 12, 8);
    zomb(li, 'patient', 28.5, 5.5, { outfit: 'guard', face: 1 });
    b.roomNode(li, 'Güvenlik Deposu', 24, 8, 'Güvenlik Deposu');
    // corridor props
    b.prop('wheelchair', -17, 1.0, li, { rot: 0.5 });
    b.prop('trolley', 14, -0.8, li, { rot: 1.5 });
    stain(li, 3, 0.3, 1.4);
    papers(li, -20, -1.5, 20, 1.5, 14);
    zomb(li, 'patient', -17.5, 0.2, { outfit: 'gown', patrol: true });
  }

  // =================================================================== FLOOR 3 (li 3)
  {
    const li = 3;
    curLi = li;
    // Laboratuvar
    for (let i = 0; i < 3; i++) { b.box(li, -29.5 + i * 4.2, -9.5, 2.8, 1.0, 0.9, { side: M.white, top: M.steel }); for (let k = 0; k < 3; k++) b.detail(li, -30.4 + i * 4.2 + k * 0.7, -9.5, 0.12, 0.12, 0.25, M.glass, { y: 0.9 }); }
    machine(li, -29, -13.2, 2.4, 0.9, 2.2, M.white);
    machine(li, -23, -13.2, 1.6, 0.8, 1.0, M.steel);
    table(li, -20, -5, 2.0, 0.8, 0.85, M.steel);
    b.item('pills', -20, -5, li, { y: 0.88 });
    b.item('medkit', -16.5, -12.8, li);
    b.item('battery', -29.5, -4.0, li);
    papers(li, -31, -13, -15, -3, 14);
    stain(li, -25, -6, 1.6);
    zomb(li, 'patient', -25, -11.2, { outfit: 'doctor', face: 3 });
    zomb(li, 'heavy', -20.5, -8.5, { outfit: 'hazmat', face: 1 });
    b.roomNode(li, 'Laboratuvar', -24, -6, 'Laboratuvar');
    // operating theatres
    for (const [cx, nm] of [[-8, 'Ameliyathane 1'], [8, 'Ameliyathane 2']] as [number, string][]) {
      b.box(li, cx, -8, 0.9, 2.0, 0.9, { side: M.steel, top: M.sheet });
      b.detail(li, cx, -8, 0.5, 0.8, 0.12, M.lamp.gen, { y: 2.8 });
      b.detail(li, cx, -8, 0.06, 0.06, 0.8, M.steel, { y: 2.9 });
      b.spots.push({ pos: new THREE.Vector3(cx, LV[li] + 2.6, -8), color: 0xe6f2ff, intensity: 30, distance: 9, group: 'gen', flicker: 0.1, seed: cx, cur: 0, li });
      b.prop('trolley', cx + 2.5, -6.4, li, { rot: 0.4 });
      machine(li, cx - 3.0, -13.3, 1.6, 0.7, 1.7, M.white);
      cabinet(li, cx + 2.0, -13.4, 1.4, 0.5, 1.9, 0, M.white);
      stain(li, cx, -6.5, 1.4);
      papers(li, cx - 4, -13, cx + 4, -3, 6);
      b.roomNode(li, nm, cx, -6, nm);
    }
    b.item('medkit', -4.0, -4.0, li);
    b.item('ammo_pistol', 12.5, -12.8, li, { amount: 4 });
    zomb(li, 'patient', -8.5, -10.5, { outfit: 'doctor', face: 2 });
    zomb(li, 'heavy', 8.5, -11, { outfit: 'hazmat', face: 3 });
    // Karantina odası
    for (let i = 0; i < 4; i++) {
      bedS(li, 17 + i * 3.4, -12.4, 0, M.sheet);
      b.detail(li, 17 + i * 3.4 + 1.7, -11.0, 0.03, 3.4, 2.4, M.glass, { y: 0.0 });
    }
    b.detail(li, 24, -6.5, 14.5, 0.03, 2.4, M.glass, { y: 0.0, rot: 0 });
    sign('BİYOLOJİK TEHLİKE', 22, 2.9, -13.8, 0, 2.2, 0.45, { bg: '#d9b41c', fg: '#111', font: 'bold 46px sans-serif' });
    b.item('trainKey', 30.4, -13.0, li, { y: 0.0, tag: 'trainKey' });
    b.item('trainBattery', 16.2, -4.2, li, { tag: 'trainBattery' });
    table(li, 30.0, -8.0, 1.6, 0.8, 0.8, M.steel);
    b.item('medkit', 30.0, -8.0, li, { y: 0.8 });
    stain(li, 22, -9, 2.0);
    stain(li, 27, -5, 1.4);
    papers(li, 15, -13, 31, -3, 10);
    zomb(li, 'heavy', 20.5, -8.5, { outfit: 'hazmat', face: 1 });
    zomb(li, 'heavy', 27.5, -10.5, { outfit: 'guard', face: 2 });
    zomb(li, 'patient', 24.5, -5.0, { outfit: 'hazmat', patrol: true });
    b.roomNode(li, 'Karantina Odası', 24, -6, 'Karantina Odası');
    // restricted patient room
    for (let i = 0; i < 3; i++) { bedS(li, -29 + i * 4.5, 12.0, 0, M.sheet); curtain(li, -29 + i * 4.5 + 1.8, 10.6, 2.0, Math.PI / 2); }
    papers(li, -31, 3, -17, 13, 8);
    stain(li, -24, 8, 1.6);
    zomb(li, 'patient', -27, 8.5, { outfit: 'gown', face: 1 });
    zomb(li, 'patient', -21, 8.0, { outfit: 'gown', face: 3 });
    b.item('water', -18, 4.0, li);
    b.roomNode(li, 'Kısıtlı Hasta Odası', -24, 7, 'Kısıtlı Hasta Odası');
    // diagnostics
    machine(li, -10, 9, 2.6, 2.8, 1.9, M.white);
    b.detail(li, -10, 9, 1.6, 2.9, 1.2, M.black, { y: 0.4 });
    desk(li, -13.5, 12.8, 2.0, 0.8);
    monitor(li, -13.5, 0.8, 12.9, Math.PI);
    b.item('battery', -6.0, 12.8, li);
    zomb(li, 'patient', -7.5, 5.5, { outfit: 'doctor', face: 2 });
    stain(li, -12, 5, 1.2);
    papers(li, -15, 3, -5, 13, 8);
    b.roomNode(li, 'Teşhis Odası', -10, 6, 'Teşhis Odası');
    // checkpoint
    desk(li, 2.0, 7.0, 4.0, 1.0);
    b.box(li, -2.0, 5.0, 0.3, 4.0, 1.0, M.mustard);
    b.box(li, 6.2, 5.0, 0.3, 3.0, 1.0, M.mustard);
    b.item('medkit', 2.0, 7.0, li, { y: 0.8 });
    b.item('food', 5.5, 12.5, li);
    chairS(li, 2.0, 8.3, 0);
    b.prop('chair', 4.5, 10.5, li, { rot: 1 });
    sign('KARANTİNA KONTROL NOKTASI', 2, 2.6, 13.8, Math.PI, 2.6, 0.45, { bg: '#a81818', fg: '#fff', font: 'bold 38px sans-serif' });
    zomb(li, 'heavy', 1.5, 11.0, { outfit: 'guard', face: 0 });
    stain(li, 3, 9, 1.4);
    b.roomNode(li, 'Karantina Kontrol', 2, 6, 'Karantina Kontrol');
    // restricted ward + sniper
    for (let i = 0; i < 5; i++) { bedS(li, 11 + i * 4.3, 12.4, 0, M.sheet); curtain(li, 11 + i * 4.3 + 2.0, 11.0, 2.0, Math.PI / 2); }
    for (let i = 0; i < 3; i++) bedS(li, 12 + i * 5, 4.5, 0, M.sheet);
    table(li, 29.0, 8.2, 2.0, 1.0, 0.8, M.steel);
    b.item('weapon:sniper', 29.0, 8.2, li, { y: 0.82, tag: 'sniper' });
    b.item('ammo_rifle', 28.4, 8.0, li, { y: 0.82, amount: 5 });
    b.item('water', 31.0, 3.4, li);
    stain(li, 20, 8, 2.0);
    stain(li, 26, 6, 1.4);
    papers(li, 9, 3, 31, 13, 14);
    zomb(li, 'heavy', 22, 8, { outfit: 'hazmat', face: 1 });
    zomb(li, 'heavy', 28, 5, { outfit: 'guard', face: 3 });
    zomb(li, 'patient', 16, 8, { outfit: 'gown', patrol: true });
    zomb(li, 'runner', 25, 11, { outfit: 'thief2', patrol: true });
    b.roomNode(li, 'Kısıtlı Koğuş', 20, 8, 'Kısıtlı Koğuş');
    // corridor
    stain(li, 15, 0.2, 1.5);
    papers(li, -20, -1.5, 20, 1.5, 12);
    zomb(li, 'heavy', 16.5, 0.2, { outfit: 'hazmat', patrol: true });
  }

  // =================================================================== ROOF (li 4)
  {
    const li = 4;
    curLi = li;
    b.lamp(li, -12, -6, 'gen', { light: false });
    // radio hut
    b.wall(li, 'x', -10.0, -12, -8, { mat: M.concrete, h: 2.6, noExt: true });
    b.wall(li, 'z', -12, -10, -6, { mat: M.concrete, h: 2.6, noExt: true });
    b.wall(li, 'z', -8, -10, -6, { mat: M.concrete, h: 2.6, noExt: true });
    b.box(li, -10, -8, 4.6, 4.6, 0.2, M.concrete, { y: 2.6, col: false });
    machine(li, -10, -9.4, 1.8, 0.7, 1.1, M.metalDark);
    b.detail(li, -10, -9.4, 0.8, 0.4, 0.04, M.screen, { y: 1.15 });
    b.detail(li, -10, -9.4, 0.04, 0.04, 3.2, M.steel, { y: 1.1 });
    b.anchor('radioTerm', -10, LV[li] + 1.1, -9.0);
    b.spots.push({ pos: new THREE.Vector3(-10, LV[li] + 2.3, -8), color: 0xffd8a0, intensity: 22, distance: 9, group: 'base', flicker: 0.2, seed: 3, cur: 0, li });
    sign('TELSİZ İSTASYONU', -10, 2.3, -9.7, 0, 0.01, 0.01);
    // roof gear
    for (let i = 0; i < 4; i++) { machine(li, 6 + i * 3.4, -9, 2.2, 1.8, 1.2, M.metal); b.detail(li, 6 + i * 3.4, -9, 1.2, 1.2, 0.1, M.steel, { y: 1.2 }); }
    machine(li, 14, 8, 3.0, 3.0, 3.2, M.concrete);
    machine(li, -14, 9, 2.4, 2.4, 1.8, M.metalDark);
    for (let i = 0; i < 3; i++) b.box(li, 2 + i * 2.2, 10.5, 0.9, 0.9, 0.4, M.concrete);
    crates(li, -4, 11, 3);
    pipe(li, -18, 12, 18, 12, 0.6, 0.18);
    b.item('medkit', -2, 10.0, li);
    b.item('battery', 5, 11.4, li);
    b.item('battery', -16, -12.0, li);
    b.item('ammo_pistol', 16, -12.0, li, { amount: 4 });
    b.item('water', 17.5, 11, li);
    b.prop('crate', -6, 8, li);
    b.prop('bottle', 8, 11, li);
    b.prop('extinguisher', -13, 12.8, li);
    sign('ÇATI KATI', 0, 1.4, 13.9, Math.PI, 0.01, 0.01);
    b.spots.push({ pos: new THREE.Vector3(0, LV[li] + 6, 0), color: 0x9ab0d0, intensity: 40, distance: 28, group: 'base', flicker: 0, seed: 1, cur: 0, li, always: true });
    void wallN;
  }
}
