import * as THREE from 'three';
import type { Game } from './game';
import { WEAPONS, WeaponId } from './weapons';
import { NO_GROUND } from './world';
import { clamp } from './util';
import type { ZType } from './zombies';

const HELP = [
  'Komutlar:',
  '  help                      — bu listeyi gösterir',
  '  fly / noclip              — hayalet modu (duvarlardan geçersin; WASD, Boşluk ↑, Ctrl ↓)',
  '  god                       — ölümsüzlük aç/kapat',
  '  heal                      — canı ve dayanıklılığı doldurur',
  '  ammo                      — tüm mühimmatı ve yakıtı doldurur',
  '  spawn zombie [runner|heavy|crawler|patient]',
  '  spawn weapon <bar|axe|pistol|shotgun|sniper|chainsaw|minigun>',
  '  floor <b|1|2|3|roof>      — kata ışınlan',
  '  timescale <0.1–3>         — oyun hızı (ör. 0.5, 1)',
  '  firerate <0.1–8>          — Atış Hızı Çarpanı',
  '  unlock                    — tüm kapıların kilidini açar',
  '  power                     — acil elektrik + jeneratörü açar',
  '  kill                      — tüm zombileri öldürür',
];

export function runCommand(g: Game, text: string): string[] {
  const raw = text.trim();
  if (!raw) return [];
  if (g.mode !== 'sandbox') return ['Hile komutları yalnızca Sandbox modunda kullanılabilir.'];
  const t = raw.toLowerCase().split(/\s+/);
  const cmd = t[0];
  const p = g.player;
  switch (cmd) {
    case 'help':
    case 'yardım':
    case 'yardim':
      return HELP;
    case 'fly':
    case 'noclip':
      return [g.setGhost(!p.ghost)];
    case 'god':
      p.god = !p.god;
      return [p.god ? 'Ölümsüzlük açık.' : 'Ölümsüzlük kapalı.'];
    case 'heal':
      p.health = 100;
      p.stamina = 100;
      g.battery = 100;
      return ['Can, dayanıklılık ve fener şarjı dolduruldu.'];
    case 'ammo':
      g.inv.items.ammo_pistol = Math.max(g.inv.items.ammo_pistol, 60);
      g.inv.items.ammo_shell = Math.max(g.inv.items.ammo_shell, 30);
      g.inv.items.ammo_rifle = Math.max(g.inv.items.ammo_rifle, 20);
      g.inv.items.ammo_minigun = Math.max(g.inv.items.ammo_minigun, 400);
      g.inv.fuelSaw = 100;
      return ['Mühimmat ve testere yakıtı dolduruldu.'];
    case 'spawn': {
      if (t[1] === 'zombie') {
        const kinds: Record<string, ZType> = { normal: 'patient', patient: 'patient', hasta: 'patient', runner: 'runner', hizli: 'runner', hızlı: 'runner', heavy: 'heavy', agir: 'heavy', ağır: 'heavy', crawler: 'crawler', surunen: 'crawler', sürünen: 'crawler' };
        const type = t[2] ? kinds[t[2]] : 'patient';
        if (!type) return [`Bilinmeyen zombi türü: “${t[2]}”. Seçenekler: runner, heavy, crawler, patient.`];
        const eye = g.camera.position.clone();
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(g.camera.quaternion);
        fwd.y = 0;
        fwd.normalize();
        const hit = g.world.raycast(eye, fwd, 7, { props: true });
        const dist = hit ? Math.max(1.2, hit.dist - 0.9) : 6;
        const pos = eye.clone().addScaledVector(fwd, dist);
        const gy = g.world.groundAt(pos.x, pos.z, p.pos.y, 1.2);
        pos.y = gy > NO_GROUND ? gy : p.pos.y;
        const z = g.spawnZombie(type, pos);
        if (!z) return ['Zombi sınırına ulaşıldı (64). Önce “kill” komutunu kullan.'];
        z.yaw = Math.atan2(p.pos.x - pos.x, p.pos.z - pos.z);
        z.enterChase(g);
        return [`Zombi oluşturuldu: ${z.def.name}.`];
      }
      if (t[1] === 'weapon') {
        const map: Record<string, WeaponId> = { bar: 'bar', demir: 'bar', axe: 'axe', balta: 'axe', pistol: 'pistol', tabanca: 'pistol', shotgun: 'shotgun', pompali: 'shotgun', pompalı: 'shotgun', sniper: 'sniper', rifle: 'sniper', chainsaw: 'chainsaw', testere: 'chainsaw', minigun: 'minigun' };
        const id = t[2] ? map[t[2]] : undefined;
        if (!id) return ['Kullanım: spawn weapon <bar|axe|pistol|shotgun|sniper|chainsaw|minigun>'];
        const def = WEAPONS[id];
        if (id === 'minigun') {
          g.inv.weapons.add('minigun');
          g.inv.items.ammo_minigun = Math.max(g.inv.items.ammo_minigun, 400);
          g.combat.cur = null;
          g.combat.select('minigun');
          return ['Mini top verildi (7. yuva; seçmek için komutu tekrarla).'];
        }
        if (!g.inv.weapons.has(id)) g.giveWeapon(id);
        else g.combat.select(id);
        if (def.ammo === 'pistol') g.inv.items.ammo_pistol += 24;
        if (def.ammo === 'shell') g.inv.items.ammo_shell += 16;
        if (def.ammo === 'rifle') g.inv.items.ammo_rifle += 10;
        g.inv.fuelSaw = 100;
        return [`${def.name} verildi ve mühimmat eklendi.`];
      }
      return ['Kullanım: spawn zombie [tür]  veya  spawn weapon <silah>'];
    }
    case 'floor':
    case 'kat': {
      const a = t[1];
      const map: Record<string, number> = { b: 0, '0': 0, bodrum: 0, '1': 1, zemin: 1, '2': 2, '3': 3, '4': 4, roof: 4, cati: 4, çatı: 4 };
      if (a === undefined || map[a] === undefined) return ['Kullanım: floor <b|1|2|3|roof>'];
      g.teleportFloor(map[a]);
      return [`Işınlandın: ${['Bodrum', 'Zemin Kat', '2. Kat', '3. Kat', 'Çatı'][map[a]]}.`];
    }
    case 'timescale': {
      const v = parseFloat(t[1]);
      if (!isFinite(v)) return ['Kullanım: timescale <0.1–3>  (ör. timescale 0.5)'];
      g.timeScale = clamp(v, 0.1, 3);
      return [`Oyun hızı: ×${g.timeScale}`];
    }
    case 'firerate': {
      const v = parseFloat(t[1]);
      if (!isFinite(v)) return ['Kullanım: firerate <0.1–8>  (ör. firerate 1.0)'];
      g.setSettings({ ...g.settings, fireRate: clamp(v, 0.1, 8) });
      return [`Atış Hızı Çarpanı: ×${g.fireRateMult().toFixed(2)}`];
    }
    case 'unlock':
      for (const d of g.level.doors) d.setLock(null);
      return ['Tüm kapıların kilidi açıldı.'];
    case 'power':
      g.power.em = true;
      g.power.gen = true;
      g.flags.genOn = true;
      g.setSettings({ ...g.settings });
      for (const d of g.level.doors) d.setLock(null);
      return ['Acil elektrik ve jeneratör açıldı.'];
    case 'kill': {
      let n = 0;
      for (const z of g.zombies) if (!z.dead) { z.damage(99999, new THREE.Vector3(0, 0, 1), false, g); n++; }
      return [`${n} zombi öldürüldü.`];
    }
    default:
      return [`Bilinmeyen komut: “${raw}”. Komutları görmek için “help” yaz.`];
  }
}
