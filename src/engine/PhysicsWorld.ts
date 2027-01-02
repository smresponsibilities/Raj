import RAPIER from '@dimforge/rapier3d-compat';
import { FIXED_STEP } from './MathUtil';

export interface CharacterBodyHandle {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  controller: RAPIER.KinematicCharacterController;
}

export interface BodyPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale?: number;
}

/**
 * Rapier3D wrapper with a fixed 1/60s timestep. Owns the kinematic character
 * controller, static city colliders, dynamic debris bodies and safe capsule
 * rebuilds used when the Mystical Belt swaps avatars.
 */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly gravity = -24;
  private disposed = false;

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: this.gravity, z: 0 });
    this.world.timestep = FIXED_STEP;
  }

  static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    return new PhysicsWorld();
  }

  static get api(): typeof RAPIER {
    return RAPIER;
  }

  step(): void {
    if (this.disposed) return;
    this.world.timestep = FIXED_STEP;
    this.world.step();
  }

  addStaticBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(Math.max(0.05, hx), Math.max(0.05, hy), Math.max(0.05, hz))
      .setTranslation(x, y, z)
      .setFriction(0.92)
      .setRestitution(0.02);
    if (yaw !== 0) {
      const half = yaw * 0.5;
      desc.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) });
    }
    return this.world.createCollider(desc);
  }

  addStaticCylinder(x: number, y: number, z: number, radius: number, halfHeight: number): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cylinder(Math.max(0.05, halfHeight), Math.max(0.05, radius))
      .setTranslation(x, y, z)
      .setFriction(0.9);
    return this.world.createCollider(desc);
  }

  removeCollider(collider: RAPIER.Collider | null): void {
    if (this.disposed || !collider) return;
    this.world.removeCollider(collider, true);
  }

  createCharacterBody(x: number, centerY: number, z: number, radius: number, halfHeight: number): CharacterBodyHandle {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, centerY, z),
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(halfHeight, radius).setFriction(0.0).setRestitution(0.0),
      body,
    );
    const controller = this.world.createCharacterController(0.02);
    controller.enableAutostep(0.4, 0.22, true);
    controller.enableSnapToGround(0.35);
    controller.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((36 * Math.PI) / 180);
    controller.setApplyImpulsesToDynamicBodies(true);
    controller.setCharacterMass(80);
    return { body, collider, controller };
  }

  /**
   * Rebuilds the character capsule in place (avatar swap / Makad Singh form
   * toggle) without scaling physics nodes: the old collider is removed, a new
   * capsule is created on the same kinematic body, and the body is re-seated so
   * the feet stay at `footY`.
   */
  rebuildCapsule(
    handle: CharacterBodyHandle,
    footX: number,
    footY: number,
    footZ: number,
    radius: number,
    halfHeight: number,
  ): RAPIER.Collider {
    this.world.removeCollider(handle.collider, true);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(halfHeight, radius).setFriction(0.0).setRestitution(0.0),
      handle.body,
    );
    const centerY = footY + halfHeight + radius;
    handle.body.setTranslation({ x: footX, y: centerY, z: footZ }, true);
    handle.body.setNextKinematicTranslation({ x: footX, y: centerY, z: footZ });
    return collider;
  }

  createDynamicBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0): RAPIER.RigidBody {
    const half = yaw * 0.5;
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) })
      .setLinearDamping(0.15)
      .setAngularDamping(0.4);
    const body = this.world.createRigidBody(bodyDesc);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz).setDensity(1.4).setFriction(0.85).setRestitution(0.08),
      body,
    );
    return body;
  }

  createDebrisShape(
    hullPoints: Float32Array,
    fallbackHalf: { x: number; y: number; z: number },
  ): RAPIER.ColliderDesc {
    const hull = RAPIER.ColliderDesc.convexHull(hullPoints);
    const desc = hull ?? RAPIER.ColliderDesc.cuboid(fallbackHalf.x, fallbackHalf.y, fallbackHalf.z);
    desc.setDensity(2.2).setFriction(0.82).setRestitution(0.12);
    return desc;
  }

  createDebrisBody(
    x: number,
    y: number,
    z: number,
    quat: { x: number; y: number; z: number; w: number },
    desc: RAPIER.ColliderDesc,
  ): RAPIER.RigidBody {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation(quat)
        .setLinearDamping(0.1)
        .setAngularDamping(0.3)
        .setCcdEnabled(true)
        .setCanSleep(true),
    );
    this.world.createCollider(desc, body);
    return body;
  }

  removeBody(body: RAPIER.RigidBody): void {
    if (this.disposed) return;
    this.world.removeRigidBody(body);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.world.free();
  }
}
