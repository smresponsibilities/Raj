import { Euler, Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

const TAU = Math.PI * 2;

function addRot(pose, bone, x, y, z) {
  const cur = pose[bone];
  if (!cur) pose[bone] = [x, y, z];
  else pose[bone] = [cur[0] + x, cur[1] + y, cur[2] + z];
}

/**
 * Secondary appendage motion for the JS-baked combat clips.
 *
 * The Blender library keys every rig bone (anim_lib.bake_clip + _decorate), but
 * these clips only pose the limbs they need. Without this pass, capes, tails,
 * peacock fans, cobra hoods, wings, shoulder serpents, secondary arms, spider
 * legs and the lower serpent spine freeze at their rest transform during Guard,
 * Parry, Counter, Land and Dash. Magnitudes mirror anim_lib._decorate so the
 * combat clips move in the same language as the rest of the library.
 */
function addSecondaryPose(pose, joints, phase, energy) {
  for (const node of joints) {
    const name = node.getName();
    let m;
    if ((m = /^Cape(\d)\.?([LCR])$/.exec(name))) {
      const seg = Number(m[1]);
      const off = m[2] === 'L' ? 0.9 : m[2] === 'R' ? -0.9 : 0;
      addRot(
        pose,
        name,
        energy * (3.0 * Math.sin(phase - seg * 0.7 + off) + 1.5 * energy),
        energy * 2.2 * Math.sin(phase - seg * 0.5 + off * 0.7),
        0,
      );
    } else if ((m = /^Tail(\d)$/.exec(name))) {
      const i = Number(m[1]);
      addRot(
        pose,
        name,
        energy * 2.5 * Math.sin(phase * 0.7 - i * 0.45),
        0,
        energy * 8.5 * Math.sin(phase - i * 0.58),
      );
    } else if ((m = /^Fan_?(\d+)$/.exec(name))) {
      const idx = Number(m[1]);
      const a = (idx - 5) / 4;
      addRot(
        pose,
        name,
        energy * (3.0 * Math.sin(phase + idx * 0.35) + 1.8),
        energy * 2.4 * a * Math.sin(phase + 0.4),
        0,
      );
    } else if ((m = /^Hood\.?([LR])$/.exec(name))) {
      const spread = energy * (0.35 + 0.15 * Math.sin(phase * 2.0));
      const sgn = m[1] === 'L' ? 1 : -1;
      addRot(pose, name, -3.0 * spread, -9.0 * spread * sgn, 2.0 * spread * sgn);
    } else if ((m = /^Wing(\d)\.?([LR])$/.exec(name))) {
      const sgn = m[2] === 'L' ? 1 : -1;
      addRot(pose, name, 2.0 * energy, sgn * energy * (2.2 + 1.6 * Math.sin(phase - Number(m[1]) * 0.55)), 0);
    } else if ((m = /^Serpent([AB])(\d)$/.exec(name))) {
      const i = Number(m[2]);
      const off = m[1] === 'A' ? 0 : 1.9;
      addRot(
        pose,
        name,
        energy * 2.2 * Math.sin(phase * 0.8 - i * 0.4 + off),
        energy * 4.0 * Math.sin(phase * 0.9 - i * 0.5 + off),
        energy * 6.0 * Math.sin(phase - i * 0.6 + off),
      );
    } else if ((m = /^Arm2_(Upper|Fore|Hand)\.?([LR])$/.exec(name))) {
      const k = m[1] === 'Upper' ? 0 : m[1] === 'Fore' ? 0.5 : 1;
      const sgn = m[2] === 'L' ? 1 : -1;
      addRot(
        pose,
        name,
        energy * 3.0 * Math.sin(phase * 0.8 - k + sgn),
        energy * sgn * 3.5 * Math.sin(phase - k * 0.6),
        energy * sgn * 5.0 * Math.sin(phase - k * 0.7 + sgn * 0.5),
      );
    } else if ((m = /^Leg([1-4])_(Upper|Mid|Lower)\.?([LR])$/.exec(name))) {
      const legIndex = Number(m[1]);
      const part = m[2] === 'Upper' ? 0 : m[2] === 'Mid' ? 1 : 2;
      const sgn = m[3] === 'L' ? 1 : -1;
      const pair = legIndex % 2 === 1 === (m[3] === 'L') ? 0 : Math.PI;
      const lp = phase + pair + (legIndex - 1) * 0.1;
      const swing = energy * 4.5 * Math.cos(lp);
      const lift = energy * 3.5 * Math.max(0, Math.sin(lp));
      const k = part === 0 ? 0.85 : part === 1 ? 0.35 : 0.55;
      addRot(pose, name, 0, -sgn * lift * k, -sgn * swing * k);
    } else if ((m = /^Abdomen([123])$/.exec(name))) {
      const i = Number(m[1]);
      addRot(
        pose,
        name,
        energy * 1.8 * Math.sin(phase * 1.4 + i * 0.5),
        0,
        energy * 2.2 * Math.sin(phase - i * 0.4),
      );
    } else if (name === 'Spinneret') {
      addRot(pose, name, energy * 3.0 * Math.sin(phase + 1.0), 0, 0);
    } else if ((m = /^Mandible\.?([LR])$/.exec(name))) {
      const open = energy * (3.5 + 3.0 * Math.max(0, Math.sin(phase * 2.0)));
      addRot(pose, name, 0, 0, m[1] === 'L' ? open : -open);
    } else if ((m = /^NagaSpine(\d\d)$/.exec(name))) {
      const i = Number(m[1]);
      if (i <= 11) {
        addRot(
          pose,
          name,
          energy * 1.4 * Math.sin(phase * 0.75 - i * 0.42),
          0,
          energy * 2.4 * Math.sin(phase - i * 0.58),
        );
      }
    } else if (name === 'Neck') {
      addRot(pose, name, energy * 1.2 * Math.sin(phase + 0.3), energy * 1.0 * Math.sin(phase * 0.8), 0);
    }
  }
}

// Pose angles are offsets in bind-space axes. Convert each to the joint's local
// basis before baking, so different bone rolls don't twist elbows or wrists.
export function bakeCombatClips(doc, skin, id) {
  const buffer = doc.getRoot().listBuffers()[0];
  const joints = skin.listJoints();
  const animal = id === 'naga' || id === 'makad_singh';
  const heavy = ['mahi', 'kaka', 'demon_scout', 'asudhama'].includes(id);
  const angle = Math.PI / 180;
  const make = (type, values) =>
    doc.createAccessor().setBuffer(buffer).setType(type).setArray(new Float32Array(values));
  function clip(name, frames, { loop = false, effort = 1 } = {}) {
    const anim = doc.createAnimation(name);
    const input = make(
      'SCALAR',
      frames.map(([t]) => t),
    );
    const duration = frames[frames.length - 1][0] || 1;
    // Clone poses and layer cloth / tail / feather follow-through on each key.
    const posed = frames.map(([t, rawPose]) => {
      const pose = { ...rawPose };
      addSecondaryPose(pose, joints, TAU * (t / duration) * (loop ? 1 : 0.75) + 0.4, effort);
      return [t, pose];
    });
    function add(node, path, values) {
      const output = make(path === 'rotation' ? 'VEC4' : 'VEC3', values);
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
      anim
        .addSampler(sampler)
        .addChannel(doc.createAnimationChannel().setSampler(sampler).setTargetNode(node).setTargetPath(path));
    }
    // Every joint is keyed on every frame so cross-fades between these clips and
    // the Blender library never leave a limb or appendage frozen mid-pose.
    for (const node of joints) {
      const key = node.getName();
      const basis = new Quaternion()
        .setFromRotationMatrix(new Matrix4().fromArray(node.getWorldMatrix()))
        .normalize();
      const rest = new Quaternion().fromArray(node.getRotation());
      let last = rest;
      const rotations = [];
      for (const [, pose] of posed) {
        const [x, y, z] = pose[key] ?? [0, 0, 0];
        const local = basis
          .clone()
          .invert()
          .multiply(new Quaternion().setFromEuler(new Euler(x * angle, y * angle, z * angle, 'YXZ')))
          .multiply(basis);
        const q = rest.clone().multiply(local).normalize();
        if (last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        rotations.push(...q.toArray());
        last = q;
      }
      add(node, 'rotation', rotations);
    }
    if (!animal) {
      const hips = joints.find((j) => j.getName() === 'Hips');
      const up = new Vector3(0, 1, 0).applyMatrix3(
        new Matrix3().setFromMatrix4(new Matrix4().fromArray(hips.getParentNode().getWorldMatrix()).invert()),
      );
      const height = new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(0, [])).invert().elements[5];
      add(
        hips,
        'translation',
        posed.flatMap(([, pose]) =>
          new Vector3()
            .fromArray(hips.getTranslation())
            .addScaledVector(up, -(pose.drop || 0) * Math.abs(height || 1))
            .toArray(),
        ),
      );
    }
  }
  // squat, forward pitch, twist, upper arm raise, elbow flexion, leading arm extension
  function stance(k, lean, yaw, lift, curl, strike = 0) {
    const pose = {};
    if (id === 'naga') {
      for (let i = 12; i <= 16; i++) pose['NagaSpine' + i] = [(lean - 0.18 * lift) / 5 + strike * 4, yaw / 5, 0];
      pose.Head = [lift * 0.16 - lean * 0.4, 0, 0];
      pose.Jaw = [strike * 20, 0, 0];
      return pose;
    }
    if (id === 'makad_singh') {
      pose.Body = [lean * 0.27, yaw * 0.6, 0];
      for (const s of ['.L', '.R']) {
        pose['Leg1_Upper' + s] = [-lift * 0.52, 0, 0];
        pose['Leg1_Mid' + s] = [-curl * 0.38, 0, 0];
        pose['Leg2_Upper' + s] = [-lift * 0.36 + strike * 18, 0, 0];
      }
      return pose;
    }
    const bend = heavy ? k * 0.85 : k;
    pose.drop = 0.82 * (1 - Math.cos(bend * angle));
    pose.Spine = [lean * 0.6, yaw * 0.42, 0];
    pose.Chest = [lean * 0.4, yaw * 0.58, 0];
    pose.Head = [-lean * 0.72, -yaw * 0.72, 0];
    for (const s of [-1, 1]) {
      const side = s === 1 ? '.L' : '.R';
      const lead = s === -1 ? strike : 0;
      pose['Thigh' + side] = [-bend, 0, s * 3];
      pose['Shin' + side] = [2 * bend, 0, 0];
      pose['Foot' + side] = [-bend, 0, -s * 3];
      pose['UpperArm' + side] = [-lift - (91 - lift) * lead - lean * 0.75, s * -9, -s * (lift > 20 ? 13 : 2)];
      pose['Forearm' + side] = [-curl * (1 - lead) - lead * 5, 0, -s * 6];
      pose['Hand' + side] = [curl * 0.09, 0, 0];
    }
    return pose;
  }
  const guard = stance(16, 10, 14, 52, 95);
  const ready = stance(6, 3, 0, 6, 14);

  // Guard: breathing hold with a small weight shift so the stance never reads
  // as a frozen pose while the player holds the block.
  clip(
    'Guard',
    [
      [0, guard],
      [0.34, stance(15, 9, 12, 54, 95)],
      [0.65, stance(13, 8, 10, 56, 94)],
      [0.98, stance(15, 9, 12, 54, 95)],
      [1.3, guard],
    ],
    { loop: true, effort: 0.55 },
  );

  // Parry: short coil, fast deflecting sweep past centre, follow-through, settle.
  clip(
    'Parry',
    [
      [0, guard],
      [0.05, stance(19, 15, 24, 58, 90)],
      [0.11, stance(11, 2, -16, 70, 48, 0.62)],
      [0.18, stance(10, -3, -26, 74, 42, 0.72)],
      [0.26, stance(14, 8, 8, 56, 88)],
      [0.32, guard],
    ],
    { effort: 0.95 },
  );

  // Counter: coiled riposte — wind-up, 1-frame-feel contact snap, follow-through
  // overshoot past the target line, then a clean return to ready.
  clip(
    'Counter',
    [
      [0, guard],
      [0.06, stance(22, 15, 32, 32, 106)],
      [0.122, stance(14, 16, -26, 45, 82, 1)],
      [0.18, stance(12, 15, -34, 50, 76, 0.95)],
      [0.26, stance(9, 8, -12, 34, 58, 0.4)],
      [0.34, ready],
    ],
    { effort: 1.1 },
  );

  // Land: reach, deep absorb, rebound, recover. Cloth and tails overshoot the
  // squash because the secondary layer runs a lagging swing through the clip.
  clip(
    'Land',
    [
      [0, stance(8, 4, 0, 8, 10)],
      [0.055, stance(40, 34, 0, -14, 46)],
      [0.12, stance(24, 17, 0, 2, 32)],
      [0.19, stance(12, 7, 0, 6, 20)],
      [0.26, ready],
    ],
    { effort: 1.0 },
  );

  // Dash: looping stride — streamed-back arms and cloth, forward weight shift.
  const dash = stance(19, 36, 8, -37, 31);
  clip(
    'Dash',
    [
      [0, dash],
      [0.08, stance(23, 44, 4, -46, 24)],
      [0.2, stance(21, 40, 6, -42, 26)],
      [0.28, dash],
    ],
    { loop: true, effort: 1.0 },
  );
}
