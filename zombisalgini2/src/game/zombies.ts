import * as THREE from 'three';
import { makeFaceTexture } from './textures';
import { NO_GROUND } from './world';
import { angleDiff, clamp, damp, rand } from './util';
import type { Game } from './game';

export type ZType = 'patient' | 'runner' | 'heavy' | 'crawler';
export type Outfit = 'gown' | 'thief' | 'thief2' | 'worker' | 'guard' | 'doctor' | 'hazmat' | 'crawler';
export type ZState = 'idle' | 'patrol' | 'suspicious' | 'investigate' | 'search' | 'chase' | 'windup' | 'recover' | 'stagger' | 'dying' | 'dead';

export interface ZDef {
  name: string;
  hp: number; walk: number; run: number; dmg: number; reach: number; windup: number; recover: number;
  scale: number; vision: number; hearing: number; radius: number; height: number; turn: number;
}

export const ZDEFS: Record<ZType, ZDef> = {
  patient: { name: 'Enfekte Hasta', hp: 100, walk: 1.0, run: 2.3, dmg: 12, reach: 1.5, windup: 0.75, recover: 0.9, scale: 1, vision: 16, hearing: 1, radius: 0.34, height: 1.8, turn: 3.2 },
  runner: { name: 'Hızlı Hırsız', hp: 58, walk: 1.5, run: 4.3, dmg: 9, reach: 1.45, windup: 0.4, recover: 0.65, scale: 0.97, vision: 20, hearing: 1.3, radius: 0.32, height: 1.75, turn: 6 },
  heavy: { name: 'Ağır Enfekte', hp: 250, walk: 0.9, run: 2.0, dmg: 30, reach: 1.85, windup: 1.05, recover: 1.4, scale: 1.17, vision: 14, hearing: 0.9, radius: 0.45, height: 2.1, turn: 2.2 },
  crawler: { name: 'Sürünen', hp: 55, walk: 0.9, run: 2.5, dmg: 10, reach: 1.25, windup: 0.5, recover: 0.8, scale: 1, vision: 10, hearing: 1.1, radius: 0.34, height: 0.7, turn: 3.5 },
};

interface Palette { shirt: number; pants: number; skin: number; glove: number; acc: number; acc2?: number }
const PAL: Record<Outfit, Palette> = {
  gown: { shirt: 0xa9bcc6, pants: 0x93a6b0, skin: 0xa8a090, glove: 0xa8a090, acc: 0 },
  thief: { shirt: 0x1d1e23, pants: 0x2a2c33, skin: 0x959584, glove: 0x0c0c0c, acc: 0x3a3b2a, acc2: 0x1a1a1a },
  thief2: { shirt: 0x4b4e53, pants: 0x28385a, skin: 0x9a9a88, glove: 0x222222, acc: 0x6a2a22, acc2: 0x30343a },
  worker: { shirt: 0x2c4a6a, pants: 0x233a55, skin: 0x9b9588, glove: 0x6a5a30, acc: 0xe0841a, acc2: 0xd6b822 },
  guard: { shirt: 0x1a2230, pants: 0x151b26, skin: 0x948f82, glove: 0x111111, acc: 0xc8c8c0, acc2: 0x0e1218 },
  doctor: { shirt: 0xd2d2ca, pants: 0x3a7a72, skin: 0xa09a8c, glove: 0xb8c0c8, acc: 0x6e1010 },
  hazmat: { shirt: 0xd0b81c, pants: 0xc8b01a, skin: 0x909088, glove: 0x303030, acc: 0x2a2a2a, acc2: 0x8ab8c0 },
  crawler: { shirt: 0x5a4a40, pants: 0x3e3630, skin: 0x8c8878, glove: 0x8c8878, acc: 0 },
};

const matCache = new Map<number, THREE.MeshStandardMaterial>();
function mat(color: number, rough = 0.9): THREE.MeshStandardMaterial {
  const key = color * 10 + Math.round(rough * 9);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.02 });
    matCache.set(key, m);
  }
  return m;
}
const faceCache = new Map<string, THREE.MeshStandardMaterial>();
function faceMat(variant: number, skin: number): THREE.MeshStandardMaterial {
  const k = variant + ':' + skin;
  let m = faceCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: makeFaceTexture(variant, '#' + skin.toString(16).padStart(6, '0')), roughness: 0.85 });
    faceCache.set(k, m);
  }
  return m;
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const SPH = new THREE.SphereGeometry(0.5, 10, 8);
BOX.userData.shared = true;
SPH.userData.shared = true;

function mesh(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const me = new THREE.Mesh(g, m);
  me.scale.set(sx, sy, sz);
  me.position.set(x, y, z);
  me.castShadow = false;
  parent.add(me);
  return me;
}

interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  foreL: THREE.Group;
  foreR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
}

function buildRig(type: ZType, outfit: Outfit, variant: number): Rig {
  const p = PAL[outfit];
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.95;
  root.add(body);
  const shirt = mat(p.shirt), pants = mat(p.pants), skin = mat(p.skin), glove = mat(p.glove);

  // legs
  const mkLeg = (side: number): { leg: THREE.Group; shin: THREE.Group } => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.1, 0, 0);
    mesh(leg, BOX, pants, 0.16, 0.5, 0.18, 0, -0.25, 0);
    const shin = new THREE.Group();
    shin.position.y = -0.5;
    mesh(shin, BOX, outfit === 'gown' ? skin : pants, 0.14, 0.46, 0.16, 0, -0.23, 0);
    mesh(shin, BOX, mat(outfit === 'gown' ? p.skin : 0x15151a), 0.15, 0.08, 0.27, 0, -0.5, 0.05);
    leg.add(shin);
    body.add(leg);
    return { leg, shin };
  };
  const L = mkLeg(-1), R = mkLeg(1);
  mesh(body, BOX, pants, 0.38, 0.2, 0.22, 0, 0.02, 0);

  // torso
  const torso = new THREE.Group();
  body.add(torso);
  mesh(torso, BOX, shirt, 0.44, 0.58, 0.25, 0, 0.32, 0);
  mesh(torso, BOX, shirt, 0.5, 0.18, 0.27, 0, 0.55, 0); // shoulders
  // head
  const head = new THREE.Group();
  head.position.set(0, 0.72, 0.02);
  torso.add(head);
  const faceM = faceMat(variant % 4, p.skin);
  mesh(head, BOX, [skin, skin, skin, skin, faceM, skin], 0.2, 0.25, 0.22, 0, 0.12, 0);
  mesh(torso, BOX, skin, 0.09, 0.08, 0.09, 0, 0.66, 0);

  // arms
  const mkArm = (side: number): { arm: THREE.Group; fore: THREE.Group } => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.29, 0.54, 0);
    mesh(arm, BOX, shirt, 0.12, 0.3, 0.12, 0, -0.15, 0);
    const fore = new THREE.Group();
    fore.position.y = -0.3;
    mesh(fore, BOX, outfit === 'doctor' || outfit === 'gown' ? skin : shirt, 0.1, 0.28, 0.1, 0, -0.14, 0);
    mesh(fore, BOX, glove, 0.11, 0.11, 0.12, 0, -0.32, 0);
    arm.add(fore);
    torso.add(arm);
    return { arm, fore };
  };
  const AL = mkArm(-1), AR = mkArm(1);

  // outfit specifics
  if (outfit === 'thief' || outfit === 'thief2') {
    mesh(torso, SPH, shirt, 0.3, 0.26, 0.3, 0, 0.72, -0.08); // hood
    mesh(head, BOX, mat(p.acc2 ?? 0x111111), 0.22, 0.07, 0.25, 0, 0.26, -0.01); // cap
    mesh(torso, BOX, mat(p.acc), 0.32, 0.4, 0.16, 0, 0.32, -0.2); // backpack
    mesh(torso, BOX, mat(0x111111), 0.34, 0.05, 0.17, 0, 0.5, -0.2);
    mesh(head, BOX, mat(0x0e0e0e), 0.21, 0.09, 0.05, 0, 0.0, 0.1); // face covering
  }
  if (outfit === 'worker') {
    mesh(torso, BOX, mat(p.acc), 0.46, 0.34, 0.27, 0, 0.3, 0);
    mesh(head, SPH, mat(p.acc2 ?? 0xd6b822), 0.27, 0.2, 0.29, 0, 0.25, 0);
  }
  if (outfit === 'guard') {
    mesh(torso, BOX, mat(0x2a2a2e), 0.47, 0.4, 0.28, 0, 0.32, 0.0);
    mesh(torso, BOX, mat(0xb0b0a8), 0.48, 0.04, 0.29, 0, 0.4, 0);
    mesh(head, BOX, mat(0x0e1218), 0.23, 0.07, 0.27, 0, 0.27, 0.0);
  }
  if (outfit === 'doctor') {
    mesh(torso, BOX, mat(p.acc), 0.2, 0.25, 0.26, 0.08, 0.3, 0.01);
    mesh(torso, BOX, shirt, 0.46, 0.3, 0.27, 0, 0.0, 0);
  }
  if (outfit === 'hazmat') {
    mesh(head, SPH, mat(0xd0b81c), 0.3, 0.32, 0.32, 0, 0.12, 0);
    mesh(head, BOX, mat(p.acc2 ?? 0x8ab8c0, 0.2), 0.21, 0.14, 0.04, 0, 0.12, 0.17);
    mesh(torso, BOX, mat(0x2a2a2a), 0.28, 0.4, 0.14, 0, 0.32, -0.2);
  }
  if (outfit === 'gown') {
    mesh(torso, BOX, mat(0x6a2a2a), 0.12, 0.18, 0.27, -0.12, 0.25, 0.01);
  }

  if (type === 'crawler') {
    body.position.y = 0.34;
    body.rotation.x = 1.3;
  }
  const s = ZDEFS[type].scale;
  root.scale.set(s * (type === 'heavy' ? 1.12 : 1), s, s * (type === 'heavy' ? 1.1 : 1));
  return { root, body, torso, head, armL: AL.arm, armR: AR.arm, foreL: AL.fore, foreR: AR.fore, legL: L.leg, legR: R.leg, shinL: L.shin, shinR: R.shin };
}

export interface ZombieSpawn {
  type: ZType;
  outfit?: Outfit;
  x: number;
  z: number;
  level: number; // floor y
  patrol?: boolean;
  tag?: string;
  y?: number;
  facing?: number;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export class Zombie {
  rig: Rig;
  def: ZDef;
  pos = new THREE.Vector3();
  home = new THREE.Vector3();
  yaw = 0;
  hp: number;
  state: ZState = 'idle';
  stateT = 0;
  awareness = 0;
  canSee = false;
  lastSeen = new THREE.Vector3();
  investigatePos = new THREE.Vector3();
  path: THREE.Vector3[] = [];
  pathIdx = 0;
  pathAge = 99;
  pathDest = new THREE.Vector3();
  knock = new THREE.Vector3();
  staggerDir = new THREE.Vector3();
  staggerDur = 0.6;
  phase = Math.random() * 6;
  speedNow = 0;
  lostT = 0;
  waitT = rand(1, 4);
  stuckT = 0;
  avoidT = 0;
  avoidSign = 1;
  nextGroan = rand(3, 12);
  deadT = 0;
  stepT = 0;
  verticalV = 0;
  strikeDone = false;
  doorHit = 0;
  patrolling: boolean;
  outfit: Outfit;
  type: ZType;
  tag?: string;
  removeMe = false;
  fade = 1;
  searchYaw = 0;
  wakeRange: number;

  constructor(public spawn: ZombieSpawn, id: number) {
    this.type = spawn.type;
    this.def = ZDEFS[spawn.type];
    this.outfit = spawn.outfit ?? (spawn.type === 'crawler' ? 'crawler' : spawn.type === 'heavy' ? 'guard' : spawn.type === 'runner' ? 'thief' : 'gown');
    this.rig = buildRig(this.type, this.outfit, id);
    this.hp = this.def.hp;
    this.pos.set(spawn.x, spawn.y ?? spawn.level, spawn.z);
    this.home.copy(this.pos);
    this.yaw = spawn.facing ?? rand(0, Math.PI * 2);
    this.patrolling = !!spawn.patrol;
    this.tag = spawn.tag;
    this.wakeRange = this.type === 'crawler' ? 7 : 0;
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
  }

  get radius(): number { return this.def.radius; }
  get height(): number { return this.def.height; }
  get dead(): boolean { return this.state === 'dying' || this.state === 'dead'; }

  private setState(s: ZState): void {
    this.state = s;
    this.stateT = 0;
    this.strikeDone = false;
  }

  get eyeY(): number { return this.type === 'crawler' ? 0.5 : 1.6 * this.def.scale; }

  // ---------------------------------------------------------------- combat interface
  /** Returns closest hit distance (and head flag) for a ray, or null. */
  rayHit(o: THREE.Vector3, d: THREE.Vector3, maxDist: number): { dist: number; head: boolean } | null {
    if (this.dead) return null;
    const s = this.def.scale;
    let best = Infinity;
    let head = false;
    const test = (cx: number, cy: number, cz: number, r: number, isHead: boolean): void => {
      const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
      const bq = ox * d.x + oy * d.y + oz * d.z;
      const cq = ox * ox + oy * oy + oz * oz - r * r;
      const disc = bq * bq - cq;
      if (disc < 0) return;
      let t = -bq - Math.sqrt(disc);
      if (t < 0) t = -bq + Math.sqrt(disc);
      if (t >= 0 && t < best && t < maxDist) { best = t; head = isHead; }
    };
    const px = this.pos.x, py = this.pos.y, pz = this.pos.z;
    if (this.type === 'crawler') {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      test(px + fx * 0.55, py + 0.38, pz + fz * 0.55, 0.2, true);
      test(px + fx * 0.1, py + 0.36, pz + fz * 0.1, 0.38, false);
      test(px - fx * 0.4, py + 0.3, pz - fz * 0.4, 0.3, false);
    } else {
      test(px, py + 1.62 * s, pz, 0.2 * s, true);
      test(px, py + 1.2 * s, pz, 0.37 * s, false);
      test(px, py + 0.72 * s, pz, 0.34 * s, false);
      test(px, py + 0.3 * s, pz, 0.28 * s, false);
    }
    return best < Infinity ? { dist: best, head } : null;
  }

  hitByProp(impulse: number, dir: THREE.Vector3, mass: number): void {
    const g = this.gameRef;
    if (!g || this.dead) return;
    if (impulse < 3) { this.hearSimple(g); return; }
    const dmg = impulse * 0.9;
    this.damage(dmg, dir, false, g, impulse > 12 ? (impulse > 30 || mass > 5 ? 1.6 : 0.7) : 0);
  }
  gameRef: Game | null = null;

  private hearSimple(g: Game): void {
    this.investigatePos.copy(g.player.pos);
    if (!this.alert()) this.setState('investigate');
  }

  private alert(): boolean {
    return this.state === 'chase' || this.state === 'windup' || this.state === 'recover' || this.state === 'stagger' || this.dead;
  }

  /** Apply damage. staggerTime>0 forces a stagger (or knock-down for large values). */
  damage(amount: number, dir: THREE.Vector3, head: boolean, g: Game, staggerTime = -1): boolean {
    if (this.dead) return false;
    this.hp -= amount;
    g.fx.blood(_a.set(this.pos.x, this.pos.y + (head ? 1.6 : 1.2) * this.def.scale, this.pos.z), dir, head ? 10 : 6);
    g.sfx('hit_flesh', this.pos, 0.7);
    if (this.hp <= 0) {
      this.die(dir, g);
      return true;
    }
    this.awareness = 1;
    this.lastSeen.copy(g.player.pos);
    const st = staggerTime >= 0 ? staggerTime : amount >= this.def.hp * 0.2 || head ? 0.45 + Math.min(0.6, amount / this.def.hp) : 0;
    if (st > 0 && !(this.type === 'heavy' && st < 0.9)) {
      this.staggerDir.copy(dir).setY(0).normalize();
      this.staggerDur = st;
      this.knock.copy(this.staggerDir).multiplyScalar(2.2 + st * 2);
      this.setState('stagger');
    } else if (this.state !== 'chase' && this.state !== 'windup' && this.state !== 'recover') {
      this.setState('chase');
      this.growl(g);
    }
    return false;
  }

  private die(dir: THREE.Vector3, g: Game): void {
    this.setState('dying');
    this.staggerDir.copy(dir).setY(0).normalize();
    this.knock.copy(this.staggerDir).multiplyScalar(2.5);
    g.sfx('zombie_die', this.pos, 0.9);
    g.onZombieKilled(this);
  }

  private growl(g: Game): void {
    g.sfx(this.type === 'runner' ? 'zombie_runner' : 'zombie_growl', this.pos, 0.9);
  }

  hear(pos: THREE.Vector3, g: Game): void {
    if (this.dead || this.alert()) return;
    this.investigatePos.copy(pos);
    this.awareness = Math.max(this.awareness, 0.45);
    this.path.length = 0;
    if (this.state !== 'investigate') {
      this.setState('suspicious');
      this.searchYaw = Math.atan2(pos.x - this.pos.x, pos.z - this.pos.z);
    }
    void g;
  }

  // ---------------------------------------------------------------- update
  update(dt: number, g: Game): void {
    this.gameRef = g;
    this.stateT += dt;
    const p = g.player.pos;
    const dxp = p.x - this.pos.x, dzp = p.z - this.pos.z, dyp = p.y - this.pos.y;
    const dist = Math.sqrt(dxp * dxp + dzp * dzp);

    if (this.state === 'dying') {
      this.updateDying(dt, g);
      return;
    }
    if (this.state === 'dead') {
      this.deadT += dt;
      if (this.deadT > 28) {
        this.fade -= dt * 0.5;
        this.rig.root.position.y -= dt * 0.1;
        if (this.fade <= 0) this.removeMe = true;
      }
      return;
    }
    const dormant = (dist > 55 || Math.abs(dyp) > 9) && (this.state === 'idle' || this.state === 'patrol');
    if (dormant) return;

    this.sense(dt, g, dist, dyp);

    this.nextGroan -= dt;
    if (this.nextGroan <= 0) {
      this.nextGroan = rand(7, 16);
      if (dist < 28 && !this.alert()) g.sfx(this.type === 'runner' ? 'zombie_runner' : 'zombie_groan', this.pos, this.type === 'heavy' ? 0.9 : 0.55);
    }

    let speed = 0;
    switch (this.state) {
      case 'idle': {
        this.waitT -= dt;
        if (this.wakeRange > 0 && dist < this.wakeRange && !g.player.ghost && Math.abs(dyp) < 2) this.enterChase(g);
        if (this.patrolling && this.waitT <= 0) this.pickPatrol(g);
        break;
      }
      case 'patrol': {
        speed = this.def.walk;
        if (this.followPath(dt, g, speed)) {
          this.waitT = rand(2, 5);
          this.setState('idle');
        }
        break;
      }
      case 'suspicious': {
        this.turnTo(this.searchYaw, dt, this.def.turn * 0.7);
        if (this.stateT > 1.1) {
          if (this.awareness > 0.9) this.enterChase(g);
          else {
            this.path.length = 0;
            this.setState('investigate');
          }
        }
        break;
      }
      case 'investigate': {
        speed = this.def.walk * 1.35;
        const d2 = Math.hypot(this.investigatePos.x - this.pos.x, this.investigatePos.z - this.pos.z);
        if (d2 < 1.1 || this.stateT > 25) {
          this.setState('search');
          break;
        }
        this.moveToward(dt, g, this.investigatePos, speed);
        break;
      }
      case 'search': {
        this.turnTo(this.yaw + Math.sin(this.stateT * 2.5) * 0.9, dt, 1.5);
        if (this.stateT > rand(3, 5)) {
          this.awareness = 0;
          if (this.patrolling) this.pickPatrol(g);
          else {
            this.path.length = 0;
            this.pathAge = 99;
            this.setState('patrol');
            this.pathTo(g, this.home);
          }
        }
        break;
      }
      case 'chase': {
        speed = this.def.run;
        const target = this.canSee ? p : this.lastSeen;
        if (this.canSee) this.lostT = 0; else this.lostT += dt;
        if (this.canSee && dist <= this.def.reach && Math.abs(dyp) < 1.5 && !g.player.ghost) {
          this.setState('windup');
          g.sfx('zombie_attack', this.pos, 0.8);
          break;
        }
        if (this.lostT > 6) {
          this.investigatePos.copy(this.lastSeen);
          this.awareness = 0.4;
          this.setState('investigate');
          break;
        }
        this.moveToward(dt, g, target, speed);
        break;
      }
      case 'windup': {
        this.turnTo(Math.atan2(dxp, dzp), dt, this.def.turn * 0.35);
        if (this.stateT >= this.def.windup && !this.strikeDone) {
          this.strikeDone = true;
          const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
          const dot = dist > 0.01 ? (dxp * fx + dzp * fz) / dist : 1;
          if (dist <= this.def.reach + 0.45 && dot > 0.35 && Math.abs(dyp) < 1.6 && !g.player.dead) g.hurtPlayer(this.def.dmg, this.pos);
          this.setState('recover');
          this.strikeDone = true;
        }
        break;
      }
      case 'recover': {
        if (this.stateT > this.def.recover) this.setState('chase');
        break;
      }
      case 'stagger': {
        if (this.stateT > this.staggerDur) {
          this.setState('chase');
          this.lostT = 0;
        }
        break;
      }
      default:
        break;
    }

    // knockback
    if (this.knock.lengthSq() > 0.001) {
      const kdx = this.knock.x * dt, kdz = this.knock.z * dt;
      g.world.moveCircle(this.pos, kdx, kdz, this.def.radius, this.def.height, 0.4, false);
      this.knock.multiplyScalar(Math.max(0, 1 - dt * 7));
    }
    this.speedNow = damp(this.speedNow, speed, 8, dt);
    this.snapGround(dt, g);
    this.animate(dt, g);
  }

  private updateDying(dt: number, g: Game): void {
    this.deadT += dt;
    if (this.knock.lengthSq() > 0.001) {
      g.world.moveCircle(this.pos, this.knock.x * dt, this.knock.z * dt, 0.3, 0.5, 0.4, false);
      this.knock.multiplyScalar(Math.max(0, 1 - dt * 5));
    }
    this.snapGround(dt, g);
    const t = clamp(this.deadT / 0.75, 0, 1);
    const e = 1 - (1 - t) * (1 - t);
    if (this.type === 'crawler') {
      this.rig.body.position.y = 0.34 - 0.2 * e;
      this.rig.body.rotation.x = 1.3 + 0.25 * e;
    } else {
      this.rig.root.rotation.x = -Math.PI / 2 * e;
      this.rig.root.position.y = this.pos.y + 0.1 * e * this.def.scale;
      this.rig.armL.rotation.x = damp(this.rig.armL.rotation.x, -1.2, 6, dt);
      this.rig.armR.rotation.x = damp(this.rig.armR.rotation.x, -0.4, 6, dt);
      this.rig.legL.rotation.x = damp(this.rig.legL.rotation.x, 0.3, 6, dt);
      this.rig.legR.rotation.x = damp(this.rig.legR.rotation.x, -0.2, 6, dt);
    }
    this.rig.root.rotation.order = 'YXZ';
    this.rig.root.rotation.y = this.yaw;
    this.rig.root.position.x = this.pos.x;
    this.rig.root.position.z = this.pos.z;
    if (this.deadT > 0.8) {
      this.state = 'dead';
      this.deadT = 0;
    }
  }

  private snapGround(dt: number, g: Game): void {
    const gh = g.world.groundAt(this.pos.x, this.pos.z, this.pos.y, 0.55);
    if (gh > NO_GROUND) {
      if (gh >= this.pos.y) this.pos.y = damp(this.pos.y, gh, 18, dt);
      else {
        this.verticalV -= 20 * dt;
        this.pos.y = Math.max(gh, this.pos.y + this.verticalV * dt);
        if (this.pos.y <= gh) this.verticalV = 0;
      }
    }
    if (!this.dead) this.rig.root.position.copy(this.pos);
  }

  // ---------------------------------------------------------------- senses
  private sense(dt: number, g: Game, dist: number, dyp: number): void {
    const pl = g.player;
    if (pl.dead || pl.ghost) {
      this.canSee = false;
      this.awareness = Math.max(0, this.awareness - dt * 0.5);
      return;
    }
    const range = this.def.vision * (pl.crouch ? 0.55 : 1) * (pl.sprinting ? 1.25 : 1) * (g.flashlightOn ? 1.2 : 1);
    let visible = false;
    if (dist < range && Math.abs(dyp) < 4.5 && this.state !== 'stagger') {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      const dxp = pl.pos.x - this.pos.x, dzp = pl.pos.z - this.pos.z;
      const dot = dist > 0.01 ? (dxp * fx + dzp * fz) / dist : 1;
      if (dist < 2.2 || dot > 0.42 || this.alert()) {
        _a.set(this.pos.x, this.pos.y + this.eyeY, this.pos.z);
        _b.set(pl.pos.x, pl.pos.y + pl.eyeHeight * 0.85, pl.pos.z);
        visible = g.world.los(_a, _b, false);
      }
    }
    this.canSee = visible;
    if (visible) {
      this.lastSeen.copy(pl.pos);
      this.awareness += dt * (0.8 + 2.4 * (1 - dist / range));
    } else this.awareness -= dt * 0.22;
    this.awareness = clamp(this.awareness, 0, 1.2);
    if (this.alert()) return;
    if (this.awareness >= 1) this.enterChase(g);
    else if (visible && this.awareness > 0.3 && (this.state === 'idle' || this.state === 'patrol')) {
      this.searchYaw = Math.atan2(this.lastSeen.x - this.pos.x, this.lastSeen.z - this.pos.z);
      this.setState('suspicious');
    }
  }

  enterChase(g: Game): void {
    if (this.dead) return;
    this.awareness = 1;
    this.lostT = 0;
    this.lastSeen.copy(g.player.pos);
    this.path.length = 0;
    this.pathAge = 99;
    this.setState('chase');
    this.growl(g);
    // alert neighbours
    for (const z of g.zombies) {
      if (z === this || z.dead || z.alert()) continue;
      if (z.pos.distanceToSquared(this.pos) < 64) z.hear(g.player.pos, g);
    }
  }

  // ---------------------------------------------------------------- movement
  private turnTo(target: number, dt: number, rate: number): void {
    const d = angleDiff(this.yaw, target);
    const step = clamp(d, -rate * dt, rate * dt);
    this.yaw += step;
  }

  private pickPatrol(g: Game): void {
    const nav = g.level.nav;
    const cands: number[] = [];
    for (const n of nav.nodes) {
      if (Math.abs(n.pos.y - this.home.y) > 1.5) continue;
      if (n.pos.distanceTo(this.home) < 14 && n.pos.distanceTo(this.pos) > 2) cands.push(n.id);
    }
    if (!cands.length) {
      this.waitT = rand(2, 5);
      return;
    }
    const id = cands[Math.floor(Math.random() * cands.length)];
    this.pathTo(g, nav.nodes[id].pos);
    this.setState('patrol');
  }

  private pathTo(g: Game, dest: THREE.Vector3): void {
    const nav = g.level.nav;
    const a = nav.nearest(this.pos);
    const b = nav.nearest(dest);
    this.path.length = 0;
    this.pathIdx = 0;
    this.pathAge = 0;
    this.pathDest.copy(dest);
    const r = nav.route(a, b, 'zombie');
    if (r) {
      for (const id of r.path) this.path.push(nav.nodes[id].pos);
    }
    this.path.push(dest);
  }

  /** Follow current path; returns true when finished. */
  private followPath(dt: number, g: Game, speed: number): boolean {
    if (this.pathIdx >= this.path.length) return true;
    const t = this.path[this.pathIdx];
    const d = Math.hypot(t.x - this.pos.x, t.z - this.pos.z);
    if (d < 0.7 || (this.pathIdx === this.path.length - 1 && d < 1.0)) {
      this.pathIdx++;
      return this.pathIdx >= this.path.length;
    }
    this.stepToward(dt, g, t, speed);
    return false;
  }

  private moveToward(dt: number, g: Game, dest: THREE.Vector3, speed: number): void {
    this.pathAge += dt;
    _a.set(this.pos.x, this.pos.y + 0.9, this.pos.z);
    _b.set(dest.x, dest.y + 0.9, dest.z);
    const sameFloor = Math.abs(dest.y - this.pos.y) < 1.2;
    if (sameFloor && g.world.los(_a, _b, true)) {
      this.path.length = 0;
      this.stepToward(dt, g, dest, speed);
      return;
    }
    if (!this.path.length || this.pathAge > 2.5 || this.pathDest.distanceToSquared(dest) > 9) this.pathTo(g, dest);
    if (this.followPath(dt, g, speed)) this.pathAge = 99;
  }

  private stepToward(dt: number, g: Game, t: THREE.Vector3, speed: number): void {
    let dx = t.x - this.pos.x, dz = t.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return;
    dx /= d; dz /= d;
    if (this.avoidT > 0) {
      this.avoidT -= dt;
      const px = -dz * this.avoidSign, pz = dx * this.avoidSign;
      dx = dx * 0.5 + px;
      dz = dz * 0.5 + pz;
      const l = Math.hypot(dx, dz);
      dx /= l; dz /= l;
    }
    this.turnTo(Math.atan2(dx, dz), dt, this.def.turn * (this.state === 'chase' ? 1.4 : 1));
    // doors in the way
    for (const door of g.level.doors) {
      if (!door.collider.active) continue;
      const ddx = door.center.x - this.pos.x, ddz = door.center.z - this.pos.z;
      if (Math.abs(door.center.y - this.pos.y) > 3) continue;
      const dd = Math.hypot(ddx, ddz);
      if (dd > 1.7) continue;
      if ((ddx * dx + ddz * dz) / (dd + 1e-5) < 0.2) continue;
      if (door.barricade) {
        this.doorHit += dt;
        speed = 0;
        this.rig.armL.rotation.x = -1.2 + Math.sin(this.stateT * 14) * 0.6;
        g.damageBarricade(door, dt * (this.def.dmg * 0.35 + 1));
        break;
      } else if (!door.lock && !door.open) {
        door.setOpen(true);
        g.sfx('door_open', door.center, 0.6);
        break;
      } else if (door.lock) {
        speed = 0;
        break;
      }
    }
    const k = speed * dt * (this.state === 'stagger' ? 0 : 1);
    const px = this.pos.x, pz = this.pos.z;
    g.world.moveCircle(this.pos, dx * k, dz * k, this.def.radius, this.def.height, 0.5, false);
    const moved = Math.hypot(this.pos.x - px, this.pos.z - pz);
    if (k > 0 && moved < k * 0.3) {
      this.stuckT += dt;
      if (this.stuckT > 0.7) {
        this.stuckT = 0;
        this.avoidT = 0.8;
        this.avoidSign = Math.random() < 0.5 ? 1 : -1;
        this.pathAge = 99;
      }
    } else this.stuckT = Math.max(0, this.stuckT - dt);
    // footsteps
    this.stepT -= dt;
    if (this.stepT <= 0 && speed > 0.5) {
      this.stepT = speed > 3 ? 0.28 : 0.6;
      const dp = Math.hypot(g.player.pos.x - this.pos.x, g.player.pos.z - this.pos.z);
      if (dp < 16) g.sfx('step_walk', this.pos, this.type === 'heavy' ? 1.0 : 0.5);
    }
  }

  // ---------------------------------------------------------------- animation
  private animate(dt: number, g: Game): void {
    const r = this.rig;
    r.root.rotation.order = 'YXZ';
    r.root.rotation.y = this.yaw;
    r.root.rotation.x = 0;
    const sp = this.speedNow;
    this.phase += dt * (1.5 + sp * 2.1);
    const sw = Math.min(1, sp / 2.5) * 0.75 + 0.05;
    const s1 = Math.sin(this.phase), s2 = Math.sin(this.phase + Math.PI);
    const crawl = this.type === 'crawler';
    let armTarget = -0.25;
    let foreTarget = -0.2;
    let lean = 0;
    let headTilt = 0;
    switch (this.state) {
      case 'idle': case 'search': case 'suspicious': armTarget = -0.2 + Math.sin(this.stateT * 1.3) * 0.08; headTilt = Math.sin(this.stateT * 0.9) * 0.25; lean = 0.08; break;
      case 'patrol': case 'investigate': armTarget = -0.7 + Math.sin(this.phase) * 0.15; foreTarget = -0.5; lean = 0.15; break;
      case 'chase': armTarget = this.type === 'runner' ? -0.9 + s1 * 0.8 : -1.35; foreTarget = this.type === 'runner' ? -0.9 : -0.35; lean = this.type === 'runner' ? 0.45 : 0.25; break;
      case 'windup': {
        const k = clamp(this.stateT / this.def.windup, 0, 1);
        armTarget = -1.4 - k * 1.5;
        foreTarget = -0.3;
        lean = -0.35 * k;
        break;
      }
      case 'recover': armTarget = -0.5; foreTarget = -0.2; lean = 0.55 * Math.max(0, 1 - this.stateT * 3); break;
      case 'stagger': armTarget = -0.4 + Math.sin(this.stateT * 18) * 0.6; lean = -0.6 * Math.max(0, 1 - this.stateT / this.staggerDur); headTilt = 0.4; break;
      default: break;
    }
    if (crawl) {
      r.body.position.y = 0.34;
      r.body.rotation.x = 1.3;
      r.armL.rotation.x = -1.2 + s1 * 0.7;
      r.armR.rotation.x = -1.2 + s2 * 0.7;
      r.legL.rotation.x = s1 * 0.3 * sw;
      r.legR.rotation.x = s2 * 0.3 * sw;
      r.shinL.rotation.x = 0.2;
      r.shinR.rotation.x = 0.2;
      if (this.state === 'windup') r.armL.rotation.x = r.armR.rotation.x = -2.2;
      return;
    }
    r.body.rotation.x = damp(r.body.rotation.x, lean, 8, dt);
    r.legL.rotation.x = s1 * sw;
    r.legR.rotation.x = s2 * sw;
    r.shinL.rotation.x = Math.max(0, -Math.cos(this.phase)) * sw * 1.1;
    r.shinR.rotation.x = Math.max(0, Math.cos(this.phase)) * sw * 1.1;
    const lameStep = this.type === 'patient' ? Math.sin(this.phase * 0.5) * 0.1 : 0;
    r.armL.rotation.x = damp(r.armL.rotation.x, armTarget + s2 * 0.12 + lameStep, 10, dt);
    r.armR.rotation.x = damp(r.armR.rotation.x, armTarget + s1 * 0.12, 10, dt);
    r.foreL.rotation.x = damp(r.foreL.rotation.x, foreTarget, 10, dt);
    r.foreR.rotation.x = damp(r.foreR.rotation.x, foreTarget, 10, dt);
    r.head.rotation.z = damp(r.head.rotation.z, headTilt, 6, dt);
    r.head.rotation.x = this.state === 'windup' ? -0.4 : 0.12;
    r.torso.rotation.y = this.state === 'search' ? Math.sin(this.stateT * 2.5) * 0.4 : 0;
    void g;
  }

  dispose(): void {
    this.rig.root.parent?.remove(this.rig.root);
  }
}
