// What Artube's review asks of a game's thumbnails, and a check of a folder against it.
//
//   node tools/thumbnails/check-thumbnails.mjs <thumbnails dir>
//
// Artube's TRC ("Game Thumbnail Assets") asks for three variants:
//   301×180  PNG or JPEG, at most 50 KB, plus the source PSD (no size limit)
//   400×535  PNG or JPEG, at most 100 KB, plus the source PSD (no size limit)
//   56×56    PNG only
// The check reads each file's own header for its format and pixel size (a file named .png that
// holds a JPEG fails) and exits with 1 when a variant is missing, has the wrong pixel size or
// format, or is over its limit. `make-thumbnails.mjs` runs it on what it wrote. No dependencies.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The three variants. `formats` are the image formats allowed; `maxKB` is in units of 1024 bytes. */
export const THUMBNAILS = [
  { name: 'thumbnail-301x180', width: 301, height: 180, formats: ['jpeg', 'png'], maxKB: 50, psd: true },
  { name: 'thumbnail-400x535', width: 400, height: 535, formats: ['jpeg', 'png'], maxKB: 100, psd: true },
  { name: 'thumbnail-56x56', width: 56, height: 56, formats: ['png'], psd: false },
];

/** The file endings a format is saved under. */
const ENDINGS = { jpeg: ['jpg', 'jpeg'], png: ['png'] };

/**
 * The format and pixel size of an image, read from its header: PNG, JPEG or PSD. `null` for
 * anything else, and for a file cut short before its size.
 */
export function imageInfo(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const u16 = (i) => (b[i] << 8) | b[i + 1];
  const u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  // PNG: the signature, then the IHDR chunk with the width and the height.
  if (b.length >= 24 && u32(0) === 0x89504e47 && u32(4) === 0x0d0a1a0a && u32(12) === 0x49484452) return { format: 'png', width: u32(16), height: u32(20) };
  // PSD: "8BPS", version 1, the height before the width.
  if (b.length >= 22 && u32(0) === 0x38425053 && u16(4) === 1) return { format: 'psd', width: u32(18), height: u32(14) };
  // JPEG: walk the segments to the frame header (SOF0 to SOF15, without DHT, JPG and DAC).
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker === 0xff) {
        i += 1;
        continue;
      }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { format: 'jpeg', width: u16(i + 7), height: u16(i + 5) };
      // Markers that stand alone carry no length.
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) i += 2;
      else i += 2 + u16(i + 2);
    }
  }
  return null;
}

const kb = (bytes) => (bytes / 1024).toFixed(1);
/** "JPEG or PNG". */
const allowed = (spec) => spec.formats.map((f) => f.toUpperCase()).join(' or ');

/**
 * What is wrong with one image of a variant: the list is empty when it meets the checklist.
 * `file` is only for the message.
 */
export function checkImage(spec, bytes, file = spec.name) {
  const problems = [];
  const info = imageInfo(bytes);
  if (!info || info.format === 'psd') return [`${file}: not a ${allowed(spec)} image`];
  if (!spec.formats.includes(info.format)) problems.push(`${file}: is a ${info.format.toUpperCase()}, and ${spec.width}×${spec.height} must be ${allowed(spec)}`);
  if (info.width !== spec.width || info.height !== spec.height) problems.push(`${file}: is ${info.width}×${info.height} px, and must be ${spec.width}×${spec.height}`);
  if (spec.maxKB && bytes.length > spec.maxKB * 1024) problems.push(`${file}: is ${kb(bytes.length)} KB, over the limit of ${spec.maxKB} KB`);
  return problems;
}

/** What is wrong with a variant's source PSD. */
export function checkPsd(spec, bytes, file = `${spec.name}.psd`) {
  const info = imageInfo(bytes);
  if (!info || info.format !== 'psd') return [`${file}: not a PSD`];
  if (info.width !== spec.width || info.height !== spec.height) return [`${file}: is ${info.width}×${info.height} px, and must be ${spec.width}×${spec.height}`];
  return [];
}

/**
 * Check a folder: every variant there, in an allowed format, at its pixel size, within its limit,
 * with its PSD where one is asked. Returns `{ problems, files }`: the problems (empty when the
 * folder meets the checklist) and a line per file found, for a report.
 */
export function checkThumbnails(dir) {
  const problems = [];
  const files = [];
  for (const spec of THUMBNAILS) {
    const found = spec.formats.flatMap((f) => ENDINGS[f]).map((ending) => `${spec.name}.${ending}`).filter((f) => existsSync(join(dir, f)));
    if (!found.length) problems.push(`${spec.name}: missing (${allowed(spec)}, ${spec.width}×${spec.height}${spec.maxKB ? `, at most ${spec.maxKB} KB` : ''})`);
    for (const file of found) {
      const bytes = readFileSync(join(dir, file));
      const info = imageInfo(bytes);
      files.push(`${file}: ${info ? `${info.format.toUpperCase()} ${info.width}×${info.height}` : 'unreadable'}, ${kb(bytes.length)} KB${spec.maxKB ? ` (limit ${spec.maxKB})` : ''}`);
      problems.push(...checkImage(spec, bytes, file));
    }
    // A variant kept in the wrong format (a 56×56 JPEG) is a problem of its own, not a missing file.
    for (const ending of Object.values(ENDINGS).flat()) {
      const file = `${spec.name}.${ending}`;
      if (!found.includes(file) && existsSync(join(dir, file))) problems.push(...checkImage(spec, readFileSync(join(dir, file)), file));
    }
    if (spec.psd) {
      const file = `${spec.name}.psd`;
      if (!existsSync(join(dir, file))) problems.push(`${file}: missing (the source PSD of ${spec.width}×${spec.height})`);
      else {
        const bytes = readFileSync(join(dir, file));
        files.push(`${file}: PSD, ${kb(bytes.length)} KB`);
        problems.push(...checkPsd(spec, bytes, file));
      }
    }
  }
  return { problems, files };
}

/** Print the report of a folder and return the exit code: 0 when it meets the checklist, else 1. */
export function reportThumbnails(dir, log = console.log, fail = console.error) {
  const { problems, files } = checkThumbnails(dir);
  for (const line of files) log(line);
  if (!problems.length) {
    log(`thumbnails: all ${THUMBNAILS.length} variants meet Artube's checklist`);
    return 0;
  }
  fail(`thumbnails: ${problems.length} problem${problems.length > 1 ? 's' : ''} (Artube TRC, Game Thumbnail Assets)`);
  for (const p of problems) fail(`  ${p}`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: node tools/thumbnails/check-thumbnails.mjs <thumbnails dir>');
    process.exit(2);
  }
  process.exit(reportThumbnails(resolve(dir)));
}
