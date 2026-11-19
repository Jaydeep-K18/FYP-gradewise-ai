import { describe, expect, it } from 'vitest';
import { boxToPercentRect, boxToStyle, nextRotation, rotatedFrame } from './regions';

describe('region box to CSS position', () => {
  it('maps [yMin, xMin, yMax, xMax] on a 0-1000 scale to percentages', () => {
    expect(boxToPercentRect([100, 200, 300, 600])).toEqual({ top: 10, left: 20, width: 40, height: 20 });
  });

  it('produces CSS strings', () => {
    expect(boxToStyle([0, 0, 1000, 1000])).toEqual({ top: '0%', left: '0%', width: '100%', height: '100%' });
    expect(boxToStyle([250, 500, 750, 900])).toEqual({ top: '25%', left: '50%', width: '40%', height: '50%' });
  });

  it('clamps boxes that spill off the page', () => {
    expect(boxToPercentRect([-50, -10, 1200, 1100])).toEqual({ top: 0, left: 0, width: 100, height: 100 });
  });

  it('tolerates swapped corners', () => {
    expect(boxToPercentRect([300, 600, 100, 200])).toEqual(boxToPercentRect([100, 200, 300, 600]));
  });
});

describe('rotation maths', () => {
  it('cycles clockwise quarter turns', () => {
    expect(nextRotation(0)).toBe(90);
    expect(nextRotation(270)).toBe(0);
  });

  it('keeps the frame the same size for 0 and 180 degrees', () => {
    expect(rotatedFrame(400, 600, 0)).toEqual({ width: 400, height: 600, offsetLeft: 0, offsetTop: 0 });
    expect(rotatedFrame(400, 600, 180)).toEqual({ width: 400, height: 600, offsetLeft: 0, offsetTop: 0 });
  });

  it('swaps the frame size and centres the page for quarter turns', () => {
    expect(rotatedFrame(400, 600, 90)).toEqual({ width: 600, height: 400, offsetLeft: 100, offsetTop: -100 });
  });
});
