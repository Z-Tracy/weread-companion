import { describe, expect, it } from 'vitest';
import { calculateSm2, previewNextIntervalLabel } from '../src/shared/sm2';

describe('SM-2 Spaced Repetition Scheduler', () => {
  const baseCard = {
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
  };

  it('schedules first good review in 1 day and increments repetitions', () => {
    const now = 1_700_000_000_000;
    const res = calculateSm2(baseCard, 'good', now);
    expect(res.intervalDays).toBe(1);
    expect(res.repetitions).toBe(1);
    expect(res.nextReviewAt).toBe(now + 24 * 60 * 60 * 1000);
  });

  it('schedules second good review in 4 days and grows exponentially thereafter', () => {
    const step1 = calculateSm2(baseCard, 'good', 0);
    const step2 = calculateSm2(step1, 'good', 0);
    const step3 = calculateSm2(step2, 'good', 0);

    expect(step2.intervalDays).toBe(4);
    expect(step2.repetitions).toBe(2);
    expect(step3.intervalDays).toBeGreaterThanOrEqual(9);
    expect(step3.repetitions).toBe(3);
  });

  it('resets streak to 10 minutes on again without dropping easeFactor below 1.3', () => {
    const res = calculateSm2(
      { easeFactor: 1.32, intervalDays: 10, repetitions: 4 },
      'again',
      1000,
    );
    expect(res.repetitions).toBe(0);
    expect(res.intervalDays).toBe(0);
    expect(res.easeFactor).toBe(1.3);
    expect(res.nextReviewAt).toBe(1000 + 10 * 60 * 1000);
    expect(previewNextIntervalLabel(baseCard, 'again')).toBe('10 分钟后');
  });
});
