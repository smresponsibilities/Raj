import { CatmullRomCurve3, Vector3 } from 'three';

// Sweep tapered strands and rolled edges in the same drawing space as the
// anatomical profiles. Sample each material from the corresponding sheet.
export function detailCharacter(id, profile, vertex, tri, lod) {
  const { c, arm, wrist } = profile;
  const sample = (x, y) => [x, y];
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
        const normal = normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(binormals[i], Math.sin(a));
        const p = center.clone().addScaledVector(normal, radius);
        ring.push(vertex(bone, p, normal, typeof color === 'function' ? color(t, k) : color));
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
  if (lod) return;
  if (id === 'raj' || id === 'avasta') {
    const raj = id === 'raj',
      dy = raj ? 0 : 16,
      hair = sample(c, raj ? 36 : 56);
    // A raised forelock, temple locks and swept crown following the undercut.
    for (let i = -2; i <= 2; i++) {
      const x = i * 10,
        h = Math.abs(i) * 3.6;
      sweep(
        'Head',
        [
          [x - 4, 46 + h + dy, 23 - Math.abs(i) * 3, 3],
          [x, 33 + h + dy, 15, 10],
          [x + 3, 29 + h + dy, 2, 10],
          [x + 4, 37 + h + dy, -17, 8],
          [x, 51 + h + dy, -23, 2],
        ],
        hair,
        10,
        8,
      );
    }
    sweep(
      'Head',
      [
        [-10, 40 + dy, 26, 4],
        [-4, 45 + dy, 32, 3.4],
        [0, 51 + dy, 33, 2.8],
        [2, 56 + dy, 33, 2],
        [-2, 58 + dy, 32, 0.3],
      ],
      hair,
      12,
    );
    for (const s of [-1, 1]) {
      const bone = s === 1 ? 'Thigh.L' : 'Thigh.R';
      const foot = s === 1 ? 'Foot.L' : 'Foot.R';
      if (raj) {
        // Hem, ankle cuff, cargo pocket flap and shoe welt.
        loop(bone, s * 25, 245, 0, 16.8, 18, 1.4, [124, 248], true);
        loop(s === 1 ? 'Shin.L' : 'Shin.R', s * 26, 306, 0, 11.8, 12.2, 1.65, [121, 286], true);
        sweep(
          bone,
          [
            [s * 34, 238, -8, 1],
            [s * 38, 240, 0, 3],
            [s * 36, 242, 10, 3],
            [s * 32, 241, 14, 1],
          ],
          [123, 289],
          7,
        );
        loop(foot, s * 42, 358, 10, 12.6, 23, 1.8, [135, 358], true);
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
      loop('Hips', 0, 197, 0, 31, 22, 2.6, [110, 199], true, 28);
      sweep(
        'Hips',
        [
          [-14, 190, 23, 1.3],
          [0, 187, 25, 1.6],
          [14, 190, 23, 1.3],
          [10, 207, 25, 1.2],
          [0, 216, 26, 1.5],
          [-10, 207, 25, 1.2],
          [-14, 190, 23, 1.3],
        ],
        [94, 211],
        22,
      );
      loop('Forearm.L', 57, 207, 0, 6.9, 7.3, 2.3, [150, 206], true, 14);
    } else {
      // Staff and twin Chakra hoops share the right hand pivot through every action.
      const pole = [38, 117],
        light = [34, 68];
      sweep(
        'Hand.R',
        [
          [-46, 112, 5, 3],
          [-46, 192, 5, 2.8],
          [-46, 299, 5, 2.4],
        ],
        pole,
        8,
        10,
      );
      loop('Hand.R', -46, 91, 5, 20, 21, 2.5, pole, false, 30);
      loop('Hand.R', -46, 91, 5, 14, 14, 1.6, light, false, 24);
      sweep(
        'Hand.R',
        [
          [-46, 83, 5, 1],
          [-46, 91, 5, 7],
          [-46, 99, 5, 1],
        ],
        light,
        8,
        10,
      );
    }
  }
  if (id === 'mahi') {
    loop('Head', 0, 114, 51, 7, 7, 1.6, [97, 114]);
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
  if (id === 'bhasma' || id === 'zohak') {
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
    for (let k = -4; k <= 4; k++) {
      const x = k * 6;
      sweep(
        'Chest',
        [
          [x, 166 - 2 * k * k, 43 - Math.abs(x) * 0.29, 1],
          [x, 169 - 2 * k * k, 43 - Math.abs(x) * 0.29, 4],
          [x, 173 - 2 * k * k, 43 - Math.abs(x) * 0.29, 1],
        ],
        [99, 178],
        5,
        8,
      );
    }
  }
  if (id === 'naga') {
    for (const s of [-1, 1]) {
      loop('NagaSpine16', s * 42, 95, 1, 4, 8, 1.4, [93, 196]);
      loop('NagaSpine14', s * 64, 207, 0, 8.7, 9.5, 2.8, [157, 205], true);
    }
  }
  if (id === 'mayur') {
    sweep(
      'Head',
      [
        [0, 89, 0, 2],
        [4, 80, 0, 1.6],
        [-6, 73, 0, 1.2],
        [-7, 66, 0, 2.8],
      ],
      [103, 115],
      11,
    );
    sweep(
      'Head',
      [
        [1, 89, 1, 1.5],
        [6, 80, 1, 1.4],
        [10, 76, 1, 1],
        [11, 71, 1, 2.3],
      ],
      [103, 115],
      10,
    );
  }
  // Individual, slightly curled fingers attach to each palm.
  if (!['mayur', 'makad_singh', 'naga', 'kaalicharan'].includes(id)) {
    const palm = arm.at(-3),
      end = arm.at(-1),
      half = (palm[2] - palm[1]) / 2;
    for (const s of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const x = s * ((palm[1] + palm[2]) / 2 + (k - 1.5) * half * 0.43);
        const y = end[0] + (k === 1 ? 1.4 : 0) - Math.abs(k - 1) * 1.4;
        const radius = half * 0.26;
        sweep(
          s === 1 ? 'Hand.L' : 'Hand.R',
          [
            [x, palm[0] - 2, half * 0.36, radius],
            [x, y - 5, half * 0.56, radius],
            [x - s * 1.4, y, half * 0.35, radius * 0.79],
            [x - s * 2, y + 0.4, 0, 0.45],
          ],
          [c + (palm[1] + palm[2]) / 2, palm[0] - 1],
          5,
          5,
        );
      }
  }
}
