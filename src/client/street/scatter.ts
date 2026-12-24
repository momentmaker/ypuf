/** Between 0 and 1, with no pattern to see, and the same every time. */
export function scatter(n: number): number {
  const wave = Math.sin(n * 12.9898 + 4.1414) * 43758.5453;
  return wave - Math.floor(wave);
}
