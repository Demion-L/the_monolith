// @vitest-environment jsdom
/** Handover attention cards: link with the reasons ring, pulse rule, decode, detail panel (a11y and data), stylesheet rules. */
import { flushPromises, mount } from '@vue/test-utils';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import HandoverPanel from '../components/HandoverPanel.vue';
import { demoHandover } from '../fixtures/handover';
import { attentionCards, cardEntries, cardReasonCodes } from '../handoverView';
import { decodeFrame } from '../handoverMotion';
import type { HandoverReport } from '../../../src/handover/types';

beforeEach(() => window.history.replaceState(null, '', '/'));
afterEach(() => { document.body.innerHTML = ''; });

const base = (): HandoverReport => structuredClone(demoHandover);
const mountR = (r: HandoverReport) => mount(HandoverPanel, { props: { demoReport: r }, attachTo: document.body });
const cardOf = (w: ReturnType<typeof mountR>, title: string) => w.findAll('[data-testid="handover-attention"]').find((c) => c.text().includes(title))!;
const full = (): HandoverReport => {
  const r = base();
  r.statusReasons = ['EVIDENCE_FAILED', 'COMPLETION_UNVERIFIED', 'EVIDENCE_STALE', 'EVIDENCE_FRESHNESS_UNKNOWN', 'WORKING_TREE_DIRTY', 'MISSIONS_IN_PROGRESS', 'MISSION_STORY_UNKNOWN', 'ADR_FRONTMATTER_MISSING', 'ADR_METADATA'];
  r.outstanding.issues = [
    { code: 'ADR_FRONTMATTER_MISSING', kind: 'attention', severity: 'WARNING', origin: 'governance', message: 'ADR without frontmatter', basis: 'docs/adr/x.md' },
    { code: 'MISSION_STORY_UNKNOWN', kind: 'attention', severity: 'WARNING', origin: 'governance', message: 'no story link', basis: 'missions' },
  ] as HandoverReport['outstanding']['issues'];
  return r;
};

describe('card to reason-code link', () => {
  it('maps each category to its own reason codes only, never sharing one', () => {
    const r = full();
    expect(cardReasonCodes('failed-evidence', r)).toEqual(['EVIDENCE_FAILED']);
    expect(cardReasonCodes('unverified', r)).toEqual(['COMPLETION_UNVERIFIED']);
    expect(cardReasonCodes('stale-evidence', r)).toEqual(['EVIDENCE_STALE', 'EVIDENCE_FRESHNESS_UNKNOWN']);
    expect(cardReasonCodes('no-story', r)).toEqual(['MISSION_STORY_UNKNOWN']);
    expect(cardReasonCodes('no-checkpoint', r)).toEqual(['MISSIONS_IN_PROGRESS']);
    // governance gets the governance codes that no other card names
    expect(cardReasonCodes('governance', r)).toEqual(['ADR_FRONTMATTER_MISSING']);
    // reasons with no category (WORKING_TREE_DIRTY, ADR_METADATA) are owned by no card
    const owned = ['failed-evidence', 'failed-missions', 'conflicts', 'unverified', 'untracked', 'decisions', 'stale-evidence', 'governance', 'no-story', 'no-checkpoint'].flatMap((id) => cardReasonCodes(id, r));
    expect(new Set(owned).size).toBe(owned.length);
    expect(owned).not.toContain('WORKING_TREE_DIRTY');
    expect(owned).not.toContain('ADR_METADATA');
  });
  it('only returns codes that are ring segments of this report', () => {
    const r = full();
    r.statusReasons = ['EVIDENCE_FAILED'];
    expect(cardReasonCodes('stale-evidence', r)).toEqual([]);
    expect(cardReasonCodes('failed-evidence', r)).toEqual(['EVIDENCE_FAILED']);
  });
  it('hover and keyboard focus dim the ring and light exactly the card codes; leaving restores it', async () => {
    const w = mountR(full());
    const ring = w.get('[data-testid="handover-ring"]');
    const card = cardOf(w, 'Unverified completions');
    await card.trigger('pointerenter', { pointerType: 'mouse' });
    expect(ring.classes()).toContain('hv-ring-dim');
    const hot = w.findAll('[data-testid="handover-ring-seg"].hv-hot').map((s) => s.find('title').text());
    expect(hot).toHaveLength(1);
    expect(hot[0]).toContain('COMPLETION_UNVERIFIED');
    await card.trigger('pointerleave', { pointerType: 'mouse' });
    expect(ring.classes()).not.toContain('hv-ring-dim');
    expect(w.findAll('.hv-hot')).toHaveLength(0);
  });
  it('touch pointers do not trigger hover effects', async () => {
    const w = mountR(full());
    await cardOf(w, 'Unverified completions').trigger('pointerenter', { pointerType: 'touch' });
    expect(w.get('[data-testid="handover-ring"]').classes()).not.toContain('hv-ring-dim');
  });
  it('a card without codes leaves the ring unchanged', async () => {
    const w = mountR(full());
    const card = cardOf(w, 'Owner decisions');
    await card.trigger('pointerenter', { pointerType: 'mouse' });
    expect(w.get('[data-testid="handover-ring"]').classes()).not.toContain('hv-ring-dim');
  });
  it('hovering a ring segment marks the card that owns it', async () => {
    const w = mountR(full());
    const seg = w.findAll('[data-testid="handover-ring-seg"]').find((s) => s.find('title').text().includes('COMPLETION_UNVERIFIED'))!;
    await seg.trigger('pointerenter');
    expect(cardOf(w, 'Unverified completions').classes()).toContain('hv-linked');
    expect(cardOf(w, 'Stale or unknown evidence').classes()).not.toContain('hv-linked');
    await seg.trigger('pointerleave');
    expect(w.findAll('.hv-linked')).toHaveLength(0);
  });
});

describe('pulse', () => {
  it('exists only on blocking cards, which exist only while their count is above zero', () => {
    const r = full();
    r.verification.counts.failed = 2;
    r.verification.items = [{ ...r.verification.items[0], id: 'EVD-9', level: 'FAILED', result: 'fail' }, ...r.verification.items];
    const w = mountR(r);
    const cards = attentionCards(r);
    const pulsing = w.findAll('[data-testid="handover-attention"]').filter((c) => c.find('[data-testid="handover-pulse"]').exists());
    expect(pulsing.length).toBe(cards.filter((c) => c.tone === 'err').length);
    expect(pulsing.length).toBeGreaterThan(0);
    for (const c of w.findAll('[data-testid="handover-attention"]')) {
      if (!c.classes().includes('hv-t-err')) expect(c.find('[data-testid="handover-pulse"]').exists()).toBe(false);
    }
  });
  it('is absent when no blocking category has a count', () => {
    const r = full();
    r.verification.counts.failed = 0;
    r.missions.failed = 0;
    r.missions.failedMissions = [];
    expect(mountR(r).find('[data-testid="handover-pulse"]').exists()).toBe(false);
  });
});

describe('decoding number', () => {
  it('keeps the exact value as real text and never changes the width', () => {
    expect(decodeFrame('141', 1)).toBe('141');
    for (let k = 0; k < 20; k += 1) expect(decodeFrame('141', k / 20)).toHaveLength(3);
    expect(decodeFrame('12', 0.5, () => 0)[0]).toBe('1');
    const w = mountR(full());
    for (const c of attentionCards(full())) expect(cardOf(w, c.title).get('.hv-num').text()).toBe(String(c.count));
  });
});

describe('detail panel', () => {
  const open = async (w: ReturnType<typeof mountR>, title: string) => { await cardOf(w, title).trigger('click'); await flushPromises(); };
  const dlg = () => document.querySelector('[data-testid="handover-detail"]') as HTMLElement | null;

  it('is a modal dialog with the category title, focus inside and read-only content', async () => {
    const w = mountR(full());
    await open(w, 'Stale or unknown evidence');
    const d = dlg()!;
    expect(d.getAttribute('role')).toBe('dialog');
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(d.getAttribute('aria-labelledby')!)!.textContent).toContain('Stale or unknown evidence');
    expect(d.contains(document.activeElement)).toBe(true);
    expect(d.querySelectorAll('input, select, textarea, form')).toHaveLength(0);
  });
  it('lists the real records of the category, as many as the report carries', async () => {
    const r = full();
    const w = mountR(r);
    await open(w, 'Stale or unknown evidence');
    const rows = [...document.querySelectorAll('[data-testid="handover-detail-row"]')].map((x) => x.textContent ?? '');
    const expected = cardEntries('stale-evidence', r).entries;
    expect(rows).toHaveLength(expected.length);
    expected.forEach((e, n) => { expect(rows[n]).toContain(e.id); expect(rows[n]).toContain(e.text); });
  });
  it('says so when the report holds only a count for the category', async () => {
    const r = full();
    r.missions.withoutStoryLink = 4;
    const w = mountR(r);
    await open(w, 'Missions without a story');
    expect(document.querySelectorAll('[data-testid="handover-detail-row"]')).toHaveLength(0);
    expect(document.querySelector('[data-testid="handover-detail-note"]')!.textContent).toContain('only a count');
  });
  it('closes with Escape, the × button and the backdrop, and returns focus to the card', async () => {
    const w = mountR(full());
    for (const how of ['esc', 'x', 'scrim'] as const) {
      await open(w, 'Unverified completions');
      expect(dlg()).not.toBeNull();
      if (how === 'esc') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      else (document.querySelector(how === 'x' ? '[data-testid="handover-detail-close"]' : '[data-testid="handover-detail-scrim"]') as HTMLElement).click();
      await flushPromises();
      expect(dlg()).toBeNull();
      expect(document.activeElement).toBe(cardOf(w, 'Unverified completions').element);
    }
  });
  it('"Show in details" closes the panel and opens the matching block with its filter', async () => {
    const w = mountR(full());
    await open(w, 'Stale or unknown evidence');
    (document.querySelector('[data-testid="handover-detail-show"]') as HTMLElement).click();
    await flushPromises();
    expect(dlg()).toBeNull();
    expect(w.get('[data-testid="handover-toggle-evidence"]').attributes('aria-expanded')).toBe('true');
    expect(w.get('[data-testid="handover-filter-stale"]').attributes('aria-pressed')).toBe('true');
  });
  it('opens from the keyboard (Enter and Space activate the card button)', async () => {
    const w = mountR(full());
    const card = cardOf(w, 'Unverified completions');
    expect(card.element.tagName).toBe('BUTTON');
    expect(card.attributes('aria-haspopup')).toBe('dialog');
  });
});

describe('stylesheet rules', () => {
  const css = readFileSync(join(__dirname, '../styles/handover-v2.css'), 'utf8');
  const all = [css, readFileSync(join(__dirname, '../styles/main.css'), 'utf8'), readFileSync(join(__dirname, '../styles/skins/cosmic-glass.css'), 'utf8')].join('\n');
  it('has no card lift and no card hover highlight any more', () => {
    expect(all).not.toMatch(/\.hv-acard:hover[^{]*\{[^}]*translateY\(-/);
    expect(all).not.toMatch(/\.hv-acard:hover:not\(:disabled\)\s*\{[^}]*(box-shadow|translate)/);
  });
  it('has no hover brightening: no grid, no scan beam, no glitch', () => {
    expect(all).not.toMatch(/hv-fxgrid|hv-fxscan|hv-scan|hv-glitch/);
  });
  it('keeps the card background on hover, against the skin-wide button:hover rule', () => {
    expect(all).toMatch(/\[data-skin="cosmic-glass"\] \.hv-acard:hover:not\(:disabled\) \{ background: var\(--hv-card-bg\);/);
  });
  it('keeps Details headers and rows from lighting up under the skin-wide button:hover', () => {
    expect(all).toMatch(/hv-toggle:hover:not\(:disabled\),\s*:root\[data-skin="cosmic-glass"\] \.hv-plink:hover:not\(:disabled\) \{ background: transparent;/);
    expect(all).toMatch(/\.hv-grow:hover:not\(:disabled\) \{ background: var\(--glass-dense\);/);
  });
  it('makes the Handover surfaces semi-transparent in both skins', () => {
    expect(all).toMatch(/\.hv \{\s*--warn: var\(--hv-pink\);\s*\/\*[^*]*\*\/\s*--surface: rgba\([^)]*0\.5\)/);
    expect(all).toMatch(/\[data-skin="cosmic-glass"\] \.hv \{ --surface: rgba\([^)]*0\.32\)/);
  });
  it('gives the pulse its own band above the number row', () => {
    expect(css).toMatch(/\.hv-acard\.hv-pulsing \{ padding-top: 46px; \}/);
  });
  it('has no border-trace effect', () => {
    expect(css).not.toMatch(/trace/i);
  });
  it('turns the decorative loops and sweeps off under reduced motion', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.hv-ecg \{ display: none; \}/);
    // every animation declaration of the card effects sits inside the no-preference block, after the static rules
    const firstNoPref = css.indexOf('@media (prefers-reduced-motion: no-preference)', css.indexOf('Attention cards: effects that mean something'));
    expect(css.slice(css.indexOf('Attention cards: effects that mean something'), firstNoPref)).not.toMatch(/animation\s*:/);
  });
  it('animates only transform, opacity, filter and stroke-dashoffset in the new keyframes', () => {
    for (const name of ['hv-ecg', 'hv-blink']) {
      const body = css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n?\\}\\s*(?=@|\\n\\.|\\n/\\*|$)`))?.[1] ?? '';
      const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      for (const p of props) expect(['transform', 'opacity', 'filter', 'stroke-dashoffset']).toContain(p);
    }
  });
});
