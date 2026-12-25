// The on-screen 3D view: drag to turn, pinch to zoom, two fingers to slide.
import * as THREE from '../vendor/three.module.js';
import { OrbitControls } from '../vendor/controls/OrbitControls.js';
import { buildDollhouse } from './dollhouse.js';
import { addLights } from './items3d.js';

export function openViewer(layout, overlay) {
  const $ = (id) => overlay.querySelector(`#${id}`);
  overlay.hidden = false;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  $('viewer-canvas').replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fc0d8);
  addLights(scene);
  const house = buildDollhouse(layout);
  scene.add(house.group);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI / 2 - 0.05; // stay above the floor
  const radius = Math.hypot(house.size.x, house.size.z) / 2;
  controls.minDistance = 2;
  controls.maxDistance = radius * 8;

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = $('viewer-canvas');
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    return Math.min(1, w / h);
  };
  // Far enough back for the whole home to fit a tall phone screen.
  const distance = (radius / Math.tan(Math.PI / 8)) / Math.max(resize(), 0.6);
  const look = (tilt) => {
    camera.position.set(0, distance * Math.cos(tilt), distance * Math.sin(tilt));
    controls.target.set(0, 0, 0);
    controls.update();
  };
  look(0.7);
  window.addEventListener('resize', resize);

  $('viewer-walls').textContent = 'Walls: cutaway';
  $('viewer-walls').onclick = (e) => { e.target.textContent = house.nextWalls(); };
  $('viewer-top').onclick = () => look(0.001);
  $('viewer-reset').onclick = () => look(0.7);

  renderer.setAnimationLoop(() => {
    controls.update();
    house.update(camera.position);
    renderer.render(scene, camera);
  });

  return function close() {
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', resize);
    controls.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    overlay.hidden = true;
  };
}
