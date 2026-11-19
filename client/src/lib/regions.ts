import type { AnswerRegion } from '@gradewise/shared';

/** Region box as sent by the API: [yMin, xMin, yMax, xMax] on a 0–1000 scale. */
export type RegionBox = AnswerRegion['box'];

export interface PercentRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const clamp = (n: number): number => Math.min(1000, Math.max(0, n));

/** Convert a normalised region box to percentage offsets inside the page box. */
export function boxToPercentRect(box: RegionBox): PercentRect {
  const [a, b, c, d] = box;
  const yMin = clamp(Math.min(a, c));
  const yMax = clamp(Math.max(a, c));
  const xMin = clamp(Math.min(b, d));
  const xMax = clamp(Math.max(b, d));
  return {
    top: yMin / 10,
    left: xMin / 10,
    width: (xMax - xMin) / 10,
    height: (yMax - yMin) / 10,
  };
}

export function boxToStyle(box: RegionBox): { top: string; left: string; width: string; height: string } {
  const r = boxToPercentRect(box);
  return { top: `${r.top}%`, left: `${r.left}%`, width: `${r.width}%`, height: `${r.height}%` };
}

export type Rotation = 0 | 90 | 180 | 270;

export function nextRotation(r: Rotation): Rotation {
  return ((r + 90) % 360) as Rotation;
}

export interface RotatedFrame {
  /** Size of the outer box that reserves layout space. */
  width: number;
  height: number;
  /** Where the unrotated inner box sits inside the outer box before it is rotated about its centre. */
  offsetLeft: number;
  offsetTop: number;
}

/** Layout maths for rotating a w×h page by a quarter turn without overlapping its neighbours. */
export function rotatedFrame(w: number, h: number, rotation: Rotation): RotatedFrame {
  const odd = rotation === 90 || rotation === 270;
  const width = odd ? h : w;
  const height = odd ? w : h;
  return { width, height, offsetLeft: (width - w) / 2, offsetTop: (height - h) / 2 };
}
