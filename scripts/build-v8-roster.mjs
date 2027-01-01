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
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x) => Math.min(1, Math.max(0, x));
const base = '85ce2ee45de53c02af78e74764b8d2eb8f837aab';
const refs = pack + '/references/amerime_2d_turnarounds/';

async function rebuild(id, profile, lod) {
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
  const image = refs + 'input_file_' + sheet + '.png';
  const rgba = await sharp(image).resize(672, 378).removeAlpha().raw().toBuffer();
  // Keep the UV seam inside the colored silhouette, away from the pale sheet background.
  function insetUV(u, v) {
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
  function loft(rows, rig, { side = 0, depth = 1, z = 0, back = true, face = false, texture, segments = 12 } = {}) {
    const n = Math.max(3, Math.round(segments * [1, 0.65, 0.42][lod])),
      rings = [];
    for (let k = 0; k < rows.length; k++) {
      const [y, left, right, r = ((right - left) * depth) / 2, offset = 0] = rows[k];
      const row = [y, (left + right) * 0.5, (right - left) * 0.5, r, offset];
      if (k) {
        const a = rings.at(-1),
          steps = Math.ceil((y - a[0]) / [5, 8, 14][lod]);
        for (let l = 1; l < steps; l++) rings.push(row.map((v, j) => mix(a[j], v, l / steps)));
      }
      rings.push(row);
    }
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
          const square=section ? 1+.12*s*s*f*f*4 : 1;
          const x = (side || 1) * mid + s * rx*square;
          let forward = z + d + f * rz*square;
          const bell = (x,w)=> Math.exp(-((x/w)**2));
          if (rows===torso && !snake && !spider){
            const h=(y-torso[0][0])/(hip-torso[0][0]);
            const chest = bell(h-.28,.16)*bell(Math.abs(s)-.43,.32);
            const back = bell(h-.38,.22)*bell(Math.abs(s)-.5,.32);
            const abdomen = bell(h-.57,.21)*Math.cos(h*45)*bell(Math.abs(s)-.3,.34);
            const power=['mahi','asudhama','zohak','demon_scout'].includes(id)?1:.45;
            forward+=rz*power*f*(sign>0?.17*chest+.036*abdomen:.12*back);
          }
          if(rows===leg&&y<ankle && y>hip){
            const calf = bell(y-knee-(ankle-knee)*.38,(ankle-knee)*.27);
            forward+=f*rz*(sign<0?.17*calf:.12*bell(y-knee,8));
          }
          if (face && sign > 0) {
            const v = (y - head[0][0]) / (head.at(-1)[0] - head[0][0]);
            const nose = Math.exp(-((s / 0.22) ** 2) - ((v - 0.68) / 0.105) ** 2);
            forward += nose * rx * (profile.snout || 0.24);
            const cheek=bell(Math.abs(s)-.52,.25)*bell(v-.69,.105);
            const socket=bell(Math.abs(s)-.44,.27)*bell(v-.575,.07);
            const brow=bell(Math.abs(s)-.43,.32)*bell(v-.485,.07);
            forward+=rx*f*(.1*cheek-.095*socket+.07*brow);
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
          const [tu, tv] = insetUV(u, v);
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
      const point = idx => new Vector3().fromArray(position,idx*3);
      for(let k=1;k<rings.length-1;k++) for(let i=1;i<n;i++){
        const idx=start+k*(n+1)+i;
        const horizontal=point(idx+1).sub(point(idx-1));
        const down=point(idx+n+1).sub(point(idx-n-1));
        down.cross(horizontal).normalize().multiplyScalar(sign).toArray(normal,idx*3);
      }
      for (const [k, dir] of [
        [0, sign],
        [rings.length - 1, -sign],
      ]) {
        const j = start + k * (n + 1);
        for (let l = 1; l < n; l++) indices.push(...(dir > 0 ? [j, j + l, j + l + 1] : [j, j + l + 1, j + l]));
      }
    }
  }
  const snake = id === 'naga',
    spider = id === 'makad_singh';
  // Translate joint pivots into the traced anatomy, preserving the original local rotations.
  // With T the change in bind pivot, the new inverse bind is B^-1 * T^-1.
  if (!snake && !spider) {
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
        new Matrix4().fromArray(inv.getElement(index, [])).multiply(new Matrix4().makeTranslation(-d[0], -d[1], -d[2]))
          .elements,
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
      const move = new Vector3(...(delta.get(j) || [0, 0, 0])).sub(new Vector3(...(delta.get(parent) || [0, 0, 0])));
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
  loft(torso, body, { segments: 16 });
  loft(head, ['Head'], { segments: 17, face: true, z: profile.headZ || 0, back: !spider });
  if (profile.neck) loft(profile.neck, [neck], { segments: 9 });
  for (const side of [-1, 1]) {
    const suffix = side > 0 ? '.L' : '.R';
    const arms = snake
      ? ['NagaSpine15', [148, 'NagaSpine14', 20]]
      : spider
        ? ['Leg1_Upper' + suffix, [elbow, 'Leg1_Mid' + suffix], [wrist, 'Leg1_Lower' + suffix]]
        : [
            'Chest',
            [arm[0][0] + 6, 'UpperArm' + suffix, 8],
            [elbow, 'Forearm' + suffix, 15],
            [wrist, 'Hand' + suffix, 8],
          ];
    loft(arm, arms, { side, depth: 1.04, segments: 10, back: id !== 'avasta' && !spider });
    if (leg)
      loft(
        leg,
        spider
          ? ['Leg3_Upper' + suffix, [knee, 'Leg3_Mid' + suffix], [ankle, 'Leg3_Lower' + suffix]]
          : ['Hips', [hip, 'Thigh' + suffix, 13], [knee, 'Shin' + suffix, 17], [ankle, 'Foot' + suffix, 8]],
        { side, segments: 12 },
      );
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
  detailCharacter(id, profile, (name,point,n,[x,y])=>{
    const joint=names.indexOf(name);
    if(joint<0)throw Error(id+' needs '+name);
    const index=position.length/3;
    position.push(ox+point.x*scale,oy+(foot+point.y)*scale,oz+point.z*scale);
    normal.push(n.x,n.y,n.z);
    uv.push(x/672,y/378);
    bones.push(joint,0,0,0);weights.push(1,0,0,0);
    return index;
  },(...face)=>indices.push(...face),lod);
  const attributes = { POSITION: position, NORMAL: normal, TEXCOORD_0: uv, JOINTS_0: bones, WEIGHTS_0: weights };
  for (const [key, values] of Object.entries(attributes)) {
    const attr = p.getAttribute(key);
    attr.setNormalized(false).setArray(key === 'JOINTS_0' ? new Uint8Array(values) : new Float32Array(values));
  }
  p.getIndices().setArray(new Uint16Array(indices));
  const mat = p.getMaterial();
  mat.setMetallicFactor(0).setRoughnessFactor(1).setNormalScale(0);
  const atlas = await sharp(image).resize(1024, 576).webp({ quality: 98, smartSubsample: true }).toBuffer();
  mat.getBaseColorTexture().setImage(atlas);
  for (const [tex, color] of [
    [mat.getNormalTexture(), '#8080ff'],
    [mat.getMetallicRoughnessTexture(), '#fff000'],
    [mat.getEmissiveTexture(), '#000000'],
  ]) {
    if (tex)
      tex.setImage(
        await sharp({ create: { width: 8, height: 8, channels: 3, background: color } })
          .webp({ lossless: true })
          .toBuffer(),
      );
  }
  mat.setEmissiveTexture(mat.getBaseColorTexture()).setEmissiveFactor([0.21, 0.21, 0.21]);
  mat.getExtension('KHR_materials_emissive_strength')?.setEmissiveStrength(1);
  node.setExtras({ ...node.getExtras(), raj_source: 'turnaround-loft', raj_provenance: image });
  bakeCombatClips(doc, skin, id);
  await io.write(path, doc);
  console.log(path, indices.length / 3);
}
for (const [id, profile] of Object.entries(profiles)) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(id)) continue;
  for (const level of id === 'demon_scout' ? [0, 1, 2] : [0]) await rebuild(id, profile, level);
}
const portraits = {
  raj: [24, 89, 21, 228],
  mahi: [12, 26, 32, 323],
  bhasma: [25, 82, 5, 253],
  kaka: [26, 93, 127, 211],
  makad_singh: [27, 46, 176, 294],
  naga: [21, 79, 89, 221],
  mayur: [22, 123, 122, 163],
  avasta: [23, 107, 66, 190],
};
fs.mkdirSync('public/assets/portraits', { recursive: true });
for (const [id, [sheet, left, top, width]] of Object.entries(portraits)) {
  await sharp(pack + '/references/amerime_2d_turnarounds/input_file_' + sheet + '.png')
    .extract({ left, top, width, height: width })
    .resize(144, 144)
    .webp({ quality: 92 })
    .toFile('public/assets/portraits/' + id + '.webp');
}
