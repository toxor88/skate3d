---
name: threejs-debug-profiler
description: "Debug and profile the skate3d Three.js game: blank canvases, WebGPU/WebGL fallback issues, render and runtime errors, FBX/HDR/texture loading, animation bugs, resize, input, plus performance profiling of draw calls, triangles, textures, memory, shader and post-processing cost. Use when diagnosing defects or optimizing frame times; not for writing new features."
---

# Three.js Debug Profiler (skate3d)

Find root causes and optimize measured bottlenecks without breaking playability.

Adapted from majidmanzarpour/threejs-game-skills (MIT, see LICENSE) for this project:
plain ES-module JavaScript, no build step, served by `node server.mjs` (`npm start`).
`game.js` picks `WebGPURenderer` or `WebGLRenderer`; `dallas.js` uses `WebGLRenderer`.
Ignore the playbook's Vite, TypeScript, Playwright and sibling-skill mentions.

## Project rules that override the playbook

- Follow `CLAUDE.md`: change one thing at a time, say what you will change first, check the browser console after every change.
- Headless screenshots: run ONE browser at a time, never in parallel. Parallel SwiftShader Edge renders have frozen this machine before.
- The playbook's "one requestAnimationFrame loop" means one `renderer.setAnimationLoop()` here.
- With `WebGPURenderer`, custom shaders are TSL node materials (`gpu-materials.js`); `onBeforeCompile` only applies to the WebGL path (`materials.js`). Check both paths when a material bug appears.
- In headless runs, SwiftShader makes frame times meaningless: profile in a real, visible browser.

## Reference

`references/debug-playbook.md`: ordered triage for blank canvas, asset and audio loading, loop/animation/physics, input and mobile, the profiling sequence and a diagnostics object. Read it when debugging or profiling anything non-obvious.

## Debug

Reproduce first with the same URL the user had (`game.html`, `dallas.html`, query params such as `?t`), and read the console, page and network errors. Find the module that owns the failure (renderer, loop, camera, scene, materials, assets, input, UI), fix the root cause there and retest the exact broken path.

## Profile

Baseline one fixed scenario (page, viewport, pixel ratio, camera position, renderer backend), classify the bottleneck (CPU, GPU draw, fragment, vertex, memory, network), change one thing, and re-measure the same scenario, confirming visuals and playability held. `renderer.info` gives calls, triangles, geometries and textures.

## Report

Lead with the root cause or the measured bottleneck. Then files changed, baseline and post metrics, what was retested, and residual risks.
