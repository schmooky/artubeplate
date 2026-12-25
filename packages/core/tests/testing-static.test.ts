// The static checks of the TRC: what can be read off a game's folder without running it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { THUMBNAILS, pictureSize, staticChecks } from '../src/testing/node/static';

const TEMPLATE = join(__dirname, '../../create-artubeplate/template');
const scratch = mkdtempSync(join(tmpdir(), 'artubeplate-static-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/** The first bytes of a PNG, a JPEG and a PSD of a given size: all a size check reads. */
function png(width: number, height: number, bytes = 400): Uint8Array {
  const b = new Uint8Array(Math.max(bytes, 33));
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}
function jpeg(width: number, height: number, bytes = 400): Uint8Array {
  const b = new Uint8Array(Math.max(bytes, 40));
  // SOI, an APP0 segment of 16 bytes, then SOF0 with the size
  b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  b.set([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255], 20);
  return b;
}
function psd(width: number, height: number): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x38, 0x42, 0x50, 0x53, 0, 1]);
  new DataView(b.buffer).setUint32(14, height);
  new DataView(b.buffer).setUint32(18, width);
  return b;
}

describe('pictureSize', () => {
  it('reads the size of a PNG, a JPEG and a PSD off its header', () => {
    expect(pictureSize(png(56, 56))).toEqual({ kind: 'png', width: 56, height: 56 });
    expect(pictureSize(jpeg(301, 180))).toEqual({ kind: 'jpeg', width: 301, height: 180 });
    expect(pictureSize(psd(400, 535))).toEqual({ kind: 'psd', width: 400, height: 535 });
    expect(pictureSize(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});

describe('thumbnails (TRC 5)', () => {
  const folder = (name: string, files: Record<string, Uint8Array>): string => {
    const root = join(scratch, name);
    mkdirSync(join(root, 'thumbnails'), { recursive: true });
    for (const [file, data] of Object.entries(files)) writeFileSync(join(root, 'thumbnails', file), data);
    return root;
  };
  const full = { 'a.jpg': jpeg(301, 180), 'a.psd': psd(301, 180), 'b.png': png(400, 535), 'b.psd': psd(400, 535), 'icon.png': png(56, 56) };

  it('the checklist wants three: 301x180 and 400x535 with their PSD, and a 56x56 PNG', () => {
    expect(THUMBNAILS.map((t) => `${t.width}x${t.height}`)).toEqual(['301x180', '400x535', '56x56']);
  });

  it('passes with all three, whatever the files are called', async () => {
    expect((await staticChecks({ root: folder('full', full) }))['static:thumbnails']).toMatchObject({ status: 'pass' });
  });

  it('fails without the 56x56 PNG, without a PSD, and with a picture over its size limit', async () => {
    const { 'icon.png': _icon, ...noIcon } = full;
    expect((await staticChecks({ root: folder('no-icon', noIcon) }))['static:thumbnails']).toMatchObject({ status: 'fail', note: expect.stringContaining('56x56') });
    const { 'a.psd': _psd, ...noPsd } = full;
    expect((await staticChecks({ root: folder('no-psd', noPsd) }))['static:thumbnails']).toMatchObject({ status: 'fail', note: expect.stringMatching(/301x180.*PSD/i) });
    const heavy = { ...full, 'a.jpg': jpeg(301, 180, 51 * 1024) };
    expect((await staticChecks({ root: folder('heavy', heavy) }))['static:thumbnails']).toMatchObject({ status: 'fail', note: expect.stringMatching(/50 KB/) });
    // a 56x56 JPEG is not the PNG the checklist asks for
    const wrongKind = { ...noIcon, 'icon.jpg': jpeg(56, 56) };
    expect((await staticChecks({ root: folder('wrong-kind', wrongKind) }))['static:thumbnails']).toMatchObject({ status: 'fail' });
  });

  it('fails with no thumbnails folder at all', async () => {
    mkdirSync(join(scratch, 'empty'), { recursive: true });
    expect((await staticChecks({ root: join(scratch, 'empty') }))['static:thumbnails']).toMatchObject({ status: 'fail', note: expect.stringContaining('no thumbnails folder') });
  });
});

describe('the showcase', () => {
  it('ships the three thumbnails the checklist asks for', async () => {
    const checks = await staticChecks({ root: TEMPLATE });
    expect(Object.keys(checks).sort()).toEqual(['static:buy-options', 'static:languages', 'static:math.rtp', 'static:thumbnails']);
    expect(checks['static:thumbnails']).toMatchObject({ status: 'pass' });
  });

  it('speaks every language it claims: no text of the kit, the game or the math is left in English', async () => {
    const checks = await staticChecks({ root: TEMPLATE });
    expect(checks['static:languages']).toMatchObject({ status: 'pass' });
    expect(checks['static:languages']!.note).toMatch(/texts of the kit and 47 of the game in each/);
  });

  it('a game with English words only fails the language row, which names the keys and the two ways out', async () => {
    const checks = await staticChecks({ root: TEMPLATE, locales: join(scratch, 'empty') });
    expect(checks['static:languages']).toMatchObject({ status: 'fail' });
    expect(checks['static:languages']!.note).toMatch(/math\.symbol\.H1/);
    expect(checks['static:languages']!.note).toMatch(/languages/);
    expect((await staticChecks({ root: TEMPLATE, locales: join(scratch, 'empty'), languages: ['en'] }))['static:languages']).toMatchObject({ status: 'pass' });
  });

  it('the lines game speaks the 27 languages its src/languages.json lists, its sample math included', async () => {
    const lines = join(TEMPLATE, '..', 'template-lines');
    const row = (await staticChecks({ root: lines }))['static:languages'];
    expect(row).toMatchObject({ status: 'pass' });
    expect(row!.note).toMatch(/^en, es, pt, .*ur: \d+ texts of the kit and \d+ of the game in each/);
  });

  it('the list in src/languages.json is what the row checks: English alone passes with no other texts, a code added too early fails by key', async () => {
    const root = join(scratch, 'own-math');
    mkdirSync(join(root, 'src', 'locales'), { recursive: true });
    writeFileSync(join(root, 'src', 'languages.json'), '["en"]');
    expect((await staticChecks({ root, math: join(TEMPLATE, 'math') }))['static:languages']).toMatchObject({ status: 'pass', note: expect.stringMatching(/^en:/) });
    writeFileSync(join(root, 'src', 'languages.json'), '["en", "de"]');
    expect((await staticChecks({ root, math: join(TEMPLATE, 'math') }))['static:languages']).toMatchObject({ status: 'fail', note: expect.stringContaining('math.') });
  });

  it('a src/languages.json that is not a list of codes fails the row with the reason', async () => {
    const root = join(scratch, 'bad-list');
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'languages.json'), '{"en": true}');
    expect((await staticChecks({ root, math: join(TEMPLATE, 'math') }))['static:languages']).toMatchObject({ status: 'fail', note: expect.stringContaining('list of language codes') });
  });

  it('its bonus can be bought, and its math passes the validator with every RTP inside 95 to 98%', async () => {
    const checks = await staticChecks({ root: TEMPLATE });
    expect(checks['static:buy-options']).toMatchObject({ status: 'pass' });
    expect(checks['static:math.rtp']).toMatchObject({ status: 'pass' });
    expect(checks['static:math.rtp']!.note).toMatch(/base \d\d\.\d\d%/);
  });

  it('a folder with no math fails the math rows instead of passing them unseen', async () => {
    const checks = await staticChecks({ root: join(scratch, 'empty') });
    expect(checks['static:math.rtp']!.status).toBe('fail');
    expect(checks['static:buy-options']!.status).toBe('fail');
  });
});
