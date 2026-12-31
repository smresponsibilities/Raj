export interface DisposableResource {
  dispose(): void;
  isBufferGeometry?: boolean;
  isTexture?: boolean;
  isMaterial?: boolean;
}

export interface RegistryStats {
  geometries: number;
  textures: number;
  materials: number;
  total: number;
}

/**
 * Tracks every GPU-backed resource created by the engine so teardown is
 * explicit and VRAM counts stay auditable (used by the 20-swap VRAM gate).
 */
export class DisposalRegistry {
  private readonly geometries = new Set<DisposableResource>();
  private readonly textures = new Set<DisposableResource>();
  private readonly materials = new Set<DisposableResource>();
  private readonly others = new Set<DisposableResource>();

  track<T extends DisposableResource>(resource: T): T {
    if (resource.isBufferGeometry) this.geometries.add(resource);
    else if (resource.isTexture) this.textures.add(resource);
    else if (resource.isMaterial) this.materials.add(resource);
    else this.others.add(resource);
    return resource;
  }

  untrack(resource: DisposableResource): void {
    this.geometries.delete(resource);
    this.textures.delete(resource);
    this.materials.delete(resource);
    this.others.delete(resource);
  }

  stats(): RegistryStats {
    return {
      geometries: this.geometries.size,
      textures: this.textures.size,
      materials: this.materials.size,
      total: this.geometries.size + this.textures.size + this.materials.size + this.others.size,
    };
  }

  disposeAll(): void {
    for (const set of [this.geometries, this.textures, this.materials, this.others]) {
      for (const resource of set) {
        try {
          resource.dispose();
        } catch (err) {
          console.warn('[DisposalRegistry] dispose failed', err);
        }
      }
      set.clear();
    }
  }
}
