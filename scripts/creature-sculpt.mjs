import { Vector3 } from 'three';

// Shapes are in turnaround coordinates. All facial layers share the animated
// head frame, including the mandibles and the nose piercing.
export function creature(id, vertex, tri, sweep, loop) {
  const { sin, cos, PI } = Math;
  const tau = 2 * PI;
  function skin(n, m, fn, paint, reverse = false, bounded = false) {
    let last;
    for (let j = 0; j <= m; j++) {
      const ring = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          v = j / m,
          h = 0.0001;
        const p = fn(u, v);
        const du = fn(u + h, v).sub(fn(u - h, v)),
          dv = bounded
            ? fn(u, Math.min(1, v + h)).sub(fn(u, Math.max(0, v - h)))
            : fn(u, v + h).sub(fn(u, v - h));
        const normal = dv
          .cross(du)
          .normalize()
          .multiplyScalar(reverse ? -1 : 1);
        if (normal.lengthSq() === 0) normal.set(0, 1, 0);
        ring.push(vertex('Head', p, normal, typeof paint === 'function' ? paint(u, v, p) : paint));
        if (i && j) {
          const a = last[i - 1],
            b = last[i],
            c = ring[i - 1],
            d = ring[i];
          if (reverse) tri(a, b, c, b, d, c);
          else tri(a, c, b, b, c, d);
        }
      }
      last = ring;
    }
  }
  function oval(x, y, z, w, h, d, paint, yaw = 0, tilt = 0) {
    skin(
      28,
      16,
      (u, v) => {
        const a = u * tau,
          b = (v - 0.5) * 3.139;
        const l = w * sin(a) * cos(b),
          r = d * cos(a) * cos(b),
          t = h * sin(b);
        const q = l * cos(tilt) - t * sin(tilt);
        return new Vector3(
          x + q * cos(yaw) + r * sin(yaw),
          -y - l * sin(tilt) - t * cos(tilt),
          z + r * cos(yaw) - q * sin(yaw),
        );
      },
      paint,
    );
  }
  if (id === 'makad_singh') {
    // Blade-shaped cheek guards below a continuous domed carapace.
    skin(
      56,
      38,
      (u, v) => {
        const a = tau * u,
          b = (v - 0.5) * 3.139;
        const r = Math.pow(cos(b), 0.74),
          y = 78 + 17 * sin(b);
        const x = 18.9 * r * sin(a),
          z = 2 + 20 * r * cos(a) + 2.5 * sin(b);
        return new Vector3(x, -y, z);
      },
      (u, v, p) => [576 + p.x * 0.58, 69 + (-p.y - 78) * 0.38],
    );
    oval(0, 93, 12, 20, 11, 15, 0x4b4525);
    oval(0, 92, 0, 15, 10, 16, 0x393a32);
    const dark = 0x302817,
      gold = 0xa99846;
    // Curved metal seam, exposed only between optical housings.
    sweep(
      'Head',
      [
        [0, 88, 22, 0.5],
        [0, 74, 21, 0.65],
        [0, 62, 11, 0.58],
        [0, 61, 1, 0.48],
        [0, 63, -10, 0.25],
      ],
      dark,
      28,
      8,
    );
    function lens(x, y, z, r, angle) {
      const sn = sin(angle),
        cs = cos(angle);
      oval(x, y, z, r * 1.3, r * 1.34, r * 0.66, dark, angle);
      oval(x + sn * r * 0.23, y, z + cs * r * 0.23, r * 1.1, r * 1.13, r * 0.65, gold, angle);
      oval(
        x + sn * r * 0.4,
        y,
        z + cs * r * 0.4,
        r,
        r * 1.03,
        r * 0.76,
        (u, v) => [106.8 + 3.8 * sin(tau * u) * sin(PI * v), 81.5 + (v - 0.5) * 8.6],
        angle,
      );
      oval(
        x + sn * r - lift(cs),
        y - 0.31 * r,
        z + cs * r + lift(sn),
        0.19 * r,
        0.16 * r,
        0.13 * r,
        0xeaffcc,
        angle,
      );
      function lift(k) {
        return k * r * 0.25;
      }
    }
    lens(0, 67, 16.9, 1.9, 0);
    lens(0, 74, 21, 2.45, 0);
    for (const s of [-1, 1]) {
      lens(s * 8.4, 81, 20.8, 4.6, s * 0.47);
      lens(s * 15, 74.5, 13.6, 3.45, s * 0.96);
      lens(s * 17.8, 79, 5, 2.05, s * 1.43);
      const path = (p) => p.map(([x, ...rest]) => [s * x, ...rest]);
      sweep(
        'Head',
        path([
          [11, 85, 14, 4],
          [16, 90, 18, 5.4],
          [24, 92, 20, 4.5],
          [26, 99, 23, 3.1],
          [23, 108, 26, 1.7],
          [20, 112, 28, 0.1],
        ]),
        0x827432,
        28,
        16,
      );
      sweep(
        'Head',
        path([
          [10, 86, 18, 1.3],
          [15, 87.7, 21.6, 2.3],
          [24, 90, 23, 1.8],
          [27, 96, 25, 0.85],
          [25, 102, 26, 0.1],
        ]),
        0xc3b767,
        20,
        10,
      );
      sweep(
        'Head',
        path([
          [6, 89, 21, 3.9],
          [6, 95, 26, 5.6],
          [5, 103, 28, 4.8],
          [4, 110, 29, 3.2],
          [3, 115, 28, 0.2],
        ]),
        (t) => (t > 0.76 ? 0x372e22 : 0xa6974b),
        24,
        16,
      );
      sweep(
        'Head',
        path([
          [7, 91, 29, 0.1],
          [7, 96, 31.5, 0.72],
          [6, 102, 32.6, 0.54],
          [5, 107, 32, 0.05],
        ]),
        0xd7ca79,
        14,
        6,
      );
    }
  }
  if (id === 'kaka') {
    // The tip has a fractional power taper defined only on [0,1].
    // Use one-sided tangents at its bounds to keep normals finite.
    // Crow bill with a ridged upper mandible, undercut lower edge and nares.
    skin(
      44,
      40,
      (u, v) => {
        const a = tau * u,
          t = 1 - v;
        const w = 13.6 * Math.pow(t, 0.67) + 0.08;
        const d = (6.9 + 4.5 * sin(PI * v)) * t + 0.12;
        const y = 110 + 20 * v * v + 6 * v,
          z = 24 + 28 * (1 - t * t);
        const top = cos(a);
        return new Vector3(sin(a) * w, -y + d * top + 2.3 * t * Math.max(0, top) ** 8, z + 0.34 * d * top);
      },
      (u) => (cos(tau * u) < -0.22 ? 0x596173 : 0x9aa7b7),
      true,
      true,
    );
    for (const s of [-1, 1]) {
      oval(s * 6, 110.7, 36, 1.1, 1.45, 2.8, 0x2e3548, s * 0.29);
      const path = (p) => p.map(([x, ...rest]) => [s * x, ...rest]);
      sweep(
        'Head',
        path([
          [11, 102, 24, 0.2],
          [10, 98, 23, 3.4],
          [10, 91, 13, 4.6],
          [8, 87, 2, 4],
          [6, 90, -4, 0.05],
        ]),
        0x343d50,
        20,
        10,
      );
      for (let i = 0; i < 3; i++) {
        const y = 106 + i * 7;
        sweep(
          'Head',
          path([
            [14 + i, y, 18, 3],
            [17 + i, y + 2, 9, 4],
            [18 + i, y + 5, 0, 3.2],
            [17 + i, y + 11, -9, 0.1],
          ]),
          i % 2 ? 0x3e4656 : 0x343b4c,
          14,
          10,
        );
      }
    }
  }
  if (id === 'mahi') {
    const gold = 0xe7b94f;
    // The muzzle projects past the lower lip. The top of the hoop is
    // buried in the nose leather, with the lower arc clear of the jaw.
    // Broad nasal bridge connects the leather to both cheek planes.
    oval(0, 107, 40, 12, 9.6, 10.6, 0xab4135);
    oval(0, 111, 44, 10.4, 7, 5.9, 0x713427);
    oval(0, 108, 48, 10, 6.4, 5.3, 0x573532);
    oval(0, 106.5, 50, 8.8, 3.5, 3.4, 0x72463a);
    loop('Head', 0, 115, 52.2, 5.5, 5.8, 1.17, 0xffcf5e, false, 36);
    for (const s of [-1, 1]) {
      const path = (p) => p.map(([x, ...rest]) => [s * x, ...rest]);
      sweep(
        'Head',
        path([
          [9, 115, 46, 0.3],
          [6, 117, 47, 1.25],
          [0, 116, 48, 0.9],
        ]),
        0x421d1c,
        10,
      );
      oval(5.4 * s, 108.5, 52.3, 2.5, 1.45, 1.1, 0x231516, 0.35 * s, -0.38 * s);
      // Swept horns have separate ferrules and forward-curving golden tips.
      sweep(
        'Head',
        path([
          [10, 85, 15, 5],
          [19, 83, 12, 7],
          [30, 81, 7, 7.8],
          [38, 76, 4, 6.8],
          [39, 68, 6, 5.5],
          [35, 62, 9, 4.4],
          [31, 56, 11, 3.6],
          [29, 49, 11, 2],
          [30, 43, 10, 0.08],
        ]),
        (t) => (t > 0.69 ? gold : 0x39302e),
        48,
        20,
      );
      sweep(
        'Head',
        path([
          [13, 84, 14, 7.5],
          [16, 83, 13, 8.3],
          [20, 82, 11.7, 8.6],
          [22, 81.6, 10.7, 7.9],
        ]),
        gold,
        12,
        20,
      );
      for (const x of [14, 21])
        sweep(
          'Head',
          path([
            [x - 0.6, 87 - x * 0.25, 19 - x * 0.36, 8.4],
            [x, 87 - x * 0.25, 19 - x * 0.36, 8.95],
            [x + 0.6, 87 - x * 0.25, 19 - x * 0.36, 8.4],
          ]),
          0xffda86,
          4,
          18,
        );
      oval(23 * s, 96, 20, 10.3, 4, 3.4, 0xa7322c, 0, -s * 0.18);
      oval(24 * s, 96, 22.6, 8.3, 2.5, 1.6, 0x4d1718, 0, -s * 0.18);
      sweep(
        'Head',
        path([
          [0, 90, 37, 2.1],
          [7, 87, 36, 3.2],
          [13, 85, 31, 3.7],
          [17, 84, 24, 2.8],
          [17, 84, 17, 0.8],
        ]),
        gold,
        20,
        10,
      );
      // Film 4 profile and film 5 impact close-up show a continuous
      // gold cheek guard running from temple to the point of the jaw.
      sweep(
        'Head',
        path([
          [14, 85, 28, 2],
          [17, 93, 32, 2.8],
          [18, 102, 35, 3.1],
          [18, 110, 36, 3.5],
          [12, 117, 40, 3.1],
          [0, 125, 43, 2.9],
        ]),
        0xe9be68,
        27,
        8,
      );
      for (let k = 0; k < 5; k++) {
        const y = 101 + 4.2 * k,
          x = 19 - k * 0.8;
        sweep(
          'Head',
          path([
            [x, y, 19, 5],
            [x + 4, y + 4, 20, 6.2],
            [x + 9, y + 9, 17, 4],
            [x + 14 - k, y + 12, 10, 0.1],
          ]),
          k % 2 ? 0x533126 : 0x694338,
          14,
          9,
        );
      }
    }
  }
}
