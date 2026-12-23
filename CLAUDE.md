# Three.js project rules

## Versions
- three r187. Check package.json before writing code; never use an API removed before this release.
- Import add-ons from 'three/addons/...', not 'three/examples/jsm/...'.
- WebGPU: import { WebGPURenderer } from 'three/webgpu' and node functions from 'three/tsl'. It falls back to WebGL 2 on its own.
- React Three Fiber v9 with React 19, and @react-three/drei for helpers.

## Rendering
- Lights use physical units; there is no useLegacyLights. outputColorSpace is SRGB by default: don't set it again.
- Colour textures (map, emissiveMap) need texture.colorSpace = THREE.SRGBColorSpace; data maps (normal, roughness) don't.
- Cap the pixel ratio: renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)).
- Drive the loop with renderer.setAnimationLoop(), not requestAnimationFrame. In React Three Fiber use useFrame.
- WebGPURenderer: await renderer.init() before the first render (setAnimationLoop handles it for you).
- Shaders: with WebGPURenderer, write TSL node materials, not GLSL strings with onBeforeCompile (that only works on WebGLRenderer).

## Assets
- Load models as GLB with GLTFLoader and the Meshopt decoder. Keep textures at 2K or less.
- Reuse geometries and materials; use InstancedMesh for repeated objects.

## Cleanup
- On unmount, dispose geometries, materials, textures and the renderer, and remove event listeners.
- Handle window resize: update camera.aspect, call updateProjectionMatrix() and setSize().

## Working style
- Change one thing at a time and say what you will change before you do it.
- Run the dev server and check the browser console after every change.
- Look things up with the Three.js Resources MCP (threejsresources) when unsure of an API.

## Dallas layout (dallas.js + dallas/)
`dallas.js` is the entry point: it wires the modules, then owns the rider state, input, simulation step,
HUD and the main loop. Everything else lives in `dallas/`, one concern per file:

- Geometry: `path.js` (stair profile, plan curve, terrain, `surf`), `spot.js` (stairs, walls, fence, street), `wear.js` (chipped edges, weld beads),
  `grass.js`, `trees.js`, `debris.js` (gravel, twigs, weeds; own random series),
  `decals.js` (gum, spills, survey paint, tags, stickers: one mesh, one texture; stickers are ray-projected),
  `litter.js` (cigarette ends, cans, paper), `furniture.js`, `cars.js`, `far-field.js` (its tree line uses side views baked into `trees.glb`), `neighbourhood.js`,
  `building-details.js` (entrances, post boxes, roof fittings; models built in code)
- Rendering: `env.js` (renderer, scene, post targets, SSR/PCSS toggles), `assets.js` (all loading),
  `daytime.js` (every value that depends on the time of day, `?time=morning|noon|sunset|evening`; sunset is the
  reference look, don't put sun-dependent constants elsewhere), `lamps.js` (evening light of the street and park lamps:
  a grid names the strongest per cell, at most four), `wet.js` (after rain, `?wet=1`: damp ground and puddles; the camera
  pass in `materials.js` adds what they mirror, alpha -1..-2 marks them; dry pages get no shader changes;
  `puddleAt()` repeats the shader's formula for the game: change both), `splash.js` (drops and wet wheel marks, only after rain), `lighting.js` (sun, sky, haze, skate shadow rig), `clouds.js` (cloud shadows on everything the sun lights, `?clouds=0`),
  `shafts.js` (light shafts from the sun's shadow map, half resolution, High and up, `?shafts=0`), `park-materials.js`, `parallax.js` (depth of the asphalt, High and up,
  `?pom=0` switches it off), `skate-finish.js`, `batching.js`
- Models: `models.js` (loads the GLB packs in `assets/models/`), `lod.js` (distance-based detail; one
  `BatchedMesh` per material). A module calls `lod.place(model,matrix,{limits,color})`; `dallas.js` builds
  the batches once and updates the levels every frame
- Start: `warm-up.js` compiles all shaders and draws one unculled frame behind the loading message.
  Anything added to the scene later than that call compiles during play
- From High up the park's sun shadow map is drawn only when a shadow-casting detail level or the shadow
  type changes, at most every 12 frames (`refreshShadow` in `dallas.js`). Anything that moves and casts into it must set
  `sun.shadow.needsUpdate=true`; the skates have their own map
- Gameplay: `scoring.js`, `camera.js`, `free-camera.js`, `poses.js`; trick logic is shared with `game.js` in `grinds.js`

Rules for these modules:
- Each is a factory (`createX({...deps})`) that receives what it needs and returns what the rest uses.
  The order of the calls in `dallas.js` is the build order.
- The park layout uses one seeded random stream (`rand`, `reseed` in `park-materials.js`). Moving or
  reordering code that calls it changes the scenery, so check with `npm run visual:check`.
- A new file in `dallas/` needs no allowlist change (`server.mjs` and `build-pages.mjs` take the folder).

Model packs: `node scripts/assets/build-models.mjs <source folder> [cars|palms|street|trees|shrubs|debris]` rebuilds
`assets/models/*.glb` from the downloaded originals (three detail levels, textures at most 2K, Meshopt).
Only add sources whose licence allows redistribution, and list them in `assets/models/LICENSES.txt`.

Checks, run after every change:
- `npm run check`: `dallas-check` (simulation, traces, shadow rig), `stride-check`, `typecheck`.
  `TRACE_OUT=file node dallas-check.mjs` dumps the simulation traces for a frame-by-frame comparison.
- `npm run visual:save` before a refactor, `npm run visual:check` after: three deterministic views
  rendered in headless Edge and compared pixel by pixel (Windows only, one Edge at a time).
- `?view=x,y,z,tx,ty,tz` puts the camera anywhere for a screenshot (combine with `t=3&clean`).
- Type-check a module with `// @ts-check` on its first line; `tsconfig.json` already includes `dallas/*.js`.

# Claude Code
- Use the threejs skill when the task touches WebGPU, TSL or loaders.