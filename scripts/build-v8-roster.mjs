import { expressionRig } from './expression-rig.mjs';
import { bakeSurfaces } from './character-surfaces.mjs';
import { detailCharacter } from './character-detail.mjs';
import { bakeCombatClips } from './combat-clips.mjs';
// Rebuild meshes from traced sections and UV projections, retaining the animation library.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const pack = 'raj_v8_ultimate_all_in_one_pack';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
import { Matrix4, Matrix3, Vector3 } from 'three';
import { profiles } from './turnaround-profiles.mjs';
import { applyFinalSheets } from './aaa-profiles.mjs';
applyFinalSheets(profiles);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x) => Math.min(1, Math.max(0, x));
const base = '85ce2ee45de53c02af78e74764b8d2eb8f837aab';
const refs = pack + '/references/amerime_2d_turnarounds/';

async function rebuild(id, source, lod) {
  // Each LOD needs the original wrist and fingertip measurements.
  const profile = { ...source, arm: source.arm.slice() };
  const path = 'public/assets/models/characters/' + id + (lod ? '_lod' + lod : '') + '.glb';
  const doc = await io.readBinary(execFileSync('git', ['show', base + ':' + path]));
  const root = doc.getRoot(),
    node = root.listNodes().find((n) => n.getMesh()),
    mesh = node.getMesh(),
    p = mesh.listPrimitives()[0],
    skin = node.getSkin();
  const names = skin.listJoints().map((j) => j.getName());
  const bind = (i) =>
    new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(i, [])).invert().elements.slice(12, 15);
  const [ox, oy, oz] = bind(0);
  const { sheet, c, b, top, foot, head, torso, arm, leg, elbow, wrist, knee, ankle, hip } = profile;
  const scale = (id === 'makad_singh' ? 1.35 : 2) / (foot - top);
  const image =
    (profile.aaa ? pack + '/references/aaa_3d_turnarounds/' : refs) + 'input_file_' + sheet + '.png';
  const rgba = await sharp(image).resize(672, 378).removeAlpha().raw().toBuffer();
  // Keep the UV seam inside the colored silhouette, away from the pale sheet background.
  function insetUV(u, v) {
    if (profile.aaa) return [u, v];
    if (id === 'kaka' && v < 220 && v > 135 && Math.abs(u - c) > 26 && Math.abs(u - b) > 26) {
      const k = 3 * (Math.round(v) * 672 + Math.round(u));
      if (rgba[k] > 130 && rgba[k + 2] > 130) return [117, 186];
    }
    const edge = (x, y) => {
      const i = 3 * (Math.round(x) + 672 * Math.round(y));
      return Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) > 190;
    };
    if (!['mayur', 'zohak', 'bhasma', 'vizukama', 'mahi', 'naga'].includes(id) || !edge(u, v)) return [u, v];
    for (let d = 1; d < 14; d++) {
      for (const [dx, dy] of [
        [0, 1],
        [1, 0],
        [-1, 0],
        [0, -1],
      ]) {
        if (!edge(u + dx * d, v + dy * d) && !edge(u + dx * (d + 2), v + dy * (d + 2)))
          return [u + dx * (d + 2), v + dy * (d + 2)];
      }
    }
    return [u, v];
  }
  const position = [],
    normal = [],
    uv = [],
    bones = [],
    weights = [],
    indices = [];
  function weight(y, rig) {
    const joint = (name) => {
      const index = names.indexOf(name);
      if (index < 0) throw Error(id + ' unknown joint ' + name);
      return index;
    };
    let cur = rig[0];
    for (const [center, nxt, range = 10] of rig.slice(1)) {
      if (y < center + range) {
        const t = clamp(0.5 + (y - center) / (2 * range)),
          k = t * t * (3 - 2 * t);
        bones.push(joint(cur), joint(nxt), 0, 0);
        weights.push(1 - k, k, 0, 0);
        return;
      }
      cur = nxt;
    }
    bones.push(joint(cur), 0, 0, 0);
    weights.push(1, 0, 0, 0);
  }
  // Cross sections in 672x378 drawing coordinates. Ends close on the axis.
  // Each semicircle has its own UV island, sharing positions and normals across the seam.
  function loft(
    rows,
    rig,
    { side = 0, depth = 1, z = 0, back = true, face = false, texture, segments = 12 } = {},
  ) {
    const n = Math.max(3, Math.round(segments * [1, 0.65, 0.42][lod])),
      rings = [];
    const controls = rows.map(([y, left, right, r = ((right - left) * depth) / 2, d = 0]) => [
      y,
      (left + right) * 0.5,
      (right - left) * 0.5,
      r,
      d,
    ]);
    // Shape-preserving Hermite interpolation. Zero slopes at local extrema
    // keep wrists, ankles and armor edges from bulging past the tracing.
    const smooth = face || rows === arm || rows === leg || rows === torso;
    function slope(i, j) {
      const a = controls[i - 1],
        b = controls[i],
        c = controls[i + 1];
      if (!a || !c || a[0] >= b[0] || b[0] >= c[0]) return 0;
      const l = (b[j] - a[j]) / (b[0] - a[0]),
        r = (c[j] - b[j]) / (c[0] - b[0]);
      return l * r > 0 ? (2 * l * r) / (l + r) : 0;
    }
    controls.forEach((row, k) => {
      if (k) {
        const a = controls[k - 1],
          h = row[0] - a[0];
        const fabric =
          id === 'raj' &&
          ((rows === torso && row[0] >= 150 && row[0] <= 190) ||
            (rows === leg && row[0] >= 269 && row[0] <= 304));
        const steps = Math.ceil(h / [fabric ? 1.1 : smooth ? 3 : 5, 8, 14][lod]);
        for (let l = 1; l < steps; l++) {
          const t = l / steps;
          rings.push(
            row.map((v, j) =>
              !smooth || j === 0
                ? mix(a[j], v, t)
                : mix(a[j], v, t * t * (3 - 2 * t)) +
                  h * t * (1 - t) * ((1 - t) * slope(k - 1, j) - t * slope(k, j)),
            ),
          );
        }
      }
      rings.push(row);
    });
    for (const sign of [1, -1]) {
      const start = position.length / 3;
      rings.forEach(([y, mid, rx, rz, d], k) => {
        const prev = rings[Math.max(0, k - 1)],
          next = rings[Math.min(k + 1, rings.length - 1)];
        for (let i = 0; i <= n; i++) {
          const a = (Math.PI * i) / n,
            s = -Math.cos(a),
            f = Math.sin(a) * sign;
          const section = rows === torso || rows === leg || rows === arm;
          let square = section ? 1 + 0.12 * s * s * f * f * 4 : 1;
          // Bias tension lines toward the lateral seams. Both UV islands
          // share the same displacement at the seam, even on the bent knee.
          if (id === 'raj' && (rows === torso || rows === leg)) {
            const fold = (center, width) => {
              const t = (y - center) / width;
              return Math.exp(-t * t) - 0.56 * Math.exp(-((t - 1.34) ** 2));
            };
            if (rows === torso)
              square +=
                0.049 * fold(166 + 6 * s + 3 * f, 2.6) * (0.5 + 0.5 * s) +
                0.054 * fold(176 - 4 * s - 2 * f, 2.35) * (0.65 - 0.35 * s) +
                0.038 * fold(185 + 1.4 * s, 1.9);
            else
              square +=
                0.075 * fold(271 + 4 * side * s + 2 * f, 2.6) * (0.6 - 0.4 * f) +
                0.087 * fold(283 - 3 * s * side, 2.4) +
                0.06 * fold(293 + 3 * side * s, 2);
          }
          const x = (side || 1) * mid + s * rx * square;
          let forward = z + d + f * rz * square;
          if (id === 'vizukama' && z === -20) forward += Math.cos(x * 0.33) * (y - 78) * 0.017;
          const bell = (x, w) => Math.exp(-((x / w) ** 2));
          if (rows === torso && !snake && !spider) {
            const h = (y - torso[0][0]) / (hip - torso[0][0]);
            const chest = bell(h - 0.28, 0.16) * bell(Math.abs(s) - 0.43, 0.32);
            const back = bell(h - 0.38, 0.22) * bell(Math.abs(s) - 0.5, 0.32);
            const abdomen = bell(h - 0.57, 0.21) * Math.cos(h * 45) * bell(Math.abs(s) - 0.3, 0.34);
            const power = ['mahi', 'asudhama', 'zohak', 'demon_scout'].includes(id) ? 1 : 0.45;
            forward += rz * power * f * (sign > 0 ? 0.17 * chest + 0.036 * abdomen : 0.12 * back);
          }
          if (rows === arm && y < wrist) {
            const bicep = bell(y - mix(arm[0][0], elbow, 0.57), 0.24 * (elbow - arm[0][0]));
            const flexor = bell(y - mix(elbow, wrist, 0.32), 0.26 * (wrist - elbow));
            forward += rz * f * (sign > 0 ? 0.18 * bicep + 0.14 * flexor : 0.12 * bicep + 0.09 * flexor);
          }
          if (rows === leg && y < ankle && y > hip) {
            const calf = bell(y - knee - (ankle - knee) * 0.38, (ankle - knee) * 0.27);
            forward += f * rz * (sign < 0 ? 0.17 * calf : 0.12 * bell(y - knee, 8));
          }
          if (face && sign > 0 && id !== 'kaka') {
            const v = (y - head[0][0]) / (head.at(-1)[0] - head[0][0]);
            const nose = Math.exp(-((s / 0.22) ** 2) - ((v - 0.68) / 0.105) ** 2);
            forward += nose * rx * (profile.snout || 0.24);
            const cheek = bell(Math.abs(s) - 0.52, 0.25) * bell(v - 0.69, 0.105);
            const socket = bell(Math.abs(s) - 0.44, 0.27) * bell(v - 0.575, 0.07);
            const brow = bell(Math.abs(s) - 0.43, 0.32) * bell(v - 0.485, 0.07);
            forward += rx * f * (0.1 * cheek - 0.095 * socket + 0.07 * brow);
          }
          position.push(ox + x * scale, oy + (foot - y) * scale, oz + forward * scale);
          const nx = s / Math.max(0.1, rx),
            nz = f / Math.max(0.1, rz);
          const ny =
            (nx * ((side || 1) * (next[1] - prev[1]) + s * (next[2] - prev[2])) +
              nz * (next[4] - prev[4] + f * (next[3] - prev[3]))) /
            (next[0] - prev[0]);
          const len = Math.hypot(nx, ny, nz);
          normal.push(nx / len, ny / len, nz / len);
          const rear = sign < 0 && back;
          const sx = (side || 1) * mid + s * Math.max(0, rx - 1.6);
          const [u, v] = texture
            ? texture(sx, y, rear)
            : rear
              ? [b - sx * (profile.bw || 1), y + (profile.by || 0)]
              : [c + sx, y];
          let [tu, tv] = insetUV(u, v);
          if (profile.aaa && rows === arm) {
            // Sample the weapon-free arm for both hands.
            tu = c + Math.abs(sx);
            if (id === 'raj' && y > 155 && y < 190) tu = c + mid + (Math.abs(sx) - mid) * 0.62;
          }
          if (id === 'raj' && rows === leg && y > 305 && y < 334) tu = c + mid + (Math.abs(sx) - mid) * 0.48;
          if (id === 'zohak' && rows === head && rear) {
            tu = 429 + sx * 0.68;
            tv = 51 + (y - 48) * 0.115;
          }
          if (id === 'zohak' && rows === leg) tu = c + Math.abs(sx);
          if (id === 'bhasma' && rows === head && !rear && y < 70) tv = Math.max(y, 46);
          if (id === 'raj' && rows === arm) {
            // Use the real forearm island along its diagonal instead of
            // interpolating across unrelated colors on the way to the palm.
            if (y > 146) {
              const q = 0.5 + 0.5 * Math.sin((y - 154) * 0.08);
              tu = 148 + 7 * q + 2 * s;
              tv = 166 + 11 * q;
            } else {
              tu = 125 + Math.max(0, y - 122) * 0.43 + 4.5 * s;
              tv = Math.min(142, Math.max(123, y));
            }
          }
          if (id === 'avasta' && rows === arm && y > wrist + 2) {
            tu = 166 + s * 1.5;
            tv = 212 + f;
          }
          if (id === 'kaka' && rows === head) {
            tu = b - sx * 0.65;
            tv = 98 + (y - 98) * 0.48;
          }
          if (id === 'mahi' && rows === head && !rear && Math.abs(s) > 0.72) {
            tu = c + Math.sign(s) * (15 + Math.abs(s));
            tv = Math.max(104, Math.min(115, y));
          }
          uv.push(tu / 672, tv / 378);
          weight(y, rig);
          if (k && i) {
            const q = start + k * (n + 1) + i;
            const A = q - n - 2,
              B = q - n - 1,
              C = q - 1,
              D = q;
            indices.push(...(sign > 0 ? [A, C, B, B, C, D] : [A, B, C, B, D, C]));
          }
        }
      });
      // Normal from adjacent surface tangents includes the sculpted cheekbones,
      // muscles and folds rather than the original elliptical cross-section.
      const point = (idx) => new Vector3().fromArray(position, idx * 3);
      for (let k = 1; k < rings.length - 1; k++)
        for (let i = 1; i < n; i++) {
          const idx = start + k * (n + 1) + i;
          const horizontal = point(idx + 1).sub(point(idx - 1));
          const down = point(idx + n + 1).sub(point(idx - n - 1));
          down
            .cross(horizontal)
            .normalize()
            .multiplyScalar(sign)
            .toArray(normal, idx * 3);
        }
      for (const [k, dir] of [
        [0, sign],
        [rings.length - 1, -sign],
      ]) {
        const j = start + k * (n + 1);
        for (let l = 1; l < n; l++)
          indices.push(...(dir > 0 ? [j, j + l, j + l + 1] : [j, j + l + 1, j + l]));
      }
    }
  }
  const snake = id === 'naga',
    spider = id === 'makad_singh';
  // Translate joint pivots into the traced anatomy, preserving the original local rotations.
  // With T the change in bind pivot, the new inverse bind is B^-1 * T^-1.
  if (!snake) {
    const delta = new Map(),
      joints = skin.listJoints(),
      inv = skin.getInverseBindMatrices();
    const fit = (name, x, y, z = 0) => {
      const index = names.indexOf(name),
        rest = bind(index);
      const d = [ox + x * scale - rest[0], oy + (foot - y) * scale - rest[1], oz + z * scale - rest[2]];
      delta.set(joints[index], d);
      inv.setElement(
        index,
        new Matrix4()
          .fromArray(inv.getElement(index, []))
          .multiply(new Matrix4().makeTranslation(-d[0], -d[1], -d[2])).elements,
      );
    };
    const mid = (rows, y) => {
      const i = rows.findIndex((row) => row[0] >= y);
      const a = rows[Math.max(0, i - 1)],
        b = rows[i];
      return mix(a[1] + a[2], b[1] + b[2], clamp((y - a[0]) / Math.max(1, b[0] - a[0]))) / 2;
    };
    for (const side of [-1, 1]) {
      const s = side > 0 ? '.L' : '.R',
        shoulder = arm[0][0] + 12;
      if (spider) {
        for (const [i, rows, a, e, w] of [
          [1, arm, 112, elbow, wrist],
          [2, profile.lower, 153, 177, 213],
          [3, leg, hip, knee, ankle],
        ]) {
          for (const [part, t] of [
            ['Upper', a],
            ['Mid', e],
            ['Lower', w],
          ])
            fit('Leg' + i + '_' + part + s, side * mid(rows, t), t, i === 2 ? 9 : 0);
        }
        continue;
      }
      fit('UpperArm' + s, side * mid(arm, shoulder), shoulder);
      fit('Forearm' + s, side * mid(arm, elbow), elbow);
      fit('Hand' + s, side * mid(arm, wrist), wrist, 1);
      fit('Thigh' + s, side * mid(leg, hip), hip);
      fit('Shin' + s, side * mid(leg, knee), knee, 2);
      fit('Foot' + s, side * mid(leg, ankle), ankle);
    }
    for (const j of joints) {
      const parent = j.getParentNode();
      if (!delta.has(j) && !delta.has(parent)) continue;
      const frame = new Matrix4().fromArray(inv.getElement(joints.indexOf(parent), []));
      const move = new Vector3(...(delta.get(j) || [0, 0, 0])).sub(
        new Vector3(...(delta.get(parent) || [0, 0, 0])),
      );
      move.applyMatrix3(new Matrix3().setFromMatrix4(frame));
      const adjust = (v) => v.map((x, k) => x + move.getComponent(k));
      j.setTranslation(adjust(j.getTranslation()));
      const changed = new Set();
      for (const a of root.listAnimations())
        for (const ch of a.listChannels()) {
          if (ch.getTargetNode() !== j || ch.getTargetPath() !== 'translation') continue;
          const samp = ch.getSampler();
          if (changed.has(samp)) continue;
          changed.add(samp);
          const attr = samp.getOutput(),
            values = new Float32Array(attr.getCount() * 3);
          for (let i = 0; i < attr.getCount(); i++) values.set(adjust(attr.getElement(i, [])), 3 * i);
          samp.setOutput(attr.clone().setArray(values));
          if (!attr.listParents().some((o) => o.propertyType !== 'Root')) attr.dispose();
        }
    }
  }
  if (snake) {
    // The original snake rig had no arms. Append chains so existing spine,
    // hood and tail tracks keep their joint indices and bind transforms.
    const inv = skin.getInverseBindMatrices();
    const matrices = Array.from(inv.getArray());
    for (const side of [-1, 1]) {
      let parent = skin.listJoints()[names.indexOf('NagaSpine15')];
      let frame = new Matrix4().fromArray(inv.getElement(names.indexOf('NagaSpine15'), [])).invert();
      for (const [key, x, y] of [
        ['UpperArm', 43, 128],
        ['Forearm', 56, elbow],
        ['Hand', 64, wrist],
      ]) {
        const name = key + (side > 0 ? '.L' : '.R');
        const world = new Matrix4().makeTranslation(ox + x * side * scale, oy + (foot - y) * scale, oz);
        const local = frame.clone().invert().multiply(world);
        const joint = doc.createNode(name).setMatrix(local.elements);
        parent.addChild(joint);
        skin.addJoint(joint);
        names.push(name);
        matrices.push(...world.clone().invert().elements);
        parent = joint;
        frame = world;
      }
    }
    inv.setArray(new Float32Array(matrices));
  }
  const body = snake
    ? [
        'NagaSpine16',
        [103, 'NagaSpine15', 16],
        [144, 'NagaSpine14', 20],
        [184, 'NagaSpine13', 16],
        [212, 'NagaSpine12', 12],
        [242, 'NagaSpine11', 15],
        [270, 'NagaSpine10', 13],
        [293, 'NagaSpine09', 10],
      ]
    : spider
      ? ['Body']
      : ['Chest', [hip - 48, 'Spine', 23], [hip - 12, 'Hips', 15]];
  const neck = snake ? 'NagaSpine16' : spider ? 'Body' : 'Neck';
  const hero = ['raj', 'avasta'].includes(id);
  loft(torso, body, { segments: 16 });
  if (!hero && !spider)
    loft(head, ['Head'], {
      segments: 22,
      face: true,
      z: profile.headZ || 0,
      back: !spider,
    });
  if (hero) {
    const delta = id === 'raj' ? 0 : 13;
    loft(
      [
        [83 + delta, -10, 10],
        [101 + delta, -9, 9],
        [113 + delta, -13, 13],
      ],
      [neck],
      {
        segments: 12,
        texture: (x) => [c + x * 0.34, 94 + delta],
      },
    );
    arm.splice(
      arm.findIndex((row) => row[0] > wrist),
      arm.length,
      [wrist + 8, 66, 80, 6],
      [wrist + 15, 68, 81, 7.3],
      [wrist + 21, 72, 79, 5],
    );
  } else if (profile.neck) loft(profile.neck, [neck], { segments: 9 });
  // End the continuous skin at the knuckles. Keep the full drawing
  // available to the digit sweeps for fingertip length and UV sampling.
  if (!hero && !lod && !spider) {
    profile.handTrace = arm.slice();
    const tip = arm.at(-1)[0],
      end = wrist + (tip - wrist) * 0.53;
    const i = arm.findIndex((r) => r[0] > end);
    const [y, a, b] = arm[i - 1],
      [v, l, r] = arm[i];
    const center = mix((a + b) / 2, (l + r) / 2, (end - y) / (v - y));
    const width = Math.max(5, (b - a) * 0.39);
    arm.splice(i, arm.length, [end, center - width, center + width, width * 1.13]);
  }
  for (const side of [-1, 1]) {
    const suffix = side > 0 ? '.L' : '.R';
    const arms = snake
      ? [
          'NagaSpine15',
          [126, 'UpperArm' + suffix, 8],
          [elbow, 'Forearm' + suffix, 13],
          [wrist, 'Hand' + suffix, 9],
        ]
      : spider
        ? ['Leg1_Upper' + suffix, [elbow, 'Leg1_Mid' + suffix], [wrist, 'Leg1_Lower' + suffix]]
        : [
            'Chest',
            [arm[0][0] + 6, 'UpperArm' + suffix, 8],
            [elbow, 'Forearm' + suffix, 15],
            [wrist, 'Hand' + suffix, 8],
          ];
    loft(arm, arms, {
      side,
      depth: 1.04,
      segments: 10,
      back: !profile.aaa && !spider,
    });
    if (leg)
      loft(
        leg,
        spider
          ? ['Leg3_Upper' + suffix, [knee, 'Leg3_Mid' + suffix], [ankle, 'Leg3_Lower' + suffix]]
          : ['Hips', [hip, 'Thigh' + suffix, 13], [knee, 'Shin' + suffix, 17], [ankle, 'Foot' + suffix, 8]],
        { side, segments: 12 },
      );
    if (id === 'raj') {
      // Box pleat and overlapping flap share thigh weights with the trouser panel.
      const pocket = (rows, shade) =>
        loft(rows, ['Thigh' + suffix], {
          side,
          segments: 12,
          texture: (x, y) => [c + 22 + shade + 0.3 * (Math.abs(x) - 36), y],
        });
      pocket(
        [
          [231, 30, 34, 8],
          [234, 30, 39, 11],
          [248, 31, 40, 11],
          [253, 32, 39, 9],
          [255, 32, 35, 7],
        ],
        0,
      );
      pocket(
        [
          [230, 31, 36, 9],
          [232, 32, 41, 12],
          [237, 33, 41, 11],
          [239, 34, 40, 9],
          [240, 35, 38, 5],
        ],
        4,
      );
    }
    profile.pair?.({ loft, side, suffix, arms, body, c, b });
  }
  // Tail geometry
  function tube() {
    // Follow the serpent's animated spine through the floor coil, then turn up into its body.
    const segments = 18,
      start = position.length / 3;
    const path = [
      [0, 307, -116, 2],
      [-27, 301, -106, 10],
      [-48, 298, -82, 14],
      [-53, 301, -50, 19],
      [-48, 303, -20, 21],
      [-29, 305, -8, 21],
      [1, 307, -12, 21],
      [34, 308, -12, 22],
      [54, 310, -4, 20],
      [52, 312, 20, 19],
      [30, 313, 30, 19],
      [10, 310, 27, 20],
      [0, 304, 16, 19],
      [0, 291, 3, 18],
      [0, 278, 0, 14],
    ];
    for (let i = 0; i < path.length; i++) {
      const [x, y, z, r] = path[i],
        a = path[Math.max(i - 1, 0)],
        h = path[Math.min(i + 1, path.length - 1)];
      const angle = Math.atan2(h[2] - a[2], h[0] - a[0]);
      for (let j = 0; j <= segments; j++) {
        const t = (2 * Math.PI * j) / segments,
          ny = Math.cos(t),
          nx = -Math.sin(angle) * Math.sin(t),
          nz = Math.cos(angle) * Math.sin(t);
        position.push(ox + (x + nx * r) * scale, oy + (foot - y + ny * r) * scale, oz + (z + nz * r) * scale);
        normal.push(nx, ny, nz);
        uv.push(
          (ny < -0.4 ? c + Math.sin(t) * 16 : 49 + Math.sin(t) * 14) / 672,
          (ny < -0.4 ? 228 + i : 298 - ny * 10 + Math.sin(i * 1.7) * 3) / 378,
        );
        const joint = 1 + (i * 8) / (path.length - 1),
          f = Math.floor(joint);
        bones.push(f, f + 1, 0, 0);
        weights.push(1 - joint + f, joint - f, 0, 0);
        if (i && j) {
          const q = start + i * (segments + 1) + j;
          indices.push(q - segments - 2, q - segments - 1, q - 1, q - 1, q - segments - 1, q);
        }
      }
    }
  }
  profile.extra?.({ loft, body, c, b, tube });
  // Reserve the unused top margin of the turnaround for hard-surface
  // finishes. Keep swatches away from each other when sampling mipmaps.
  const swatches = new Map();
  function paint(value) {
    if (typeof value !== 'number') return value;
    if (!swatches.has(value)) swatches.set(value, swatches.size);
    if (swatches.size > 42) throw Error('Material strip full');
    return [8 + 16 * swatches.get(value), 8];
  }
  const controls = expressionRig(doc, skin, names, id, (x, y, z) => [
    ox + x * scale,
    oy + (foot - y) * scale,
    oz + z * scale,
  ]);
  detailCharacter(
    id,
    profile,
    (name, point, n, color) => {
      const [x, y] = paint(color);
      const [base, extra, w] = Array.isArray(name) ? name : [name, name, 0];
      const joint = names.indexOf(base),
        second = names.indexOf(extra);
      if (second < 0) throw Error(extra);
      if (joint < 0) throw Error(id + ' needs ' + name);
      const index = position.length / 3;
      position.push(ox + point.x * scale, oy + (foot + point.y) * scale, oz + point.z * scale);
      normal.push(n.x, n.y, n.z);
      uv.push(x / 672, y / 378);
      bones.push(joint, second, 0, 0);
      weights.push(1 - w, w, 0, 0);
      return index;
    },
    (...face) => indices.push(...face),
    lod,
    controls,
  );
  // Zero-weight slots must not reference a live joint (including tail endpoints).
  for (let i = 0; i < bones.length; i++) if (weights[i] === 0) bones[i] = 0;
  const attributes = {
    POSITION: position,
    NORMAL: normal,
    TEXCOORD_0: uv,
    JOINTS_0: bones,
    WEIGHTS_0: weights,
  };
  for (const [key, values] of Object.entries(attributes)) {
    if (!values.every(Number.isFinite)) throw Error(id + ' non-finite ' + key);
    const attr = p.getAttribute(key);
    attr
      .setNormalized(false)
      .setArray(key === 'JOINTS_0' ? new Uint8Array(values) : new Float32Array(values));
  }
  const IndexArray = position.length / 3 > 65535 ? Uint32Array : Uint16Array;
  p.getIndices().setArray(new IndexArray(indices));
  const mat = p.getMaterial();

  const width = hero || swatches.size ? 1344 : 1024;
  const baseMap = sharp(image).resize(width, (width * 9) / 16);
  if (swatches.size)
    baseMap.composite(
      [...swatches].map(([color, i]) => ({
        input: {
          create: {
            width: 32,
            height: 32,
            channels: 3,
            background: '#' + color.toString(16).padStart(6, '0'),
          },
        },
        left: i * 32,
        top: 0,
      })),
    );
  const atlas = await baseMap.webp({ quality: 98, smartSubsample: true }).toBuffer();
  mat.getBaseColorTexture().setImage(atlas);
  await bakeSurfaces(doc, mat, id, swatches.size ? atlas : image);
  mat.getExtension('KHR_materials_emissive_strength')?.setEmissiveStrength(1);
  node.setExtras({
    ...node.getExtras(),
    raj_source: 'turnaround-loft',
    raj_provenance: image,
  });
  // Sockets are local to the original bone. Their Y axis points up in bind space.
  function socket(bone, asset, x, y, z) {
    const j = names.indexOf(bone);
    if (j < 0) throw Error(id + ' missing ' + bone);
    const bindInverse = new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(j, []));
    const grip = new Matrix4().makeTranslation(ox + x * scale, oy + (foot - y) * scale, oz + z * scale);
    const mount = doc
      .createNode('Socket_' + asset)
      .setMatrix(bindInverse.multiply(grip).elements)
      .setExtras({ attachment: asset });
    skin.listJoints()[j].addChild(mount);
  }
  if (id === 'avasta') socket('Hand.R', 'chakra_staff', -70, 215, 6);
  if (id === 'zohak') socket('Hand.R', 'crystal_spear', -63, 211, 6);
  if (id === 'vizukama') socket('Hand.R', 'vizukama_sword', -69, 211, 6);
  if (id === 'kaka') {
    socket('Forearm.L', 'kaka_blades_l', 70, 208, -4);
    socket('Forearm.R', 'kaka_blades_r', -70, 208, -4);
  }
  if (id === 'kaalicharan') socket('Chest', 'kaalicharan_wings', 0, 119, 1);
  bakeCombatClips(doc, skin, id);
  controls.animate();
  // glTF skinning ignores the mesh parent's transform. Only flatten the
  // identity wrapper from this rig, never discard an animated transform.
  const parent = node.getParentNode();
  if (parent) {
    const scene = root.listScenes().find((s) => s.listChildren().includes(parent));
    const animated = root
      .listAnimations()
      .some((a) => a.listChannels().some((c) => c.getTargetNode() === parent));
    if (!scene || animated || !new Matrix4().fromArray(parent.getMatrix()).equals(new Matrix4()))
      throw Error(id + ' requires explicit rig-space conversion');
    parent.removeChild(node);
    scene.addChild(node);
  }
  await io.write(path, doc);
  console.log(path, indices.length / 3);
}
for (const [id, profile] of Object.entries(profiles)) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(id)) continue;
  for (const level of id === 'demon_scout' ? [0, 1, 2] : [0]) await rebuild(id, profile, level);
}
const portraits = {
  raj: [78, 115, 40, 146],
  mahi: [12, 26, 32, 323],
  bhasma: [80, 89, 32, 201],
  kaka: [26, 93, 127, 211],
  makad_singh: [82, 110, 92, 172],
  naga: [21, 79, 89, 221],
  mayur: [84, 100, 28, 196],
  avasta: [85, 115, 78, 142],
};
fs.mkdirSync('public/assets/portraits', { recursive: true });
for (const [id, [sheet, left, top, width]] of Object.entries(portraits)) {
  await sharp(
    (profiles[id].aaa ? pack + '/references/aaa_3d_turnarounds/' : refs) + 'input_file_' + sheet + '.png',
  )
    .extract({ left, top, width, height: width })
    .resize(144, 144)
    .webp({ quality: 92 })
    .toFile('public/assets/portraits/' + id + '.webp');
}

execFileSync(process.execPath, ['scripts/film-details.mjs', ...process.argv.slice(2)], { stdio: 'inherit' });
