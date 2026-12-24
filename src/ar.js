// Camera AR using WebXR hit testing (Chrome on ARCore-capable Android).
import * as THREE from '../vendor/three.module.js';
import { dist, alignment, squareRoom, formatLength, formatArea, area } from './geometry.js';

export async function arSupported() {
  try {
    return Boolean(await navigator.xr?.isSessionSupported('immersive-ar'));
  } catch {
    return false;
  }
}

/**
 * mode 'scan': mark floor corners to create rooms (several per session keep
 *              their real positions relative to each other).
 * mode 'view': re-tap two saved corners (refs), then see the layout's walls
 *              and furniture at full size.
 */
export async function startAr({ mode, refs, layout, overlay, onRoom, onEnd }) {
  const session = await navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test', 'local-floor', 'dom-overlay'],
    domOverlay: { root: overlay },
  });

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();

  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff }));
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  const drawing = new THREE.Group(); // corners and walls being marked
  const world = new THREE.Group(); // finished rooms and furniture
  scene.add(drawing, world);

  const hint = overlay.querySelector('#ar-hint');
  const add = overlay.querySelector('#ar-add');
  const undo = overlay.querySelector('#ar-undo');
  const finish = overlay.querySelector('#ar-finish');
  const done = overlay.querySelector('#ar-done');
  const square = overlay.querySelector('#ar-square');
  square.parentElement.hidden = mode === 'view';
  finish.hidden = mode === 'view';
  undo.hidden = false;
  undo.textContent = mode === 'view' ? 'Redo corners' : 'Undo';
  add.hidden = false;

  let points = []; // plan coordinates (x, y = world x, z)
  let floorY = 0;
  let aligned = false;

  const vec = (p, up = 0) => new THREE.Vector3(p.x, floorY + up, p.y);

  function line(group, list, color, closed) {
    const geometry = new THREE.BufferGeometry().setFromPoints(list);
    const Type = closed ? THREE.LineLoop : THREE.Line;
    group.add(new Type(geometry, new THREE.LineBasicMaterial({ color })));
  }

  function walls(roomPoints, color) {
    line(world, roomPoints.map((p) => vec(p, 0.01)), color, true);
    line(world, roomPoints.map((p) => vec(p, 2.4)), color, true);
    for (const p of roomPoints) line(world, [vec(p), vec(p, 2.4)], color);
  }

  function redraw() {
    drawing.clear();
    for (const p of points) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.03),
        new THREE.MeshBasicMaterial({ color: 0x39d98a }));
      dot.position.copy(vec(p));
      drawing.add(dot);
    }
    if (points.length > 1) line(drawing, points.map((p) => vec(p, 0.01)), 0x39d98a);
  }

  function placedText() {
    const gap = Math.abs(dist(points[0], points[1]) - dist(refs[0], refs[1]));
    if (gap < 0.25) return 'Layout is in place. Walk around it.';
    return `Those corners are ${formatLength(gap, layout.units)} off the saved distance. ` +
      'Check you chose the right ones, or tap Redo corners.';
  }

  function status() {
    if (!reticle.visible) return 'Move your phone slowly and point it at the floor.';
    if (mode === 'view') {
      return `Aim at the spot for corner ${points.length + 1} on your plan, then tap Mark corner.`;
    }
    if (!points.length) return 'Aim the ring at a floor corner, then tap Mark corner.';
    const here = current();
    const live = formatLength(dist(points.at(-1), here), layout.units);
    return `${points.length} corner${points.length > 1 ? 's' : ''} · next wall ${live}`;
  }

  function current() {
    const m = reticle.matrix.elements;
    return { x: m[12], y: m[14] };
  }

  function showLayout(move) {
    for (const r of layout.rooms) walls(r.points.map(move.apply), r.planned ? 0xffaa32 : 0xffffff);
    for (const item of layout.items) {
      const at = move.apply(item);
      const box = new THREE.BoxGeometry(item.w, item.h, item.d);
      const group = new THREE.Group();
      group.add(
        new THREE.Mesh(box, new THREE.MeshBasicMaterial(
          { color: 0x39d98a, transparent: true, opacity: 0.3, depthWrite: false })),
        new THREE.LineSegments(new THREE.EdgesGeometry(box),
          new THREE.LineBasicMaterial({ color: 0x39d98a })));
      group.position.copy(vec(at, item.h / 2));
      group.rotation.y = -(item.angle + move.angle); // plan turns clockwise, three.js the other way
      world.add(group);
    }
  }

  add.onclick = () => {
    if (!reticle.visible || aligned) return;
    const p = current();
    if (points.length && dist(points.at(-1), p) < 0.1) return; // double tap
    if (!points.length) floorY = reticle.matrix.elements[13];
    points.push(p);
    redraw();
    if (mode === 'view' && points.length === 2) {
      aligned = true;
      add.hidden = true;
      showLayout(alignment(refs[0], refs[1], points[0], points[1]));
      drawing.clear();
    }
  };

  undo.onclick = () => {
    if (aligned) {
      aligned = false;
      add.hidden = false;
      world.clear();
      points = [];
    }
    points.pop();
    redraw();
  };

  finish.onclick = () => {
    if (points.length < 3) return;
    const squared = square.checked && squareRoom(points);
    const made = onRoom(squared || points, squared ? points : undefined);
    walls(squared || points, 0xffffff);
    hint.textContent = `Saved ${made.name}: ${formatArea(area(squared || points), layout.units)}`;
    holdHint = performance.now() + 3000;
    points = [];
    redraw();
  };

  done.onclick = () => session.end();

  // Taps on the overlay buttons must not also count as AR screen taps.
  const block = (e) => e.preventDefault();
  overlay.addEventListener('beforexrselect', block);

  let holdHint = 0;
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

  renderer.setAnimationLoop((time, frame) => {
    if (!frame) return;
    const results = frame.getHitTestResults(source);
    const pose = results[0]?.getPose(renderer.xr.getReferenceSpace());
    reticle.visible = Boolean(pose) && !aligned;
    if (pose) reticle.matrix.fromArray(pose.transform.matrix);
    if (time > holdHint) hint.textContent = aligned ? placedText() : status();
    finish.disabled = points.length < 3;
    undo.disabled = !points.length;
    renderer.render(scene, camera);
  });
}
