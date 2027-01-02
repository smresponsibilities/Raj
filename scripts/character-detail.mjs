import { creature } from './creature-sculpt.mjs';
import { portrait } from './portrait-sculpt.mjs';
import { CatmullRomCurve3, Vector3 } from 'three';

// Sweep tapered strands and rolled edges in the same drawing space as the
// anatomical profiles. Sample each material from the corresponding sheet.
export function detailCharacter(id, profile, vertex, tri, lod, controls) {
  const { c, arm, wrist } = profile;

  function sweep(bone, path, color, steps = 9, sides = 6, closed = false) {
    const curve = new CatmullRomCurve3(
      path.map(([x, y, z]) => new Vector3(x, -y, z)),
      closed,
    );
    const { normals, binormals } = curve.computeFrenetFrames(steps, closed);
    const rings = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        center = curve.getPointAt(t),
        u = curve.getUtoTmapping(t) * (path.length - 1);
      const j = Math.min(path.length - 2, Math.floor(u));
      const radius = path[j][3] + (path[j + 1][3] - path[j][3]) * (u - j);
      const ring = [];
      for (let k = 0; k < sides; k++) {
        const a = (2 * Math.PI * k) / sides;
        const normal = normals[i]
          .clone()
          .multiplyScalar(Math.cos(a))
          .addScaledVector(binormals[i], Math.sin(a));
        const p = center.clone().addScaledVector(normal, radius);
        ring.push(
          vertex(
            typeof bone === 'function' ? bone(u) : bone,
            p,
            normal,
            typeof color === 'function' ? color(t, k) : color,
          ),
        );
      }
      rings.push(ring);
      if (i)
        for (let k = 0; k < sides; k++) {
          const n = (k + 1) % sides,
            prev = rings[i - 1];
          tri(prev[k], prev[n], ring[k], ring[k], prev[n], ring[n]);
        }
    }
    if (!closed)
      for (let i = 1; i < sides - 1; i++) {
        const a = rings[0],
          b = rings.at(-1);
        tri(a[0], a[i + 1], a[i], b[0], b[i], b[i + 1]);
      }
  }
  function loop(bone, x, y, z, rx, ry, r, color, flat = false, steps = 20) {
    sweep(
      bone,
      Array.from({ length: 12 }, (_, k) => {
        const a = (k * Math.PI) / 6,
          b = ry * Math.sin(a);
        return [x + rx * Math.cos(a), flat ? y : y + b, flat ? z + b : z, r];
      }),
      color,
      steps,
      6,
      true,
    );
  }
  function finger(hand, index, path, ...args) {
    sweep(controls.finger(hand, index, path), path, ...args);
  }
  if (lod) return;
  creature(id, vertex, tri, sweep, loop);
  if (id === 'raj' || id === 'avasta') {
    const raj = id === 'raj';
    portrait(id, vertex, tri, sweep, controls.face);
    const flesh = raj ? [100, 93] : [99, 103];
    for (const s of [-1, 1]) {
      const hand = s > 0 ? 'Hand.L' : 'Hand.R';
      const start = raj ? 201 : 206;
      // Fingers roll into the palm progressively from index to little finger.
      for (let j = 0; j < 4; j++) {
        const h = start + [27, 29, 27, 23][j],
          z = 5.2 - 3.5 * j;
        finger(
          hand,
          j,
          [
            [s * 74, start + 6, z, 2.5],
            [s * (76 + j * 0.5), start + 15, z, 2],
            [s * (76 + j * 0.45), h - 5, z - 0.4, 1.72],
            [s * (73 + j * 0.6), h - 1, z - 0.7, 1.43],
            [s * (72 + j * 0.65), h, z - 0.8, 0.27],
          ],
          flesh,
          11,
          8,
        );
      }
      finger(
        hand,
        4,
        [
          [71 * s, start, 2, 3],
          [69 * s, start + 5, 6, 3.2],
          [67 * s, start + 10, 8, 2.5],
          [67 * s, start + 15, 9, 1.8],
          [68 * s, start + 16, 9, 0.3],
        ],
        flesh,
        12,
        8,
      );
    }
    for (const s of [-1, 1]) {
      const foot = s === 1 ? 'Foot.L' : 'Foot.R';
      if (raj) {
        // Hem, ankle cuff, cargo pocket flap and shoe welt.

        loop(s === 1 ? 'Shin.L' : 'Shin.R', s * 23, 301, 0, 12, 12.5, 1.15, [121, 286], true);
        loop(foot, s * 32, 359, 10, 13.6, 19, 1.4, [135, 358], true);
        for (let i = 0; i < 3; i++)
          sweep(
            foot,
            [
              [s * (26 + i * 2), 341 + i * 3, 12 + i * 4, 0.6],
              [s * (31 + i * 2), 340 + i * 3, 15 + i * 4, 1],
              [s * (37 + i * 2), 342 + i * 3, 14 + i * 4, 0.65],
            ],
            [133, 358],
            5,
            4,
          );
      }
    }
    if (raj) {
      loop('Chest', 0, 115, 0, 14, 13, 1.65, [94, 126], true);
      loop('Hips', 0, 191, 0, 28, 20, 1.7, [110, 191], true, 28);
      for (const s of [-1, 1]) {
        const side = s === 1 ? '.L' : '.R';
        sweep(
          'Forearm' + side,
          [
            [s * 65, 186, 0, 7.8],
            [s * 66, 187, 0, 8.2],
            [s * 69, 193, 0, 8.1],
            [s * 69.5, 194, 0, 7.8],
          ],
          0x242635,
          10,
          20,
        );
        sweep(
          'UpperArm' + side,
          [
            [s * 40, 142, 0, 10.8],
            [s * 42, 145, 0, 11.3],
            [s * 43, 147, 0, 11],
          ],
          0xf1efeb,
          6,
          20,
        );
        sweep(
          'UpperArm' + side,
          [
            [s * 42.8, 146, 0, 11.25],
            [s * 43, 147, 0, 11.25],
          ],
          0x334982,
          3,
          20,
        );
      }
    }
  }
  if (id === 'mahi') {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = s * (10 + 3 * i),
          y = 102 + 3 * i;
        sweep(
          'Head',
          [
            [x, y, 17, 4],
            [x * 1.18, y + 7, 23, 6],
            [x * 1.39, y + 14, 16, 4],
            [x * 1.55, y + 20, 12, 0.15],
          ],
          [85, 123],
          7,
        );
      }
      loop(s === 1 ? 'Forearm.L' : 'Forearm.R', s * 70, 188, 0, 12, 12, 2, [94, 202], true);
      loop(s === 1 ? 'Forearm.L' : 'Forearm.R', s * 72, 204, 0, 11, 12, 2, [94, 202], true);
    }
  }
  if (id === 'bhasma') {
    for (let k = 0; k < 9; k++) {
      const a = (k * Math.PI * 2) / 9,
        x = Math.sin(a),
        z = Math.cos(a),
        y = 23 + 9 * (k % 3);
      sweep(
        'Head',
        [
          [x * 15, 85, z * 12, 4],
          [x * 20, 66, z * 16, 6],
          [x * 21 - 4, 52, z * 17, 5],
          [x * 18 + 4, y + 7, z * 13, 2.6],
          [x * 19 - 1, y, z * 12, 0.15],
        ],
        id === 'bhasma' ? (t) => (t < 0.5 ? [86, 54] : [92, 40]) : [89, 60],
        10,
      );
    }
  }
  if (id === 'kaka') {
    // Follow the chest instead of suspending isolated beads above it.
    const arc = [
      [-31, 137, 19, 1.3],
      [-25, 148, 31, 1.4],
      [-14, 162, 40, 1.4],
      [0, 169, 43, 1.6],
      [14, 162, 40, 1.4],
      [25, 148, 31, 1.4],
      [31, 137, 19, 1.3],
    ];
    sweep('Chest', arc, 0xc78926, 38, 8);
    for (const [x, y, z] of arc.slice(1, -1)) {
      sweep(
        'Chest',
        [
          [x, y - 3, z, 0.8],
          [x, y - 2, z + 1, 3.4],
          [x, y + 1, z + 1, 3.7],
          [x, y + 3, z, 0.8],
        ],
        0xf2bd48,
        9,
        10,
      );
    }
  }
  if (id === 'naga') {
    for (const s of [-1, 1]) {
      loop('NagaSpine16', s * 42, 95, 1, 4, 8, 1.4, [93, 196]);
      loop(s === 1 ? 'Hand.L' : 'Hand.R', s * 64, 207, 0, 8.7, 9.5, 2.8, [157, 205], true);
    }
  }
  if (profile.handTrace) {
    const [y, left, right, depth] = arm.at(-1);
    const x = (left + right) / 2,
      tip = profile.handTrace.at(-1)[0];
    const color = [c + x, y - 4],
      claw = ['naga', 'kaka', 'mayur'].includes(id);
    for (const s of [-1, 1]) {
      const bone = s === 1 ? 'Hand.L' : 'Hand.R';
      // Knuckles fan across the depth of the hand. Bend each successive
      // phalanx further inward, curling the little finger most.
      for (let i = 0; i < 4; i++) {
        const z = (1.5 - i) * depth * 0.51,
          r = depth * 0.264;
        const h = (tip - y) * [0.92, 1, 0.93, 0.78][i];
        const bend = (right - left) * (0.32 + i * 0.07);
        finger(
          bone,
          i,
          [
            [s * x, y - 4, z, r * 1.45],
            [s * (x + 1), y + 2, z, r * 1.13],
            [s * (x + 1.6), y + h * 0.46, z * 1.06, r],
            [s * (x - bend * 0.36), y + h * 0.85, z, r * 0.87],
            [s * (x - bend), y + h, z * 0.93, r * 0.58],
            [s * (x - bend - 1.8), y + h - (claw ? 2 : 0.3), z * 0.93, 0.15],
          ],
          color,
          13,
          8,
        );
      }
      finger(
        bone,
        4,
        [
          [s * (x - 2), y - 10, depth * 0.38, depth * 0.47],
          [s * (left + 1), y - 5, depth * 0.74, depth * 0.45],
          [s * (left - 2), y, depth, depth * 0.35],
          [s * (left - 3), y + 5, depth * 0.93, depth * 0.28],
          [s * (left - 1), y + 7, depth * 0.8, 0.14],
        ],
        color,
        10,
        8,
      );
    }
  }
}
