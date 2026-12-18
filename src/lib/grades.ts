import type { GradeItem } from '../types';

export interface GradeSummary { current?: number; earned: number; gradedWeight: number; totalWeight: number; needed?: number }

/**
 * current: weighted average of graded items (%).
 * earned: points toward the final grade so far (sum weight*score/100).
 * needed: average % required on the ungraded weight to reach `target`.
 */
export function gradeSummary(items: GradeItem[], target?: number): GradeSummary {
  const graded = items.filter((i) => i.score !== undefined && !Number.isNaN(i.score));
  const gradedWeight = graded.reduce((a, i) => a + i.weight, 0);
  const totalWeight = items.reduce((a, i) => a + i.weight, 0);
  const earned = graded.reduce((a, i) => a + (i.weight * i.score!) / 100, 0);
  const current = gradedWeight ? (earned / gradedWeight) * 100 : undefined;
  const remaining = Math.max(0, Math.max(100, totalWeight) - gradedWeight);
  const needed = target !== undefined && remaining > 0 ? ((target - earned) / remaining) * 100 : undefined;
  return { current, earned, gradedWeight, totalWeight, needed };
}
