import { Euler, Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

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
  function clip(name, frames) {
    const previous = doc
      .getRoot()
      .listAnimations()
      .find((a) => a.getName() === name);
    if (previous) {
      const attrs = new Set(previous.listSamplers().flatMap((s) => [s.getInput(), s.getOutput()]));
      for (const channel of previous.listChannels()) channel.dispose();
      for (const sampler of previous.listSamplers()) sampler.dispose();
      previous.dispose();
      for (const attr of attrs)
        if (attr.listParents().every((p) => p.propertyType === 'Root')) attr.dispose();
    }
    const anim = doc.createAnimation(name);
    const input = make(
      'SCALAR',
      frames.map(([t]) => t),
    );
    function add(node, path, values) {
      const output = make(path === 'rotation' ? 'VEC4' : 'VEC3', values);
      const sampler = doc
        .createAnimationSampler()
        .setInput(input)
        .setOutput(output)
        .setInterpolation('LINEAR');
      anim
        .addSampler(sampler)
        .addChannel(doc.createAnimationChannel().setSampler(sampler).setTargetNode(node).setTargetPath(path));
    }
    for (const node of joints) {
      const key = node.getName();
      if (!frames.some(([, pose]) => pose[key])) continue;
      const basis = new Quaternion()
        .setFromRotationMatrix(new Matrix4().fromArray(node.getWorldMatrix()))
        .normalize();
      const rest = new Quaternion().fromArray(node.getRotation());
      let last = rest;
      const rotations = [];
      for (const [, pose] of frames) {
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
      const height = new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(0, [])).invert()
        .elements[5];
      add(
        hips,
        'translation',
        frames.flatMap(([, pose]) =>
          new Vector3()
            .fromArray(hips.getTranslation())
            .addScaledVector(up, -pose.drop * Math.abs(height || 1))
            .toArray(),
        ),
      );
    }
  }
  // squat, forward pitch, twist, upper arm raise, elbow flexion, leading arm extension
  function stance(k, lean, yaw, lift, curl, strike = 0) {
    const pose = {};
    if (id === 'naga') {
      for (let i = 12; i <= 16; i++)
        pose['NagaSpine' + i] = [(lean - 0.18 * lift) / 5 + strike * 4, yaw / 5, 0];
      pose.Head = [lift * 0.16 - lean * 0.4, 0, 0];
      for (const s of [-1, 1]) {
        const side = s === 1 ? '.L' : '.R';
        const thrust = s === -1 ? strike : 0;
        pose['UpperArm' + side] = [-lift * (1 - thrust) - 77 * thrust, -s * 12, -s * 7];
        pose['Forearm' + side] = [-curl * (1 - thrust) - 28 * thrust - 35 * (strike - thrust), 0, -s * 10];
        pose['Hand' + side] = [10 - 18 * thrust, 0, 0];
      }
      pose.Jaw = [strike * 20, 0, 0];
      return pose;
    }
    if (id === 'makad_singh') {
      pose.Body = [lean * 0.27, yaw * 0.6, 0];
      for (const s of ['.L', '.R']) {
        const out = s === '.L' ? 1 : -1;
        const reach = s === '.R' ? strike : 0;
        pose['Leg1_Upper' + s] = [-lift * 0.82 - 23 * reach, 0, out * 8];
        pose['Leg1_Mid' + s] = [-curl * 0.86 * (1 - 0.44 * reach), 0, -out * 15];
        pose['Leg1_Lower' + s] = [12, 0, 0];
        pose['Leg2_Upper' + s] = [-lift * 0.48 - 18 * (strike - reach), 0, out * 13];
        pose['Leg2_Mid' + s] = [-curl * 0.65 - 15, 0, -out * 11];
        pose['Leg2_Lower' + s] = [curl * 0.17, 0, 0];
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
      pose['Shoulder' + side] = [-4 * lead, -s * 8 * lead, s * 4 * lead];
      pose['UpperArm' + side] = [
        -lift - (68 - lift) * lead - lean * 0.75,
        s * -12,
        -s * (lift > 20 ? 11 : 2),
      ];
      pose['Forearm' + side] = [-curl * (1 - lead) - lead * 35, 0, -s * 6];
      pose['Hand' + side] = [curl * 0.09, 0, 0];
      // Retract the off-hand towards the cheek, separate it from the striking silhouette.
      if (s === 1 && strike > 0) {
        pose['UpperArm.L'][0] += strike * (lift - 4);
        pose['Forearm.L'][0] -= strike * (142 - curl);
        pose['Forearm.L'][2] -= 14 * strike;
      }
      if (['avasta', 'vizukama', 'zohak'].includes(id) && s === -1) {
        // Lead with the hoop. Keep the shaft outboard of the shoulder.
        pose['UpperArm.R'] = [-lift * 0.52 - 43 * strike - lean, 0, -8];
        pose['Forearm.R'] = [-curl * 0.39 * (1 - strike), 0, 4];
        pose['Hand.R'] = [
          lift * 0.52 + curl * 0.39 * (1 - strike) + 64 * strike,
          0,
          4 + Math.max(0, lift) * 0.39,
        ];
      }
    }
    return pose;
  }
  const guard = stance(16, 10, 14, 52, 95);
  const ready = stance(6, 3, 0, 6, 14);
  clip('Attack1', [
    [0, stance(10, 5, 8, 28, 73)],
    [0.09, stance(22, 8, 29, 10, 110)],
    [0.18, stance(14, 15, -31, 31, 98, 1)],
    [0.245, stance(12, 13, -25, 34, 90, 0.85)],
    [0.39, stance(18, 7, 6, 33, 100, 0.16)],
    [0.52, ready],
  ]);
  clip('Special', [
    [0, ready],
    [0.14, stance(23, 15, 38, -12, 108)],
    [0.29, stance(28, 6, 20, 45, 103, 0.25)],
    [0.41, stance(17, -8, -37, 59, 85, 1)],
    [0.53, stance(14, -10, -27, 78, 62, 0.75)],
    [0.79, guard],
    [0.98, ready],
  ]);
  clip('Guard', [
    [0, guard],
    [0.65, stance(14, 8, 11, 55, 94)],
    [1.3, guard],
  ]);
  clip('Parry', [
    [0, guard],
    [0.06, stance(21, 4, -8, 65, 76)],
    [0.13, stance(12, -4, -23, 72, 46, 0.6)],
    [0.32, guard],
  ]);
  clip('Counter', [
    [0, guard],
    [0.052, stance(23, 14, 30, 34, 103)],
    [0.126, stance(13, 16, -26, 44, 84, 1)],
    [0.19, stance(11, 14, -28, 48, 83, 0.94)],
    [0.34, ready],
  ]);
  clip('Land', [
    [0, stance(9, 6, 0, 0, 10)],
    [0.065, stance(38, 32, 0, -12, 44)],
    [0.132, stance(26, 19, 0, 0, 35)],
    [0.26, ready],
  ]);
  const dash = stance(19, 36, 8, -37, 31);
  clip('Dash', [
    [0, dash],
    [0.14, stance(23, 43, 4, -44, 24)],
    [0.28, dash],
  ]);
  // Film 2 silhouettes. The gameplay clip player rescales these keys to the move duration.
  if (id === 'kaka') {
    const spread = (sweep, bend) => {
      const p = stance(15, 18, 0, 20, bend);
      for (const s of [-1, 1]) {
        const side = s === 1 ? '.L' : '.R';
        p['UpperArm' + side] = [-30, -s * 12, s * sweep];
        p['Forearm' + side] = [-bend, 0, -s * 10];
      }
      return p;
    };
    clip('Special', [
      [0, guard],
      [0.25, spread(68, 26)],
      [0.41, spread(46, 50)],
      [0.56, spread(-11, 66)],
      [0.98, ready],
    ]);
    const glide = (sweep) => ({
      ...spread(sweep, 12),
      drop: 0,
      Spine: [24, 0, 0],
      Chest: [15, 0, 0],
      Head: [-35, 0, 0],
      'Thigh.L': [24, 0, 7],
      'Thigh.R': [24, 0, -7],
    });
    clip('Fly', [
      [0, glide(50)],
      [0.21, glide(65)],
      [0.51, glide(32)],
      [0.86, glide(50)],
    ]);
  }
  if (id === 'mahi') {
    const slam = stance(41, 54, 0, 10, 15);
    const lift = stance(14, -12, 0, 130, 32);
    clip('Special', [
      [0, guard],
      [0.25, lift],
      [0.41, slam],
      [0.54, slam],
      [0.76, stance(30, 28, 0, 6, 21)],
      [0.98, ready],
    ]);
    clip('Attack1', [
      [0, ready],
      [0.09, stance(32, 14, 0, -26, 60)],
      [0.18, stance(22, 46, 0, -35, 42)],
      [0.29, stance(9, 17, 0, -19, 61)],
      [0.52, ready],
    ]);
  }
  if (id === 'bhasma') {
    const thrust = stance(12, 14, -20, 12, 56, 1);
    thrust['Hand.R'] = [-26, 0, 12];
    thrust['Forearm.L'] = [-48, 0, 0];
    clip('Attack1', [
      [0, ready],
      [0.09, stance(19, 6, 30, -10, 93)],
      [0.18, thrust],
      [0.27, thrust],
      [0.52, ready],
    ]);
    clip('Special', [
      [0, guard],
      [0.22, stance(29, 25, 0, 22, 115)],
      [0.41, stance(8, -9, 0, 101, 22)],
      [0.62, stance(15, 4, 0, 68, 18)],
      [0.98, ready],
    ]);
  }
  if (id === 'raj') {
    const pulse = stance(19, 9, -21, 39, 52);
    pulse['UpperArm.L'] = [15, 0, 14];
    pulse['UpperArm.R'] = [-48, -12, -17];
    clip('Special', [
      [0, ready],
      [0.24, stance(24, 23, 0, 2, 76)],
      [0.41, pulse],
      [0.59, pulse],
      [0.98, ready],
    ]);
  }
  if (id === 'naga') {
    const spit = stance(0, 28, 0, 15, 33);
    spit.Jaw = [27, 0, 0];
    spit.Head = [-20, 0, 0];
    clip('Attack1', [
      [0, ready],
      [0.1, stance(0, -14, 0, 26, 67)],
      [0.18, spit],
      [0.25, spit],
      [0.52, ready],
    ]);
    clip('Special', [
      [0, guard],
      [0.21, stance(0, 17, 39, 22, 112)],
      [0.41, stance(0, 26, -34, 52, 48)],
      [0.6, stance(0, 16, -14, 24, 96)],
      [0.98, ready],
    ]);
  }
  if (id === 'makad_singh') {
    const burst = stance(0, 22, 0, 68, 29);
    for (const s of [-1, 1]) {
      const side = s === 1 ? '.L' : '.R';
      burst['Leg1_Upper' + side] = [-50, 0, s * 19];
      burst['Leg2_Upper' + side] = [-20, 0, s * 22];
    }
    clip('Special', [
      [0, ready],
      [0.24, stance(0, 30, 0, 27, 105)],
      [0.41, burst],
      [0.58, burst],
      [0.98, ready],
    ]);
  }
  if (id === 'mayur') {
    function dance(phase, spread, turn) {
      const p = stance(13, 5, turn, 19, 52);
      for (let i = 1; i <= 9; i++) {
        const side = (i - 5) / 4;
        p['Fan_0' + i] = [
          -6 * spread,
          5 * Math.sin(i + phase),
          -side * spread * 14 + 6 * Math.sin(phase + i * 0.7),
        ];
      }
      p['UpperArm.L'] = [-20, 0, 34 + turn * 0.5];
      p['UpperArm.R'] = [-20, 0, -34 + turn * 0.5];
      return p;
    }
    clip('Special', [
      [0, ready],
      [0.14, dance(1, -0.8, 23)],
      [0.31, dance(3, 1, -24)],
      [0.44, dance(5, 0.9, 19)],
      [0.57, dance(7, 1, -16)],
      [0.73, dance(9, 0.6, 11)],
      [0.98, ready],
    ]);
  }
  if (id === 'avasta') {
    const focus = stance(16, 13, -22, 51, 65, 0.9);
    focus['UpperArm.R'] = [-69, 0, -6];
    focus['Forearm.R'] = [-22, 0, 0];
    focus['Hand.R'] = [25, 0, 0];
    focus['UpperArm.L'] = [-49, 24, 4];
    clip('Ultimate', [
      [0, guard],
      [0.19, stance(26, 7, 23, 26, 78, 0.3)],
      [0.32, focus],
      [0.82, focus],
      [1, ready],
    ]);
  }
  if (id === 'asudhama' || id === 'kaalicharan') {
    const cast = stance(12, -8, -15, 75, 49);
    cast['UpperArm.L'] = [-73, 0, 31];
    cast['UpperArm.R'] = [-73, 0, -31];
    cast.Head = [12, 0, 0];
    const charge = stance(22, 19, 15, 14, 92);
    clip('Special', [
      [0, ready],
      [0.21, charge],
      [0.41, cast],
      [0.66, cast],
      [0.98, ready],
    ]);
    if (id === 'kaalicharan')
      clip('Attack1', [
        [0, ready],
        [0.08, charge],
        [0.18, cast],
        [0.37, cast],
        [0.52, ready],
      ]);
  }
  if (id === 'vizukama' || id === 'zohak') {
    const cut = stance(19, 19, -32, 42, 77, 0.87);
    const high = stance(22, 6, 33, 57, 73, 0.4);
    high['UpperArm.R'] = [-117, 0, -24];
    high['Forearm.R'] = [-49, 0, 0];
    high['Hand.R'] = [103, 0, 4];
    cut['Hand.R'] = [id === 'zohak' ? -25 : 16, 0, 13];
    clip('Attack2', [
      [0, ready],
      [0.23, high],
      [0.42, cut],
      [0.58, cut],
      [0.84, ready],
    ]);
  }
  if (id === 'demon_scout') {
    clip('Attack1', [
      [0, stance(14, 17, 0, 26, 33)],
      [0.1, stance(24, 11, -27, 4, 94)],
      [0.18, stance(19, 24, 29, 44, 72, 0.7)],
      [0.32, stance(25, 23, 5, 18, 43)],
      [0.52, ready],
    ]);
  }
  // Arm poses are offsets from the existing A-pose. Keep the contact keys
  // in seconds so the gameplay rig can retime them with the entire clip.
  if (id === 'raj') {
    function draw(turn, pull, extend) {
      const p = stance(14 + pull * 8, 7, turn, 25, 78);
      p['Shoulder.R'] = [0, 12 * pull, 5];
      p['UpperArm.R'] = [-54 + pull * 32, 16, -45 * pull];
      p['Forearm.R'] = [-50 - 66 * pull, -25, -4 + 24 * pull];
      p['Hand.R'] = [8, -21, 12];
      p['UpperArm.L'] = [-45 - extend * 29, -16, -4];
      p['Forearm.L'] = [-64 + 48 * extend, 5, -8];
      p.Head = [-6, -turn * 0.86, -6 * pull];
      return p;
    }
    const release = draw(19, 0.12, 1);
    release['UpperArm.R'] = [13, 20, -49];
    release['Forearm.R'] = [-86, 0, 22];
    clip('Attack1', [
      [0, guard],
      [0.095, draw(36, 1, 0.78)],
      [0.15, draw(30, 0.87, 1)],
      [0.18, release],
      [0.23, draw(13, 0.24, 0.98)],
      [0.34, draw(5, 0.3, 0.48)],
      [0.52, ready],
    ]);
    clip('Attack2', [
      [0, guard],
      [0.14, draw(44, 1, 0.85)],
      [0.23, release],
      [0.31, draw(8, 0.61, 0.9)],
      [0.4, draw(-16, 0.12, 1)],
      [0.52, draw(-22, 0.29, 0.64)],
      [0.69, ready],
    ]);
  }
  if (id === 'mahi') {
    function rush(side) {
      const p = stance(25, 42, side * 10, -26, 54);
      p.Head = [-13, -side * 6, side * 4];
      for (const s of [-1, 1]) {
        const limb = s > 0 ? '.L' : '.R';
        p['Thigh' + limb] = [-21 + side * s * 32, 0, 5 * s];
        p['Shin' + limb] = [45 + side * s * 28, 0, 0];
        p['UpperArm' + limb] = [-6 - side * s * 34, 0, s * 9];
      }
      return p;
    }
    clip('Attack2', [
      [0, guard],
      [0.065, rush(0)],
      [0.15, rush(1)],
      [0.29, rush(-1)],
      [0.43, rush(1)],
      [0.57, rush(-1)],
      [0.65, stance(31, 23, -7, 23, 70)],
      [0.78, ready],
    ]);
  }
  if (id === 'kaka') {
    const rake = stance(21, 21, -38, 38, 82);
    rake['UpperArm.R'] = [-64, 37, -29];
    rake['Forearm.R'] = [-32, -18, 40];
    rake['UpperArm.L'] = [19, 10, 31];
    const flare = stance(14, 8, 41, 15, 44);
    flare['UpperArm.R'] = [-24, 0, -72];
    const fold = stance(23, 17, -46, 42, 69);
    fold['UpperArm.R'] = [-53, -24, 45];
    clip('Attack1', [
      [0, ready],
      [0.09, flare],
      [0.18, rake],
      [0.26, fold],
      [0.38, guard],
      [0.52, ready],
    ]);
    const dive = stance(22, 61, 0, -24, 12);
    dive.Head = [-51, 0, 0];
    dive['UpperArm.R'] = [26, 0, -28];
    dive['UpperArm.L'] = [26, 0, 28];
    clip('Attack2', [
      [0, guard],
      [0.13, flare],
      [0.23, dive],
      [0.37, dive],
      [0.46, stance(32, 29, 0, 21, 57)],
      [0.72, ready],
    ]);
  }
  if (id === 'makad_singh') {
    function web(turn, upper, lower) {
      const p = stance(0, 17, turn, 20, 73);
      p.Head = [-3, -turn * 0.39, 0];
      for (const s of [-1, 1]) {
        const side = s > 0 ? '.L' : '.R';
        const front = s < 0 ? upper : upper * 0.26;
        p['Leg1_Upper' + side] = [-22 - 57 * front, 10 * s, s * (45 - 38 * front)];
        p['Leg1_Mid' + side] = [-104 + 82 * front, 0, -s * 20];
        p['Leg1_Lower' + side] = [18 - 42 * front, 0, 9 * s];
        p['Leg2_Upper' + side] = [-10 - 23 * lower, 12 * s, s * (15 + 23 * lower)];
        p['Leg2_Mid' + side] = [-73 + 47 * lower, 0, 4 * s];
      }
      return p;
    }
    clip('Attack1', [
      [0, ready],
      [0.08, web(28, 0, 0.15)],
      [0.18, web(-23, 1, 0.35)],
      [0.25, web(-31, 0.91, 1)],
      [0.37, web(-4, 0.5, 0.8)],
      [0.52, ready],
    ]);
  }
  if (id === 'avasta') {
    function lash(yaw, reach, roll) {
      const p = stance(16, 9, yaw, 26, 85, 0.8);
      p['UpperArm.R'] = [-64 * reach, -14, -24];
      p['Forearm.R'] = [-75 + 51 * reach, 0, 14];
      p['Hand.R'] = [67 + 13 * reach + roll, 0, 8];
      p['UpperArm.L'] = [12, 0, 24];
      p['Forearm.L'] = [-73, 0, -25];
      return p;
    }
    clip('Attack1', [
      [0, ready],
      [0.08, lash(31, 0.21, 17)],
      [0.18, lash(-23, 1, -17)],
      [0.23, lash(-30, 0.94, -35)],
      [0.34, lash(-14, 0.56, -9)],
      [0.52, ready],
    ]);
    clip('Attack2', [
      [0, guard],
      [0.14, lash(52, 0.2, 46)],
      [0.24, lash(17, 0.83, -24)],
      [0.32, lash(-42, 1, -56)],
      [0.43, lash(-58, 0.77, -64)],
      [0.66, ready],
    ]);
  }
}
