/**
 * Seeded pseudo-random generator (mulberry32) for reproducible fuzzing.
 * The seed is printed by each fuzz suite so a failure can be replayed with
 * FUZZ_SEED=<seed>.
 */
export function createRng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min;
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
  const string = (maxLen = 20, alphabet = 'abcXYZ019 -_./\\\'"<>{}%;é\u0000\u{1F600}') => {
    const chars = Array.from(alphabet);
    return Array.from({ length: int(0, maxLen) }, () => pick(chars)).join('');
  };
  return { next, int, pick, string, bool: () => next() < 0.5 };
}

export const FUZZ_SEED = Number(process.env.FUZZ_SEED ?? 20261029);

/** "Interesting values" from the mutation-heuristics list: boundaries, wrong types, special numbers. */
export const INTERESTING_VALUES: unknown[] = [
  0, 1, -1, 2147483647, -2147483648, 4294967295, 4294967296, Number.MAX_SAFE_INTEGER,
  0.5, -0.0001, 1e308, NaN, Infinity, -Infinity,
  '', ' ', '0', '-1', 'null', 'NaN', 'a'.repeat(5000), '<script>alert(1)</script>', "' OR 1=1 --",
  null, true, false, [], [1, 2], {}, { nested: { deep: true } },
];
