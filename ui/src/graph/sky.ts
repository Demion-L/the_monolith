/**
 * Depth of the star sky (view only): it follows the user's panning at about a tenth of the speed and never scales.
 * The offset saturates smoothly below SKY_LIMIT, the margin the sky layer has beyond the viewport on every side
 * (.xg-sky in main.css), so an edge of the picture can never come into view.
 */
export const SKY_FACTOR = 0.1;
export const SKY_LIMIT = 120;

export const skyOffset = (pan: number): number => SKY_LIMIT * Math.tanh((SKY_FACTOR * pan) / SKY_LIMIT);
