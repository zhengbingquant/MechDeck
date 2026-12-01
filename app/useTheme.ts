import { useEffect, useState } from 'react';
export type ThemeChoice = 'system' | 'light' | 'dark';
export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(() => {
    if (typeof window === 'undefined') return 'system';
    try {
      const saved = localStorage.getItem('vf-theme');
      return saved === 'light' || saved === 'dark' ? saved : 'system';
    } catch {
      return 'system';
    }
  });
  const [systemDark, setSystemDark] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const change = () => setSystemDark(media.matches);
    media.addEventListener('change', change);
    change();
    return () => media.removeEventListener('change', change);
  }, []);
  const dark = choice === 'dark' || (choice === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    try {
      localStorage.setItem('vf-theme', choice);
    } catch {
      /* Theme still works without storage. */
    }
  }, [choice, dark]);
  return { choice, setChoice, dark };
}
