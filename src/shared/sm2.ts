import type { KnowledgeCard, ReviewRating } from './types';

export interface Sm2Result {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: number;
  lastReviewedAt: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const RATING_QUALITY: Record<ReviewRating, number> = {
  again: 1,
  hard: 3,
  good: 4,
  easy: 5,
};

/**
 * Standard SM-2 spaced repetition calculation adapted for technical reading consolidation.
 */
export function calculateSm2(
  card: Pick<KnowledgeCard, 'easeFactor' | 'intervalDays' | 'repetitions'>,
  rating: ReviewRating,
  now: number = Date.now(),
): Sm2Result {
  const quality = RATING_QUALITY[rating];
  let { easeFactor, intervalDays, repetitions } = card;

  if (!easeFactor || easeFactor < 1.3) {
    easeFactor = 2.5;
  }

  if (quality < 3) {
    // Forgot / shaky: review again in 10 minutes today, reset streak
    repetitions = 0;
    intervalDays = 0;
    const updatedEf = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
    return {
      easeFactor: updatedEf,
      intervalDays,
      repetitions,
      nextReviewAt: now + 10 * MINUTE_MS,
      lastReviewedAt: now,
    };
  }

  if (repetitions === 0) {
    intervalDays = rating === 'easy' ? 3 : 1;
  } else if (repetitions === 1) {
    if (rating === 'hard') {
      intervalDays = 2;
    } else if (rating === 'good') {
      intervalDays = 4;
    } else {
      intervalDays = 6;
    }
  } else {
    const multiplier = rating === 'hard' ? 1.2 : rating === 'easy' ? easeFactor * 1.3 : easeFactor;
    intervalDays = Math.max(intervalDays + 1, Math.round(intervalDays * multiplier));
  }

  repetitions += 1;

  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  easeFactor = Math.max(1.3, Number((easeFactor + delta).toFixed(2)));

  return {
    easeFactor,
    intervalDays,
    repetitions,
    nextReviewAt: now + intervalDays * DAY_MS,
    lastReviewedAt: now,
  };
}

export function previewNextIntervalLabel(
  card: Pick<KnowledgeCard, 'easeFactor' | 'intervalDays' | 'repetitions'>,
  rating: ReviewRating,
): string {
  const res = calculateSm2(card, rating, 0);
  if (res.intervalDays === 0) {
    return '10 分钟后';
  }
  return `${res.intervalDays} 天后`;
}

export function formatRelativeDue(nextReviewAt: number, now: number = Date.now()): string {
  const diff = nextReviewAt - now;
  if (diff <= 0) {
    return '待巩固';
  }
  const minutes = Math.ceil(diff / MINUTE_MS);
  if (minutes < 60) {
    return `${minutes} 分钟后`;
  }
  const hours = Math.ceil(diff / (60 * MINUTE_MS));
  if (hours < 24) {
    return `${hours} 小时后`;
  }
  const days = Math.ceil(diff / DAY_MS);
  return `${days} 天后`;
}
