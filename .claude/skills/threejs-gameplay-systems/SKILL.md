---
name: threejs-gameplay-systems
description: "Design and tune gameplay in the skate3d Three.js inline skating game: core loop, line and spot design, input, camera, collision, grinds and landings, scoring/combos, and game feel (camera shake, FOV punch, impact weight, easing). Use for mechanics, controls, camera and feel; not for material/lighting work or bug hunting (threejs-debug-profiler)."
---

# Three.js Gameplay Systems (skate3d)

Evolve a playable loop with clear ownership, responsive controls, a deterministic update order, and spots that shape the player's decisions.

Adapted from majidmanzarpour/threejs-game-skills (MIT, see LICENSE) for this project:
plain ES-module JavaScript, no build step, no TypeScript, served by `node server.mjs`.
The original Vite/TS scaffold is not included. The references' code is TypeScript: port it to plain JS. Ignore their mentions of the scaffold, `createSeededRandom`, test hooks, Playwright and sibling skills that are not installed.

## Project rules

- Follow `CLAUDE.md`: change one thing at a time, say what you will change first, check the browser console after every change.
- Headless screenshots: one browser at a time, never in parallel.
- Grind stances: in topsoul the soul foot is at the BACK; front = sweatstance. Check foot layout against the reference images (`pose-*.jpg`, `contact-*.jpg`) before changing grind poses.
- Main files: `game.js` (loop, input, renderer), `scene.js` (models, FBX loading), `grinds.js` / `topsoul.js` (grind poses), `materials.js` / `gpu-materials.js` (WebGL / WebGPU materials).

## References

| File | Read it when |
| --- | --- |
| `references/game-feel.md` | tuning feel: landing impact, camera shake, FOV on speed, hitstop on grind lock-in, easing |
| `references/genre-design.md` | designing spots, lines, ledges/rails layout, objectives or difficulty |
| `references/physics-engine-selection.md` | adding or changing physics, collision, rolling, ramps |

## Design first (for bigger changes)

For a substantial design change, write or update a short brief; a narrow fix keeps the existing design:

**Core loop contract.** `Player does [verb] to achieve [objective] while [pressure] creates risk; success gives [reward], failure causes [cost/retry].` Prove each clause in code: the verb maps to real input, the objective is visible, reward changes state (score, combo) and not only visuals, failure teaches what happened, restart is fast.

**Spot plan.** Start, first decision, lines through the spot, which obstacles chain into combos, how difficulty grows, how the camera frames the next obstacle.

## Build

1. Inspect the existing loop, input, camera, entities, state and UI before adding anything.
2. Implement in playable increments (input, state, collision, feedback, HUD) so something is playable at every step.
3. Tune feel: acceleration, braking, camera follow and FOV, grind lock-in, landing weight.
4. Keep the per-frame path allocation-free (reuse `Vector3`/`Quaternion` temporaries) and update order explicit.
5. Drive time-based effects from the loop's delta, clamped for tab sleep.

## What goes wrong

Mechanics bolted onto a scene that was built first · a mechanic that no input can trigger · a camera that hides the next obstacle · state changes that never reach UI or audio · abstractions built before a mechanic needed them.

## Report

Behavior and controls, tuned values, changed files, and what you saw when you played it.
