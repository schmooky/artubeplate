// The game's thumbnails. Artube TRC ("Checklist #2") row 5: three variants, 301×180 (PNG or
// JPEG, at most 50 KB, plus its PSD), 400×535 (PNG or JPEG, at most 100 KB, plus its PSD) and
// 56×56 (PNG only). tools/thumbnails/check-thumbnails.mjs holds those numbers and fails a folder
// that does not meet them; tools/thumbnails/make-thumbnails.mjs ends every run with it.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { checkImage, checkPsd, checkThumbnails, imageInfo, THUMBNAILS, type ThumbnailSpec } from '../../../tools/thumbnails/check-thumbnails.mjs';

const ROOT = resolve(__dirname, '../../..');
const TEMPLATE = join(ROOT, 'packages/create-artubeplate/template/thumbnails');
const CHECK = join(ROOT, 'tools/thumbnails/check-thumbnails.mjs');

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n: number): number[] => [(n >>> 8) & 255, n & 255];
/** The head of a PNG of that size, padded to `bytes`. */
const png = (w: number, h: number, bytes = 64): Uint8Array => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(w), ...u32(h), 8, 6, 0, 0, 0, ...new Array(Math.max(0, bytes - 29)).fill(0)]);
/** The head of a JPEG of that size (an APP0 segment, then the frame header), padded to `bytes`. */
const jpeg = (w: number, h: number, bytes = 64): Uint8Array =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...u16(16), ...new Array(14).fill(0), 0xff, 0xc0, ...u16(17), 8, ...u16(h), ...u16(w), 3, ...new Array(Math.max(0, bytes - 30)).fill(0)]);
/** The head of a PSD of that size. */
const psd = (w: number, h: number): Uint8Array => Uint8Array.from([0x38, 0x42, 0x50, 0x53, ...u16(1), 0, 0, 0, 0, 0, 0, ...u16(3), ...u32(h), ...u32(w), ...u16(8), ...u16(3)]);

const spec = (name: string): ThumbnailSpec => THUMBNAILS.find((t) => t.name === name)!;
const WIDE = 'thumbnail-301x180';
const TALL = 'thumbnail-400x535';
const ICON = 'thumbnail-56x56';

describe('the thumbnails Artube asks for (TRC row 5)', () => {
  it('are three: 301×180 within 50 KB, 400×535 within 100 KB, both with a PSD, and a 56×56 PNG', () => {
    expect(THUMBNAILS.map((t) => [t.name, t.width, t.height, t.formats.slice().sort().join('|'), t.maxKB ?? null, t.psd])).toEqual([
      [WIDE, 301, 180, 'jpeg|png', 50, true],
      [TALL, 400, 535, 'jpeg|png', 100, true],
      [ICON, 56, 56, 'png', null, false],
    ]);
  });

  it('reads the format and the pixel size from the file itself', () => {
    expect(imageInfo(png(56, 56))).toEqual({ format: 'png', width: 56, height: 56 });
    expect(imageInfo(jpeg(301, 180))).toEqual({ format: 'jpeg', width: 301, height: 180 });
    expect(imageInfo(psd(400, 535))).toEqual({ format: 'psd', width: 400, height: 535 });
    expect(imageInfo(Uint8Array.from([1, 2, 3, 4]))).toBeNull();
    expect(imageInfo(new TextEncoder().encode('not an image at all, only some text'))).toBeNull();
  });

  it('passes an image at its size and within its limit', () => {
    expect(checkImage(spec(WIDE), jpeg(301, 180, 50 * 1024))).toEqual([]);
    expect(checkImage(spec(WIDE), png(301, 180, 1000))).toEqual([]);
    expect(checkImage(spec(TALL), jpeg(400, 535, 100 * 1024))).toEqual([]);
    expect(checkImage(spec(ICON), png(56, 56))).toEqual([]);
  });

  it('fails a file over its limit', () => {
    expect(checkImage(spec(WIDE), jpeg(301, 180, 50 * 1024 + 1), 'a.jpg')).toEqual(['a.jpg: is 50.0 KB, over the limit of 50 KB']);
    expect(checkImage(spec(TALL), jpeg(400, 535, 130 * 1024), 'b.jpg')).toEqual(['b.jpg: is 130.0 KB, over the limit of 100 KB']);
  });

  it('fails a wrong pixel size', () => {
    expect(checkImage(spec(WIDE), jpeg(300, 180), 'a.jpg')).toEqual(['a.jpg: is 300×180 px, and must be 301×180']);
    expect(checkImage(spec(ICON), png(64, 64), 'i.png')).toEqual(['i.png: is 64×64 px, and must be 56×56']);
    expect(checkPsd(spec(TALL), psd(535, 400), 't.psd')).toEqual(['t.psd: is 535×400 px, and must be 400×535']);
  });

  it('fails a wrong format: the 56×56 is a PNG only, whatever the file is called', () => {
    expect(checkImage(spec(ICON), jpeg(56, 56), 'thumbnail-56x56.png')).toEqual(['thumbnail-56x56.png: is a JPEG, and 56×56 must be PNG']);
    expect(checkImage(spec(WIDE), psd(301, 180), 'a.jpg')).toEqual(['a.jpg: not a JPEG or PNG image']);
    expect(checkPsd(spec(WIDE), jpeg(301, 180), 'a.psd')).toEqual(['a.psd: not a PSD']);
  });
});

describe("the template's thumbnails", () => {
  it('are all three variants, and meet the checklist', () => {
    expect(readdirSync(TEMPLATE).sort()).toEqual(['thumbnail-301x180.png', 'thumbnail-301x180.psd', 'thumbnail-400x535.png', 'thumbnail-400x535.psd', 'thumbnail-56x56.png']);
    expect(checkThumbnails(TEMPLATE).problems).toEqual([]);
    expect(imageInfo(readFileSync(join(TEMPLATE, 'thumbnail-56x56.png')))).toEqual({ format: 'png', width: 56, height: 56 });
  });
});

describe('the check as a command', () => {
  const run = (dir: string): { status: number | null; out: string } => {
    const r = spawnSync(process.execPath, [CHECK, dir], { encoding: 'utf8' });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const copyOf = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'thumbs-test-'));
    for (const f of readdirSync(TEMPLATE)) copyFileSync(join(TEMPLATE, f), join(dir, f));
    return dir;
  };

  it('exits with 0 on a folder that meets the checklist', () => {
    const r = run(TEMPLATE);
    expect(r.out).toContain('all 3 variants meet');
    expect(r.status).toBe(0);
  });

  it('exits with 1 and names the file when one is over its limit', () => {
    const dir = copyOf();
    writeFileSync(join(dir, 'thumbnail-301x180.jpg'), jpeg(301, 180, 60 * 1024));
    const r = run(dir);
    expect(r.status).toBe(1);
    expect(r.out).toContain('thumbnail-301x180.jpg: is 60.0 KB, over the limit of 50 KB');
  });

  it('exits with 1 when a pixel size is wrong', () => {
    const dir = copyOf();
    writeFileSync(join(dir, 'thumbnail-56x56.png'), png(57, 56));
    const r = run(dir);
    expect(r.status).toBe(1);
    expect(r.out).toContain('thumbnail-56x56.png: is 57×56 px, and must be 56×56');
  });

  it('exits with 1 when a variant or a PSD is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'thumbs-test-'));
    for (const f of ['thumbnail-301x180.png', 'thumbnail-400x535.png', 'thumbnail-400x535.psd']) copyFileSync(join(TEMPLATE, f), join(dir, f));
    const r = run(dir);
    expect(r.status).toBe(1);
    expect(r.out).toContain('thumbnail-56x56: missing (PNG, 56×56)');
    expect(r.out).toContain('thumbnail-301x180.psd: missing');
  });

  it('exits with 1 when the 56×56 is kept as a JPEG', () => {
    const dir = mkdtempSync(join(tmpdir(), 'thumbs-test-'));
    for (const f of readdirSync(TEMPLATE)) if (!f.includes('56x56')) copyFileSync(join(TEMPLATE, f), join(dir, f));
    writeFileSync(join(dir, 'thumbnail-56x56.jpg'), jpeg(56, 56));
    const r = run(dir);
    expect(r.status).toBe(1);
    expect(r.out).toContain('thumbnail-56x56.jpg: is a JPEG, and 56×56 must be PNG');
  });

  it('is what the thumbnails tool ends every run with', () => {
    const tool = readFileSync(join(ROOT, 'tools/thumbnails/make-thumbnails.mjs'), 'utf8');
    expect(tool).toContain("from './check-thumbnails.mjs'");
    expect(tool).toMatch(/process\.exitCode = reportThumbnails\(out\)/);
  });
});
