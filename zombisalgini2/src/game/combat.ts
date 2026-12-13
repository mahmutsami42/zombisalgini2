import * as THREE from 'three';
import { AmmoType, buildWeaponModel, SLOT_ORDER, WEAPONS, WeaponDef, WeaponId, WeaponModel } from './weapons';
import { softCircleTexture } from './textures';
import { clamp, damp, lerp } from './util';
import type { Game } from './game';

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _t = new THREE.Vector3();
const _f = new THREE.Vector3();

const ammoKey = (t: AmmoType): string => 'ammo_' + t;

export class Combat {
  root = new THREE.Group();
  anchor = new THREE.Group();
  models = new Map<WeaponId, WeaponModel>();
  cur: WeaponId | null = null;
  pending: WeaponId | null = null;
  switchT = -1;
  cooldown = 0;
  reloading = false;
  reloadT = 0;
  swingT = -1;
  swingHit = false;
  pumpT = -1;
  pumpPlayed = false;
  kick = 0;
  spin = 0;
  flashT = 0;
  zoom = 0;
  sawNoise = 0;
  sawOn = false;
  hitMarker = 0;
  clickCd = 0;
  flash: THREE.Sprite;
  private flashMat: THREE.SpriteMaterial;
  private reloadTotal = 1;

  constructor(private g: Game) {
    this.root.add(this.anchor);
    this.flashMat = new THREE.SpriteMaterial({ map: softCircleTexture('255,220,140'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.flash = new THREE.Sprite(this.flashMat);
    this.flash.scale.setScalar(0.32);
    this.flash.visible = false;
    g.weaponScene.add(this.root);
  }

  reset(): void {
    this.stopLoops();
    this.cur = null;
    this.pending = null;
    this.switchT = -1;
    this.cooldown = 0;
    this.reloading = false;
    this.swingT = -1;
    this.spin = 0;
    this.zoom = 0;
    this.pumpT = -1;
    this.anchor.clear();
    this.flash.visible = false;
  }

  dispose(): void {
    this.stopLoops();
    this.g.weaponScene.remove(this.root);
    this.models.forEach((m) => m.group.traverse((o) => {
      const me = o as THREE.Mesh;
      me.geometry?.dispose();
    }));
    this.flashMat.dispose();
  }

  stopLoops(): void {
    this.g.audio.setLoop('chainsaw', 0);
    this.g.audio.setLoop('minigun', 0);
    this.sawOn = false;
  }

  get def(): WeaponDef | null {
    return this.cur ? WEAPONS[this.cur] : null;
  }

  mag(id: WeaponId): number {
    return this.g.inv.mag[id] ?? 0;
  }
  reserve(d: WeaponDef): number {
    return d.ammo ? this.g.inv.items[ammoKey(d.ammo)] ?? 0 : 0;
  }

  ammoText(): string {
    const d = this.def;
    if (!d) return '';
    if (d.kind === 'melee') return '—';
    if (d.kind === 'saw') return `Yakıt ${Math.round(this.g.inv.fuelSaw)}%`;
    if (d.id === 'minigun') return `${this.reserve(d)}`;
    return `${this.mag(d.id)} / ${this.reserve(d)}`;
  }

  select(id: WeaponId): void {
    const g = this.g;
    if (!g.inv.weapons.has(id) || id === this.cur || (g.player.mounted && id !== 'minigun')) return;
    if (this.cur === null) {
      this.attach(id);
      this.pending = null;
      this.switchT = 0;
      this.phaseUp = true;
      return;
    }
    this.pending = id;
    this.switchT = 0;
    this.phaseUp = false;
    this.reloading = false;
    this.swingT = -1;
    this.stopLoops();
    g.audio.play('click', { vol: 0.5 });
  }
  private phaseUp = false;

  cycle(dir: number): void {
    const owned = SLOT_ORDER.filter((w) => this.g.inv.weapons.has(w));
    if (!owned.length || this.g.player.mounted) return;
    const i = this.cur ? owned.indexOf(this.cur) : -1;
    const next = owned[(i + dir + owned.length * 4) % owned.length];
    this.select(next);
  }

  private attach(id: WeaponId): void {
    this.anchor.clear();
    let m = this.models.get(id);
    if (!m) {
      m = buildWeaponModel(id);
      this.models.set(id, m);
    }
    this.cur = id;
    this.anchor.add(m.group);
    m.group.add(this.flash);
    this.flash.position.copy(m.muzzle.position);
    this.flash.visible = false;
  }

  reload(): void {
    const d = this.def;
    if (!d || d.kind !== 'gun' || d.id === 'minigun' || this.reloading || this.switchT >= 0) return;
    if (this.mag(d.id) >= d.mag || this.reserve(d) <= 0) return;
    this.reloading = true;
    this.reloadT = 0;
    this.reloadTotal = d.reload;
    if (d.id !== 'shotgun') this.g.audio.play('reload', { vol: 0.8 });
  }

  quickT = 0;
  quickPending = false;
  /** Q — fast melee strike (rifle butt / shove). */
  quick(): void {
    const g = this.g;
    if (this.quickT > 0 || this.switchT >= 0 || !g.canAct() || g.held) return;
    this.quickT = 0.7;
    this.quickPending = true;
    this.reloading = false;
    g.audio.play('swing', { vol: 0.9 });
    this.kick = 1.0;
  }

  private quickHit(): void {
    const g = this.g;
    g.eyePos(_o);
    g.camForward(_f);
    let hit = false;
    for (const z of g.zombies) {
      if (z.dead) continue;
      _t.set(z.pos.x, z.pos.y + 1.0, z.pos.z).sub(_o);
      const dist = _t.length();
      if (dist > 1.9 + z.radius) continue;
      _t.multiplyScalar(1 / dist);
      if (_t.dot(_f) < 0.55) continue;
      z.damage(16, _f.clone(), false, g, 0.7);
      hit = true;
      break;
    }
    g.noise(g.player.pos, 8, 'melee');
    if (hit) this.hitMarker = 0.15;
  }

  // ------------------------------------------------------------------ update
  update(dt: number): void {
    if (this.quickT > 0) {
      this.quickT -= dt;
      if (this.quickPending && this.quickT < 0.5) {
        this.quickPending = false;
        this.quickHit();
      }
    }
    const g = this.g;
    const can = g.canAct() && !g.held;
    const mult = g.fireRateMult();
    this.cooldown -= dt;
    this.clickCd -= dt;
    this.hitMarker = Math.max(0, this.hitMarker - dt);
    this.kick = damp(this.kick, 0, 14, dt);

    // switching state machine
    if (this.switchT >= 0) {
      this.switchT += dt;
      if (!this.phaseUp && this.switchT >= 0.2) {
        if (this.pending) this.attach(this.pending);
        this.pending = null;
        this.phaseUp = true;
        this.switchT = 0;
      } else if (this.phaseUp && this.switchT >= 0.25) {
        this.switchT = -1;
      }
    }

    const d = this.def;
    const lmb = g.input.lmb;
    const pressed = g.input.lmbBuf > 0;
    if (d && can && this.switchT < 0) {
      const wantFire = lmb;
      if (d.kind === 'gun') this.updateGun(dt, d, wantFire, pressed, mult);
      else if (d.kind === 'melee') this.updateMelee(dt, d, wantFire, pressed, mult);
      else this.updateSaw(dt, d, wantFire, pressed, mult);
    } else {
      if (this.sawOn) this.stopLoops();
      this.spin = Math.max(0, this.spin - dt / 0.9);
      if (d?.id === 'minigun') g.audio.setLoop('minigun', this.spin * 0.3, 15 + this.spin * 60);
      if (this.reloading && !can) {
        /* keep reloading time frozen when menus are open */
      }
    }

    // scope
    const wantZoom = d?.id === 'sniper' && can && g.input.rmb && !this.reloading && this.switchT < 0;
    this.zoom = damp(this.zoom, wantZoom ? 1 : 0, 12, dt);

    // flash
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) this.flash.visible = false;
    }
    this.pose(dt);
  }

  private updateGun(dt: number, d: WeaponDef, held: boolean, pressed: boolean, mult: number): void {
    const g = this.g;
    if (d.id === 'minigun') {
      this.spin = clamp(this.spin + (held ? dt / 0.6 : -dt / 0.9), 0, 1);
      g.audio.setLoop('minigun', this.spin * 0.3, 15 + this.spin * 60);
    }
    // pump cycle
    if (this.pumpT >= 0) {
      this.pumpT += dt;
      if (!this.pumpPlayed && this.pumpT >= 0.4) {
        this.pumpPlayed = true;
        g.audio.play('pump', { vol: 0.8 });
        const p = this.models.get('shotgun');
        if (p) g.fx.casing(p.muzzle.getWorldPosition(_t).addScaledVector(_f.set(0, -0.1, 0), 1), _r.set(1, 0, 0), _u.set(0, 1, 0));
      }
      if (this.pumpT > 0.7) this.pumpT = -1;
    }
    if (this.reloading) {
      if (d.id === 'shotgun') {
        if (pressed && this.mag(d.id) > 0) {
          this.reloading = false;
        } else {
          this.reloadT += dt;
          if (this.reloadT >= d.reload) {
            this.reloadT = 0;
            g.inv.mag[d.id] = this.mag(d.id) + 1;
            g.inv.items.ammo_shell -= 1;
            g.audio.play('reload', { vol: 0.6 });
            if (this.mag(d.id) >= d.mag || this.reserve(d) <= 0) this.reloading = false;
          }
          return;
        }
      } else {
        this.reloadT += dt;
        if (this.reloadT >= d.reload) {
          const need = d.mag - this.mag(d.id);
          const take = Math.min(need, this.reserve(d));
          g.inv.mag[d.id] = this.mag(d.id) + take;
          g.inv.items[ammoKey(d.ammo as AmmoType)] -= take;
          this.reloading = false;
        }
        return;
      }
    }
    if (this.cooldown > 0) return;
    const trigger = d.auto ? held : pressed;
    if (!trigger) return;
    if (d.id === 'minigun' && this.spin < 1) return;
    const have = d.id === 'minigun' ? this.reserve(d) : this.mag(d.id);
    if (have <= 0) {
      if (pressed && this.clickCd <= 0) {
        this.clickCd = 0.35;
        g.audio.play('click', { vol: 0.8 });
        if (d.id !== 'minigun' && this.reserve(d) > 0) this.reload();
        else if (d.id !== 'minigun') g.notify('Mermi bitti!', 'warn');
      }
      g.input.lmbBuf = 0;
      return;
    }
    g.input.lmbBuf = 0;
    this.fire(d);
    this.cooldown = d.interval / mult;
    if (d.id === 'minigun') g.inv.items.ammo_minigun -= 1;
    else g.inv.mag[d.id] = have - 1;
    // auto reload when emptied
    if (d.id !== 'minigun' && g.inv.mag[d.id] === 0 && this.reserve(d) > 0 && d.id !== 'shotgun') {
      this.cooldown = Math.max(this.cooldown, 0.35);
      this.reload();
    }
  }

  private fire(d: WeaponDef): void {
    const g = this.g;
    g.eyePos(_o);
    g.camForward(_f);
    _r.set(1, 0, 0).applyQuaternion(g.camera.quaternion);
    _u.set(0, 1, 0).applyQuaternion(g.camera.quaternion);
    const moving = Math.hypot(g.player.vel.x, g.player.vel.z) > 1.5;
    const sp = (d.spread * Math.PI) / 180 * (this.zoom > 0.6 ? 0.1 : 1) * (moving ? 1.6 : 1) * (g.player.crouch ? 0.7 : 1);
    let hitAny = false;
    for (let i = 0; i < d.pellets; i++) {
      const r = Math.sqrt(Math.random()) * sp, th = Math.random() * Math.PI * 2;
      _d.copy(_f).addScaledVector(_r, r * Math.cos(th)).addScaledVector(_u, r * Math.sin(th)).normalize();
      if (this.shoot(_o, _d, d)) hitAny = true;
    }
    if (hitAny) this.hitMarker = 0.12;
    // effects
    const sfxName = d.id === 'pistol' ? 'pistol' : d.id === 'shotgun' ? 'shotgun' : d.id === 'sniper' ? 'rifle' : 'minigun';
    g.audio.play(sfxName, { vol: d.id === 'minigun' ? 0.55 : 1 });
    g.noise(g.player.pos, d.noise, 'gun');
    this.kick = Math.min(1.4, this.kick + d.recoil * 0.2);
    const rec = (d.recoil * Math.PI) / 180;
    g.player.pitch = clamp(g.player.pitch + rec * (0.7 + Math.random() * 0.5) * (this.zoom > 0.6 ? 0.6 : 1), -1.5, 1.5);
    g.player.yaw += (Math.random() - 0.5) * rec * 0.7;
    this.flash.visible = true;
    this.flashT = d.id === 'minigun' ? 0.03 : 0.06;
    this.flash.material.rotation = Math.random() * 6;
    this.flash.scale.setScalar(d.id === 'shotgun' ? 0.5 : d.id === 'sniper' ? 0.45 : 0.3);
    const m = this.models.get(d.id);
    if (m) {
      this.root.updateMatrixWorld(true);
      m.muzzle.getWorldPosition(_t);
      g.muzzleFlash(_t, d.id === 'shotgun' || d.id === 'sniper' ? 120 : 70);
      if (d.id === 'pistol' || d.id === 'minigun' || d.id === 'sniper') g.fx.casing(_t.clone().addScaledVector(_f, -0.35), _r, _u);
    }
    if (d.id === 'shotgun') {
      this.pumpT = 0;
      this.pumpPlayed = false;
    }
  }

  private shoot(o: THREE.Vector3, dir: THREE.Vector3, d: WeaponDef): boolean {
    const g = this.g;
    const wall = g.world.raycast(o, dir, d.range, { props: true });
    let best = wall ? wall.dist : d.range;
    let hz: (typeof g.zombies)[number] | null = null;
    let head = false;
    for (const z of g.zombies) {
      if (z.dead) continue;
      const dx = z.pos.x - o.x, dz = z.pos.z - o.z;
      if (dx * dx + dz * dz > best * best + 4) continue;
      const h = z.rayHit(o, dir, best);
      if (h && h.dist < best) {
        best = h.dist;
        hz = z;
        head = h.head;
      }
    }
    if (hz) {
      const dmg = d.damage * (head ? d.headshot : 1);
      hz.damage(dmg, dir, head, g, d.id === 'shotgun' ? 0.25 : d.id === 'sniper' ? 0.9 : -1);
      return true;
    }
    if (wall) {
      g.fx.impact(wall.point, wall.normal);
      if (Math.random() < 0.4) g.sfx('hit_wall', wall.point, 0.5);
    }
    return false;
  }

  private updateMelee(dt: number, d: WeaponDef, held: boolean, pressed: boolean, mult: number): void {
    const g = this.g;
    if (this.swingT >= 0) {
      this.swingT += dt * mult;
      if (!this.swingHit && this.swingT >= d.swingDelay) {
        this.swingHit = true;
        this.meleeHit(d);
      }
      if (this.swingT >= d.interval * 0.95) this.swingT = -1;
    }
    if (this.cooldown <= 0 && (held || pressed) && this.swingT < 0) {
      this.swingT = 0;
      this.swingHit = false;
      this.cooldown = d.interval / mult;
      g.input.lmbBuf = 0;
      g.audio.play('swing', { vol: 0.8 });
      g.noise(g.player.pos, 5, 'melee');
    }
  }

  private meleeHit(d: WeaponDef): void {
    const g = this.g;
    g.eyePos(_o);
    g.camForward(_f);
    const cand: { z: (typeof g.zombies)[number]; dist: number; head: boolean }[] = [];
    for (const z of g.zombies) {
      if (z.dead) continue;
      _t.set(z.pos.x, z.pos.y + 1.0 * z.def.scale, z.pos.z).sub(_o);
      const dist = _t.length();
      if (dist > d.reach + z.radius + 0.3) continue;
      _t.multiplyScalar(1 / dist);
      if (_t.dot(_f) < 0.5) continue;
      _u.set(z.pos.x, z.pos.y + 1.0, z.pos.z);
      if (!g.world.los(_o, _u, true)) continue;
      const hitY = _o.y + _f.y * dist;
      cand.push({ z, dist, head: hitY > z.pos.y + 1.45 * z.def.scale && z.type !== 'crawler' });
    }
    cand.sort((a, b) => a.dist - b.dist);
    const n = d.id === 'axe' ? 2 : 1;
    for (let i = 0; i < Math.min(n, cand.length); i++) {
      const c = cand[i];
      c.z.damage(d.damage * (c.head ? d.headshot : 1), _f.clone(), c.head, g, d.id === 'axe' ? 0.9 : 0.55);
    }
    if (cand.length) {
      this.hitMarker = 0.15;
      g.noise(g.player.pos, d.noise, 'melee');
      this.kick = 0.6;
    } else {
      const w = g.world.raycast(_o, _f, d.reach + 0.2, { props: true });
      if (w) {
        g.fx.impact(w.point, w.normal);
        g.sfx('clang', w.point, 0.4);
        g.noise(g.player.pos, d.noise + 5, 'melee');
        this.kick = 0.5;
      }
    }
  }

  private updateSaw(dt: number, d: WeaponDef, held: boolean, pressed: boolean, mult: number): void {
    const g = this.g;
    const fuel = g.inv.fuelSaw;
    const active = held && fuel > 0;
    if (active !== this.sawOn) {
      this.sawOn = active;
      g.audio.setLoop('chainsaw', active ? 0.5 : 0);
    }
    if (held && fuel <= 0 && pressed && this.clickCd <= 0) {
      this.clickCd = 1;
      g.notify('Testerenin yakıtı bitti!', 'warn');
      g.audio.play('click');
    }
    if (!active) return;
    g.inv.fuelSaw = Math.max(0, fuel - 6 * dt);
    this.sawNoise -= dt;
    if (this.sawNoise <= 0) {
      this.sawNoise = 0.5;
      g.noise(g.player.pos, d.noise, 'saw');
    }
    if (this.cooldown > 0) return;
    this.cooldown = d.interval / mult;
    g.eyePos(_o);
    g.camForward(_f);
    let hit = false;
    for (const z of g.zombies) {
      if (z.dead) continue;
      _t.set(z.pos.x, z.pos.y + 1.0, z.pos.z).sub(_o);
      const dist = _t.length();
      if (dist > d.reach + z.radius) continue;
      _t.multiplyScalar(1 / dist);
      if (_t.dot(_f) < 0.55) continue;
      z.damage(d.damage, _f.clone(), false, g, 0.2);
      hit = true;
    }
    if (hit) {
      g.audio.play('chain_hit', { vol: 0.6 });
      this.hitMarker = 0.1;
    } else {
      const w = g.world.raycast(_o, _f, 1.6, { props: true });
      if (w) g.fx.impact(w.point, w.normal);
    }
  }

  // ------------------------------------------------------------------ visuals
  private pose(dt: number): void {
    const g = this.g;
    this.root.position.copy(g.camera.position);
    this.root.quaternion.copy(g.camera.quaternion);
    const m = this.cur ? this.models.get(this.cur) : null;
    if (!m) {
      this.anchor.visible = false;
      return;
    }
    const d = WEAPONS[this.cur as WeaponId];
    const holding = !!g.held;
    this.anchor.visible = this.zoom < 0.45 && !holding;
    const sprint = g.player.sprinting ? 1 : 0;
    const speed = Math.min(1, Math.hypot(g.player.vel.x, g.player.vel.z) / 5.5);
    const bob = g.player.bob;
    let px = m.offset.x + Math.sin(bob * 0.5) * 0.008 * speed - g.look.x * 0.0005;
    let py = m.offset.y + Math.abs(Math.sin(bob * 0.5)) * 0.008 * speed + g.look.y * 0.0005;
    let pz = m.offset.z + this.kick * 0.05;
    let rx = this.kick * 0.1 + sprint * 0.25 + speed * 0.01 * Math.sin(bob);
    let ry = sprint * -0.35;
    let rz = 0;
    // switching
    if (this.switchT >= 0) {
      const k = this.phaseUp ? 1 - clamp(this.switchT / 0.25, 0, 1) : clamp(this.switchT / 0.2, 0, 1);
      py -= 0.5 * k;
      rx -= 0.8 * k;
    }
    // reload dip
    if (this.reloading && d.kind === 'gun') {
      const k = d.id === 'shotgun' ? Math.abs(Math.sin(this.reloadT / d.reload * Math.PI)) : Math.sin(clamp(this.reloadT / this.reloadTotal, 0, 1) * Math.PI);
      py -= 0.12 * k;
      rx += 0.5 * k;
      rz += 0.3 * k;
    }
    // melee swing
    if (this.swingT >= 0 && d.kind === 'melee') {
      const k = clamp(this.swingT / (d.interval * 0.8), 0, 1);
      const s = Math.sin(k * Math.PI);
      rz = -1.1 * s;
      rx += -0.9 * Math.sin(Math.min(1, k * 1.6) * Math.PI);
      px -= 0.25 * s;
      pz -= 0.15 * s;
      py += 0.05 * s;
    }
    if (d.kind === 'saw') {
      const v = this.sawOn ? 0.004 : 0.0005;
      px += (Math.random() - 0.5) * v * 2;
      py += (Math.random() - 0.5) * v * 2;
      if (m.barrel) m.barrel.scale.z = 1;
    }
    if (m.pump && this.pumpT >= 0) {
      const k = this.pumpT < 0.25 ? this.pumpT / 0.25 : this.pumpT < 0.5 ? 1 - (this.pumpT - 0.25) / 0.25 : 0;
      m.pump.position.z = -0.3 + k * 0.14;
    }
    if (m.barrel && d.id === 'minigun') m.barrel.rotation.z += this.spin * dt * 40;
    if (!g.player.mounted || d.id !== 'minigun') {
      this.anchor.position.set(lerp(this.anchor.position.x, px, 1 - Math.exp(-dt * 25)), lerp(this.anchor.position.y, py, 1 - Math.exp(-dt * 25)), lerp(this.anchor.position.z, pz, 1 - Math.exp(-dt * 25)));
    } else this.anchor.position.set(px, py, pz);
    this.anchor.rotation.set(rx, ry, rz);
    m.group.rotation.set(0, 0, 0);
  }
}
