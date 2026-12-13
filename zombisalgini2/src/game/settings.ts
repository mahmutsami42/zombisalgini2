export type Quality = 'low' | 'medium' | 'high';

export interface Settings {
  sensitivity: number;
  invertY: boolean;
  fov: number;
  volume: number;
  muted: boolean;
  brightness: number;
  quality: Quality;
  effects: boolean;
  fireRate: number;
  blood: number;
}

export const defaultSettings: Settings = {
  sensitivity: 1,
  invertY: false,
  fov: 75,
  volume: 0.8,
  muted: false,
  brightness: 1.15,
  quality: 'medium',
  effects: true,
  fireRate: 1,
  blood: 0.6,
};

const KEY = 'avm2-settings-v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaultSettings, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    /* ignore */
  }
  return { ...defaultSettings };
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
