/**
 * Pure conversion from a MediaPipe Hand Landmarker result to Hasta's coordinate
 * convention (RFC 0001, section 8.1). No DOM, no MediaPipe import: easy to unit test.
 *
 * MediaPipe gives, per hand, 21 points with x and y in 0–1 of the raw (unmirrored)
 * camera image and z roughly on the same scale as x. Hasta wants:
 *
 * - **Selfie view:** `x ← 1 − x`, so the picture matches what the person sees on screen.
 * - **Isotropic:** x and z multiplied by the aspect ratio (width ÷ height), y unchanged,
 *   so one unit is the same length on every axis.
 * - **Anatomical hand:** with the raw (unmirrored) camera image that Hasta feeds it,
 *   tasks-vision's label already names the person's real hand ("Left and Right
 *   handedness correspond to the subject's hands, not the viewer", tasks-vision d.ts;
 *   checked with MediaPipe's own right_hands.jpg test image). Mirroring the image
 *   before detection would invert it, so we never do that.
 */
import { LANDMARK_COUNT } from '@hasta/core';
import type { Hand, HandObservation, Point3 } from '@hasta/core';

/** One handedness category, as MediaPipe reports it. */
export interface RawCategory {
  categoryName: string;
  score: number;
}

/** The parts of MediaPipe's `HandLandmarkerResult` we use (structurally compatible). */
export interface RawHandResult {
  landmarks: ReadonlyArray<ReadonlyArray<Point3>>;
  handedness?: ReadonlyArray<ReadonlyArray<RawCategory>>;
  /** Older, deprecated name of `handedness`; used only if `handedness` is missing. */
  handednesses?: ReadonlyArray<ReadonlyArray<RawCategory>>;
}

export interface ConvertedHands {
  /** Hands in isotropic selfie-view coordinates, ready for matching and recording. */
  hands: HandObservation[];
  /**
   * The same hands (same order as `hands`) in plain selfie-view image coordinates:
   * x and y in 0–1 of the picture, NOT isotropic. Use these to draw overlays.
   */
  display: Point3[][];
}

/** The person's real hand for a MediaPipe label (see the module comment). */
export function anatomicalHand(label: string): Hand | null {
  const l = label.toLowerCase();
  if (l === 'left') return 'left';
  if (l === 'right') return 'right';
  return null;
}

/**
 * Convert a MediaPipe result for a video frame of `videoWidth` × `videoHeight` pixels.
 *
 * Hands without exactly 21 landmarks or without a Left/Right label are dropped (both
 * from `hands` and `display`, so the two arrays always line up).
 */
export function toTrackerHands(
  result: RawHandResult,
  videoWidth: number,
  videoHeight: number,
): ConvertedHands {
  const aspect = videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 1;
  const labels = result.handedness ?? result.handednesses ?? [];
  const hands: HandObservation[] = [];
  const display: Point3[][] = [];

  result.landmarks.forEach((landmarks, i) => {
    const category = labels[i]?.[0];
    const hand = category ? anatomicalHand(category.categoryName) : null;
    if (!category || !hand || landmarks.length !== LANDMARK_COUNT) return;

    const selfie = landmarks.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
    display.push(selfie);
    hands.push({
      hand,
      score: category.score,
      points: selfie.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z * aspect })),
    });
  });

  return { hands, display };
}
