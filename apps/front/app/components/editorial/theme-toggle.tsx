import {useEffect, useState} from 'react';
import {applyTheme, type Theme} from '@/lib/theme';

const LABELS = {
  ja: {dark: '暗い画面', light: '明るい画面'},
  en: {dark: 'Dark', light: 'Light'},
} as const;

export function ThemeToggle({lang = 'ja'}: {lang?: 'ja' | 'en'}) {
  const [theme, setTheme] = useState<Theme>('dark');

  useEffect(() => {
    setTheme(
      document.documentElement.classList.contains('dark') ? 'dark' : 'light',
    );
  }, []);

  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };

  const label = LABELS[lang][theme];

  return (
    <button
      type="button"
      aria-label={`${label} — テーマを切り替える`}
      aria-pressed={theme === 'dark'}
      onClick={toggle}
      className="font-label text-sm text-ink-muted underline">
      {label}
    </button>
  );
}
