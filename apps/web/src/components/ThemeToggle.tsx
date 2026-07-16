import { useThemeStore } from '../stores/theme';

export function ThemeToggle() {
  const theme = useThemeStore((s) => s.theme);
  const toggle = useThemeStore((s) => s.toggle);
  return (
    <button type="button" onClick={toggle}>
      Theme: {theme}
    </button>
  );
}
