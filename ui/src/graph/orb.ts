/** Geometry of the story node (view only). All radii are in the node's own, unscaled pixels. */

/** Radius of the glass disc. */
export const ORB_R = 62;
/** How much a node grows on hover / focus (the same number as `scale()` in main.css). */
export const ORB_HOVER = 1.75;
/** The outer ring lies this far outside the disc, in screen pixels at 100 %, in both states. */
export const ORB_RING_GAP = 13;
/** Diameter at which a line meets the node: its outer ring, at rest or swollen. */
export const orbEdgeDiameter = (hover: boolean): number => 2 * ((hover ? ORB_HOVER : 1) * ORB_R + ORB_RING_GAP);

/** Furthest point of a swollen node from its centre: the brackets, R + 38 on the hovered disc. */
export const ORB_REACH = ORB_HOVER * ORB_R + 38;

const at = (r: number, deg: number): string => `${(r * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${(r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
/** A hovered radius "R + gap" (screen pixels) expressed before the node is scaled. */
const hovered = (gap: number): number => ORB_R + gap / ORB_HOVER;

const tick = (deg: number, len: number): string => {
  const r = hovered(24);
  return `M ${at(r - len / ORB_HOVER / 2, deg)} L ${at(r + len / ORB_HOVER / 2, deg)}`;
};
const degrees = Array.from({ length: 60 }, (_, i) => i * 6);
/** The scale ring shown on hover: a tick every 6°, a long one every 30°. */
export const TICKS = {
  long: degrees.filter((d) => d % 30 === 0).map((d) => tick(d, 8)).join(' '),
  short: degrees.filter((d) => d % 30 !== 0).map((d) => tick(d, 4)).join(' '),
};
/** Two bracket arcs, ±20° around the top-right and bottom-left directions. */
export const BRACKETS = [-45, 135]
  .map((d) => `M ${at(hovered(38), d - 20)} A ${hovered(38)} ${hovered(38)} 0 0 1 ${at(hovered(38), d + 20)}`)
  .join(' ');

/** Font size of the story number: 0.34 R, smaller for long ids so that they stay inside the disc (monospace ≈ 0.6 em). */
export const idFontPx = (length: number): number => Math.round(Math.min(0.34 * ORB_R, (1.7 * ORB_R) / (0.62 * Math.max(1, length))) * 10) / 10;
