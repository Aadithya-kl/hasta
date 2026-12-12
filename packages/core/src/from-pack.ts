/**
 * Build an EngineConfig from a pack. Typed structurally, so core does not depend on
 * @hasta/pack: anything shaped like a `.hasta` pack works.
 */
import type { MotionFrame } from './dynamic';
import type { EngineConfig, EngineGesture } from './engine';
import type { HandRule } from './landmarks';

export interface PackLike {
  normalisation: { mirror: boolean };
  settings: { gestureSize: number };
  activation: EngineConfig['activation'];
  gestures: ReadonlyArray<{
    id: string;
    kind: 'static' | 'dynamic';
    handedness: HandRule;
    threshold: number;
    cooldownMs: number;
    holdMs: number;
    repeat: boolean;
    templates: ReadonlyArray<{ landmarks: number[] } | { frames: readonly MotionFrame[] }>;
  }>;
}

export function engineConfigFromPack(pack: PackLike): EngineConfig {
  const gestures: EngineGesture[] = pack.gestures.map((g) => {
    const base = {
      id: g.id,
      kind: g.kind,
      handedness: g.handedness,
      threshold: g.threshold,
      cooldownMs: g.cooldownMs,
      holdMs: g.holdMs,
      repeat: g.repeat,
    };
    return g.kind === 'static'
      ? {
          ...base,
          staticTemplates: g.templates.flatMap((t) => ('landmarks' in t ? [t.landmarks] : [])),
        }
      : {
          ...base,
          dynamicTemplates: g.templates.flatMap((t) => ('frames' in t ? [t.frames] : [])),
        };
  });
  return {
    gestures,
    mirror: pack.normalisation.mirror,
    gestureSize: pack.settings.gestureSize,
    activation: pack.activation,
  };
}
