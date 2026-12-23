export const SKINS = ['elegant-glass', 'cosmic-glass', 'corporate'] as const;
export type SkinId = (typeof SKINS)[number];

export const DEFAULT_SKIN: SkinId = 'cosmic-glass';
export const SKIN_STORAGE_KEY = 'monolith.skin';

export function isSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && (SKINS as readonly string[]).includes(value);
}

// Storage may be missing, blocked or throwing; every failure degrades to the default skin.
export function readSavedSkin(): SkinId {
  try {
    let saved = window.localStorage.getItem(SKIN_STORAGE_KEY);
    // 'classic' is the id beta.5 and beta.6 saved for what is now Elegant Glass.
    if (saved === 'classic') saved = 'elegant-glass';
    return isSkinId(saved) ? saved : DEFAULT_SKIN;
  } catch {
    return DEFAULT_SKIN;
  }
}

export function applySkin(skin: SkinId): void {
  document.documentElement.dataset.skin = skin;
}

export function saveSkin(skin: SkinId): void {
  try {
    window.localStorage.setItem(SKIN_STORAGE_KEY, skin);
  } catch {
    // The choice still applies for this session.
  }
}

export function setSkin(skin: SkinId): void {
  applySkin(skin);
  saveSkin(skin);
}

// Called before the app mounts so the first paint already uses the saved skin.
export function initSkin(): SkinId {
  const skin = readSavedSkin();
  applySkin(skin);
  return skin;
}

export function currentSkin(): SkinId {
  const applied = document.documentElement.dataset.skin;
  return isSkinId(applied) ? applied : DEFAULT_SKIN;
}
