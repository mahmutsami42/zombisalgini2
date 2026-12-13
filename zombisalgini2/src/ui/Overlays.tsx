import { useEffect, useRef, useState } from "react";
import type { HudState } from "../game/hud";
import type { Settings } from "../game/settings";

// ------------------------------------------------------------------ small controls
function Slider(props: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="block">
      <div className="flex justify-between text-sm text-zinc-300">
        <span>{props.label}</span>
        <span className="font-mono text-amber-300">{props.fmt ? props.fmt(props.value) : props.value}</span>
      </div>
      <input
        type="range"
        className="w-full accent-amber-500"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}
function Toggle(props: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => props.onChange(!props.value)}
      className="flex w-full items-center justify-between rounded border border-zinc-700 bg-zinc-900/70 px-3 py-2 text-sm text-zinc-200 hover:border-amber-500"
    >
      <span>{props.label}</span>
      <span className={props.value ? "font-bold text-emerald-400" : "text-zinc-500"}>{props.value ? "AÇIK" : "KAPALI"}</span>
    </button>
  );
}

export function MenuButton(props: { children: React.ReactNode; onClick: () => void; primary?: boolean; small?: boolean }) {
  return (
    <button
      onClick={props.onClick}
      className={`w-full rounded border px-6 text-left font-semibold uppercase tracking-widest transition ${props.small ? "py-2 text-sm" : "py-3 text-lg"} ${
        props.primary
          ? "border-amber-500 bg-amber-600/20 text-amber-200 hover:bg-amber-500/30"
          : "border-zinc-700 bg-zinc-900/60 text-zinc-200 hover:border-amber-500 hover:text-amber-200"
      }`}
    >
      {props.children}
    </button>
  );
}

// ------------------------------------------------------------------ settings
export function SettingsPanel(props: { settings: Settings; sandbox: boolean; onChange: (s: Settings) => void; onClose: () => void }) {
  const s = props.settings;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => props.onChange({ ...s, [k]: v });
  const frMin = props.sandbox ? 0.2 : 0.5;
  const frMax = props.sandbox ? 5 : 1.5;
  return (
    <div className="max-h-[90vh] w-[min(560px,92vw)] overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-950/95 p-6 shadow-2xl">
      <h2 className="mb-4 text-2xl font-bold tracking-widest text-amber-300">AYARLAR</h2>
      <div className="space-y-4">
        <Slider label="Fare Hassasiyeti" value={s.sensitivity} min={0.2} max={3} step={0.05} onChange={(v) => set("sensitivity", v)} fmt={(v) => v.toFixed(2)} />
        <Toggle label="Y Eksenini Ters Çevir" value={s.invertY} onChange={(v) => set("invertY", v)} />
        <Slider label="Görüş Alanı (FOV)" value={s.fov} min={60} max={105} step={1} onChange={(v) => set("fov", v)} fmt={(v) => `${v}°`} />
        <Slider label="Ana Ses" value={s.volume} min={0} max={1} step={0.01} onChange={(v) => set("volume", v)} fmt={(v) => `${Math.round(v * 100)}%`} />
        <Toggle label="Sesi Kapat (Sessiz)" value={s.muted} onChange={(v) => set("muted", v)} />
        <Slider label="Parlaklık" value={s.brightness} min={0.6} max={2} step={0.05} onChange={(v) => set("brightness", v)} fmt={(v) => v.toFixed(2)} />
        <div>
          <div className="mb-1 text-sm text-zinc-300">Grafik Kalitesi</div>
          <div className="grid grid-cols-3 gap-2">
            {(["low", "medium", "high"] as const).map((q) => (
              <button
                key={q}
                onClick={() => set("quality", q)}
                className={`rounded border px-3 py-2 text-sm ${s.quality === q ? "border-amber-500 bg-amber-600/25 text-amber-200" : "border-zinc-700 text-zinc-300 hover:border-zinc-500"}`}
              >
                {q === "low" ? "Düşük" : q === "medium" ? "Orta" : "Yüksek"}
              </button>
            ))}
          </div>
        </div>
        <Toggle label="Ekran Efektleri (parlama, vinyet, tane)" value={s.effects} onChange={(v) => set("effects", v)} />
        <Slider
          label={`Atış Hızı Çarpanı ${props.sandbox ? "(Sandbox: geniş aralık)" : "(Hikâye: 0.5–1.5)"}`}
          value={Math.min(frMax, Math.max(frMin, s.fireRate))}
          min={frMin}
          max={frMax}
          step={0.05}
          onChange={(v) => set("fireRate", v)}
          fmt={(v) => `×${v.toFixed(2)}`}
        />
        <Slider label="Kan ve Darbe Efekti Yoğunluğu" value={s.blood} min={0} max={1} step={0.05} onChange={(v) => set("blood", v)} fmt={(v) => (v === 0 ? "Kapalı" : `${Math.round(v * 100)}%`)} />
      </div>
      <div className="mt-6">
        <MenuButton small primary onClick={props.onClose}>
          Geri
        </MenuButton>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ controls
const CONTROLS: [string, string][] = [
  ["W A S D", "Hareket"],
  ["Fare", "Etrafa bak"],
  ["Shift", "Koş (dayanıklılık harcar)"],
  ["Ctrl / C", "Eğil"],
  ["Boşluk", "Zıpla"],
  ["E", "Etkileş / Al / Aç / Kullan / Bırak"],
  ["Sol Tık", "Ateş / Saldır — nesne tutarken basılı tut: fırlatma gücü"],
  ["Sağ Tık", "Nişancı tüfeğinde dürbün"],
  ["F", "Fener aç/kapat"],
  ["R", "Şarjör doldur"],
  ["Q", "Hızlı yakın dövüş"],
  ["1 – 6", "Silah seç (Demir çubuk, Balta, Tabanca, Pompalı, Nişancı, Testere)"],
  ["Fare Tekerleği", "Silah değiştir"],
  ["H / J / K / B", "İlk yardım / İlaç / Yiyecek-Su / Fener pili"],
  ["Tab", "Envanter ve görev geçmişi"],
  ["Esc", "Duraklat menüsü"],
  ["F1", "Geliştirici konsolu (yalnızca Sandbox)"],
];
export function ControlsPanel(props: { onClose: () => void }) {
  return (
    <div className="max-h-[90vh] w-[min(620px,92vw)] overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-950/95 p-6 shadow-2xl">
      <h2 className="mb-4 text-2xl font-bold tracking-widest text-amber-300">KONTROLLER</h2>
      <div className="divide-y divide-zinc-800 text-sm">
        {CONTROLS.map(([k, v]) => (
          <div key={k} className="flex gap-4 py-2">
            <span className="w-36 shrink-0 font-mono font-bold text-amber-300">{k}</span>
            <span className="text-zinc-300">{v}</span>
          </div>
        ))}
      </div>
      <div className="mt-6">
        <MenuButton small primary onClick={props.onClose}>
          Geri
        </MenuButton>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ HUD
function Bar(props: { label: string; value: number; color: string }) {
  return (
    <div className="w-56">
      <div className="mb-0.5 flex justify-between text-[11px] uppercase tracking-widest text-zinc-300">
        <span>{props.label}</span>
        <span className="font-mono">{props.value}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-sm border border-black/60 bg-black/50">
        <div className={`h-full ${props.color} transition-[width] duration-100`} style={{ width: `${props.value}%` }} />
      </div>
    </div>
  );
}

export function Hud({ hud }: { hud: HudState }) {
  const kindColor: Record<string, string> = {
    info: "border-zinc-500 text-zinc-100",
    mission: "border-amber-400 text-amber-200",
    warn: "border-red-500 text-red-200",
    item: "border-emerald-500 text-emerald-200",
  };
  return (
    <div className="pointer-events-none absolute inset-0 select-none text-white">
      {/* damage + danger overlays */}
      <div className="absolute inset-0" style={{ boxShadow: `inset 0 0 ${120 + hud.damage * 120}px rgba(190,0,0,${hud.damage * 0.85})` }} />
      {hud.danger > 0.12 && (
        <div className="absolute inset-0 animate-pulse" style={{ boxShadow: `inset 0 0 160px rgba(120,0,0,${hud.danger * 0.45})` }} />
      )}
      {hud.scoped && (
        <div className="absolute inset-0" style={{ background: "radial-gradient(circle at center, transparent 0, transparent 27vmin, #000 27.6vmin)" }}>
          <div className="absolute left-1/2 top-0 h-full w-px bg-black/70" />
          <div className="absolute left-0 top-1/2 h-px w-full bg-black/70" />
        </div>
      )}
      {hud.fade > 0 && <div className="absolute inset-0 bg-white" style={{ opacity: hud.fade }} />}

      {/* top-left location */}
      <div className="absolute left-4 top-4 rounded border-l-2 border-amber-500 bg-black/45 px-3 py-1.5 text-sm">
        <div className="text-[11px] uppercase tracking-widest text-zinc-400">Konum</div>
        <div className="font-semibold">{hud.floorName}</div>
        <div className="text-zinc-300">{hud.locationName}</div>
      </div>

      {/* top-right mission */}
      {!hud.sandbox && hud.missionIdx > 0 && (
        <div className="absolute right-4 top-4 w-72 rounded border border-amber-600/60 bg-black/55 p-3 shadow-lg">
          <div className="text-[11px] font-bold uppercase tracking-[0.25em] text-amber-400">
            GÖREV {hud.missionIdx}/{hud.missionTotal}
          </div>
          <div className="mt-0.5 text-sm font-semibold leading-snug text-white">{hud.objective}</div>
          {hud.routeBlocked ? (
            <div className="mt-1.5 text-xs font-semibold text-red-400">Rota kapalı: {hud.routeBlocked}</div>
          ) : (
            <div className="mt-1.5 space-y-0.5 text-xs text-zinc-300">
              {hud.distanceText && <div>Hedef: <span className="font-mono font-bold text-amber-300">{hud.distanceText}</span></div>}
              {hud.targetFloor && <div>Hedef kat: <span className="font-semibold text-white">{hud.targetFloor}</span></div>}
              {hud.routeText && <div>Rota: <span className="font-semibold text-white">{hud.routeText}</span></div>}
            </div>
          )}
        </div>
      )}
      {hud.sandbox && (
        <div className="absolute right-4 top-4 rounded border border-fuchsia-500/70 bg-black/55 px-3 py-2 text-xs">
          <div className="font-bold tracking-widest text-fuchsia-300">SANDBOX</div>
          <div className="text-zinc-300">F1: konsol · Atış hızı ×{hud.fireRate.toFixed(2)}</div>
          {hud.god && <div className="font-bold text-emerald-300">ÖLÜMSÜZLÜK</div>}
        </div>
      )}
      {hud.ghost && (
        <div className="absolute left-1/2 top-4 -translate-x-1/2 rounded border border-fuchsia-400 bg-fuchsia-950/70 px-4 py-1.5 text-sm font-bold tracking-widest text-fuchsia-200">
          SANDBOX / HAYALET MODU
        </div>
      )}

      {/* notifications */}
      <div className="absolute left-1/2 top-16 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {hud.notices.map((n) => (
          <div key={n.id} className={`rounded border-l-4 bg-black/65 px-4 py-1.5 text-sm shadow ${kindColor[n.kind]}`}>
            {n.text}
          </div>
        ))}
      </div>

      {/* crosshair */}
      {!hud.scoped && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="h-1.5 w-1.5 rounded-full bg-white/80 shadow-[0_0_4px_#000]" />
        </div>
      )}

      {/* prompt */}
      {hud.prompt && (
        <div className="absolute left-1/2 top-[56%] -translate-x-1/2 rounded border border-amber-500/70 bg-black/70 px-4 py-1.5 text-sm font-semibold text-amber-200">
          {hud.prompt}
        </div>
      )}
      {hud.holding && (
        <div className="absolute left-1/2 top-[62%] -translate-x-1/2 text-center text-xs text-zinc-200">
          <div>Tutulan: <b>{hud.holding}</b> — Sol tık basılı tut: fırlat · E: bırak</div>
          <div className="mx-auto mt-1 h-1.5 w-40 overflow-hidden rounded bg-black/60">
            <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, hud.charge * 100)}%` }} />
          </div>
        </div>
      )}

      {/* countdown */}
      {hud.countdown >= 0 && (
        <div className="absolute left-1/2 top-24 -translate-x-1/2 text-center">
          <div className="text-xs font-bold uppercase tracking-[0.4em] text-red-300">Tren kalkışına</div>
          <div className="font-mono text-7xl font-black text-red-500 drop-shadow-[0_0_12px_rgba(255,0,0,0.6)]">{Math.ceil(hud.countdown)}</div>
        </div>
      )}
      {hud.danger > 0.25 && <div className="absolute bottom-40 left-1/2 -translate-x-1/2 animate-pulse text-sm font-bold tracking-[0.4em] text-red-500">TEHLİKE</div>}

      {/* subtitle */}
      {hud.subtitle && (
        <div className="absolute bottom-24 left-1/2 w-[min(760px,90vw)] -translate-x-1/2 rounded bg-black/70 px-4 py-2 text-center text-sm text-zinc-100">{hud.subtitle}</div>
      )}

      {/* bottom-left vitals */}
      <div className="absolute bottom-4 left-4 space-y-2 rounded bg-black/45 p-3">
        <Bar label="Can" value={hud.health} color={hud.health < 30 ? "bg-red-600" : "bg-red-500"} />
        <Bar label="Dayanıklılık" value={hud.stamina} color="bg-sky-400" />
        <div className="text-xs text-zinc-300">
          Fener: <span className={hud.flashlight ? "text-amber-300" : "text-zinc-500"}>{hud.flashlight ? "AÇIK" : "KAPALI"}</span> · Pil %{hud.battery}
        </div>
      </div>

      {/* bottom-right weapon */}
      <div className="absolute bottom-4 right-4 min-w-[210px] rounded bg-black/55 p-3 text-right">
        <div className="text-[11px] uppercase tracking-widest text-zinc-400">{hud.mounted ? "Monte Silah" : "Silah"}</div>
        <div className="text-base font-semibold">{hud.weaponName}</div>
        <div className={`font-mono text-2xl font-bold ${hud.ammoLow ? "text-red-400" : "text-amber-300"}`}>{hud.ammoText}</div>
        {hud.reloadHint && <div className="animate-pulse text-xs font-bold text-red-300">R — Şarjörü doldur</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ inventory
export function Inventory({ hud }: { hud: HudState }) {
  const missionItems = hud.items.filter((i) => i.mission);
  const loot = hud.items.filter((i) => !i.mission);
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/55 p-4">
      <div className="max-h-[88vh] w-[min(1000px,96vw)] overflow-y-auto rounded-lg border border-zinc-600 bg-zinc-950/95 p-5 text-zinc-100 shadow-2xl">
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-2xl font-bold tracking-widest text-amber-300">ENVANTER</h2>
          <span className="text-xs text-zinc-400">Tab: kapat · H İlk yardım · J İlaç · K Yiyecek/Su · B Pil</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <section>
            <h3 className="mb-1 text-sm font-bold uppercase tracking-widest text-zinc-400">Silahlar</h3>
            {hud.weapons.length === 0 && <div className="text-sm text-zinc-500">Henüz silahın yok.</div>}
            {hud.weapons.map((w) => (
              <div key={w.slot} className={`mb-1 flex justify-between rounded border px-3 py-1.5 text-sm ${w.active ? "border-amber-500 bg-amber-600/15" : "border-zinc-800"}`}>
                <span>
                  <span className="mr-2 font-mono text-amber-300">{w.slot}</span>
                  {w.name}
                </span>
                <span className="font-mono text-zinc-300">{w.ammo}</span>
              </div>
            ))}
            <h3 className="mb-1 mt-4 text-sm font-bold uppercase tracking-widest text-zinc-400">Malzemeler</h3>
            {loot.length === 0 && <div className="text-sm text-zinc-500">Boş.</div>}
            {loot.map((i) => (
              <div key={i.id} className="mb-1 flex justify-between rounded border border-zinc-800 px-3 py-1.5 text-sm">
                <span>
                  {i.name} <span className="text-xs text-zinc-500">{i.desc}</span>
                </span>
                <span className="font-mono text-emerald-300">×{i.count}</span>
              </div>
            ))}
            <h3 className="mb-1 mt-4 text-sm font-bold uppercase tracking-widest text-amber-400">Görev Eşyaları</h3>
            {missionItems.length === 0 && <div className="text-sm text-zinc-500">Henüz görev eşyası yok.</div>}
            {missionItems.map((i) => (
              <div key={i.id} className="mb-1 flex justify-between rounded border border-amber-600/70 bg-amber-900/20 px-3 py-1.5 text-sm">
                <span className="font-semibold text-amber-200">★ {i.name}</span>
                <span className="text-xs text-amber-300/80">{i.desc}</span>
              </div>
            ))}
          </section>
          <section>
            <h3 className="mb-1 text-sm font-bold uppercase tracking-widest text-zinc-400">Görevler</h3>
            {hud.missions.length === 0 && <div className="text-sm text-zinc-500">Sandbox modunda görev yok.</div>}
            {hud.missions.map((m, i) => (
              <div key={i} className={`mb-1 rounded border px-3 py-1.5 text-sm ${m.state === "done" ? "border-emerald-700 text-emerald-300" : m.state === "active" ? "border-amber-500 bg-amber-600/10 text-white" : "border-zinc-800 text-zinc-500"}`}>
                <div className="font-semibold">
                  {m.state === "done" ? "✔ " : m.state === "active" ? "▶ " : "○ "}
                  {i + 1}. {m.title}
                </div>
                {m.state !== "locked" && <div className="text-xs opacity-80">{m.objective}</div>}
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ console
export function ConsolePanel(props: { lines: string[]; onSubmit: (t: string) => void }) {
  const [val, setVal] = useState("");
  const [hist, setHist] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const ref = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  useEffect(() => {
    logRef.current?.scrollTo({ top: 99999 });
  }, [props.lines]);
  return (
    <div className="absolute left-0 right-0 top-0 z-30 border-b border-fuchsia-600 bg-black/90 p-3 font-mono text-sm text-fuchsia-100">
      <div className="mb-1 flex justify-between text-[11px] uppercase tracking-widest text-fuchsia-400">
        <span>Geliştirici Konsolu — SANDBOX</span>
        <span>F1: kapat · Enter: çalıştır · ↑↓ geçmiş</span>
      </div>
      <div ref={logRef} className="mb-2 max-h-48 overflow-y-auto whitespace-pre-wrap text-fuchsia-200">
        {props.lines.map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
      <input
        ref={ref}
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            const t = val.trim();
            if (t) {
              props.onSubmit(t);
              setHist((h) => [...h, t]);
              setHi(-1);
            }
            setVal("");
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            const n = Math.min(hist.length - 1, hi + 1);
            if (n >= 0) { setHi(n); setVal(hist[hist.length - 1 - n]); }
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            const n = hi - 1;
            setHi(n);
            setVal(n >= 0 ? hist[hist.length - 1 - n] : "");
          }
        }}
        placeholder="komut yaz… (help)"
        className="w-full rounded border border-fuchsia-700 bg-zinc-950 px-3 py-2 text-fuchsia-100 outline-none focus:border-fuchsia-400"
      />
    </div>
  );
}
