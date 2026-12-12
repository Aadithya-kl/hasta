# Write your first adapter in 30 minutes

This guide walks you through writing a Hasta adapter from an empty folder to a pull
request. The worked example is an adapter for **VLC media player**. By the end you will
have written four small files, run the tests, tried the adapter against the daemon without
pressing any real keys, and know what reviewers will look for.

You need the repository set up as described in
[CONTRIBUTING.md](../CONTRIBUTING.md#set-up-your-computer). You do not need a webcam until
the very last step.

## Contents

- [What an adapter is](#what-an-adapter-is)
- [The pieces you will use](#the-pieces-you-will-use)
- [Worked example: a VLC adapter](#worked-example-a-vlc-adapter)
- [Register the adapter in Studio](#register-the-adapter-in-studio)
- [Try it with the daemon in dry-run mode](#try-it-with-the-daemon-in-dry-run-mode)
- [Choosing keys](#choosing-keys)
- [Naming rules](#naming-rules)
- [Checklist before you open a pull request](#checklist-before-you-open-a-pull-request)
- [How review works](#how-review-works)
- [What adapters cannot do (yet)](#what-adapters-cannot-do-yet)

## What an adapter is

When you map a gesture to an action in Studio, the pack stores a **binding** (see
[RFC 0001, section 5.6](rfcs/0001-pack-format.md#56-binding)):

```json
{ "gestureId": "swipe-left", "adapterId": "vlc", "action": "next", "params": {}, "enabled": true }
```

An **adapter** is the TypeScript module that knows what `adapterId: "vlc"`,
`action: "next"` means. It runs inside Studio, in the browser, and turns the binding into
one or more **daemon commands**. There are only four kinds
([docs/protocol.md, section 5](protocol.md#5-commands-the-allow-list)):

| Kind          | Example                                               |
| ------------- | ----------------------------------------------------- |
| `key_press`   | `{ "kind": "key_press", "key": "space" }`             |
| `key_combo`   | `{ "kind": "key_combo", "keys": ["ctrl", "up"] }`     |
| `mouse_click` | `{ "kind": "mouse_click", "button": "left", "count": 1 }` |
| `scroll`      | `{ "kind": "scroll", "dx": 0, "dy": 3 }`              |

Studio sends those commands to `hasta-daemon`, a small Python program on your computer,
which turns them into real input.

So an adapter is a **translator from friendly actions to allow-listed key presses, clicks
and scrolls**, and nothing more. It cannot run programs, open files, type text or move the
pointer. That is on purpose: a gesture can be misrecognised, so the worst a gesture can
do has to stay small. The adapter SDK checks every command in Studio, and the daemon checks
every command again in Python (`daemon/hasta_daemon/allowlist.py`) before it touches the
keyboard or mouse. Even a buggy or hostile adapter cannot get past the daemon.

Why write an adapter at all, when the built-in **Keyboard & mouse** adapter
(`adapters/os-input`) can already press any allowed key? Because an adapter gives people
actions with names they understand ("Volume up" instead of "Ctrl + ↑"), sensible defaults,
and the right shortcut for their system, so they do not have to look up an app's hotkeys
themselves.

## The pieces you will use

Everything comes from two workspace packages.

From `@hasta/adapter-sdk` (`packages/adapter-sdk/src`):

- **`defineAdapter(adapter)`** checks your adapter once, when the module loads: the adapter
  id and every action id must be slugs, action ids must be unique, and parameter names must
  be unique within an action. It throws `AdapterError` if something is wrong, and returns
  the adapter unchanged.
- **`Adapter`** is the shape you fill in: `id`, `name`, `description`, `version`,
  `actions`, and one function, `toCommands(actionId, params)`.
- **`ActionDescriptor`**: `id`, `label`, `description` and `params` (a list of
  `ParamSpec`).
- **`ParamSpec`** tells Studio how to show and check one parameter. There are five types:

  | `type`     | Extra fields                 | Studio shows             | Value            |
  | ---------- | ---------------------------- | ------------------------ | ---------------- |
  | `'key'`    | `default`                    | a key picker             | `string`         |
  | `'keys'`   | `default`                    | modifier boxes and a key | `string[]`       |
  | `'choice'` | `options`, `default`         | a drop-down              | `string`         |
  | `'integer'`| `min`, `max`, `default`      | a slider                 | `number`         |
  | `'boolean'`| `default`                    | a checkbox               | `boolean`        |

  Every spec also has `name`, `label` and an optional `description`.

- **`AdapterError`**: throw it with a sentence a person can read.
- **`AdapterRegistry`**: Studio's list of adapters. Its `commandsFor(binding)` method fills
  in parameter defaults (`resolveParams`), checks parameter values, calls your
  `toCommands`, and runs every returned command through **`checkCommand`**, which mirrors
  the daemon's allow-list. Your tests use the registry in exactly the same way.
- **`DaemonCommand`**: the type of the four command objects above.

From `@hasta/adapter-os-input` (`adapters/os-input/src/index.ts`), four small helpers that
build commands for you: `keyPress(key)`, `keyCombo(...keys)`, `click(button, count)` and
`scroll(dx, dy)`.

Your `toCommands` function receives parameters **after** defaults have been filled in and
values checked, so you never have to handle a missing or out-of-range value yourself.

## Worked example: a VLC adapter

VLC's default hotkeys
([VideoLAN wiki: Hotkeys](https://wiki.videolan.org/Hotkeys/)) are:

| Action              | Windows and Linux | macOS     |
| ------------------- | ----------------- | --------- |
| Play or pause       | Space             | Space     |
| Next item           | N                 | Cmd + →   |
| Previous item       | P                 | Cmd + ←   |
| Volume up           | Ctrl + ↑          | Cmd + ↑   |
| Volume down         | Ctrl + ↓          | Cmd + ↓   |
| Full screen         | F                 | Cmd + F   |

Always check these against the version you are using (in VLC: Tools → Preferences →
Hotkeys on Windows and Linux, VLC → Settings → Hotkeys on macOS). People can change them,
and they have changed between VLC releases.

An adapter is **not told which operating system it is running on** (see
[What adapters cannot do (yet)](#what-adapters-cannot-do-yet)). The honest way to handle the
macOS differences is a `choice` parameter, so the person picks their system once per
binding. Actions that are the same everywhere (play or pause) do not need it.

Create four files.

```
adapters/vlc/
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts
    └── index.test.ts
```

### `adapters/vlc/package.json`

This mirrors `adapters/presenter/package.json` exactly, apart from the name and
description.

```json
{
  "name": "@hasta/adapter-vlc",
  "version": "0.0.0",
  "private": true,
  "description": "VLC media player: play/pause, next and previous, volume and full screen.",
  "license": "Apache-2.0",
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  },
  "scripts": {
    "typecheck": "tsc --noEmit -p tsconfig.json"
  },
  "dependencies": {
    "@hasta/adapter-os-input": "workspace:*",
    "@hasta/adapter-sdk": "workspace:*"
  }
}
```

There is no build step: Studio and Vitest import the TypeScript source directly through
`exports`.

### `adapters/vlc/tsconfig.json`

The same as the presenter's:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true,
    "lib": ["ES2022", "DOM"]
  },
  "include": ["src"]
}
```

### `adapters/vlc/src/index.ts`

```ts
/**
 * vlc: control VLC media player with gestures.
 *
 * VLC's default hotkeys differ between Windows/Linux and macOS, and adapters are not told
 * which system they run on, so each action that differs takes a "system" choice.
 * Shortcuts: https://wiki.videolan.org/Hotkeys/ (check them in VLC → Preferences → Hotkeys).
 */
import {
  AdapterError,
  defineAdapter,
  type DaemonCommand,
  type Params,
  type ParamSpec,
} from '@hasta/adapter-sdk';
import { keyCombo, keyPress } from '@hasta/adapter-os-input';

type System = 'windows-linux' | 'macos';

const SYSTEM_PARAM: ParamSpec = {
  name: 'system',
  label: 'Your computer',
  type: 'choice',
  default: 'windows-linux',
  options: [
    { value: 'windows-linux', label: 'Windows or Linux' },
    { value: 'macos', label: 'macOS' },
  ],
};

const STEPS_PARAM: ParamSpec = {
  name: 'steps',
  label: 'Volume steps',
  type: 'integer',
  min: 1,
  max: 5,
  default: 1,
  description: 'How many volume steps one gesture makes.',
};

/** VLC's default shortcut for each action, per system. */
const SHORTCUTS: Record<string, Record<System, DaemonCommand>> = {
  'play-pause': { 'windows-linux': keyPress('space'), macos: keyPress('space') },
  next: { 'windows-linux': keyPress('n'), macos: keyCombo('cmd', 'right') },
  previous: { 'windows-linux': keyPress('p'), macos: keyCombo('cmd', 'left') },
  'volume-up': { 'windows-linux': keyCombo('ctrl', 'up'), macos: keyCombo('cmd', 'up') },
  'volume-down': { 'windows-linux': keyCombo('ctrl', 'down'), macos: keyCombo('cmd', 'down') },
  fullscreen: { 'windows-linux': keyPress('f'), macos: keyCombo('cmd', 'f') },
};

export const vlc = defineAdapter({
  id: 'vlc',
  name: 'VLC media player',
  description: 'Play and pause, skip, change the volume and go full screen in VLC.',
  version: '0.1.0',
  actions: [
    {
      id: 'play-pause',
      label: 'Play or pause',
      description: 'Play or pause (Space).',
      params: [],
    },
    {
      id: 'next',
      label: 'Next item',
      description: 'Go to the next item in the playlist (N, or Cmd+→ on macOS).',
      params: [SYSTEM_PARAM],
    },
    {
      id: 'previous',
      label: 'Previous item',
      description: 'Go to the previous item in the playlist (P, or Cmd+← on macOS).',
      params: [SYSTEM_PARAM],
    },
    {
      id: 'volume-up',
      label: 'Volume up',
      description: 'Turn the volume up (Ctrl+↑, or Cmd+↑ on macOS).',
      params: [SYSTEM_PARAM, STEPS_PARAM],
    },
    {
      id: 'volume-down',
      label: 'Volume down',
      description: 'Turn the volume down (Ctrl+↓, or Cmd+↓ on macOS).',
      params: [SYSTEM_PARAM, STEPS_PARAM],
    },
    {
      id: 'fullscreen',
      label: 'Full screen',
      description: 'Go in or out of full screen (F, or Cmd+F on macOS).',
      params: [SYSTEM_PARAM],
    },
  ],
  toCommands(actionId: string, params: Params): DaemonCommand[] {
    const shortcut = SHORTCUTS[actionId];
    if (!shortcut) throw new AdapterError(`VLC has no action "${actionId}".`);
    // play-pause has no "system" parameter, so fall back to Windows/Linux.
    const command = shortcut[(params.system as System | undefined) ?? 'windows-linux'];
    if (actionId === 'volume-up' || actionId === 'volume-down') {
      return Array.from({ length: params.steps as number }, () => command);
    }
    return [command];
  },
});

export default vlc;
```

A few things worth noticing:

- **Plain data first.** The `SHORTCUTS` table is the whole adapter; `toCommands` just
  looks things up. Reviewers can check it against VLC's documentation at a glance.
- **`integer` parameters** are a good way to offer "how much". Here one gesture can make
  up to five volume steps. Keep the maximum small: the daemon refuses more than 20 commands
  a second (`rate_limited`), and a misrecognised gesture should not be able to blast the
  volume.
- **Unknown actions throw `AdapterError`.** The registry already refuses unknown action
  ids before calling `toCommands`, but throwing keeps the function honest if it is ever
  called directly.
- **Studio fills in defaults.** `params.system` and `params.steps` are always set for the
  actions that declare them, because `resolveParams` runs first. The `?? 'windows-linux'`
  is only for `play-pause`, which has no parameters.

### `adapters/vlc/src/index.test.ts`

Tests follow the presenter's style: build an `AdapterRegistry` with just your adapter, call
`commandsFor`, and compare the **command objects**. Tests never connect to a daemon and never
press a real key ([CONTRIBUTING.md, Testing rules](../CONTRIBUTING.md#testing-rules)).

```ts
import { describe, expect, it } from 'vitest';
import { AdapterRegistry, checkCommand } from '@hasta/adapter-sdk';
import { vlc } from './index';

// These tests only look at the command objects. Nothing here talks to a daemon or
// presses a real key (CONTRIBUTING.md → Testing rules).
const registry = new AdapterRegistry([vlc]);
const run = (action: string, params: Record<string, unknown> = {}) =>
  registry.commandsFor({ adapterId: 'vlc', action, params });

describe('vlc adapter', () => {
  it('plays and pauses with Space', () => {
    expect(run('play-pause')).toEqual([{ kind: 'key_press', key: 'space' }]);
  });

  it('uses the Windows and Linux shortcuts by default', () => {
    expect(run('next')).toEqual([{ kind: 'key_press', key: 'n' }]);
    expect(run('previous')).toEqual([{ kind: 'key_press', key: 'p' }]);
    expect(run('volume-up')).toEqual([{ kind: 'key_combo', keys: ['ctrl', 'up'] }]);
    expect(run('volume-down')).toEqual([{ kind: 'key_combo', keys: ['ctrl', 'down'] }]);
    expect(run('fullscreen')).toEqual([{ kind: 'key_press', key: 'f' }]);
  });

  it('uses the macOS shortcuts when asked', () => {
    const mac = { system: 'macos' };
    expect(run('next', mac)).toEqual([{ kind: 'key_combo', keys: ['cmd', 'right'] }]);
    expect(run('previous', mac)).toEqual([{ kind: 'key_combo', keys: ['cmd', 'left'] }]);
    expect(run('volume-up', mac)).toEqual([{ kind: 'key_combo', keys: ['cmd', 'up'] }]);
    expect(run('fullscreen', mac)).toEqual([{ kind: 'key_combo', keys: ['cmd', 'f'] }]);
  });

  it('repeats the volume shortcut once per step', () => {
    expect(run('volume-down', { steps: 3 })).toEqual([
      { kind: 'key_combo', keys: ['ctrl', 'down'] },
      { kind: 'key_combo', keys: ['ctrl', 'down'] },
      { kind: 'key_combo', keys: ['ctrl', 'down'] },
    ]);
  });

  it('refuses bad parameters with a readable message', () => {
    expect(() => run('volume-up', { steps: 9 })).toThrow(/1 to 5/);
    expect(() => run('next', { system: 'amiga' })).toThrow(/not one of the choices/);
    expect(() => run('rewind')).toThrow(/no action "rewind"/);
  });

  it('only produces allow-listed commands', () => {
    for (const action of vlc.actions) {
      for (const system of ['windows-linux', 'macos']) {
        for (const c of run(action.id, { system, steps: 5 })) expect(checkCommand(c)).toBeNull();
      }
    }
  });
});
```

The last test is the important one: it walks every action and every choice and proves that
nothing your adapter produces would be refused by the daemon. Every adapter should have a
test like it.

### Install, test and typecheck

From the repository root:

```bash
pnpm install                                         # links the new workspace package
pnpm exec vitest run adapters/vlc                    # just your tests
pnpm exec tsc --noEmit -p adapters/vlc/tsconfig.json # just your types
```

`pnpm install` adds an `adapters/vlc` entry to `pnpm-lock.yaml`; commit that change with
your adapter. The root `vitest.config.ts` already includes `adapters/**/*.test.ts`, so
`pnpm test` will pick your tests up with no extra configuration.

We ran exactly these files and commands while writing this guide: 6 tests pass, and `tsc`,
ESLint and Prettier report no problems.

## Register the adapter in Studio

Studio does not load adapters at run time; they are compiled in. Two small edits:

**1. `apps/studio/package.json`**: add your package to `dependencies`, next to the other
adapters (keep the list in alphabetical order):

```json
    "@hasta/adapter-os-input": "workspace:*",
    "@hasta/adapter-presenter": "workspace:*",
    "@hasta/adapter-vlc": "workspace:*",
```

**2. `apps/studio/src/runtime/runtime.ts`**: import the adapter beside the others, and add
it to the `AdapterRegistry` in the `Runtime` class:

```ts
import { osInput } from '@hasta/adapter-os-input';
import { presenter } from '@hasta/adapter-presenter';
import { vlc } from '@hasta/adapter-vlc';
```

```ts
export class Runtime {
  readonly registry = new AdapterRegistry([osInput, presenter, vlc]);
```

Then run `pnpm install` again and `pnpm typecheck`. The **Actions** screen builds its
"Action set" drop-down from `runtime.registry.list()`, so your adapter appears there with no
UI changes, and the parameter editors come from your `ParamSpec`s.

A pack that refers to an adapter Studio does not have is still valid; Studio shows "The
adapter … is not installed" and never fires that binding.

## Try it with the daemon in dry-run mode

In dry-run mode the daemon logs every command instead of pressing keys, so you can check
the whole chain safely.

**Terminal 1: the daemon.** From the repository root:

macOS and Linux:

```bash
python3 -m venv daemon/.venv
source daemon/.venv/bin/activate
pip install -e daemon
hasta-daemon --dry-run
```

Windows (PowerShell):

```powershell
python -m venv daemon\.venv
daemon\.venv\Scripts\activate
pip install -e daemon
hasta-daemon --dry-run
```

(`daemon/.venv` is ignored by Git, and it is also where the end-to-end test in
`scripts/e2e-daemon.test.ts` looks for a Python with the daemon installed.)

The daemon prints a pairing token and a one-step pairing link such as
`http://127.0.0.1:5173/#pair=K7QF-2MXD-9PZA-HT3W`.

**Terminal 2: Studio.**

```bash
pnpm fetch-models   # once, if you have not already
pnpm dev
```

Then:

1. Open the pairing link from terminal 1 (or open Studio, go to **Connect**, and paste the
   token).
2. Press **Resume actions**. The daemon always starts with actions stopped.
3. Record a gesture or two on the **Gestures** screen, or load an example pack on the
   **Pack** screen.
4. On **Actions**, set "Action set" to **VLC media player** and pick an action.
5. Perform the gesture. Terminal 1 should show a line such as:

   ```
   … INFO hasta_daemon.sinks: [dry-run] key_combo ctrl+up
   ```

If the daemon refuses a command you will see the reason in Studio's activity log
(`action_not_allowed` with a sentence explaining why). When you are happy, you can run the
daemon without `--dry-run` and try it with VLC itself. The kill switch is **Ctrl+Shift+F12**
(in the daemon) or **Esc** (in Studio).

## Choosing keys

- **Use the app's own documented shortcuts**, and link the documentation in a comment at the
  top of `src/index.ts`, as the VLC example does.
- **Use only allowed key names.** The full list is in
  [docs/protocol.md, section 5.1](protocol.md#51-key-names) and in `KEY_NAMES` in
  `packages/adapter-sdk/src/commands.ts`. There is no numeric keypad, no `+` key (use
  `shift` + `equals`), and `f13`–`f24` do not exist on every system (the daemon answers
  `sink_error`).
- **Combos:** 2 to 4 distinct keys, modifiers (`ctrl`, `shift`, `alt`, `cmd`) first and
  exactly one ordinary key last. `cmd` is the Windows key on Windows and Command on macOS.
- **Denied combos.** These are refused on every system (`DENIED_COMBOS` in
  `packages/adapter-sdk/src/commands.ts` and `daemon/hasta_daemon/allowlist.py`):

  | Combo              | Why                                       |
  | ------------------ | ----------------------------------------- |
  | `cmd+r`            | Windows Run dialog                        |
  | `cmd+x`            | Windows power-user menu                   |
  | `ctrl+alt+delete`  | Secure attention sequence                 |
  | `ctrl+shift+f12`   | Hasta's own kill-switch hotkey            |

  The order of keys does not matter. Because the list applies everywhere, **Cmd+R and Cmd+X
  are also unavailable on macOS** (where they usually mean "reload" or "cut"). If an app
  needs one of them on macOS, leave that action out on macOS and say so in the description.
- **Prefer actions that are easy to undo.** Play or pause, next, volume: fine. Delete, close
  window, leave meeting, send: think hard, and if you include them, do not make them the
  first action in the list (Studio picks the first action by default when someone chooses
  your adapter).
- **Keys go to whatever window has focus.** Pick shortcuts that do little harm if VLC is
  not the focused app. A bare `n` typed into a chat window is annoying; `ctrl+alt+delete`
  is why the deny-list exists.
- **Use `media_*` keys only when you mean the system-wide media controls.** They are
  handled by the operating system and may control a different player.

## Naming rules

- **Adapter id**: a lowercase slug, letters, digits and single dashes (`vlc`,
  `google-meet`). `defineAdapter` checks this with the pattern
  `^[a-z0-9]+(-[a-z0-9]+)*$`. It must be unique across adapters; the registry throws if two
  adapters share an id.
- **Folder and package**: `adapters/<id>` and `@hasta/adapter-<id>`.
- **Action ids**: slugs too, unique within the adapter (`play-pause`, `volume-up`).
- **Parameter names**: unique within an action. Use short camelCase or single words
  (`system`, `steps`). A binding can store at most 16 parameters.
- **Ids are stored in people's packs.** Once an adapter is released, never rename its id,
  an action id or a parameter name, and never remove a choice value. Add new ones instead.
- **Labels and descriptions** are what people read. Write them as plain words ("Volume
  up"), and put the shortcut in the description so people can check what will be pressed.

## Checklist before you open a pull request

- [ ] The adapter lives in `adapters/<id>` with `package.json`, `tsconfig.json`,
      `src/index.ts` and `src/index.test.ts`, following the presenter's layout.
- [ ] Every shortcut has been checked against the app's official documentation, which is
      linked in a comment, on every system you claim to support.
- [ ] Platform differences are handled honestly (a `choice` parameter, or a clear note in
      the description).
- [ ] No action uses a denied combo, and no action is destructive by default.
- [ ] Tests cover every action and every choice value, including a test that every command
      passes `checkCommand`. Tests never connect to a daemon or press real keys.
- [ ] The adapter is registered in `apps/studio/src/runtime/runtime.ts` and listed in
      `apps/studio/package.json`, and `pnpm-lock.yaml` is updated.
- [ ] You tried it in Studio with `hasta-daemon --dry-run`, and with the real app if you
      have it.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.
- [ ] The pull request title is a Conventional Commit, for example
      `feat(adapters): add VLC adapter`, and the template is filled in.

## How review works

Adapters belong to the **Adapters** lane. A lane maintainer reviews your pull request, and
it waits at least 72 hours for objections before merging. CI runs on Windows, macOS and
Linux. New adapters that use the existing SDK do **not** need an RFC. The full process is in
[CONTRIBUTING.md](../CONTRIBUTING.md#development-workflow) and
[GOVERNANCE.md](../GOVERNANCE.md).

If you want to check the idea first, open an issue with the **New adapter** template
(`.github/ISSUE_TEMPLATE/new-adapter.yml`). Reviewers will mostly ask about three things:
are the shortcuts right, could a misrecognised gesture cause harm, and do the labels make
sense to someone who has never seen the app's hotkey list.

## What adapters cannot do (yet)

Some of these are deliberate safety limits and will not change. Others are simply not
built yet.

- **Type text, run programs or shell commands, open files or URLs.** Never; these are
  outside the daemon's allow-list by design.
- **Move the pointer.** Clicks and scrolls happen wherever the pointer already is.
- **Hold a key down** (for example push-to-talk). Every command presses and releases.
- **Know which operating system they run on.** The daemon reports its platform in its
  `welcome` message (`DaemonClient.welcome.platform`), but it is not passed to
  `toCommands`. For now, use a `choice` parameter as the VLC example does.
- **Know which app is focused, or send keys to a particular app.** Keys go to the focused
  window. A per-app focus check is a proposed daemon feature that needs an RFC first.
- **Talk to an app's own API** (VLC's web interface, OBS WebSocket, and so on). Adapters
  run in Studio, whose Content Security Policy only allows connections to its own origin and
  the local daemon.
- **Be installed separately.** Adapters are compiled into Studio; there is no plug-in
  loader.

### Proposing a new daemon command

If your idea really needs something new from the daemon (a new command kind, a new key
name, a different limit), that changes the wire protocol and the allow-list, so it needs an
**RFC** ([GOVERNANCE.md, RFCs](../GOVERNANCE.md#rfcs)):

1. Open an issue with the **RFC idea** template (`.github/ISSUE_TEMPLATE/rfc.yml`) to check
   there is interest. Describe the adapter you want to build and why the four existing
   command kinds are not enough.
2. Write `docs/rfcs/NNNN-short-title.md` (copy `docs/rfcs/0001-pack-format.md` for the
   structure). Cover the safety story: what is the worst a misrecognised gesture could do
   with the new command, and how is it limited?
3. The change has to land on both sides together: `daemon/hasta_daemon/allowlist.py` and
   `packages/adapter-sdk/src/commands.ts`, plus `docs/protocol.md`. Changes to the
   allow-list also need a steering maintainer's review and wait 1 week.

Thank you for writing an adapter. Every one makes Hasta useful to more people.
