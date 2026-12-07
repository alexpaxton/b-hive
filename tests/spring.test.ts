import { describe, expect, it } from 'vitest';
import { Spring } from '../src/hive/spring';

describe('Spring', () => {
  it('reaches the target and stops', () => {
    const spring = new Spring(0, { stiffness: 400, damping: 30 });
    spring.target = 100;
    let frames = 0;
    while (spring.step(1 / 60) && frames < 600) frames++;
    expect(frames).toBeLessThan(600);
    expect(spring.value).toBe(100);
    expect(spring.atRest).toBe(true);
  });

  it('set jumps with no motion', () => {
    const spring = new Spring(0, { stiffness: 400, damping: 30 });
    spring.set(5);
    expect(spring.step(1 / 60)).toBe(false);
    expect(spring.value).toBe(5);
  });
});
