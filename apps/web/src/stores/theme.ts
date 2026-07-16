import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type Theme = 'light' | 'dark';
// 'system' = no explicit choice: the CSS (prefers-color-scheme) drives, and we
// leave the data-theme attribute off so the OS default applies.
type ThemePreference = Theme | 'system';

interface ThemeStore {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  toggle: () => void;
}

// The effective theme the user currently sees for a given preference.
function systemTheme(): Theme {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolve(preference: ThemePreference): Theme {
  return preference === 'system' ? systemTheme() : preference;
}

// The theme-changer layer: 'system' clears the attribute (CSS + OS decide);
// an explicit choice writes data-theme on <html>, which the token CSS picks up
// and which overrides the OS preference.
function apply(preference: ThemePreference) {
  const root = document.documentElement;
  if (preference === 'system') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', preference);
  }
}

// Zustand v5 requires the curried create<T>()(...) form for correct inference.
export const useThemeStore = create<ThemeStore>()(
  persist(
    (set, get) => ({
      preference: 'system',
      setPreference: (preference) => {
        apply(preference);
        set({ preference });
      },
      // Flip the *effective* theme (explicit, or the OS default) into an
      // explicit override.
      toggle: () => get().setPreference(resolve(get().preference) === 'dark' ? 'light' : 'dark'),
    }),
    {
      name: 'moonmarks-theme',
      storage: createJSONStorage(() => localStorage),
      onRehydrateStorage: () => (state) => {
        if (state) apply(state.preference);
      },
    },
  ),
);
