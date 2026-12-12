/**
 * Pack format migrations (RFC 0001, section 7).
 *
 * Each entry in MIGRATIONS upgrades a pack from version N to N + 1. They run one step
 * at a time, so a version 1 file becomes version 3 by running 1→2 and then 2→3.
 *
 * Today only version 1 exists, so the table is empty. When version 2 arrives:
 *   1. write docs/rfcs/NNNN-pack-format-v2.md and schema/pack.v2.schema.json,
 *   2. add `1: migrateV1ToV2` below (a pure function, never throws away user data:
 *      anything without a place in v2 goes into extensions["hasta.migrated"]),
 *   3. add a v1 fixture file and a test that migrates it.
 */
import { CURRENT_SCHEMA_VERSION } from './types';

type JsonObject = Record<string, unknown>;
type Migration = (pack: JsonObject) => JsonObject;

export const MIGRATIONS: Readonly<Record<number, Migration>> = {
  // 1: migrateV1ToV2,
};

export class PackVersionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PackVersionError';
  }
}

/**
 * Bring a parsed pack up to the current format version.
 * Returns the (possibly new) object and the version it started from.
 * Throws PackVersionError for missing, invalid or newer versions.
 */
export function migrate(pack: JsonObject): { pack: JsonObject; from: number } {
  const from = pack.schemaVersion;
  if (from === undefined) {
    throw new PackVersionError(
      'This file has no "schemaVersion", so it is probably not a Hasta pack.',
    );
  }
  if (typeof from !== 'number' || !Number.isInteger(from) || from < 1) {
    throw new PackVersionError(
      `"schemaVersion" must be a whole number of 1 or more (found ${JSON.stringify(from)}).`,
    );
  }
  if (from > CURRENT_SCHEMA_VERSION) {
    throw new PackVersionError(
      `This pack was made by a newer version of Hasta (format ${from}; this version reads up to ${CURRENT_SCHEMA_VERSION}). Please update Hasta.`,
    );
  }
  let current = pack;
  for (let v = from; v < CURRENT_SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) {
      throw new PackVersionError(`No migration from pack format ${v} to ${v + 1} is available.`);
    }
    current = step(current);
  }
  return { pack: current, from };
}
