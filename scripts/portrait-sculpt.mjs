import { Vector3 } from 'three';

// Both versions of Raj share the same skull. The masked portrait is drawn
// lower on its sheet and has a shorter chin.
export function portrait(id, vertex, tri, sweep) {
  const mask = id === 'avasta';
  const dy = mask ? 13 : 0;
  const c = mask ? 93 : 94.5;
  const point = (x, y, z) => new Vector3(x, -y - dy, z);
  function patch(cols, rows, surface, uv, flip = false) {
    let last;
    for (let j = 0; j <= rows; j++) {
      const ring = [];
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          v = j / rows,
          d = 0.0001;
        const p = surface(u, v);
        const a = surface(u + d, v).sub(surface(u - d, v));
        const b = surface(u, v + d).sub(surface(u, v - d));
        const n = b
          .cross(a)
          .normalize()
          .multiplyScalar(flip ? -1 : 1);
        if (!n.lengthSq()) n.set(0, 1, 0);
        ring.push(vertex('Head', p, n, uv(u, v, p)));
        if (i && j) {
          const A = last[i - 1],
            B = last[i],
            C = ring[i - 1],
            D = ring[i];
          if (flip) tri(A, B, C, B, D, C);
          else tri(A, C, B, B, C, D);
        }
      }
      last = ring;
    }
  }
  const pi = Math.PI,
    { sin, cos, abs, exp } = Math;
  const bell = (x, w) => exp(-((x / w) ** 2));
  // Profile measured at the temple, cheek, jaw hinge, chin and nape.
  const rows = [
    [35, 0.2, -1, 0],
    [40, 14, -16, 15],
    [50, 21, -23, 21],
    [60, 22, -24, 23],
    [69, 21.5, -23, 23.6],
    [76, 21, -21, 23.8],
    [83, 19.5, -17, 23.4],
    [89, 17, -10, 22.6],
    [95, 12, 0, 21],
    [99, 6, 9, 19],
    [100, 0.1, 15, 15.2],
  ];
  function sample(t, k) {
    const i = Math.min(rows.length - 2, Math.max(0, Math.floor(t))),
      f = t - i;
    const a = rows[Math.max(0, i - 1)][k],
      b = rows[i][k],
      d = rows[i + 1][k],
      e = rows[Math.min(rows.length - 1, i + 2)][k];
    return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
  }
  function skull(u, v) {
    const t = v * (rows.length - 1),
      a = (u - 0.5) * 2 * pi,
      y = sample(t, 0);
    const x = sin(a) * sample(t, 1),
      back = sample(t, 2),
      front = sample(t, 3);
    const f = cos(a);
    let z = (back + front + (front - back) * f) / 2;
    if (f > 0) {
      const cheek = bell(abs(x) - 11, 6);
      z +=
        f *
        (cheek * (2.4 * bell(y - 80, 5) - 1.3 * bell(y - 74, 3) + 2.2 * bell(y - 69, 3)) +
          bell(x, 2.1) * 3 * bell(y - 79, 6) +
          bell(x, 3.4) * 3.3 * bell(y - 83, 1.9) +
          bell(x, 6) * (0.95 * bell(y - 89, 1.4) + 0.65 * bell(y - 91, 1.2)));
    }
    return point(x, y, z);
  }
  // Split the jaw UV at the ear. A continuous UV here draws the entire
  // face backwards across one polygon along the jawline.
  patch(
    32,
    44,
    (u, v) => skull(0.25 + u * 0.5, v),
    (u, v, p) => {
      const y = -p.y - dy;
      const limit = Math.max(4, 17.6 - Math.max(0, y - 85) * 0.78);
      return [c + Math.max(-limit, Math.min(limit, p.x)), Math.min(mask ? 109 : 97, y + dy)];
    },
  );
  patch(
    32,
    44,
    (u, v) => skull(0.75 + u * 0.5, v),
    (u, v) => [c + 4 + u, mask ? 104 : 93],
  );
  const skin = [c + 6, mask ? 102 : 93],
    shadow = [c - 13, mask ? 103 : 92];
  for (const s of [-1, 1]) {
    patch(
      20,
      14,
      (u, v) => {
        const a = 2 * pi * u,
          b = (v - 0.5) * 3.13;
        return point(
          s * (20.6 + 4.15 * sin(a) * cos(b) - 1.4 * sin(b)),
          78 + 6.7 * sin(b),
          1 + 3 * cos(a) * cos(b),
        );
      },
      () => skin,
      s < 0,
    );
    sweep(
      'Head',
      [
        [20 * s, 81 + dy, 3, 0.3],
        [23 * s, 76 + dy, 3, 1],
        [22 * s, 74 + dy, 3, 0.7],
        [20 * s, 76 + dy, 3, 0.1],
      ],
      shadow,
    );
  }
  // Undercut follows the skull, receding above each ear and down the nape.
  patch(
    64,
    24,
    (u, v) => {
      const a = 2 * pi * (u - 0.5),
        f = cos(a);
      const bottom = 53 + 14 * (1 - f) + 9 * bell(f - 0.36, 0.21) + 4 * Math.max(0, -f);
      const y = 31 + (bottom - 31) * v;
      const r = Math.sqrt(Math.max(0.001, 1 - ((y - 61) / 30.1) ** 2));
      return point(23.9 * sin(a) * r, y, 26 * f * r - 1);
    },
    (u, v) => [c + 5 + 8 * sin(2 * pi * u), dy + 37 + 8 * v],
  );
  // Broad, ridged locks sweep from the hairline over the part. Each
  // clump has its own flattened cross section, twist and tapered tip.
  function lock(path, shade) {
    patch(
      18,
      20,
      (u, v) => {
        const t = v * (path.length - 1),
          i = Math.min(path.length - 2, Math.max(0, Math.floor(t))),
          f = t - i;
        const val = (k) => {
          const a = path[Math.max(0, i - 1)][k],
            b = path[i][k],
            d = path[i + 1][k],
            e = path[Math.min(i + 2, path.length - 1)][k];
          return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
        };
        const a = 2 * pi * u,
          w = val(3) * (1 + 0.053 * cos(5 * a + v * 3)),
          angle = val(4);
        const h = w * sin(a),
          l = w * 0.72 * cos(a);
        return point(
          val(0) + h * cos(angle),
          val(1) + h * sin(angle) - l * sin(pi * v),
          val(2) + l * cos(pi * v),
        );
      },
      (u, v) => [c + shade + 2 * sin(u * 2 * pi), dy + 38 + 3 * cos(u * 2 * pi) + 2 * v],
      true,
    );
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = 56 - i * 3,
        x = 19 - i * 6;
      lock(
        [
          [s * x, y, 20 - i, 0.4, s * 0.65],
          [s * (x + 3), y - 5, 20, 6 + i, s * 0.5],
          [s * (22 - 4 * i), y - 8 - i * 3, 7, 7 + i, s * 0.53],
          [s * (19 - i * 3), y - 7 - i * 4, -12, 7, s * 0.55],
          [s * (15 - i * 3), y + 5, -24, 0.12, 0],
        ],
        s * (9 + i),
      );
    }
  }
  lock(
    [
      [0, 54, 22, 1, 0],
      [-3, 44, 23, 9, 0.2],
      [1, 35, 9, 12, 0.25],
      [5, 33, -7, 9, 0.15],
      [11, 37, -21, 0.2, 0],
    ],
    0,
  );
  sweep(
    'Head',
    [
      [2, 44 + dy, 22, 3],
      [-2, 51 + dy, 25, 4],
      [-3, 56 + dy, 27, 3],
      [0.5, 59 + dy, 27, 2],
      [4, 56 + dy, 26, 0.12],
    ],
    [c - 5, dy + 41],
    18,
    10,
  );
}
