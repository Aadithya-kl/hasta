import { describe, expect, it } from 'vitest';
import { FpsMeter, nextTimestamp } from './stats';

describe('nextTimestamp', () => {
  it('uses the clock when it moves forward', () => {
    expect(nextTimestamp(100, 133.4)).toBe(133.4);
  });

  it('stays strictly increasing when the clock repeats or goes back', () => {
    expect(nextTimestamp(100, 100)).toBe(101);
    expect(nextTimestamp(100, 99)).toBe(101);
  });
});

describe('FpsMeter', () => {
  it('reports 0 until it has seen two frames', () => {
    const fps = new FpsMeter();
    expect(fps.tick(0)).toBe(0);
    expect(fps.tick(40)).toBeCloseTo(25);
  });

  it('settles on the steady frame rate', () => {
    const fps = new FpsMeter();
    let value = 0;
    for (let i = 0; i < 200; i++) value = fps.tick(i * 33.3333);
    expect(value).toBeCloseTo(30, 1);
  });

  it('smooths a single slow frame', () => {
    const fps = new FpsMeter(0.1);
    for (let i = 0; i <= 10; i++) fps.tick(i * 20); // 50 fps
    const after = fps.tick(10 * 20 + 100); // one 10 fps interval
    expect(after).toBeCloseTo(50 + 0.1 * (10 - 50));
  });

  it('starts over after reset', () => {
    const fps = new FpsMeter();
    fps.tick(0);
    fps.tick(10);
    fps.reset();
    expect(fps.tick(5000)).toBe(0);
  });
});
