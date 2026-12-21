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

# Claude Code
- Use the threejs skill when the task touches WebGPU, TSL or loaders.