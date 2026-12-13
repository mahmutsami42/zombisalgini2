import * as THREE from 'three';
import type { Game } from './game';
import type { MissionRow } from './hud';

export interface MissionDef {
  title: string;
  objective: string;
  hint: string;
  done(g: Game): boolean;
  target(g: Game): THREE.Vector3 | null;
  done_msg: string;
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

export function buildMissions(): MissionDef[] {
  return [
    {
      title: 'Güvenliğe Ulaş',
      objective: 'Demir çubuğu al ve güvenlik odasına ulaş',
      hint: 'Resepsiyon masasını ara. Koridorun sonundaki güvenlik kapısına git.',
      done: (g) => g.flags.bar && g.nearDoor('d_1_Güvenlik Odası', 3.6),
      target: (g) => (g.flags.bar ? g.doorFront('d_1_Güvenlik Odası') : g.itemPos('bar')),
      done_msg: 'Güvenlik odasının kapısına ulaştın — kapı kilitli.',
    },
    {
      title: 'ÇITIR’ı Ara',
      objective: 'Kantindeki ÇITIR Fastfood’da personel anahtarını bul',
      hint: 'Dikkat: içeride hırsız kılıklı enfekteler var. Gürültü yapma.',
      done: (g) => g.has('staffKey'),
      target: (g) => g.itemPos('staffKey') ?? g.anchors.shopCenter ?? null,
      done_msg: 'Personel anahtarını buldun.',
    },
    {
      title: 'Güvenlik Odasını Aç',
      objective: 'Güvenlik odasındaki harita, erişim kartı ve tabancayı al',
      hint: 'Personel anahtarı ile kapıyı aç.',
      done: (g) => g.has('map') && g.has('accessCard') && g.inv.weapons.has('pistol'),
      target: (g) => {
        const d = g.doorById('d_1_Güvenlik Odası');
        if (d && d.lock) return g.doorFront('d_1_Güvenlik Odası');
        return g.itemPos('accessCard') ?? g.itemPos('map') ?? g.itemPos('pistol');
      },
      done_msg: 'Harita, erişim kartı ve tabanca sende.',
    },
    {
      title: 'Acil Elektriği Geri Getir',
      objective: 'Acil elektrik panosunu çalıştır',
      hint: 'Elektrik odasının kapısı erişim kartıyla açılır.',
      done: (g) => g.power.em,
      target: (g) => {
        const d = g.doorById('d_1_Elektrik Odası');
        if (d && d.lock) return g.doorFront('d_1_Elektrik Odası');
        return g.anchors.elecPanel;
      },
      done_msg: 'Acil devreler devrede! Merdiven kapılarının kilidi açıldı.',
    },
    {
      title: 'Hasta Katını Ara',
      objective: '2. katta Karantina Erişim Kartını bul',
      hint: 'Yoğun Bakım ünitesini ara. Silah dolabı Güvenlik Deposu’nda (Erişim Kartı).',
      done: (g) => g.has('quarCard'),
      target: (g) => g.itemPos('quarCard'),
      done_msg: 'Karantina Erişim Kartı bulundu.',
    },
    {
      title: 'Jeneratör Malzemelerini Bul',
      objective: 'Jeneratör yakıtı ve büyük sigortayı bul',
      hint: 'Yakıt arşiv/depo bölümünde, sigorta tıbbi teknik dolapta olabilir.',
      done: (g) => (g.has('fuel') || g.flags.genFuel) && (g.has('fuse') || g.flags.genFuse),
      target: (g) => ((g.has('fuel') || g.flags.genFuel) ? g.itemPos('fuse') : g.itemPos('fuel')),
      done_msg: 'Jeneratör malzemeleri tamam.',
    },
    {
      title: 'Bodrum Jeneratörünü Çalıştır',
      objective: 'Bodrumda jeneratöre yakıt ve sigortayı tak, çalıştır',
      hint: 'Jeneratör gürültüsü zombileri çeker. Hazırlıklı ol.',
      done: (g) => g.flags.genOn,
      target: (g) => g.anchors.genPanel,
      done_msg: 'Jeneratör çalışıyor! Asansör ve metro sistemleri aktif.',
    },
    {
      title: 'Karantina Anahtarını Bul',
      objective: '3. kat karantina bölgesinden tren anahtarı ve aküsünü al',
      hint: 'Karantina kapısı Karantina Erişim Kartı ister. Ağır zombilere dikkat.',
      done: (g) => (g.has('trainKey')) && (g.has('trainBattery') || g.flags.battery),
      target: (g) => (g.has('trainKey') ? g.itemPos('trainBattery') : g.itemPos('trainKey')),
      done_msg: 'Tren anahtarı ve aküsü sende.',
    },
    {
      title: 'Metro Yolunu Hazırla',
      objective: 'Aküyü tak, vinçle enkazı kaldır, tren farlarını yak',
      hint: 'Bodrumdaki metro kapısı jeneratör gücüyle açılır.',
      done: (g) => g.flags.battery && g.flags.winched && g.flags.headlights,
      target: (g) => (!g.flags.battery ? g.anchors.trainBattery : !g.flags.winched ? g.anchors.winch : g.anchors.headSwitch),
      done_msg: 'Yol açık, tren hazır.',
    },
    {
      title: 'Treni Çalıştır ve Dayan',
      objective: 'Anahtarla marş kolunu çek, tren kalkana kadar hayatta kal',
      hint: 'Mini top peronda — sınırlı mühimmat.',
      done: (g) => g.status === 'won',
      target: (g) => (g.flags.trainStarted ? g.anchors.trainBoard : g.anchors.starter),
      done_msg: 'KAÇTIN!',
    },
  ];
}

export class Missions {
  defs = buildMissions();
  index = 0;
  completed: boolean[] = new Array(10).fill(false);
  private check = 0;

  constructor(private g: Game) {}

  get current(): MissionDef | null {
    return this.index < this.defs.length ? this.defs[this.index] : null;
  }

  announce(): void {
    const m = this.current;
    if (!m) return;
    this.g.notify(`GÖREV ${this.index + 1}/10 — ${m.title}`, 'mission');
    this.g.subtitle(m.hint, 6);
  }

  update(dt: number): void {
    this.check -= dt;
    if (this.check > 0) return;
    this.check = 0.25;
    const m = this.current;
    if (!m || this.g.mode !== 'story') return;
    if (this.index < 9 && m.done(this.g)) {
      this.completed[this.index] = true;
      this.g.notify(m.done_msg, 'mission');
      this.g.audio.play('ding', { vol: 0.5 });
      this.index++;
      this.g.later(1.6, () => this.announce());
    }
  }

  completeFinal(): void {
    this.completed[9] = true;
    this.index = 10;
  }

  rows(): MissionRow[] {
    return this.defs.map((d, i) => ({
      title: d.title,
      objective: d.objective,
      state: this.completed[i] ? 'done' : i === this.index ? 'active' : 'locked',
    }));
  }
}

export { V as v3 };
