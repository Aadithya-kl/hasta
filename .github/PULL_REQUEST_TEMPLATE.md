<!--
Thank you for contributing to Hasta!
Give this pull request a Conventional Commit title, for example "fix(daemon): release modifiers on error".
-->

## Summary

<!-- What does this change and why? Link the issue it fixes, for example "Fixes #12". -->

## Lane

<!-- Tick the lane or lanes this touches. -->

- [ ] Adapters
- [ ] Gesture packs
- [ ] Models and recogniser
- [ ] Platforms (daemon, tracker)
- [ ] Localisation
- [ ] Design and accessibility research
- [ ] Docs, CI or tooling only

## How I tested it

<!-- Commands you ran, and anything you checked by hand (which OS and browser). -->

## Checklist

- [ ] The title follows [Conventional Commits](https://www.conventionalcommits.org/) (`type(scope): summary`).
- [ ] Tests added or updated, and `pnpm test` passes (and `pytest` in `daemon/` if I changed it).
- [ ] `pnpm lint` passes (and `ruff check .` in `daemon/` if I changed it).
- [ ] `pnpm typecheck` passes.
- [ ] Docs are updated where needed.
- [ ] For UI changes: the [accessibility checklist](../CONTRIBUTING.md#accessibility-checklist-for-ui-changes) passes (keyboard only, visible focus, 44px targets, screen-reader labels, no time limits, `prefers-reduced-motion`).
- [ ] Privacy: no camera frames or images are stored, logged or sent anywhere, including in tests and fixtures.
- [ ] No new dependencies, or they were discussed in an issue first (new dependencies in core packages need an RFC).
- [ ] Tests never press real keys (they use the `FakeSink` or a fake client) and do not sleep.
