// Overlay film fittings in bind space. Never resample the original skin or texture.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, SphereGeometry, TorusGeometry, Color, Vector3, CatmullRomCurve3, TubeGeometry } from 'three';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
});
const gold = 0xffbc36, amber = 0xb85914, jade = 0x27efb0;
for (const id of ['raj','kaka','bhasma','mahi','naga','makad_singh','mayur','avasta','kaalicharan','asudhama','zohak','vizukama','demon_scout','demon_scout_lod1','demon_scout_lod2']) {
  const path = 'public/assets/models/characters/' + id + '.glb';
  if(process.argv.length>2 && !process.argv.slice(2).includes(id.replace(/_lod[12]$/, ''))) continue;
  const doc = await io.read(path);
  if(doc.getRoot().listMaterials().some(m=>m.getName().startsWith('Film_')))
    throw Error('Already fitted. Run node scripts/build-v8-roster.mjs instead.');
  const root = doc.getRoot(), skin = root.listSkins()[0];
  if (id.startsWith('demon_scout')) {
    await io.write(path,doc);
    continue;
  }
  const attr = (type, data) => doc.createAccessor().setBuffer(root.listBuffers()[0]).setType(type).setArray(new Float32Array(data));
  const material = doc.createMaterial('Film_' + id).setMetallicFactor(0.46).setRoughnessFactor(0.29);
  if (id === 'bhasma') material.setExtension('KHR_materials_unlit', doc.createExtension(KHRMaterialsUnlit).createUnlit());
  let texcoords = [], xyz = [], normals = [], colors = [], indices = [];
  function add(geo, color) {
    const g = geo;
    const offset = xyz.length / 3;
    for (const index of g.index.array) indices.push(offset + index);
    const p = g.attributes.position;
    xyz.push(...p.array);
    texcoords.push(...g.attributes.uv.array);
    // SphereGeometry duplicates its poles at the UV seam. Recomputing the
    // normals leaves two unused pole vertices with a zero-length normal.
    const normal=g.attributes.normal;
    for (let i=0;i<p.count;i++) {
      const n=new Vector3().fromBufferAttribute(normal,i);
      if (!n.lengthSq()) n.set(0,i<p.count/2?1:-1,0);
      normals.push(...n.normalize().toArray());
    }
    for (let i = 0; i < p.count; i++) {
      const c = typeof color === 'function' ? color(p.getY(i)) : color;
      colors.push(...new Color(c).toArray());
    }
  }
  function oval(x,y,z,w,h,d,c,angle=0) {
    add(new SphereGeometry(1,16,10).scale(w,h,d).rotateZ(angle).translate(x,y,z),c);
  }
  function rim(x,y,z,w,h,r,c,steps=24,angle=0) {
    add(new TorusGeometry(w,r,6,steps).scale(1,h/w,1).rotateZ(angle).translate(x,y,z),c);
  }
  function cord(points,r,c) {
    add(new TubeGeometry(new CatmullRomCurve3(points.map(p => new Vector3(...p))),12,r,6),c);
  }
  function mount(name,bone,x,y,z) {
    const joint = skin.listJoints().findIndex(j=>j.getName()===bone);
    if (joint < 0) throw Error(bone);
    const local = new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(joint,[]))
      .multiply(new Matrix4().makeTranslation(x,y,z));
    const prim = doc.createPrimitive().setMaterial(material)
      .setIndices(doc.createAccessor().setType('SCALAR').setBuffer(root.listBuffers()[0]).setArray(new Uint16Array(indices)))
      .setAttribute('POSITION',attr('VEC3',xyz)).setAttribute('NORMAL',attr('VEC3',normals))
      .setAttribute('TEXCOORD_0',attr('VEC2',texcoords))
      .setAttribute('COLOR_0',attr('VEC3',colors));
    const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
    skin.listJoints()[joint].addChild(doc.createNode(name+'_mount').setMatrix(local.elements).addChild(node));
    texcoords=[]; xyz=[]; normals=[]; colors=[]; indices=[];
    return node;
  }
  if (id === 'asudhama') {
    for (let i=-7;i<=7;i++) {
      const x=.019*i, y=.15*(i/7)**2;
      oval(x,y,-y*.22,.017,.019,.017, i%4 ? 0x3b1b18 : 0x954828);
    }
    mount('Rudraksha','Chest',.092,.405,.246);
  }
  if (id === 'kaalicharan') {
    rim(0,0,0,.081,.081,.011,0x762030);
    oval(0,0,0,.066,.066,.041,0xff193a);
    oval(-.014,.021,.038,.014,.008,.005,0xff9369);
    const orb=mount('Court_orb','Chest',0,.495,.247);
    const clip=root.listAnimations().find(a=>a.getName()==='Special');
    const sampler=doc.createAnimationSampler().setInput(attr('SCALAR',[0,.22,.41,.66,.98]))
      .setOutput(attr('VEC3',[1,1,1,.8,.8,.8,1.45,1.45,1.45,1.35,1.35,1.35,1,1,1]));
    clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setSampler(sampler).setTargetNode(orb).setTargetPath('scale'));
  }
  if (id === 'mayur') {
    for (let i=-2;i<=2;i++) {
      const x=i*.028, y=.107-.014*Math.abs(i);
      cord([[0,0,0],[x*.5,y*.56,-.017],[x,y,-.04]],.004,0x198e98);
      oval(x,y,-.04,.015,.026,.009,0x48c57d,-i*.22);
      oval(x,y,-.032,.009,.016,.004,0x142583,-i*.22);
    }
    mount('Crest','Head',0,.804,.166);
  }
  if (id === 'avasta') {
    for(const s of [-1,1]) for(let i=0;i<3;i++)
      oval(s*(.061+i*.026),.013*i,0,.045,.012,.012,gold,s*.41);
    rim(0,0,.01,.043,.043,.008,gold,5,Math.PI/2);
    oval(0,0,.012,.033,.033,.015,0x48daff);
    mount('Winged_yantra','Hips',0,.012,.144);
  }
  if (id === 'zohak') {
    for (let i=-3;i<=3;i++)
      oval(i*.04,.017*Math.abs(i),-.008*Math.abs(i),.021,.033,.01,i%2?gold:0x2556a4,i*.15);
    mount('Nimti_collar','Chest',-.014,.473,.181);
  }
  if (id === 'vizukama') {
    for (const s of [-1,1]) {
      cord([[s*.02,0,0],[s*.095,.032,-.004],[s*.17,.068,-.022]],.009,0x948653);
    }
    rim(0,0,.011,.038,.038,.008,0x8d8050,6);
    oval(0,0,.015,.029,.029,.012,0xa51c39);
    mount('Mantle_clasp','Chest',0,.43,.262);
  }
  if (id === 'raj') {
    oval(0,0,0,.064,.048,.018,0x354055);
    rim(0,0,.013,.051,.044,.008,gold,5,Math.PI/2);
    oval(0,0,.018,.032,.032,.009,amber);
    rim(0,0,.023,.025,.025,.004,gold);
    oval(0,0,.023,.019,.019,.009,jade);
    mount('Yantra','Hips',0,.009,.062);
  }
  if (id === 'kaka') {
    for (const s of [-1,1]) {
      const x = s*.098;
      oval(x,0,0,.083,.054,.028,0x111325,s*.21);
      rim(x,0,.008,.083,.054,.009,gold,26,s*.21);
      oval(x-.023,.018,.026,.023,.005,.003,0x92bad0,.48);
      cord([[s*.175,.012,0],[s*.19,.022,-.09],[s*.162,-.01,-.23]],.007,gold);
    }
    cord([[-.024,.004,.01],[0,.017,.018],[.024,.004,.01]],.008,gold);
    mount('Sun_specs','Head',-.038,.833,.548);
    oval(0,0,0,.077,.077,.027,amber);
    rim(0,0,.018,.068,.068,.01,gold);
    rim(0,0,.027,.045,.045,.006,gold,5,Math.PI/2);
    oval(0,0,.03,.021,.021,.011,0xf44427);
    mount('Mala_seal','Chest',-.038,.22,.569);
  }
  function taper(x,y,z,w,h,lean,c) {
    const g=new SphereGeometry(1,9,10), p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
      const t=(1-p.getY(i))/2;
      p.setXYZ(i,x+lean*t*t+w*p.getX(i)*(1-t),y-t*h,z+.036*Math.sin(t*2)+.023*p.getZ(i)*(1-t));
    }
    g.computeVertexNormals();
    add(g,c);
  }
  if (id === 'mahi') {
    for (let layer=0;layer<2;layer++) for (let i=-5;i<=5;i++) {
      const x=i*.032, y=.019*Math.abs(i);
      taper(x,y+.055+layer*.047,-.01-.029*Math.abs(i/5)+layer*.016,.056,
        .175-.015*Math.abs(i)+.013*Math.cos(3*i),-.007*i,layer?0xf2c98e:0xaa6747);
    }
    mount('Mane','Chest',0,.334,.379);
  }
  if (id === 'naga') {
    for (const s of [-1,1]) {
      for (let i=0;i<3;i++) {
        taper(.05*s,.06-i*.048,0,.043,.105,s*(.1-i*.019),i%2?0x176945:0x429d54);
      }
      mount('Dorsal_fin_'+(s===1?'L':'R'),'Forearm.'+(s===1?'L':'R'),.423*s,.164,.396);
    }
  }
  if (id === 'makad_singh') {
    for (const s of [-1,1]) for (let i=0;i<3;i++) {
      const x=s*(.048+.061*i);
      cord([[x,.016,-.049],[x,.034,-.017],[x*.82,-.019,.004],[x*.56,-.049,-.012]],.014,0x232130);
      oval(x,.031,-.005,.013,.016,.009,0xffd65b);
    }
    mount('Carapace_ridges','Body',0,.544,.303);
  }
  if (id === 'bhasma') {
    for (const s of [-1,0,1]) {
      const size=s ? .064 : .127;
      for(let i=0;i<9;i++) {
        const a=i*2.4, radius=size*(i===0?0:.77), height=size*(1.18+.9*Math.cos(a)*Math.cos(a));
        const geo=new SphereGeometry(1,10,12), p=geo.attributes.position;
        for(let k=0;k<p.count;k++) {
          const t=(p.getY(k)+1)/2, w=size*(.51-.44*t);
          p.setXYZ(k, radius*Math.cos(a)+p.getX(k)*w+size*.25*Math.sin(t*6+a)*t,
            height*t-size*.4, radius*Math.sin(a)+p.getZ(k)*w);
        }
        geo.computeVertexNormals();
        add(geo,y=>y>height*.49?0xff6319:y>height*.18?0xffaf16:0xffde43);
      }
      const fire=mount(s?'FirePalm_'+(s===1?'L':'R'):'FlameCrown', s?'Hand.'+(s===1?'L':'R'):'Head',
        s*.365,s?-.152:.765,s?.065:.051);
      for(const clip of root.listAnimations()) {
        const duration=Math.max(...clip.listSamplers().map(v=>v.getInput().getMax([])[0]));
        const steps=Math.max(4,Math.round(duration*17)), times=[], scales=[];
        for(let j=0;j<=steps;j++) {
          const t=j/steps, pulse=Math.sin(2*Math.PI*t*Math.round(steps/4)+s);
          const burst=s && /Special|Attack|Counter/.test(clip.getName()) ? Math.sin(Math.PI*t)**4 : 0;
          times.push(t*duration);
          scales.push(1-pulse*.09+burst*.5, .96+pulse*.18+burst*.85,1+burst*.5);
        }
        const sampler=doc.createAnimationSampler().setInput(attr('SCALAR',times)).setOutput(attr('VEC3',scales));
        clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setSampler(sampler).setTargetNode(fire).setTargetPath('scale'));
      }
    }
  }
  await io.write(path,doc);
}
