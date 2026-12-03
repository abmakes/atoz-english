# Ninja Climb Mechanics

## Overview

Two teams alternate answering multiple-choice questions. Correct answers award climb points. Positions quantize to shared switchback waypoints with `POINTS_PER_STEP = 40`. Highest score wins after a fair finish (see Win).

## Scoring

### Summit

`SUMMIT_POINTS = max(480, uniqueQuestions * 80)`

`totalSteps = ceil(SUMMIT_POINTS / POINTS_PER_STEP)`

The 480 floor keeps climbs long enough for rope/teleport fights to matter.

### Correct answer (always includes a time bonus)

- **Basic:** `50 + round(25 * remainingTimeFraction)` → range 50–75
- **Boosted:** `50 + round(50 * remainingTimeFraction)` → range 50–100
- **Wrong / timeout:** `0` (no reverse climb; does not burn rope/smoke charges)

### Gain pipeline

For any positive point gain:

1. Rope boost ×1.5 (if actor has charges remaining)
2. Smoke ×0.7 (if actor is smoked)
3. Opponent barrier clamp by **step index** (cannot pass barrier step; excess discarded; barrier shatters)
4. Apply via `ScoringManager` / race state

Teleport and ladder gains use the same barrier clamp.

## Power-ups

**Each team starts with one random enabled power-up**, shown at the start of its first turn. Every **2 correct answers by that team** opens an offer after its movement and shortcut resolve. Choose from two distinct enabled powers (one if only one is enabled) and press Submit. After eight seconds, confirm the highlighted power or randomly choose from the offer. A finished match skips any newly earned offer.

| Id | Name | Effect |
|----|------|--------|
| `teleport` | Shadow Teleport | +120 instantly; drop barrier at new **step** |
| `rope` | Kunai Rope | Pull an opponent who is strictly ahead back up to 50; actor gets +50% on next 3 scoring answers. The projectile fires only toward a higher ledge. |
| `smoke` | Smoke Bomb | Opponent −30% on next 2 scoring answers |

Playable on your turn before answering (`Z` / `X` / `C` or the question-bar buttons). The active team's held powers and counts appear under **Use power-up**. A teacher-paced tutorial introduces the race before the first question.

## Shortcuts

Only **two** well-spaced nodes (≈40% and ≈75%). **High risk** — snake is more likely than ladder.

| Kind | Forward | Back |
|------|---------|------|
| Forest | 35% → +60 | 65% → −50 |
| Cave | 30% → +80 | 70% → −70 |

Prompt shows a pie chart (green = forward, red = back), “Take a chance?”, and green ✓ / red ✕ circles (8s auto-skip). Each node once per team.

## Questions

When the quiz pool is short relative to summit height, questions **recycle in coverage cycles**:

1. Turns alternate teams and deal the next different question (team A gets Q1, team B gets Q2, team A gets Q3, …).
2. Within a cycle, a question is not repeated for anyone until every team has seen every question. The same team never sees the same question twice in that cycle.
3. Extra cycles are scheduled so there are enough turns for a typical climb to the summit.
4. Setup offers Short, Regular, and Long. Regular is today's summit (`max(480, questions × 80)`). Short is about half that height (never under 240). Long is twice as tall. The setup screen estimates minutes from the question timer.

## Trail & occupancy

- One shared trail (`mountainPath.buildCliffLayout`). Pads are the grass ledges measured on `v2/mid.png` (left–right zigzag, tiled), with the base lawn as the start and the top finish line as the summit.
- Characters hop arc between those pads and face the next ledge.
- Same ledge → `plateauSlots.layoutOccupants` places 2 side-by-side (air gap) or 3–4 magazine-rack fan with pose variants + phase offsets.

## Camera

Zoomed-out fit on both climbers (zoom `0.34`–`0.7`) so they stay in the play window between the sky band and the bottom bar. If the widest zoom still cannot hold both, the camera centers the active climber and a chip points up or down with how many steps the other climber is ahead or behind. Eased per frame.

## UI regions

- **Top sky band:** answer options sit on soft cumulus badges (`AnswerCloudShape` — overlapping white knobs, softened as one silhouette so construction circles never show). Clustered mid-screen clear of the score panel and nav/timer, staggered rows, drifting side to side. Clicking does not fade them.
- **Cloud frame:** `v2/clouds.png`, screen-fixed above the cliff. `v2/bush.png` stays in the asset pack but is not drawn, so the ledge flowers are not covered by the foreground blossoms.
- **Timer:** enlarged ring on a solid white disc, dropped below the React nav cluster (right side)
- **Middle play window:** painted cliff (`v2/base` → repeating `v2/mid` → `v2/top`) over `v2/background`, with `v2/clouds` framing the screen. Ninjas draw at about 168px so they read larger than the painted ledge flowers
- **Bottom bar:** Question text and media sit on the left and grow on larger displays. GIFs play from the same cached animation source used by Team Quiz. Buttons for the active team's held powers sit on the right beneath a label that straddles the bar's border.

## Turn model

After each answer/timeout, rotate `activeTeamIndex`, show turn banner, next question.

## Win

- If the **first** team of a round reaches the summit, later teams still get **one more answer** (catch-up turn).
- After that catch-up (or if the **last** team of the round summits), **highest score** wins.
- Or question schedule exhausted → highest score celebrates

## Future playtest

Simulate win rates under the current rewards and these alternatives: guaranteed choice every full round, guaranteed choice every two full rounds, and a competitive offer rolled independently each full round (75% trailing, 50% leading or tied). Compare equally matched teams with a team that is 20% slower on average, 20% less accurate relative to its rival, and both. The simulation and alternative schedules are deferred.
