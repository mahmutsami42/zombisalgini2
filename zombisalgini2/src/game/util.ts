import * as THREE from 'three';

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const damp = (a: number, b: number, lambda: number, dt: number): number => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (a = 0, b = 1): number => a + Math.random() * (b - a);
export function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}
export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export const V3 = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

export function disposeObject(o: THREE.Object3D, disposeMaterials = false): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry && !(m.geometry.userData && m.geometry.userData.shared)) m.geometry.dispose();
    if (disposeMaterials && m.material) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((x) => x.dispose());
    }
  });
}
