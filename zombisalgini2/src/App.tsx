import { useCallback, useEffect, useRef, useState } from "react";
import { Game, Mode } from "./game/game";
import { emptyHud, HudState, Status } from "./game/hud";
import { loadSettings, Settings } from "./game/settings";
import { ConsolePanel, ControlsPanel, Hud, Inventory, MenuButton, SettingsPanel } from "./ui/Overlays";

type Panel = null | "settings" | "controls";

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [status, setStatus] = useState<Status>("menu");
  const [hud, setHud] = useState<HudState>(emptyHud());
  const [locked, setLocked] = useState(false);
  const [settings, setSettings] = useState<Settings>(loadSettings());
  const [panel, setPanel] = useState<Panel>(null);
  const [mode, setMode] = useState<Mode>("story");
  const [lines, setLines] = useState<string[]>(["Konsol hazır. Komutlar için “help” yaz."]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!host.current) return;
    let g: Game | null = null;
    try {
      g = new Game(host.current, {
        onHud: (h) => setHud(h),
        onStatus: (s) => {
          setStatus(s);
          if (s !== "playing") setPanel(null);
        },
        onConsole: (l) => setLines((p) => [...p.slice(-80), l]),
        onLock: (l) => setLocked(l),
      });
      gameRef.current = g;
      (window as unknown as { __avm?: Game }).__avm = g;
    } catch (e) {
      setError("3B grafik (WebGL) başlatılamadı: " + (e instanceof Error ? e.message : String(e)));
    }
    return () => {
      g?.destroy();
      gameRef.current = null;
    };
  }, []);

  const start = useCallback((m: Mode) => {
    setMode(m);
    setPanel(null);
    setLines(["Konsol hazır. Komutlar için “help” yaz."]);
    gameRef.current?.startGame(m);
  }, []);

  const applySettings = (s: Settings) => {
    setSettings(s);
    gameRef.current?.setSettings(s);
  };

  const exec = (t: string) => {
    setLines((p) => [...p, "> " + t]);
    gameRef.current?.exec(t);
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-black font-sans">
      <div ref={host} className="absolute inset-0" />

      {error && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black p-6 text-center text-red-300">{error}</div>
      )}

      {status === "playing" && <Hud hud={hud} />}
      {status === "playing" && hud.invOpen && <Inventory hud={hud} />}
      {status === "playing" && hud.consoleOpen && <ConsolePanel lines={lines} onSubmit={exec} />}

      {status === "playing" && !locked && !hud.consoleOpen && (
        <div
          className="absolute inset-0 z-20 flex cursor-pointer items-center justify-center bg-black/60"
          onClick={() => gameRef.current?.requestLock()}
        >
          <div className="rounded border border-amber-500 bg-black/80 px-8 py-5 text-center">
            <div className="text-xl font-bold tracking-widest text-amber-300">DEVAM ETMEK İÇİN TIKLA</div>
            <div className="mt-1 text-sm text-zinc-400">Fare imleci oyuna kilitlenecek · Esc: duraklat</div>
          </div>
        </div>
      )}

      {/* main menu */}
      {status === "menu" && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,#14222a_0%,#05080b_70%)]">
          <div className="pointer-events-none absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_20%_90%,rgba(190,20,10,0.18),transparent_45%)]" />
          {panel === "settings" ? (
            <SettingsPanel settings={settings} sandbox={false} onChange={applySettings} onClose={() => setPanel(null)} />
          ) : panel === "controls" ? (
            <ControlsPanel onClose={() => setPanel(null)} />
          ) : (
            <div className="relative w-[min(560px,92vw)] p-4">
              <div className="mb-1 text-xs font-bold uppercase tracking-[0.5em] text-red-500">Hayatta kalma · Korku</div>
              <h1 className="text-5xl font-black leading-none tracking-tight text-zinc-100 drop-shadow-[0_0_14px_rgba(255,160,40,0.25)] md:text-6xl">
                AVM: SON <span className="text-amber-400">ÇIKIŞ</span> 2
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-zinc-400">
                Alışveriş merkezinden kurtuldun ama bu kez terk edilmiş bir hastanedesin. Parazit dolu bir telsiz mesajı, hastane bodrumunun eski bir metro
                bakım hattına bağlı olduğunu söylüyor. Tek çıkış: <b className="text-zinc-200">metro treni</b>.
              </p>
              <div className="mt-6 space-y-3">
                <MenuButton primary onClick={() => start("story")}>
                  Hikâye
                </MenuButton>
                <MenuButton onClick={() => start("sandbox")}>Sandbox</MenuButton>
                <MenuButton onClick={() => setPanel("settings")}>Ayarlar</MenuButton>
                <MenuButton onClick={() => setPanel("controls")}>Kontroller</MenuButton>
              </div>
              <p className="mt-5 text-xs text-zinc-500">
                Başlamak için bir mod seç — fare imleci kilitlenir. WASD ile yürü, fare ile bak, E ile etkileşime gir. Ses için tarayıcı etkileşimi gerekir; kulaklık önerilir.
              </p>
            </div>
          )}
        </div>
      )}

      {/* pause */}
      {status === "paused" && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70">
          {panel === "settings" ? (
            <SettingsPanel settings={settings} sandbox={mode === "sandbox"} onChange={applySettings} onClose={() => setPanel(null)} />
          ) : panel === "controls" ? (
            <ControlsPanel onClose={() => setPanel(null)} />
          ) : (
            <div className="w-[min(420px,92vw)] space-y-3 rounded-lg border border-zinc-700 bg-zinc-950/95 p-6">
              <h2 className="mb-2 text-3xl font-black tracking-widest text-amber-300">DURAKLATILDI</h2>
              <MenuButton primary onClick={() => gameRef.current?.resume()}>
                Oyuna Dön
              </MenuButton>
              <MenuButton onClick={() => setPanel("settings")}>Ayarlar</MenuButton>
              <MenuButton onClick={() => setPanel("controls")}>Kontroller</MenuButton>
              <MenuButton onClick={() => gameRef.current?.toMenu()}>Ana Menü</MenuButton>
            </div>
          )}
        </div>
      )}

      {/* death */}
      {status === "dead" && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-red-950/80">
          <div className="text-7xl font-black tracking-[0.3em] text-red-500 drop-shadow-[0_0_20px_rgba(255,0,0,0.5)]">ÖLDÜN</div>
          <div className="mt-3 text-zinc-300">{hud.deathReason}</div>
          <div className="mt-1 text-sm text-zinc-400">Öldürülen zombi: {hud.kills}</div>
          <div className="mt-8 w-72 space-y-3">
            <MenuButton primary onClick={() => start(mode)}>
              Yeniden Başla
            </MenuButton>
            <MenuButton onClick={() => gameRef.current?.toMenu()}>Ana Menü</MenuButton>
          </div>
        </div>
      )}

      {/* victory */}
      {status === "won" && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-gradient-to-b from-white via-amber-100 to-amber-300 text-zinc-900">
          <div className="text-7xl font-black tracking-[0.25em]">KAÇTIN</div>
          <div className="mt-3 max-w-lg text-center text-lg">Metro bakım treni karanlık tüneli yarıp geçti. Hastane geride kaldı — kurtuldun.</div>
          <div className="mt-2 text-sm text-zinc-700">Öldürülen zombi: {hud.kills}</div>
          <div className="mt-8 w-72 space-y-3">
            <MenuButton primary onClick={() => start("story")}>
              Tekrar Oyna
            </MenuButton>
            <MenuButton onClick={() => gameRef.current?.toMenu()}>Ana Menü</MenuButton>
          </div>
        </div>
      )}
    </div>
  );
}
