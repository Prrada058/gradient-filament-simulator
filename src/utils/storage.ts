import type { GradientPreset, GradientSettings, ViewportBgMode } from '../types';

const SETTINGS_KEY = 'gfs_settings_v2';
const LEGACY_SETTINGS_KEY = 'gfs_settings_v1';
const PRESETS_KEY = 'gfs_presets_v1';

export const DEFAULT_SETTINGS: GradientSettings = {
  colorA: '#ff5c93',
  colorB: '#3b82f6',
  cycleMeters: 10,
  offsetMeters: 0,
  showSupport: false,
  bgMode: 'bambu',
};

export const DEFAULT_PRESETS: GradientPreset[] = [
  { id: 'preset-pink-blue', name: '粉蓝渐变 10m', colorA: '#ff5c93', colorB: '#3b82f6', cycleMeters: 10 },
  { id: 'preset-gold-purple', name: '金紫渐变 15m', colorA: '#f5b731', colorB: '#8b5cf6', cycleMeters: 15 },
  { id: 'preset-black-red', name: '黑红渐变 10m', colorA: '#23272f', colorB: '#ef4444', cycleMeters: 10 },
  { id: 'preset-cyan-green', name: '青绿渐变 12m', colorA: '#06b6d4', colorB: '#22c55e', cycleMeters: 12 },
];

function parseBgMode(val: unknown): ViewportBgMode {
  if (val === 'bambu' || val === 'dark' || val === 'light') return val;
  return DEFAULT_SETTINGS.bgMode;
}

export function loadSettings(): GradientSettings {
  try {
    const rawV2 = localStorage.getItem(SETTINGS_KEY);
    const raw = rawV2 ?? localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GradientSettings>;
    const cycleMeters =
      typeof parsed.cycleMeters === 'number' && parsed.cycleMeters >= 0.1
        ? parsed.cycleMeters
        : DEFAULT_SETTINGS.cycleMeters;
    const offsetMeters =
      typeof parsed.offsetMeters === 'number' && parsed.offsetMeters >= 0
        ? Math.min(parsed.offsetMeters, cycleMeters)
        : 0;
    return {
      colorA: typeof parsed.colorA === 'string' ? parsed.colorA : DEFAULT_SETTINGS.colorA,
      colorB: typeof parsed.colorB === 'string' ? parsed.colorB : DEFAULT_SETTINGS.colorB,
      cycleMeters,
      offsetMeters,
      showSupport: typeof parsed.showSupport === 'boolean' ? parsed.showSupport : false,
      // Upgrade legacy v1 users onto the new Bambu Studio gray default
      bgMode: rawV2 ? parseBgMode(parsed.bgMode) : DEFAULT_SETTINGS.bgMode,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: GradientSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPresets(): GradientPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return DEFAULT_PRESETS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_PRESETS;
    return parsed;
  } catch {
    return DEFAULT_PRESETS;
  }
}

export function savePresets(presets: GradientPreset[]): void {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors
  }
}
