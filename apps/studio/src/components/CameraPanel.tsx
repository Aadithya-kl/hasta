import { useEffect, useId, useRef, useState } from 'react';
import { HAND_CONNECTIONS } from '@hasta/core';
import { listCameras, type CameraFacing } from '@hasta/tracker';
import { t } from '../i18n';
import { useSnapshot, useStudio } from '../state/studio-context';
import { Meter } from './Meter';

/** Phones and tablets have a front and a back camera; desktops usually one webcam. */
function isTouchDevice(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    (navigator.maxTouchPoints > 0 ||
      (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches))
  );
}

const FACINGS: CameraFacing[] = ['user', 'environment'];

/**
 * The camera picture with the tracked hand drawn on top. The front camera's video is
 * mirrored with CSS so it looks like a mirror; the back camera's is not, because it
 * shows the hand as the person sees it. Overlay points arrive in the same view as the
 * picture (see packages/tracker/src/convert.ts). Nothing here reads pixels from the video.
 */
export function CameraPanel() {
  const { runtime, state } = useStudio();
  const snap = useSnapshot();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cameras, setCameras] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [deviceId, setDeviceId] = useState('');
  const [facing, setFacing] = useState<CameraFacing>('user');
  const [overlay, setOverlay] = useState(true);
  const selectId = useId();
  const facingHelpId = useId();
  const [touch] = useState(isTouchDevice);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !overlay) {
      canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    return runtime.onFrame((result) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.clearRect(0, 0, w, h);
      for (const points of result.display) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          const p = points[a];
          const q = points[b];
          if (!p || !q) continue;
          ctx.moveTo(p.x * w, p.y * h);
          ctx.lineTo(q.x * w, q.y * h);
        }
        ctx.stroke();
        ctx.fillStyle = '#ffb000';
        for (const p of points) {
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
  }, [runtime, overlay]);

  // Listing cameras never asks for permission; labels appear once the camera is allowed.
  useEffect(() => {
    if (snap.camera === 'on' || snap.camera === 'off')
      void listCameras()
        .then(setCameras)
        .catch(() => setCameras([]));
  }, [snap.camera]);

  const startWith = (options: { deviceId?: string; facing?: CameraFacing }) => {
    if (videoRef.current) void runtime.startCamera(videoRef.current, options);
  };
  const start = () => startWith(deviceId ? { deviceId } : { facing });
  const chooseFacing = (next: CameraFacing) => {
    setFacing(next);
    setDeviceId('');
    if (snap.camera === 'on' || snap.camera === 'error') startWith({ facing: next });
  };
  const showFacing = cameras.length > 1 || touch;
  // A camera picked by name may face either way: while it runs, show what the browser
  // reports. Only the front camera's picture is mirrored.
  const shownFacing = snap.camera === 'on' ? snap.cameraFacing : facing;
  const mirrored = shownFacing === 'user';

  const best = snap.staticDecision?.best ?? null;
  const bestLabel = best
    ? (state.pack.gestures.find((g) => g.id === best.id)?.label ?? best.id)
    : null;
  const bestThreshold = best
    ? state.pack.gestures.find((g) => g.id === best.id)?.threshold
    : undefined;

  return (
    <section className="camera-panel" aria-labelledby="camera-heading">
      <h2 id="camera-heading" className="visually-hidden">
        {t('camera.heading')}
      </h2>
      <div className="video-frame">
        <video
          ref={videoRef}
          className={mirrored ? 'video is-mirrored' : 'video'}
          muted
          playsInline
          aria-label={t('camera.videoLabel')}
        />
        <canvas ref={canvasRef} className="overlay" aria-hidden="true" />
        {snap.camera !== 'on' && (
          <div className="video-placeholder">
            {snap.camera === 'starting' ? (
              <p>{t('camera.loading')}</p>
            ) : (
              <p>{t('camera.privacy')}</p>
            )}
          </div>
        )}
      </div>

      <div className="camera-controls">
        {snap.camera === 'on' ? (
          <button type="button" className="btn" onClick={() => runtime.stopCamera()}>
            {t('camera.stop')}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={start}
            disabled={snap.camera === 'starting'}
          >
            {t('camera.start')}
          </button>
        )}
        {showFacing && (
          <fieldset className="field inline facing" aria-describedby={facingHelpId}>
            <legend>{t('camera.facing')}</legend>
            <div className="segmented">
              {FACINGS.map((f) => (
                <label key={f} className="radio">
                  <input
                    type="radio"
                    name={`${facingHelpId}-facing`}
                    value={f}
                    checked={shownFacing === f}
                    disabled={snap.camera === 'starting'}
                    onChange={() => chooseFacing(f)}
                  />
                  {t(f === 'user' ? 'camera.facing.user' : 'camera.facing.environment')}
                </label>
              ))}
            </div>
            <p id={facingHelpId} className="hint">
              {t('camera.facing.help')}
            </p>
          </fieldset>
        )}
        {cameras.length > 1 && (
          <div className="field inline">
            <label htmlFor={selectId}>{t('camera.choose')}</label>
            <select
              id={selectId}
              value={deviceId}
              onChange={(e) => {
                const id = e.currentTarget.value;
                setDeviceId(id);
                startWith(id ? { deviceId: id } : { facing });
              }}
            >
              <option value="">{t('camera.default')}</option>
              {cameras.map((c, i) => (
                <option key={c.deviceId} value={c.deviceId}>
                  {c.label || t('camera.numbered', { n: i + 1 })}
                </option>
              ))}
            </select>
          </div>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={overlay}
            onChange={(e) => setOverlay(e.currentTarget.checked)}
          />
          {t('camera.overlay')}
        </label>
      </div>

      {snap.cameraError && (
        <p className="error" role="alert">
          {snap.cameraError}
        </p>
      )}

      {snap.camera === 'on' && (
        <dl className="stats">
          <div>
            <dt>{t('camera.fps')}</dt>
            <dd>{snap.fps.toFixed(0)}</dd>
          </div>
          <div>
            <dt>{t('camera.inference')}</dt>
            <dd>{t('common.ms', { value: snap.inferenceMs.toFixed(0) })}</dd>
          </div>
          <div>
            <dt>{t('camera.hand')}</dt>
            <dd>
              {snap.hand
                ? t(snap.hand === 'left' ? 'camera.hand.left' : 'camera.hand.right')
                : t('camera.hand.none')}
            </dd>
          </div>
          <div>
            <dt>{t('camera.mode')}</dt>
            <dd>
              {snap.trackerMode === 'worker' ? t('camera.mode.worker') : t('camera.mode.main')}
            </dd>
          </div>
        </dl>
      )}

      {snap.camera === 'on' && snap.hand && (
        <div className="best-match">
          {snap.moving ? (
            <p>{t('camera.moving')}</p>
          ) : best && bestLabel ? (
            <Meter
              label={`${t('camera.best')}: ${bestLabel}`}
              value={best.confidence}
              threshold={bestThreshold}
            />
          ) : (
            <p>
              {t('camera.best')}: {t('camera.unknown')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
