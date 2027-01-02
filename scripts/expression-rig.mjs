import { Matrix4, Quaternion, Euler } from 'three';

// Bind the controls in drawing axes so that wrist rest roll does not change curl direction.
export function expressionRig(doc, skin, names, id, world) {
  const inv = skin.getInverseBindMatrices();
  const rows = names.map((_, i) => inv.getElement(i, []));
  const tracks = [];
  const root = doc.getRoot();
  function control(name, parent, pivot, pose, path = 'rotation') {
    const index = names.indexOf(parent);
    if (index < 0 || names.includes(name)) throw Error(name + ' invalid parent or duplicate control');
    const frame = new Matrix4().makeTranslation(...world(...pivot));
    const joint = doc
      .createNode(name)
      .setMatrix(new Matrix4().fromArray(rows[index]).multiply(frame).elements);
    skin.listJoints()[index].addChild(joint);
    skin.addJoint(joint);
    rows.push(frame.invert().toArray());
    names.push(name);
    tracks.push({ joint, path, pose });
    return name;
  }
  function finger(hand, j, path) {
    if (id === 'demon_scout') return hand;
    const side = hand.slice(-2),
      s = side === '.L' ? 1 : -1;
    const digit = ['Index', 'Middle', 'Ring', 'Little', 'Thumb'][j];
    const grip = s < 0 && ['avasta', 'vizukama', 'zohak'].includes(id);
    const curl = ({ fist }) => (grip ? 0.84 : fist);
    const knuckle = control(digit + '1' + side, hand, path[1], (p) =>
      j === 4
        ? [0.46 * curl(p), s * 0.28 * curl(p), s * 0.12 * curl(p)]
        : [(j - 1.5) * 0.09 * (1 - curl(p)), 0, -s * (0.79 + j * 0.052) * curl(p)],
    );
    const tip = control(digit + '2' + side, knuckle, path[2], (p) =>
      j === 4 ? [0.41 * curl(p), 0, s * 0.29 * curl(p)] : [0, 0, -s * 0.7 * curl(p)],
    );
    const blend = (t) => Math.min(1, Math.max(0, t + 0.5));
    return (u) => (u < 1.5 ? [hand, knuckle, blend(u - 1)] : [knuckle, tip, blend(u - 2)]);
  }
  const offset = id === 'avasta' ? 13 : 0;
  if (['raj', 'avasta'].includes(id))
    for (const s of [-1, 1]) {
      const side = s > 0 ? '.L' : '.R';
      control('Lid' + side, 'Head', [s * 10, 74.6 + offset, 21], (p) => [1, 1 - 0.985 * p.blink, 1], 'scale');
      control('Brow' + side, 'Head', [s * 10, 68 + offset, 21], (p) => [0, 0, s * p.tension * 0.17]);
      control('Lip' + side, 'Head', [0, 90 + offset, 22], (p) => [0, 0, -s * p.tension * 0.26]);
    }
  function face(point) {
    const x = Math.abs(point.x),
      y = -point.y - offset,
      side = point.x > 0 ? '.L' : '.R';
    const band = (v, a, b, w) => Math.max(0, Math.min(1, 1 + (v - a) / w, 1 + (b - v) / w));
    const eye = band(x, 3.5, 15.6, 2.1);
    if (y >= 69) {
      const lid = eye * band(y, 70.5, 79.6, 2.3);
      if (lid > 0) return ['Head', 'Lid' + side, lid];
    } else if (y > 62) return ['Head', 'Brow' + side, eye * band(y, 65, 67, 2)];
    if (y > 85 && y < 95 && x < 10) return ['Head', 'Lip' + side, band(y, 89, 91, 3) * band(x, 1, 6, 4)];
    return 'Head';
  }
  function animate() {
    if (!tracks.length) return;
    inv.setArray(new Float32Array(rows.flat()));
    const attr = (type, data) =>
      doc.createAccessor().setType(type).setBuffer(root.listBuffers()[0]).setArray(new Float32Array(data));
    for (const clip of root.listAnimations()) {
      const duration = Math.max(...clip.listSamplers().map((s) => s.getInput().getMax([])[0]));
      const name = clip.getName();
      // Phase, grip, lid closure, brow and mouth tension.
      const rest = [0, 0.08, 0, 0];
      const keys =
        name === 'Idle'
          ? [
              rest,
              [0.39, 0.14, 0, -0.22],
              [0.435, 0.15, 1, -0.22],
              [0.45, 0.15, 1, -0.22],
              [0.51, 0.16, 0, -0.2],
              [1, ...rest.slice(1)],
            ]
          : name === 'Defeat'
            ? [rest, [0.4, 0, 1, 0.5], [1, 0, 1, 0]]
            : name === 'HitReact'
              ? [rest, [0.13, 0.3, 1, 1], [0.46, 0.12, 0.7, 0.8], [1, ...rest.slice(1)]]
              : /Attack|Counter|Special|Ultimate|Parry/.test(name)
                ? [
                    rest,
                    [0.18, 0.83, 0.17, 0.7],
                    [0.32, 1, 0.32, 1],
                    [0.58, 0.94, 0.21, 0.92],
                    [1, ...rest.slice(1)],
                  ]
                : name === 'Guard'
                  ? [
                      [0, 0.94, 0.18, 0.7],
                      [0.5, 0.86, 0.25, 0.85],
                      [1, 0.94, 0.18, 0.7],
                    ]
                  : [
                      [0, 0.24, 0, 0.12],
                      [0.5, name === 'Run' ? 0.6 : 0, 0.13, 0.4],
                      [1, 0.24, 0, 0.12],
                    ];
      const input = attr(
        'SCALAR',
        keys.map(([t]) => duration * t),
      );
      for (const { joint, path, pose } of tracks) {
        const values = keys.flatMap(([, fist, blink, tension]) => {
          const v = pose({ fist, blink, tension });
          return path === 'scale'
            ? v
            : new Quaternion()
                .fromArray(joint.getRotation())
                .multiply(new Quaternion().setFromEuler(new Euler(...v)))
                .normalize()
                .toArray();
        });
        const sampler = doc
          .createAnimationSampler()
          .setInput(input)
          .setOutput(attr(path === 'scale' ? 'VEC3' : 'VEC4', values));
        clip
          .addSampler(sampler)
          .addChannel(
            doc.createAnimationChannel().setSampler(sampler).setTargetNode(joint).setTargetPath(path),
          );
      }
    }
  }
  return { finger, face, animate };
}
