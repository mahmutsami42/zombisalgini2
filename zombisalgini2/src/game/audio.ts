import * as THREE from 'three';

export type Sfx =
  | 'step_walk' | 'step_sprint' | 'step_crouch' | 'door_open' | 'door_close' | 'door_locked' | 'door_force'
  | 'switch' | 'pickup' | 'pistol' | 'shotgun' | 'pump' | 'rifle' | 'minigun' | 'swing' | 'chain_hit'
  | 'hit_flesh' | 'hit_wall' | 'reload' | 'click' | 'zombie_groan' | 'zombie_growl' | 'zombie_attack' | 'zombie_die'
  | 'zombie_runner' | 'player_hurt' | 'thud' | 'clang' | 'glass' | 'tray' | 'ding' | 'beep' | 'alarm' | 'heal'
  | 'throw' | 'creak' | 'winch' | 'generator_start' | 'breath' | 'scrape';

interface PlayOpts {
  pos?: THREE.Vector3;
  vol?: number;
  rate?: number;
  muffle?: number;
}

interface Loop {
  gain: GainNode;
  nodes: AudioScheduledSourceNode[];
  freqParam?: AudioParam;
  filter?: BiquadFilterNode;
  lv?: number;
  fq?: number;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  noiseBuf: AudioBuffer | null = null;
  volume = 0.8;
  muted = false;
  listenerPos = new THREE.Vector3();
  listenerRight = new THREE.Vector3(1, 0, 0);
  loops: Record<string, Loop> = {};
  private nextClang = 6;
  private time = 0;
  failed = false;

  init(): void {
    if (this.ctx || this.failed) {
      void this.ctx?.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      this.applyVolume();
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.buildLoops();
    } catch {
      this.failed = true;
      this.ctx = null;
    }
  }

  setVolume(v: number, muted: boolean): void {
    this.volume = v;
    this.muted = muted;
    this.applyVolume();
  }
  private applyVolume(): void {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }

  setListener(pos: THREE.Vector3, yaw: number): void {
    this.listenerPos.copy(pos);
    this.listenerRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
  }

  private noiseSrc(loop = false): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = loop;
    if (loop) s.loopStart = Math.random();
    return s;
  }

  private buildLoops(): void {
    const c = this.ctx!;
    const mk = (name: string, build: (g: GainNode) => { nodes: AudioScheduledSourceNode[]; freq?: AudioParam; filter?: BiquadFilterNode }): void => {
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(this.master!);
      const r = build(g);
      this.loops[name] = { gain: g, nodes: r.nodes, freqParam: r.freq, filter: r.filter };
      r.nodes.forEach((n) => n.start());
    };
    // ventilation + hum
    mk('ambient', (g) => {
      const n = this.noiseSrc(true);
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 260;
      n.connect(f);
      f.connect(g);
      const o = c.createOscillator();
      o.frequency.value = 50;
      const og = c.createGain();
      og.gain.value = 0.35;
      o.connect(og);
      og.connect(g);
      const o2 = c.createOscillator();
      o2.frequency.value = 100.4;
      const og2 = c.createGain();
      og2.gain.value = 0.12;
      o2.connect(og2);
      og2.connect(g);
      return { nodes: [n, o, o2] };
    });
    mk('buzz', (g) => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 120;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1800;
      f.Q.value = 6;
      o.connect(f);
      f.connect(g);
      return { nodes: [o] };
    });
    mk('generator', (g) => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 42;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 220;
      o.connect(f);
      f.connect(g);
      const n = this.noiseSrc(true);
      const nf = c.createBiquadFilter();
      nf.type = 'lowpass';
      nf.frequency.value = 400;
      n.connect(nf);
      nf.connect(g);
      return { nodes: [o, n] };
    });
    mk('engine', (g) => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 30;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 300;
      o.connect(f);
      f.connect(g);
      const o2 = c.createOscillator();
      o2.type = 'square';
      o2.frequency.value = 15;
      const og = c.createGain();
      og.gain.value = 0.5;
      o2.connect(og);
      og.connect(f);
      const n = this.noiseSrc(true);
      const nf = c.createBiquadFilter();
      nf.type = 'lowpass';
      nf.frequency.value = 600;
      n.connect(nf);
      nf.connect(g);
      return { nodes: [o, o2, n], freq: o.frequency, filter: f };
    });
    mk('chainsaw', (g) => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 85;
      const lfo = c.createOscillator();
      lfo.frequency.value = 28;
      const lg = c.createGain();
      lg.gain.value = 20;
      lfo.connect(lg);
      lg.connect(o.frequency);
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1400;
      o.connect(f);
      f.connect(g);
      const n = this.noiseSrc(true);
      const nf = c.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 2200;
      n.connect(nf);
      nf.connect(g);
      return { nodes: [o, lfo, n] };
    });
    mk('minigun', (g) => {
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.value = 22;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 500;
      o.connect(f);
      f.connect(g);
      return { nodes: [o], freq: o.frequency };
    });
  }

  setLoop(name: string, level: number, freq?: number): void {
    const l = this.loops[name];
    if (!l || !this.ctx) return;
    if (l.lv === undefined || Math.abs(l.lv - level) > 0.004) {
      l.lv = level;
      l.gain.gain.setTargetAtTime(Math.max(0, level), this.ctx.currentTime, 0.12);
    }
    if (freq !== undefined && (l.fq === undefined || Math.abs(l.fq - freq) > 0.8)) {
      l.fq = freq;
      if (l.freqParam) l.freqParam.setTargetAtTime(freq, this.ctx.currentTime, 0.2);
      if (l.filter) l.filter.frequency.setTargetAtTime(200 + freq * 6, this.ctx.currentTime, 0.2);
    }
  }

  /** Called every frame: random ambient events. */
  update(dt: number, onClang?: () => void): void {
    this.time += dt;
    if (!this.ctx) return;
    this.nextClang -= dt;
    if (this.nextClang <= 0) {
      this.nextClang = 14 + Math.random() * 25;
      this.play(Math.random() < 0.5 ? 'clang' : 'scrape', { vol: 0.25, muffle: 0.7 });
      onClang?.();
    }
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, dest: AudioNode, delay = 0): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  private burst(dur: number, vol: number, ftype: BiquadFilterType, freq: number, q: number, dest: AudioNode, delay = 0, f1?: number): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const s = this.noiseSrc();
    const f = c.createBiquadFilter();
    f.type = ftype;
    f.frequency.setValueAtTime(freq, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(dest);
    s.start(t, Math.random() * 1.5, dur + 0.05);
  }

  play(name: Sfx, o: PlayOpts = {}): void {
    if (!this.ctx || !this.master || this.muted) return;
    const c = this.ctx;
    let vol = o.vol ?? 1;
    let pan = 0;
    let muffle = o.muffle ?? 0;
    if (o.pos) {
      const dx = o.pos.x - this.listenerPos.x, dy = o.pos.y - this.listenerPos.y, dz = o.pos.z - this.listenerPos.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      vol *= 1 / (1 + d * 0.22);
      if (d > 45) return;
      pan = d > 0.1 ? Math.max(-1, Math.min(1, (dx * this.listenerRight.x + dz * this.listenerRight.z) / d)) : 0;
      muffle = Math.max(muffle, Math.min(0.9, d / 60));
    }
    if (vol < 0.01) return;
    const out = c.createGain();
    out.gain.value = vol;
    let dest: AudioNode = out;
    const chain: AudioNode[] = [];
    if (muffle > 0.05) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6000 * (1 - muffle) + 350;
      lp.connect(out);
      dest = lp;
      chain.push(lp);
    }
    const sp = c.createStereoPanner();
    sp.pan.value = pan;
    out.connect(sp);
    sp.connect(this.master);
    const r = o.rate ?? 1;
    const d = dest;
    switch (name) {
      case 'step_walk': this.burst(0.09, 0.35, 'lowpass', 700 * r, 1, d); break;
      case 'step_sprint': this.burst(0.08, 0.55, 'lowpass', 1100 * r, 1, d); this.tone('sine', 90, 50, 0.1, 0.3, d); break;
      case 'step_crouch': this.burst(0.07, 0.15, 'lowpass', 450 * r, 1, d); break;
      case 'door_open': this.burst(0.5, 0.25, 'bandpass', 300, 3, d, 0, 700); this.tone('sawtooth', 160, 240, 0.4, 0.05, d); break;
      case 'door_close': this.burst(0.15, 0.7, 'lowpass', 500, 1, d); this.tone('sine', 120, 50, 0.2, 0.5, d); break;
      case 'door_locked': this.tone('square', 220, 200, 0.06, 0.2, d); this.tone('square', 180, 160, 0.06, 0.2, d, 0.09); break;
      case 'door_force': this.burst(0.2, 0.9, 'lowpass', 400, 2, d); this.tone('sine', 90, 40, 0.3, 0.7, d); break;
      case 'switch': this.tone('square', 900, 400, 0.05, 0.2, d); this.burst(0.06, 0.4, 'highpass', 2000, 1, d); break;
      case 'pickup': this.tone('sine', 520, 780, 0.12, 0.25, d); break;
      case 'pistol': this.burst(0.18, 1.0, 'lowpass', 5000, 1, d, 0, 400); this.tone('sine', 220, 50, 0.16, 0.8, d); break;
      case 'shotgun': this.burst(0.4, 1.4, 'lowpass', 4000, 1, d, 0, 200); this.tone('sine', 150, 35, 0.35, 1.0, d); break;
      case 'pump': this.burst(0.06, 0.5, 'bandpass', 1500, 4, d); this.burst(0.06, 0.5, 'bandpass', 1100, 4, d, 0.14); break;
      case 'rifle': this.burst(0.5, 1.5, 'lowpass', 6000, 1, d, 0, 250); this.tone('sine', 300, 40, 0.4, 1.0, d); break;
      case 'minigun': this.burst(0.07, 0.9, 'lowpass', 4500, 1, d, 0, 500); this.tone('sine', 180, 60, 0.06, 0.6, d); break;
      case 'swing': this.burst(0.2, 0.3, 'bandpass', 900, 1, d, 0, 300); break;
      case 'chain_hit': this.burst(0.12, 0.5, 'bandpass', 2500, 2, d); break;
      case 'hit_flesh': this.burst(0.14, 0.9, 'lowpass', 900, 1, d); this.tone('sine', 120, 50, 0.12, 0.6, d); break;
      case 'hit_wall': this.burst(0.08, 0.5, 'highpass', 1800, 1, d); break;
      case 'reload': this.burst(0.05, 0.5, 'bandpass', 2000, 5, d); this.burst(0.05, 0.5, 'bandpass', 1400, 5, d, 0.35); this.tone('square', 300, 200, 0.04, 0.2, d, 0.6); break;
      case 'click': this.tone('square', 1200, 800, 0.03, 0.25, d); break;
      case 'zombie_groan': this.tone('sawtooth', 95 * r, 55 * r, 1.1, 0.22, d); this.tone('sawtooth', 142 * r, 80 * r, 1.0, 0.1, d); this.burst(1.0, 0.1, 'bandpass', 500, 3, d); break;
      case 'zombie_growl': this.tone('sawtooth', 130 * r, 70 * r, 0.7, 0.3, d); this.burst(0.7, 0.2, 'bandpass', 800, 2, d, 0, 300); break;
      case 'zombie_runner': this.tone('sawtooth', 210 * r, 110 * r, 0.6, 0.28, d); this.burst(0.5, 0.2, 'bandpass', 1500, 3, d, 0, 500); break;
      case 'zombie_attack': this.tone('sawtooth', 180, 60, 0.35, 0.4, d); this.burst(0.3, 0.3, 'bandpass', 1000, 2, d); break;
      case 'zombie_die': this.tone('sawtooth', 140, 30, 1.0, 0.35, d); this.burst(0.2, 0.4, 'lowpass', 300, 1, d, 0.5); break;
      case 'player_hurt': this.tone('sawtooth', 160, 80, 0.25, 0.4, d); this.burst(0.15, 0.7, 'lowpass', 600, 1, d); break;
      case 'thud': this.burst(0.15, 0.8 * r, 'lowpass', 300, 1, d); this.tone('sine', 90, 40, 0.18, 0.6, d); break;
      case 'clang': this.tone('triangle', 700 * r, 690 * r, 1.4, 0.5, d); this.tone('triangle', 1130 * r, 1120 * r, 1.0, 0.25, d); this.burst(0.05, 0.5, 'highpass', 3000, 1, d); break;
      case 'scrape': this.burst(1.0, 0.25, 'bandpass', 1200, 6, d, 0, 400); break;
      case 'glass': this.burst(0.5, 0.7, 'highpass', 3500, 1, d); this.tone('triangle', 2400, 1800, 0.3, 0.2, d); break;
      case 'tray': this.tone('triangle', 900, 600, 0.5, 0.35, d); this.burst(0.2, 0.5, 'highpass', 2500, 1, d); break;
      case 'ding': this.tone('sine', 1320, 1320, 0.8, 0.4, d); this.tone('sine', 990, 990, 0.9, 0.3, d, 0.25); break;
      case 'beep': this.tone('square', 1000, 1000, 0.12, 0.22, d); break;
      case 'alarm': this.tone('sawtooth', 600, 900, 0.6, 0.3, d); this.tone('sawtooth', 600, 900, 0.6, 0.3, d, 0.65); break;
      case 'heal': this.tone('sine', 400, 700, 0.5, 0.3, d); this.tone('sine', 600, 900, 0.5, 0.2, d, 0.15); break;
      case 'throw': this.burst(0.15, 0.3, 'bandpass', 600, 1, d, 0, 250); break;
      case 'creak': this.tone('sawtooth', 110, 190, 0.8, 0.12, d); this.burst(0.8, 0.12, 'bandpass', 600, 8, d, 0, 1200); break;
      case 'winch': this.tone('sawtooth', 60, 70, 3.0, 0.3, d); this.burst(3.0, 0.3, 'bandpass', 900, 5, d, 0, 500); break;
      case 'generator_start': this.tone('sawtooth', 20, 70, 2.2, 0.6, d); this.burst(2.2, 0.5, 'lowpass', 150, 1, d, 0, 700); break;
      case 'breath': this.burst(0.7, 0.18, 'bandpass', 900, 1, d, 0, 500); break;
    }
    void chain;
  }
}
