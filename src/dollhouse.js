// A whole layout as a Sims-style 3D model: floors, walls and furniture.
import * as THREE from '../vendor/three.module.js';
import { wallSegments, itemCorners, pointInPolygon } from './geometry.js';
import { kindOf } from './furniture.js';
import { itemObject } from './items3d.js';

const HEIGHT = 2.4, HALF = 1.0, LOW = 0.15, THICK = 0.1;

export function buildDollhouse(layout) {
  const all = layout.rooms.flatMap((r) => r.points).concat(layout.items.flatMap(itemCorners));
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const centre = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const size = { x: Math.max(...xs) - Math.min(...xs), z: Math.max(...ys) - Math.min(...ys) };
  const at = (p) => ({ x: p.x - centre.x, y: p.y - centre.y });

  const group = new THREE.Group();
  const paint = (color) => new THREE.MeshLambertMaterial({ color });

  for (const room of layout.rooms) {
    const shape = new THREE.Shape(room.points.map(at).map((p) => new THREE.Vector2(p.x, p.y)));
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: room.planned ? 0xf0c98a : 0xcbb89d, side: THREE.DoubleSide }));
    group.add(floor);
  }

  const lines = layout.rooms.flatMap((r) => r.points.map((a, i) =>
    ({ a, b: r.points[(i + 1) % r.points.length] })));
  const doors = layout.items.filter((i) => ['door', 'opening'].includes(kindOf(i)));
  for (const item of layout.items.filter((i) => kindOf(i) === 'wall')) {
    const dx = (Math.cos(item.angle) * item.w) / 2, dy = (Math.sin(item.angle) * item.w) / 2;
    lines.push({ a: { x: item.x - dx, y: item.y - dy }, b: { x: item.x + dx, y: item.y + dy },
      isNew: item.name === 'New wall' });
  }

  const walls = wallSegments(lines, doors).map((wall) => {
    const a = at(wall.a), b = at(wall.b);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(length + THICK, HEIGHT, THICK).translate(0, HEIGHT / 2, 0),
      paint(wall.isNew ? 0xc4693f : 0xefe9dc));
    mesh.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
    mesh.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    // The side of the wall that faces away from the middle of the home.
    let nx = -(b.y - a.y) / length, nz = (b.x - a.x) / length;
    if (nx * mesh.position.x + nz * mesh.position.z < 0) [nx, nz] = [-nx, -nz];
    group.add(mesh);
    // Inside the home means there is floor on both sides.
    const mid = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
    const inside = [-0.25, 0.25].every((step) => layout.rooms.some((room) =>
      pointInPolygon({ x: mid.x + nx * step, y: mid.y + nz * step }, room.points)));
    return { mesh, nx, nz, inside };
  });

  for (const item of layout.items) {
    const kind = kindOf(item);
    if (kind === 'wall' || kind === 'opening') continue;
    let object;
    if (kind === 'door') { // the wall is already open: just mark the threshold
      object = new THREE.Group().add(new THREE.Mesh(
        new THREE.BoxGeometry(item.w, 0.02, THICK).translate(0, 0.01, 0), paint(0x8a5a3b)));
    } else object = itemObject(item, true);
    const p = at(item);
    object.position.set(p.x, 0, p.y);
    object.rotation.y = -item.angle;
    group.add(object);
  }

  let mode = 'cut';
  /** Call each frame with the camera's position so near walls can get out of the way. */
  function update(camera) {
    const local = group.worldToLocal(camera.clone());
    const length = Math.hypot(local.x, local.z) || 1;
    for (const { mesh, nx, nz, inside } of walls) {
      let height = HEIGHT;
      if (mode === 'down') height = LOW;
      else if (mode === 'cut' && inside) height = HALF;
      else if (mode === 'cut' && (nx * local.x + nz * local.z) / length > 0.25) height = LOW;
      mesh.scale.y = height / HEIGHT;
    }
  }

  const NEXT = { cut: 'up', up: 'down', down: 'cut' };
  const NAMES = { cut: 'Walls: cutaway', up: 'Walls: up', down: 'Walls: down' };
  return { group, size, update,
    nextWalls() {
      mode = NEXT[mode];
      return NAMES[mode];
    } };
}
