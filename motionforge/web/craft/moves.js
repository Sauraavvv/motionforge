/* The same small helpers as film.js, for flat styles that need no 3D. */
export const W = LOOK.width, H = LOOK.height, TALL = LOOK.tall;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const span = (t, a, b) => clamp((t - a) / (b - a));
export const soft = (x) => x * x * (3 - 2 * x);
export const glide = (t, a, b) => soft(span(t, a, b));
export const land = (x, p = 3) => 1 - (1 - x) ** p;
export const swing = (x, p = 3) => x < .5 ? (2 * x) ** p / 2 : 1 - (2 - 2 * x) ** p / 2;
export const spring = (t, speed = 15, damp = 6.5) => t <= 0 ? 0 : 1 - Math.exp(-damp * t) * (Math.cos(speed * t) + damp / speed * Math.sin(speed * t));
export const dice = (seed) => () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
const cell = (n, s) => dice(Math.imul(n, 7919) + s * 104729 | 0)();
export const drift = (x, s = 0) => { const i = Math.floor(x); return mix(cell(i, s), cell(i + 1, s), soft(x - i)) * 2 - 1; };
export const TAU = Math.PI * 2;
/* A canvas that is painted on the processor, so that it comes out the same everywhere. */
export function sheet(w = W, h = H, el = document.createElement('canvas')) { el.width = w; el.height = h; return el.getContext('2d', { willReadFrequently: true }); }
export const letters = (s) => [...new Intl.Segmenter('hi').segment(s)].map((c) => c.segment);
/* Text as large as fits into a width */
export function fit(x, text, font, px, wide) { x.font = font.replace('%', px); const w = x.measureText(text).width; if (w > wide) { px *= wide / w; x.font = font.replace('%', px); } return px; }
