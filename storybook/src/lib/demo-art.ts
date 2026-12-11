// Pictures for the stories, drawn in code (the repo ships no art for them): each is a 2D canvas,
// so a story can use the same picture as a Pixi texture AND as an image URL for the DOM.

/** A night scene: a sky gradient, a sun, three ranges of hills, a few stars. Deterministic. */
export function landscapeCanvas(width = 1280, height = 720, hue = 258): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, `hsl(${hue} 55% 12%)`);
  sky.addColorStop(0.55, `hsl(${hue + 40} 60% 28%)`);
  sky.addColorStop(1, `hsl(${hue + 90} 75% 52%)`);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);
  let seed = 7;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 90; i++) g.fillRect(rnd() * width, rnd() * height * 0.5, 1 + rnd() * 2, 1 + rnd() * 2);
  const sun = g.createRadialGradient(width * 0.68, height * 0.58, 0, width * 0.68, height * 0.58, height * 0.34);
  sun.addColorStop(0, 'rgba(255,236,170,1)');
  sun.addColorStop(0.25, 'rgba(255,190,110,0.9)');
  sun.addColorStop(1, 'rgba(255,150,90,0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, width, height);
  for (let layer = 0; layer < 3; layer++) {
    const base = height * (0.62 + layer * 0.12);
    g.fillStyle = `hsl(${hue - 10 + layer * 6} 45% ${16 - layer * 5}%)`;
    g.beginPath();
    g.moveTo(0, height);
    for (let x = 0; x <= width; x += 16) g.lineTo(x, base - Math.sin(x * 0.006 * (layer + 1) + layer * 2) * height * 0.05 - Math.sin(x * 0.017 + layer) * height * 0.025);
    g.lineTo(width, height);
    g.fill();
  }
  return canvas;
}

/** A canvas's picture as a URL (JPEG: a backdrop needs no alpha). */
export const canvasUrl = (canvas: HTMLCanvasElement, quality = 0.86): string => canvas.toDataURL('image/jpeg', quality);

export type GemShape = 'diamond' | 'circle' | 'star' | 'heart' | 'hex' | 'coin' | 'ring';

/**
 * A flat symbol on a transparent canvas, drawn the way the sticker bakery wants its art: no
 * contour line, no border, a clean alpha edge. Stands in for a slot's symbol art.
 */
export function gemCanvas(shape: GemShape, color: string, size = 256): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const c = size / 2;
  const r = size * 0.42;
  g.beginPath();
  if (shape === 'circle' || shape === 'coin' || shape === 'ring') g.arc(c, c, r, 0, Math.PI * 2);
  else if (shape === 'diamond') {
    g.moveTo(c, c - r);
    g.lineTo(c + r * 0.8, c);
    g.lineTo(c, c + r);
    g.lineTo(c - r * 0.8, c);
  } else if (shape === 'hex') {
    for (let i = 0; i < 6; i++) g.lineTo(c + r * Math.cos((Math.PI / 3) * i + Math.PI / 6), c + r * Math.sin((Math.PI / 3) * i + Math.PI / 6));
  } else if (shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const k = i % 2 === 0 ? r : r * 0.48;
      g.lineTo(c + k * Math.sin((Math.PI / 5) * i), c - k * Math.cos((Math.PI / 5) * i));
    }
  } else {
    g.moveTo(c, c + r * 0.9);
    g.bezierCurveTo(c - r * 1.5, c - r * 0.1, c - r * 0.6, c - r * 1.2, c, c - r * 0.35);
    g.bezierCurveTo(c + r * 0.6, c - r * 1.2, c + r * 1.5, c - r * 0.1, c, c + r * 0.9);
  }
  g.closePath();
  const fill = g.createLinearGradient(0, c - r, 0, c + r);
  fill.addColorStop(0, '#ffffff');
  fill.addColorStop(0.22, color);
  fill.addColorStop(1, color);
  g.fillStyle = fill;
  g.fill();
  // A darker foot and a highlight, inside the shape.
  g.save();
  g.clip();
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.fillRect(0, c + r * 0.25, size, size);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.ellipse(c - r * 0.3, c - r * 0.45, r * 0.3, r * 0.16, -0.5, 0, Math.PI * 2);
  g.fill();
  if (shape === 'coin') {
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.font = `900 ${Math.round(r * 1.1)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('$', c, c + r * 0.05);
  }
  g.restore();
  if (shape === 'ring') {
    // A hole through the art: what a line under the symbol shows through (see the line show).
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(c, c, r * 0.5, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  return canvas;
}

/** Five demo symbols: shape and colour. */
export const GEMS: ReadonlyArray<readonly [GemShape, string]> = [
  ['diamond', '#2ec4ff'],
  ['star', '#ffd23f'],
  ['heart', '#ff4fa3'],
  ['hex', '#7cf04a'],
  ['circle', '#b07cff'],
];
