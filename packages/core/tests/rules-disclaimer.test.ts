// The malfunction disclaimer, in every language the HUD has. Artube TRC ("Checklist #2") row 48:
// the rules include the malfunction disclaimer, and where several languages are supported it is
// translated and shown in each.
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCALE_LABELS } from '@open-slot-ui/core';
import { KIT_LANGUAGES } from '../src/i18n';
import { loadKitLanguages } from '../src/i18n/check';
import { ARTUBE_DISCLAIMER, ARTUBE_DISCLAIMERS, buildSlotRules, disclaimerFor } from '../src/rules';

const LANGUAGES = [...new Set([...Object.keys(LOCALE_LABELS), ...KIT_LANGUAGES])];
const legal = (input: { language?: string; disclaimer?: string } = {}): string => {
  const block = (buildSlotRules({ slot: null, modes: [], title: 'T', ...input }).rules ?? []).find((b) => b.id === 'r-legal') as { text?: string } | undefined;
  return block?.text ?? '';
};

// The rules are built in a language once its file is loaded (createArtubeGame loads the session's).
beforeAll(async () => void (await loadKitLanguages()));

describe('the disclaimer of the rules (TRC row 48)', () => {
  it('has a text for every language the HUD has', () => {
    expect(LANGUAGES.length).toBeGreaterThanOrEqual(27);
    expect(Object.keys(ARTUBE_DISCLAIMERS).sort()).toEqual([...LANGUAGES].sort());
    for (const code of LANGUAGES) expect(ARTUBE_DISCLAIMERS[code], `no disclaimer for "${code}"`).toBeTruthy();
  });

  it('is translated: only English reads as the English text', () => {
    expect(ARTUBE_DISCLAIMERS.en).toBe(ARTUBE_DISCLAIMER);
    const texts = Object.values(ARTUBE_DISCLAIMERS);
    expect(new Set(texts).size).toBe(texts.length);
    for (const [code, text] of Object.entries(ARTUBE_DISCLAIMERS)) if (code !== 'en') expect(text, code).not.toContain('Malfunction voids');
  });

  it('says the same four things in each: every text names the RTP and has four sentences', () => {
    for (const [code, text] of Object.entries(ARTUBE_DISCLAIMERS)) {
      expect(text, code).toContain('RTP');
      // Chinese and Japanese end a sentence with 。, Hindi, Bengali and Punjabi with the danda, Urdu with its own stop.
      const sentences = text.split(/[.।\u06d4](?:\s|$)|。/).filter((s) => s.trim());
      expect(sentences.length, `${code}: ${sentences.length} sentences`).toBe(4);
      expect(text.length, code).toBeGreaterThan(code === 'zh' || code === 'ja' || code === 'ko' ? 90 : 250);
      expect(text, code).not.toMatch(/[—–]/);
    }
  });

  it('is found by language code, whatever the region or the case', () => {
    expect(disclaimerFor('de')).toBe(ARTUBE_DISCLAIMERS.de);
    expect(disclaimerFor('pt-BR')).toBe(ARTUBE_DISCLAIMERS.pt);
    expect(disclaimerFor('ZH_cn')).toBe(ARTUBE_DISCLAIMERS.zh);
    expect(disclaimerFor(' fr ')).toBe(ARTUBE_DISCLAIMERS.fr);
  });

  it('falls back to English for a language it does not have', () => {
    for (const code of ['xx', 'sv', '', undefined, null]) expect(disclaimerFor(code)).toBe(ARTUBE_DISCLAIMER);
  });

  it('the nine the kit adds are found the same way', () => {
    expect(disclaimerFor('ta-IN')).toBe(ARTUBE_DISCLAIMERS.ta);
    expect(disclaimerFor('UR_pk')).toBe(ARTUBE_DISCLAIMERS.ur);
    expect(disclaimerFor('hi-IN')).toBe(ARTUBE_DISCLAIMERS.hi);
  });

  it('is the last block of the rules, in the language asked for', () => {
    for (const code of LANGUAGES) expect(legal({ language: code }), code).toBe(ARTUBE_DISCLAIMERS[code]);
    expect(legal()).toBe(ARTUBE_DISCLAIMER);
    expect(legal({ language: 'xx' })).toBe(ARTUBE_DISCLAIMER);
    const rules = buildSlotRules({ slot: null, modes: [], title: 'T', language: 'ja' }).rules ?? [];
    expect(rules[rules.length - 1]?.id).toBe('r-legal');
  });

  it("gives way to the operator's own wording", () => {
    expect(legal({ language: 'de', disclaimer: 'Operator text.' })).toBe('Operator text.');
    expect(legal({ language: 'de', disclaimer: '  ' })).toBe(ARTUBE_DISCLAIMERS.de);
  });
});
