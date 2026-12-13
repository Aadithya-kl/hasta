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
 *
 * BACK CAMERA (`facing: 'environment'`, RFC 0004 §2)
 * ---------------------------------------------------
 * The front camera looks at the person, who sees a mirror picture of themself. The back
 * camera looks where the person looks: their hand is in front of the phone and the
 * screen shows it unmirrored, just as they see it. To keep one coordinate convention for
 * both, we map a back-camera hand to the coordinates the SAME physical pose would get
 * from the front camera.
 *
 * The two cameras face opposite ways, so going from one camera's view to the other is a
 * half turn about the vertical axis: x → −x and z → −z (y stays). The front camera's
 * selfie view mirrors x (x ← 1 − x). Combining the two, a back-camera point becomes
 * x ← x (not mirrored: a move to the person's left is already a move to the left of the
 * picture) and z ← −z (depth now points away from the person instead of towards them).
 * Only flipping x would leave z backwards, so a palm towards the person would read as a
 * palm away from them, and right-hand templates would look like left hands.
 *
 * Handedness is NOT changed. Any real camera, front or back, records an unmirrored
 * photograph, and a photograph keeps chirality: a right hand is still a right hand in
 * it, from whichever side it is seen. MediaPipe's label names the hand in the picture
 * it was given (the raw frame, never mirrored by the browser or by us), so it already
 * names the person's real hand for the back camera too. Mirroring is only a display
 * effect (CSS on the front camera's <video>), it never touches the frames.
 *
 * Which side the person is on cannot be told from the image, so this assumes the usual
 * case above. Someone who props the phone up with the back camera facing themself gets
 * swapped left and right movements; the docs tell them to use the front camera.
 */
import { LANDMARK_COUNT } from '@hasta/core';
import type { Hand, HandObservation, Point3 } from '@hasta/core';

/** Which way the camera faces, as in getUserMedia's `facingMode`. */
export type CameraFacing = 'user' | 'environment';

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
   * The same hands (same order as `hands`) in plain image coordinates of the picture as
   * shown (mirrored for the front camera, unmirrored for the back camera): x and y in
   * 0–1 of the picture, NOT isotropic. Use these to draw overlays.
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
 * Convert a MediaPipe result for a video frame of `videoWidth` × `videoHeight` pixels,
 * taken by a camera facing `facing` (default the front camera, 'user').
 *
 * Hands without exactly 21 landmarks or without a Left/Right label are dropped (both
 * from `hands` and `display`, so the two arrays always line up).
 */
export function toTrackerHands(
  result: RawHandResult,
  videoWidth: number,
  videoHeight: number,
  facing: CameraFacing = 'user',
): ConvertedHands {
  const aspect = videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 1;
  const labels = result.handedness ?? result.handednesses ?? [];
  const hands: HandObservation[] = [];
  const display: Point3[][] = [];

  result.landmarks.forEach((landmarks, i) => {
    const category = labels[i]?.[0];
    const hand = category ? anatomicalHand(category.categoryName) : null;
    if (!category || !hand || landmarks.length !== LANDMARK_COUNT) return;

    // Front: selfie view (mirror x). Back: keep x, turn depth round (module comment).
    const view =
      facing === 'environment'
        ? landmarks.map((p) => ({ x: p.x, y: p.y, z: 0 - p.z })) // 0 − z: no −0
        : landmarks.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
    display.push(view);
    hands.push({
      hand, // the real hand for either camera (module comment)
      score: category.score,
      points: view.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z * aspect })),
    });
  });

  return { hands, display };
}
