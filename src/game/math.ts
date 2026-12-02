export const TAU = Math.PI * 2;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function length(x: number, y: number): number {
  return Math.hypot(x, y);
}

export function normalize(x: number, y: number): { x: number; y: number } {
  const magnitude = Math.hypot(x, y);
  return magnitude > 0.0001 ? { x: x / magnitude, y: y / magnitude } : { x: 0, y: 0 };
}

export function distanceSquared(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const x = a.x - b.x;
  const y = a.y - b.y;
  return x * x + y * y;
}

export function circlesOverlap(
  a: { x: number; y: number; radius: number },
  b: { x: number; y: number; radius: number },
): boolean {
  const radius = a.radius + b.radius;
  return distanceSquared(a, b) <= radius * radius;
}

export function radianceTier(carried: number): number {
  if (carried >= 30) return 4;
  if (carried >= 20) return 3;
  if (carried >= 12) return 2;
  if (carried >= 5) return 1;
  return 0;
}

export function scoreMultiplier(carried: number): number {
  return [1, 1.25, 1.6, 2, 3][radianceTier(carried)];
}

export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
