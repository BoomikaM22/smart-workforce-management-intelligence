const THEME_KEY = 'swmi_theme';
const PALETTE_KEY = 'swmi_palette';

export const PALETTES = [
  { id: 'indigo', label: 'Royal Indigo', swatch: 'linear-gradient(135deg, #4f46e5, #0ea5e9)' },
  { id: 'ocean', label: 'Ocean Teal', swatch: 'linear-gradient(135deg, #0284c7, #14b8a6)' },
  { id: 'emerald', label: 'Emerald Mint', swatch: 'linear-gradient(135deg, #059669, #22c55e)' },
  { id: 'violet', label: 'Violet Aurora', swatch: 'linear-gradient(135deg, #7c3aed, #ec4899)' },
  { id: 'sunset', label: 'Sunset Amber', swatch: 'linear-gradient(135deg, #ea580c, #f59e0b)' }
];

export function getSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'light';
}

export function getSavedPalette() {
  try {
    const saved = localStorage.getItem(PALETTE_KEY);
    if (PALETTES.some(p => p.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'indigo';
}

export function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', next);
  }
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('swmi-theme-change', { detail: next }));
  }
  return next;
}

export function applyPalette(paletteId) {
  const next = PALETTES.some(p => p.id === paletteId) ? paletteId : 'indigo';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-palette', next);
  }
  try {
    localStorage.setItem(PALETTE_KEY, next);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('swmi-palette-change', { detail: next }));
  }
  return next;
}

export function initTheme() {
  const initialTheme = getSavedTheme();
  const initialPalette = getSavedPalette();
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', initialTheme);
    document.documentElement.setAttribute('data-palette', initialPalette);
  }
  return initialTheme;
}

export function toggleTheme(current) {
  const active = current || getSavedTheme();
  return applyTheme(active === 'dark' ? 'light' : 'dark');
}
