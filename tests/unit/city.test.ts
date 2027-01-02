import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { createCityHorizon, skylineCuller } from '../../src/world/CityHorizon';
import { SpringArm, blocksView } from '../../src/engine/SpringArm';
import { PhysicsWorld } from '../../src/engine/PhysicsWorld';

it('keeps distant geometry bounded and updates colors only on lighting changes', () => {
  const { mesh, light } = createCityHorizon();
  const { position, color } = mesh.geometry.attributes;
  expect(position.count / 3).toBeLessThan(10000);
  expect(position.count).toBe(color.count);
  expect(position.array.every(Number.isFinite)).toBe(true);
  const sunset = color.array.slice();
  light('night', 'clear');
  expect(color.array.some((v, i) => v !== sunset[i])).toBe(true);
  const version = (color as THREE.BufferAttribute).version;
  light('night', 'clear');
  expect((color as THREE.BufferAttribute).version).toBe(version);
  light('day', 'monsoon');
  light('sunset', 'clear');
  expect(color.array.every((v, i) => v === sunset[i])).toBe(true);
});

it('culls static buildings and restores their original transforms after a turn', () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
  mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, 5));
  mesh.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 0, -5));
  const cull = skylineCuller(mesh);
  const camera = new THREE.PerspectiveCamera();
  for (const z of [-5, 5, -5]) {
    camera.lookAt(0, 0, z);
    camera.updateMatrixWorld();
    cull(new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)));
    expect(mesh.count).toBe(1);
    expect(mesh.instanceMatrix.array[14]).toBe(z);
  }
});

it('lets the camera extend through a destroyed obstacle', () => {
  const arm = new SpringArm(new THREE.PerspectiveCamera());
  const box = new THREE.Box3(new THREE.Vector3(-1, 0, 3), new THREE.Vector3(1, 5, 4));
  arm.setObstacles([box]);
  arm.update(1/60, new THREE.Vector3(), null);
  expect(arm.currentPosition.z).toBeLessThan(3);
  box.makeEmpty();
  arm.update(1/60, new THREE.Vector3(), null);
  expect(arm.currentPosition.z).toBeGreaterThan(5);
});

it('reuses fragment descriptions while fast debris collides with thin ground', async () => {
  const physics = await PhysicsWorld.create();
  try {
    physics.addStaticBox(0, -0.05, 0, 10, 0.05, 10);
    const desc = physics.createDebrisShape(new Float32Array([0,0.2,0, -0.2,-0.1,0.2, 0.2,-0.1,0.2, 0,-0.1,-0.2]), new THREE.Vector3(0.2,0.2,0.2));
    const bodies = [-1, 1].map(x => physics.createDebrisBody(x, 1, 0, new THREE.Quaternion(), desc));
    for (const b of bodies) b.setLinvel({x: 0, y: -110, z: 0}, true);
    for (let i = 0; i < 90; i++) physics.step();
    for (const b of bodies) {
      expect(b.translation().y).toBeGreaterThan(0);
      physics.removeBody(b);
    }
    expect(physics.world.bodies.len()).toBe(0);
  } finally {
    physics.dispose();
  }
});

it('cuts away the west pillar only when it blocks the view', () => {
  const column = new THREE.Vector3(-13.4, 0, 5.55);
  const target = new THREE.Vector3(-11.8, 1.78, 3.79);
  const camera = new THREE.Vector3(-11.8, 3.16, 9.42);
  expect(blocksView(column, 2.18, 4.2, camera, target)).toBe(true);
  expect(blocksView(column, 2.18, 4.2, camera.clone().setZ(-2), target)).toBe(false);
  expect(blocksView(column, 2.18, 4.2, camera, target.clone().setY(7))).toBe(false);
});

it('keeps the transformation camera outside a hero facing away from the lens', () => {
  const camera = new THREE.PerspectiveCamera(58);
  const arm = new SpringArm(camera);
  const feet = new THREE.Vector3(4, 0, -3);
  arm.stepFixed(feet);
  for (let frame = 0; frame <= 60; frame++) {
    arm.stepFixed(feet);
    arm.applyToCamera();
    arm.frameTransformation(feet, Math.PI, 1.4, frame / 60);
    expect(Math.hypot(camera.position.x - feet.x, camera.position.z - feet.z)).toBeGreaterThan(2.6);
  }
  expect(camera.position.distanceTo(arm.currentPosition)).toBeCloseTo(0);
  expect(camera.fov).toBeCloseTo(58);
});
