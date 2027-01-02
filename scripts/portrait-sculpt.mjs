import { CatmullRomCurve3, Vector3 } from 'three';

// Both versions of Raj share the same skull. The masked portrait is drawn
// lower on its sheet and has a shorter chin.
export function portrait(id, vertex, tri, sweep, face) {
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
        // Blend local feature normals with the main facial plane. This
        // keeps the cel shadow from bisecting the nose and the lower lip.
        if (surface === front && p.z > 10) {
          const guide = new Vector3(p.x * 0.036, (-p.y - dy - 72) * -0.021, 1).normalize();
          n.lerp(guide, 0.58 * Math.min(1, (p.z - 10) / 8)).normalize();
        }
        ring.push(vertex(surface === front ? face(p) : 'Head', p, n, uv(u, v, p)));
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
        (cheek * (1.85 * bell(y - 80, 5) - 1.35 * bell(y - 74, 4.6) + 1.35 * bell(y - 69, 2.2)) +
          bell(abs(x) - 9.5, 4.2) * 2.5 * bell(y - 74, 3.4) +
          bell(x, 2.1) * 2.4 * bell(y - 79, 6) +
          bell(x, 3.4) * 2.7 * bell(y - 83, 1.9) +
          bell(x, 6) * (0.95 * bell(y - 89, 1.4) + 0.65 * bell(y - 91, 1.2)));
    }
    return point(x, y, z);
  }
  // Terminate the portrait projection at the temples. The separate UV
  // island for the side planes keeps brow and lip pixels off the jaw.
  const skin = mask ? 0xc48b61 : 0xc58961;
  const angle = 0.158;
  const front = (u, v) => skull(0.5 + (2 * u - 1) * angle, v);
  patch(52, 64, front, (u, v, p) => {
    const y = -p.y - dy;
    const limit = Math.max(3, 17.45 - Math.max(0, y - 84) * 0.85);
    const forehead = mask && y < 65 && abs(p.x) < 6 ? (1 - abs(p.x) / 6) * Math.min(1, (65 - y) / 3) : 0;
    return [
      c + Math.max(-limit, Math.min(limit, p.x)),
      Math.min(mask ? 108.5 : 97, y + dy) + forehead * (64 - y),
    ];
  });
  patch(
    64,
    64,
    (u, v) => skull(0.5 + angle + u * (1 - 2 * angle), v),
    () => skin,
  );
  const shadow = 0x9d5640;
  for (const s of [-1, 1]) {
    patch(
      20,
      14,
      (u, v) => {
        const a = 2 * pi * u,
          b = (v - 0.5) * 3.13;
        return point(
          s * (21.5 + 4.8 * sin(a) * cos(b) - 1.4 * sin(b)),
          78 + 6.7 * sin(b),
          2 + 4.4 * cos(a) * cos(b),
        );
      },
      () => skin,
      s < 0,
    );
    sweep(
      'Head',
      [
        [21 * s, 82 + dy, 5.8, 0.2],
        [24 * s, 77 + dy, 5.9, 1.15],
        [23 * s, 74 + dy, 5.7, 1.1],
        [21 * s, 76 + dy, 6, 0.25],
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
      const bottom = 51 + 14 * (1 - f) + 11 * bell(f - 0.43, 0.16) + 6 * Math.max(0, -f);
      const y = 31 + (bottom - 31) * v;
      const r = Math.sqrt(Math.max(0.001, 1 - ((y - 61) / 30.1) ** 2));
      return point(23.9 * sin(a) * r, y, 26 * f * r - 1);
    },
    () => 0x402e2a,
  );
  // The locks share a swept parting, wrapping from the forehead toward
  // the crown. A moving local frame keeps the tips flat against the scalp.
  function lock(path, shade, thin = 0.6) {
    const curve = new CatmullRomCurve3(path.map(([x, y, z]) => point(x, y, z)));
    const pos = (t) => curve.getPoint(Math.max(0, Math.min(1, t)));
    patch(
      26,
      32,
      (u, v) => {
        const p = pos(v);
        const tangent = pos(v + 0.002)
          .sub(pos(v - 0.002))
          .normalize();
        const out = p
          .clone()
          .sub(point(0, 61, 0))
          .normalize();
        const lateral = tangent.clone().cross(out).normalize();
        const up = lateral.clone().cross(tangent).normalize();
        const a = u * 2 * pi;
        const t = Math.max(0, Math.min(1, v)) * (path.length - 1),
          i = Math.min(path.length - 2, Math.floor(t)),
          f = t - i;
        const w = path[i][3] + (path[i + 1][3] - path[i][3]) * (f * f * (3 - 2 * f));
        const ridge = 1 + 0.055 * sin(a * 5 - 3 * v) + 0.032 * cos(a * 9 + v * 6);
        return p.addScaledVector(lateral, cos(a) * w).addScaledVector(up, sin(a) * thin * w * ridge);
      },
      () => shade,
    );
  }
  for (const s of [-1, 1]) {
    const wave = (p, col) =>
      lock(
        p.map(([x, y, z, w]) => [s * x, y, z, w]),
        col,
      );
    wave(
      [
        [17, 58, 13, 0.3],
        [22, 52, 10, 6],
        [24, 51, 1, 6],
        [23, 53, -12, 5],
        [19, 60, -19, 0.12],
      ],
      0x35231e,
    );
    wave(
      [
        [13, 53, 17, 0.25],
        [20, 47, 14, 6],
        [23, 45, 5, 7],
        [21, 46, -9, 6],
        [23, 51, -19, 0.12],
      ],
      0x49332b,
    );
    wave(
      [
        [5, 53, 22, 0.25],
        [14, 44, 20, 8],
        [19, 39, 11, 8],
        [18, 37, -3, 7],
        [19, 42, -14, 6],
        [15, 46, -24, 0.05],
      ],
      0x39261f,
    );
    wave(
      [
        [0, 52, 21, 1],
        [8, 43, 22, 7],
        [12, 34, 12, 8],
        [12, 33, 1, 7],
        [12, 37, -12, 7],
        [7, 42, -23, 0.15],
      ],
      0x4b342b,
    );
  }
  lock(
    [
      [1, 54, 23, 0.8],
      [-3, 44, 23, 8],
      [-4, 34, 15, 10],
      [1, 31, 2, 10],
      [5, 34, -10, 8],
      [11, 34, -19, 0.1],
    ],
    0x402c24,
    0.68,
  );
  lock(
    [
      [1, 42, 23, 0.5],
      [-2, 49, 25, 3.65],
      [-3, 55, 27, 3.6],
      [1, 59, 27, 2.6],
      [5, 55, 26, 0.1],
    ].map(([x, y, z, w]) => [x, mask ? y + 4 : y, z, w]),
    0x301e1a,
    0.84,
  );
}
