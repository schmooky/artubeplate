// What a font file holds, read without a font library: which characters (its `cmap` table) and
// which weights (the `wght` axis of a variable font, else the one weight of `OS/2`). Enough for
// the theme's checks. It reads .ttf, .otf, .woff and .woff2. A collection (.ttc) or a file it
// cannot parse gives null, and the checks that need it are skipped.
//
// Node only: a .woff is zlib and a .woff2 is Brotli, both from `node:zlib`.

import { brotliDecompressSync, inflateSync } from 'node:zlib';

export interface FontFileInfo {
  /** The weights the file holds: one value twice, or a variable font's range. */
  weights?: [number, number];
  /** Whether the file maps a character to a glyph. */
  has(codePoint: number): boolean;
}

// The tags a .woff2 directory names by number (the WOFF2 specification, section 5.1).
const KNOWN_TAGS =
  'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'.match(
    /.{4}(?: |$)/g,
  )!.map((t) => t.slice(0, 4));

const WANTED = ['cmap', 'fvar', 'OS/2'];

type Tables = Map<string, Buffer>;

function sfntTables(b: Buffer): Tables {
  const out: Tables = new Map();
  const count = b.readUInt16BE(4);
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    const tag = b.toString('latin1', at, at + 4);
    if (WANTED.includes(tag)) out.set(tag, b.subarray(b.readUInt32BE(at + 8), b.readUInt32BE(at + 8) + b.readUInt32BE(at + 12)));
  }
  return out;
}

function woffTables(b: Buffer): Tables {
  const out: Tables = new Map();
  const count = b.readUInt16BE(12);
  for (let i = 0; i < count; i++) {
    const at = 44 + i * 20;
    const tag = b.toString('latin1', at, at + 4);
    if (!WANTED.includes(tag)) continue;
    const offset = b.readUInt32BE(at + 4);
    const packed = b.readUInt32BE(at + 8);
    const length = b.readUInt32BE(at + 12);
    const data = b.subarray(offset, offset + packed);
    out.set(tag, packed < length ? inflateSync(data) : data);
  }
  return out;
}

function woff2Tables(b: Buffer): Tables | null {
  if (b.toString('latin1', 4, 8) === 'ttcf') return null;
  const count = b.readUInt16BE(12);
  const packedSize = b.readUInt32BE(20);
  let at = 48;
  const base128 = (): number => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = b[at++]!;
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) break;
    }
    return value;
  };
  const entries: { tag: string; length: number }[] = [];
  for (let i = 0; i < count; i++) {
    const flags = b[at++]!;
    let tag = KNOWN_TAGS[flags & 0x3f];
    if ((flags & 0x3f) === 63) {
      tag = b.toString('latin1', at, at + 4);
      at += 4;
    }
    const version = flags >> 6;
    const original = base128();
    // glyf and loca are transformed at version 0, every other table at any version but 0
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
    entries.push({ tag: tag ?? '', length: transformed ? base128() : original });
  }
  const data = brotliDecompressSync(b.subarray(at, at + packedSize));
  const out: Tables = new Map();
  let offset = 0;
  for (const e of entries) {
    if (WANTED.includes(e.tag)) out.set(e.tag, data.subarray(offset, offset + e.length));
    offset += e.length;
  }
  return out;
}

type Lookup = (codePoint: number) => boolean;

/** One lookup per Unicode subtable of formats 4 and 12, the two every web font uses. */
function cmapLookups(cmap: Buffer): Lookup[] {
  const lookups: Lookup[] = [];
  const count = cmap.readUInt16BE(2);
  const seen = new Set<number>();
  for (let i = 0; i < count; i++) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const encoding = cmap.readUInt16BE(6 + i * 8);
    const off = cmap.readUInt32BE(8 + i * 8);
    if (!(platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10))) || seen.has(off)) continue;
    seen.add(off);
    const format = cmap.readUInt16BE(off);
    if (format === 4) {
      const segs = cmap.readUInt16BE(off + 6) / 2;
      const ends = off + 14;
      const starts = ends + segs * 2 + 2;
      const deltas = starts + segs * 2;
      const ranges = deltas + segs * 2;
      lookups.push((cp) => {
        if (cp > 0xffff) return false;
        for (let s = 0; s < segs; s++) {
          if (cp > cmap.readUInt16BE(ends + s * 2)) continue;
          const start = cmap.readUInt16BE(starts + s * 2);
          if (cp < start) return false;
          const delta = cmap.readUInt16BE(deltas + s * 2);
          const range = cmap.readUInt16BE(ranges + s * 2);
          if (range === 0) return ((cp + delta) & 0xffff) !== 0;
          const at = ranges + s * 2 + range + (cp - start) * 2;
          return at + 2 <= cmap.length && cmap.readUInt16BE(at) !== 0;
        }
        return false;
      });
    } else if (format === 12) {
      const groups = cmap.readUInt32BE(off + 12);
      lookups.push((cp) => {
        let lo = 0;
        let hi = groups - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const g = off + 16 + mid * 12;
          if (cp < cmap.readUInt32BE(g)) hi = mid - 1;
          else if (cp > cmap.readUInt32BE(g + 4)) lo = mid + 1;
          else return cmap.readUInt32BE(g + 8) + (cp - cmap.readUInt32BE(g)) !== 0;
        }
        return false;
      });
    }
  }
  return lookups;
}

function weightsOf(tables: Tables): [number, number] | undefined {
  const fvar = tables.get('fvar');
  if (fvar && fvar.length >= 16) {
    const axes = fvar.readUInt16BE(4);
    const count = fvar.readUInt16BE(8);
    const size = fvar.readUInt16BE(10);
    for (let i = 0; i < count; i++) {
      const at = axes + i * size;
      if (fvar.toString('latin1', at, at + 4) === 'wght') return [Math.round(fvar.readInt32BE(at + 4) / 65536), Math.round(fvar.readInt32BE(at + 12) / 65536)];
    }
  }
  const os2 = tables.get('OS/2');
  if (os2 && os2.length >= 6) {
    const w = os2.readUInt16BE(4);
    if (w >= 1 && w <= 1000) return [w, w];
  }
  return undefined;
}

/** Read a font file's bytes. Null when it is not a single font this reader knows. */
export function readFontFile(bytes: Uint8Array): FontFileInfo | null {
  try {
    const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (b.length < 48) return null;
    const signature = b.toString('latin1', 0, 4);
    const tables = signature === 'wOF2' ? woff2Tables(b) : signature === 'wOFF' ? woffTables(b) : signature === 'OTTO' || signature === 'true' || b.readUInt32BE(0) === 0x00010000 ? sfntTables(b) : null;
    const cmap = tables?.get('cmap');
    if (!tables || !cmap) return null;
    const lookups = cmapLookups(cmap);
    if (!lookups.length) return null;
    const weights = weightsOf(tables);
    return { ...(weights ? { weights } : {}), has: (cp) => lookups.some((find) => find(cp)) };
  } catch {
    // a truncated or damaged file: nothing is known about it
    return null;
  }
}
