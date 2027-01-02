# Mystic City rendering and physics

## Design references

[Adrian Courrèges’ GTA V graphics study](https://www.adriancourreges.com/blog/2015/11/02/gta-v-graphics-study-part-2/) describes how distant detail and lights can be represented cheaply. The study is an independent analysis. Raj's plaza spans 48 metres, so its entire collision world can stay resident. There is no need for an open-world streaming system.

The playable temple keeps its detailed meshes. Beyond it, 18 buildings share three [Three.js instance batches](https://threejs.org/docs/pages/InstancedMesh.html). The original bounds contain every instance. A separate frustum check packs only visible transforms into the start of each buffer when visibility changes. This assumes a stationary city at the world origin. Nearer objects use 10% distance hysteresis to avoid rapid detail changes at a threshold.

The outer ring is a single vertex-colored mesh. It draws stepped ridges, market facades, chhatris and illuminated windows. Palette changes happen when weather or lighting changes. The lamps require no extra shadow maps or point lights. This scenery is intended to be seen from the arena interior.

## Physics

Pillar pieces share the eight original mesh buffers and reusable collider descriptions. Each piece still gets its own Rapier rigid body and collider. Crates and market stalls shed planks, while boulders shed faceted stones with box collision proxies. Continuous collision detection is enabled on fragments. [Sleeping bodies](https://www.rapier.rs/docs/user_guides/javascript/rigid_body_sleeping/) skip transform reads. Fragment expiry and prop restoration advance only with fixed simulation steps.

## Reproducing measurements

Run a production build and open /?mode=sandbox&hero=raj&lighting=sunset in Chromium at 1280 × 800. Wait for window.__RAJ_DEBUG__.game.ready. Run the following in the developer console.

```js
const game = window.__RAJ_DEBUG__.game;
async function sample(view) {
  for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
  console.log(view, game.getTelemetry(), game.getPillars());
}
await sample('plaza');
game.teleport(-12, 4);
await sample('west pillar');
game.teleport(0, 18);
await sample('south');
for (const index of [0, 1, 2]) game.breakPillar(index);
await sample('break');
game.setLighting('night');
await sample('night');
```

The west view is a camera regression check. Verify the player remains visible and the pillar reappears when the camera turns away. Active debris counts and submitted triangles can vary with simulation time.

| WebGL2 view | Draw calls before | Draw calls after | Triangles before | Triangles after |
| --- | ---: | ---: | ---: | ---: |
| Plaza | 60 | 55 | 226,880 | 192,238 |
| South | 62 | 56 | 241,582 | 193,142 |

Baseline was de545a5. Measurements used headless Chromium with software Mesa and a 0.5 pixel ratio. Three pillar breaks produced 24 fragments. The geometry registry previously grew from 168 to 192. It now stays at 171, including the new static scenery and reusable debris shapes. The registry counts resources, not bytes. The old frame timer capped elapsed time at 100 ms. FPS comparisons across the change would be misleading. Check real devices and WebGPU separately.
