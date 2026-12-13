# RFC 0003: The Commons, opt-in contributions of gesture data

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Status  | Accepted for Phase 2                                                      |
| Created | 2026-12-13                                                                |
| Depends | [RFC 0001](0001-pack-format.md) (normalisation, templates)                |
| Code    | `packages/pack` (bundle schema and validator), Studio "Contribute" screen |

## 1. Summary

The **Commons** is an open dataset of hand-gesture recordings that people choose to give.
It exists so that recognisers can be tested on many real hands instead of synthetic
ones, and so that default gestures work well for more people.

A person contributes by saving a **contribution bundle** (`.hasta-contrib`) in Studio and
submitting that file themselves. Studio never uploads anything. The bundle holds only
normalised hand-point numbers for the gestures the person picked, plus a consent record
they ticked themselves. It is a readable JSON file, so they can open it and check it
before they share it.

## 2. Goals and non-goals

Goals:

1. **Consent first.** Nothing is collected by default. Every statement is ticked by the
   person, none is pre-ticked, and the bundle records exactly what they agreed to.
2. **Collect the least that is useful.** Normalised landmarks, the kind of gesture and
   what it is meant to be. Nothing else.
3. **Transparent.** A person can read every field of their bundle. Studio shows a preview
   of what is inside before saving.
4. **Withdrawable.** Each bundle has a random contribution id that the person keeps.
   With it they can ask for their data to be removed from future releases.
5. **No new infrastructure.** No servers, accounts or upload endpoints. Submission is a
   public pull request, or a maintainer submitting on the person's behalf.

Non-goals:

- Images, video or audio. The format has no field that could hold them.
- Any label about health, disability, age, gender, ethnicity or ability. Hasta never
  infers or labels these, and the Commons never asks.
- Identifying people, or linking bundles to each other. The contribution id is random for
  each bundle.
- Free-text notes. The pack `notes` field is not copied into bundles, because free text
  is where personal details tend to end up.

## 3. Honest risks

Normalised landmarks remove where the hand was in the picture and how big it looked, but
they keep the **proportions** of the hand (relative finger lengths) and how it moves.
Hand geometry has been used for biometric identification. So **we treat contributions as
potentially personal data**, even though they contain no picture or name:

- the consent text says so in plain words (section 6);
- bundles never contain names unless the person chooses attribution under CC BY;
- the dataset's datasheet asks users not to try to identify people and not to use the data
  for biometric identification. (An open licence cannot enforce this. We say so rather
  than pretend otherwise.)
- withdrawal removes data from **future** releases, but copies that people already
  downloaded cannot be recalled. The consent text says this too.

## 4. The bundle format (version 1)

A `.hasta-contrib` file is UTF-8 JSON, at most 5 MiB, with these top-level fields:

| Field            | Type                         | Meaning                                                                                       |
| ---------------- | ---------------------------- | --------------------------------------------------------------------------------------------- |
| `format`         | `"hasta-contrib"`            | Identifies the file type.                                                                     |
| `schemaVersion`  | `1`                          | This document.                                                                                |
| `contributionId` | UUID v4 string               | Random, created when the bundle is saved. The person keeps it for withdrawal.                 |
| `license`        | `"CC0-1.0"` or `"CC-BY-4.0"` | Chosen by the person. CC0 is the default.                                                     |
| `attribution`    | string or null               | Only with CC BY: the name to credit, as typed by the person (max 80 chars). Otherwise `null`. |
| `consent`        | object                       | Section 5.                                                                                    |
| `normalisation`  | object                       | Same as in a pack (`wrist-palm-v1`, `mirror`). Copied from the pack.                          |
| `recorder`       | string                       | Software that made the bundle, for example `hasta-studio/0.2.0`.                              |
| `samples`        | array (1–500)                | Section 4.1.                                                                                  |

There is deliberately **no** date, time zone, language, device, camera, browser,
operating system, location or pack name.

### 4.1 Samples

Each sample is one template from the person's pack:

| Field        | Type                               | Meaning                                                                                        |
| ------------ | ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| `concept`    | string from the vocabulary below   | What the gesture is meant to be. Chosen by the person in Studio.                               |
| `kind`       | `"static"` or `"dynamic"`          | Hand shape or movement.                                                                        |
| `handedness` | `"left"`, `"right"` or `"any"`     | As recorded in the pack.                                                                       |
| `landmarks`  | 63 numbers                         | Static samples only. Same rules as a pack template.                                            |
| `frames`     | array of `{ t, wrist, landmarks }` | Dynamic samples only. Same rules as a pack template. `t` is milliseconds from the first frame. |

The gesture's own **label is not copied**: people name gestures in their own words,
and a name like "my bad-wrist swipe" would say more than the person intended. The
`concept` vocabulary (version 1) is:

`open-palm`, `fist`, `point`, `peace`, `thumb-up`, `thumb-down`, `pinch`, `ok`, `rock`,
`three`, `swipe-left`, `swipe-right`, `swipe-up`, `swipe-down`, `circle-clockwise`,
`circle-counter-clockwise`, `push`, `wave`, `other-static`, `other-dynamic`.

The vocabulary grows by pull request to this RFC. Readers must accept unknown concepts
from newer versions without failing.

## 5. The consent record

```json
"consent": {
  "version": 1,
  "statements": [
    "own-hands",
    "adult-or-guardian",
    "public-and-permanent",
    "no-identification-promise-understood",
    "withdrawal-understood"
  ]
}
```

`version` names the consent text in section 6. `statements` lists the ids of every
statement the person ticked. A bundle is valid only if all five are present. Studio does
not enable "Save bundle" until they are all ticked.

## 6. Consent text (version 1)

Studio shows this text, and each line has its own checkbox. Nothing is pre-ticked.

- **own-hands**: These recordings are of my own hands, made by me.
- **adult-or-guardian**: I am 18 or older, or my parent or guardian has read this and
  agrees.
- **public-and-permanent**: I understand that the samples will be published openly under
  the licence I chose, that anyone may download and use them, and that hand proportions
  and movement could, in principle, help someone recognise a person.
- **no-identification-promise-understood**: I understand that the Hasta project asks
  dataset users not to identify people, but cannot enforce this.
- **withdrawal-understood**: I understand that I can ask for my samples to be removed from
  future releases using my contribution id, and that copies already downloaded cannot be
  recalled.

Changing this text means a new consent `version`, and a pull request to this RFC.

## 7. Submitting

1. Save the bundle in Studio (Pack screen → Contribute to the Commons). Write down the
   contribution id that Studio shows. It is also inside the file.
2. Open the file in a text editor if you want to check it.
3. Submit it by pull request to the Commons dataset repository, in
   `contributions/<contributionId>.hasta-contrib`.

   A pull request is public and shows your GitHub account. If you prefer, send the file to
   a maintainer (contacts in [GOVERNANCE.md](../../GOVERNANCE.md)), who submits it for you
   without your name.

CI on the dataset repository runs `hasta-pack validate` on every bundle. Maintainers
review for compliance: valid consent, no extra fields, plausible data (not random
numbers or someone else's recordings, as far as can be told). The dataset repository is
separate from the code repository, so its size and history do not burden contributors to
the code.

## 8. Withdrawal

Open an issue in the dataset repository, or email a maintainer, quoting the contribution
id. Do not attach the file. Maintainers remove the bundle within 30 days, and it is absent
from the next release. Release notes list how many bundles were withdrawn, not which.

## 9. Releases and the datasheet

The dataset is released as versioned snapshots: a single JSON Lines file plus a
`DATASHEET.md` that follows "Datasheets for Datasets" (Gebru et al.):

- motivation and composition (counts per concept and kind);
- the collection process (this RFC);
- known gaps (who is missing; hand sizes and skin tones are **not** recorded, so the
  datasheet cannot claim balance);
- recommended and discouraged uses (no identification; no inference about health or
  ability);
- licences (CC0 and CC BY samples are released as separate files, so attribution is easy
  to honour);
- how to cite the dataset, and how to report problems.

## 10. Alternatives considered

- **An upload button in Studio.** Rejected for Phase 2. It would need a server, accounts or
  abuse handling, and a network permission in Studio, all of which weaken the core
  promise. It can be reconsidered later in a new RFC, building on the same bundle format.
- **Adding noise to hide hand proportions.** This would reduce the risk of identification,
  but it also destroys what the dataset is for: measuring recognition on real hands. We
  chose clear consent and minimal fields instead. A future RFC may add an optional
  "blurred" variant.
- **Collecting demographics to measure fairness.** Rejected. It conflicts with the rule
  that Hasta never labels people. Fairness work can use the model card's evaluation and
  volunteer studies with their own ethics review.
