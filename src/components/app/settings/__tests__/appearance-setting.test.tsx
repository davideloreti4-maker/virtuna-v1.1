/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_THEME, THEME_STORAGE_KEY, __resetThemeMemory } from '@/lib/theme/theme';
import { AppearanceSetting } from '../appearance-setting';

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

const painted = () => document.documentElement.getAttribute('data-theme');
const group = () => screen.getByRole('group', { name: 'Appearance' });
const option = (name: string) => within(group()).getByRole('button', { name });
const chosen = () =>
  within(group()).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);

beforeEach(() => {
  localStorage.clear();
  // As the server renders it: the default, dark.
  document.documentElement.setAttribute('data-theme', DEFAULT_THEME);
  systemPrefersDark(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
  __resetThemeMemory();
});

describe('AppearanceSetting', () => {
  it('offers Light, Dark and Match system, with Dark chosen at first (the default)', () => {
    render(<AppearanceSetting />);
    expect(within(group()).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Light', 'Dark', 'Match system',
    ]);
    expect(chosen()).toEqual(['Dark']);
  });

  it('Light paints the app light at once and is remembered', () => {
    render(<AppearanceSetting />);
    fireEvent.click(option('Light'));
    expect(painted()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(chosen()).toEqual(['Light']);
  });

  it('Dark, chosen after Light, paints the app dark again and is remembered', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    document.documentElement.setAttribute('data-theme', 'light');
    render(<AppearanceSetting />);
    fireEvent.click(option('Dark'));
    expect(painted()).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(chosen()).toEqual(['Dark']);
  });

  it('Match system follows the system, and remembers the choice rather than its result', () => {
    systemPrefersDark(false);
    render(<AppearanceSetting />);
    fireEvent.click(option('Match system'));
    expect(painted()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    expect(chosen()).toEqual(['Match system']);
  });

  it('with storage blocked, Light still paints light and shows as chosen', () => {
    blockStorage();
    render(<AppearanceSetting />);
    fireEvent.click(option('Light'));
    expect(painted()).toBe('light');
    expect(chosen()).toEqual(['Light']);
  });

  it('opens on the stored choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    render(<AppearanceSetting />);
    expect(chosen()).toEqual(['Light']);
  });
});
