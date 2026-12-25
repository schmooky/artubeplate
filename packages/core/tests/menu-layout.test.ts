// Where the canvas menu puts things: the frame on the screen, the tabs, and a section's blocks
// as draw operations. All of it is pure, so text is measured with fixed-width letters here.

import { describe, expect, it } from 'vitest';
import { chunkInView, chunkPage, fitLine, hitPage, layoutFrame, layoutPage, layoutTabs, sliderAt, type DrawOp, type MenuPage, type TextOp } from '../src/menu/layout';
import { blockText, controlsOf, hasMarkup, menuDir, menuValue, plainText, resolveDir, rich, sliderPosition, sliderText, sliderValueAt, strongDir, type MenuBlock, type MenuSection, type SliderBlock } from '../src/menu/model';
import { layoutRich, type TextSpec } from '../src/menu/richtext';
import { DEFAULT_MENU_THEME, mixColor, parseHexColor, resolveMenuTheme } from '../src/menu/theme';
import { fakeMeasure } from '../src/menu/testing';

const theme = DEFAULT_MENU_THEME;
const ARABIC = 'تدفع الرموز من اليسار إلى اليمين على خطوط الدفع';
const HEBREW = 'הסמלים משלמים משמאל לימין';

const page = (blocks: readonly MenuBlock[], width = 360, dir: 'ltr' | 'rtl' = 'ltr'): MenuPage => layoutPage(blocks, { width, theme, dir, measure: fakeMeasure });
const texts = (p: MenuPage): TextOp[] => p.ops.filter((op): op is TextOp => op.kind === 'text');
const inside = (op: DrawOp, width: number): boolean => op.x >= -0.01 && op.x + op.w <= width + 0.01;
const sections = (n: number): MenuSection[] => ['Settings', 'Paytable', 'Rules', 'History', 'Bonus'].slice(0, n).map((title) => ({ id: title.toLowerCase(), title, icon: title === 'History' ? 'history' : title.toLowerCase(), content: [] }));

describe('frame', () => {
  it('fills a phone', () => {
    const f = layoutFrame({ width: 390, height: 844, theme, dir: 'ltr', sections: 3 });
    expect(f.mode).toBe('fullscreen');
    expect(f.phone).toBe(true);
    expect(f.panel).toEqual({ x: 0, y: 0, w: 390, h: 844 });
    expect(f.radius).toBe(0);
    expect(f.nav).toBe('tabs');
    expect(f.bar?.y).toBe(f.header.y + f.header.h);
    expect(f.view.y).toBe((f.bar?.y ?? 0) + (f.bar?.h ?? 0));
    expect(f.view.y + f.view.h).toBe(844);
    expect(f.column.w).toBe(390 - theme.space.padPhone * 2);
  });

  it('fits a 320 pixel phone with room for a touch target and a readable column', () => {
    const f = layoutFrame({ width: 320, height: 568, theme, dir: 'ltr', sections: 3 });
    expect(f.mode).toBe('fullscreen');
    expect(f.column.w).toBe(288);
    expect(f.close.w).toBeGreaterThanOrEqual(44);
    expect(f.close.x + f.close.w).toBeLessThanOrEqual(320);
    expect(f.title.w).toBeGreaterThan(150);
    const tabs = layoutTabs(f, sections(3), theme, fakeMeasure);
    expect(tabs).toHaveLength(3);
    for (const tab of tabs) {
      expect(tab.w).toBeCloseTo(320 / 3);
      expect(tab.h).toBeGreaterThanOrEqual(44);
    }
  });

  it('is a centred sheet on a desktop, with the sections in a rail', () => {
    const f = layoutFrame({ width: 1280, height: 720, theme, dir: 'ltr', sections: 3 });
    expect(f.mode).toBe('sheet');
    expect(f.phone).toBe(false);
    expect(f.panel.w).toBe(theme.space.sheetWidth);
    expect(f.panel.x).toBe((1280 - f.panel.w) / 2);
    expect(f.panel.y).toBe((720 - f.panel.h) / 2);
    expect(f.panel.y).toBeGreaterThanOrEqual(theme.space.sheetMargin);
    expect(f.radius).toBe(theme.radius.panel);
    expect(f.nav).toBe('rail');
    expect(f.bar?.x).toBe(f.panel.x);
    expect(f.view.x).toBe(f.panel.x + (f.bar?.w ?? 0));
    expect(f.view.x + f.view.w).toBe(f.panel.x + f.panel.w);
    expect(f.column.w).toBeLessThanOrEqual(theme.space.contentMax);
  });

  it('uses the rail on a phone held sideways', () => {
    const f = layoutFrame({ width: 844, height: 390, theme, dir: 'ltr', sections: 3 });
    expect(f.mode).toBe('fullscreen');
    expect(f.nav).toBe('rail');
    expect(f.view.w).toBe(844 - (f.bar?.w ?? 0));
  });

  it('needs no navigation for a single section', () => {
    const f = layoutFrame({ width: 390, height: 844, theme, dir: 'ltr', sections: 1 });
    expect(f.nav).toBe('none');
    expect(f.bar).toBeNull();
    expect(f.view.y).toBe(f.header.y + f.header.h);
  });

  it('keeps clear of the notch and scrolls under the home indicator', () => {
    const safe = { top: 47, bottom: 34 };
    const f = layoutFrame({ width: 390, height: 844, theme, dir: 'ltr', sections: 2, safe });
    expect(f.header.y).toBe(47);
    expect(f.close.y).toBeGreaterThanOrEqual(47);
    // The window reaches the bottom of the screen; the page ends with the inset as padding.
    expect(f.view.y + f.view.h).toBe(844);
    expect(f.padBottom).toBe(theme.space.padPhone + 34);
    const sideways = layoutFrame({ width: 844, height: 390, theme, dir: 'ltr', sections: 2, safe: { left: 47, right: 47, bottom: 21 } });
    expect(sideways.header.x).toBe(47);
    expect(sideways.view.x + sideways.view.w).toBeLessThanOrEqual(844 - 47);
  });

  it('stands on the end edge as a side panel, and falls back to full screen when too narrow', () => {
    const f = layoutFrame({ width: 1280, height: 720, theme, dir: 'ltr', sections: 3, mode: 'side' });
    expect(f.mode).toBe('side');
    expect(f.panel).toEqual({ x: 1280 - theme.space.sideWidth, y: 0, w: theme.space.sideWidth, h: 720 });
    expect(f.nav).toBe('tabs');
    expect(f.slide.x).toBeGreaterThan(0);
    const start = layoutFrame({ width: 1280, height: 720, theme, dir: 'ltr', sections: 3, mode: 'side', side: 'start' });
    expect(start.panel.x).toBe(0);
    expect(start.slide.x).toBeLessThan(0);
    expect(layoutFrame({ width: 500, height: 800, theme, dir: 'ltr', sections: 3, mode: 'side' }).mode).toBe('fullscreen');
    expect(layoutFrame({ width: 460, height: 400, theme, dir: 'ltr', sections: 3, mode: 'sheet' }).mode).toBe('fullscreen');
  });

  it('mirrors for a right-to-left menu', () => {
    const ltr = layoutFrame({ width: 1280, height: 720, theme, dir: 'ltr', sections: 3 });
    const rtl = layoutFrame({ width: 1280, height: 720, theme, dir: 'rtl', sections: 3 });
    const mirror = (x: number, w: number): number => ltr.panel.x + ltr.panel.w - (x - ltr.panel.x) - w;
    expect(rtl.panel).toEqual(ltr.panel);
    expect(rtl.close.x).toBe(mirror(ltr.close.x, ltr.close.w));
    expect(rtl.bar?.x).toBe(mirror(ltr.bar?.x ?? 0, ltr.bar?.w ?? 0));
    expect(rtl.view.x).toBe(mirror(ltr.view.x, ltr.view.w));
    // The close button is at the left, the rail at the right.
    expect(rtl.close.x).toBeLessThan(rtl.panel.x + 60);
    expect((rtl.bar?.x ?? 0) + (rtl.bar?.w ?? 0)).toBe(rtl.panel.x + rtl.panel.w);
    const side = layoutFrame({ width: 1280, height: 720, theme, dir: 'rtl', sections: 3, mode: 'side' });
    expect(side.panel.x).toBe(0);
  });
});

describe('tabs', () => {
  it('shares the strip and shows icon and caption when both fit', () => {
    const f = layoutFrame({ width: 390, height: 844, theme, dir: 'ltr', sections: 2 });
    const tabs = layoutTabs(f, sections(2), theme, fakeMeasure);
    expect(tabs.map((t) => t.x)).toEqual([0, 195]);
    expect(tabs[0]?.label).toBe('SETTINGS');
    expect(tabs[0]?.iconBox).not.toBeNull();
    expect(tabs[0]?.text).not.toBeNull();
    // Icon before caption, the pair inside the tab.
    expect(tabs[0]?.iconBox?.x ?? 0).toBeLessThan(tabs[0]?.text?.x ?? 0);
    expect((tabs[0]?.text?.x ?? 0) + (tabs[0]?.text?.w ?? 0)).toBeLessThanOrEqual(195);
  });

  it('drops the icon, then shrinks the caption, then keeps only the icon', () => {
    const f = layoutFrame({ width: 320, height: 568, theme, dir: 'ltr', sections: 4 });
    const four = layoutTabs(f, sections(4), theme, fakeMeasure);
    // 80 pixels each: SETTINGS (8 letters at 7.1) fits without its icon.
    expect(four[0]?.iconBox).toBeNull();
    expect(four[0]?.text?.w).toBeLessThanOrEqual(80);
    const long = sections(4).map((s) => ({ ...s, title: `${s.title} and more words` }));
    const narrow = layoutTabs(f, long, theme, fakeMeasure);
    expect(narrow[0]?.label).toBe('');
    expect(narrow[0]?.text).toBeNull();
    expect(narrow[0]?.iconBox).not.toBeNull();
    // A section with no icon keeps its caption, cut to the tab.
    const bare = layoutTabs(f, long.map(({ icon: _icon, ...s }) => s), theme, fakeMeasure);
    expect(bare[0]?.text?.spec.maxWidth).toBeLessThanOrEqual(80);
    expect(bare[0]?.text?.spec.size).toBeLessThan(theme.text.tab);
  });

  it('runs right to left in a right-to-left menu', () => {
    const f = layoutFrame({ width: 390, height: 844, theme, dir: 'rtl', sections: 3 });
    const tabs = layoutTabs(f, sections(3), theme, fakeMeasure);
    expect(tabs[0]?.x).toBeGreaterThan(tabs[1]?.x ?? 0);
    expect(tabs[1]?.x).toBeGreaterThan(tabs[2]?.x ?? 0);
    expect(tabs.map((t) => t.index)).toEqual([0, 1, 2]);
  });

  it('stacks rows in a rail, icon at the start', () => {
    const f = layoutFrame({ width: 1280, height: 720, theme, dir: 'ltr', sections: 3 });
    const tabs = layoutTabs(f, sections(3), theme, fakeMeasure);
    expect(tabs[1]?.y).toBeGreaterThan(tabs[0]?.y ?? 0);
    expect(tabs[0]?.h).toBeGreaterThanOrEqual(44);
    expect(tabs[0]?.iconBox?.x ?? 0).toBeLessThan(tabs[0]?.text?.x ?? 0);
    const rtl = layoutTabs(layoutFrame({ width: 1280, height: 720, theme, dir: 'rtl', sections: 3 }), sections(3), theme, fakeMeasure);
    expect(rtl[0]?.iconBox?.x ?? 0).toBeGreaterThan(rtl[0]?.text?.x ?? 0);
    expect(rtl[0]?.text?.align).toBe('right');
  });
});

describe('page: text blocks', () => {
  it('stacks blocks top to bottom with gaps, each inside the column', () => {
    const p = page([
      { type: 'heading', text: 'How to play' },
      { type: 'paragraph', text: 'Match three or more symbols on a payline, starting from the leftmost reel, to win the amount shown in the paytable.' },
      { type: 'divider' },
      { type: 'paragraph', text: 'Malfunction voids all pays and plays.', tone: 'small' },
    ]);
    expect(p.outline).toHaveLength(4);
    for (let i = 1; i < p.outline.length; i++) {
      const above = p.outline[i - 1];
      const here = p.outline[i];
      expect(here?.y).toBeGreaterThanOrEqual((above?.y ?? 0) + (above?.h ?? 0) + theme.space.gap);
    }
    const last = p.outline[p.outline.length - 1];
    expect(p.height).toBe((last?.y ?? 0) + (last?.h ?? 0));
    for (const op of p.ops) expect(inside(op, 360)).toBe(true);
  });

  it('wraps a paragraph in its column and never lets it out', () => {
    const long = 'word '.repeat(80).trim();
    const p = page([{ type: 'paragraph', text: long }], 288);
    const op = texts(p)[0];
    expect(op?.spec.wrap).toBe(288);
    expect(op?.spec.maxWidth).toBe(288);
    expect(op?.h).toBeGreaterThan((op?.spec.lineHeight ?? 0) * 5);
    expect(p.height).toBe(op?.h);
    // The same copy in a wider column takes fewer lines.
    expect(page([{ type: 'paragraph', text: long }], 720).height).toBeLessThan(p.height);
  });

  it('writes headings in capitals with a rule under the first level', () => {
    const p = page([{ type: 'heading', text: 'Paytable' }, { type: 'heading', text: 'High symbols', level: 2 }, { type: 'paragraph', text: 'x' }]);
    const [h1, h2] = texts(p);
    expect(h1?.text).toBe('PAYTABLE');
    expect(h2?.text).toBe('High symbols');
    expect(h1?.spec.size).toBeGreaterThan(h2?.spec.size ?? 0);
    expect(p.ops.some((op) => op.kind === 'rect' && op.h === 1 && op.w === 360)).toBe(true);
    const plain = layoutPage([{ type: 'heading', text: 'Paytable' }], { width: 360, theme: resolveMenuTheme({ text: { uppercase: false } }), dir: 'ltr', measure: fakeMeasure });
    expect(texts(plain)[0]?.text).toBe('Paytable');
  });

  it('gives a list its markers in a column of their own', () => {
    const p = page([{ type: 'list', items: ['First', 'Second item that is long enough to wrap onto a second line in a narrow column', 'Third'], ordered: true }], 200);
    const t = texts(p);
    expect(t.map((op) => op.text).filter((s) => /^\d\.$/.test(s))).toEqual(['1.', '2.', '3.']);
    const marker = t.find((op) => op.text === '2.');
    const item = t.find((op) => op.text.startsWith('Second'));
    expect(marker?.y).toBe(item?.y);
    expect(item?.x).toBeGreaterThanOrEqual((marker?.x ?? 0) + (marker?.w ?? 0));
    expect((item?.x ?? 0) + (item?.w ?? 0)).toBeLessThanOrEqual(200);
    const bullets = page([{ type: 'list', items: ['a', 'b'] }]);
    // No marker of its own: a small square is drawn, never a dot glyph.
    expect(bullets.ops.filter((op) => op.kind === 'rect' && op.w === op.h && op.w <= 8)).toHaveLength(2);
    expect(texts(bullets).map((op) => op.text)).toEqual(['a', 'b']);
    const own = page([{ type: 'list', items: ['a'], markers: ['→'] }]);
    expect(texts(own)[0]?.text).toBe('→');
  });

  it('marks text that holds colour emoji, so it is drawn as a SilkText', () => {
    const p = page([{ type: 'paragraph', text: 'Wild 🃏 substitutes for all symbols' }, { type: 'paragraph', text: 'No pictographs here: 10× ★' }]);
    expect(texts(p).map((op) => op.emoji)).toEqual([true, false]);
  });

  it('frames a callout around its text', () => {
    const p = page([{ type: 'callout', title: 'Note', text: 'The bonus cannot be retriggered.', tone: 'warning' }]);
    const back = p.ops.find((op) => op.kind === 'rect' && op.w === 360);
    expect(back?.h).toBe(p.height);
    const bar = p.ops.find((op) => op.kind === 'rect' && op.w === 3);
    expect(bar).toMatchObject({ x: 0, color: theme.color.danger, h: p.height });
    for (const op of texts(p)) {
      expect(op.x).toBeGreaterThan(3);
      expect(op.y).toBeGreaterThan(back?.y ?? 0);
      expect(op.y + op.h).toBeLessThan((back?.y ?? 0) + (back?.h ?? 0));
    }
  });

  it('lays a group out in columns while they stay readable, else in one', () => {
    const blocks: MenuBlock[] = [{ type: 'group', title: 'Features', columns: 2, content: [{ type: 'paragraph', text: 'Left column' }, { type: 'paragraph', text: 'Right column' }] }];
    const wide = page(blocks, 600);
    const [, left, right] = texts(wide);
    expect(left?.y).toBe(right?.y);
    expect(right?.x).toBeGreaterThanOrEqual((left?.x ?? 0) + (left?.w ?? 0));
    const narrow = page(blocks, 300);
    const [, a, b] = texts(narrow);
    expect(b?.y).toBeGreaterThan(a?.y ?? 0);
    expect(b?.x).toBe(a?.x);
  });

  it('reserves a box for a picture and for a custom block', () => {
    const p = page([
      { type: 'image', source: 'banner.png', width: 300, height: 100, caption: 'The banner' },
      { type: 'image', source: 'wild.png', title: 'Wild', text: 'Substitutes for every symbol except the scatter.', width: 96, height: 96 },
      { type: 'custom', height: (w) => w / 4, width: 200, align: 'end', paint: () => {} },
    ]);
    const images = p.ops.filter((op) => op.kind === 'image');
    expect(images[0]).toMatchObject({ x: 30, w: 300, h: 100 });
    // Beside its copy: the picture at the start, the words after it.
    expect(images[1]).toMatchObject({ x: 0, w: 96, h: 96 });
    const copy = texts(p).find((op) => op.text.startsWith('Substitutes'));
    expect(copy?.x).toBeGreaterThanOrEqual(96 + 16);
    const custom = p.ops.find((op) => op.kind === 'custom');
    expect(custom).toMatchObject({ x: 160, w: 200, h: 50 });
    // Too narrow for side by side: the picture goes on top.
    const stacked = page([{ type: 'image', source: 'wild.png', title: 'Wild', text: 'Substitutes.', width: 96, height: 96 }], 280);
    const image = stacked.ops.find((op) => op.kind === 'image');
    const words = texts(stacked)[0];
    expect(words?.y).toBeGreaterThanOrEqual((image?.y ?? 0) + (image?.h ?? 0));
  });
});

describe('page: paytable', () => {
  const rows = [
    { image: 'crown.png', label: 'Crown', cells: ['2×', '10×', '50×'] },
    { image: 'ruby.png', label: 'Ruby', cells: ['1×', '5×', '25×'] },
    { image: 'ace.png', label: 'Ace', cells: ['0.5×', '2×', '10×'] },
  ];
  const table: MenuBlock = { type: 'table', columns: ['3', '4', '5'], rows };

  it('is a grid when it fits: picture, name, pays in columns, numbers on their end', () => {
    const p = page([table], 360);
    const images = p.ops.filter((op) => op.kind === 'image');
    expect(images).toHaveLength(3);
    expect(images.every((op) => op.x === 0 && op.w === theme.space.image)).toBe(true);
    const t = texts(p);
    const heads = ['3', '4', '5'].map((h) => t.find((op) => op.text === h));
    const tens = t.filter((op) => op.text === '10×');
    // Captions sit over their columns, and a column is the same box in every row.
    expect(heads[0]?.x).toBeLessThan(heads[1]?.x ?? 0);
    expect(heads[1]?.x).toBeLessThan(heads[2]?.x ?? 0);
    const col4 = t.find((op) => op.text === '5×');
    expect(col4?.x).toBe(heads[1]?.x);
    expect(col4?.w).toBe(heads[1]?.w);
    expect(tens.map((op) => op.x).sort()).toEqual([heads[1]?.x, heads[2]?.x].sort());
    for (const op of t.filter((o) => /×$/.test(o.text))) expect(op.align).toBe('right');
    const crown = t.find((op) => op.text === 'Crown');
    expect(crown?.x).toBeGreaterThanOrEqual(theme.space.image);
    expect((crown?.x ?? 0) + (crown?.w ?? 0)).toBeLessThanOrEqual(heads[0]?.x ?? 0);
    for (const op of p.ops) expect(inside(op, 360)).toBe(true);
    // A row is as tall as its picture plus padding, with a rule between rows.
    expect(p.ops.filter((op) => op.kind === 'rect' && op.h === 1)).toHaveLength(3);
  });

  it('turns into cards when the columns would be unreadable', () => {
    const wide: MenuBlock = { type: 'table', columns: ['3 of a kind', '4 of a kind', '5 of a kind', '6 of a kind'], rows: rows.map((r) => ({ ...r, label: `${r.label} of the realm`, cells: [...r.cells, '500.00×'] })) };
    const p = page([wide], 240);
    const t = texts(p);
    // Each pay carries its caption, and nothing leaves the column.
    expect(t.some((op) => op.text === '3 OF A KIND  2×')).toBe(true);
    for (const op of p.ops) expect(inside(op, 240)).toBe(true);
    const grid = page([wide], 900);
    expect(texts(grid).some((op) => op.text === '2×')).toBe(true);
    expect(p.height).toBeGreaterThan(grid.height);
  });

  it('shrinks cells before giving up on the grid', () => {
    const p = page([{ type: 'table', columns: ['3', '4', '5'], rows: [{ label: 'Crown', cells: ['1000.00×', '5000.00×', '25000.00×'] }] }], 250);
    const cell = texts(p).find((op) => op.text === '25000.00×');
    expect(cell?.spec.size).toBeLessThan(15);
    expect(cell?.spec.size).toBeGreaterThanOrEqual(15 * theme.text.minScale - 0.11);
    expect(cell?.spec.maxWidth).toBe(cell?.w);
  });

  it('wraps a table of words, and stacks it on a narrow column', () => {
    const kv: MenuBlock = { type: 'table', wrap: true, rows: [{ label: 'Wild', cells: ['Substitutes for every symbol except the scatter and doubles the win it is part of.'] }] };
    const wide = page([kv], 600);
    const [term, meaning] = texts(wide);
    expect(term?.y).toBe(meaning?.y);
    expect(meaning?.x).toBeGreaterThan((term?.x ?? 0) + (term?.w ?? 0));
    expect(meaning?.spec.wrap).toBe(meaning?.w);
    const narrow = page([kv], 300);
    const [t2, m2] = texts(narrow);
    expect(m2?.y).toBeGreaterThan(t2?.y ?? 0);
    expect(m2?.x).toBe(t2?.x);
  });
});

describe('page: controls', () => {
  const value = menuValue(true);
  const volume = menuValue(0.5);
  const quality = menuValue('high');
  const blocks: MenuBlock[] = [
    { type: 'toggle', id: 'sound', label: 'Sound', icon: 'sound', value },
    { type: 'toggle', label: 'Quick spin', hint: 'Shorter reel stops in the base game', value: menuValue(false) },
    { type: 'slider', id: 'volume', label: 'Volume', value: volume },
    { type: 'choice', id: 'quality', label: 'Quality', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], value: quality },
    { type: 'action', id: 'history', label: 'Bet history', icon: 'history', onPress: () => {} },
    { type: 'action', id: 'lobby', label: 'Back to lobby', tone: 'accent', onPress: () => {} },
  ];

  it('gives every control a row tall enough to touch, flush under the last', () => {
    const p = page(blocks);
    expect(p.controls.map((c) => c.id)).toEqual(['sound', 'toggle-1', 'volume', 'quality', 'history', 'lobby']);
    for (const box of p.controls) expect(box.h).toBeGreaterThanOrEqual(48);
    expect(p.controls[1]?.y).toBe((p.controls[0]?.y ?? 0) + (p.controls[0]?.h ?? 0));
    expect(p.controls[0]?.h).toBe(theme.space.row);
    expect(p.controls[1]?.hint).not.toBeNull();
  });

  it('puts the icon at the start, the label after it and the switch at the end', () => {
    const box = page(blocks).controls[0];
    expect(box?.icon?.x).toBe(0);
    expect(box?.label?.x).toBe(36);
    expect(box?.label?.text).toBe('SOUND');
    expect(box?.widget).toMatchObject({ x: 360 - theme.control.switchWidth, w: theme.control.switchWidth, h: theme.control.switchHeight });
    expect((box?.label?.x ?? 0) + (box?.label?.w ?? 0)).toBeLessThanOrEqual(box?.widget?.x ?? 0);
  });

  it('never lets a long label under the switch: it wraps, then is cut', () => {
    const p = page([{ type: 'toggle', label: 'A very long label that explains far too much about what this one switch does', value: menuValue(false) }], 288);
    const box = p.controls[0];
    expect(box?.label?.spec.maxLines).toBe(2);
    expect(box?.label?.spec.maxWidth).toBe(box?.label?.w);
    expect((box?.label?.x ?? 0) + (box?.label?.w ?? 0)).toBeLessThanOrEqual(box?.widget?.x ?? 0);
    expect(box?.h).toBeGreaterThan(theme.space.row);
  });

  it('lays a slider track across the row and reads positions off it', () => {
    const p = page(blocks);
    const box = p.controls[2];
    expect(box?.widget?.w).toBe(360 - theme.control.thumb);
    expect(box?.readout?.align).toBe('right');
    if (!box?.widget) throw new Error('no track');
    expect(sliderAt(box, box.widget.x)).toBe(0);
    expect(sliderAt(box, box.widget.x + box.widget.w)).toBe(1);
    expect(sliderAt(box, box.widget.x + box.widget.w / 4)).toBeCloseTo(0.25);
    expect(sliderAt(box, -500)).toBe(0);
  });

  it('shows a choice as segments when the captions fit and as rows when they do not', () => {
    const box = page(blocks).controls[3];
    expect(box?.optionLayout).toBe('segments');
    expect(box?.options.map((o) => o.w)).toEqual([180, 180]);
    expect(box?.options[1]?.x).toBe(180);
    const wordy = page([{ type: 'choice', label: 'Language', options: ['English (United Kingdom)', 'Português (Brasil)', 'Bahasa Indonesia', 'Tiếng Việt'].map((label) => ({ value: label, label })), value: menuValue('x') }], 288);
    const rows = wordy.controls[0];
    expect(rows?.optionLayout).toBe('rows');
    expect(rows?.options).toHaveLength(4);
    expect(rows?.options[1]?.y).toBeGreaterThan(rows?.options[0]?.y ?? 0);
    for (const option of rows?.options ?? []) expect(option.h).toBeGreaterThanOrEqual(44);
  });

  it('knows what is under a point', () => {
    const p = page(blocks);
    const sound = p.controls[0];
    const hit = hitPage(p, 100, (sound?.y ?? 0) + 10);
    expect(hit).toMatchObject({ kind: 'control', index: 0 });
    const choice = p.controls[3];
    const second = choice?.options[1];
    expect(hitPage(p, (second?.x ?? 0) + 5, (second?.y ?? 0) + 5)).toMatchObject({ kind: 'control', index: 3, option: 1 });
    expect(hitPage(p, 100, p.height + 50)).toBeNull();
    // A link inside a row's band wins over the row.
    const linked = page([{ type: 'paragraph', text: [{ text: 'See the ' }, { text: 'terms', href: 'https://example.test/terms' }] }]);
    const link = linked.hits[0];
    expect(link?.kind).toBe('link');
    expect(hitPage(linked, (link?.x ?? 0) + 2, (link?.y ?? 0) + 2)?.kind).toBe('link');
    expect(hitPage(linked, 2, 2)).toBeNull();
  });
});

describe('right to left', () => {
  const blocks: MenuBlock[] = [
    { type: 'heading', text: 'القواعد' },
    { type: 'paragraph', text: ARABIC },
    { type: 'list', items: ['واحد', 'اثنان'] },
    { type: 'toggle', id: 'sound', label: 'الصوت', icon: 'sound', value: menuValue(true) },
    { type: 'slider', id: 'volume', label: 'مستوى الصوت', value: menuValue(0.25) },
    { type: 'table', columns: ['3', '4', '5'], rows: [{ image: 'crown.png', label: 'تاج', cells: ['2×', '10×', '50×'] }] },
    { type: 'callout', text: 'ملاحظة' },
  ];

  it('mirrors every box: x becomes width minus x minus w', () => {
    const ltr = page(blocks, 360, 'ltr');
    const rtl = page(blocks, 360, 'rtl');
    expect(rtl.ops).toHaveLength(ltr.ops.length);
    rtl.ops.forEach((op, i) => {
      const twin = ltr.ops[i];
      if (!twin) throw new Error('missing twin');
      expect(op.kind).toBe(twin.kind);
      expect(op.y).toBe(twin.y);
      expect(op.w).toBeCloseTo(twin.w);
      expect(op.x).toBeCloseTo(360 - twin.x - twin.w);
    });
    expect(rtl.height).toBe(ltr.height);
  });

  it('puts the switch on the left and the icon on the right', () => {
    const box = page(blocks, 360, 'rtl').controls[0];
    expect(box?.rtl).toBe(true);
    expect(box?.widget?.x).toBe(0);
    expect(box?.icon?.x).toBe(360 - 24);
    expect(box?.label?.align).toBe('right');
    expect((box?.label?.x ?? 0) + (box?.label?.w ?? 0)).toBeLessThanOrEqual(box?.icon?.x ?? 0);
  });

  it('fills a slider from the right', () => {
    const box = page(blocks, 360, 'rtl').controls[1];
    if (!box?.widget) throw new Error('no track');
    expect(sliderAt(box, box.widget.x)).toBe(1);
    expect(sliderAt(box, box.widget.x + box.widget.w)).toBe(0);
    expect(box.readout?.align).toBe('left');
  });

  it('aligns text to its own start and sets its direction', () => {
    const rtl = page(blocks, 360, 'rtl');
    const para = texts(rtl).find((op) => op.text === ARABIC);
    expect(para?.align).toBe('right');
    expect(para?.spec.dir).toBe('rtl');
    // An English paragraph in the same menu still reads left to right, from the left.
    const mixed = page([{ type: 'paragraph', text: 'Plain English', dir: 'ltr' }, { type: 'paragraph', text: HEBREW, dir: 'auto' }, { type: 'paragraph', text: 'Latin, auto', dir: 'auto' }], 360, 'rtl');
    const [english, hebrew, auto] = texts(mixed);
    expect(english).toMatchObject({ align: 'left' });
    expect(english?.spec.dir).toBe('ltr');
    expect(hebrew).toMatchObject({ align: 'right' });
    expect(auto?.spec.dir).toBe('ltr');
    // And an Arabic paragraph in a left-to-right menu reads from the right.
    const guest = page([{ type: 'paragraph', text: ARABIC, dir: 'auto' }], 360, 'ltr');
    expect(texts(guest)[0]).toMatchObject({ align: 'right' });
    expect(texts(guest)[0]?.spec.dir).toBe('rtl');
  });

  it('keeps paytable numbers on the end of their mirrored columns', () => {
    const rtl = page(blocks, 360, 'rtl');
    const t = texts(rtl);
    const two = t.find((op) => op.text === '2×');
    const fifty = t.find((op) => op.text === '50×');
    expect(two?.align).toBe('left');
    // Column order runs from the right: 3 of a kind is right of 5 of a kind.
    expect(two?.x).toBeGreaterThan(fifty?.x ?? 0);
    const image = rtl.ops.find((op) => op.kind === 'image');
    expect(image?.x).toBe(360 - (image?.w ?? 0));
  });
});

describe('rich text', () => {
  const base: TextSpec = { font: 'x', size: 16, weight: 400, italic: false, lineHeight: 24, letterSpacing: 0, dir: 'ltr' };
  const lay = (spans: Parameters<typeof layoutRich>[0], width: number, spec: TextSpec = base, align: 'left' | 'center' | 'right' = 'left') => layoutRich(spans, spec, { width, align, bold: 700, measure: fakeMeasure });

  it('sets each run in its own style, in reading order', () => {
    const out = lay([{ text: 'Land ' }, { text: 'three scatters', bold: true }, { text: ' to win' }], 400);
    expect(out.lines).toBe(1);
    expect(out.runs.map((r) => r.text)).toEqual(['Land', 'three', 'scatters', 'to', 'win']);
    expect(out.runs.map((r) => r.spec.weight)).toEqual([400, 700, 700, 400, 400]);
    for (let i = 1; i < out.runs.length; i++) expect(out.runs[i]?.x).toBeGreaterThan(out.runs[i - 1]?.x ?? 0);
    // "Land" is 4 letters of 8, then a blank: the next word starts past 32.
    expect(out.runs[1]?.x).toBeGreaterThan(32);
  });

  it('wraps at blanks and never leaves its box', () => {
    const words = Array.from({ length: 30 }, (_, i) => ({ text: `word${i} `, bold: i % 3 === 0 }));
    const out = lay(words, 200);
    expect(out.lines).toBeGreaterThan(5);
    expect(out.height).toBe(out.lines * 24);
    for (const run of out.runs) {
      expect(run.x).toBeGreaterThanOrEqual(0);
      expect(run.x + run.w).toBeLessThanOrEqual(200.01);
    }
    expect(new Set(out.runs.map((r) => r.y)).size).toBe(out.lines);
  });

  it('keeps the styled half of a word with the rest of it', () => {
    const out = lay([{ text: 'aaaa aaaa aaaa ' }, { text: 'big', bold: true }, { text: 'word' }], 150);
    const big = out.runs.find((r) => r.text === 'big');
    const word = out.runs.find((r) => r.text === 'word');
    expect(big?.y).toBe(word?.y);
    expect(word?.x).toBeCloseTo((big?.x ?? 0) + (big?.w ?? 0));
  });

  it('breaks at a line feed and keeps an empty line', () => {
    const out = lay([{ text: 'one\n\ntwo', italic: true }], 400);
    expect(out.lines).toBe(3);
    expect(out.runs.map((r) => r.y)).toEqual([0, 48]);
    expect(out.runs.every((r) => r.spec.italic)).toBe(true);
  });

  it('cuts a word wider than the line instead of overflowing', () => {
    const out = lay([{ text: 'Donaudampfschifffahrtsgesellschaftskapitän', bold: true }], 120);
    expect(out.runs[0]?.w).toBe(120);
    expect(out.runs[0]?.spec.maxWidth).toBe(120);
  });

  it('aligns lines in the box', () => {
    const right = lay([{ text: 'abcd', bold: true }], 200, base, 'right');
    expect(right.runs[0]?.x).toBe(200 - 32);
    const centre = lay([{ text: 'abcd', bold: true }], 200, base, 'center');
    expect(centre.runs[0]?.x).toBe(84);
  });

  it('flows an inline picture like a word', () => {
    const out = lay([{ text: 'Collect ' }, { image: 'coin.png', alt: 'coin' }, { text: ' symbols', bold: true }], 400);
    const box = out.runs.find((r) => r.kind === 'box');
    expect(box?.w).toBe(20);
    expect(box?.h).toBe(20);
    expect(box?.y).toBe(2);
    const after = out.runs.find((r) => r.text === 'symbols');
    expect(after?.x).toBeGreaterThanOrEqual((box?.x ?? 0) + (box?.w ?? 0));
  });

  it('puts an Arabic sentence in visual order: first word at the right', () => {
    const rtl: TextSpec = { ...base, dir: 'rtl' };
    const out = lay([{ text: 'مرحبا ' }, { text: 'بالعالم', bold: true }, { text: ' اليوم' }], 400, rtl, 'right');
    const [first, second, third] = ['مرحبا', 'بالعالم', 'اليوم'].map((w) => out.runs.find((r) => r.text === w));
    expect(first?.x).toBeGreaterThan(second?.x ?? 0);
    expect(second?.x).toBeGreaterThan(third?.x ?? 0);
    expect((first?.x ?? 0) + (first?.w ?? 0)).toBeCloseTo(400);
    expect(out.runs.every((r) => r.rtl && r.spec.dir === 'rtl')).toBe(true);
  });

  it('keeps a Latin name left to right inside an Arabic line', () => {
    const rtl: TextSpec = { ...base, dir: 'rtl' };
    const out = lay([{ text: 'لعبة ' }, { text: 'Golden Rush', bold: true }, { text: ' رائعة' }], 400, rtl, 'right');
    const golden = out.runs.find((r) => r.text === 'Golden');
    const rush = out.runs.find((r) => r.text === 'Rush');
    const before = out.runs.find((r) => r.text === 'لعبة');
    const after = out.runs.find((r) => r.text === 'رائعة');
    // The English words keep their order; the Arabic ones surround them from right to left.
    expect(golden?.x).toBeLessThan(rush?.x ?? 0);
    expect(golden?.rtl).toBe(false);
    expect(before?.x).toBeGreaterThan(rush?.x ?? 0);
    expect(after?.x).toBeLessThan(golden?.x ?? 0);
  });

  it('becomes operations and link regions on a page', () => {
    const p = page([{ type: 'paragraph', text: [{ text: 'Read the ' }, { text: 'full rules', href: 'https://example.test', bold: true }, { text: ' or ' }, { icon: 'info' }, { text: ' ask.', color: 0xff0000 }] }]);
    const link = texts(p).filter((op) => op.color === theme.color.link);
    expect(link.map((op) => op.text)).toEqual(['full', 'rules']);
    expect(p.hits.filter((h) => h.kind === 'link')).toHaveLength(2);
    // Underlined, so the link does not depend on colour alone.
    expect(p.ops.filter((op) => op.kind === 'rect' && op.h === 1)).toHaveLength(2);
    expect(p.ops.some((op) => op.kind === 'icon')).toBe(true);
    expect(texts(p).find((op) => op.text === 'ask.')?.color).toBe(0xff0000);
    // A paragraph of plain runs is one text: pixi-silk lays it out whole.
    expect(texts(page([{ type: 'paragraph', text: [{ text: 'Plain ' }, { text: 'runs' }] }]))).toHaveLength(1);
  });
});

describe('what is in view', () => {
  it('cuts a long page into bands and finds the ones near the window', () => {
    const long = page(Array.from({ length: 120 }, (_, i): MenuBlock => ({ type: 'paragraph', text: `Rule ${i}: ${'word '.repeat(20)}` })));
    expect(long.height).toBeGreaterThan(5000);
    const chunks = chunkPage(long.ops, 800);
    expect(chunks.length).toBeGreaterThan(5);
    expect(chunks.reduce((n, c) => n + c.ops.length, 0)).toBe(long.ops.length);
    for (let i = 1; i < chunks.length; i++) expect(chunks[i]?.top).toBeGreaterThan(chunks[i - 1]?.top ?? 0);
    const shown = chunks.filter((c) => chunkInView(c, 2400, 700));
    expect(shown.length).toBeGreaterThanOrEqual(1);
    expect(shown.length).toBeLessThanOrEqual(3);
    for (const c of shown) expect(c.bottom).toBeGreaterThanOrEqual(2400);
    expect(chunkInView(chunks[0] as (typeof chunks)[number], 2400, 700)).toBe(false);
    expect(chunkInView(chunks[0] as (typeof chunks)[number], 900, 700, 240)).toBe(true);
  });
});

describe('fitLine', () => {
  const spec: TextSpec = { font: 'x', size: 20, weight: 700, italic: false, lineHeight: 26, letterSpacing: 0, dir: 'ltr' };
  it('leaves a line that fits alone', () => {
    expect(fitLine('Short', spec, 200, fakeMeasure, 0.7).spec).toBe(spec);
  });
  it('shrinks to fit, to a floor, and then asks for a cut', () => {
    const near = fitLine('Twelve chars', spec, 100, fakeMeasure, 0.7);
    expect(near.spec.size).toBeCloseTo(16.6, 1);
    expect(near.width).toBeLessThanOrEqual(100);
    const far = fitLine('A caption that is much too long for its box', spec, 100, fakeMeasure, 0.7);
    expect(far.spec.size).toBe(14);
    expect(far.spec.maxWidth).toBe(100);
    expect(far.width).toBe(100);
  });
});

describe('model', () => {
  it('parses the little markup', () => {
    expect(rich('Win **up to 5,000×** your bet, *really*. [Terms](https://example.test/t)')).toEqual([
      { text: 'Win ' },
      { text: 'up to 5,000×', bold: true },
      { text: ' your bet, ' },
      { text: 'really', italic: true },
      { text: '. ' },
      { text: 'Terms', href: 'https://example.test/t' },
    ]);
    expect(rich('nothing here')).toEqual([{ text: 'nothing here' }]);
    expect(hasMarkup('a **b**')).toBe(true);
    expect(hasMarkup('5 * 3')).toBe(false);
  });

  it('reads plain text out of rich text and out of blocks', () => {
    expect(plainText([{ text: 'Collect ' }, { image: 'c.png', alt: 'coins' }, { text: '!', bold: true }])).toBe('Collect coins!');
    expect(blockText({ type: 'table', columns: ['3'], rows: [{ label: 'Crown', cells: ['2×'] }] })).toBe('3 Crown 2×');
    expect(blockText({ type: 'group', title: 'G', content: [{ type: 'paragraph', text: 'inside' }] })).toBe('G\ninside');
  });

  it('detects direction from the first strong character', () => {
    expect(strongDir('123 - Hello')).toBe('ltr');
    expect(strongDir(`(1) ${ARABIC}`)).toBe('rtl');
    expect(strongDir(HEBREW)).toBe('rtl');
    expect(strongDir('12 × 5 = 60')).toBeNull();
    expect(resolveDir('auto', '…', 'rtl')).toBe('rtl');
    expect(resolveDir('ltr', ARABIC)).toBe('ltr');
    const arabicMenu: MenuSection[] = [{ id: 'rules', title: 'القواعد', content: [] }];
    expect(menuDir('auto', arabicMenu)).toBe('rtl');
    expect(menuDir(undefined, [{ id: 'a', title: '123', content: [{ type: 'paragraph', text: ARABIC }] }])).toBe('rtl');
    expect(menuDir('ltr', arabicMenu)).toBe('ltr');
    expect(menuDir('auto', [])).toBe('ltr');
    // The game's name is a brand: in Latin letters it does not turn an Arabic menu around.
    expect(menuDir('auto', arabicMenu, 'Golden Rush')).toBe('rtl');
    expect(menuDir('auto', [{ id: 'a', title: '1', content: [] }], 'لعبة')).toBe('rtl');
  });

  it('does a slider’s arithmetic', () => {
    const slider: SliderBlock = { type: 'slider', label: 'Volume', value: menuValue(0), min: 0, max: 10, step: 1 };
    expect(sliderValueAt(slider, 0.26)).toBe(3);
    expect(sliderValueAt(slider, 2)).toBe(10);
    expect(sliderValueAt(slider, -1)).toBe(0);
    expect(sliderPosition(slider, 5)).toBe(0.5);
    expect(sliderText(slider, 5)).toBe('50%');
    expect(sliderText({ ...slider, format: (v) => `${v} dB` }, 5)).toBe('5 dB');
    const unit: SliderBlock = { type: 'slider', label: 'V', value: menuValue(0) };
    expect(sliderValueAt(unit, 0.33)).toBe(0.35);
    expect(sliderValueAt(unit, 0.3 + 1e-9)).toBe(0.3);
  });

  it('lists controls in reading order, groups included', () => {
    const blocks: MenuBlock[] = [
      { type: 'toggle', id: 'a', label: 'A', value: menuValue(false) },
      { type: 'group', content: [{ type: 'paragraph', text: 'x' }, { type: 'action', id: 'b', label: 'B', onPress: () => {} }] },
      { type: 'slider', id: 'c', label: 'C', value: menuValue(0) },
    ];
    expect(controlsOf(blocks).map((b) => b.id)).toEqual(['a', 'b', 'c']);
    expect(page(blocks).controls.map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps a value and tells its watchers once per change', () => {
    const v = menuValue(1);
    const seen: number[] = [];
    const off = v.subscribe((n) => seen.push(n));
    v.set(2);
    v.set(2);
    v.set(3);
    off();
    v.set(4);
    expect(seen).toEqual([2, 3]);
    expect(v.get()).toBe(4);
  });
});

describe('theme', () => {
  it('merges tokens group by group over the kit’s skin', () => {
    const t = resolveMenuTheme({ font: 'Cairo, sans-serif', color: { accent: 0x00ff88 }, radius: { panel: 24 }, shadow: null });
    expect(t.font).toBe('Cairo, sans-serif');
    expect(t.color.accent).toBe(0x00ff88);
    expect(t.color.panel).toBe(DEFAULT_MENU_THEME.color.panel);
    expect(t.radius).toEqual({ ...DEFAULT_MENU_THEME.radius, panel: 24 });
    expect(t.shadow).toBeNull();
    expect(DEFAULT_MENU_THEME.color.accent).toBe(0xffc529);
    expect(resolveMenuTheme()).toEqual(DEFAULT_MENU_THEME);
  });
  it('reads CSS colours and mixes two', () => {
    expect(parseHexColor('#ffc529')).toBe(0xffc529);
    expect(parseHexColor('#FA0')).toBe(0xffaa00);
    expect(parseHexColor('rgb(13, 13, 13)')).toBe(0x0d0d0d);
    expect(parseHexColor('rgba(38 38 38 / 0.5)')).toBe(0x262626);
    expect(parseHexColor('papayawhip')).toBeNull();
    expect(parseHexColor(undefined)).toBeNull();
    expect(mixColor(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(mixColor(0x112233, 0xffffff, 0)).toBe(0x112233);
  });
});
