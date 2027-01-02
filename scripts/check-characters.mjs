// Khronos cannot inspect meshopt payloads directly. Check both the shipped
// container and an uncompressed in-memory copy, including animation accessors.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import validator from 'gltf-validator';
import fs from 'node:fs';
import sharp from 'sharp';
import path from 'node:path';
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const dir = process.env.MODEL_DIR || 'public/assets/models/characters';
const files = process.argv.slice(2).map((id) => id + '.glb');
if (!files.length) files.push(...fs.readdirSync(dir).filter((f) => f.endsWith('.glb')));
if (!files.length) throw Error('No GLBs in ' + dir);
for (const file of files) {
  const failures = [];
  async function validate(bytes, stage) {
    const { issues } = await validator.validateBytes(bytes, { maxIssues: 0 });
    const problems = issues.messages.filter((m) => m.severity < 2);
    if (problems.length)
      failures.push(
        stage +
          ' ' +
          problems.length +
          ' issues: ' +
          [...new Set(problems.map((m) => m.code))].join(', ') +
          ' — ' +
          problems[0].message,
      );
  }
  try {
    const bytes = fs.readFileSync(path.join(dir, file));
    await validate(bytes, 'container');
    const doc = await io.readBinary(bytes),
      root = doc.getRoot();
    root
      .listExtensionsUsed()
      .find((e) => e.extensionName === 'EXT_meshopt_compression')
      ?.dispose();
    await validate(await io.writeBinary(doc), 'decoded');
    if (!root.listSkins().length || !root.listMeshes().length) failures.push('missing mesh or skin');
    for (const mat of root.listMaterials()) {
      const orm = mat.getMetallicRoughnessTexture(),
        normal = mat.getNormalTexture();
      if (normal && mat.getNormalScale() === 0) failures.push('disabled normal map');
      if (mat.getEmissiveTexture() && mat.getEmissiveTexture() === mat.getBaseColorTexture())
        failures.push('albedo reused as emission');
      for (const [tex, channels, label] of [
        [orm, [1, 2], 'roughness and metal'],
        [normal, [0, 1], 'normal'],
      ]) {
        if (!tex) continue;
        const stats = await sharp(tex.getImage()).stats();
        if (channels.every((c) => stats.channels[c].max === stats.channels[c].min))
          failures.push('constant ' + label + ' map');
      }
    }
  } catch (e) {
    failures.push(e.message);
  }
  console.log(file, failures.length ? failures.join(' | ') : 'PASS');
  if (failures.length) process.exitCode = 1;
}
