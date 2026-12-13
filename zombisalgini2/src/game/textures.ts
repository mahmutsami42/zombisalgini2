import * as THREE from 'three';
import { makeRng } from './util';

type G = CanvasRenderingContext2D;
type Rng = () => number;

function mkCanvas(w: number, h: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(size: number, draw: (g: G, s: number, r: Rng) => void, seed: number, srgb = true): THREE.CanvasTexture {
  const [c, g] = mkCanvas(size, size);
  draw(g, size, makeRng(seed));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

function speckle(g: G, s: number, r: Rng, n: number, color: string, maxR = 2): void {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const sz = 0.5 + r() * maxR;
    g.fillRect(r() * s, r() * s, sz, sz);
  }
}
function stains(g: G, s: number, r: Rng, n: number, rgb: string, maxA = 0.18): void {
  for (let i = 0; i < n; i++) {
    const x = r() * s, y = r() * s, rad = 15 + r() * s * 0.16;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(${rgb},${(maxA * (0.4 + r() * 0.6)).toFixed(3)})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}
function streaks(g: G, s: number, r: Rng, n: number, rgb: string, a: number, vertical = true): void {
  for (let i = 0; i < n; i++) {
    const x = r() * s, y = r() * s, len = 20 + r() * s * 0.4;
    g.strokeStyle = `rgba(${rgb},${(a * (0.3 + r() * 0.7)).toFixed(3)})`;
    g.lineWidth = 0.5 + r() * 2;
    g.beginPath();
    g.moveTo(x, y);
    if (vertical) g.lineTo(x + (r() - 0.5) * 6, y + len);
    else g.lineTo(x + len, y + (r() - 0.5) * 6);
    g.stroke();
  }
}
function cracks(g: G, s: number, r: Rng, n: number): void {
  g.strokeStyle = 'rgba(20,20,20,0.5)';
  g.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    let x = r() * s, y = r() * s;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 7; k++) {
      x += (r() - 0.5) * 40;
      y += (r() - 0.2) * 34;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}
function noiseFill(g: G, s: number, r: Rng, base: [number, number, number], amp: number): void {
  const img = g.createImageData(s, s);
  for (let i = 0; i < s * s; i++) {
    const n = (r() - 0.5) * amp;
    img.data[i * 4] = base[0] + n;
    img.data[i * 4 + 1] = base[1] + n;
    img.data[i * 4 + 2] = base[2] + n;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
const shade = (hex: number[], v: number): string => `rgb(${Math.max(0, Math.min(255, hex[0] + v)) | 0},${Math.max(0, Math.min(255, hex[1] + v)) | 0},${Math.max(0, Math.min(255, hex[2] + v)) | 0})`;

function tileFloor(base: number[], grout: string, cells: number, seed: number, checker?: number[]): THREE.CanvasTexture {
  return tex(512, (g, s, r) => {
    g.fillStyle = grout;
    g.fillRect(0, 0, s, s);
    const c = s / cells;
    for (let i = 0; i < cells; i++)
      for (let j = 0; j < cells; j++) {
        const useAlt = checker && (i + j) % 2 === 1;
        g.fillStyle = shade(useAlt ? (checker as number[]) : base, (r() - 0.5) * 12);
        g.fillRect(i * c + 1.5, j * c + 1.5, c - 3, c - 3);
      }
    stains(g, s, r, 10, '40,35,25', 0.22);
    streaks(g, s, r, 22, '30,30,30', 0.15, false);
    speckle(g, s, r, 900, 'rgba(20,20,20,0.25)');
    cracks(g, s, r, 2);
  }, seed);
}

function makeRough(size: number, seed: number, base: number, var1: number): THREE.CanvasTexture {
  return tex(size, (g, s, r) => {
    noiseFill(g, s, r, [base, base, base], var1);
    stains(g, s, r, 8, '0,0,0', 0.35);
  }, seed, false);
}

export interface Mats {
  floorHosp: THREE.MeshStandardMaterial;
  floorDark: THREE.MeshStandardMaterial;
  floorWet: THREE.MeshStandardMaterial;
  floorShop: THREE.MeshStandardMaterial;
  floorKitchen: THREE.MeshStandardMaterial;
  floorRoof: THREE.MeshStandardMaterial;
  wallHosp: THREE.MeshStandardMaterial;
  wallConc: THREE.MeshStandardMaterial;
  wallTile: THREE.MeshStandardMaterial;
  wallShop: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  metalDark: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  fabricBlue: THREE.MeshStandardMaterial;
  fabricGreen: THREE.MeshStandardMaterial;
  sheet: THREE.MeshStandardMaterial;
  curtain: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  plastic: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  mustard: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  gravel: THREE.MeshStandardMaterial;
  rubble: THREE.MeshStandardMaterial;
  doorWood: THREE.MeshStandardMaterial;
  doorMetal: THREE.MeshStandardMaterial;
  blood: THREE.MeshStandardMaterial;
  paper: THREE.MeshStandardMaterial;
  yellowLine: THREE.MeshStandardMaterial;
  trainBody: THREE.MeshStandardMaterial;
  lamp: Record<'base' | 'em' | 'gen' | 'shop', THREE.MeshStandardMaterial>;
  emRed: THREE.MeshStandardMaterial;
  exitGreen: THREE.MeshStandardMaterial;
  screen: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  city: THREE.MeshStandardMaterial;
  medBox: THREE.MeshStandardMaterial;
}

let cache: Mats | null = null;

function pbr(map: THREE.Texture, rough: number, metal: number, tile: number, extra?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: metal, ...extra });
  m.userData.tile = tile;
  return m;
}
function flat(color: number, rough: number, metal: number, tile = 2, extra?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
  m.userData.tile = tile;
  return m;
}

export function mats(): Mats {
  if (cache) return cache;

  const concreteTex = tex(512, (g, s, r) => {
    noiseFill(g, s, r, [128, 128, 124], 34);
    stains(g, s, r, 14, '30,30,28', 0.3);
    streaks(g, s, r, 30, '20,22,22', 0.25);
    cracks(g, s, r, 3);
    speckle(g, s, r, 700, 'rgba(0,0,0,0.3)', 2.5);
  }, 11);

  const wallHospTex = tex(512, (g, s, r) => {
    g.fillStyle = '#cfd2c3';
    g.fillRect(0, 0, s, s);
    noiseFill(g, s, r, [0, 0, 0], 0);
    g.fillStyle = '#cfd2c3';
    g.fillRect(0, 0, s, s);
    speckle(g, s, r, 1200, 'rgba(120,120,100,0.13)', 3);
    // lower teal paint band (bottom of canvas = floor)
    const bandTop = s * (1 - 1.25 / 4);
    g.fillStyle = '#5a847f';
    g.fillRect(0, bandTop, s, s - bandTop);
    g.fillStyle = '#e8e8dc';
    g.fillRect(0, bandTop - 3, s, 3);
    g.fillStyle = '#3d5f5b';
    g.fillRect(0, bandTop + 3, s, 2);
    stains(g, s, r, 12, '70,60,40', 0.2);
    streaks(g, s, r, 24, '60,55,40', 0.2);
    // scuffs at the bottom
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(20,20,20,${0.05 + r() * 0.1})`;
      g.fillRect(r() * s, s - 6 - r() * 40, 6 + r() * 30, 1 + r() * 3);
    }
    cracks(g, s, r, 1);
  }, 21);

  const wallConcTex = tex(512, (g, s, r) => {
    noiseFill(g, s, r, [110, 112, 108], 30);
    g.strokeStyle = 'rgba(20,20,20,0.35)';
    g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      g.beginPath();
      g.moveTo(0, (i * s) / 4);
      g.lineTo(s, (i * s) / 4);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(s / 2, 0);
    g.lineTo(s / 2, s);
    g.stroke();
    streaks(g, s, r, 40, '15,25,30', 0.3);
    stains(g, s, r, 16, '25,35,30', 0.3);
    // moisture low band
    const gr = g.createLinearGradient(0, s * 0.7, 0, s);
    gr.addColorStop(0, 'rgba(10,20,20,0)');
    gr.addColorStop(1, 'rgba(10,20,20,0.35)');
    g.fillStyle = gr;
    g.fillRect(0, s * 0.7, s, s * 0.3);
    cracks(g, s, r, 3);
  }, 22);

  const wallTileTex = tex(512, (g, s, r) => {
    g.fillStyle = '#9a9d98';
    g.fillRect(0, 0, s, s);
    const c = s / 20;
    for (let i = 0; i < 20; i++)
      for (let j = 0; j < 20; j++) {
        g.fillStyle = shade([226, 228, 224], (r() - 0.5) * 12);
        g.fillRect(i * c + 1, j * c + 1, c - 2, c - 2);
      }
    stains(g, s, r, 12, '70,60,40', 0.25);
    streaks(g, s, r, 20, '60,50,30', 0.2);
    cracks(g, s, r, 2);
  }, 23);

  const wallShopTex = tex(512, (g, s, r) => {
    g.fillStyle = '#e8d9b4';
    g.fillRect(0, 0, s, s);
    speckle(g, s, r, 900, 'rgba(120,100,60,0.12)', 3);
    const bandTop = s * (1 - 1.1 / 4);
    g.fillStyle = '#b8862a';
    g.fillRect(0, bandTop, s, s - bandTop);
    g.fillStyle = '#7a2f1e';
    g.fillRect(0, bandTop - 4, s, 4);
    stains(g, s, r, 10, '80,60,30', 0.2);
    streaks(g, s, r, 14, '60,50,30', 0.18);
  }, 24);

  const ceilTex = tex(512, (g, s, r) => {
    g.fillStyle = '#b9bbb2';
    g.fillRect(0, 0, s, s);
    const c = s / 4;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        g.fillStyle = shade([188, 190, 182], (r() - 0.5) * 10);
        g.fillRect(i * c + 3, j * c + 3, c - 6, c - 6);
        speckle(g, c, r, 0, '#000');
      }
    speckle(g, s, r, 1200, 'rgba(60,60,50,0.2)', 2);
    stains(g, s, r, 10, '90,70,30', 0.28);
    g.fillStyle = '#6e6e66';
    for (let i = 0; i <= 4; i++) {
      g.fillRect(i * c - 1.5, 0, 3, s);
      g.fillRect(0, i * c - 1.5, s, 3);
    }
  }, 25);

  const metalTex = tex(256, (g, s, r) => {
    noiseFill(g, s, r, [150, 152, 156], 20);
    streaks(g, s, r, 120, '255,255,255', 0.12, false);
    streaks(g, s, r, 60, '0,0,0', 0.12, false);
    stains(g, s, r, 5, '70,40,20', 0.25);
  }, 31);
  const metalDarkTex = tex(256, (g, s, r) => {
    noiseFill(g, s, r, [60, 62, 66], 22);
    streaks(g, s, r, 80, '255,255,255', 0.08, false);
    stains(g, s, r, 6, '90,50,20', 0.3);
    speckle(g, s, r, 400, 'rgba(140,70,30,0.4)', 2);
  }, 32);
  const woodTex = tex(256, (g, s, r) => {
    g.fillStyle = '#7b5535';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = `rgba(${40 + r() * 40},${25 + r() * 25},10,${0.25 + r() * 0.3})`;
      g.lineWidth = 1 + r() * 2;
      const y = r() * s;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(s * 0.3, y + (r() - 0.5) * 10, s * 0.6, y + (r() - 0.5) * 10, s, y + (r() - 0.5) * 6);
      g.stroke();
    }
    stains(g, s, r, 4, '20,10,0', 0.3);
  }, 33);
  const fabricTex = (col: string, seed: number): THREE.CanvasTexture => tex(128, (g, s, r) => {
    g.fillStyle = col;
    g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    for (let i = 0; i < s; i += 3) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, s);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i);
      g.lineTo(s, i);
      g.stroke();
    }
    stains(g, s, r, 4, '40,20,10', 0.3);
  }, seed);

  const sheetTex = tex(128, (g, s, r) => {
    g.fillStyle = '#d8d8d0';
    g.fillRect(0, 0, s, s);
    stains(g, s, r, 5, '120,40,30', 0.2);
    streaks(g, s, r, 20, '150,150,140', 0.2, false);
  }, 36);
  const rubberTex = tex(128, (g, s, r) => {
    noiseFill(g, s, r, [38, 38, 40], 14);
  }, 37);
  const gravelTex = tex(256, (g, s, r) => {
    noiseFill(g, s, r, [90, 88, 84], 60);
    speckle(g, s, r, 2500, 'rgba(30,30,30,0.5)', 4);
    speckle(g, s, r, 1500, 'rgba(170,165,150,0.35)', 3);
  }, 38);
  const rubbleTex = tex(256, (g, s, r) => {
    noiseFill(g, s, r, [100, 96, 90], 70);
    speckle(g, s, r, 800, 'rgba(10,10,10,0.6)', 8);
    speckle(g, s, r, 400, 'rgba(160,100,60,0.5)', 6);
  }, 39);
  const trainTex = tex(256, (g, s, r) => {
    g.fillStyle = '#c99a1e';
    g.fillRect(0, 0, s, s);
    streaks(g, s, r, 60, '0,0,0', 0.15);
    stains(g, s, r, 8, '60,40,10', 0.35);
    speckle(g, s, r, 300, 'rgba(90,40,10,0.5)', 3);
    g.fillStyle = 'rgba(20,20,20,0.9)';
    for (let i = 0; i < 6; i++) g.fillRect(i * 44 + 8, s - 18, 22, 18); // hazard stripe look
  }, 40);
  const asphaltTex = tex(256, (g, s, r) => {
    noiseFill(g, s, r, [34, 36, 40], 26);
    speckle(g, s, r, 800, 'rgba(120,120,120,0.3)', 2);
  }, 41);
  const cityTex = tex(256, (g, s, r) => {
    g.fillStyle = '#0d1219';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 16; j++) {
        const on = r() < 0.12;
        g.fillStyle = on ? (r() < 0.5 ? '#e8c880' : '#9ec0e0') : '#161d27';
        g.fillRect(i * 32 + 6, j * 16 + 3, 18, 9);
      }
  }, 42);
  const medTex = tex(128, (g, s) => {
    g.fillStyle = '#e8e8e4';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#c4161c';
    g.fillRect(s * 0.4, s * 0.2, s * 0.2, s * 0.6);
    g.fillRect(s * 0.2, s * 0.4, s * 0.6, s * 0.2);
  }, 43);
  const yellowTex = tex(64, (g, s) => {
    g.fillStyle = '#d9b41c';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#222';
    for (let i = -s; i < s * 2; i += 16) {
      g.beginPath();
      g.moveTo(i, s);
      g.lineTo(i + 8, s);
      g.lineTo(i + 8 + s, 0);
      g.lineTo(i + s, 0);
      g.fill();
    }
  }, 44);

  const wetRough = makeRough(256, 51, 70, 40);
  const concRough = makeRough(256, 52, 200, 50);

  const lampMat = (color: number): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color: 0x202020, emissive: color, emissiveIntensity: 0, roughness: 0.4 });
    m.userData.tile = 1;
    return m;
  };

  const floorHospTex = tileFloor([150, 160, 150], '#6e736c', 4, 61, [136, 148, 140]);
  const floorShopTex = tileFloor([226, 200, 150], '#8a7a55', 4, 62, [150, 60, 40]);
  const floorKitchenTex = tileFloor([200, 204, 200], '#777', 8, 63);
  const floorDarkTex = tex(512, (g, s, r) => {
    noiseFill(g, s, r, [96, 98, 96], 30);
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, s - 2, s - 2);
    stains(g, s, r, 16, '20,30,25', 0.35);
    streaks(g, s, r, 30, '10,10,10', 0.25, false);
    cracks(g, s, r, 3);
  }, 64);

  cache = {
    floorHosp: pbr(floorHospTex, 0.45, 0.05, 2, { roughnessMap: concRough }),
    floorDark: pbr(floorDarkTex, 0.7, 0.05, 3, { roughnessMap: concRough }),
    floorWet: pbr(floorDarkTex, 0.9, 0.1, 3, { roughnessMap: wetRough }),
    floorShop: pbr(floorShopTex, 0.4, 0.05, 2, { roughnessMap: concRough }),
    floorKitchen: pbr(floorKitchenTex, 0.35, 0.05, 2, { roughnessMap: concRough }),
    floorRoof: pbr(asphaltTex, 0.9, 0, 3),
    wallHosp: pbr(wallHospTex, 0.85, 0, 4),
    wallConc: pbr(wallConcTex, 0.95, 0, 4),
    wallTile: pbr(wallTileTex, 0.3, 0.02, 4),
    wallShop: pbr(wallShopTex, 0.7, 0, 4),
    ceiling: pbr(ceilTex, 0.95, 0, 2),
    concrete: pbr(concreteTex, 0.95, 0, 3),
    metal: pbr(metalTex, 0.4, 0.85, 1.5),
    metalDark: pbr(metalDarkTex, 0.55, 0.8, 1.5),
    steel: pbr(metalTex, 0.22, 0.95, 1.5),
    wood: pbr(woodTex, 0.65, 0, 1.2),
    woodDark: pbr(woodTex, 0.7, 0, 1.2, { color: 0x8a7060 }),
    fabricBlue: pbr(fabricTex('#3b5c78', 71), 0.95, 0, 1),
    fabricGreen: pbr(fabricTex('#4c6b52', 72), 0.95, 0, 1),
    sheet: pbr(sheetTex, 0.95, 0, 1),
    curtain: pbr(fabricTex('#5f8f8a', 73), 0.95, 0, 1, { side: THREE.DoubleSide }),
    rubber: pbr(rubberTex, 0.9, 0, 1),
    plastic: flat(0xd8dcd8, 0.45, 0.05, 1),
    glass: flat(0x9fc0c8, 0.05, 0.1, 1, { transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.6 }),
    mustard: flat(0xd8a21a, 0.5, 0.1, 1),
    red: flat(0xa81818, 0.55, 0.1, 1),
    white: flat(0xe4e4de, 0.5, 0.05, 1),
    black: flat(0x141414, 0.6, 0.2, 1),
    gravel: pbr(gravelTex, 1, 0, 2),
    rubble: pbr(rubbleTex, 1, 0, 1.5),
    doorWood: pbr(woodTex, 0.6, 0, 1.2, { color: 0xb8a088 }),
    doorMetal: pbr(metalDarkTex, 0.5, 0.7, 1.5, { color: 0x9fb0b8 }),
    blood: flat(0x3a0808, 0.35, 0, 1),
    paper: flat(0xe6e4d8, 0.9, 0, 1),
    yellowLine: pbr(yellowTex, 0.7, 0, 0.5),
    trainBody: pbr(trainTex, 0.45, 0.6, 2),
    lamp: { base: lampMat(0xfff0d8), em: lampMat(0xfff0d8), gen: lampMat(0xe8f4ff), shop: lampMat(0xffd89a) },
    emRed: new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 1.5 }),
    exitGreen: new THREE.MeshStandardMaterial({ color: 0x003010, emissive: 0x20ff60, emissiveIntensity: 1.6 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x041018, emissive: 0x2ad0e0, emissiveIntensity: 0.8 }),
    asphalt: pbr(asphaltTex, 0.95, 0, 6),
    city: pbr(cityTex, 0.9, 0, 40, { emissive: 0xffffff, emissiveMap: cityTex, emissiveIntensity: 0.5 }),
    medBox: pbr(medTex, 0.6, 0, 1),
  };
  cache.lamp.base.userData.tile = 1;
  return cache;
}

// ---------- Canvas helpers for signs / decals ----------
const labelCache = new Map<string, THREE.MeshBasicMaterial>();

export interface LabelStyle {
  bg?: string;
  fg?: string;
  w?: number;
  h?: number;
  font?: string;
  border?: string;
  sub?: string;
}

export function labelMaterial(text: string, style: LabelStyle = {}): THREE.MeshBasicMaterial {
  const key = text + JSON.stringify(style);
  const hit = labelCache.get(key);
  if (hit) return hit;
  const w = style.w ?? 512, h = style.h ?? 128;
  const [c, g] = mkCanvas(w, h);
  g.fillStyle = style.bg ?? '#1d3a46';
  g.fillRect(0, 0, w, h);
  if (style.border) {
    g.strokeStyle = style.border;
    g.lineWidth = 6;
    g.strokeRect(4, 4, w - 8, h - 8);
  }
  g.fillStyle = style.fg ?? '#e8f0f0';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lines = text.split('\n');
  const fs = style.font ?? `bold ${Math.floor(h / (lines.length + 0.6))}px sans-serif`;
  g.font = fs;
  lines.forEach((ln, i) => g.fillText(ln, w / 2, (h * (i + 1)) / (lines.length + 1)));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  labelCache.set(key, m);
  return m;
}

let citirMat: THREE.MeshBasicMaterial | null = null;
export function citirSignMaterial(): THREE.MeshBasicMaterial {
  if (citirMat) return citirMat;
  const w = 2048, h = 256;
  const [c, g] = mkCanvas(w, h);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#f7c61f');
  grad.addColorStop(1, '#e09a10');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#7a1a10';
  g.lineWidth = 10;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#b3141a';
  g.strokeStyle = '#fff3c4';
  g.lineWidth = 8;
  g.font = 'bold 190px "Arial Black", Impact, sans-serif';
  g.strokeText('ÇITIR', w * 0.5, h * 0.44);
  g.fillText('ÇITIR', w * 0.5, h * 0.44);
  g.font = 'bold 54px Arial, sans-serif';
  g.fillStyle = '#3a1208';
  g.fillText('FASTFOOD & CAFE', w * 0.5, h * 0.87);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = SRGBColorSpace();
  t.anisotropy = 8;
  citirMat = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  return citirMat;
}
function SRGBColorSpace(): THREE.ColorSpace {
  return THREE.SRGBColorSpace;
}

export function citirBoxMaterial(): THREE.MeshBasicMaterial {
  const key = 'citirbox';
  const hit = labelCache.get(key);
  if (hit) return hit;
  const w = 512, h = 384;
  const [c, g] = mkCanvas(w, h);
  g.fillStyle = '#e8aa14';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff2c0';
  g.fillRect(14, 14, w - 28, h - 28);
  g.fillStyle = '#b3141a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 150px "Arial Black", Impact, sans-serif';
  g.fillText('ÇITIR', w / 2, h * 0.42);
  g.fillStyle = '#3a1208';
  g.font = 'bold 44px Arial';
  g.fillText('FASTFOOD & CAFE', w / 2, h * 0.76);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  labelCache.set(key, m);
  return m;
}

export function makeFaceTexture(variant: number, skin: string): THREE.CanvasTexture {
  const [c, g] = mkCanvas(64, 64);
  g.fillStyle = skin;
  g.fillRect(0, 0, 64, 64);
  const r = makeRng(variant * 77 + 5);
  g.fillStyle = 'rgba(60,20,20,0.35)';
  for (let i = 0; i < 4; i++) g.fillRect(r() * 60, r() * 60, 6 + r() * 14, 3 + r() * 8);
  g.fillStyle = '#0a0606';
  g.fillRect(14, 24, 11, 8 + (variant % 3));
  g.fillRect(39, 24, 11, 8 + ((variant + 1) % 3));
  g.fillStyle = 'rgba(255,230,180,0.55)';
  g.fillRect(18, 27, 3, 3);
  g.fillRect(43, 27, 3, 3);
  g.fillStyle = '#220808';
  g.fillRect(20, 44, 24, 6 + (variant % 4));
  g.fillStyle = 'rgba(150,20,20,0.6)';
  g.fillRect(28, 50, 4, 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function softCircleTexture(rgb = '255,255,255'): THREE.CanvasTexture {
  const [c, g] = mkCanvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},1)`);
  gr.addColorStop(0.4, `rgba(${rgb},0.5)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function holeTexture(): THREE.CanvasTexture {
  const [c, g] = mkCanvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(0,0,0,0.95)');
  gr.addColorStop(0.35, 'rgba(10,10,10,0.7)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

export function bloodTexture(): THREE.CanvasTexture {
  const [c, g] = mkCanvas(64, 64);
  const r = makeRng(99);
  g.fillStyle = 'rgba(70,6,6,0.9)';
  g.beginPath();
  g.arc(32, 32, 14, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 10; i++) {
    g.beginPath();
    g.arc(32 + (r() - 0.5) * 44, 32 + (r() - 0.5) * 44, 2 + r() * 5, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  return t;
}
