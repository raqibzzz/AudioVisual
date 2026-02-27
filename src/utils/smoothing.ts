import { clamp } from './math';

export const expSmoothing = (previous: number, next: number, factor: number): number =>
  previous + (next - previous) * clamp(factor, 0, 1);

export const smoothDamp = (previous: number, next: number, lambda: number, dt: number): number => {
  const factor = 1 - Math.exp(-Math.max(0, lambda) * Math.max(0, dt));
  return expSmoothing(previous, next, factor);
};
