export type Status = 'menu' | 'playing' | 'paused' | 'dead' | 'won';

export interface Notice {
  id: number;
  text: string;
  kind: 'info' | 'mission' | 'warn' | 'item';
}

export interface InvWeapon { name: string; slot: number; ammo: string; active: boolean }
export interface InvItem { id: string; name: string; count: number; mission: boolean; cat: string; desc: string }
export interface MissionRow { title: string; objective: string; state: 'done' | 'active' | 'locked' }

export interface HudState {
  health: number;
  stamina: number;
  floorName: string;
  locationName: string;
  weaponName: string;
  ammoText: string;
  ammoLow: boolean;
  reloadHint: boolean;
  missionIdx: number;
  missionTotal: number;
  missionTitle: string;
  objective: string;
  hint: string;
  distanceText: string;
  targetFloor: string;
  routeText: string;
  routeBlocked: string;
  prompt: string;
  holding: string;
  charge: number;
  notices: Notice[];
  subtitle: string;
  danger: number;
  ghost: boolean;
  sandbox: boolean;
  god: boolean;
  flashlight: boolean;
  battery: number;
  countdown: number;
  damage: number;
  scoped: boolean;
  mounted: boolean;
  fireRate: number;
  weapons: InvWeapon[];
  items: InvItem[];
  missions: MissionRow[];
  kills: number;
  deathReason: string;
  fade: number;
  shopAlert: boolean;
  invOpen: boolean;
  consoleOpen: boolean;
}

export const emptyHud = (): HudState => ({
  health: 100, stamina: 100, floorName: '', locationName: '', weaponName: '', ammoText: '', ammoLow: false, reloadHint: false,
  missionIdx: 0, missionTotal: 10, missionTitle: '', objective: '', hint: '', distanceText: '', targetFloor: '', routeText: '',
  routeBlocked: '', prompt: '', holding: '', charge: 0, notices: [], subtitle: '', danger: 0, ghost: false, sandbox: false,
  god: false, flashlight: false, battery: 100, countdown: -1, damage: 0, scoped: false, mounted: false, fireRate: 1,
  weapons: [], items: [], missions: [], kills: 0, deathReason: '', fade: 0, shopAlert: false, invOpen: false, consoleOpen: false,
});
