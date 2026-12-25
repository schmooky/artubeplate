// The rows of Artube's checklist that are read off the project's files, not off a running game:
// the thumbnails (row 5), a buy option for every bonus feature of the math (row 39) and the RTP
// (row 68). Node only: `artubeplate trc check` and the Playwright TRC suite call it.

import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { loadArtifactDir, validateDir } from '../../node';
import { pickCases } from '../cases';
import { trcKey, type TrcCheckResult } from '../trc';
import { EN, KIT_LANGUAGES, primaryLanguage } from '../../i18n';
import { languageGaps, languageGapsNote, loadKitLanguages } from '../../i18n/check';
import { mathTexts } from '../../i18n/math';

export interface StaticCheckOptions {
  /** The game's folder. */
  root: string;
  /** Its math folder. Default `<root>/math`. */
  math?: string;
  /** Where its thumbnails are. Default `<root>/thumbnails`. */
  thumbnails?: string;
  /** The languages the game claims (`GameConfig.languages`). Default: the codes in `<root>/src/languages.json` when the game has that file, else the kit's 27. */
  languages?: readonly string[];
  /** Where its own texts are, a `<code>.json` per language. Default `<root>/src/locales`. */
  locales?: string;
}

interface Picture {
  file: string;
  kind: 'png' | 'jpeg' | 'psd';
  width: number;
  height: number;
  bytes: number;
}

/** The size of a PNG, a JPEG or a PSD, from its header. Null for anything else. */
export function pictureSize(data: Uint8Array): { kind: Picture['kind']; width: number; height: number } | null {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length >= 24 && v.getUint32(0) === 0x89504e47) return { kind: 'png', width: v.getUint32(16), height: v.getUint32(20) };
  if (data.length >= 26 && v.getUint32(0) === 0x38425053) return { kind: 'psd', height: v.getUint32(14), width: v.getUint32(18) };
  if (data.length >= 4 && v.getUint16(0) === 0xffd8) {
    let at = 2;
    while (at + 9 < data.length) {
      if (data[at] !== 0xff) return null;
      const marker = data[at + 1]!;
      // the frame headers: SOF0 to SOF15, without the tables that share the range
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { kind: 'jpeg', height: v.getUint16(at + 5), width: v.getUint16(at + 7) };
      at += 2 + v.getUint16(at + 2);
    }
  }
  return null;
}

/** What Artube asks for: the picture's size, its formats, its weight, and whether it comes with a PSD. */
export const THUMBNAILS = [
  { width: 301, height: 180, kinds: ['png', 'jpeg'], maxBytes: 50 * 1024, psd: true },
  { width: 400, height: 535, kinds: ['png', 'jpeg'], maxBytes: 100 * 1024, psd: true },
  { width: 56, height: 56, kinds: ['png'], maxBytes: null, psd: false },
] as const;

async function thumbnails(dir: string): Promise<TrcCheckResult> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return { status: 'fail', note: `no thumbnails folder at ${dir}` };
  }
  const pictures: Picture[] = [];
  for (const name of names) {
    if (!['.png', '.jpg', '.jpeg', '.psd'].includes(extname(name).toLowerCase())) continue;
    const file = join(dir, name);
    const size = pictureSize(await readFile(file));
    if (size) pictures.push({ file: name, ...size, bytes: (await stat(file)).size });
  }
  const missing: string[] = [];
  for (const want of THUMBNAILS) {
    const size = `${want.width}x${want.height}`;
    const same = pictures.filter((p) => p.width === want.width && p.height === want.height);
    const image = same.filter((p) => (want.kinds as readonly string[]).includes(p.kind));
    if (!image.length) missing.push(`no ${size} ${want.kinds.join(' or ').toUpperCase()}`);
    else if (want.maxBytes !== null && !image.some((p) => p.bytes <= want.maxBytes!)) missing.push(`${image[0]!.file} is ${Math.ceil(image[0]!.bytes / 1024)} KB, over the ${want.maxBytes / 1024} KB limit`);
    if (want.psd && !same.some((p) => p.kind === 'psd')) missing.push(`no ${size} PSD`);
  }
  return missing.length ? { status: 'fail', note: missing.join('; ') } : { status: 'pass', note: `${pictures.length} pictures in ${dir}` };
}

async function buyOptions(dir: string): Promise<TrcCheckResult> {
  const math = await loadArtifactDir(dir);
  const cases = await pickCases(math);
  const played = cases.filter((c) => c.modeType !== 'Purchase' && c.feature);
  if (!played.length) return { status: 'pass', note: 'the math has no bonus feature to buy' };
  const bought = cases.filter((c) => c.modeType === 'Purchase' && c.feature);
  if (!bought.length) return { status: 'fail', note: `the math has a bonus (${played[0]!.id}) and no mode of type Purchase that starts it` };
  // One buy option a feature: a feature is told from another by the events only its books have.
  const signature = (events: string[]): string => events.filter((e) => /feature|bonus|free|hold|wheel|pick/i.test(e)).sort().join('+');
  const need = new Set(played.map((c) => signature(c.events)));
  const have = new Set(bought.map((c) => signature(c.events)));
  const lacking = [...need].filter((s) => s && !have.has(s));
  if (lacking.length) return { status: 'fail', note: `no buy option starts the feature with the events ${lacking.join(', ')}` };
  return { status: 'pass', note: `${[...new Set(bought.map((c) => c.mode))].join(', ')} buy${have.size === 1 ? 's' : ''} the bonus` };
}

async function rtp(dir: string): Promise<TrcCheckResult> {
  // The validator recomputes every mode's RTP from its weights and compares it with the declared one.
  const report = await validateDir(dir);
  const problems: string[] = report.issues.filter((i) => i.level === 'error').map((i) => i.message);
  for (const m of report.modes) {
    if (m.actualRtp < 95 || m.actualRtp > 98) problems.push(`${m.name}: RTP ${m.actualRtp.toFixed(2)}% is outside 95 to 98%`);
    else if (!m.passed && !problems.length) problems.push(`${m.name}: failed validation (declared ${m.declaredRtp}%, computed ${m.actualRtp.toFixed(2)}%)`);
  }
  if (problems.length) return { status: 'fail', note: problems.slice(0, 4).join('; ') };
  return { status: 'pass', note: report.modes.map((m) => `${m.name} ${m.actualRtp.toFixed(2)}%`).join(', ') };
}

/**
 * Rows 48 and 67: in every language the game claims, no text of the kit, of the game
 * (`<locales>/en.json`) or of the math's config reads in English.
 */
async function languages(mathDir: string, localesDir: string, claimed: readonly string[]): Promise<TrcCheckResult> {
  const messages: Record<string, Record<string, string>> = {};
  for (const file of await readdir(localesDir).catch(() => [] as string[])) {
    if (extname(file) !== '.json') continue;
    messages[primaryLanguage(file.slice(0, -5))] = JSON.parse(await readFile(join(localesDir, file), 'utf8')) as Record<string, string>;
  }
  const index = JSON.parse(await readFile(join(mathDir, 'index.json'), 'utf8')) as { settings?: { config?: unknown }; config?: unknown };
  const config = index.settings?.config ?? index.config;
  const codes = [...new Set(claimed.map(primaryLanguage))];
  const gaps = languageGaps({ languages: codes, messages, config, kit: await loadKitLanguages(codes) });
  const note = languageGapsNote(gaps);
  if (note) return { status: 'fail', note };
  const own = Object.keys(messages.en ?? {}).length + Object.keys(mathTexts(config)).length;
  return { status: 'pass', note: `${codes.join(', ')}: ${Object.keys(EN).length} texts of the kit and ${own} of the game in each` };
}

/** The codes a game lists in `src/languages.json`, or null where it has no such list. */
async function claimedLanguages(root: string): Promise<string[] | null> {
  const raw = await readFile(join(root, 'src', 'languages.json'), 'utf8').catch(() => null);
  if (raw === null) return null;
  const list: unknown = JSON.parse(raw);
  if (!Array.isArray(list) || !list.every((code) => typeof code === 'string')) throw new Error('src/languages.json must be a list of language codes, like ["en", "de"]');
  return list as string[];
}

const guarded = async (run: () => Promise<TrcCheckResult>): Promise<TrcCheckResult> => {
  try {
    return await run();
  } catch (e) {
    return { status: 'fail', note: e instanceof Error ? e.message : String(e) };
  }
};

/** Run the checks on a game's folder. The result is keyed for `trcReport({ checks })`. */
export async function staticChecks(options: StaticCheckOptions): Promise<Record<string, TrcCheckResult>> {
  const math = options.math ?? join(options.root, 'math');
  return {
    [trcKey('static', 'thumbnails')]: await guarded(() => thumbnails(options.thumbnails ?? join(options.root, 'thumbnails'))),
    [trcKey('static', 'buy-options')]: await guarded(() => buyOptions(math)),
    [trcKey('static', 'math.rtp')]: await guarded(() => rtp(math)),
    [trcKey('static', 'languages')]: await guarded(async () => languages(math, options.locales ?? join(options.root, 'src', 'locales'), options.languages ?? (await claimedLanguages(options.root)) ?? KIT_LANGUAGES)),
  };
}
