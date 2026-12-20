import { create } from 'zustand';
import { api, ApiError } from '../api';
import { clearTokens, getAccessToken, getRefreshToken, saveTokens } from '../token';
import type { User } from '../types';

const USER_KEY = 'vg_user';

interface AuthState {
  user: User | null;
  ready: boolean;
  loading: boolean;
  hydrate: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<User>;
  register: (payload: { email: string; username: string; password: string; nickname?: string }) => Promise<User>;
  logout: (silent?: boolean) => Promise<void>;
  refreshMe: () => Promise<void>;
  setUser: (user: User | null) => void;
}

function persistUser(user: User | null) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  ready: false,
  loading: false,
  setUser: (user) => {
    persistUser(user);
    set({ user });
  },
  hydrate: async () => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      if (raw && getAccessToken()) {
        const user = JSON.parse(raw) as User;
        set({ user, ready: true });
        get().refreshMe().catch(() => undefined);
        return;
      }
    } catch {
      /* ignore */
    }
    set({ ready: true });
  },
  login: async (identifier, password) => {
    set({ loading: true });
    try {
      const data = await api<{ access_token: string; refresh_token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: { identifier, password },
        auth: false,
      });
      saveTokens(data.access_token, data.refresh_token);
      persistUser(data.user);
      set({ user: data.user, ready: true });
      return data.user;
    } finally {
      set({ loading: false });
    }
  },
  register: async (payload) => {
    set({ loading: true });
    try {
      const data = await api<{ access_token: string; refresh_token: string; user: User }>('/auth/register', {
        method: 'POST',
        body: payload,
        auth: false,
      });
      saveTokens(data.access_token, data.refresh_token);
      persistUser(data.user);
      set({ user: data.user, ready: true });
      return data.user;
    } finally {
      set({ loading: false });
    }
  },
  logout: async (silent = false) => {
    const refresh = getRefreshToken();
    if (refresh) {
      try {
        await api('/auth/logout', { method: 'POST', body: { refresh_token: refresh }, auth: false });
      } catch {
        /* ignore */
      }
    }
    clearTokens();
    persistUser(null);
    set({ user: null });
  },
  refreshMe: async () => {
    if (!getAccessToken()) return;
    try {
      const user = await api<User>('/auth/me');
      persistUser(user);
      set({ user });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        clearTokens();
        persistUser(null);
        set({ user: null });
      }
    }
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('vg:logout', () => {
    persistUser(null);
    useAuthStore.setState({ user: null });
  });
}
