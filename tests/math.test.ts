import { describe, expect, it } from 'vitest';
import { circlesOverlap, clamp, formatTime, normalize, radianceTier, scoreMultiplier } from '../src/game/math';

describe('math utilities', () => {
  it('clamps values to the supplied range', () => {
    expect(clamp(-2, 0, 10)).toBe(0);
    expect(clamp(7, 0, 10)).toBe(7);
    expect(clamp(20, 0, 10)).toBe(10);
  });

  it('normalizes diagonal input without exceeding unit speed', () => {
    const direction = normalize(1, 1);
    expect(direction.x).toBeCloseTo(Math.SQRT1_2);
    expect(direction.y).toBeCloseTo(Math.SQRT1_2);
    expect(Math.hypot(direction.x, direction.y)).toBeCloseTo(1);
  });

  it('handles a zero-length direction', () => {
    expect(normalize(0, 0)).toEqual({ x: 0, y: 0 });
  });

  it('uses the sum of radii for circle collisions', () => {
    const a = { x: 0, y: 0, radius: 10 };
    expect(circlesOverlap(a, { x: 15, y: 0, radius: 5 })).toBe(true);
    expect(circlesOverlap(a, { x: 15.1, y: 0, radius: 5 })).toBe(false);
  });

  it('formats run times as minutes and seconds', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65.9)).toBe('1:05');
    expect(formatTime(-4)).toBe('0:00');
  });
});

describe('Radiance risk and reward', () => {
  it.each([
    [0, 0, 1],
    [4, 0, 1],
    [5, 1, 1.25],
    [12, 2, 1.6],
    [20, 3, 2],
    [30, 4, 3],
    [80, 4, 3],
  ])('maps %i carried Light to tier %i and %i× score', (carried, tier, multiplier) => {
    expect(radianceTier(carried)).toBe(tier);
    expect(scoreMultiplier(carried)).toBe(multiplier);
  });
});
