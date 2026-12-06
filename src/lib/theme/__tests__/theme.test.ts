/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_THEME,
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
  __resetThemeMemory,
  applyThemeChoice,
  readThemeChoice,
  resolveTheme,
} from '../theme';

function systemPrefersDark(dark: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: dark && query.includes('prefers-color-scheme: dark'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** A browser that refuses storage (private mode, blocked cookies): every call throws. */
function blockStorage() {
  const blocked = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked, clear: blocked });
}

/** Runs the script exactly as the browser does from <head>. */
const runHeadScript = () => new Function(THEME_INIT_SCRIPT)();
const painted = () => document.documentElement.getAttribute('data-theme');

beforeEach(() => {
  localStorage.clear();
  // The server always renders the default (dark); the script corrects it before first paint.
  document.documentElement.setAttribute('data-theme', DEFAULT_THEME);
  systemPrefersDark(false);
});

// Restores the real localStorage and matchMedia before the next test's beforeEach, and forgets
// the choice the module keeps in memory, so no test inherits another's.
afterEach(() => {
  vi.unstubAllGlobals();
  __resetThemeMemory();
});

describe('resolveTheme', () => {
  it('returns an explicit choice as it is', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('follows the system only when asked to', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });
});

describe('the default', () => {
  it('is dark (owner ruling 2026-12-05)', () => {
    expect(DEFAULT_THEME).toBe('dark');
  });
});

describe('readThemeChoice', () => {
  it('is dark when nothing is stored', () => {
    expect(readThemeChoice()).toBe('dark');
  });

  it('ignores a value it does not know', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    expect(readThemeChoice()).toBe('dark');
  });

  it('is dark when storage is blocked and nothing was chosen on this page', () => {
    blockStorage();
    expect(readThemeChoice()).toBe('dark');
  });

  it('returns the stored choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'system');
    expect(readThemeChoice()).toBe('system');
  });
});

describe('the head script (runs before first paint)', () => {
  it('leaves dark in place when nothing is stored, even on a light system', () => {
    systemPrefersDark(false);
    runHeadScript();
    expect(painted()).toBe('dark');
  });

  it('paints a stored light choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    runHeadScript();
    expect(painted()).toBe('light');
  });

  it('keeps a stored dark choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    runHeadScript();
    expect(painted()).toBe('dark');
  });

  it('follows a light system when the choice is "system"', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'system');
    systemPrefersDark(false);
    runHeadScript();
    expect(painted()).toBe('light');
  });

  it('follows a dark system when the choice is "system"', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'system');
    systemPrefersDark(true);
    runHeadScript();
    expect(painted()).toBe('dark');
  });

  it('paints "system" as light without matchMedia, as paintTheme does', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'system');
    vi.stubGlobal('matchMedia', undefined);
    runHeadScript();
    expect(painted()).toBe('light');
  });

  it('does not throw and keeps dark when storage is blocked', () => {
    blockStorage();
    expect(runHeadScript).not.toThrow();
    expect(painted()).toBe('dark');
  });
});

describe('applyThemeChoice', () => {
  it('stores the choice and paints it', () => {
    expect(applyThemeChoice('dark')).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(painted()).toBe('dark');
  });

  it('stores "system" itself, and paints what the system says', () => {
    systemPrefersDark(true);
    expect(applyThemeChoice('system')).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
  });

  it('still paints when storage is blocked', () => {
    blockStorage();
    expect(applyThemeChoice('light')).toBe('light');
    expect(painted()).toBe('light');
  });

  it('remembers the choice for this page when storage is blocked', () => {
    blockStorage();
    applyThemeChoice('light');
    expect(readThemeChoice()).toBe('light');
  });

  it('still follows storage when storage works, so a change from another tab wins', () => {
    applyThemeChoice('light');
    // Another tab stores a different choice.
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    expect(readThemeChoice()).toBe('dark');
  });
});
