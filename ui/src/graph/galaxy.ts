/**
 * Galaxy glow (view only): zooming out fades the phases into halos. It changes no layout and states nothing new;
 * the colours repeat what the node already shows (first phase, current phase, recognised completed status).
 */

/** The glow starts below this zoom and is complete at (and below) GALAXY_FULL. */
export const GALAXY_START = 0.35;
export const GALAXY_FULL = 0.15;
/** Halo diameters in world units. The first phase is the core of the galaxy, so it is by far the largest. */
export const HALO_CORE = 3000;
export const HALO_CURRENT = 1500;
export const HALO_PHASE = 1100;

/** 0 = the normal graph, 1 = the galaxy. */
export function galaxyLevel(k: number): number {
  return Math.min(1, Math.max(0, (GALAXY_START - k) / (GALAXY_START - GALAXY_FULL)));
}
