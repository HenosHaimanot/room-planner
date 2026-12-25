// A scale model of the layout, stood on a real table (or floor) with the camera.
import * as THREE from '../vendor/three.module.js';
import { buildDollhouse } from './dollhouse.js';
import { addLights } from './items3d.js';
import { formatLength } from './geometry.js';

export async function startTabletop({ layout, overlay, onEnd }) {
  const session = await navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test', 'dom-overlay'],
    domOverlay: { root: overlay },
  });
  const $ = (id) => overlay.querySelector(`#${id}`);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  addLights(scene);

  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.04, 0.055, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff }));
  reticle.matrixAutoUpdate = false;
  const house = buildDollhouse(layout);
  house.group.visible = false;
  scene.add(reticle, house.group);
  const longest = Math.max(house.size.x, house.size.z);

  // Slider 0…1 runs from 1:100 to life size; start with the model about 60 cm long.
  const size = $('table-size');
  size.value = Math.log10((Math.min(1, 0.6 / longest)) * 100) / 2;
  const resize = () => {
    const scale = 0.01 * 100 ** +size.value;
    house.group.scale.setScalar(scale);
    $('table-scale').textContent =
      `1:${Math.round(1 / scale)} · ${formatLength(longest * scale, layout.units)} long`;
  };
  size.oninput = resize;
  resize();
  const turn = $('table-turn');
  turn.value = 0;
  turn.oninput = () => { house.group.rotation.y = (+turn.value * Math.PI) / 180; };

  $('table-place').onclick = () => {
    if (house.group.visible) house.group.visible = false; // move: aim again
    else if (reticle.visible) {
      house.group.position.setFromMatrixPosition(reticle.matrix);
      house.group.visible = true;
    }
  };
  $('table-walls').textContent = 'Walls: cutaway';
  $('table-walls').onclick = (e) => { e.target.textContent = house.nextWalls(); };
  $('table-done').onclick = () => session.end();

  const block = (e) => e.preventDefault();
  overlay.addEventListener('beforexrselect', block);
  let source = null;
  session.addEventListener('end', () => {
    renderer.setAnimationLoop(null);
    renderer.dispose();
    overlay.removeEventListener('beforexrselect', block);
    overlay.hidden = true;
    onEnd();
  });

  overlay.hidden = false;
  try {
    await renderer.xr.setSession(session);
    const viewer = await session.requestReferenceSpace('viewer');
    source = await session.requestHitTestSource({ space: viewer });
  } catch (error) {
    await session.end();
    throw error;
  }

  const eye = new THREE.Vector3();
  renderer.setAnimationLoop((time, frame) => {
    if (!frame) return;
    const space = renderer.xr.getReferenceSpace();
    const pose = frame.getViewerPose(space);
    const placed = house.group.visible;
    // Any level surface will do: table, counter or floor.
    const hit = !placed && frame.getHitTestResults(source)
      .map((r) => r.getPose(space)?.transform.matrix).find((m) => m && m[5] > 0.9);
    reticle.visible = Boolean(hit);
    if (hit) reticle.matrix.fromArray(hit);
    if (pose) {
      house.group.updateMatrixWorld();
      house.update(eye.set(...['x', 'y', 'z'].map((k) => pose.transform.position[k])));
    }
    $('table-place').textContent = placed ? 'Move' : 'Place here';
    $('table-place').disabled = !placed && !hit;
    $('table-hint').textContent = placed ? 'Walk around it. Use the sliders to resize and turn.'
      : hit ? 'Tap Place here to set the model down.'
        : 'Aim at a table and move your phone slowly.';
    renderer.render(scene, camera);
  });
}
