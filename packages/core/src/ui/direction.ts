// Which way a language is written. The HUD bar mirrors for the right-to-left ones (see
// docs/SILK_HUD.md#right-to-left); the canvas menu reads its own text instead (docs/MENU.md).

export type TextDir = 'ltr' | 'rtl';

/** Languages written right to left, by their ISO 639 code (`iw` is Hebrew's old code). */
const RTL_LANGUAGES = new Set(['ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'iw', 'ks', 'ps', 'sd', 'syr', 'ug', 'ur', 'yi']);

/** Right-to-left scripts, by their ISO 15924 code in lower case. */
const RTL_SCRIPTS = new Set(['adlm', 'arab', 'hebr', 'mand', 'nkoo', 'rohg', 'samr', 'syrc', 'thaa']);

/**
 * The direction `language` is written in: `ar`, `he`, `fa`, `ur` and their kin give `rtl`, the
 * rest `ltr`. Takes a bare code (`ar`) or a tag (`ar-EG`, `fa_IR`). A script subtag wins over the
 * language: `az-Arab` is `rtl`, `ks-Deva` is `ltr`.
 */
export function directionOf(language: string): TextDir {
  const parts = language.trim().toLowerCase().split(/[-_]/);
  const script = parts.slice(1).find((p) => p.length === 4 && /^[a-z]+$/.test(p));
  if (script) return RTL_SCRIPTS.has(script) ? 'rtl' : 'ltr';
  return RTL_LANGUAGES.has(parts[0] ?? '') ? 'rtl' : 'ltr';
}
