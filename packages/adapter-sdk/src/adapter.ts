/**
 * The Adapter interface: what every Hasta adapter implements.
 *
 * An adapter turns a high-level action ("next slide", "play/pause") into one or more of
 * the daemon's allow-listed commands. Adapters are plain data plus one pure function, so
 * they are easy to test without a daemon. See docs/adapters.md.
 */
import { checkCommand, isKeyName, type DaemonCommand } from './commands';

/** How Studio should render and validate one action parameter. */
export type ParamSpec =
  | { name: string; label: string; type: 'key'; default: string; description?: string }
  | { name: string; label: string; type: 'keys'; default: string[]; description?: string }
  | {
      name: string;
      label: string;
      type: 'choice';
      options: ReadonlyArray<{ value: string; label: string }>;
      default: string;
      description?: string;
    }
  | {
      name: string;
      label: string;
      type: 'integer';
      min: number;
      max: number;
      default: number;
      description?: string;
    }
  | { name: string; label: string; type: 'boolean'; default: boolean; description?: string };

export interface ActionDescriptor {
  /** Slug, unique within the adapter: "next-slide". */
  id: string;
  label: string;
  description: string;
  params: readonly ParamSpec[];
}

export type Params = Record<string, unknown>;

export interface Adapter {
  /** Slug, unique across adapters: "presenter". */
  id: string;
  name: string;
  description: string;
  version: string;
  actions: readonly ActionDescriptor[];
  /** Turn an action and its (already resolved) parameters into daemon commands. */
  toCommands(actionId: string, params: Params): DaemonCommand[];
}

export class AdapterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdapterError';
  }
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Check an adapter definition once, when it is created. Throws AdapterError on mistakes. */
export function defineAdapter<A extends Adapter>(adapter: A): A {
  if (!SLUG.test(adapter.id))
    throw new AdapterError(`Adapter id "${adapter.id}" must be a slug like "my-app".`);
  const seen = new Set<string>();
  for (const action of adapter.actions) {
    if (!SLUG.test(action.id)) throw new AdapterError(`Action id "${action.id}" must be a slug.`);
    if (seen.has(action.id)) throw new AdapterError(`Action id "${action.id}" is used twice.`);
    seen.add(action.id);
    const names = new Set<string>();
    for (const p of action.params) {
      if (names.has(p.name))
        throw new AdapterError(`Parameter "${p.name}" is used twice in "${action.id}".`);
      names.add(p.name);
    }
  }
  return adapter;
}

/** Fill in defaults and check parameter types. Throws AdapterError with a readable message. */
export function resolveParams(action: ActionDescriptor, params: Params = {}): Params {
  const out: Params = {};
  for (const spec of action.params) {
    const value = params[spec.name] ?? spec.default;
    switch (spec.type) {
      case 'key':
        if (!isKeyName(value))
          throw new AdapterError(`${spec.label}: "${String(value)}" is not a key Hasta can press.`);
        break;
      case 'keys':
        if (
          !Array.isArray(value) ||
          value.length < 2 ||
          value.length > 4 ||
          !value.every(isKeyName)
        ) {
          throw new AdapterError(`${spec.label}: choose 2 to 4 keys.`);
        }
        break;
      case 'choice':
        if (!spec.options.some((o) => o.value === value)) {
          throw new AdapterError(`${spec.label}: "${String(value)}" is not one of the choices.`);
        }
        break;
      case 'integer':
        if (
          typeof value !== 'number' ||
          !Number.isInteger(value) ||
          value < spec.min ||
          value > spec.max
        ) {
          throw new AdapterError(
            `${spec.label}: must be a whole number from ${spec.min} to ${spec.max}.`,
          );
        }
        break;
      case 'boolean':
        if (typeof value !== 'boolean') throw new AdapterError(`${spec.label}: must be on or off.`);
        break;
    }
    out[spec.name] = value;
  }
  return out;
}

/** All adapters Studio knows about. */
export class AdapterRegistry {
  private readonly adapters = new Map<string, Adapter>();

  constructor(adapters: readonly Adapter[] = []) {
    for (const a of adapters) this.register(a);
  }

  register(adapter: Adapter): void {
    if (this.adapters.has(adapter.id))
      throw new AdapterError(`Adapter "${adapter.id}" is already registered.`);
    this.adapters.set(adapter.id, adapter);
  }

  get(id: string): Adapter | undefined {
    return this.adapters.get(id);
  }

  list(): Adapter[] {
    return [...this.adapters.values()];
  }

  action(adapterId: string, actionId: string): ActionDescriptor | undefined {
    return this.get(adapterId)?.actions.find((a) => a.id === actionId);
  }

  /**
   * Resolve a binding to daemon commands, checking everything on the way.
   * Throws AdapterError with a message suitable for showing to the user.
   */
  commandsFor(binding: { adapterId: string; action: string; params: Params }): DaemonCommand[] {
    const adapter = this.get(binding.adapterId);
    if (!adapter) throw new AdapterError(`The adapter "${binding.adapterId}" is not installed.`);
    const action = adapter.actions.find((a) => a.id === binding.action);
    if (!action) throw new AdapterError(`${adapter.name} has no action "${binding.action}".`);
    const commands = adapter.toCommands(action.id, resolveParams(action, binding.params));
    for (const c of commands) {
      const problem = checkCommand(c);
      if (problem) throw new AdapterError(problem);
    }
    return commands;
  }
}
