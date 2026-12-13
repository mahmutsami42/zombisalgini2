import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AudioEngine, Sfx } from './audio';
import { Combat } from './combat';
import { Fx } from './fx';
import { emptyHud, HudState, Notice, Status } from './hud';
import { Door, DoorLock, FLOOR_NAMES, Level, buildLevel, LV, LightGroup } from './level';
import { Missions } from './missions';
import { ITEM_DEFS, buildItemMesh, PropBody, PropSystem } from './props';
import { loadSettings, saveSettings, Settings } from './settings';
import { mats } from './textures';
import { clamp, damp, disposeObject, rand } from './util';
import { SLOT_ORDER, WEAPONS, WeaponId } from './weapons';
import { NO_GROUND, World } from './world';
import { Zombie, ZombieSpawn, ZType } from './zombies';
import { runCommand } from './console';

export type Mode = 'story' | 'sandbox';

export interface Inventory {
  weapons: Set<WeaponId>;
  mag: Partial<Record<WeaponId, number>>;
  items: Record<string, number>;
  fuelSaw: number;
}

export interface Interactable {
  pos: THREE.Vector3;
  range: number;
  radius: number;
  active: () => boolean;
  prompt: () => string | null;
  use: () => void;
}

interface WorldItem {
  id: string;
  amount: number;
  obj: THREE.Object3D;
  taken: boolean;
  tag?: string;
  inter: Interactable;
  mission: boolean;
}

export interface Flags {
  bar: boolean; genFuel: boolean; genFuse: boolean; genOn: boolean; battery: boolean; winched: boolean;
  headlights: boolean; trainStarted: boolean; shopTriggered: boolean; cabShotgun: boolean; cabMed: boolean; cabBat: boolean;
  radioHeard: number;
}

export interface Player {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pitch: number;
  health: number;
  stamina: number;
  eyeHeight: number;
  crouch: boolean;
  sprinting: boolean;
  exhausted: boolean;
  grounded: boolean;
  dead: boolean;
  ghost: boolean;
  god: boolean;
  mounted: boolean;
  bob: number;
  stepDist: number;
  staminaDelay: number;
  stepOffset: number;
}

export interface GameHooks {
  onHud(h: HudState): void;
  onStatus(s: Status): void;
  onConsole(line: string): void;
  onLock(locked: boolean): void;
}

const FxShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, time: { value: 0 }, vig: { value: 0.6 }, grain: { value: 0.03 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform float vig; uniform float grain; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; float r = dot(d,d);
      float v = 1.0 - smoothstep(0.08, 0.62, r * (1.0 + vig)); c.rgb *= mix(1.0, v, vig);
      float n = fract(sin(dot(vUv * vec2(1731.0, 977.0) + time, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * grain; gl_FragColor = c; }`,
};

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

export class Game {
  // three
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  weaponScene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer | null = null;
  bloom: UnrealBloomPass | null = null;
  fxPass: ShaderPass | null = null;
  hemi: THREE.HemisphereLight;
  weaponHemi: THREE.HemisphereLight;
  weaponDir: THREE.DirectionalLight;
  flashlight: THREE.SpotLight;
  muzzleLight: THREE.PointLight;
  poolLights: THREE.PointLight[] = [];
  poolSpots: (import('./level').LightSpot | null)[] = [];
  lightTimer = 0;
  container: HTMLElement;
  pmrem: THREE.PMREMGenerator;
  envTex: THREE.Texture | null = null;

  // services
  settings: Settings = loadSettings();
  audio = new AudioEngine();
  fx: Fx;
  combat: Combat;
  missions: Missions;
  props: PropSystem;

  // state
  mode: Mode = 'story';
  status: Status = 'menu';
  level!: Level;
  fallbackWorld = new World();
  player!: Player;
  inv!: Inventory;
  flags!: Flags;
  power = { em: false, gen: false };
  zombies: Zombie[] = [];
  items: WorldItem[] = [];
  interactables: Interactable[] = [];
  held: PropBody | null = null;
  chargeT = 0;
  input = { lmb: false, rmb: false, lmbBuf: 0 };
  look = { x: 0, y: 0 };
  keys = new Set<string>();
  locked = false;
  consoleOpen = false;
  inventoryOpen = false;
  timeScale = 1;
  clock = 0;
  kills = 0;
  flashlightOn = false;
  battery = 100;
  damageFlash = 0;
  countdown = -1;
  departing = false;
  departT = 0;
  aboard = false;
  fade = 0;
  deathReason = '';
  prevWeapon: WeaponId | null = null;
  elevDir = 1;
  hitFlash = 0;

  private hooks: GameHooks;
  private raf = 0;
  private lastT = 0;
  private notices: Notice[] = [];
  private noticeId = 1;
  private noticeExp = new Map<number, number>();
  private subText = '';
  private subUntil = 0;
  private timers: { t: number; fn: () => void }[] = [];
  private hudTimer = 0;
  private routeTimer = 0;
  private routeCache = { dist: '', floor: '', route: '', blocked: '' };
  private target: { prompt: string; use: () => void } | null = null;
  private lastSafe = new THREE.Vector3();
  private lampFlick: Record<LightGroup, number> = { base: 1, em: 1, gen: 1, shop: 1 };
  private genNoiseT = 0;
  private target3 = new THREE.Vector3();
  private carPanel = new THREE.Vector3();
  private dangerSmooth = 0;
  private radioMsgs = [
    'Telsiz: “...kimse duyuyorsa... hastanenin altında eski bir metro hattı var...”',
    'Telsiz: “...bakım treni bodrum peronunda... aküsü ve anahtarı karantina katında...”',
    'Telsiz: “...yol enkazla kapalı, vinç çalışmalı... jeneratör şart...”',
    'Telsiz: “...hırsız kılıklı olanlar kantinden çıkmıyor... sessiz ol...”',
  ];
  private bound: { el: EventTarget; type: string; fn: EventListener; opts?: AddEventListenerOptions }[] = [];
  private fpsSmooth = 60;

  constructor(container: HTMLElement, hooks: GameHooks) {
    this.container = container;
    this.hooks = hooks;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.autoClear = false;
    this.renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.05, 400);
    this.camera.rotation.order = 'YXZ';
    this.scene.background = new THREE.Color(0x0a0d12);
    this.scene.fog = new THREE.FogExp2(0x0a0d12, 0.012);
    this.hemi = new THREE.HemisphereLight(0xb8c6d0, 0x4a504a, 2.7);
    this.scene.add(this.hemi);
    this.flashlight = new THREE.SpotLight(0xfff0d8, 0, 32, 0.52, 0.55, 1.5);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.bias = -0.0006;
    this.flashlight.shadow.camera.near = 0.15;
    this.flashlight.shadow.camera.far = 30;
    this.scene.add(this.flashlight, this.flashlight.target);
    this.muzzleLight = new THREE.PointLight(0xffc880, 0, 12, 2);
    this.scene.add(this.muzzleLight);
    for (let i = 0; i < 8; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 18, 2);
      this.scene.add(l);
      this.poolLights.push(l);
      this.poolSpots.push(null);
    }
    this.weaponHemi = new THREE.HemisphereLight(0xc8d4dc, 0x555555, 2.2);
    this.weaponDir = new THREE.DirectionalLight(0xffffff, 1.6);
    this.weaponDir.position.set(0.5, 1, 0.6);
    this.weaponScene.add(this.weaponHemi, this.weaponDir);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    try {
      this.envTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
      this.scene.environmentIntensity = 0.45;
      this.weaponScene.environment = this.envTex;
      this.weaponScene.environmentIntensity = 0.8;
    } catch {
      this.envTex = null;
    }

    this.fx = new Fx(this.scene);
    this.combat = new Combat(this);
    this.missions = new Missions(this);
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.props = new PropSystem(this.scene, {
      get world(): World { return self.world; },
      zombies: () => self.zombies,
      noise: (p, r, k) => self.noise(p, r, k),
      sfx: (n, p, v) => self.sfx(n, p, v),
    });

    this.resetState();
    this.applySettings();
    this.bindEvents();
    this.resize();
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  get world(): World {
    return this.level ? this.level.world : this.fallbackWorld;
  }
  get anchors(): Record<string, THREE.Vector3> {
    return this.level ? this.level.anchors : {};
  }

  // ================================================================== events
  private on(el: EventTarget, type: string, fn: (e: never) => void, opts?: AddEventListenerOptions): void {
    el.addEventListener(type, fn as EventListener, opts);
    this.bound.push({ el, type, fn: fn as EventListener, opts });
  }

  private bindEvents(): void {
    const cv = this.renderer.domElement;
    this.on(window, 'resize', () => this.resize());
    this.on(window, 'blur', () => this.releaseInput());
    this.on(document, 'pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === cv;
      this.hooks.onLock(this.locked);
      if (!this.locked) {
        this.releaseInput();
        if (was && this.status === 'playing' && !this.consoleOpen && !this.player.dead && !this.departing) this.pause();
      }
    });
    this.on(document, 'mousemove', (e: MouseEvent) => {
      if (!this.locked || this.status !== 'playing' || this.consoleOpen || this.player.dead) return;
      const zoomK = 1 - this.combat.zoom * 0.8;
      const s = 0.0021 * this.settings.sensitivity * zoomK;
      this.player.yaw -= e.movementX * s;
      this.player.pitch = clamp(this.player.pitch - e.movementY * s * (this.settings.invertY ? -1 : 1), -1.5, 1.5);
      this.look.x += e.movementX;
      this.look.y += e.movementY;
    });
    this.on(document, 'mousedown', (e: MouseEvent) => {
      if (!this.locked) return;
      if (e.button === 0) {
        this.input.lmb = true;
        this.input.lmbBuf = 0.15;
      }
      if (e.button === 2) this.input.rmb = true;
    });
    this.on(document, 'mouseup', (e: MouseEvent) => {
      if (e.button === 0) this.input.lmb = false;
      if (e.button === 2) this.input.rmb = false;
    });
    this.on(document, 'contextmenu', (e: Event) => { if (this.status === 'playing') e.preventDefault(); });
    this.on(document, 'wheel', (e: WheelEvent) => {
      if (!this.canAct()) return;
      this.combat.cycle(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });
    this.on(document, 'keydown', (e: KeyboardEvent) => this.onKeyDown(e));
    this.on(document, 'keyup', (e: KeyboardEvent) => { this.keys.delete(e.code); });
  }

  private releaseInput(): void {
    this.input.lmb = false;
    this.input.rmb = false;
    this.input.lmbBuf = 0;
    this.keys.clear();
    this.combat.stopLoops();
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.status !== 'playing') return;
    if (e.code === 'F1') {
      e.preventDefault();
      this.toggleConsole();
      return;
    }
    if (this.consoleOpen) {
      if (e.code === 'Escape') this.toggleConsole(false);
      return;
    }
    if (!this.locked) return;
    if (['Space', 'Tab', 'ControlLeft', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (e.repeat && e.code !== 'KeyE') return;
    this.keys.add(e.code);
    const p = this.player;
    if (p.dead) return;
    switch (e.code) {
      case 'Tab': this.inventoryOpen = !this.inventoryOpen; break;
      case 'KeyE': if (!e.repeat) this.interact(); break;
      case 'KeyF': this.toggleFlashlight(); break;
      case 'KeyR': if (this.canAct()) this.combat.reload(); break;
      case 'KeyQ': this.combat.quick(); break;
      case 'KeyH': this.useItem('medkit'); break;
      case 'KeyJ': this.useItem('pills'); break;
      case 'KeyK': this.useItem('food'); break;
      case 'KeyB': this.useItem('battery'); break;
      default:
        if (e.code.startsWith('Digit') && this.canAct()) {
          const n = parseInt(e.code.slice(5), 10);
          if (n >= 1 && n <= 6) this.combat.select(SLOT_ORDER[n - 1]);
        }
    }
  }

  // ================================================================== state helpers
  canAct(): boolean {
    return this.status === 'playing' && this.locked && !this.consoleOpen && !this.inventoryOpen && !this.player.dead && !this.departing;
  }
  private canMove(): boolean {
    return this.status === 'playing' && this.locked && !this.consoleOpen && !this.player.dead && !this.departing;
  }
  fireRateMult(): number {
    return this.mode === 'story' ? clamp(this.settings.fireRate, 0.5, 1.5) : clamp(this.settings.fireRate, 0.2, 5);
  }
  has(id: string): boolean {
    return (this.inv.items[id] ?? 0) > 0;
  }
  eyePos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.camera.position);
  }
  camForward(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
  }

  private resetState(): void {
    this.player = {
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: Math.PI, pitch: 0, health: 100, stamina: 100, eyeHeight: 1.65,
      crouch: false, sprinting: false, exhausted: false, grounded: true, dead: false, ghost: false, god: false, mounted: false,
      bob: 0, stepDist: 0, staminaDelay: 0, stepOffset: 0,
    };
    this.inv = {
      weapons: new Set<WeaponId>(), mag: {},
      items: { ammo_pistol: 0, ammo_shell: 0, ammo_rifle: 0, ammo_minigun: 0 }, fuelSaw: 100,
    };
    this.flags = {
      bar: false, genFuel: false, genFuse: false, genOn: false, battery: false, winched: false, headlights: false,
      trainStarted: false, shopTriggered: false, cabShotgun: false, cabMed: false, cabBat: false, radioHeard: 0,
    };
    this.power = { em: false, gen: false };
    this.held = null;
    this.chargeT = 0;
    this.kills = 0;
    this.flashlightOn = false;
    this.battery = 100;
    this.damageFlash = 0;
    this.countdown = -1;
    this.departing = false;
    this.departT = 0;
    this.aboard = false;
    this.fade = 0;
    this.deathReason = '';
    this.timeScale = 1;
    this.notices = [];
    this.subText = '';
    this.timers = [];
    this.prevWeapon = null;
    this.consoleOpen = false;
    this.inventoryOpen = false;
    this.missions = new Missions(this);
    this.combat.reset();
  }

  later(sec: number, fn: () => void): void {
    this.timers.push({ t: sec, fn });
  }

  notify(text: string, kind: Notice['kind'] = 'info'): void {
    const n: Notice = { id: this.noticeId++, text, kind };
    this.notices.push(n);
    this.noticeExp.set(n.id, this.clock + (kind === 'mission' ? 6 : 4));
    if (this.notices.length > 5) this.notices.shift();
    this.pushHud();
  }
  subtitle(text: string, dur = 5): void {
    this.subText = text;
    this.subUntil = this.clock + dur;
  }
  log(line: string): void {
    this.hooks.onConsole(line);
  }

  sfx(name: Sfx, pos?: THREE.Vector3, vol = 1): void {
    if (!pos) {
      this.audio.play(name, { vol });
      return;
    }
    const muffle = this.level && !this.world.los(this.camera.position, pos, true) ? 0.55 : 0;
    this.audio.play(name, { pos, vol, muffle });
  }

  noise(pos: THREE.Vector3, radius: number, _kind: string): void {
    for (const z of this.zombies) {
      if (z.dead) continue;
      const dx = z.pos.x - pos.x, dz = z.pos.z - pos.z, dy = (z.pos.y - pos.y) * 1.6;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy);
      const r = radius * z.def.hearing;
      if (d > r) continue;
      _v1.set(z.pos.x, z.pos.y + 1.2, z.pos.z);
      _v2.copy(pos);
      _v2.y += 1.0;
      if (d * 1.55 > r && !this.world.los(_v2, _v1, true)) continue;
      z.hear(pos, this);
    }
  }

  muzzleFlash(pos: THREE.Vector3, intensity: number): void {
    this.muzzleLight.position.copy(pos);
    this.muzzleLight.intensity = intensity;
  }

  onZombieKilled(_z: Zombie): void {
    this.kills++;
  }

  // ================================================================== settings
  setSettings(s: Settings): void {
    this.settings = { ...s };
    saveSettings(this.settings);
    this.applySettings();
  }

  applySettings(): void {
    const s = this.settings;
    const q = s.quality;
    const dpr = window.devicePixelRatio || 1;
    const pr = q === 'low' ? Math.min(dpr, 0.85) : q === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.toneMappingExposure = s.brightness;
    this.flashlight.castShadow = q !== 'low';
    const ms = q === 'high' ? 1024 : 512;
    if (this.flashlight.shadow.mapSize.x !== ms) {
      this.flashlight.shadow.mapSize.set(ms, ms);
      this.flashlight.shadow.map?.dispose();
      this.flashlight.shadow.map = null;
    }
    this.audio.setVolume(s.volume, s.muted);
    this.fx.bloodScale = s.blood;
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.buildComposer();
    this.resize();
  }

  private buildComposer(): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.bloom = null;
    this.fxPass = null;
    const s = this.settings;
    if (!s.effects || s.quality === 'low') return;
    try {
      const size = this.renderer.getSize(new THREE.Vector2());
      const pr = this.renderer.getPixelRatio();
      const rt = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, {
        type: THREE.HalfFloatType, samples: s.quality === 'high' ? 4 : 2,
      });
      const c = new EffectComposer(this.renderer, rt);
      c.addPass(new RenderPass(this.scene, this.camera));
      const wp = new RenderPass(this.weaponScene, this.camera);
      wp.clear = false;
      wp.clearDepth = true;
      c.addPass(wp);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), s.quality === 'high' ? 0.3 : 0.22, 0.55, 0.95);
      c.addPass(this.bloom);
      this.fxPass = new ShaderPass(FxShader);
      this.fxPass.uniforms.vig.value = 0.7;
      this.fxPass.uniforms.grain.value = s.quality === 'high' ? 0.035 : 0.02;
      c.addPass(this.fxPass);
      c.addPass(new OutputPass());
      c.setPixelRatio(pr);
      c.setSize(size.x, size.y);
      this.composer = c;
    } catch {
      this.composer = null;
    }
  }

  private resize(): void {
    const w = Math.max(2, this.container.clientWidth), h = Math.max(2, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
  }

  // ================================================================== lifecycle
  startGame(mode: Mode): void {
    this.audio.init();
    this.teardown();
    this.resetState();
    this.mode = mode;
    this.buildWorld();
    this.status = 'playing';
    this.hooks.onStatus('playing');
    if (mode === 'story') {
      this.missions.announce();
      this.later(2.5, () => this.subtitle('Telsiz: “...hastane... metro bakım treni... bodrumda... hâlâ bağlı olabilir...”', 7));
    } else {
      this.notify('SANDBOX — F1: konsol, “help” yaz', 'info');
    }
    this.requestLock();
    this.pushHud();
  }

  requestLock(): void {
    try {
      const p = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  pause(): void {
    if (this.status !== 'playing') return;
    this.inventoryOpen = false;
    this.status = 'paused';
    this.releaseInput();
    this.hooks.onStatus('paused');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.status = 'playing';
    this.hooks.onStatus('playing');
    this.requestLock();
  }

  toMenu(): void {
    this.teardown();
    this.status = 'menu';
    this.hooks.onStatus('menu');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private teardown(): void {
    this.audio.setLoop('generator', 0);
    this.audio.setLoop('engine', 0);
    this.audio.setLoop('ambient', 0);
    this.audio.setLoop('buzz', 0);
    this.combat.stopLoops();
    for (const z of this.zombies) z.dispose();
    this.zombies = [];
    for (const it of this.items) {
      this.scene.remove(it.obj);
      disposeObject(it.obj);
    }
    this.items = [];
    this.interactables = [];
    this.props.clear();
    this.fx.clear();
    if (this.level) {
      this.level.dispose();
      this.level = undefined as unknown as Level;
    }
    this.held = null;
    this.timers = [];
    for (const l of this.poolLights) l.intensity = 0;
    this.poolSpots.fill(null);
    this.flashlight.intensity = 0;
  }

  die(reason: string): void {
    if (this.player.dead) return;
    this.player.dead = true;
    this.deathReason = reason;
    this.status = 'dead';
    this.releaseInput();
    this.combat.stopLoops();
    this.audio.setLoop('engine', 0);
    this.hooks.onStatus('dead');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  win(): void {
    this.status = 'won';
    this.missions.completeFinal();
    this.releaseInput();
    this.audio.setLoop('engine', 0);
    this.hooks.onStatus('won');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    for (const b of this.bound) b.el.removeEventListener(b.type, b.fn, b.opts);
    this.bound = [];
    this.teardown();
    this.combat.dispose();
    this.fx.dispose();
    this.composer?.dispose();
    this.pmrem.dispose();
    this.envTex?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.audio.setLoop('chainsaw', 0);
    void this.audio.ctx?.close();
  }

  // ================================================================== world construction
  private buildWorld(): void {
    this.level = buildLevel({ has: (id) => this.has(id), power: () => this.power });
    const lv = this.level;
    this.scene.add(lv.root);
    lv.world.pushHandler = (c, dx, dz) => (c.owner instanceof PropBody ? this.props.push(c.owner, dx, dz) : 0);
    lv.nav.los = (a, b) => lv.world.los(a, b, true);
    this.fx.ground = (x, z, y) => lv.world.groundAt(x, z, y, 0.6);

    const levelY = (li: number): number => (li === 5 ? -4 : LV[li]);
    // items
    for (const s of lv.items) {
      const ly = levelY(s.li);
      const obj = buildItemMesh(s.item);
      const def = ITEM_DEFS[s.item];
      let y: number;
      if (s.y !== undefined) y = ly + s.y + 0.03;
      else {
        const g = lv.world.groundAt(s.x, s.z, ly + 0.5, 0.6);
        y = (g === NO_GROUND ? ly : g) + 0.03;
      }
      obj.position.set(s.x, y, s.z);
      obj.rotation.y = rand(0, 6.28);
      if (s.item.startsWith('weapon:')) obj.position.y += 0.1;
      this.scene.add(obj);
      const amount = s.amount ?? (s.item === 'ammo_pistol' ? 6 : s.item === 'ammo_shell' ? 4 : s.item === 'ammo_rifle' ? 5 : s.item === 'ammo_minigun' ? 100 : 1);
      const name = s.item.startsWith('weapon:') ? WEAPONS[s.item.slice(7) as WeaponId].name : def?.name ?? s.item;
      const wi: WorldItem = {
        id: s.item, amount, obj, taken: false, tag: s.tag, mission: !!def?.mission || s.item.startsWith('weapon:'),
        inter: {
          pos: new THREE.Vector3(s.x, y + 0.1, s.z), range: 2.6, radius: 0.28,
          active: () => !wi.taken,
          prompt: () => `E — Al: ${name}${amount > 1 && !s.item.startsWith('weapon:') ? ` (${amount})` : ''}`,
          use: () => this.pickup(wi),
        },
      };
      this.items.push(wi);
      this.interactables.push(wi.inter);
    }
    // props
    for (const s of lv.props) {
      const ly = levelY(s.li);
      this.props.add(s.kind, s.x, ly + (s.y ?? 0), s.z, s.rot ?? 0);
    }
    // zombies
    let id = 0;
    for (const zs of lv.zombies) this.addZombie(zs, id++);
    this.buildDoorInteractables();
    this.buildMachines();

    // player
    const st = lv.anchors.start;
    this.player.pos.set(st.x, st.y, st.z);
    this.player.yaw = Math.PI;
    this.lastSafe.copy(this.player.pos);
    // elevator events
    lv.elev.onEvent = (e) => {
      const p = new THREE.Vector3(0, lv.elev.y + 1, -3.8);
      if (e === 'arrive') this.sfx('ding', p, 0.9);
      else this.sfx('thud', p, 0.7);
    };

    if (this.mode === 'sandbox') {
      this.power = { em: true, gen: true };
      this.flags.genOn = true;
      for (const d of lv.doors) d.setLock(null);
      this.inv.weapons.add('bar');
      this.inv.weapons.add('axe');
      this.inv.weapons.add('pistol');
      this.inv.items.ammo_pistol = 36;
      this.inv.mag.pistol = 12;
      this.inv.items.medkit = 3;
      this.inv.items.battery = 2;
      this.combat.select('pistol');
    }
    this.applyPower(true);
  }

  addZombie(zs: ZombieSpawn, id: number): Zombie {
    const z = new Zombie(zs, id);
    z.gameRef = this;
    this.scene.add(z.rig.root);
    this.zombies.push(z);
    return z;
  }

  aliveCount(): number {
    let n = 0;
    for (const z of this.zombies) if (!z.dead) n++;
    return n;
  }

  spawnZombie(type: ZType, pos: THREE.Vector3, outfit?: ZombieSpawn['outfit']): Zombie | null {
    if (this.aliveCount() >= 64) return null;
    const z = this.addZombie({ type, outfit, x: pos.x, z: pos.z, level: pos.y, y: pos.y }, this.zombies.length + 3);
    return z;
  }

  private applyPower(silent = false): void {
    const lv = this.level;
    if (!lv) return;
    for (const d of lv.doors) {
      if (d.lock && ((d.lock.kind === 'power' && this.power.em) || (d.lock.kind === 'gen' && this.power.gen))) d.setLock(null);
    }
    const setLamp = (m: THREE.Mesh | undefined, on: boolean): void => {
      if (!m) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(on ? 0x20ff60 : 0xff2010);
      mat.color.setHex(on ? 0x003010 : 0x300000);
    };
    setLamp(lv.dyn.elecLamp, this.power.em);
    setLamp(lv.dyn.genLamp, this.power.gen);
    void silent;
  }

  // ================================================================== interactables
  private ground(x: number, z: number, y: number): number {
    return this.world.groundAt(x, z, y, 0.6);
  }

  itemPos(tag: string): THREE.Vector3 | null {
    const it = this.items.find((i) => i.tag === tag && !i.taken);
    return it ? it.inter.pos : null;
  }
  doorById(id: string): Door | undefined {
    return this.level?.doors.find((d) => d.id === id);
  }
  doorFront(id: string): THREE.Vector3 | null {
    const d = this.doorById(id);
    if (!d) return null;
    const side = d.center.z < 0 ? -1 : 1;
    return new THREE.Vector3(d.center.x, d.center.y - 1.1, d.axis === 'x' ? side * 1.0 : d.center.z);
  }
  nearDoor(id: string, r: number): boolean {
    const d = this.doorById(id);
    if (!d) return false;
    const p = this.player.pos;
    return Math.hypot(p.x - d.center.x, p.z - d.center.z) < r && Math.abs(p.y - (d.center.y - 1.1)) < 1.5;
  }

  private buildDoorInteractables(): void {
    for (const d of this.level.doors) {
      this.interactables.push({
        pos: d.center, range: 2.5, radius: 0.5,
        active: () => true,
        prompt: () => this.doorPrompt(d),
        use: () => this.useDoor(d),
      });
    }
  }

  private lockOpenable(l: DoorLock): boolean {
    switch (l.kind) {
      case 'key': case 'card': return this.has(l.item ?? '');
      case 'power': return this.power.em;
      case 'gen': return this.power.gen;
      default: return true;
    }
  }

  private doorPrompt(d: Door): string {
    if (d.barricade) return this.held ? 'Kapı barikatlı' : 'E — Barikatı Kaldır';
    if (this.held && !d.open && this.held.def.barricade) return `E — Kapıyı Barikatla (${this.held.def.name})`;
    if (d.lock) {
      if (d.lock.kind === 'jam') return 'E — Kapıyı Zorla (sıkışmış)';
      return this.lockOpenable(d.lock) ? 'E — Kilidi Aç' : `E — Kilitli (${d.lock.reason.split('—').pop()?.trim() ?? 'kilitli'})`;
    }
    return d.open ? 'E — Kapıyı Kapat' : 'E — Kapıyı Aç';
  }

  private useDoor(d: Door): void {
    const p = d.center;
    if (d.barricade) {
      if (this.held) return;
      this.removeBarricade(d, true);
      return;
    }
    if (this.held && !d.open && this.held.def.barricade) {
      this.barricade(d, this.held);
      return;
    }
    if (d.lock) {
      const l = d.lock;
      if (l.kind === 'jam') {
        d.jamHits++;
        this.sfx('door_force', p, 1);
        this.noise(p, 20, 'door');
        if (d.jamHits >= 4) {
          d.setLock(null);
          d.setOpen(true);
          this.notify('Kapıyı zorla açtın', 'info');
          this.sfx('door_open', p, 1);
        } else this.notify(`Kapı zorlanıyor... (${d.jamHits}/4)`, 'warn');
        return;
      }
      if (this.lockOpenable(l)) {
        d.setLock(null);
        this.sfx('switch', p, 1);
        this.notify(l.kind === 'key' ? 'Anahtarla kilit açıldı' : l.kind === 'card' ? 'Kart okutuldu — kilit açıldı' : 'Kilit açıldı', 'info');
        d.setOpen(true);
        this.sfx('door_open', p, 1);
        return;
      }
      this.sfx('door_locked', p, 1);
      this.notify(l.reason, 'warn');
      return;
    }
    d.setOpen(!d.open);
    this.sfx(d.open ? 'door_open' : 'door_close', p, 1);
    this.noise(p, d.open ? 5 : 8, 'door');
  }

  private barricade(d: Door, body: PropBody): void {
    this.held = null;
    body.held = false;
    body.frozen = true;
    body.sleeping = true;
    body.barricade = true;
    d.setOpen(false);
    d.barricade = { hp: 5 + body.def.mass * 1.4, maxHp: 5 + body.def.mass * 1.4, mesh: body.mesh, body };
    const side = d.axis === 'x' ? (this.player.pos.z < d.center.z ? -1 : 1) : (this.player.pos.x < d.center.x ? -1 : 1);
    body.pos.set(d.center.x + (d.axis === 'z' ? side * 0.45 : 0), d.center.y - 1.1 + body.def.half[1], d.center.z + (d.axis === 'x' ? side * 0.45 : 0));
    body.mesh.position.set(body.pos.x, body.pos.y - body.def.half[1], body.pos.z);
    body.mesh.rotation.set(0, d.axis === 'x' ? 0 : Math.PI / 2, 0.25);
    this.sfx('thud', d.center, 1);
    this.notify('Kapı barikatlandı — zombiler zamanla kırabilir', 'info');
  }

  private removeBarricade(d: Door, giveBack: boolean): void {
    const b = d.barricade;
    if (!b) return;
    const body = b.body as PropBody;
    d.barricade = null;
    body.frozen = false;
    body.sleeping = false;
    body.barricade = false;
    body.mesh.rotation.z = 0;
    body.vel.set(0, 1, 0);
    if (giveBack) {
      this.sfx('thud', d.center, 0.8);
      this.notify('Barikat kaldırıldı', 'info');
    }
  }

  damageBarricade(d: Door, amount: number): void {
    const b = d.barricade;
    if (!b) return;
    b.hp -= amount;
    if (Math.random() < 0.05) this.sfx('thud', d.center, 0.8);
    if (b.mesh) b.mesh.position.x += (Math.random() - 0.5) * 0.004;
    if (b.hp <= 0) {
      this.sfx('door_force', d.center, 1);
      this.fx.puff(d.center, 8);
      this.removeBarricade(d, false);
      this.noise(d.center, 14, 'door');
    }
  }

  private pickup(it: WorldItem): void {
    if (it.taken) return;
    it.taken = true;
    it.obj.visible = false;
    this.scene.remove(it.obj);
    this.audio.play('pickup', { vol: 0.8 });
    if (it.id.startsWith('weapon:')) {
      const w = it.id.slice(7) as WeaponId;
      this.giveWeapon(w);
      if (it.tag === 'bar') this.flags.bar = true;
      return;
    }
    const def = ITEM_DEFS[it.id];
    this.inv.items[it.id] = (this.inv.items[it.id] ?? 0) + it.amount;
    this.notify(`Aldın: ${def?.name ?? it.id}${it.amount > 1 ? ` ×${it.amount}` : ''}`, def?.mission ? 'mission' : 'item');
    if (it.id === 'ammo_pistol' && this.inv.weapons.has('pistol') && (this.inv.mag.pistol ?? 0) === 0) this.combat.reload();
  }

  giveWeapon(w: WeaponId): void {
    const def = WEAPONS[w];
    if (this.inv.weapons.has(w)) {
      this.notify(`${def.name} zaten sende`, 'info');
      return;
    }
    this.inv.weapons.add(w);
    this.inv.mag[w] = 0;
    this.notify(`Yeni silah: ${def.name}`, 'item');
    if (w === 'shotgun' && this.inv.items.ammo_shell > 0) this.combat.select(w);
    else this.combat.select(w);
    if (def.ammo && def.id !== 'minigun') {
      const res = this.inv.items['ammo_' + def.ammo] ?? 0;
      const load = Math.min(def.mag, res);
      this.inv.mag[w] = load;
      this.inv.items['ammo_' + def.ammo] = res - load;
    }
  }

  useItem(id: string): void {
    if (!this.canMove()) return;
    const p = this.player;
    if (id === 'food' && !this.has('food') && this.has('water')) {
      this.inv.items.water -= 1;
      p.stamina = 100;
      this.audio.play('heal', { vol: 0.5 });
      this.notify('Su içtin — dayanıklılık yenilendi', 'item');
      return;
    }
    if (id === 'battery') {
      if (!this.has('battery')) { this.notify('Pilin yok', 'warn'); return; }
      if (this.battery > 85) { this.notify('Fener şarjı zaten dolu', 'info'); return; }
      this.inv.items.battery -= 1;
      this.battery = 100;
      this.audio.play('reload', { vol: 0.6 });
      this.notify('Fener pili değiştirildi', 'item');
      return;
    }
    if (!this.has(id)) { this.notify('Bu eşyan yok', 'warn'); return; }
    if (p.health >= 100) { this.notify('Canın zaten dolu', 'info'); return; }
    this.inv.items[id] -= 1;
    const heal = id === 'medkit' ? 55 : id === 'pills' ? 22 : 12;
    p.health = Math.min(100, p.health + heal);
    this.audio.play('heal', { vol: 0.7 });
    this.notify(`${ITEM_DEFS[id].name} kullanıldı (+${heal})`, 'item');
  }

  toggleFlashlight(): void {
    if (this.battery <= 0 && !this.flashlightOn) { this.notify('Fener pili bitti — B ile değiştir', 'warn'); return; }
    this.flashlightOn = !this.flashlightOn;
    this.audio.play('click', { vol: 0.6 });
  }

  toggleConsole(force?: boolean): void {
    if (this.mode !== 'sandbox') {
      this.notify('Konsol yalnızca Sandbox modunda kullanılabilir', 'warn');
      return;
    }
    const open = force ?? !this.consoleOpen;
    if (open === this.consoleOpen) return;
    this.consoleOpen = open;
    this.releaseInput();
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
    } else this.requestLock();
    this.pushHud();
  }

  exec(cmd: string): void {
    const lines = runCommand(this, cmd);
    for (const l of lines) this.log(l);
  }

  // machines ---------------------------------------------------------------
  private addInter(pos: THREE.Vector3, prompt: () => string | null, use: () => void, o: { range?: number; radius?: number; active?: () => boolean } = {}): void {
    this.interactables.push({ pos, range: o.range ?? 2.6, radius: o.radius ?? 0.45, active: o.active ?? (() => true), prompt, use });
  }

  private buildMachines(): void {
    const A = this.level.anchors;
    const lv = this.level;
    // electrical panel
    this.addInter(A.elecPanel, () => (this.power.em ? null : 'E — Panoyu Çalıştır'), () => {
      this.power.em = true;
      this.audio.play('switch', { vol: 1 });
      this.sfx('generator_start', A.elecPanel, 0.5);
      this.applyPower();
      this.notify('Acil devreler devrede — ışıklar ve güvenlik kilitleri', 'mission');
      this.noise(A.elecPanel, 25, 'panel');
    }, { radius: 0.7 });
    // generator
    this.addInter(A.genPanel, () => {
      if (this.flags.genOn) return null;
      if (!this.flags.genFuel) return this.has('fuel') ? 'E — Yakıtı Doldur' : 'Jeneratör: yakıt gerekli';
      if (!this.flags.genFuse) return this.has('fuse') ? 'E — Sigortayı Tak' : 'Jeneratör: sigorta gerekli';
      return 'E — Jeneratörü Çalıştır';
    }, () => {
      if (this.flags.genOn) return;
      if (!this.flags.genFuel) {
        if (!this.has('fuel')) { this.notify('Jeneratör için yakıt gerekli', 'warn'); this.audio.play('door_locked'); return; }
        this.inv.items.fuel -= 1;
        this.flags.genFuel = true;
        this.audio.play('switch');
        this.notify('Yakıt dolduruldu', 'item');
        return;
      }
      if (!this.flags.genFuse) {
        if (!this.has('fuse')) { this.notify('Büyük sigorta gerekli', 'warn'); this.audio.play('door_locked'); return; }
        this.inv.items.fuse -= 1;
        this.flags.genFuse = true;
        this.audio.play('switch');
        this.notify('Sigorta takıldı', 'item');
        return;
      }
      this.startGenerator();
    }, { radius: 0.9 });
    // train battery
    this.addInter(A.trainBattery, () => (this.flags.battery ? null : this.has('trainBattery') ? 'E — Tren Aküsünü Tak' : 'Akü yuvası: tren aküsü gerekli'), () => {
      if (!this.has('trainBattery')) { this.notify('Tren aküsü gerekli', 'warn'); this.audio.play('door_locked'); return; }
      this.inv.items.trainBattery -= 1;
      this.flags.battery = true;
      this.audio.play('switch');
      this.sfx('beep', A.trainBattery, 1);
      const m = lv.dyn.batterySlot.material as THREE.MeshStandardMaterial;
      m.emissive.setHex(0x20ff60);
      lv.train.cabLight.intensity = 14;
      lv.train.lampMat.emissiveIntensity = 2;
      this.notify('Akü takıldı — tren kontrol paneli açıldı', 'mission');
    }, { radius: 0.6 });
    // winch
    this.addInter(A.winch, () => (this.flags.winched ? null : this.power.gen ? 'E — Vinci Çalıştır (enkaz)' : 'Vinç: elektrik yok'), () => {
      if (!this.power.gen) { this.notify('Vinç elektriksiz — önce jeneratörü çalıştır', 'warn'); this.audio.play('door_locked'); return; }
      this.flags.winched = true;
      this.audio.play('switch');
      this.sfx('winch', A.winch, 1);
      this.noise(A.winch, 32, 'winch');
      this.notify('Vinç çalışıyor — enkaz kaldırılıyor', 'mission');
      const m = lv.dyn.winchLamp.material as THREE.MeshStandardMaterial;
      m.emissive.setHex(0x20ff60);
    }, { radius: 0.7 });
    // headlights
    this.addInter(A.headSwitch, () => (this.flags.headlights ? null : this.flags.battery ? 'E — Tren Farlarını Yak' : 'Far düğmesi: akü gerekli'), () => {
      if (!this.flags.battery) { this.notify('Önce tren aküsünü tak', 'warn'); this.audio.play('door_locked'); return; }
      this.flags.headlights = true;
      this.audio.play('switch');
      this.notify('Tren farları yandı — tünel aydınlandı', 'mission');
      const m = lv.dyn.headSwitch.material as THREE.MeshStandardMaterial;
      m.emissive.setHex(0x20ff60);
      lv.train.cone.forEach((c) => (c.visible = true));
    }, { radius: 0.5 });
    // starter
    this.addInter(A.starter, () => {
      if (this.flags.trainStarted) return null;
      if (!(this.flags.battery && this.flags.winched && this.flags.headlights)) return 'Marş kolu: tren hazırlığı eksik';
      return this.has('trainKey') ? 'E — Treni Çalıştır (anahtar)' : 'Marş kolu: tren anahtarı gerekli';
    }, () => {
      if (this.flags.trainStarted) return;
      if (!(this.flags.battery && this.flags.winched && this.flags.headlights)) { this.notify('Önce akü, vinç ve farları hazırla', 'warn'); this.audio.play('door_locked'); return; }
      if (!this.has('trainKey')) { this.notify('Tren anahtarı gerekli', 'warn'); this.audio.play('door_locked'); return; }
      this.startTrain();
    }, { radius: 0.6 });
    // minigun mount
    this.addInter(A.minigun, () => (this.player.mounted ? 'E — Mini Topu Bırak' : `E — Mini Topu Kullan (${this.inv.items.ammo_minigun ?? 0} mermi)`), () => this.toggleMount(), { radius: 0.9, range: 3 });
    // elevator
    const names = ['Bodrum', 'Zemin Kat', '2. Kat', '3. Kat'];
    for (let li = 0; li < 4; li++) {
      this.addInter(A[`elevCall${li}`], () => {
        if (!this.power.gen) return 'Asansör çalışmıyor — elektrik yok';
        if (lv.elev.stop === li && !lv.elev.moving) return 'Asansör burada';
        return `E — Asansörü Çağır (${names[li]})`;
      }, () => {
        if (!this.power.gen) { this.audio.play('door_locked'); this.notify('Asansör çalışmıyor — elektrik yok', 'warn'); return; }
        this.audio.play('beep');
        if (lv.elev.call(li)) this.notify('Asansör çağrıldı', 'info');
      }, { radius: 0.5 });
    }
    this.addInter(this.carPanel, () => {
      if (!this.power.gen) return 'Asansör çalışmıyor — elektrik yok';
      if (lv.elev.moving) return 'Asansör hareket halinde';
      return `E — Asansör: ${names[this.nextStop()]}`;
    }, () => {
      if (!this.power.gen) { this.audio.play('door_locked'); return; }
      if (lv.elev.moving) return;
      this.audio.play('beep');
      lv.elev.call(this.nextStop());
    }, { radius: 0.9, range: 3.2, active: () => Math.abs(this.player.pos.y - lv.elev.y) < 1.5 && Math.abs(this.player.pos.x) < 1.8 && this.player.pos.z < -2.2 });
    // roof radio
    this.addInter(A.radioTerm, () => 'E — Telsizi Dinle', () => {
      const msg = this.radioMsgs[this.flags.radioHeard % this.radioMsgs.length];
      this.flags.radioHeard++;
      this.audio.play('beep');
      this.subtitle(msg, 7);
      this.notify('Telsiz mesajı alındı', 'info');
    }, { radius: 0.8 });
    // cabinets
    const cab = (anchor: string, flag: 'cabShotgun' | 'cabMed' | 'cabBat', label: string, give: () => void): void => {
      this.addInter(A[anchor], () => (this.flags[flag] ? null : this.has('accessCard') ? `E — ${label} (Erişim Kartı)` : `${label}: Erişim Kartı gerekli`), () => {
        if (this.flags[flag]) return;
        if (!this.has('accessCard')) { this.notify('Dolap kilitli — Erişim Kartı gerekli', 'warn'); this.audio.play('door_locked'); return; }
        this.flags[flag] = true;
        this.audio.play('door_open');
        this.audio.play('pickup');
        give();
      }, { radius: 0.9 });
    };
    cab('cabinetShotgun', 'cabShotgun', 'Silah Dolabını Aç', () => {
      this.inv.items.ammo_shell += 8;
      this.giveWeapon('shotgun');
      this.notify('Pompalı tüfek ve 8 fişek alındı', 'mission');
    });
    cab('cabinetMed', 'cabMed', 'Malzeme Dolabını Aç', () => {
      this.inv.items.medkit = (this.inv.items.medkit ?? 0) + 1;
      this.inv.items.pills = (this.inv.items.pills ?? 0) + 2;
      this.notify('İlk yardım çantası ve 2 ağrı kesici alındı', 'item');
    });
    cab('cabinetBattery', 'cabBat', 'Yedek Şarj Dolabını Aç', () => {
      this.inv.items.battery = (this.inv.items.battery ?? 0) + 2;
      this.notify('2 fener pili alındı', 'item');
    });
  }

  private nextStop(): number {
    const e = this.level.elev;
    if (e.stop >= 3) this.elevDir = -1;
    else if (e.stop <= 0) this.elevDir = 1;
    return e.stop + this.elevDir;
  }

  private startGenerator(): void {
    const A = this.level.anchors;
    this.audio.play('switch');
    this.sfx('generator_start', A.generator, 1);
    this.notify('Jeneratör çalıştırılıyor...', 'info');
    this.noise(A.generator, 55, 'generator');
    this.later(2.4, () => {
      this.flags.genOn = true;
      this.power.gen = true;
      this.applyPower();
      this.genNoiseT = 22;
      this.notify('Jeneratör çalışıyor! Asansör ve metro sistemleri aktif', 'mission');
      this.subtitle('Jeneratör gürültüsü zombileri çekiyor — hazır ol!', 5);
      this.noise(A.generator, 70, 'generator');
    });
  }

  private toggleMount(): void {
    const p = this.player;
    const A = this.level.anchors;
    if (!p.mounted) {
      if ((this.inv.items.ammo_minigun ?? 0) <= 0) { this.notify('Mini top için mühimmat yok — peronda ara', 'warn'); return; }
      this.prevWeapon = this.combat.cur;
      p.mounted = true;
      p.pos.set(A.minigun.x, A.minigun.y - 1.0, A.minigun.z + 0.9);
      p.yaw = 0;
      p.vel.set(0, 0, 0);
      this.inv.weapons.add('minigun');
      this.combat.cur = null;
      this.combat.select('minigun');
      this.notify('Mini top başında — sol tık: ateş (kısa hızlanma)', 'info');
    } else {
      p.mounted = false;
      this.inv.weapons.delete('minigun');
      this.combat.cur = null;
      this.combat.anchor.clear();
      this.combat.stopLoops();
      if (this.prevWeapon && this.inv.weapons.has(this.prevWeapon)) this.combat.select(this.prevWeapon);
    }
  }

  private startTrain(): void {
    const lv = this.level;
    this.flags.trainStarted = true;
    this.countdown = 30;
    this.audio.play('generator_start', { vol: 0.8 });
    lv.train.lampMat.emissiveIntensity = 2;
    this.notify('TREN ÇALIŞIYOR! 30 saniye dayan!', 'mission');
    this.subtitle('Tren kalkana kadar peronda hayatta kal! Mini top peronda.', 6);
    this.noise(lv.train.center, 95, 'train');
    this.later(1.5, () => this.spawnWave(3));
    this.later(9, () => this.spawnWave(3));
    this.later(17, () => this.spawnWave(4));
    this.later(24, () => this.spawnWave(3));
  }

  private spawnWave(n: number): void {
    const cand: [number, number][] = [[47.2, 8.4], [47.2, -8.4], [35, 0.5], [41, -0.5], [86.5, 8.4], [86.5, -7.5], [50, 9]];
    const types: ZType[] = ['runner', 'patient', 'runner', 'crawler', 'patient', 'heavy'];
    let spawned = 0;
    for (const [x, z] of cand.sort(() => Math.random() - 0.5)) {
      if (spawned >= n) break;
      _v1.set(x, -4 + 0.05, z);
      const far = Math.hypot(x - this.player.pos.x, z - this.player.pos.z) > 16 || this.player.pos.y > -2;
      _v2.set(x, -2.5, z);
      if (!far && this.world.los(this.camera.position, _v2, true)) continue;
      const t = types[Math.floor(Math.random() * types.length)];
      const zb = this.spawnZombie(t, _v1.clone());
      if (zb) {
        zb.hear(this.level.train.center, this);
        spawned++;
      }
    }
    if (spawned) this.notify('Gürültüye gelen zombiler peronda!', 'warn');
  }

  private departTrain(): void {
    const lv = this.level;
    const p = this.player;
    const dx = lv.train.dx;
    this.aboard = p.pos.x > 49.5 + dx && p.pos.x < 70.5 + dx && p.pos.z > -3.2 && p.pos.z < 0.1 && p.pos.y > -3.8;
    this.departing = true;
    this.departT = 0;
    this.countdown = -1;
    this.releaseInput();
    this.audio.play('alarm', { vol: 0.5 });
    this.notify(this.aboard ? 'Tren kalkıyor!' : 'Tren sensiz kalkıyor!', this.aboard ? 'mission' : 'warn');
  }

  // ================================================================== loop
  private loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const real = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    this.fpsSmooth = damp(this.fpsSmooth, 1 / Math.max(real, 0.001), 2, real);
    try {
      if (this.status === 'playing' && this.level) this.update(real * this.timeScale, real);
      else if (this.level) this.updateIdle(real);
      this.render();
    } catch (err) {
      // never let a single frame error kill the loop
      if (!(this as unknown as { errLogged?: boolean }).errLogged) {
        (this as unknown as { errLogged?: boolean }).errLogged = true;
        console.error(err);
      }
    }
  };

  private updateIdle(dt: number): void {
    // keep camera consistent and animate lights so pause menu shows the scene
    this.updateCamera(dt);
    this.updateLights(dt, true);
    this.syncCombatPose();
  }

  private syncCombatPose(): void {
    this.combat.root.position.copy(this.camera.position);
    this.combat.root.quaternion.copy(this.camera.quaternion);
  }

  private update(dt: number, real: number): void {
    this.clock += dt;
    this.input.lmbBuf = Math.max(0, this.input.lmbBuf - real);
    // timers
    for (let i = this.timers.length - 1; i >= 0; i--) {
      this.timers[i].t -= dt;
      if (this.timers[i].t <= 0) {
        const fn = this.timers[i].fn;
        this.timers.splice(i, 1);
        fn();
      }
    }
    const lv = this.level;
    // notices
    this.notices = this.notices.filter((n) => (this.noticeExp.get(n.id) ?? 0) > this.clock);
    if (this.subText && this.clock > this.subUntil) this.subText = '';

    this.updatePlayer(dt);
    for (const d of lv.doors) d.update(dt);
    lv.elev.enabled = this.power.gen;
    lv.elev.update(dt);
    this.updateObstruction(dt);
    this.updateTrain(dt);
    this.props.step(Math.min(dt, 0.033));
    this.updateHeld(dt);
    this.updateZombies(dt);
    this.updateScenario(dt);
    this.updateCamera(dt);
    this.combat.update(dt);
    this.updateFlashlight(dt);
    this.updateTarget();
    this.fx.update(dt);
    this.updateLights(dt, false);
    this.updateAudio(dt);
    this.missions.update(dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.6);
    this.look.x *= Math.max(0, 1 - dt * 10);
    this.look.y *= Math.max(0, 1 - dt * 10);
    this.muzzleLight.intensity = damp(this.muzzleLight.intensity, 0, 30, dt);
    for (const it of this.items) if (!it.taken && it.mission) it.obj.rotation.y += dt * 0.8;
    this.hudTimer -= real;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.pushHud();
    }
  }

  // ---------------------------------------------------------------- player
  private updatePlayer(dt: number): void {
    const p = this.player;
    const k = this.keys;
    const lv = this.level;
    const w = lv.world;
    const canMove = this.canMove();
    // crouch
    const wantCrouch = canMove && (k.has('ControlLeft') || k.has('ControlRight') || k.has('KeyC')) && !p.ghost && !p.mounted;
    if (wantCrouch) p.crouch = true;
    else if (p.crouch && !w.blocked(p.pos, 0.33, 1.8, 0.5)) p.crouch = false;
    p.eyeHeight = damp(p.eyeHeight, p.crouch ? 1.1 : 1.65, 12, dt);
    const height = p.crouch ? 1.2 : 1.8;

    let fwd = canMove ? (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) : 0;
    let str = canMove ? (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) : 0;
    const l = Math.hypot(fwd, str);
    if (l > 0) { fwd /= l; str /= l; }
    if (p.mounted) { fwd = 0; str = 0; }
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);

    if (p.ghost) {
      this.camForward(_v1);
      const sp = (k.has('ShiftLeft') ? 20 : 9) * dt;
      p.pos.addScaledVector(_v1, fwd * sp);
      p.pos.x += cy * str * sp;
      p.pos.z += -sy * str * sp;
      if (k.has('Space')) p.pos.y += sp;
      if (k.has('ControlLeft') || k.has('KeyC')) p.pos.y -= sp;
      p.vel.set(0, 0, 0);
      p.grounded = false;
      p.sprinting = false;
      return;
    }
    // sprint & stamina
    const wantSprint = canMove && (k.has('ShiftLeft') || k.has('ShiftRight')) && fwd > 0.1 && !p.crouch;
    if (p.stamina <= 0.5) p.exhausted = true;
    if (p.stamina > 25) p.exhausted = false;
    p.sprinting = wantSprint && !p.exhausted && p.grounded;
    if (p.sprinting) {
      p.stamina = Math.max(0, p.stamina - 20 * dt);
      p.staminaDelay = 0.9;
    } else {
      p.staminaDelay -= dt;
      if (p.staminaDelay <= 0) p.stamina = Math.min(100, p.stamina + (l > 0 ? 12 : 20) * dt);
    }
    const base = p.crouch ? 1.8 : p.sprinting ? 5.7 : 3.5;
    const speed = base * (p.health < 30 ? 0.88 : 1) * (this.combat.zoom > 0.5 ? 0.6 : 1);
    const tx = (-sy * fwd + cy * str) * speed;
    const tz = (-cy * fwd - sy * str) * speed;
    const accel = (p.grounded ? (l > 0 ? 24 : 18) : 4) * dt;
    p.vel.x += clamp(tx - p.vel.x, -accel, accel);
    p.vel.z += clamp(tz - p.vel.z, -accel, accel);

    const before = p.pos.x, beforeZ = p.pos.z;
    w.moveCircle(p.pos, p.vel.x * dt, p.vel.z * dt, 0.35, height, 0.5, true);
    const moved = Math.hypot(p.pos.x - before, p.pos.z - beforeZ);
    if (moved < Math.hypot(p.vel.x, p.vel.z) * dt * 0.4) { p.vel.x *= 0.5; p.vel.z *= 0.5; }

    // vertical
    if (p.grounded && canMove && k.has('Space') && !p.crouch && !p.mounted) {
      p.vel.y = 5.0;
      p.grounded = false;
    }
    p.vel.y -= 20 * dt;
    const stepUp = p.grounded ? 0.55 : 0.08;
    const ground = w.groundAt(p.pos.x, p.pos.z, p.pos.y, stepUp);
    const ny = p.pos.y + p.vel.y * dt;
    if (p.vel.y <= 0 && ground > NO_GROUND && (ny <= ground + 1e-4 || (p.grounded && p.pos.y - ground < 0.32))) {
      const dy = ground - p.pos.y;
      if (p.grounded && Math.abs(dy) < 0.7) p.stepOffset -= dy;
      p.pos.y = ground;
      p.vel.y = 0;
      p.grounded = true;
      this.lastSafe.copy(p.pos);
    } else {
      p.pos.y = ny;
      p.grounded = false;
    }
    if (p.pos.y < -12) {
      p.pos.copy(this.lastSafe);
      p.vel.set(0, 0, 0);
    }
    p.stepOffset = damp(p.stepOffset, 0, 14, dt);

    // bob + footsteps
    const hs = Math.hypot(p.vel.x, p.vel.z);
    if (p.grounded && hs > 0.5) {
      p.bob += dt * hs * 2.3;
      p.stepDist += hs * dt;
      const stride = p.sprinting ? 2.1 : p.crouch ? 1.4 : 1.75;
      if (p.stepDist > stride) {
        p.stepDist = 0;
        const name = p.sprinting ? 'step_sprint' : p.crouch ? 'step_crouch' : 'step_walk';
        this.audio.play(name, { vol: 0.8, rate: 0.9 + Math.random() * 0.2 });
        this.noise(p.pos, p.sprinting ? 14 : p.crouch ? 1.6 : 5.5, 'step');
      }
    }
    // train carry
    if (this.departing && this.aboard) p.pos.x += this.trainStep;
  }
  private trainStep = 0;

  private updateCamera(dt: number): void {
    const p = this.player;
    const cam = this.camera;
    const bobY = p.grounded ? Math.sin(p.bob) * 0.022 * Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 4) : 0;
    cam.position.set(p.pos.x, p.pos.y + p.eyeHeight + p.stepOffset + bobY, p.pos.z);
    let shakeX = 0, shakeY = 0;
    if (this.departing || this.countdown > 0) {
      const a = this.departing ? 0.012 + Math.min(0.03, this.departT * 0.006) : 0.004;
      shakeX = (Math.random() - 0.5) * a;
      shakeY = (Math.random() - 0.5) * a;
    }
    cam.position.x += shakeX;
    cam.position.y += shakeY;
    cam.rotation.set(p.pitch + (p.dead ? -0.6 : 0), p.yaw, p.dead ? 0.5 : 0, 'YXZ');
    const sprintFov = p.sprinting ? 5 : 0;
    const targetFov = THREE.MathUtils.lerp(this.settings.fov + sprintFov, 15, this.combat.zoom);
    if (Math.abs(cam.fov - targetFov) > 0.01) {
      cam.fov = damp(cam.fov, targetFov, 10, dt);
      cam.updateProjectionMatrix();
    }
    this.audio.setListener(cam.position, p.yaw);
    cam.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- props
  private updateHeld(dt: number): void {
    const h = this.held;
    if (!h) { this.chargeT = 0; return; }
    this.eyePos(_v1);
    this.camForward(_v2);
    let dist = 1.15;
    const hit = this.world.raycast(_v1, _v2, dist + 0.3, { props: true });
    if (hit) dist = Math.max(0.5, hit.dist - 0.3);
    _v3.copy(_v1).addScaledVector(_v2, dist);
    _v3.y -= 0.22;
    h.pos.lerp(_v3, 1 - Math.exp(-dt * 20));
    h.vel.set(0, 0, 0);
    h.mesh.position.set(h.pos.x, h.pos.y - h.def.half[1], h.pos.z);
    h.mesh.rotation.set(0, this.player.yaw, 0);
    if (this.canAct()) {
      if (this.input.lmb) this.chargeT = Math.min(1.2, this.chargeT + dt);
      else if (this.chargeT > 0) this.throwHeld();
    } else this.chargeT = 0;
  }

  private throwHeld(): void {
    const h = this.held;
    if (!h) return;
    const ch = this.chargeT / 1.2;
    this.camForward(_v2);
    h.held = false;
    h.sleeping = false;
    h.sleepT = 0;
    const speed = (3.5 + 11 * ch) / (1 + 0.18 * h.def.mass);
    h.vel.copy(_v2).multiplyScalar(speed).addScaledVector(this.player.vel, 0.4);
    h.vel.y += 1.0;
    h.spin = rand(-6, 6);
    this.held = null;
    this.chargeT = 0;
    this.audio.play('throw', { vol: 0.7 });
    this.noise(this.player.pos, 4, 'throw');
  }

  private pickProp(b: PropBody): void {
    if (this.held) return;
    this.held = b;
    b.held = true;
    b.sleeping = false;
    this.audio.play('pickup', { vol: 0.5 });
    this.combat.stopLoops();
  }

  private dropHeld(): void {
    const h = this.held;
    if (!h) return;
    h.held = false;
    h.sleeping = false;
    h.vel.copy(this.player.vel).multiplyScalar(0.5);
    this.held = null;
    this.chargeT = 0;
  }

  // ---------------------------------------------------------------- zombies
  private updateZombies(dt: number): void {
    const p = this.player;
    let danger = 0;
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      z.update(dt, this);
      const dist = Math.hypot(z.pos.x - p.pos.x, z.pos.z - p.pos.z);
      z.rig.root.visible = Math.abs(z.pos.y - p.pos.y) < 8.5 && dist < 70;
      if (!z.dead && (z.state === 'chase' || z.state === 'windup') && Math.abs(z.pos.y - p.pos.y) < 3) danger = Math.max(danger, clamp(1 - dist / 22, 0, 1));
      if (z.removeMe) {
        z.dispose();
        this.zombies.splice(i, 1);
      }
    }
    // cap lying bodies
    let dead = 0;
    for (const z of this.zombies) if (z.state === 'dead') dead++;
    if (dead > 10) {
      for (const z of this.zombies) {
        if (z.state === 'dead' && z.deadT < 28) { z.deadT = 28; break; }
      }
    }
    this.dangerSmooth = damp(this.dangerSmooth, danger, 4, dt);
  }

  hurtPlayer(dmg: number, from: THREE.Vector3): void {
    const p = this.player;
    if (p.dead || p.ghost || p.god || this.departing) return;
    p.health -= dmg;
    this.damageFlash = 1;
    this.audio.play('player_hurt', { vol: 0.9 });
    // directional kick
    const a = Math.atan2(from.x - p.pos.x, from.z - p.pos.z);
    p.vel.x -= Math.sin(a) * 2;
    p.vel.z -= Math.cos(a) * 2;
    p.pitch = clamp(p.pitch + 0.05, -1.5, 1.5);
    p.yaw += (Math.random() - 0.5) * 0.08;
    if (p.health <= 0) {
      p.health = 0;
      this.die('Zombiler seni yakaladı.');
    }
  }

  // ---------------------------------------------------------------- scenario
  private updateObstruction(dt: number): void {
    const o = this.level.obstruction;
    if (this.flags.winched && o.lift < 1) {
      o.lift = Math.min(1, o.lift + dt / 6);
      o.group.position.y = -o.lift * 5.5;
      if (o.lift > 0.45) o.collider.active = false;
      if (Math.random() < 0.3) this.fx.puff(_v1.set(79.5 + rand(-1, 1), -3.5, rand(-8, 8)), 1);
    }
  }

  private updateTrain(dt: number): void {
    const t = this.level.train;
    const on = this.flags.headlights;
    for (const s of t.headSpots) s.intensity = damp(s.intensity, on ? 160 : 0, 4, dt);
    for (const c of t.cone) {
      const m = c.material as THREE.MeshBasicMaterial;
      m.opacity = damp(m.opacity, on ? 0.06 : 0, 3, dt);
    }
    this.trainStep = 0;
    if (this.countdown > 0) {
      this.countdown -= dt;
      const prog = 1 - this.countdown / 30;
      this.audio.setLoop('engine', 0.3 + prog * 0.6, 28 + prog * 45);
      t.group.position.y = Math.sin(this.clock * 38) * 0.004 * (0.5 + prog);
      this.genNoiseT -= 0;
      if (Math.floor(this.countdown) !== Math.floor(this.countdown + dt)) this.noise(t.center, 60, 'train');
      if (this.countdown <= 0) this.departTrain();
    }
    if (this.departing) {
      this.departT += dt;
      const v = Math.min(22, this.departT * 3.2);
      this.trainStep = v * dt;
      t.setOffset(t.dx + v * dt);
      this.audio.setLoop('engine', 1, 80);
      if (this.aboard) {
        if (this.departT > 5.5) this.fade = clamp((this.departT - 5.5) / 2, 0, 1);
        if (this.departT > 7.8) this.win();
      } else if (this.departT > 3) {
        this.departing = false;
        this.die('Tren sensiz kalktı — peronda kaldın.');
      }
    }
    if (this.genNoiseT > 0) {
      this.genNoiseT -= dt;
      if (Math.floor(this.genNoiseT * 0.25) !== Math.floor((this.genNoiseT + dt) * 0.25)) this.noise(this.level.anchors.generator, 40, 'generator');
    }
  }

  private updateScenario(dt: number): void {
    // ÇITIR ambush
    const lv = this.level;
    if (!this.flags.shopTriggered && this.mode === 'story') {
      const p = this.player.pos;
      if (p.x > 23.3 && p.z > 2.3 && Math.abs(p.y) < 1) {
        this.flags.shopTriggered = true;
        const kitchen = new THREE.Vector3(25.5, 1, 11.7);
        this.sfx('tray', kitchen, 1);
        this.subtitle('Mutfaktan bir tepsi düştü...', 3);
        this.later(2.2, () => {
          const d = lv.doors.find((x) => x.id === 'door_kitchen');
          if (d && !d.open) {
            d.setOpen(true);
            this.sfx('creak', d.center, 1);
          }
        });
        this.later(3.6, () => {
          const shop = this.zombies.filter((z) => z.tag === 'shop' && !z.dead);
          const z = shop.find((q) => q.type === 'runner' && q.pos.z > 9) ?? shop[0];
          if (z) z.hear(this.player.pos, this);
          this.sfx('zombie_runner', kitchen, 1);
        });
        this.later(5.5, () => {
          for (const z of this.zombies) if (z.tag === 'shop' && !z.dead && z.type === 'runner' && Math.random() < 0.7) z.hear(this.player.pos, this);
        });
      }
    }
    // generator hum stays with distance
    if (this.flags.genOn) {
      const g = this.level.anchors.generator;
      const d = this.player.pos.distanceTo(g);
      this.audio.setLoop('generator', clamp(0.45 - d * 0.012, 0.02, 0.45));
    }
    void dt;
  }

  // ---------------------------------------------------------------- flashlight
  private updateFlashlight(dt: number): void {
    const fl = this.flashlight;
    if (this.flashlightOn && this.battery > 0) {
      this.battery = Math.max(0, this.battery - dt * 0.42);
      if (this.battery <= 0) {
        this.flashlightOn = false;
        this.notify('Fener pili bitti', 'warn');
      }
    }
    let target = this.flashlightOn ? 85 : 0;
    if (this.flashlightOn && this.battery < 15 && Math.sin(this.clock * 31) * Math.sin(this.clock * 7.3) > 0.55) target *= 0.15;
    fl.intensity = damp(fl.intensity, target, 40, dt);
    fl.position.copy(this.camera.position);
    this.camForward(_v1);
    fl.target.position.copy(this.camera.position).addScaledVector(_v1, 5);
    fl.target.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- targeting
  private updateTarget(): void {
    this.target = null;
    if (!this.canAct()) return;
    const eye = this.camera.position;
    const fwd = this.camForward(_v2);
    const cands: { ang: number; prompt: string; use: () => void; pos: THREE.Vector3 }[] = [];
    const consider = (pos: THREE.Vector3, range: number, radius: number, prompt: () => string | null, use: () => void): void => {
      const dx = pos.x - eye.x, dy = pos.y - eye.y, dz = pos.z - eye.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > range * range) return;
      const d = Math.sqrt(d2);
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / Math.max(d, 0.001);
      const ang = Math.acos(clamp(dot, -1, 1)) - Math.atan2(radius, Math.max(d, 0.3));
      if (ang > 0.14) return;
      const pr = prompt();
      if (!pr) return;
      cands.push({ ang, prompt: pr, use, pos });
    };
    this.carPanel.set(1.2, this.level.elev.y + 1.3, -2.45);
    for (const it of this.interactables) {
      if (!it.active()) continue;
      consider(it.pos, it.range, it.radius, it.prompt, it.use);
    }
    if (!this.held) {
      for (const b of this.props.bodies) {
        if (b.held || b.frozen || !b.def.throwable) continue;
        consider(b.pos, 2.4, 0.3, () => `E — Al: ${b.def.name}`, () => this.pickProp(b));
      }
    }
    if (!cands.length) return;
    cands.sort((a, b) => a.ang - b.ang);
    for (let i = 0; i < Math.min(3, cands.length); i++) {
      const c = cands[i];
      const dist = eye.distanceTo(c.pos);
      _v1.copy(c.pos).sub(eye).normalize();
      const hit = this.world.raycast(eye, _v1, dist - 0.35, { props: false });
      if (!hit) {
        this.target = { prompt: c.prompt, use: c.use };
        return;
      }
    }
  }

  private interact(): void {
    if (!this.canAct()) return;
    if (this.held) {
      if (this.target && this.target.prompt.includes('Barikatla')) this.target.use();
      else this.dropHeld();
      return;
    }
    if (this.target) this.target.use();
  }

  // ---------------------------------------------------------------- lights
  private updateLights(dt: number, idle: boolean): void {
    const p = this.player;
    const lv = this.level;
    const t = this.clock + (idle ? performance.now() / 1000 : 0);
    // ambient by floor / power
    const floor = this.floorIndex(p.pos.y);
    const base = 2.7 * (floor === 0 ? 0.92 : 1) * (this.power.gen ? 1.12 : this.power.em ? 1.04 : 1);
    this.hemi.intensity = damp(this.hemi.intensity, floor === 4 ? 2.6 : base, 2, dt);
    (this.scene.fog as THREE.FogExp2).density = floor === 4 ? 0.006 : 0.012;
    this.weaponHemi.intensity = 2.0 * (0.8 + this.settings.brightness * 0.2);

    // group flicker for emissive fixtures
    const groups: LightGroup[] = ['base', 'em', 'gen', 'shop'];
    for (const g of groups) {
      const on = g === 'em' ? this.power.em : g === 'gen' ? this.power.gen : true;
      const sensitivity = g === 'shop' ? 0.82 : 0.965;
      const off = g === 'shop' ? 0.35 : 0.2;
      const n = Math.sin(t * 13.1 + g.length * 3.3) * Math.sin(t * 4.7 + g.charCodeAt(0));
      this.lampFlick[g] = n > sensitivity ? off : 1;
      const m = mats().lamp[g];
      m.emissiveIntensity = on ? 2.6 * this.lampFlick[g] : g === 'em' || g === 'gen' ? 0.03 : 0;
    }
    // citir sign flicker
    const sign = lv.signs.citir as THREE.MeshBasicMaterial | undefined;
    if (sign) {
      const f = this.lampFlick.shop;
      sign.color.setScalar(f < 1 ? 0.55 : 1);
    }

    // pool assignment
    this.lightTimer -= dt;
    if (this.lightTimer <= 0 || idle) {
      this.lightTimer = 0.2;
      const cand: { s: import('./level').LightSpot; d: number }[] = [];
      for (const s of lv.spots) {
        if (!(s.group === 'base' || s.group === 'shop' || (s.group === 'em' && this.power.em) || (s.group === 'gen' && this.power.gen))) continue;
        const dy = Math.abs(s.pos.y - p.pos.y - 1);
        if (dy > 6 && !s.always) continue;
        const dx = s.pos.x - p.pos.x, dz = s.pos.z - p.pos.z;
        const d = dx * dx + dz * dz + dy * dy * 2;
        const lim = s.distance + 8;
        if (d > lim * lim) continue;
        cand.push({ s, d });
      }
      cand.sort((a, b) => a.d - b.d);
      for (let i = 0; i < this.poolLights.length; i++) {
        const nsp = cand[i]?.s ?? null;
        if (nsp !== this.poolSpots[i]) {
          this.poolSpots[i] = nsp;
          const l = this.poolLights[i];
          if (nsp) {
            l.position.copy(nsp.pos);
            l.color.setHex(nsp.color);
            l.distance = nsp.distance;
            l.intensity *= 0.2;
          }
        }
      }
    }
    for (let i = 0; i < this.poolLights.length; i++) {
      const sp = this.poolSpots[i];
      const l = this.poolLights[i];
      let target = 0;
      if (sp) {
        const n = Math.sin(t * 9 + sp.seed) * Math.sin(t * 23.7 + sp.seed * 3.1);
        const mul = n > 0.93 ? 1 - sp.flicker * 0.85 : 1;
        target = sp.intensity * mul;
        if (sp.group === 'shop') target *= 1 + Math.sin(t * 2 + sp.seed) * 0.03;
      }
      l.intensity = damp(l.intensity, target, 12, dt);
    }
    // ambient hum levels
    if (this.audio.ctx) {
      this.audio.setLoop('ambient', this.status === 'playing' ? 0.07 : 0.04);
      this.audio.setLoop('buzz', this.power.gen || this.power.em ? 0.008 : 0.002);
    }
  }

  private updateAudio(dt: number): void {
    this.audio.update(dt);
  }

  floorIndex(y: number): number {
    for (let i = 4; i >= 0; i--) if (y >= LV[i] - 0.6) return i;
    return 0;
  }

  // ================================================================== HUD
  private locationName(): string {
    const p = this.player.pos;
    const li = this.floorIndex(p.y);
    if (li === 0 && p.x > 32.2) return p.x < 46 ? 'Metro Servis Tüneli' : p.x > 88 ? 'Metro Tüneli' : 'Metro Bakım Platformu';
    if (li === 4) return 'Hastane Çatısı';
    if (Math.abs(p.z) < 2 && Math.abs(p.x) > 23) return p.x < 0 ? 'Merdiven A' : li === 0 ? 'Metro Giriş Holü' : 'Merdiven B';
    if (p.x > -1.6 && p.x < 1.6 && p.z < -2.15 && p.z > -5.6) return 'Asansör';
    for (const r of this.level.rooms) {
      if (r.li === li && p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1 && r.name !== 'Asansör') return r.name;
    }
    return 'Koridor';
  }

  private computeRoute(): void {
    const m = this.missions.current;
    this.routeCache = { dist: '', floor: '', route: '', blocked: '' };
    if (this.mode !== 'story' || !m) return;
    const tp = m.target(this);
    if (!tp) return;
    const lv = this.level;
    const from = lv.nav.nearest(this.player.pos);
    const to = lv.nav.nearest(tp);
    const r = lv.nav.routeWithReason(from, to, 'player');
    const tf = this.floorIndex(tp.y);
    const pf = this.floorIndex(this.player.pos.y);
    const fname = tp.x > 32.5 && tf === 0 ? 'Metro' : FLOOR_NAMES[tf];
    if (tf !== pf || (tp.x > 32.5) !== (this.player.pos.x > 32.5)) this.routeCache.floor = fname;
    if (!r) {
      this.routeCache.blocked = 'Rota bulunamadı';
      return;
    }
    if (r.blocked) {
      this.routeCache.blocked = r.blocked;
      return;
    }
    const d = r.dist + lv.nav.nodes[from].pos.distanceTo(this.player.pos) + lv.nav.nodes[to].pos.distanceTo(tp);
    this.routeCache.dist = `${Math.max(1, Math.round(d))} m`;
    const tags = r.tags;
    this.routeCache.route = tags.includes('Asansör') ? 'Asansör' : tags.find((x) => x.startsWith('Merdiven')) ?? (tf !== pf ? 'Merdiven' : 'Koridor');
  }

  private ammoLowCheck(): boolean {
    const d = this.combat.def;
    if (!d || d.kind !== 'gun' || d.id === 'minigun') return false;
    return this.combat.mag(d.id) <= Math.max(1, Math.floor(d.mag * 0.25));
  }

  makeHud(): HudState {
    const h = emptyHud();
    const p = this.player;
    const m = this.missions.current;
    h.health = Math.round(p.health);
    h.stamina = Math.round(p.stamina);
    h.floorName = FLOOR_NAMES[this.floorIndex(p.pos.y)];
    if (p.pos.x > 32.5 && this.floorIndex(p.pos.y) === 0) h.floorName = 'Metro (Bodrum)';
    h.locationName = this.locationName();
    const d = this.combat.def;
    h.weaponName = d ? d.name : 'Silahsız';
    h.ammoText = this.combat.ammoText();
    h.ammoLow = this.ammoLowCheck();
    h.reloadHint = !!d && d.kind === 'gun' && d.id !== 'minigun' && this.combat.mag(d.id) === 0 && this.combat.reserve(d) > 0 && !this.combat.reloading;
    h.sandbox = this.mode === 'sandbox';
    if (this.mode === 'story' && m) {
      h.missionIdx = Math.min(10, this.missions.index + 1);
      h.missionTitle = m.title;
      h.objective = m.objective;
      h.hint = m.hint;
      h.distanceText = this.routeCache.dist;
      h.targetFloor = this.routeCache.floor;
      h.routeText = this.routeCache.route;
      h.routeBlocked = this.routeCache.blocked;
    }
    h.prompt = this.target?.prompt ?? '';
    h.holding = this.held ? this.held.def.name : '';
    h.charge = this.chargeT / 1.2;
    h.notices = [...this.notices];
    h.subtitle = this.subText;
    h.danger = this.dangerSmooth;
    h.ghost = p.ghost;
    h.god = p.god;
    h.flashlight = this.flashlightOn;
    h.battery = Math.round(this.battery);
    h.countdown = this.countdown > 0 ? this.countdown : this.departing ? 0 : -1;
    h.damage = this.damageFlash;
    h.scoped = this.combat.zoom > 0.7;
    h.mounted = p.mounted;
    h.fireRate = this.fireRateMult();
    h.kills = this.kills;
    h.deathReason = this.deathReason;
    h.fade = this.fade;
    h.shopAlert = false;
    h.invOpen = this.inventoryOpen;
    h.consoleOpen = this.consoleOpen;
    if (this.inventoryOpen || this.status !== 'playing') {
      h.weapons = SLOT_ORDER.filter((w) => this.inv.weapons.has(w)).map((w) => {
        const def = WEAPONS[w];
        const ammo = def.kind === 'melee' ? '—' : def.kind === 'saw' ? `Yakıt ${Math.round(this.inv.fuelSaw)}%` : `${this.inv.mag[w] ?? 0} / ${this.inv.items['ammo_' + def.ammo] ?? 0}`;
        return { name: def.name, slot: def.slot, ammo, active: this.combat.cur === w };
      });
      h.items = Object.entries(this.inv.items)
        .filter(([id, n]) => n > 0 && ITEM_DEFS[id])
        .map(([id, n]) => ({ id, name: ITEM_DEFS[id].name, count: n, mission: ITEM_DEFS[id].mission, cat: ITEM_DEFS[id].cat, desc: ITEM_DEFS[id].desc }));
      if (this.flags.genFuel) h.items.push({ id: 'x1', name: 'Jeneratör Yakıtı (takıldı)', count: 1, mission: true, cat: 'key', desc: 'Kullanıldı' });
      if (this.flags.genFuse) h.items.push({ id: 'x2', name: 'Büyük Sigorta (takıldı)', count: 1, mission: true, cat: 'key', desc: 'Kullanıldı' });
      if (this.flags.battery) h.items.push({ id: 'x3', name: 'Tren Aküsü (takıldı)', count: 1, mission: true, cat: 'key', desc: 'Kullanıldı' });
      h.missions = this.mode === 'story' ? this.missions.rows() : [];
    }
    return h;
  }

  private pushHud(): void {
    if (!this.level) return;
    this.routeTimer -= 0.1;
    if (this.routeTimer <= 0) {
      this.routeTimer = 0.25;
      if (this.level && this.status === 'playing') this.computeRoute();
    }
    const h = this.makeHud();
    h.fireRate = this.fireRateMult();
    this.hooks.onHud(h);
  }

  // ================================================================== render
  private render(): void {
    const r = this.renderer;
    if (this.fxPass) this.fxPass.uniforms.time.value = (this.clock * 37.1) % 100;
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = this.flashlightOn && this.settings.quality !== 'low';
    if (this.composer) {
      this.composer.render();
    } else {
      r.clear();
      r.render(this.scene, this.camera);
      r.clearDepth();
      r.render(this.weaponScene, this.camera);
    }
  }

  // ================================================================== sandbox helpers
  teleportFloor(li: number): void {
    const p = this.player;
    p.pos.set(0, LV[li] + 0.05, 0.3);
    if (li === 4) p.pos.set(0, LV[4] + 0.05, 6);
    p.vel.set(0, 0, 0);
    p.grounded = true;
    this.lastSafe.copy(p.pos);
  }

  setGhost(on: boolean): string {
    const p = this.player;
    if (on) {
      p.ghost = true;
      return 'SANDBOX / HAYALET MODU açık — WASD: kamera yönünde, Boşluk: yüksel, Ctrl: alçal.';
    }
    // find safe position
    if (!this.world.blocked(p.pos, 0.35, 1.8, 0.5) && this.world.groundAt(p.pos.x, p.pos.z, p.pos.y, 1.5) > NO_GROUND) {
      p.ghost = false;
      this.snapToGround();
      return 'Hayalet modu kapandı.';
    }
    const dirs: [number, number][] = [];
    for (let r = 0.5; r <= 8; r += 0.5) for (let a = 0; a < 16; a++) dirs.push([Math.cos((a / 16) * 6.283) * r, Math.sin((a / 16) * 6.283) * r]);
    const test = new THREE.Vector3();
    for (const [dx, dz] of dirs) {
      test.set(p.pos.x + dx, p.pos.y, p.pos.z + dz);
      const g = this.world.groundAt(test.x, test.z, test.y, 1.8);
      if (g <= NO_GROUND) continue;
      test.y = g;
      if (!this.world.blocked(test, 0.4, 1.8, 0.5)) {
        p.pos.copy(test);
        p.ghost = false;
        this.snapToGround();
        return 'Hayalet modu kapandı — en yakın güvenli konuma taşındın.';
      }
    }
    return 'Güvenli konum bulunamadı — hayalet modu açık kalıyor. Boş bir alana git ve tekrar dene.';
  }

  private snapToGround(): void {
    const p = this.player;
    const g = this.world.groundAt(p.pos.x, p.pos.z, p.pos.y, 2);
    if (g > NO_GROUND) p.pos.y = g;
    p.vel.set(0, 0, 0);
    this.lastSafe.copy(p.pos);
  }

  fps(): number {
    return this.fpsSmooth;
  }
}

