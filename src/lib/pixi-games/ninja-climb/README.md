# Ninja Climb Integration

> Hub: [CONTEXT.md](../../../../CONTEXT.md) · Mechanics: [NINJA_CLIMB_MECHANICS.md](./NINJA_CLIMB_MECHANICS.md)

## Overview

Turn-based two-team mountain race. Quiz points convert to climb distance on a shared switchback trail. A tutorial introduces the rules before the first turn. Each team starts with one random power-up and earns a choice of powers every two correct answers. Optional forest and cave shortcuts can advance a team or send it backwards.

## Architecture

1. **NinjaClimbGame.ts** — `BaseGame` subclass; turn rotation, scoring sync, power-ups, shortcuts, game over
2. **mountainPath.ts** / **plateauSlots.ts** — pure waypoint + occupancy math
3. **managers/**
   - `NinjaClimbDataManager` — `BaseQuizDataManager` wrapper
   - `NinjaClimbRaceManager` — pure race rules (`POINTS_PER_STEP`, barriers by step, shortcuts)
   - `NinjaClimbMountainManager` — v2 base/mid/top cliff, grass-pad trail, gates, barrier, zoomed-out camera, painted cloud frame
   - `NinjaClimbPlayerManager` — arc hops, facing, occupancy, idle pose variants
   - `NinjaClimbUIManager` — bottom bar, sky answer clouds, active team's power-up controls, shortcut prompt
   - `NinjaClimbLayoutManager` — sky band / bottom bar / cloud / tray profile
4. **ninjaPowerups.ts** — setup/runtime power-up config

## Wiring checklist

- [x] Folder under `src/lib/pixi-games/ninja-climb/`
- [x] Factory branch in `GameContainer.tsx`
- [x] Eligibility in `game-mode-eligibility.ts`
- [x] Mode picker card
- [x] Setup panel (2 teams, power toggles, shortcuts)
- [x] Asset warmup + `verify-assets.mjs` + `ASSETS.md`
- [x] Vitest coverage for path, slots, race manager + eligibility
