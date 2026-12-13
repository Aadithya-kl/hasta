/**
 * Opening the webcam. The stream is attached to a <video> element on this page and
 * nowhere else: nothing here records, stores or uploads it.
 */
import type { CameraFacing } from './convert';

export type CameraErrorKind =
  'not-allowed' | 'not-found' | 'in-use' | 'insecure-context' | 'unknown';

const MESSAGES: Record<CameraErrorKind, string> = {
  'not-allowed':
    'Camera access was blocked. Allow the camera for this page in your browser settings, then try again.',
  'not-found': 'No camera was found. Connect a webcam and try again.',
  'in-use':
    'The camera could not be started. Another app may be using it; close that app and try again.',
  'insecure-context':
    'The camera only works on a secure page. Open Studio from http://localhost or http://127.0.0.1.',
  unknown: 'The camera could not be started.',
};

/** A camera problem with a `kind` the UI can switch on and a friendly `message`. */
export class CameraError extends Error {
  override name = 'CameraError';

  constructor(
    readonly kind: CameraErrorKind,
    message: string = MESSAGES[kind],
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }

  /** Turn whatever getUserMedia or play() threw into a CameraError. */
  static from(err: unknown): CameraError {
    if (err instanceof CameraError) return err;
    const name = (err as { name?: string } | null)?.name ?? '';
    let kind: CameraErrorKind = 'unknown';
    if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(name)) {
      kind = 'not-allowed';
    } else if (['NotFoundError', 'DevicesNotFoundError', 'OverconstrainedError'].includes(name)) {
      kind = 'not-found';
    } else if (['NotReadableError', 'TrackStartError', 'AbortError'].includes(name)) {
      kind = 'in-use';
    }
    const detail = kind === 'unknown' && err instanceof Error ? ` (${err.message})` : '';
    return new CameraError(kind, MESSAGES[kind] + detail, { cause: err });
  }
}

export interface CameraHandle {
  stream: MediaStream;
  /**
   * Which way the camera faces: what the browser reports for the track, else what was
   * asked for, else 'user' (desktop webcams usually report nothing and face the user).
   * Pass it to `tracker.start()` so landmarks keep the selfie convention.
   */
  facing: CameraFacing;
  /** Stop the camera (the light goes off) and detach it from the video element. */
  stop(): void;
}

export interface OpenCameraOptions {
  /** A deviceId from {@link listCameras}. Takes precedence over `facingMode`. */
  deviceId?: string;
  /**
   * Front ('user', the default) or back ('environment') camera. A preference, not a
   * requirement: a computer with one webcam still opens it.
   */
  facingMode?: CameraFacing;
  /** Ideal width in pixels, default 640. */
  width?: number;
  /** Ideal height in pixels, default 480. */
  height?: number;
}

function assertCameraAvailable(): MediaDevices {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    throw new CameraError('insecure-context');
  }
  const devices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (!devices?.getUserMedia) throw new CameraError('insecure-context');
  return devices;
}

/** Ask for the camera, show it in `video` and wait until it is playing. */
export async function openCamera(
  video: HTMLVideoElement,
  opts: OpenCameraOptions = {},
): Promise<CameraHandle> {
  const devices = assertCameraAvailable();
  const constraints: MediaTrackConstraints = {
    width: { ideal: opts.width ?? 640 },
    height: { ideal: opts.height ?? 480 },
    ...(opts.deviceId
      ? { deviceId: { exact: opts.deviceId } }
      : { facingMode: opts.facingMode ?? 'user' }),
  };

  let stream: MediaStream;
  try {
    stream = await devices.getUserMedia({ video: constraints, audio: false });
  } catch (err) {
    throw CameraError.from(err);
  }

  const stop = () => {
    for (const track of stream.getTracks()) track.stop();
    if (video.srcObject === stream) video.srcObject = null;
  };

  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch (err) {
    stop();
    throw CameraError.from(err);
  }
  return { stream, stop, facing: reportedFacing(stream, opts) };
}

/** See {@link CameraHandle.facing}. */
export function reportedFacing(
  stream: Pick<MediaStream, 'getVideoTracks'>,
  opts: Pick<OpenCameraOptions, 'deviceId' | 'facingMode'> = {},
): CameraFacing {
  const reported = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
  if (reported === 'user' || reported === 'environment') return reported;
  // 'left' / 'right' (side cameras) or nothing: fall back to what was asked for.
  return opts.deviceId ? 'user' : (opts.facingMode ?? 'user');
}

/** The cameras on this device. Labels are empty until the user has allowed the camera once. */
export async function listCameras(): Promise<Array<{ deviceId: string; label: string }>> {
  const devices = assertCameraAvailable();
  const all = await devices.enumerateDevices();
  return all
    .filter((d) => d.kind === 'videoinput')
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
}
