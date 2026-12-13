# Community gesture packs

This folder is the Hasta pack registry: gesture packs shared by the community, added by
pull request. The rules are in [RFC 0002](../../docs/rfcs/0002-pack-registry.md); this
page is the short version. Browse what is here in [CATALOGUE.md](../CATALOGUE.md).

## Using a pack

Open the pack file on GitHub, download it (the "Download raw file" button), and import it
in Hasta Studio: **Pack → Import a .hasta file**. Studio never downloads anything by
itself. If you want to check the file first, compare its SHA-256 with the one in the
catalogue.

## Adding your pack

1. **Make the pack in Studio** and export it. Record the gestures with your own hands (or
   use synthetic data). Read the pack's text before you share it: the templates are
   numbers, not pictures, but they do describe the shape of your hand, and anything you
   wrote in the description or notes will be public.
2. **Choose a licence.** The registry accepts `CC-BY-4.0` (the default), `CC-BY-SA-4.0`,
   `CC0-1.0` and `Apache-2.0`. Set it in the pack's `license` field.
3. **Put the file in a folder named after your GitHub username, in lowercase:**

   ```text
   packs/community/<your-github-username>/<pack-id>.hasta
   ```

   The file name must be the pack's `id` (shown in Studio, and in the file as `"id"`).
   For example, user `SamLee` with a pack whose id is `swipe-deck` adds
   `packs/community/samlee/swipe-deck.hasta`. Together they make the pack's registry name,
   `samlee/swipe-deck`. The folder `hasta` is kept for packs the project maintains.

4. **Check it and update the index** from the repository root:

   ```bash
   pnpm hasta-pack fmt packs/community/samlee/swipe-deck.hasta   # standard layout
   pnpm hasta-pack validate --registry packs/community             # all the rules
   pnpm hasta-pack info packs/community/samlee/swipe-deck.hasta  # read the summary
   pnpm hasta-pack index packs/community                          # updates packs/index.json and packs/CATALOGUE.md
   ```

   These commands work the same in PowerShell on Windows. Commit the pack together with
   the updated `packs/index.json` and `packs/CATALOGUE.md`.

5. **Open a pull request** titled `pack: <pack name>`. CI runs the same checks. A
   gesture packs maintainer reviews it (see [what reviewers check](#what-reviewers-check)).

To update your pack later, change the file, run the same commands and open another pull
request. Only you (or a maintainer) can change packs in your folder.

## What reviewers check

- The checks pass and the index is up to date.
- The templates are synthetic or recorded from the submitter's own hands.
- The name, labels, description and notes are not offensive and contain no personal data
  beyond what the author clearly chose to share. `hasta-pack validate` warns about
  e-mail addresses so nobody publishes one by accident.
- Bindings use known adapters and do something a person would expect from the gesture.

## Removing a pack

Authors can remove their own pack at any time with a pull request that deletes the file
and updates the index, or by opening an issue. Maintainers can remove packs that break the
rules or the [Code of Conduct](../../CODE_OF_CONDUCT.md). Removal is from the current
repository only: git history and copies people already downloaded remain.
