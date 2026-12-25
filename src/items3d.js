// The 3D shape of one item, standing at the origin on height 0, front towards +Z.
import * as THREE from '../vendor/three.module.js';
import { kindOf } from './furniture.js';
import { loadModel } from './models.js';

/** solid: opaque colours for the model views; otherwise see-through for life-size AR. */
export function itemObject(item, solid = false) {
  const kind = kindOf(item);
  const group = new THREE.Group();
  const block = (w, h, d, color, opacity, x = 0, y = h / 2, z = 0) => {
    const shape = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(shape, new THREE.MeshLambertMaterial(
      { color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }));
    mesh.position.set(x, y, z);
    group.add(mesh);
    if (opacity === 1) return;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shape),
      new THREE.LineBasicMaterial({ color }));
    edges.position.copy(mesh.position);
    group.add(edges);
  };
  const { w, d, h } = item;
  if (kind === 'opening') return group; // a gap in a wall: nothing to show
  if (kind === 'stairs') { // bottom step at the front, climbing towards the back
    const steps = Math.max(2, Math.round(h / 0.2));
    for (let i = 0; i < steps; i++) {
      block(w, ((i + 1) * h) / steps, d / steps, i % 2 ? 0xa9744f : 0xbd8a63, solid ? 1 : 0.45,
        0, ((i + 1) * h) / steps / 2, d / 2 - ((i + 0.5) * d) / steps);
    }
  } else if (kind === 'wall') {
    block(w, h, d, item.name === 'New wall' ? 0xffaa32 : 0xdddddd, 0.45);
  } else if (kind === 'door' || kind === 'window') {
    block(w, h, d, 0x4da3ff, 0.3);
  } else if (kind === 'tub') { // the model set has no bathtub
    const rim = 0.08;
    block(w, 0.1, d, 0xf2f2f2, 1);
    for (const side of [-1, 1]) {
      block(rim, h, d, 0xf2f2f2, 1, (side * (w - rim)) / 2);
      block(w - rim * 2, h, rim, 0xf2f2f2, 1, 0, h / 2, (side * (d - rim)) / 2);
    }
  } else {
    loadModel(kind).then((model) => {
      if (!model) return block(w, h, d, solid ? 0x9a9a9a : 0x39d98a, solid ? 1 : 0.3);
      const sized = new THREE.Group();
      sized.scale.set(w, h, d);
      sized.add(model);
      group.add(sized);
    });
  }
  return group;
}

export function addLights(scene) {
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(1, 3, 2);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2), sun);
}
