'use client';

import { useEffect } from 'react';
import { applyPreferencesToDocument, usePrefsStore } from '@/lib/store/prefs';
import { useAuthStore } from '@/lib/store/auth';
import { useMarketStore } from '@/lib/store/market';
import Toasts from './ui/Toasts';

export default function Providers({ children }: { children: React.ReactNode }) {
  const prefs = usePrefsStore((s) => s.prefs);
  const hydrated = usePrefsStore((s) => s.hydrated);
  const userId = useAuthStore((s) => s.user?.id);
  const serverPrefs = useAuthStore((s) => s.user?.preferences);

  useEffect(() => {
    usePrefsStore.getState().hydrate();
    useAuthStore.getState().hydrate();
    useMarketStore.getState().connect();
    return () => {
      // keep WS alive across route changes; only close on full unload
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    applyPreferencesToDocument(prefs);
    if (prefs.theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyPreferencesToDocument(usePrefsStore.getState().prefs);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, [prefs, hydrated]);

  useEffect(() => {
    if (userId && serverPrefs) {
      usePrefsStore.getState().syncFromServer(serverPrefs);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  return (
    <>
      {children}
      <Toasts />
    </>
  );
}
