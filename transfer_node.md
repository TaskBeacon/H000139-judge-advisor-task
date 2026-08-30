# Canonical alignment and runtime boundary

Canonical task: `T000139-judge-advisor-task`. Its stable build passed all five native gates and seven semantic tests, followed by review of six actual native rendered frames and a two-round image-generation plot. H is source-only and was validated on published runtime `91d0537eb874933cb504fe675203c83b598c1514` (also checked on `6a03630`). It has no direct jsPsych import, app shell, task-local dependency installation or generic persistence layer.

| Contract | Native / web alignment |
| --- | --- |
| Configuration | Byte-identical production YAML; twelve pairs; 45-second inputs, 3-second advice, 0.3-second recording notices and 1-second unavailable notices. |
| Procedure | All twelve initial stages finish before the transition and any advice; the same items are replayed in the same order. |
| Conditions | Seed 139031 + subject ID; PythonRandom mirrors Python random.Random shuffle and choice; six balanced distance/direction cells. |
| Identity | One helper-issued trial ID per item, reused across both compiled segments with the same `jas` block and item index. |
| Initial segment | Excluded only from reduced output. Native dictionaries and the web recorder retain its phase fields and raw rows. |
| Final segment | Distinct unit labels accumulate under the shared ID and produce one paired reduced row. First-segment metadata remains authoritative. |
| Advice | Cited offsets, geometric direction, truth ties, overshoot, domain checks, provenance and missing-value branches are preserved. |
| Input | Native `return` becomes browser raw `enter`; the H finalizer recognizes this alias and retains the raw key. |
| Scoring | Identical signed weights, self weight, absolute ratio, revisions, errors and accuracy gain. No clamping; zero denominator produces null. |
| Numeric safety | Common integer domain ±1 billion; all subtraction and error intermediates are at most 4 billion, safely exact in both runtimes. |
| Missing values | Timeout drafts never become submissions. Missing initials are not imputed; unavailable initial/advice values bypass advice and final capture. |
| Timing | Identical software deadlines. Native order uses window flip timestamps; browser order uses performance-based monotonic onsets. Neither establishes physical timing. |

Intentional web differences are the shared preflight/export UI, browser text editor and absence of hardware triggers. The full browser validation used the production count and timings, without shortened preview settings. The actual DOM stage plugin was tested through the task finalizers; a complete browser session additionally verified all paired outputs and genuine download buttons.

Native writes a separate initial-pass CSV before transition, verified through actual main/BlockUnit with a mocked GUI and an injected interruption. H holds initial state in the shared in-memory recorder until normal completion or supported aborted export. Browser closure or a crash has no equivalent validated disk-recovery guarantee. The native interruption test must not be interpreted as proof of browser recovery.

Raw export groups rows by logical ID rather than execution time. Check all-initials-before-advice with monotonic onsets, not line order. `pair_complete` means both passes were processed, including unavailable branches; it does not imply two valid responses. Task stages never display truth or accuracy feedback. The shared post-session operator data preview includes truth and other analysis fields; operators should keep that panel out of the participant workflow.

The notification workflow dispatches `html-task-updated` to TaskBeacon/psyflow-web. Its token needs target-repository Contents read/write permission, possibly with organization approval. Runner deployment and actual public catalog pairing are verified separately from repository pushes.
