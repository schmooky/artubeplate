// The package is built twice into one dist/ (browser entries, then Node entries). A chunk the two
// builds share by name with different export names breaks whichever was written first: the CLI
// once died with "artubeBookReader is not a function". This reads the built files and checks that
// every import between them names an export its target really has. Skipped when nothing is built.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIST = resolve(__dirname, '../dist');
const built = existsSync(join(DIST, 'cli.js')) && existsSync(join(DIST, 'index.js'));

function exportsOf(source: string): Set<string> {
  const names = new Set<string>();
  for (const m of source.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1]!.split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim().replace(/^type\s+/, '');
      if (name) names.add(name);
    }
  }
  for (const m of source.matchAll(/export\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|const|let|class|interface|type|enum)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]!);
  if (/export\s+default\b/.test(source)) names.add('default');
  if (/export\s*\*\s*from/.test(source)) names.add('*');
  return names;
}

describe.skipIf(!built)('the built package', () => {
  it('every import between built files names an export the target has', () => {
    const files = readdirSync(DIST).filter((f) => f.endsWith('.js') || f.endsWith('.d.ts'));
    const sources = new Map(files.map((f) => [f, readFileSync(join(DIST, f), 'utf8')]));
    const exported = new Map([...sources].map(([f, source]) => [f, exportsOf(source)]));
    const wrong: string[] = [];
    let checked = 0;
    for (const [file, source] of sources) {
      for (const m of source.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']\.\/([^"']+)["']/g)) {
        const target = file.endsWith('.d.ts') ? m[2]!.replace(/\.js$/, '.d.ts') : m[2]!;
        const have = exported.get(target);
        if (!have) {
          wrong.push(`${file} imports ./${m[2]}, which is not in dist`);
          continue;
        }
        if (have.has('*')) continue;
        for (const part of m[1]!.split(',')) {
          const name = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]?.trim();
          if (!name) continue;
          checked++;
          if (!have.has(name)) wrong.push(`${file} imports "${name}" from ./${m[2]}, which does not export it`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(checked).toBeGreaterThan(100);
  });

  it('the Node build keeps its shared chunks apart from the browser build', () => {
    const cli = readFileSync(join(DIST, 'cli.js'), 'utf8');
    const chunks = [...cli.matchAll(/from\s*["']\.\/([^"']+-[0-9a-f]{8}\.js)["']/g)].map((m) => m[1]!);
    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks) expect(chunk, chunk).toMatch(/^node-/);
  });
});
