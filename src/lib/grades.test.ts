import { expect, it } from 'vitest';
import { gradeSummary } from './grades';

it('computes weighted average and what is needed', () => {
  const s = gradeSummary([
    { id: '1', courseId: 'c', name: 'A1', weight: 20, score: 80 },
    { id: '2', courseId: 'c', name: 'A2', weight: 30, score: 70 },
    { id: '3', courseId: 'c', name: 'Exam', weight: 50 },
  ], 75);
  expect(s.current).toBeCloseTo(74);
  expect(s.earned).toBeCloseTo(37);
  expect(s.needed).toBeCloseTo(76);
});
it('handles no grades', () => {
  expect(gradeSummary([]).current).toBeUndefined();
});
