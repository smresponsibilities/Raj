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
      for (const attr of attrs) if (attr.listParents().every((p) => p.propertyType === 'Root')) attr.dispose();
    }
    const anim = doc.createAnimation(name);
    const input = make(
      'SCALAR',
      frames.map(([t]) => t),
    );
    function add(node, path, values) {
      const output = make(path === 'rotation' ? 'VEC4' : 'VEC3', values);
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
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
      const height = new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(0, [])).invert().elements[5];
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
      for (let i = 12; i <= 16; i++) pose['NagaSpine' + i] = [(lean - 0.18 * lift) / 5 + strike * 4, yaw / 5, 0];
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
      pose['UpperArm' + side] = [-lift - (68 - lift) * lead - lean * 0.75, s * -12, -s * (lift > 20 ? 11 : 2)];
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
        pose['Hand.R'] = [lift * 0.52 + curl * 0.39 * (1 - strike) + 64 * strike, 0, 4 + Math.max(0, lift) * 0.39];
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
      for (const s of [-1,1]) {
        const side = s === 1 ? '.L' : '.R';
        p['UpperArm'+side] = [-30, -s*12, s*sweep];
        p['Forearm'+side] = [-bend, 0, -s*10];
      }
      return p;
    };
    clip('Special', [[0,guard],[.25,spread(68,26)],[.41,spread(46,50)],[.56,spread(-11,66)],[.98,ready]]);
    const glide = (sweep) => ({
      ...spread(sweep,12), drop:0, Spine:[24,0,0], Chest:[15,0,0], Head:[-35,0,0],
      'Thigh.L':[24,0,7], 'Thigh.R':[24,0,-7],
    });
    clip('Fly', [[0,glide(50)],[.21,glide(65)],[.51,glide(32)],[.86,glide(50)]]);
  }
  if (id === 'mahi') {
    const slam = stance(41, 54, 0, 10, 15);
    const lift = stance(14,-12,0,130,32);
    clip('Special', [[0,guard],[.25,lift],[.41,slam],[.54,slam],[.76,stance(30,28,0,6,21)],[.98,ready]]);
    clip('Attack1', [[0,ready],[.09,stance(32,14,0,-26,60)],[.18,stance(22,46,0,-35,42)],
      [.29,stance(9,17,0,-19,61)],[.52,ready]]);
  }
  if (id === 'bhasma') {
    const thrust = stance(12, 14, -20, 12, 56, 1);
    thrust['Hand.R'] = [-26, 0, 12];
    thrust['Forearm.L'] = [-48, 0, 0];
    clip('Attack1', [[0,ready],[.09,stance(19,6,30,-10,93)],[.18,thrust],[.27,thrust],[.52,ready]]);
    clip('Special', [[0,guard],[.22,stance(29,25,0,22,115)],[.41,stance(8,-9,0,101,22)],
      [.62,stance(15,4,0,68,18)],[.98,ready]]);
  }
  if (id === 'raj') {
    const pulse = stance(19,9,-21,39,52);
    pulse['UpperArm.L'] = [15,0,14];
    pulse['UpperArm.R'] = [-48,-12,-17];
    clip('Special', [[0,ready],[.24,stance(24,23,0,2,76)],[.41,pulse],[.59,pulse],[.98,ready]]);
  }
  if (id === 'naga') {
    const spit = stance(0,28,0,15,33);
    spit.Jaw = [27,0,0];
    spit.Head = [-20,0,0];
    clip('Attack1', [[0,ready],[.1,stance(0,-14,0,26,67)],[.18,spit],[.25,spit],[.52,ready]]);
    clip('Special', [[0,guard],[.21,stance(0,17,39,22,112)],[.41,stance(0,26,-34,52,48)],
      [.6,stance(0,16,-14,24,96)],[.98,ready]]);
  }
  if (id === 'makad_singh') {
    const burst = stance(0,22,0,68,29);
    for (const s of [-1,1]) {
      const side = s === 1 ? '.L' : '.R';
      burst['Leg1_Upper'+side] = [-50,0,s*19];
      burst['Leg2_Upper'+side] = [-20,0,s*22];
    }
    clip('Special', [[0,ready],[.24,stance(0,30,0,27,105)],[.41,burst],[.58,burst],[.98,ready]]);
  }
  if (id === 'mayur') {
    function dance(phase, spread, turn) {
      const p = stance(13, 5, turn, 19, 52);
      for (let i = 1; i <= 9; i++) {
        const side = (i - 5) / 4;
        p['Fan_0'+i] = [-6*spread, 5*Math.sin(i + phase), -side*spread*14+6*Math.sin(phase+i*.7)];
      }
      p['UpperArm.L'] = [-20, 0, 34+turn*.5];
      p['UpperArm.R'] = [-20, 0, -34+turn*.5];
      return p;
    }
    clip('Special', [[0,ready],[.14,dance(1,-.8,23)],[.31,dance(3,1,-24)],
      [.44,dance(5,.9,19)],[.57,dance(7,1,-16)],[.73,dance(9,.6,11)],[.98,ready]]);
  }
  if (id === 'avasta') {
    const focus = stance(16,13,-22,51,65,.9);
    focus['UpperArm.R'] = [-69,0,-6];
    focus['Forearm.R'] = [-22,0,0];
    focus['Hand.R'] = [25,0,0];
    focus['UpperArm.L'] = [-49,24,4];
    clip('Ultimate', [[0,guard],[.19,stance(26,7,23,26,78,.3)],[.32,focus],[.82,focus],[1,ready]]);
  }
  if (id === 'asudhama' || id === 'kaalicharan') {
    const cast = stance(12,-8,-15,75,49);
    cast['UpperArm.L'] = [-73,0,31];
    cast['UpperArm.R'] = [-73,0,-31];
    cast.Head = [12,0,0];
    const charge = stance(22,19,15,14,92);
    clip('Special', [[0,ready],[.21,charge],[.41,cast],[.66,cast],[.98,ready]]);
    if (id === 'kaalicharan') clip('Attack1', [[0,ready],[.08,charge],[.18,cast],[.37,cast],[.52,ready]]);
  }
  if (id === 'vizukama' || id === 'zohak') {
    const cut = stance(19,19,-32,42,77,.87);
    const high = stance(22,6,33,57,73,.4);
    high['UpperArm.R'] = [-117,0,-24];
    high['Forearm.R'] = [-49,0,0];
    high['Hand.R'] = [103,0,4];
    cut['Hand.R'] = [id === 'zohak' ? -25 : 16,0,13];
    clip('Attack2', [[0,ready],[.23,high],[.42,cut],[.58,cut],[.84,ready]]);
  }
  if (id === 'demon_scout') {
    clip('Attack1', [[0,stance(14,17,0,26,33)],[.1,stance(24,11,-27,4,94)],
      [.18,stance(19,24,29,44,72,.7)],[.32,stance(25,23,5,18,43)],[.52,ready]]);
  }
}
