function hash(seed: number): number {
  let h = seed ^ 0xdeadbeef;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}

export function generateIdenticon(seed: number): boolean[][] {
  const grid: boolean[][] = Array.from({ length: 7 }, () => Array(7).fill(false));
  let h = hash(seed);

  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 4; x++) {
      // Get a bit from the hash, rehash when we run out of bits
      if ((y * 4 + x) % 28 === 0 && (y > 0 || x > 0)) {
        h = hash(h);
      }
      const bit = (h >>> ((y * 4 + x) % 28)) & 1;
      grid[y][x] = bit === 1;
      grid[y][6 - x] = bit === 1; // mirror
    }
  }

  return grid;
}
