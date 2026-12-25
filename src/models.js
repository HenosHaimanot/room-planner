// 3D furniture. models/models.json maps a kind of item to the .glb file(s) for it,
// so your own Blender exports can be dropped in. Fronts face +Z (Blender's -Y).
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const cache = new Map();
let list = null;

/** Wraps a model so it is 1 × 1 × 1, centred, with its base at height 0. */
function unit(object) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  object.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));
  const scaler = new THREE.Group();
  scaler.scale.set(1 / size.x, 1 / size.y, 1 / size.z);
  scaler.add(object);
  return scaler;
}

async function build(kind) {
  list ??= fetch('models/models.json').then((r) => r.json());
  const files = [(await list)[kind] ?? []].flat();
  const scenes = await Promise.all(files.map((f) => loader.loadAsync(`models/${f}`)));
  if (!scenes.length) return null;
  if (scenes.length === 1) return unit(scenes[0].scene);
  // Two files are stacked: a stand (lower 40%) with something on it.
  const [base, top] = scenes.map((s) => unit(s.scene));
  const lower = new THREE.Group(), upper = new THREE.Group();
  lower.scale.y = 0.4;
  upper.scale.set(0.9, 0.6, 0.3);
  upper.position.y = 0.4;
  lower.add(base);
  upper.add(top);
  return new THREE.Group().add(lower, upper);
}

/** A copy of the model for a kind of item, sized 1 × 1 × 1, or null if there is none. */
export async function loadModel(kind) {
  if (!cache.has(kind)) cache.set(kind, build(kind).catch(() => null));
  return (await cache.get(kind))?.clone() ?? null;
}
