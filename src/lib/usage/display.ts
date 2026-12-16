const STEPS: [number, string][] = [
  [100000, '100K+'],
  [50000, '50K+'],
  [10000, '10K+'],
  [5000, '5K+'],
  [1000, '1K+'],
  [500, '500+'],
  [100, '100+'],
  [50, '50+'],
  [10, '10+'],
];

/** Rounds a count down to a coarse "N+" bucket for display; null when too small to show. */
export function displayCount(n: number): string | null {
  for (const [min, label] of STEPS) if (n >= min) return label;
  return null;
}
