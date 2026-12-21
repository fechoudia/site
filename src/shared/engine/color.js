// Colours are [red, green, blue] from 0 to 1, as written in CSS.
export const color = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export const WHITE = color('#ffffff');
export const BLACK = color('#000000');
