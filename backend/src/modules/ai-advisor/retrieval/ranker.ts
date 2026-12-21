interface RankedItem {
  id: number;
}

export function reciprocalRankFusion<T extends RankedItem>(
  rankings: readonly (readonly T[])[],
  k = 60,
): Array<T & { rrfScore: number }> {
  if (!Number.isSafeInteger(k) || k < 0) throw new RangeError('RRF k must be a non-negative integer');

  const scores = new Map<number, { item: T; score: number }>();
  for (const ranking of rankings) {
    const seen = new Set<number>();
    ranking.forEach((item, index) => {
      if (seen.has(item.id)) return;
      seen.add(item.id);

      const result = scores.get(item.id) ?? { item, score: 0 };
      result.score += 1 / (k + index + 1);
      scores.set(item.id, result);
    });
  }

  return [...scores.values()]
    .sort((a, b) => b.score - a.score)
    .map(({ item, score }) => ({ ...item, rrfScore: score }));
}
