// Test helpers: build artifact folders in memory (or on disk) with real zstd, exactly as the Hub
// would receive them.
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { mkdtempSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bufferReader } from '../src/math/zstdFrame';
import type { ArtifactSource } from '../src/math/validate';
import { BookLines, type LoadedArtifact } from '../src/math/artifact';
import { defineBookReader, type BookStep } from '../src/analyze/reader';
import { loadArtifactDir } from '../src/node';

export const z = (s: string | Uint8Array): Uint8Array => new Uint8Array(zstdCompressSync(typeof s === 'string' ? Buffer.from(s) : s));

export type Files = Record<string, string | Uint8Array>;

/** An in-memory ArtifactSource. Strings are stored as-is (for index.json / plain files). */
export function memSource(files: Files): ArtifactSource {
  const bytes = (name: string): Uint8Array => {
    const f = files[name];
    if (f === undefined) throw new Error(`no such file ${name}`);
    return typeof f === 'string' ? new TextEncoder().encode(f) : f;
  };
  return {
    async list() {
      return Object.keys(files);
    },
    async size(name) {
      return bytes(name).length;
    },
    async text(name) {
      return new TextDecoder().decode(bytes(name));
    },
    async open(name) {
      return { read: bufferReader(bytes(name)), close: async () => {} };
    },
    async *lines(name) {
      const raw = bytes(name);
      const text = new TextDecoder('utf-8', { fatal: true }).decode(name.endsWith('.zst') ? zstdDecompressSync(raw) : raw);
      const parts = text.split('\n');
      if (parts.length && parts[parts.length - 1] === '') parts.pop();
      yield* parts;
    },
  };
}

export interface ModeSpec {
  name: string;
  cost: number;
  type?: string;
  rtp?: number;
  rows: Array<[number, number, number]>; // id, weight, multiplier
  books?: string[];
}

/** RTP (percent, 2 dp) of rows at a cost. */
export function rtpOf(rows: Array<[number, number, number]>, cost: number): number {
  const w = rows.reduce((s, r) => s + r[1], 0);
  const wm = rows.reduce((s, r) => s + r[1] * r[2], 0);
  return Math.round((wm / w / cost) * 100 * 100) / 100;
}

/** A complete, valid artifact for the given modes (books default to `{ payoutMultiplier }`). */
export function artifact(modes: ModeSpec[], extra: { betCredit?: number; config?: unknown } = {}): Files {
  const files: Files = {};
  const manifest = {
    settings: {
      betCredit: extra.betCredit ?? 100,
      gameModes: modes.map((m) => ({ name: m.name, cost: m.cost, type: m.type ?? 'None', rtp: m.rtp ?? rtpOf(m.rows, m.cost), volatility: 'High' })),
      config: extra.config ?? { schema: 'artubeplate/slot@1', board: { reels: 3, rows: 3 }, symbols: [{ id: 'A' }] },
    },
    modes: modes.map((m) => ({ name: m.name, events: `books_${m.name}.jsonl.zst`, weights: `lookUpTable_${m.name}_0.csv.zst` })),
  };
  files['index.json'] = JSON.stringify(manifest);
  for (const m of modes) {
    files[`lookUpTable_${m.name}_0.csv.zst`] = z(m.rows.map((r) => r.join(',')).join('\n'));
    files[`books_${m.name}.jsonl.zst`] = z((m.books ?? m.rows.map((r) => JSON.stringify({ id: r[0], payoutMultiplier: r[2], events: [] }))).join('\n'));
  }
  return files;
}

/** Write files into a fresh temp folder; returns its path. */
export function onDisk(files: Files, sub = ''): string {
  const dir = join(mkdtempSync(join(tmpdir(), 'artubeplate-')), sub);
  mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data);
  return dir;
}

export const TEMPLATE_MATH = join(__dirname, 'fixtures/lines-math'); // a lines game frozen for these tests; the showcase's own set has tests/showcase-math.test.ts

/** Load the showcase math through the browser loader (fetch + zstd), from disk. */
export function loadTemplateMath(): Promise<LoadedArtifact> {
  return loadArtifactDir(TEMPLATE_MATH);
}

export const templateFiles = (): string[] => readdirSync(TEMPLATE_MATH);

/**
 * The same lines game after its math was balanced for the analyzer (0.10x steps, a book at the
 * cap, an ante worth its price, 7,966 books). The analyzer's tests read their numbers off this
 * set; the tests that name rows (`base:5`) stay on TEMPLATE_MATH, where those rows are.
 */
export const BALANCED_MATH = join(__dirname, 'fixtures/lines-math-balanced');
export function loadBalancedMath(): Promise<LoadedArtifact> {
  return loadArtifactDir(BALANCED_MATH);
}

/** One step of a scripted round: label, belief key, money paid so far (stakes), mechanic. */
export type ScriptStep = [label: string, key: string, paid: number, mechanic?: string];
/** A scripted round: its weight, its steps (the last step's `paid` is the payout) and the feature win when the round has a feature. */
export interface ScriptRound {
  w: number;
  steps: ScriptStep[];
  feature?: number;
}

/** A reader for scripted books: each book line carries its own steps (`s`) and feature win (`f`). */
export const scriptedReader = defineBookReader({
  name: 'scripted',
  steps: (book) => (book as { s: ScriptStep[] }).s.map(([label, key, paid, mechanic]): BookStep => ({ label, key, paid, ...(mechanic ? { mechanic } : {}) })),
  roundFacts: (book) => {
    const { s, f } = book as { s: ScriptStep[]; f?: number };
    return f === undefined ? { feature: false } : { feature: true, featureWin: f, freeSpins: Math.max(1, s.filter((st) => st[3] === 'freeSpins').length) };
  },
});

/**
 * An artifact in memory with one mode "base" of the given rounds, at `price` stakes a round. The
 * declared RTP is the exact RTP of the rounds. `lines` replaces the scripted book lines (for a
 * game read by the default reader, with `config`).
 */
export function scriptedGame(rounds: ScriptRound[], price = 1, lines?: string[], config: unknown = {}): LoadedArtifact {
  const n = rounds.length;
  const multipliers = new Float64Array(n);
  const cumulative = new Float64Array(n);
  let total = 0;
  let money = 0;
  rounds.forEach((r, i) => {
    const x = r.steps[r.steps.length - 1]![2];
    multipliers[i] = Math.round(x * 100);
    total += r.w;
    money += r.w * x;
    cumulative[i] = total;
  });
  const rtp = (money / total / price) * 100;
  const books = lines ?? rounds.map((r, i) => JSON.stringify({ id: i, s: r.steps, ...(r.feature !== undefined ? { f: r.feature } : {}) }));
  return {
    manifest: { settings: { betCredit: 100, gameModes: [{ name: 'base', cost: price * 100, rtp, type: 'None' }], config }, modes: [{ name: 'base', events: 'books_base.jsonl.zst', weights: 'lookUpTable_base_0.csv.zst' }] },
    betCredit: 100,
    modes: new Map([['base', { name: 'base', type: 'None', cost: price * 100, rtp, priceMultiplier: price, multipliers, cumulative, totalWeight: total, books: BookLines.of(books) }]]),
    gameModes: [],
  } as unknown as LoadedArtifact;
}
