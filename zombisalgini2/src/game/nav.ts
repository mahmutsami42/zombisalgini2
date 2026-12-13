import * as THREE from 'three';

export type Who = 'player' | 'zombie';
export type Gate = (who: Who) => string | null;

export interface NavNode {
  id: number;
  pos: THREE.Vector3;
  tag?: string;
}
interface NavEdge {
  to: number;
  w: number;
  gate?: Gate;
  tag?: string;
}

export interface RouteResult {
  path: number[];
  dist: number;
  tags: string[];
  blocked: string | null;
}

export class NavGraph {
  nodes: NavNode[] = [];
  adj: NavEdge[][] = [];
  los: ((a: THREE.Vector3, b: THREE.Vector3) => boolean) | null = null;

  add(x: number, y: number, z: number, tag?: string): number {
    const id = this.nodes.length;
    this.nodes.push({ id, pos: new THREE.Vector3(x, y, z), tag });
    this.adj.push([]);
    return id;
  }

  link(a: number, b: number, gate?: Gate, tag?: string): void {
    const w = this.nodes[a].pos.distanceTo(this.nodes[b].pos);
    this.adj[a].push({ to: b, w, gate, tag });
    this.adj[b].push({ to: a, w, gate, tag });
  }

  nearest(p: THREE.Vector3, maxDy = 2.2): number {
    const cand: { id: number; d: number }[] = [];
    for (const n of this.nodes) {
      const dy = Math.abs(n.pos.y - p.y);
      if (dy > maxDy) continue;
      const dx = n.pos.x - p.x, dz = n.pos.z - p.z;
      cand.push({ id: n.id, d: Math.sqrt(dx * dx + dz * dz) + dy * 2 });
    }
    if (!cand.length) {
      let best = 0, bd = Infinity;
      for (const n of this.nodes) {
        const d = n.pos.distanceTo(p);
        if (d < bd) { bd = d; best = n.id; }
      }
      return best;
    }
    cand.sort((a, b) => a.d - b.d);
    if (this.los) {
      const a = p.clone();
      a.y += 0.8;
      const b = new THREE.Vector3();
      for (let i = 0; i < Math.min(8, cand.length); i++) {
        b.copy(this.nodes[cand[i].id].pos);
        b.y += 0.8;
        if (this.los(a, b)) return cand[i].id;
      }
    }
    return cand[0].id;
  }

  route(from: number, to: number, who: Who, respectGates = true, avoidTag?: string): RouteResult | null {
    const n = this.nodes.length;
    const dist = new Float32Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const prevEdge: (NavEdge | null)[] = new Array(n).fill(null);
    const done = new Uint8Array(n);
    dist[from] = 0;
    for (let iter = 0; iter < n; iter++) {
      let u = -1, bd = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
      if (u < 0 || u === to) break;
      done[u] = 1;
      for (const e of this.adj[u]) {
        if (respectGates && e.gate && e.gate(who) !== null) continue;
        if (avoidTag && e.tag === avoidTag) continue;
        const nd = dist[u] + e.w;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          prev[e.to] = u;
          prevEdge[e.to] = e;
        }
      }
    }
    if (!isFinite(dist[to])) return null;
    const path: number[] = [];
    const tags: string[] = [];
    let blocked: string | null = null;
    for (let c = to; c >= 0; c = prev[c]) {
      path.push(c);
      const e = prevEdge[c];
      if (e) {
        if (e.tag) tags.push(e.tag);
        if (e.gate && !blocked) blocked = e.gate(who);
      }
    }
    path.reverse();
    tags.reverse();
    return { path, dist: dist[to], tags, blocked };
  }

  /** Route reporting the blocking reason when the gated route is impossible. */
  routeWithReason(from: number, to: number, who: Who): RouteResult | null {
    const r = this.route(from, to, who, true);
    if (r) return r;
    const free = this.route(from, to, who, false, 'Asansör') ?? this.route(from, to, who, false);
    if (!free) return null;
    let reason: string | null = null;
    for (let i = 0; i < free.path.length - 1 && !reason; i++) {
      const a = free.path[i], b = free.path[i + 1];
      const e = this.adj[a].find((x) => x.to === b);
      if (e?.gate) reason = e.gate(who);
    }
    free.blocked = reason ?? 'Rota kapalı';
    return free;
  }
}
