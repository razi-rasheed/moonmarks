import { useThemeStore } from '../stores/theme';

export function ThemeToggle() {
  const preference = useThemeStore((s) => s.preference);
  const toggle = useThemeStore((s) => s.toggle);
  return (
    <button type="button" onClick={toggle}>
      Theme: {preference}
    </button>
  );
}
