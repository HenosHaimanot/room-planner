// Camera AR using WebXR hit testing (Chrome on ARCore-capable Android).
import * as THREE from '../vendor/three.module.js';
import { dist, alignment, squareRoom, floorPoint, formatLength, formatArea, area } from './geometry.js';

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
  const refloor = overlay.querySelector('#ar-floor');
  const square = overlay.querySelector('#ar-square');
  square.parentElement.hidden = mode === 'view';
  finish.hidden = mode === 'view';
  undo.hidden = false;
  undo.textContent = mode === 'view' ? 'Redo corners' : 'Undo';
  add.hidden = false;

  let points = []; // plan coordinates (x, y = world x, z)
  let rays = []; // line of sight for each point, so it can move to a corrected floor
  let floorY = null; // unknown until the user sets it on open floor
  let lastFloorY = null;
  let sight = null; // where the camera is looking now
  let cameraY = 0;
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
    if (floorY === null) return;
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
    if (floorY === null) {
      return reticle.visible
        ? 'Ring flat on open carpet, not furniture? Tap Set floor.'
        : 'Aim at open floor a few steps away and move your phone slowly.';
    }
    if (!reticle.visible) return 'Tilt your phone down towards the floor.';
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

  function setFloor() {
    floorY = reticle.matrix.elements[13];
    if (lastFloorY !== null) world.position.y += floorY - lastFloorY;
    lastFloorY = floorY;
    points = rays.map((ray, i) => floorPoint(ray, floorY) || points[i]);
    redraw();
    hint.textContent = `Floor set, ${formatLength(cameraY - floorY, layout.units)} below your phone.`;
    holdHint = performance.now() + 2500;
  }

  add.onclick = () => {
    if (!reticle.visible || aligned) return;
    if (floorY === null) return setFloor();
    const p = current();
    if (points.length && dist(points.at(-1), p) < 0.1) return; // double tap
    points.push(p);
    rays.push(sight);
    holdHint = 0;
    redraw();
    if (mode === 'view' && points.length === 2) {
      aligned = true;
      add.hidden = true;
      showLayout(alignment(refs[0], refs[1], points[0], points[1]));
      drawing.clear();
    }
  };

  refloor.onclick = () => {
    floorY = null;
    holdHint = 0;
    redraw();
  };

  undo.onclick = () => {
    if (aligned) {
      aligned = false;
      add.hidden = false;
      world.clear();
      world.position.y = 0;
      points = [];
      rays = [];
    }
    points.pop();
    rays.pop();
    redraw();
  };

  finish.onclick = () => {
    if (points.length < 3) return;
    const squared = square.checked && squareRoom(points);
    const made = onRoom(squared || points, squared ? points : undefined);
    const before = world.children.length;
    walls(squared || points, 0xffffff);
    for (const shape of world.children.slice(before)) shape.position.y -= world.position.y;
    hint.textContent = `Saved ${made.name}: ${formatArea(area(squared || points), layout.units)}`;
    holdHint = performance.now() + 3000;
    points = [];
    rays = [];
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
    const space = renderer.xr.getReferenceSpace();
    const viewer = frame.getViewerPose(space)?.transform.matrix;
    if (viewer) {
      cameraY = viewer[13];
      sight = { origin: { x: viewer[12], y: viewer[13], z: viewer[14] },
        dir: { x: -viewer[8], y: -viewer[9], z: -viewer[10] } };
    }
    if (floorY === null) {
      // Only level surfaces well below the phone can be the floor.
      const found = frame.getHitTestResults(source)
        .map((result) => result.getPose(space)?.transform.matrix)
        .find((m) => m && m[5] > 0.9 && cameraY - m[13] > 0.6);
      reticle.visible = Boolean(found);
      if (found) reticle.matrix.fromArray(found);
    } else {
      const p = viewer && floorPoint(sight, floorY);
      reticle.visible = Boolean(p) && !aligned;
      if (p) reticle.matrix.makeTranslation(p.x, floorY, p.y);
    }
    add.textContent = floorY === null ? 'Set floor' : 'Mark corner';
    refloor.hidden = floorY === null || aligned;
    if (time > holdHint) hint.textContent = aligned ? placedText() : status();
    finish.disabled = floorY === null || points.length < 3;
    undo.disabled = !points.length;
    renderer.render(scene, camera);
  });
}
