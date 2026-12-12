# RFC 0001: The `.hasta` pack format, version 1

| Field   | Value                                                  |
| ------- | ------------------------------------------------------ |
| Status  | Accepted (Phase 0)                                     |
| Created | 2026-12-12                                             |
| Schema  | [`packages/pack/schema/pack.v1.schema.json`][schema]   |
| Code    | [`packages/pack`](../../packages/pack) (`@hasta/pack`) |

[schema]: ../../packages/pack/schema/pack.v1.schema.json

## 1. Summary

A **pack** is one file that holds everything Hasta needs to recognise a person's
gestures and turn them into actions:

- the **gestures**, each stored as a few _templates_ (normalised hand-landmark numbers,
  never images),
- the **bindings** that map a gesture to an adapter action ("swipe left" → presenter
  "next slide"),
- the **activation** rules (an optional "arm" gesture and an idle timeout),
- who made it and under which licence.

A pack is a UTF-8 JSON document with the extension `.hasta`. It is validated against a
published JSON Schema (draft 2020-12) plus a few cross-reference rules that JSON Schema
cannot express (section 6).

## 2. Goals and non-goals

Goals:

1. **Private by construction.** A pack can only hold numbers that describe hand shape and
   motion. There is no field for images, video, audio or free-form binary data.
2. **Readable by humans.** Someone should be able to open a pack in a text editor and
   understand it.
3. **Portable.** A pack recorded on one machine works on another machine and in another
   Hasta implementation (a future mobile app or microcontroller port), because the
   normalisation is specified here and not left to the code.
4. **Evolvable.** Every file says which version of this format it uses, and old files keep
   working through explicit migrations.

Non-goals for version 1: a registry or signing (Phase 1+), multi-hand gestures, face or
body landmarks, per-device calibration data.

## 3. File basics

| Property              | Rule                                                                 |
| --------------------- | -------------------------------------------------------------------- |
| Encoding              | UTF-8, no byte-order mark required                                   |
| Extension             | `.hasta`                                                             |
| Media type (informal) | `application/vnd.hasta.pack+json`                                    |
| Maximum size          | 5 MiB. Readers refuse larger files before parsing.                   |
| Numbers               | Finite JSON numbers. Landmark values are rounded to 4 decimal places |
| Default licence       | `CC-BY-4.0` (Creative Commons Attribution 4.0)                       |

The Hasta **code** is Apache-2.0. Gesture **packs** default to **CC BY 4.0** so they can be
shared and remixed with attribution. An author may choose another licence by writing its
[SPDX identifier](https://spdx.org/licenses/) in `license`.

## 4. A complete example

Landmark arrays are shortened with `…` here; real files hold 63 numbers.

```json
{
  "$schema": "https://hasta.invalid/schema/pack.v1.schema.json",
  "schemaVersion": 1,
  "id": "one-hand-presenter",
  "name": "One-hand presenter",
  "description": "Point to go forward, thumb back to go back. Open palm arms.",
  "author": { "name": "Hasta examples", "url": "https://github.com/Aadithya-kl/hasta" },
  "license": "CC-BY-4.0",
  "created": "2026-12-12T10:00:00.000Z",
  "updated": "2026-12-12T10:00:00.000Z",
  "normalisation": { "method": "wrist-palm-v1", "mirror": true },
  "settings": { "gestureSize": 1 },
  "activation": {
    "mode": "armed",
    "armGestureId": "open-palm",
    "disarmGestureId": null,
    "idleTimeoutMs": 8000
  },
  "gestures": [
    {
      "id": "open-palm",
      "label": "Open palm",
      "kind": "static",
      "handedness": "any",
      "threshold": 0.7,
      "cooldownMs": 1000,
      "holdMs": 300,
      "repeat": false,
      "templates": [{ "landmarks": [0, 0, 0, 0.42, -0.31, -0.05, "…"] }]
    },
    {
      "id": "swipe-left",
      "label": "Swipe left",
      "kind": "dynamic",
      "handedness": "any",
      "threshold": 0.6,
      "cooldownMs": 800,
      "holdMs": 0,
      "repeat": false,
      "templates": [
        {
          "frames": [
            { "t": 0, "wrist": [0, 0, 0], "landmarks": ["…63 numbers…"] },
            { "t": 33, "wrist": [-0.21, 0.01, 0], "landmarks": ["…"] }
          ]
        }
      ]
    }
  ],
  "bindings": [
    {
      "gestureId": "swipe-left",
      "adapterId": "presenter",
      "action": "next-slide",
      "params": {},
      "enabled": true
    }
  ],
  "notes": ""
}
```

## 5. Fields

Required fields are in **bold**.

### 5.1 Top level

| Field               | Type            | Meaning                                                                                                                                                       |
| ------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$schema`           | string          | Optional. Lets editors find the schema. Ignored by Hasta.                                                                                                     |
| **`schemaVersion`** | integer         | Version of this format. This RFC defines `1`. See section 7.                                                                                                  |
| **`id`**            | slug            | Machine name: lowercase letters, digits and single dashes, 1–64 characters (`one-hand-presenter`). Unique per author; a registry may namespace it later.      |
| **`name`**          | string (1–80)   | Human name shown in Studio.                                                                                                                                   |
| **`description`**   | string (0–500)  | One or two sentences.                                                                                                                                         |
| **`author`**        | object          | `{ "name": string (1–80), "url"?: URI }`. The name is whatever the author wants to be credited as; it may be a nickname.                                      |
| **`license`**       | string          | SPDX licence identifier, default `CC-BY-4.0`.                                                                                                                 |
| **`created`**       | date-time       | RFC 3339 timestamp of first creation.                                                                                                                         |
| **`updated`**       | date-time       | RFC 3339 timestamp of the last save.                                                                                                                          |
| **`normalisation`** | object          | How templates were normalised (section 8).                                                                                                                    |
| **`settings`**      | object          | Pack-wide recogniser settings (5.2).                                                                                                                          |
| **`activation`**    | object          | When actions are allowed to fire (5.3).                                                                                                                       |
| **`gestures`**      | array (0–64)    | The gestures (5.4).                                                                                                                                           |
| **`bindings`**      | array (0–256)   | Gesture → action mappings (5.6).                                                                                                                              |
| `notes`             | string (0–2000) | Free text written by the author, for example notes about how they perform a gesture. Hasta never writes into this field by itself.                            |
| `extensions`        | object          | Namespaced experimental data, for example `{ "org.example.tempo": { … } }`. Readers must ignore extensions they do not understand and must keep them on save. |

No other top-level fields are allowed. That keeps typos (`"gesturs"`) from being silently
ignored.

### 5.2 `settings`

| Field             | Type          | Meaning                                                                                                                                                 |
| ----------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`gestureSize`** | number 0.25–3 | How large a movement must be before a dynamic gesture can fire, as a multiple of the default (1). People with a smaller range of movement can lower it. |

### 5.3 `activation`

| Field                 | Type                    | Meaning                                                                                                                                                                                                                                                                              |
| --------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`mode`**            | `"always"` \| `"armed"` | `always`: bound gestures fire whenever recognised. `armed`: they fire only while Hasta is armed.                                                                                                                                                                                     |
| **`armGestureId`**    | slug \| null            | The gesture that arms Hasta. Required (non-null) when `mode` is `armed`.                                                                                                                                                                                                             |
| **`disarmGestureId`** | slug \| null            | Optional gesture that disarms immediately. If null, Hasta disarms only after the idle timeout or from Studio. Showing the arm gesture while armed never disarms; it restarts the idle timer (a toggle would disarm by accident, because people often swipe with the same open hand). |
| **`idleTimeoutMs`**   | integer 1000–600000     | Hasta disarms automatically when no bound gesture has fired for this long while armed.                                                                                                                                                                                               |

The arm and disarm gestures are control gestures: they cannot also have bindings.

### 5.4 Gesture

| Field            | Type                             | Meaning                                                                                                                                                                   |
| ---------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`id`**         | slug                             | Unique within the pack.                                                                                                                                                   |
| **`label`**      | string (1–60)                    | Shown in Studio and read by screen readers.                                                                                                                               |
| **`kind`**       | `"static"` \| `"dynamic"`        | Static: a hand shape held still (thumbs up). Dynamic: a movement (swipe, circle).                                                                                         |
| **`handedness`** | `"left"` \| `"right"` \| `"any"` | Which anatomical hand may perform it. `any` with `normalisation.mirror = true` means a template recorded with one hand also matches the other.                            |
| **`threshold`**  | number 0–1                       | Minimum confidence (section 9) before the gesture counts. Below it, the frame is "unknown".                                                                               |
| **`cooldownMs`** | integer 0–60000                  | After firing, the gesture cannot fire again for this long.                                                                                                                |
| **`holdMs`**     | integer 0–5000                   | Static only: how long the shape must be held before it fires. Ignored for dynamic gestures (write 0).                                                                     |
| **`repeat`**     | boolean                          | Static only: `false` (default) means the hand must leave the shape before the gesture can fire again ("release to re-arm"). `true` repeats every `cooldownMs` while held. |
| **`templates`**  | array                            | Static: 1–20 static templates. Dynamic: 1–10 dynamic templates (5.5).                                                                                                     |

### 5.5 Templates

**Static template:** `{ "landmarks": number[63] }`, the 21 landmarks of one frame,
normalised with the pack's method (section 8) and flattened as
`[x0, y0, z0, x1, y1, z1, …, x20, y20, z20]`. Values are within −10…10.

**Dynamic template:** `{ "frames": Frame[] }` with 5–120 frames in time order, where each
frame is:

| Field           | Type        | Meaning                                                                                                                            |
| --------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **`t`**         | integer ≥ 0 | Milliseconds since the first frame. The first frame has `t = 0`; values strictly increase.                                         |
| **`wrist`**     | number[3]   | Wrist position relative to the first frame, in palm units (section 8.3). The first frame is `[0, 0, 0]`. Values are within −50…50. |
| **`landmarks`** | number[63]  | The normalised hand shape of this frame (same as a static template).                                                               |

Templates are the only place where data about the user's hand is stored. They are
numbers, not pictures, but they still describe the shape and size of the author's hand
and how they move. Studio says this on export so authors can make an informed choice
before sharing a pack.

### 5.6 Binding

| Field           | Type    | Meaning                                                                                                                                |
| --------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **`gestureId`** | slug    | Must name a gesture in this pack.                                                                                                      |
| **`adapterId`** | slug    | The adapter that performs the action (`os-input`, `presenter`, …).                                                                     |
| **`action`**    | slug    | The adapter's action id (`key-press`, `next-slide`, …).                                                                                |
| **`params`**    | object  | Action parameters, defined by the adapter (`{ "key": "space" }`). At most 16 properties, validated by the adapter, not by this schema. |
| **`enabled`**   | boolean | Disabled bindings are kept but never fire.                                                                                             |

A gesture may have at most one binding in version 1. An unknown `adapterId` is **not**
a validation error (the user may not have that adapter yet); Studio shows it as
"adapter not installed" and never fires it.

## 6. Validation

A reader validates in this order and stops at the first failing step:

1. **Size:** the file is at most 5 MiB.
2. **JSON:** the text parses as JSON and the top level is an object.
3. **Version:** `schemaVersion` is an integer. If it is newer than the reader supports,
   the reader stops with "This pack was made by a newer version of Hasta (format N). Please
   update Hasta." If it is older, the reader migrates it (section 7) before step 4.
4. **Schema:** the document validates against the JSON Schema for the current version.
5. **Cross-references**, which JSON Schema cannot check:
   - gesture ids are unique;
   - every `bindings[].gestureId` names a gesture, and each gesture has at most one binding;
   - `activation.armGestureId` and `disarmGestureId` name gestures; `armGestureId` is set
     when `mode` is `armed`; arm and disarm are different gestures and have no bindings;
   - static templates hold exactly 63 numbers; dynamic frames start at `t = 0` and their
     `t` values strictly increase.

Error messages name the place in the file in a readable way, for example
`gestures[2] ("Swipe left") → threshold: must be at most 1 (found 1.4)`, and are listed
all at once (up to 20) so an author can fix a file in one pass.

## 7. Versioning and migrations

- `schemaVersion` is a single integer. It changes only when an existing reader could
  misunderstand a new file: a field is renamed or removed, a meaning changes, or a new
  field is required.
- **Additive, optional** changes that old readers can safely ignore go into
  `extensions` first. When they prove useful they are promoted into the next version.
- Each new version gets its own RFC, its own schema file (`pack.vN.schema.json`) and a
  migration function `migrateVn_1ToVn(pack)` in `packages/pack/src/migrate.ts`.
- A reader applies migrations one step at a time (1 → 2 → 3 …) until it reaches its
  current version. Every step is a pure function with its own tests, including a
  fixture file from the older version.
- Writers always save the current version. A migration never drops user data silently;
  data that has no place in the new version moves to `extensions["hasta.migrated"]`.
- Readers refuse files from a newer version instead of guessing.

The `normalisation.method` string is versioned separately (`wrist-palm-v1`). A future
method (for example one that also removes hand rotation) would get a new name, and
Studio would offer to re-record or convert templates. A reader that does not know a
method must refuse the pack.

## 8. Normalisation method `wrist-palm-v1`

This section is normative: any implementation that records or matches templates must
follow it exactly so packs work everywhere.

### 8.1 Input

21 hand landmarks in the [MediaPipe Hands topology][mp-hands] (0 = wrist, 4 = thumb tip,
5/9/13/17 = finger MCP joints, 8/12/16/20 = finger tips), in **isotropic image
coordinates in the selfie view**:

- **Selfie view:** x is mirrored (`x ← 1 − x`) so the picture is what the person sees of
  themself on screen. Moving the hand to one's own left moves it to the left of the
  picture, so a "swipe left" means the same thing to everyone.
- **Isotropic:** `x` and `z` are then multiplied by the image aspect ratio (width ÷ height)
  and `y` is unchanged, so one unit has the same length on every axis.
- **Anatomical hand:** the tracker reports the person's real left or right hand. Hasta
  feeds MediaPipe Tasks the raw (unmirrored) camera image, for which its handedness label
  already names the person's real hand. (Older MediaPipe Hands documentation assumed
  mirrored input and said the opposite; do not mirror the image before detection.)

In this view a right hand held up with the palm towards the camera has its thumb on the
left of the picture.

[mp-hands]: https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker

### 8.2 Static hand shape

1. **Mirror** (only if `normalisation.mirror` is true and the hand is anatomically
   **left**): `x ← −x` for every landmark. Templates are therefore always in
   "right-hand" form.
2. **Translate:** subtract the wrist (landmark 0) from every landmark.
3. **Scale:** divide every coordinate by the **palm size**
   `s = (‖p9 − p0‖ + ‖p17 − p5‖) / 2`, the mean of the wrist-to-middle-knuckle length and
   the index-to-pinky knuckle width (3D Euclidean). If `s < 1e-6`, the frame is dropped.
4. **Round** to 4 decimal places when storing.
5. **No rotation removal.** Orientation carries meaning (thumbs up vs thumbs down), so
   v1 keeps it.

Result: 63 numbers, the first three are always `0, 0, 0`.

### 8.3 Dynamic movement

For a recording of frames `f0 … fn`:

- `landmarks` of each frame: the static normalisation above (8.2).
- `wrist` of each frame: `(w_i − w_0) / s̄`, where `w_i` is the wrist in isotropic image
  coordinates and `s̄` is the mean palm size over the recording. Mirroring is **not**
  applied to `wrist`: a swipe to the left stays a swipe to the left whichever hand does it.
- `t`: milliseconds since `f0`, rounded to an integer.

## 9. Confidence

`threshold` is compared against a confidence between 0 and 1 computed by the Hasta
recogniser. For `wrist-palm-v1`:

- **Static:** `d` is the root-mean-square distance (in palm units, with `z` weighted by
  0.5 because MediaPipe depth is noisy) between the live hand shape and the nearest
  template of the gesture. `confidence = exp(−(d / 0.5)²)`, so a distance of 0.3 palm
  units gives 70 %. (σ = 0.5 was chosen from measurements in `packages/core`: the same
  pose under realistic variation is 0.1–0.37 palm units away, different poses 0.4–2.)
- **Dynamic:** the live movement and each template are resampled to 32 points evenly
  spaced in time; the wrist path (x, y only) is moved to start at 0 and divided by the
  longer side of its bounding box. The cost of matching point `i` to point `j` is the
  Euclidean distance between the two path points plus 0.15 × the static distance `d`
  between their hand shapes. `c` is the dynamic time warping cost (Sakoe-Chiba band of
  30 %) divided by 32. `confidence = exp(−(c / 0.3)²)`.
  A movement must also travel at least `1.5 × settings.gestureSize` palm units before it
  is considered at all.

Implementations may add extra rejection rules (for example "the second-best gesture is
almost as close") but must not report a higher confidence than these formulas.

## 10. Security and privacy considerations

- A pack can never cause anything to happen by itself. Bindings name an adapter and an
  action; the adapter and the daemon decide what is allowed (allow-listed action types,
  no shell commands, no program launches, no arbitrary text).
- Readers must treat every string as untrusted text (never as HTML or code) and enforce
  the size limits above.
- Templates describe a real person's hand. They are not images and cannot be turned back
  into a photo, but they can describe hand proportions and motion habits. Never use them
  to infer or label anything about a person's health or ability. `notes` is the only
  place for such information, and only if the author writes it.

## 11. Alternatives considered

- **Storing raw (un-normalised) landmarks** would let us change normalisation later
  without re-recording, but it leaks screen position and camera distance and makes
  files less portable. Rejected for v1.
- **Binary formats** (CBOR, protobuf) are smaller but not human-readable. A typical
  pack is well under 1 MB as JSON. Rejected.
- **Semantic versioning for `schemaVersion`** adds rules contributors must learn without
  helping readers decide anything. An integer plus `extensions` is enough.

## 12. Future work (Phase 1+)

- Namespaced ids for a pack registry (`author/pack-id`), signatures and checksums.
- Two-hand gestures and gesture sequences.
- An opt-in "remember on this device" store, using this same format.
- Dataset contributions (the Commons), which will have their own consent-focused RFC.
