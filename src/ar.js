// Camera AR using WebXR hit testing (Chrome on ARCore-capable Android).
import * as THREE from '../vendor/three.module.js';
import {
  dist, area, alignment, squareRoom, joinWalls, mainDirection, moveCorner, doorFrom, floorPoint,
  formatLength, formatArea,
} from './geometry.js';
import { kindOf } from './furniture.js';
import { loadModel } from './models.js';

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
/**
 * mode 'scan': mark floor corners to create rooms.
 * mode 'view': re-tap two saved corners (refs) to place the saved layout.
 * Once something is placed, both modes can adjust corners, mark doors and add
 * rooms, all in their real positions relative to each other.
 */
export async function startAr({ mode, refs, layout, overlay, onRoom, onDoor, onChange, onEnd }) {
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

  const drawing = new THREE.Group(); // points being marked
  const world = new THREE.Group(); // placed rooms, doors and furniture
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(1, 3, 2);
  scene.add(drawing, world, new THREE.HemisphereLight(0xffffff, 0x777777, 2), sun);

  const $ = (id) => overlay.querySelector(`#${id}`);
  const hint = $('ar-hint');
  const add = $('ar-add');
  const undo = $('ar-undo');
  const finish = $('ar-finish');
  const done = $('ar-done');
  const square = $('ar-square');
  const refloor = $('ar-floor');
  const realign = $('ar-realign');
  const tools = $('ar-tools');

  let points = []; // being marked, in AR floor coordinates (x, y = world x, z)
  let rays = []; // line of sight for each point, so it can move to a corrected floor
  let floorY = null; // unknown until the user sets it on open floor
  let sight = null; // where the camera is looking now
  let cameraY = 0;
  let move = null; // plan -> AR transform; null until something is placed
  let back = null; // AR -> plan
  let tool = 'adjust'; // once placed: 'adjust' | 'door' | 'room'
  let held = null; // corner being moved: { room, index }
  const history = []; // layout before each change made in this session
  // A new scan has its own origin, so only what it adds can be shown in place.
  const shown = mode === 'view' ? null : new Set();

  const rooms = () => layout.rooms.filter((r) => !shown || shown.has(r.id));
  const items = () => layout.items.filter((i) => !shown || shown.has(i.id));
  const marking = () => !move || tool === 'room' || tool === 'door';
  const vec = (p, up = 0) => new THREE.Vector3(p.x, floorY + up, p.y);

  function line(group, list, color, closed) {
    const geometry = new THREE.BufferGeometry().setFromPoints(list);
    const Type = closed ? THREE.LineLoop : THREE.Line;
    group.add(new Type(geometry, new THREE.LineBasicMaterial({ color })));
  }

  function dot(group, at, color, size = 0.03) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(size),
      new THREE.MeshBasicMaterial({ color }));
    mesh.position.copy(vec(at));
    group.add(mesh);
  }

  function drawMarks() {
    drawing.clear();
    if (floorY === null) return;
    for (const p of points) dot(drawing, p, 0x39d98a);
    if (points.length > 1) line(drawing, points.map((p) => vec(p, 0.01)), 0x39d98a);
  }

  function drawWorld() {
    world.clear();
    if (!move || floorY === null) return;
    for (const room of rooms()) {
      const corners = room.points.map(move.apply);
      const color = room.planned ? 0xffaa32 : 0xffffff;
      line(world, corners.map((p) => vec(p, 0.01)), color, true);
      line(world, corners.map((p) => vec(p, 2.4)), color, true);
      for (const p of corners) {
        line(world, [vec(p), vec(p, 2.4)], color);
        if (tool === 'adjust') dot(world, p, 0x4da3ff, 0.04);
      }
    }
    for (const item of items()) world.add(furnish(item));
  }

  /** One item at full size: a 3D model if there is one, otherwise a see-through block. */
  function furnish(item) {
    const kind = kindOf(item);
    const group = new THREE.Group();
    group.position.copy(vec(move.apply(item)));
    group.rotation.y = -(item.angle + move.angle); // plan turns clockwise, three.js the other way

    const block = (w, h, d, color, opacity, x = 0, y = h / 2, z = 0) => {
      const shape = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(shape, new THREE.MeshLambertMaterial(
        { color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }));
      mesh.position.set(x, y, z);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shape),
        new THREE.LineBasicMaterial({ color }));
      edges.position.copy(mesh.position);
      group.add(mesh, edges);
    };
    const { w, d, h } = item;
    if (kind === 'wall') {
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
        if (!model) return block(w, h, d, 0x39d98a, 0.3);
        const sized = new THREE.Group();
        sized.scale.set(w, h, d);
        sized.add(model);
        group.add(sized);
      });
    }
    return group;
  }

  function place(from, to) {
    move = alignment(from[0], from[1], to[0], to[1]);
    back = alignment(to[0], to[1], from[0], from[1]);
  }

  function clearMarks() {
    points = [];
    rays = [];
    drawMarks();
  }

  function setTool(next) {
    tool = next;
    held = null;
    holdHint = 0;
    clearMarks();
    drawWorld();
  }

  function remember() {
    history.push(JSON.stringify({ rooms: layout.rooms, items: layout.items }));
  }

  function say(text, ms = 3000) {
    hint.textContent = text;
    holdHint = performance.now() + ms;
  }

  function current() {
    const m = reticle.matrix.elements;
    return { x: m[12], y: m[14] };
  }

  /** The placed corner under the ring, if any. */
  function cornerAtRing() {
    if (!move || !reticle.visible) return null;
    const at = back.apply(current());
    let best = null, bestDist = 0.4;
    for (const room of rooms()) {
      room.points.forEach((p, index) => {
        const d = dist(p, at);
        if (d < bestDist) [best, bestDist] = [{ room, index }, d];
      });
    }
    return best;
  }

  function wallLengths({ room, index }) {
    const n = room.points.length;
    return [(index + n - 1) % n, (index + 1) % n]
      .map((j) => formatLength(dist(room.points[index], room.points[j]), layout.units))
      .join(' and ');
  }

  function status() {
    if (floorY === null) {
      return reticle.visible
        ? 'Ring flat on open carpet, not furniture? Tap Set floor.'
        : 'Aim at open floor a few steps away and move your phone slowly.';
    }
    if (!reticle.visible) return 'Tilt your phone down towards the floor.';
    const many = `${points.length} corner${points.length === 1 ? '' : 's'}`;
    const next = () => formatLength(dist(points.at(-1), current()), layout.units);
    if (!move) {
      if (mode === 'view') {
        return `Aim at the spot for corner ${points.length + 1} on your plan, then tap Mark corner.`;
      }
      return points.length ? `${many} · next wall ${next()}`
        : 'Aim the ring at a floor corner, then tap Mark corner.';
    }
    if (tool === 'door') {
      return points.length ? `Now the other side of the frame · ${next()} wide`
        : 'Aim where one side of the door frame meets the floor.';
    }
    if (tool === 'room') {
      return points.length ? `${many} · next wall ${next()}`
        : 'Mark the new room’s corners, one after another.';
    }
    if (held) return `Walls here: ${wallLengths(held)}. Tap Drop corner when it lines up.`;
    const gap = mode === 'view' && refs.gap;
    if (gap > 0.25) {
      return `Your two taps were ${formatLength(gap, layout.units)} off the saved distance. Tap Realign.`;
    }
    return cornerAtRing() ? 'Tap Grab corner to move this corner.'
      : 'Aim at a blue corner to adjust it, or choose Door or New room.';
  }

  function setFloor() {
    floorY = reticle.matrix.elements[13];
    points = rays.map((ray, i) => floorPoint(ray, floorY) || points[i]);
    drawMarks();
    drawWorld();
    say(`Floor set, ${formatLength(cameraY - floorY, layout.units)} below your phone.`, 2500);
  }

  function dropOrGrab() {
    if (held) {
      held = null;
      onChange();
      return;
    }
    held = cornerAtRing();
    if (!held) return;
    remember();
    delete held.room.raw; // hand-adjusted corners replace the measured ones
  }

  add.onclick = () => {
    if (!reticle.visible) return;
    if (floorY === null) return setFloor();
    if (!marking()) return dropOrGrab();
    const p = current();
    if (points.length && dist(points.at(-1), p) < 0.1) return; // double tap
    points.push(p);
    rays.push(sight);
    holdHint = 0;
    drawMarks();
    if (!move && mode === 'view' && points.length === 2) {
      refs.gap = Math.abs(dist(points[0], points[1]) - dist(refs[0], refs[1]));
      place(refs, points);
      setTool('adjust');
    } else if (tool === 'door' && points.length === 2) {
      remember();
      const door = onDoor(doorFrom(back.apply(points[0]), back.apply(points[1]), rooms()));
      shown?.add(door.id);
      setTool('adjust');
      say(`Door added, ${formatLength(door.w, layout.units)} wide. Open it and tap New room.`, 4000);
    }
  };

  finish.onclick = () => {
    if (points.length < 3) return;
    remember();
    // Square a connected room to the walls already there.
    const near = move && rooms()[0];
    const direction = near ? mainDirection(near.points.map(move.apply)) : undefined;
    const squared = square.checked && squareRoom(points, direction);
    const marked = squared || points;
    if (!move) {
      // First room of a new scan: park it beside the rooms already on the plan.
      const old = layout.rooms.flatMap((r) => r.points);
      const shift = old.length ? {
        x: Math.max(...old.map((p) => p.x)) + 1 - Math.min(...marked.map((p) => p.x)),
        y: Math.min(...old.map((p) => p.y)) - Math.min(...marked.map((p) => p.y)),
      } : { x: 0, y: 0 };
      place([{ x: 0, y: 0 }, { x: 1, y: 0 }],
        [{ x: -shift.x, y: -shift.y }, { x: 1 - shift.x, y: -shift.y }]);
    }
    // With square corners on, walls beside an existing room become shared walls.
    let corners = marked.map(back.apply);
    const joined = square.checked && joinWalls(corners, rooms().map((r) => r.points));
    if (joined) corners = joined;
    const room = onRoom(corners, squared || joined ? points.map(back.apply) : undefined);
    shown?.add(room.id);
    setTool('adjust');
    say(`Saved ${room.name}: ${formatArea(area(room.points), layout.units)}`);
  };

  undo.onclick = () => {
    holdHint = 0;
    if (points.length) {
      points.pop();
      rays.pop();
      return drawMarks();
    }
    held = null;
    const before = history.pop();
    if (!before) return;
    Object.assign(layout, JSON.parse(before));
    onChange();
    drawWorld();
  };

  realign.onclick = () => {
    move = back = null;
    setTool('adjust');
  };

  refloor.onclick = () => {
    floorY = null;
    held = null;
    holdHint = 0;
    drawMarks();
    drawWorld();
  };

  for (const button of tools.querySelectorAll('button')) {
    button.onclick = () => {
      if (held) onChange();
      setTool(button.dataset.tool);
    };
  }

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
    if (held) onChange();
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
      reticle.visible = Boolean(p);
      if (p) reticle.matrix.makeTranslation(p.x, floorY, p.y);
    }

    if (held && reticle.visible) {
      held.room.points = moveCorner(held.room.points, held.index,
        back.apply(current()), square.checked);
      drawWorld();
    }

    const adjusting = floorY !== null && !marking();
    add.textContent = floorY === null ? 'Set floor'
      : !adjusting ? (tool === 'door' && move ? 'Mark door side' : 'Mark corner')
        : held ? 'Drop corner' : 'Grab corner';
    add.disabled = adjusting && !held && !cornerAtRing();
    finish.hidden = !(move ? tool === 'room' : mode === 'scan');
    finish.disabled = floorY === null || points.length < 3;
    undo.disabled = !points.length && !history.length;
    refloor.hidden = floorY === null;
    realign.hidden = !(mode === 'view' && move);
    tools.hidden = !move;
    for (const button of tools.querySelectorAll('button')) {
      button.classList.toggle('primary', button.dataset.tool === tool);
    }
    square.parentElement.hidden = mode === 'view' && !move;
    if (time > holdHint) hint.textContent = status();
    renderer.render(scene, camera);
  });
}
