# Hasta governance

Hasta is a community-owned project. No company owns it. This document explains who does
what, how we make decisions, and how you can take on more responsibility.

Changing this document requires an RFC (see [RFCs](#rfcs)).

## Contents

- [Roles](#roles)
- [Contribution lanes](#contribution-lanes)
- [Decision making](#decision-making)
- [RFCs](#rfcs)
- [Becoming a reviewer or maintainer](#becoming-a-reviewer-or-maintainer)
- [Conflict resolution](#conflict-resolution)
- [Safety principles (non-negotiable)](#safety-principles-non-negotiable)
- [Code of Conduct](#code-of-conduct)

## Roles

There are four roles. Each role includes everything the role above it can do.

| Role                    | Who                                                    | What they can do                                                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Contributor**         | Anyone who opens an issue, pull request or discussion. | Propose changes, review other people's work, write RFCs, show support or concerns in comments.                                                                                                     |
| **Reviewer**            | Trusted contributors in a lane.                        | Give approving reviews that count towards merging in their lane. Triage and label issues.                                                                                                          |
| **Lane maintainer**     | People responsible for one lane.                       | Merge pull requests in their lane. Decide on lane matters by lazy consensus. Nominate reviewers. Cut releases of packages in their lane.                                                           |
| **Steering maintainer** | A small group responsible for the whole project.       | Accept or reject RFCs. Resolve conflicts between lanes. Look after the safety principles, security reports and Code of Conduct reports. Manage repository settings and secrets. Approve new lanes. |

Roles are about responsibility, not status. Everyone's review is welcome, whatever their
role.

### Steering maintainers

The steering group starts with the founding maintainer, **@Aadithya-kl**. We want at least
three steering maintainers, from more than one organisation or background, as soon as
possible. Until there are three, the founding maintainer acts as the steering group and
must still follow every rule in this document, including the waiting periods.

Steering maintainers are listed in [Current maintainers](#current-maintainers).

## Contribution lanes

Work is split into **lanes**. Each lane has its own maintainers, so no single person is a
bottleneck. A pull request that touches more than one lane needs approval from each lane
it touches.

| Lane                                  | Covers                                                                                             | Maintainers                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **Adapters**                          | `adapters/`, `packages/adapter-sdk`, [docs/adapters.md](docs/adapters.md)                          | @Aadithya-kl, seeking co-maintainers |
| **Gesture packs**                     | `packs/`, `packages/pack`, the `.hasta` format ([RFC 0001](docs/rfcs/0001-pack-format.md))         | @Aadithya-kl, seeking co-maintainers |
| **Models and recogniser**             | `packages/core` (normalisation, k-NN, DTW), model choice and accuracy work                         | @Aadithya-kl, seeking co-maintainers |
| **Platforms**                         | `daemon/`, `packages/tracker`, OS input, and later mobile and TinyML ports                         | @Aadithya-kl, seeking co-maintainers |
| **Localisation**                      | Translations of Studio and the docs                                                                | @Aadithya-kl, seeking co-maintainers |
| **Design and accessibility research** | `apps/studio` user experience, [docs/accessibility.md](docs/accessibility.md), user studies        | @Aadithya-kl, seeking co-maintainers |
| **Dataset**                           | The opt-in "Commons" of shared gesture data ([RFC 0003](docs/rfcs/0003-commons-contributions.md)). | @Aadithya-kl, seeking co-maintainers |

Shared files (root config, CI, `docs/protocol.md`, this file) belong to the steering
group.

New lanes are created by an RFC.

### Current maintainers

| GitHub       | Roles                                        |
| ------------ | -------------------------------------------- |
| @Aadithya-kl | Steering maintainer; maintainer of all lanes |

If you want to help maintain a lane, open an issue or say so in a pull request. We are
actively looking for co-maintainers in every lane.

## Decision making

### Lazy consensus

Most decisions are made by **lazy consensus**. Someone proposes a change (usually a pull
request). If nobody with the right role objects within the waiting period, the change can
go ahead.

| Kind of change                                                                                                                 | Waiting period | Who must approve                                |
| ------------------------------------------------------------------------------------------------------------------------------ | -------------- | ----------------------------------------------- |
| Normal change (bug fix, feature inside a lane, docs)                                                                           | 72 hours       | One maintainer of each lane touched             |
| Anything that touches privacy or safety (camera handling, the daemon allow-list, data that leaves the device, the kill switch) | 1 week         | One lane maintainer and one steering maintainer |
| Typo fixes, broken links, CI fixes that do not change behaviour                                                                | None           | One maintainer                                  |
| Security fixes under embargo (see [SECURITY.md](SECURITY.md))                                                                  | None           | One steering maintainer                         |

Rules:

- The waiting period starts when the change is ready for review, not when it is opened as
  a draft.
- An objection must give a reason. "I don't like it" is not enough. "This breaks packs
  made with version 1" is.
- An objection pauses the change. The people involved talk it through. If they cannot
  agree, see [Conflict resolution](#conflict-resolution).
- Waiting periods are a minimum, not a deadline. Maintainers can ask for more time.

### Voting

We try hard to avoid votes. If lazy consensus and discussion fail, the steering group
votes. A simple majority of steering maintainers decides, except where this document asks
for unanimity. Votes are recorded in the issue or pull request where they happen.

## RFCs

An **RFC** ("request for comments") is a short design document for a change that affects
many people or is hard to undo.

### When you need an RFC

You need an RFC for:

- **File formats**, such as the `.hasta` pack format.
- **Wire protocols**, such as the daemon protocol in [docs/protocol.md](docs/protocol.md).
- **Privacy or safety**: anything about camera data, what leaves the device, the daemon
  allow-list or the kill switch.
- **Public API names** in published packages (`@hasta/core`, `@hasta/pack`,
  `@hasta/adapter-sdk`, `@hasta/tracker`).
- **New dependencies in core packages** (`packages/*` and `daemon/`).
- New lanes, and changes to this document.

You do not need an RFC for bug fixes, new adapters that use the existing SDK, new gesture
packs, docs, tests, or internal refactors.

If you are not sure, open an issue and ask.

### How RFCs work

1. Open an issue with the **RFC** template to check there is interest. This is optional
   but saves time.
2. Copy an existing RFC and write yours as `docs/rfcs/NNNN-short-title.md`. Use the next
   free number, with four digits (for example `0002-commons-dataset.md`).
3. Open a pull request with the RFC. Its status is **Draft**.
4. Discuss it in the pull request. Update the RFC as you go.
5. When discussion settles, a steering maintainer announces a **final comment period** of
   at least 1 week.
6. After the final comment period, the steering group marks the RFC **Accepted** or
   **Rejected** and merges it. Rejected RFCs are merged too, so the reasoning is kept.

### RFC states

| State          | Meaning                                                        |
| -------------- | -------------------------------------------------------------- |
| **Draft**      | Being written and discussed.                                   |
| **Accepted**   | Agreed. It can be built.                                       |
| **Rejected**   | Not agreed. The RFC explains why.                              |
| **Superseded** | Replaced by a later RFC. It links to the one that replaced it. |

An accepted RFC is changed only by a new RFC that supersedes it, except for typo fixes and
clarifications that do not change meaning.

## Becoming a reviewer or maintainer

We want more maintainers. The path is open to anyone.

**Reviewer.** After a few helpful contributions or reviews in a lane, any maintainer of
that lane can nominate you. If no other maintainer of the lane objects within 72 hours,
you become a reviewer. You can also ask to be nominated.

**Lane maintainer.** Reviewers who have been active in a lane for about three months, and
who show good judgement and kindness in reviews, can be nominated by a lane or steering
maintainer. The nomination is a public issue. It passes by lazy consensus of the lane
maintainers and the steering group after 1 week.

**Steering maintainer.** Steering maintainers are chosen from lane maintainers. A steering
maintainer nominates someone in a public issue. It needs approval from a majority of the
steering group, and no objection from more than one steering maintainer, after 1 week.

**Stepping down.** You can step down at any time by saying so. Thank you for your work.
Maintainers who have not been active for six months are asked if they want to stay. If they
do not answer within a month, they move to "emeritus" and can come back by asking.

**Removal.** A maintainer can be removed for breaking the Code of Conduct or for repeated
disregard of this document. This needs a vote of the steering group, not counting the
person concerned.

## Conflict resolution

Disagreement is normal. Here is how we handle it.

1. **Talk it through** in the issue or pull request. Assume good faith. Focus on the
   problem, not the person.
2. **Ask a lane maintainer** who is not involved to help. They can suggest a compromise or
   a small experiment.
3. **Escalate to the steering group** if that does not work. Any participant can do this
   by tagging the steering maintainers. The steering group decides within two weeks and
   writes down why.
4. If a steering maintainer is part of the conflict, they do not take part in the decision.

Code of Conduct problems are not handled here. They follow the
[Code of Conduct](CODE_OF_CONDUCT.md) and are reported privately.

## Safety principles (non-negotiable)

Hasta reads a camera and presses keys on someone's computer. People must be able to trust
it completely. These principles come before any feature, deadline or convenience:

1. **Camera frames never leave the device or touch disk.** Frames are processed in memory
   and dropped. They are never saved, uploaded or sent to any server, including our own.
   This also applies to tests, fixtures, logs and bug reports.
2. **Packs hold only normalised landmarks.** A `.hasta` pack contains numbers that describe
   hand shape and motion. It never contains images, video, audio or anything that can
   rebuild a picture of a person.
3. **There is always a kill switch.** The user can stop every action at once with a global
   hotkey (Ctrl+Shift+F12) and from Studio. Nothing resumes without a deliberate action by
   the user.
4. **The daemon refuses dangerous actions.** It only runs a small allow-list of input
   commands. It never types free text, runs a shell command or launches a program.
5. **Never infer or label health or ability from movement.** Hasta does not guess,
   score, store or display anything about a person's health, disability, tremor, fatigue,
   age or skill from how they move. Gestures are recognised so they can be used, not
   judged.

These principles can only be changed by an RFC that **every** steering maintainer approves
(unanimous). Any contribution that breaks them will not be merged, however useful it is.
If you find code that breaks them, report it as a security issue (see
[SECURITY.md](SECURITY.md)).

## Code of Conduct

Everyone in the Hasta community follows the [Code of Conduct](CODE_OF_CONDUCT.md).
Steering maintainers are responsible for enforcing it.
