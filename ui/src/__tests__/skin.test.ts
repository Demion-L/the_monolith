import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App.vue';
import SkinSwitcher from '../components/SkinSwitcher.vue';
import { applySkin, initSkin, readSavedSkin, setSkin, SKIN_STORAGE_KEY } from '../skin';

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.skin;
  window.history.replaceState({}, '', '/?mode=demo');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('skin manager', () => {
  it('defaults to cosmic-glass when nothing is saved', () => {
    expect(readSavedSkin()).toBe('cosmic-glass');
    expect(initSkin()).toBe('cosmic-glass');
    expect(document.documentElement.dataset.skin).toBe('cosmic-glass');
  });

  it('keeps an explicit Classic choice across reloads without overwriting it', () => {
    setSkin('elegant-glass');
    expect(readSavedSkin()).toBe('elegant-glass');
    expect(initSkin()).toBe('elegant-glass');
    expect(window.localStorage.getItem(SKIN_STORAGE_KEY)).toBe('elegant-glass');
  });

  it('does not write storage just by reading the default', () => {
    readSavedSkin();
    initSkin();
    expect(window.localStorage.getItem(SKIN_STORAGE_KEY)).toBeNull();
  });

  it('restores saved skins', () => {
    window.localStorage.setItem(SKIN_STORAGE_KEY, 'elegant-glass');
    expect(readSavedSkin()).toBe('elegant-glass');
    window.localStorage.setItem(SKIN_STORAGE_KEY, 'cosmic-glass');
    expect(readSavedSkin()).toBe('cosmic-glass');
  });

  it('reads the released classic id as Elegant Glass', () => {
    window.localStorage.setItem(SKIN_STORAGE_KEY, 'classic');
    expect(initSkin()).toBe('elegant-glass');
    expect(document.documentElement.dataset.skin).toBe('elegant-glass');
  });

  it('replaces an unknown id with the default skin', () => {
    window.localStorage.setItem(SKIN_STORAGE_KEY, 'neon');
    expect(readSavedSkin()).toBe('cosmic-glass');
    expect(initSkin()).toBe('cosmic-glass');
    expect(document.documentElement.dataset.skin).toBe('cosmic-glass');
  });

  it('falls back to cosmic-glass when reading storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readSavedSkin()).toBe('cosmic-glass');
  });

  it('does not throw when writing storage fails, and still applies the skin', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => setSkin('cosmic-glass')).not.toThrow();
    expect(document.documentElement.dataset.skin).toBe('cosmic-glass');
  });

  it('applies the skin to data-skin', () => {
    applySkin('cosmic-glass');
    expect(document.documentElement.dataset.skin).toBe('cosmic-glass');
  });

  it('initSkin applies the saved skin before mount', () => {
    window.localStorage.setItem(SKIN_STORAGE_KEY, 'cosmic-glass');
    initSkin();
    expect(document.documentElement.dataset.skin).toBe('cosmic-glass');
  });

  it('switching persists and does not reload the page', () => {
    const before = window.location.href;
    setSkin('cosmic-glass');
    expect(window.localStorage.getItem(SKIN_STORAGE_KEY)).toBe('cosmic-glass');
    expect(window.location.href).toBe(before);
  });
});

describe('SkinSwitcher', () => {
  it('lists every skin', () => {
    const options = mount(SkinSwitcher).findAll('option');
    expect(options.map((o) => o.element.value)).toEqual(['elegant-glass', 'cosmic-glass', 'corporate']);
    expect(options.map((o) => o.text())).toEqual(['Elegant Glass', 'Cosmic Glass', 'Corporate']);
  });

  it('reflects the active skin', () => {
    applySkin('cosmic-glass');
    const select = mount(SkinSwitcher).get<HTMLSelectElement>('select');
    expect(select.element.value).toBe('cosmic-glass');
  });

  it('has an accessible name', () => {
    expect(mount(SkinSwitcher).get('select').attributes('aria-label')).toBe('Appearance');
  });

  it('applies and persists the chosen skin', async () => {
    const w = mount(SkinSwitcher);
    await w.get('select').setValue('cosmic-glass');
    expect(document.documentElement.dataset.skin).toBe('cosmic-glass');
    expect(window.localStorage.getItem(SKIN_STORAGE_KEY)).toBe('cosmic-glass');
    await w.get('select').setValue('elegant-glass');
    expect(document.documentElement.dataset.skin).toBe('elegant-glass');
  });

  it('is available in LIVE loading and error states and in DEMO', async () => {
    window.history.replaceState({}, '', '/');
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const loading = mount(App);
    expect(loading.find('[data-testid="loading"]').exists()).toBe(true);
    expect(loading.find('[data-testid="skin-select"]').exists()).toBe(true);

    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('down'))));
    const failed = mount(App);
    await vi.waitFor(() => expect(failed.find('[data-testid="load-error"]').exists()).toBe(true));
    expect(failed.find('[data-testid="skin-select"]').exists()).toBe(true);

    window.history.replaceState({}, '', '/?mode=demo');
    expect(mount(App).find('[data-testid="skin-select"]').exists()).toBe(true);
  });
});

describe('Corporate', () => {
  it('keeps the saved id of the renamed Classic theme and applies the new one', () => {
    window.localStorage.setItem(SKIN_STORAGE_KEY, 'elegant-glass');
    expect(initSkin()).toBe('elegant-glass');
    setSkin('corporate');
    expect(readSavedSkin()).toBe('corporate');
    expect(document.documentElement.dataset.skin).toBe('corporate');
  });
});
