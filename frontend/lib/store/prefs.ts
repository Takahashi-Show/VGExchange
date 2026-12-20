import { create } from 'zustand';
import type { Preferences } from '../types';

const PREFS_KEY = 'vg_prefs';

export const DEFAULT_PREFS: Preferences = {
  theme: 'dark',
  language: 'zh-CN',
  quote_currency: 'USDT',
  kline_color: 'green_up',
  order_confirm: true,
  default_leverage: 10,
  default_order_type: 'limit',
  density: 'comfortable',
  notifications: {
    price_alert: true,
    order_fill: true,
    liquidation: true,
    funding: true,
    announcement: true,
    channels: { email: true, inapp: true },
  },
};

export function mergePrefs(base: Partial<Preferences> | undefined | null, override?: Partial<Preferences> | null): Preferences {
  const b = base || {};
  const o = override || {};
  return {
    ...DEFAULT_PREFS,
    ...b,
    ...o,
    notifications: {
      ...DEFAULT_PREFS.notifications,
      ...(b.notifications || {}),
      ...(o.notifications || {}),
      channels: {
        ...DEFAULT_PREFS.notifications.channels,
        ...((b.notifications || {}).channels || {}),
        ...((o.notifications || {}).channels || {}),
      },
    },
  };
}

function loadLocal(): Preferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return mergePrefs(JSON.parse(raw));
  } catch {
    /* ignore */
  }
  return DEFAULT_PREFS;
}

interface PrefsState {
  prefs: Preferences;
  hydrated: boolean;
  hydrate: () => void;
  setPrefs: (patch: Partial<Preferences>) => void;
  syncFromServer: (server: Partial<Preferences> | null | undefined) => void;
}

function persist(prefs: Preferences) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

export const usePrefsStore = create<PrefsState>((set, get) => ({
  prefs: DEFAULT_PREFS,
  hydrated: false,
  hydrate: () => {
    if (get().hydrated) return;
    set({ prefs: loadLocal(), hydrated: true });
  },
  setPrefs: (patch) => {
    const current = get().prefs;
    const next = mergePrefs(current, patch);
    persist(next);
    set({ prefs: next });
  },
  syncFromServer: (server) => {
    if (!server || Object.keys(server).length === 0) return;
    const next = mergePrefs(get().prefs, server);
    persist(next);
    set({ prefs: next });
  },
}));

export function applyPreferencesToDocument(prefs: Preferences) {
  if (typeof document === 'undefined') return;
  let theme = prefs.theme;
  if (theme === 'system') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-kline', prefs.kline_color);
  root.setAttribute('data-density', prefs.density);
  root.style.colorScheme = theme;
}
