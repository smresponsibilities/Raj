import * as THREE from 'three/webgpu';
import { Rng } from '../engine/MathUtil';
import type { LightingMode } from '../engine/RendererSetup';
import type { WeatherMode } from './WeatherRules';

// Distant ridges, stone, cornices, shade, recessed windows, lamps and copper.
const palettes = {
  day:     [0x909db7, 0x687897, 0xd49870, 0xffdfad, 0xa66d58, 0x573d47, 0x885849, 0x609890],
  sunset:  [0xbb8190, 0x85596e, 0xc47258, 0xffc177, 0x804459, 0x4b3047, 0xffce78, 0x557779],
  night:   [0x293652, 0x192440, 0x374468, 0x657399, 0x212944, 0x14192b, 0xffbc59, 0x345574],
  eclipse: [0x673f65, 0x422c50, 0x73445a, 0xbd7763, 0x422541, 0x241529, 0xff924a, 0x48385e],
};
type Point = [number, number, number];

export function createCityHorizon() {
  const rng = new Rng(9718);
  const positions: number[] = [], swatches: number[] = [], shades: number[] = [];
  function face(a: Point, b: Point, c: Point, d: Point, color: number, shade = 1) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) {
      swatches.push(color);
      shades.push(shade);
    }
  }
  const tau = Math.PI * 2;
  for (const layer of [0, 1]) {
    const radius = layer ? 98 : 145;
    const peaks = Array.from({length: 24}, () => rng.range(0.1, 1));
    const ridge = Array.from({length: 144}, (_, i): Point => {
      const j = Math.floor(i / 6);
      const height = THREE.MathUtils.lerp(peaks[j], peaks[(j + 1) % peaks.length], i % 6 / 6);
      const angle = tau * i / 144;
      return [radius * Math.sin(angle), radius * (0.12 + height * 0.18 - layer * 0.07) + rng.range(-2, 2), radius * Math.cos(angle)];
    });
    ridge.forEach((a, i) => {
      const b = ridge[(i + 1) % ridge.length];
      face(a, b, [b[0], -3, b[2]], [a[0], -3, a[2]], layer, rng.range(0.89, 1));
    });
  }

  for (let i = 0; i < 62; i++) {
    const angle = tau * i / 62;
    const radius = rng.range(48, 68);
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const point = (x: number, y: number, z: number): Point =>
      [sin * (radius + z) + cos * x, y, cos * (radius + z) - sin * x];
    const width = rng.range(2.5, 4.7), h = rng.range(5, 13);
    // Only inward-facing facades and returns are visible from the arena.
    function ledge(w: number, y: number, top: number, depth: number, color: number) {
      face(point(-w,y,depth),point(w,y,depth),point(w,top,depth),point(-w,top,depth),color);
      for (const x of [-w,w]) {
        face(point(x,y,depth),point(x,top,depth),point(x,top,5),point(x,y,5),color,0.65);
      }
    }
    ledge(width, -1, h, 0, i % 3 ? 2 : 4);
    ledge(width + 0.24, h - 0.45, h, -0.28, 3);
    ledge(width - 0.2, h, h + 0.5, 0.15, 2);
    for (const y of [h - 3, h - 5.6]) {
      for (let x = -1.5; x <= 1.5; x++) {
        const center = x * width * 0.47;
        const color = rng.range(0,1) < 0.39 ? 6 : 5;
        const a = point(center - 0.39,y + 1.15,-0.05), b = point(center + 0.39,y + 1.15,-0.05);
        face(point(center - 0.39,y,-0.05),point(center + 0.39,y,-0.05),b,a,color);
        face(a,b,point(center + 0.12,y + 1.5,-0.05),point(center - 0.12,y + 1.5,-0.05),color);
      }
    }
    if (i % 3 !== 1) continue;
    const top = h + rng.range(2, 7);
    ledge(1.64, h, top, 0.5, 2);
    ledge(2, top - 0.28, top, 0.14, 3);
    // Octagonal chhatri drum, bulb dome and finial.
    const profile = [[1.45,0],[1.45,1.4],[1.86,1.5],[1.5,1.72],[1.62,2.42],[1.2,3.17],[0.19,3.98],[0.05,5]];
    for (let j = 0; j < 8; j++) {
      const ring = (k: number, [r,y]: number[]) => point(r * Math.cos(k*tau/8), top+y, 2+r*Math.sin(k*tau/8));
      for (let k = 1; k < profile.length; k++) {
        const lo = profile[k-1], hi = profile[k];
        face(ring(j,lo),ring(j+1,lo),ring(j+1,hi),ring(j,hi),
          k === 1 ? 5 : k < 4 || k === 7 ? 3 : i % 2 ? 7 : 2, 0.78 + 0.22*Math.cos(j*tau/8 + angle));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const colors = new THREE.BufferAttribute(new Float32Array(positions.length), 3);
  geometry.setAttribute('color', colors);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
  mesh.name = 'old_city_horizon';
  let last = '';
  function light(mode: LightingMode, weather: WeatherMode) {
    const key = mode + weather;
    if (key === last) return;
    last = key;
    const palette = palettes[weather === 'eclipse' ? weather : mode].map(hex => new THREE.Color(hex));
    for (let i = 0; i < swatches.length; i++) {
      const c = palette[swatches[i]];
      const s = shades[i] * (weather === 'monsoon' && swatches[i] !== 6 ? 0.55 : 1);
      colors.setXYZ(i, c.r*s, c.g*s, c.b*s);
    }
    colors.needsUpdate = true;
  }
  light('sunset', 'clear');
  return { mesh, light };
}

// Static batches in world coordinates. Compact only when visibility changes.
export function skylineCuller(mesh: THREE.InstancedMesh) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const instances = Array.from({ length: mesh.count }, (_, i) => {
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(i, matrix);
    return { matrix, box: mesh.geometry.boundingBox!.clone().applyMatrix4(matrix), visible: true };
  });
  return (frustum: THREE.Frustum) => {
    let changed = false;
    for (const instance of instances) {
      const visible = frustum.intersectsBox(instance.box);
      if (visible !== instance.visible) changed = true;
      instance.visible = visible;
    }
    if (!changed) return;
    mesh.count = 0;
    for (const instance of instances) if (instance.visible) mesh.setMatrixAt(mesh.count++, instance.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  };
}
