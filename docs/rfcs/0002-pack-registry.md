# RFC 0002: A git-based registry for community gesture packs

| Field   | Value                                                                      |
| ------- | -------------------------------------------------------------------------- |
| Status  | Draft (Phase 1)                                                            |
| Created | 2026-12-13                                                                 |
| Depends | [RFC 0001](0001-pack-format.md) (the `.hasta` format, version 1)           |
| Code    | [`packages/cli`](../../packages/cli) (`hasta-pack`), `packs/community`, CI |
| Outputs | [`packs/index.json`](../../packs/index.json), [`packs/CATALOGUE.md`][cat]  |

[cat]: ../../packs/CATALOGUE.md

## 1. Summary

People should be able to share gesture packs and find packs others made. This RFC
defines a **registry** that is nothing more than a folder in this repository:

```text
packs/community/<author>/<pack-id>.hasta
```

A pack is added by pull request. CI checks every pack with the `hasta-pack` command-line
tool and checks that two generated files are up to date: a machine-readable index,
`packs/index.json`, and a readable catalogue, `packs/CATALOGUE.md`. People download a
pack file and import it in Studio. Studio does not talk to the registry.

## 2. Goals and non-goals

Goals:

1. **No new infrastructure.** No servers, accounts, upload endpoints or tokens. Git and
   pull requests already give us review, history, attribution and removal.
2. **Every pack is reviewed by a person** before anyone can find it in the catalogue.
3. **Easy to undo.** If the registry is a bad idea, deleting a folder ends it. Nothing in
   the pack format, Studio or the daemon depends on it.
4. **Verifiable.** The index records a SHA-256 checksum of each file, so anyone can check
   that a downloaded pack is the one that was reviewed.
5. **Works on every platform** a contributor uses, including Windows.

Non-goals for this RFC: a "browse" button in Studio (section 10), signatures (section 12),
ratings, download counts, search beyond the catalogue page, and packs hosted elsewhere.

## 3. Layout

| Path                                       | What it is                                        |
| ------------------------------------------ | ------------------------------------------------- |
| `packs/community/README.md`                | How to submit a pack.                             |
| `packs/community/<author>/<pack-id>.hasta` | A pack. Nothing else may sit in an author folder. |
| `packs/index.json`                         | Generated index (section 6).                      |
| `packs/CATALOGUE.md`                       | Generated catalogue (section 7).                  |
| `packs/examples/`                          | Example packs for docs and tests. Not registry.   |

Rules that `hasta-pack validate --registry` enforces:

- A pack is exactly two levels below `packs/community`: an author folder and the file.
  Sub-folders, packs directly in `packs/community`, and files other than `.hasta` in an
  author folder are errors. (Dotfiles such as `.gitkeep` are ignored.)
- The file name is the pack's `id` plus `.hasta`.
- The licence is allowed (section 5).
- The file is in the **standard layout**: byte for byte what `serializePack` writes for
  it (fields in RFC 0001 order, two-space indentation, number lists on one line, LF line
  endings, final newline). Studio already saves files this way. This keeps pull request
  diffs small and readable, and makes the checksum stable. `hasta-pack fmt` fixes it.

The repository's `.gitattributes` keeps `.hasta` files and the generated files at LF on
every platform, so the checksums are the same on a Windows checkout.

## 4. Authors and namespaced ids

The **author handle** is the GitHub username of the person who submits the pack, in
lowercase: 1 to 39 characters, letters `a-z`, digits and single dashes, not starting or
ending with a dash (`^[a-z0-9](?:-?[a-z0-9])*$`). GitHub usernames are unique and
case-insensitive, so lowercasing loses nothing. The handle `hasta` is reserved for packs
maintained by the project.

A pack's **namespaced id** is `<author>/<pack-id>`, for example `hasta/media-controls`.
Two authors can both publish a `swipe-deck` without clashing.

The namespaced id is a **registry concept only**. The pack file's own `id` stays a plain
slug, and **the version 1 pack format does not change**: a registry pack is an ordinary
pack that any Hasta can import, and the author handle is never written into the file.
The handle comes from the folder, so a pack can be moved between registries (or out of
one) without editing it.

The handle says who submitted the pack. The pack's `author.name` says who should be
credited, and may be a nickname. They do not have to match.

Reviewers check that the folder matches the pull request author's GitHub account, or
that a maintainer submitted it on someone's behalf. Only the author (or a maintainer)
may change packs in an author folder.

## 5. Licences

The registry accepts these [SPDX identifiers](https://spdx.org/licenses/) in a pack's
`license` field:

| Licence        | Why                                                             |
| -------------- | --------------------------------------------------------------- |
| `CC-BY-4.0`    | The default from RFC 0001: share and remix with attribution.    |
| `CC-BY-SA-4.0` | For authors who want remixes to stay open.                      |
| `CC0-1.0`      | No conditions at all; the same choice the Commons offers.       |
| `Apache-2.0`   | The licence of Hasta's code, for packs that ship with software. |

Anything else, including "non-commercial" and "no derivatives" licences, is refused.
Those are fine for packs shared elsewhere; the registry is for packs everyone may adapt
to their own hands. Adding a licence needs a change to this RFC.

## 6. `packs/index.json`

```json
{
  "indexVersion": 1,
  "packs": [
    {
      "namespacedId": "hasta/media-controls",
      "author": "hasta",
      "authorName": "Hasta examples",
      "path": "community/hasta/media-controls.hasta",
      "name": "Media controls",
      "description": "Control music and video from across the room. …",
      "license": "CC-BY-4.0",
      "schemaVersion": 1,
      "gestures": [{ "id": "open-palm", "label": "Open palm (arm)", "kind": "static" }],
      "adapters": ["os-input"],
      "sha256": "d9b5ce92…",
      "bytes": 192568
    }
  ]
}
```

| Field           | Meaning                                                                    |
| --------------- | -------------------------------------------------------------------------- |
| `indexVersion`  | Version of this layout. A change of meaning bumps it and updates this RFC. |
| `namespacedId`  | `<author>/<pack-id>`, unique.                                              |
| `author`        | The author handle (folder name).                                           |
| `authorName`    | The pack's `author.name`.                                                  |
| `path`          | Path of the pack file relative to `index.json`, always with `/`.           |
| `name`          | The pack's `name`.                                                         |
| `description`   | The pack's `description`.                                                  |
| `license`       | The pack's `license`.                                                      |
| `schemaVersion` | The pack's format version.                                                 |
| `gestures`      | For each gesture, in pack order: `id`, `label`, `kind`. Never templates.   |
| `adapters`      | Adapter ids used by the bindings, sorted, without duplicates.              |
| `sha256`        | SHA-256 of the exact file bytes, lowercase hex.                            |
| `bytes`         | File size in bytes.                                                        |

The index is **deterministic**: the same packs always give the same bytes. It has no
"generated at" time, entries are sorted by `namespacedId` using plain character-code
order (never the computer's language settings), and it is written as `JSON.stringify`
with two-space indentation and a final newline. That lets CI check it with
`hasta-pack index packs/community --check` instead of trusting contributors to run the
generator. The file belongs to `hasta-pack`, so Prettier ignores it.

The index never holds templates, so a future tool can read it without downloading
megabytes of numbers.

## 7. The catalogue

`packs/CATALOGUE.md` is generated from the same data: one section per pack, in the same
order, with the name, namespaced id, credit, licence, description, gestures, adapters, a
link to the file, its size and its checksum. All pack text is escaped, so a pack name
cannot turn into a link, an image or HTML on GitHub. It is the page people browse.

## 8. Review

A gesture packs lane maintainer (see [GOVERNANCE.md](../../GOVERNANCE.md)) reviews each
pull request. CI must pass. Reviewers then check what a program cannot:

1. **Whose hands.** Templates are synthetic (generated, as in `packs/examples`) or recorded
   from the submitter's own hands. Nobody may submit recordings of another person
   without that person's permission, which the pull request must say.
2. **Personal data.** The name, labels, description, notes and `author` hold only what the
   author chose to share. `hasta-pack validate --registry` warns about anything that
   looks like an e-mail address; it is a warning because some authors do want a contact
   address in their pack. Nothing about health or ability is ever asked for, and a
   reviewer may suggest removing it if an author wrote it.
3. **Names.** Pack names, gesture labels and the author folder are not offensive,
   misleading or impersonating someone. Maintainers decide by the
   [Code of Conduct](../../CODE_OF_CONDUCT.md).
4. **Bindings make sense.** They use adapters that exist, and do what a person would
   expect. A pack cannot do anything the daemon's allow-list does not already permit
   (RFC 0001, section 10), so this is about usefulness, not safety.
5. **Licence.** The licence is one the author can grant: they made the pack, or the pack
   they adapted allows it and is credited in `notes`.

Normal lane rules apply: approval by a lane maintainer and the 72-hour wait.

## 9. Updates, withdrawal and takedown

- **Updates:** the author edits the file in a new pull request; the index's checksum
  changes with it. The pack's `updated` field should change too (Studio does this).
- **Withdrawal:** an author may remove their pack at any time, by a pull request that
  deletes the file and regenerates the index, or by asking in an issue. Maintainers act
  on such requests within a week.
- **Takedown:** maintainers remove packs that break this RFC or the Code of Conduct, or
  that infringe someone's rights, and say why in the pull request (without repeating
  personal data).
- **Limits:** removal takes the pack out of the current repository and catalogue. Git
  history, forks and copies people downloaded remain. The submission guide says so
  before people submit. If personal data was published by mistake, maintainers can ask
  GitHub to purge it from history, but cannot promise that copies are gone.

## 10. Why Studio stays offline

Studio is "download a file, import a file". It does not fetch the index or packs, even
though both are public and static:

- The privacy promise in [docs/privacy.md](../privacy.md) is simple to check today:
  Studio's Content Security Policy only allows connections to Studio's own address and
  to the daemon on `127.0.0.1`. A browse feature would be the first exception, and it
  would tell GitHub (or a mirror) which packs a person looks at.
- Importing is already safe and familiar, and every import goes through `parsePack`.
- The registry may change shape while it is young; nothing in Studio should depend on it.

A future, explicit, user-started "browse community packs" button needs its own RFC that
covers what is requested from where, caching, and checking the SHA-256 from the index
before import.

## 11. Alternatives considered

- **A package registry (npm) or a web service.** Needs accounts, tokens and hosting, and
  moves review out of plain sight. Rejected for now; the index format would let a future
  service mirror the registry.
- **A separate repository for packs.** Keeps this repository small, but splits the
  tooling and CI from the format they check. Worth revisiting if the folder grows past a
  few hundred megabytes.
- **Namespacing inside the file** (`"id": "alice/swipe-deck"`). Would need pack format
  version 2 and break every existing reader for no gain; the folder already carries the
  author.
- **Letting Prettier format the generated files.** Would make the CLI depend on Prettier
  and its version. The CLI owns the layout instead, as it does for `.hasta` files.

## 12. Future work

- **Signatures.** Checksums prove a file matches the index, but the index is only as
  trustworthy as the repository. A later RFC may let authors sign packs (for example
  with Sigstore or SSH signatures tied to their GitHub account) and record the signature
  next to the checksum.
- An explicit, opt-in browse button in Studio (section 10).
- Tags or categories in the index, once there are enough packs to need them.
- Validating bindings against the adapters' own parameter rules in CI.
