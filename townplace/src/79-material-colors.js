// 79-material-colors: the colour of every shared material code.
// This is the file to edit when a surface should have another colour;
// how the surface is drawn stays in 80-shared-materials.
// Used by ?materials=palette only.
// main: the colour itself. dark, light: the tones it drifts to.
// Try a colour without editing, hex digits only, no #:
//   ?materials=palette&rock=7A7E7A&grass=6FA85C
// The sun here is warm: a neutral grey comes out khaki, so a stone that
// should look grey needs a bluer code.
// Zero imports.
export const MATERIAL_COLORS = {
  grass: { main: '#6FA85C', dark: '#598A4C', light: '#87BC6B' },
  sand: { main: '#D9BE8C', dark: '#C9A96F', light: '#D9BE8C' },
  wood: { main: '#8A5A3B', dark: '#6E452B', light: '#A97A52' },
  rock: { main: '#6E7A9C', dark: '#58627E', light: '#6E7A9C' },
  paving_stones: { main: '#B8AEA0', dark: '#9C9284', light: '#B8AEA0' },
};
