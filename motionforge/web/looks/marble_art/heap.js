/* All marbles of marble_art from the first drop to the last, in a flat world. */
import { world } from '/craft/physics.js';
import { dice } from '/craft/moves.js';
export const R = .135, WIDE = 4.2, HIGH = 12.3, OPEN = 10.15;
/* Three pipes: one on each side that shoots across, and one in the middle above the picture. */
export const PIPES = [[-1, HIGH - .3, 7.6, 1.6], [1, HIGH - .3, -7.6, 1.6], [0, HIGH + 3.2, 0, -7.5]];
export function pour(tall) {
  const d = dice(21), half = tall ? WIDE : WIDE * 1.12, n = tall ? 1400 : 1450, w = world({ flat: true, rate: 240, turns: 2, keep: 48, gravity: [0, -15, 0], bounce: .42, rub: .08, drag: .05, loud: 2.2 });
  w.plane([0, 1, 0], 0, { till: OPEN }).plane([1, 0, 0], -half).plane([-1, 0, 0], -half);
  for (let i = 0; i < n; i++) { const k = i / n, [s, y, u, v] = PIPES[i % 3], a = d() - .5; w.ball({ at: s ? [s * (half - .25), y + a * 1.1, 0] : [a * 1.5, y, 0], v: [u + (d() - .5) * 2.4, v + (d() - .5) * 2, 0], r: R * (.97 + d() * .05), born: .05 + k * 5.1 }); }
  return { tape: w.run(12.8), n, half };
}
