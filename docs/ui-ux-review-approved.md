# UI/UX review — approved implementation specification (2026-12-07 JST)

Status: user approved all proposed changes and prototype directions; implementation and verification pending. Preview only until combined release approval. Production catalog publication remains held.

## Non-negotiable shared UI rules
- Reuse components and behavior across BOX, encyclopedia, fruit, team memo, calculation, owned/friend selectors. Do not create lookalike independent implementations.
- Keep existing approved card, portrait and fruit slot outer dimensions, including all column counts. Five-column fruit name: maximize legible single-line text; compact vertical 特級; keep L/EL size. No wrapping. EL first in registration display.
- Shared inline detail based on BOX: prominent character and account names, formation, dex number, race, shot, battle type, rarity; current/goal fruits and useful actions; omit empty tags/sections. Keep existing motion, scrolling and layout behavior.
- Global native image callout/drag prevention across document and embedded surfaces; preserve scrolling and keyboard accessibility. Shared long press, sheet drag handle, full-height picker, no horizontal overflow at 4/5 columns. Friend selector defaults to five columns, BOX-sized portraits and BOX filters. Use semantic action colors.
- Remove （通常） and (通常) from ALL ordinary display names (22 audited records including 9037 桜); keep actual alternate artwork labels. Normalize generators, master, classification and search readings; regression test regeneration.

## Calculation UI
- Compact clear/save buttons on one row, save on right, label 編成を保存. Species/shot/battle type below account. Character identity tap selects character; fruit area tap opens shared fruit editor; shared long press detail.
- External attack inputs inside Monspot details, independent of spot enabled state. No nested individual ON/OFF; direct individual sub settings with common fallback.
- Party attack rows include icons. No after-goal column unless real goals or hypothetical changes warrant comparison. Neutral unchanged, meaningful success/warning only. Blank numeric input with 0 placeholder. Tap row to expand per-source, per-fruit, grade and actual contribution, plus external/spot.
- Obvious expandable exploration settings; compact right-side checkboxes, side by side, upper bounds. Default EL-minimizing search; respect exclusive upper bounds without targeting the lower edge unnecessarily.
- Reuse existing fruit registration editor and its presets, grades, automatic slot addition/advance for both owned hypothetical and friend edits. Never modify current owned fruits during calculations. Persist hypothetical settings in team; explicit opt-in to write owned goals on save, and compact standalone apply-goals action. Friend settings remain team-only.

## Calculation engine — final approved priority (lexicographic)
1. All requested targets >= lower and < upper; correct applicability and valid capacity.
2. Avoid new lonely_atk (孤高) if any solution exists without it, even when allowed.
3. Avoid NEW fourth-slot unlocks before minimizing EL: prefer three slots with extra EL over newly unlocked fourth slot with fewer EL. Existing unlocked fourth slots may be used freely (no penalty); do not penalize them even if empty. Evolution/ascension (進化/神化) max 3; other eligible forms max 4. Derive existing capacity from original owned/friend state, not a candidate's expanded array. Automatically expand legal slots during search, including empty builds.
4. Minimize newly consumed EL items (not total EL present); retain already owned EL without counting it as new. Respect fixed friend configuration. Do not downgrade unnecessarily.
5. Concentrate EL upgrades on fewer characters.
6. Prefer coherent fruit groups, same-race triple at least as desirable as shot/battle-type triples; avoid needless mixed layouts.
7. Minimize unnecessary changes to existing fruits. Preserve non-attack fruits if selected.
- Use one consistent objective for optimization and proposal; compare matching fruit IDs/grades rather than just slot indices. Existing L→EL must be rendered as L→EL, not empty→EL. Distinguish slot unlock from fruit replacement and grade upgrade.
- Worker-based bounded search with pruning and exact verification. Do not claim optimum if interrupted; show provisional result. Never sacrifice hard bounds for score. Do not stop at first feasible layout.
- Regression: 2P shot triple L, 3P same-race triple L, 4P battle-type triple L, 3P shares shot with 2P and battle type with 4P, external +2000, target 3P 16517 inclusive / 17679 exclusive. With the nine fruits retained, expect 3P same-race triple EL, 16700 and 3 new EL, rather than 5 EL on 2P/4P. Test existing-fourth-slot free use vs new unlock penalty; prefer 3 slots +3 EL to new fourth +1 EL if otherwise equal. Also test no lonely if feasible, empty builds, form limits, upper bounds, fixed friends, existing EL, exact diff.

## Team memo
- New/old sort toggle; show fruits in collapsed cards; expanded details show fruits, attack contributions/totals, race/shot/battle type and crests. Quest search/selection and per-character crests (up to four, level settings), reference Strike-Optima feature structure without copying custom UI. Persist and restore; backwards compatible.
- Long press without movement opens shared detail; long press followed by slide reorders. Avoid conflicting tap, detail and drag events. Shared owned/friend picker and fruit editor.

## Release / verification
- Implement only in preview; no premature production catalog or UI release. Keep image bundle and UI changes together at approval.
- Regression tests for data normalization, common interactions, unchanged dimensions, single-line fruit text, 4/5-column horizontal containment, sheet drag, native image callout prevention, numeric inputs, algorithm priorities, saved teams/goals/ownership and cloud isolation. Browser checks at mobile widths and actual iPhone review before final promotion.
- Full performance detail display remains explicitly deferred. Do not expand scope into full stats/SS/abilities.


## Mandatory precedence (2026-12-08)
[Approved UI invariants](approved-ui-invariants.md) takes precedence. BOX/図鑑 detail is the immutable source design, not a target for shared UI redesign. Any extraction must preserve its markup and behavior.
