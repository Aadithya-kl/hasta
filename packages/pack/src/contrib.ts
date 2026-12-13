/**
 * Commons contribution bundles (`.hasta-contrib`), RFC 0003.
 *
 * A bundle is what a person chooses to give to the open gesture dataset: normalised
 * landmark samples of gestures they picked, what each gesture is meant to be (a word from
 * a fixed vocabulary, never their own label), the licence they chose, and the consent
 * statements they ticked. It has no field for images, dates, devices, names of gestures
 * or free text, and nothing here sends it anywhere: people submit the file themselves.
 */
import { Ajv2020 } from 'ajv/dist/2020.js';
import schema from '../schema/contrib.v1.schema.json' with { type: 'json' };
import type { DynamicFrame, LandmarkArray, Pack, PackIssue } from './types';
import { formatAjvErrors, MAX_REPORTED_ISSUES } from './validate';

export const CONTRIB_FORMAT = 'hasta-contrib';
export const CONTRIB_SCHEMA_VERSION = 1;
export const CONTRIB_EXTENSION = '.hasta-contrib';
const MAX_CONTRIB_BYTES = 5 * 1024 * 1024;

/** What a sample is meant to be (RFC 0003 §4.1, vocabulary version 1). */
export const CONTRIB_CONCEPTS = [
  'open-palm',
  'fist',
  'point',
  'peace',
  'thumb-up',
  'thumb-down',
  'pinch',
  'ok',
  'rock',
  'three',
  'swipe-left',
  'swipe-right',
  'swipe-up',
  'swipe-down',
  'circle-clockwise',
  'circle-counter-clockwise',
  'push',
  'wave',
  'other-static',
  'other-dynamic',
] as const;
export type ContribConcept = (typeof CONTRIB_CONCEPTS)[number];

/** Consent text version 1 (RFC 0003 §6). Every statement must be ticked. */
export const CONSENT_VERSION = 1;
export const CONSENT_STATEMENTS = [
  {
    id: 'own-hands',
    text: 'These recordings are of my own hands, made by me.',
  },
  {
    id: 'adult-or-guardian',
    text: 'I am 18 or older, or my parent or guardian has read this and agrees.',
  },
  {
    id: 'public-and-permanent',
    text: 'I understand that the samples will be published openly under the licence I chose, that anyone may download and use them, and that hand proportions and movement could, in principle, help someone recognise a person.',
  },
  {
    id: 'no-identification-promise-understood',
    text: 'I understand that the Hasta project asks dataset users not to identify people, but cannot enforce this.',
  },
  {
    id: 'withdrawal-understood',
    text: 'I understand that I can ask for my samples to be removed from future releases using my contribution id, and that copies already downloaded cannot be recalled.',
  },
] as const;
export type ConsentStatementId = (typeof CONSENT_STATEMENTS)[number]['id'];

export type ContribLicense = 'CC0-1.0' | 'CC-BY-4.0';

export interface StaticSample {
  concept: string;
  kind: 'static';
  handedness: 'left' | 'right' | 'any';
  landmarks: LandmarkArray;
}

export interface DynamicSample {
  concept: string;
  kind: 'dynamic';
  handedness: 'left' | 'right' | 'any';
  frames: DynamicFrame[];
}

export type ContribSample = StaticSample | DynamicSample;

export interface ContributionBundle {
  format: typeof CONTRIB_FORMAT;
  schemaVersion: typeof CONTRIB_SCHEMA_VERSION;
  contributionId: string;
  license: ContribLicense;
  attribution: string | null;
  consent: { version: number; statements: string[] };
  normalisation: Pack['normalisation'];
  recorder: string;
  samples: ContribSample[];
}

// ---------------------------------------------------------------------------
// Validation

let compiled: ReturnType<Ajv2020['compile']> | null = null;

function validator(): ReturnType<Ajv2020['compile']> {
  compiled ??= new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true }).compile(
    schema,
  );
  return compiled;
}

/** The published JSON Schema for bundles. */
export const contribSchema: unknown = schema;

/** Check a parsed value. Returns an empty array when the bundle is valid. */
export function validateContribution(value: unknown): PackIssue[] {
  const validate = validator();
  if (!validate(value)) {
    return formatAjvErrors(validate.errors ?? [], value, {
      fallback: 'the file does not match the contribution format',
      extraFieldHint: '(bundles may only contain the fields in RFC 0003)',
    });
  }
  const bundle = value as ContributionBundle;
  const issues: PackIssue[] = [];
  if (bundle.consent.version !== CONSENT_VERSION) {
    issues.push({
      path: 'consent → version',
      message: `this Hasta knows consent text version ${CONSENT_VERSION} only (found ${bundle.consent.version})`,
    });
  } else {
    for (const s of CONSENT_STATEMENTS) {
      if (!bundle.consent.statements.includes(s.id)) {
        issues.push({ path: 'consent → statements', message: `"${s.id}" was not agreed to` });
      }
    }
  }
  if (bundle.license === 'CC0-1.0' && bundle.attribution !== null) {
    issues.push({
      path: 'attribution',
      message: 'must be null with CC0-1.0 (attribution is only used with CC-BY-4.0)',
    });
  }
  if (bundle.license === 'CC-BY-4.0' && !bundle.attribution?.trim()) {
    issues.push({ path: 'attribution', message: 'give a name to credit when choosing CC-BY-4.0' });
  }
  bundle.samples.forEach((sample, i) => {
    if (sample.kind === 'dynamic') {
      for (let k = 1; k < sample.frames.length; k++) {
        if (sample.frames[k]!.t <= sample.frames[k - 1]!.t) {
          issues.push({ path: `samples[${i}] → frames[${k}] → t`, message: 'times must increase' });
          break;
        }
      }
    }
  });
  return issues.slice(0, MAX_REPORTED_ISSUES);
}

/** Concepts in a valid bundle that this version's vocabulary does not know (warn, don't fail). */
export function unknownConcepts(bundle: ContributionBundle): string[] {
  const known = new Set<string>(CONTRIB_CONCEPTS);
  return [...new Set(bundle.samples.map((s) => s.concept).filter((c) => !known.has(c)))];
}

export type ContribParseResult =
  { ok: true; bundle: ContributionBundle; warnings: string[] } | { ok: false; errors: PackIssue[] };

/** Read `.hasta-contrib` text. Never throws for bad input. */
export function parseContribution(text: string): ContribParseResult {
  // Characters, not bytes: close enough for a sanity limit and needs no TextEncoder.
  if (text.length > MAX_CONTRIB_BYTES) {
    return { ok: false, errors: [{ path: '', message: 'The file is larger than 5 MB.' }] };
  }
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, errors: [{ path: '', message: 'The file is not valid JSON.' }] };
  }
  const errors = validateContribution(data);
  if (errors.length > 0) return { ok: false, errors };
  const bundle = data as ContributionBundle;
  const warnings = unknownConcepts(bundle).map(
    (c) => `"${c}" is not in this version's concept list; it may come from a newer Hasta`,
  );
  return { ok: true, bundle, warnings };
}

/** Bundle text: stable field order, one number list per line, trailing newline. */
export function serializeContribution(bundle: ContributionBundle): string {
  const ordered: ContributionBundle = {
    format: bundle.format,
    schemaVersion: bundle.schemaVersion,
    contributionId: bundle.contributionId,
    license: bundle.license,
    attribution: bundle.attribution,
    consent: { version: bundle.consent.version, statements: [...bundle.consent.statements] },
    normalisation: { method: bundle.normalisation.method, mirror: bundle.normalisation.mirror },
    recorder: bundle.recorder,
    samples: bundle.samples.map((s) =>
      s.kind === 'static'
        ? { concept: s.concept, kind: s.kind, handedness: s.handedness, landmarks: s.landmarks }
        : {
            concept: s.concept,
            kind: s.kind,
            handedness: s.handedness,
            frames: s.frames.map((f) => ({ t: f.t, wrist: f.wrist, landmarks: f.landmarks })),
          },
    ),
  };
  // Keep number arrays on one line so a person can scroll through the file.
  const text = JSON.stringify(ordered, null, 2).replace(
    /\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g,
    (_, inner: string) => `[${inner.replace(/,\s+/g, ', ')}]`,
  );
  return text + '\n';
}

// ---------------------------------------------------------------------------
// Creating a bundle from a pack

export interface ContributionChoice {
  gestureId: string;
  concept: ContribConcept;
}

export interface CreateContributionOptions {
  pack: Pack;
  choices: ContributionChoice[];
  license: ContribLicense;
  attribution?: string | null;
  /** Ids of the consent statements the person ticked. */
  consent: string[];
  recorder: string;
  /** Injectable for tests; defaults to crypto.randomUUID(). */
  newId?: () => string;
}

/**
 * Build a bundle from the chosen gestures of a pack. Copies only the templates and
 * handedness: never the gesture label, pack name, author, notes, bindings or settings.
 * Throws if the result would not be a valid bundle (for example missing consent).
 */
export function createContribution(options: CreateContributionOptions): ContributionBundle {
  const byId = new Map(options.pack.gestures.map((g) => [g.id, g]));
  const samples: ContribSample[] = [];
  for (const choice of options.choices) {
    const gesture = byId.get(choice.gestureId);
    if (!gesture) throw new Error(`The pack has no gesture "${choice.gestureId}".`);
    for (const template of gesture.templates) {
      samples.push(
        gesture.kind === 'static'
          ? {
              concept: choice.concept,
              kind: 'static',
              handedness: gesture.handedness,
              landmarks: [...(template as { landmarks: LandmarkArray }).landmarks],
            }
          : {
              concept: choice.concept,
              kind: 'dynamic',
              handedness: gesture.handedness,
              frames: (template as { frames: DynamicFrame[] }).frames.map((f) => ({
                t: f.t,
                wrist: [...f.wrist] as DynamicFrame['wrist'],
                landmarks: [...f.landmarks],
              })),
            },
      );
    }
  }
  const bundle: ContributionBundle = {
    format: CONTRIB_FORMAT,
    schemaVersion: CONTRIB_SCHEMA_VERSION,
    contributionId: (options.newId ?? randomUUID)(),
    license: options.license,
    attribution: options.license === 'CC-BY-4.0' ? options.attribution?.trim() || null : null,
    consent: { version: CONSENT_VERSION, statements: [...options.consent] },
    normalisation: { ...options.pack.normalisation },
    recorder: options.recorder,
    samples,
  };
  const issues = validateContribution(bundle);
  if (issues.length > 0) {
    throw new Error(issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('\n'));
  }
  return bundle;
}

/** A random UUID v4 from the platform (browsers and Node 22 both have crypto.randomUUID). */
function randomUUID(): string {
  return (globalThis as unknown as { crypto: { randomUUID(): string } }).crypto.randomUUID();
}

/** Suggested file name: `<contributionId>.hasta-contrib`. */
export function contributionFileName(bundle: Pick<ContributionBundle, 'contributionId'>): string {
  return `${bundle.contributionId}${CONTRIB_EXTENSION}`;
}
