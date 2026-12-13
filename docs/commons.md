# Contributing to the Commons

The Commons is an open collection of hand-gesture samples that people choose to give,
so Hasta can be tested on many real hands. Contributing is optional, and nothing is ever
sent automatically. The rules are in [RFC 0003](rfcs/0003-commons-contributions.md).
This page is the short version.

## What you give

When you save a contribution bundle in Studio (Pack screen, "Contribute to the Commons"),
the file contains:

- normalised hand-point numbers for the gestures **you pick** (no pictures, ever);
- for each gesture, what it is meant to be, chosen from a fixed list such as `swipe-left`
  or `thumb-up` (your own gesture names are not included);
- whether it was a left, right or either-hand gesture;
- the licence you chose: **CC0** (no credit needed; the default) or **CC BY 4.0** (credit
  the name you type);
- the five consent statements you ticked, and a random contribution id.

It does **not** contain your pack name, author name, notes, actions, settings, any date or
time, or anything about your device, camera, browser or location. Open the file in a text
editor and check for yourself.

## Before you contribute, please know

- Hand proportions and movement are personal in a quiet way: they could, in principle,
  help someone recognise a person. The dataset asks users not to try, but an open licence
  cannot enforce that.
- Once a release is published, copies that people downloaded cannot be recalled. You can
  ask for removal from **future** releases with your contribution id.
- Only record your own hands. If you are under 18, ask a parent or guardian first.

## How to submit

1. In Studio, record your gestures as usual, then open **Pack → Contribute to the
   Commons**.
2. Pick the gestures to share and what each one is, choose a licence, read and tick the
   consent statements, and save the `.hasta-contrib` file. Write down the contribution
   id.
3. Optional: check it with `pnpm hasta-pack validate yourfile.hasta-contrib`.
4. Submit it by pull request to the Commons dataset repository, as
   `contributions/<contribution-id>.hasta-contrib`. A pull request shows your GitHub
   account. If you prefer, send the file to a maintainer listed in
   [GOVERNANCE.md](../GOVERNANCE.md), who will submit it without your name.

> **Status:** the dataset repository is being set up by the maintainers. Until it is
> announced in the README, please keep your bundle; nothing is lost by waiting.

## Withdrawing

Open an issue in the dataset repository, or email a maintainer, quoting your
contribution id. Do not attach the file. It will be removed within 30 days and left out of
the next release.

## What the dataset is for, and not for

For: measuring and improving how well gesture recognition works for many people, and
choosing better default gestures.

Not for: identifying people, biometric authentication, or inferring anything about a
person's health, ability, age or identity. Hasta never labels people, and the Commons does
not collect such labels.
