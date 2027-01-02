import * as THREE from 'three/webgpu';
import type { BossId } from '../assets/manifest';
import type { AssetLoader } from '../engine/AssetLoader';

// Film 1 fairground and Film 5 crystal hall. Keep scenery outside the walkable arena.
export function filmLandmarks(assets: AssetLoader, parent: THREE.Group) {
  const paint = assets.trackGenerated(new THREE.MeshBasicMaterial({vertexColors:true, toneMapped:false}));
  function batch(parts: [THREE.BufferGeometry, number][]) {
    const xyz: number[] = [], colors: number[] = [];
    for (const [piece, hex] of parts) {
      const g = piece.index ? piece.toNonIndexed() : piece;
      xyz.push(...g.attributes.position.array);
      const c = new THREE.Color(hex);
      for (let i=0; i<g.attributes.position.count; i++) colors.push(c.r,c.g,c.b);
      g.dispose();
      if (piece !== g) piece.dispose();
    }
    const geo = assets.trackGenerated(new THREE.BufferGeometry());
    geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    return geo;
  }
  const fair = new THREE.Group();
  fair.name = 'Pali fairground';
  fair.position.set(-19,10,-27);
  fair.rotation.y = 0.46;
  parent.add(fair);
  const parts: [THREE.BufferGeometry, number][] = [
    [new THREE.TorusGeometry(8.3,0.14,5,60),0xba4531],
    [new THREE.TorusGeometry(7.7,0.09,5,60),0xffdb86],
    [new THREE.TorusGeometry(2.1,0.14,5,36),0xffab37],
    [new THREE.CylinderGeometry(1.08,1.08,1.1,12).rotateX(Math.PI/2),0xc1443a],
  ];
  for (let i=0;i<10;i++) parts.push([new THREE.BoxGeometry(.12,16.6,.15).rotateZ(i*Math.PI/10),0xf7b956]);
  const wheel = new THREE.Mesh(batch(parts),paint);
  fair.add(wheel);
  fair.add(new THREE.Mesh(batch([-1,1].map(s=>[
    new THREE.BoxGeometry(.44,11,.6).rotateZ(s*.32).translate(s*1.7,-5,.9),0x622e43,
  ])),paint));
  const cabins = new THREE.InstancedMesh(batch([
    [new THREE.CylinderGeometry(.87,.63,.78,8).translate(0,-.72,0),0xc73f40],
    [new THREE.CylinderGeometry(.66,.69,.65,8),0x224056],
    [new THREE.ConeGeometry(.95,.44,8).translate(0,.54,0),0xffc958],
    [new THREE.CylinderGeometry(.74,.74,.11,8).translate(0,-.31,0),0xffed9d],
  ]),paint,20);
  cabins.boundingSphere = new THREE.Sphere(new THREE.Vector3(),10);
  fair.add(cabins);
  const stone = assets.trackGenerated(new THREE.CylinderGeometry(.76,1,1,6,4,true));
  const pos = stone.attributes.position;
  for (let i=0;i<pos.count;i++) {
    if (pos.getY(i)>.49) pos.setXYZ(i,0,.5,0);

  }
  stone.computeVertexNormals();
  const shards = new THREE.InstancedMesh(stone,assets.trackGenerated(
    new THREE.MeshStandardMaterial({flatShading:true, roughness:.25, metalness:.27, emissive:0x082948}),
  ),72);
  shards.name = 'Crystal Astral';
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i=0;i<shards.count;i++) {
    const a = 2*Math.PI*i/shards.count;
    const h = 7+12*Math.pow(Math.cos(a*6),4)+Math.sin(23*a)*3;
    const r = 31 + Math.cos(a*23)*2;
    dummy.position.set(r*Math.cos(a),h/2-1,r*Math.sin(a));
    dummy.rotation.set(.16*Math.cos(a*7),a,.19*Math.sin(a*13));
    dummy.scale.set(2.6,h,2.55);
    dummy.updateMatrix();
    shards.setMatrixAt(i,dummy.matrix);
    shards.setColorAt(i,tint.setHex([0x16bbfd,0x2956e9,0x4bfaff,0x647bfd][i%4]));
  }
  shards.visible = false;
  parent.add(shards);
  const matrix = new THREE.Matrix4();
  return {
    update(time: number, boss?: BossId) {
      shards.visible = boss === 'zohak';
      fair.visible = !boss || boss === 'asudhama';
      if (!fair.visible) return;
      wheel.rotation.z = time*.092;
      for (let i=0;i<cabins.count;i++) {
        const a = Math.PI*i/10 + wheel.rotation.z;
        cabins.setMatrixAt(i,matrix.makeTranslation(8.3*Math.sin(-a),8.3*Math.cos(a),0));
      }
      cabins.instanceMatrix.needsUpdate = true;
    },
    dispose() { cabins.dispose(); shards.dispose(); },
  };
}
