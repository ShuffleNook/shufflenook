// Draws wood grain, so the site doesn't need any photos
import { CanvasTexture, SRGBColorSpace } from 'three';
import { random } from '../shared/random.ts';

/** Fills a rectangle with wood. The grain runs up and down. */
export function grain(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: string, dark: string, seed: number) {
  const next = random(seed), bend = next() * 6, sway = w * (0.02 + next() * 0.05);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = base;
  c.fillRect(x, y, w, h);
  c.strokeStyle = dark;
  for (let n = 0; n < w / 2.2; n++) {
    const at = x + next() * w * 1.1 - w * 0.05;
    c.globalAlpha = 0.04 + next() * 0.16;
    c.lineWidth = 0.5 + next() * 2.2;
    c.beginPath();
    for (let k = 0; k <= 8; k++) c.lineTo(at + Math.sin(bend + k * 0.6) * sway, y + (h * k) / 8);
    c.stroke();
  }
  c.globalAlpha = next() * 0.12; // no two pieces are quite the same shade
  c.fillStyle = dark;
  c.fillRect(x, y, w, h);
  c.restore();
}

export function texture(size: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d')!);
  const made = new CanvasTexture(canvas);
  made.colorSpace = SRGBColorSpace;
  made.anisotropy = 8;
  return made;
}
