import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useThemeStore } from './theme';

// Stub the OS preference. The store reads window.matchMedia to resolve the
// effective theme when the preference is 'system'.
function mockPrefersDark(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

describe('theme store', () => {
  beforeEach(() => {
    mockPrefersDark(false); // default OS = light unless a test overrides
    useThemeStore.setState({ preference: 'system' });
    document.documentElement.removeAttribute('data-theme');
  });

  it('setPreference writes an explicit data-theme to <html>', () => {
    useThemeStore.getState().setPreference('dark');
    expect(useThemeStore.getState().preference).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('setPreference("system") removes data-theme so CSS + OS drives', () => {
    useThemeStore.getState().setPreference('dark');
    useThemeStore.getState().setPreference('system');
    expect(useThemeStore.getState().preference).toBe('system');
    expect(document.documentElement.getAttribute('data-theme')).toBeNull();
  });

  it('toggle from system on an OS-light machine sets an explicit dark override', () => {
    mockPrefersDark(false);
    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().preference).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('toggle from system on an OS-dark machine sets an explicit light override', () => {
    mockPrefersDark(true);
    useThemeStore.setState({ preference: 'system' });
    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().preference).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
