// Pure floor-plan math. All lengths are metres; plan x/y = AR world x/z.

export const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

export function area(points) {
  let sum = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  });
  return Math.abs(sum) / 2;
}

export function centroid(points) {
  const n = points.length;
  return {
    x: points.reduce((s, p) => s + p.x, 0) / n,
    y: points.reduce((s, p) => s + p.y, 0) / n,
  };
}

export function pointInPolygon(p, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function rotate(p, angle, origin = { x: 0, y: 0 }) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const dx = p.x - origin.x, dy = p.y - origin.y;
  return { x: origin.x + dx * c - dy * s, y: origin.y + dx * s + dy * c };
}

/** Corners of a furniture item: centre x/y, width w, depth d, angle in radians. */
export function itemCorners({ x, y, w, d, angle }) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) =>
    rotate({ x: x + (sx * w) / 2, y: y + (sy * d) / 2 }, angle, { x, y }));
}

/** Offset that snaps the closest moving corner onto a fixed corner, if within range. */
export function snapOffset(moving, fixed, range) {
  let best = { x: 0, y: 0 }, bestDist = range;
  for (const m of moving) {
    for (const f of fixed) {
      const d = dist(m, f);
      if (d <= bestDist) {
        bestDist = d;
        best = { x: f.x - m.x, y: f.y - m.y };
      }
    }
  }
  return best;
}

/**
 * Rigid transform that carries saved plan coordinates into a new AR session,
 * given two saved corners (a, b) and where they were just re-tapped (a2, b2).
 * Matches the midpoints, so any measuring error is shared between both ends.
 */
export function alignment(a, b, a2, b2) {
  const angle = Math.atan2(b2.y - a2.y, b2.x - a2.x) - Math.atan2(b.y - a.y, b.x - a.x);
  const from = centroid([a, b]), to = centroid([a2, b2]);
  return {
    angle,
    apply(p) {
      const r = rotate(p, angle, from);
      return { x: r.x + to.x - from.x, y: r.y + to.y - from.y };
    },
  };
}

export function formatLength(m, units) {
  if (units === 'm') return `${m.toFixed(2)} m`;
  const inches = Math.round(m / 0.0254);
  return `${Math.floor(inches / 12)}′ ${inches % 12}″`;
}

export function formatArea(m2, units) {
  return units === 'm' ? `${m2.toFixed(1)} m²` : `${Math.round(m2 * 10.7639)} ft²`;
}

/** Metres from a number typed in the current units (feet or metres). */
export const toMetres = (value, units) => (units === 'm' ? value : value * 0.3048);
export const fromMetres = (m, units) => (units === 'm' ? m : m / 0.3048);

const SAME_CORNER = 0.25; // taps closer than this are one corner
const NEARLY = (8 * Math.PI) / 180;
const SNAP_LIMIT = (25 * Math.PI) / 180; // walls further off square are deliberate angles

/** Length-weighted wall direction, treating walls 90° apart as equal. */
export function mainDirection(points) {
  let sin = 0, cos = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const angle = 4 * Math.atan2(b.y - a.y, b.x - a.x);
    sin += dist(a, b) * Math.sin(angle);
    cos += dist(a, b) * Math.cos(angle);
  });
  return Math.atan2(sin, cos) / 4;
}

/**
 * Makes a roughly right-angled room exact: merges repeated taps, finds the
 * room's main direction, straightens walls to it and rejoins the corners.
 * Returns null if the result would not be a room.
 */
export function squareRoom(points, direction) {
  const corners = [];
  for (const p of points) {
    const last = corners.at(-1);
    if (last && dist(last, p) < SAME_CORNER) {
      corners[corners.length - 1] = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };
    } else corners.push(p);
  }
  if (corners.length > 1 && dist(corners[0], corners.at(-1)) < SAME_CORNER) {
    const end = corners.pop();
    corners[0] = { x: (corners[0].x + end.x) / 2, y: (corners[0].y + end.y) / 2 };
  }
  if (corners.length < 3) return null;

  const edges = corners.map((a, i) => {
    const b = corners[(i + 1) % corners.length];
    return { a, b, length: dist(a, b), angle: Math.atan2(b.y - a.y, b.x - a.x) };
  });
  // Use the neighbouring room's direction only if this room is nearly aligned with it.
  let main = mainDirection(corners);
  if (direction !== undefined && Math.abs(Math.sin(4 * (direction - main))) < Math.sin(4 * NEARLY)) {
    main = direction;
  }

  // Each wall becomes a line: a direction through a point.
  const walls = edges.map((e) => {
    const nearest = main + Math.round((e.angle - main) / (Math.PI / 2)) * (Math.PI / 2);
    const off = Math.atan2(Math.sin(e.angle - nearest), Math.cos(e.angle - nearest));
    return {
      angle: Math.abs(off) <= SNAP_LIMIT ? nearest : e.angle,
      x: (e.a.x + e.b.x) / 2,
      y: (e.a.y + e.b.y) / 2,
      length: e.length,
    };
  });

  // Neighbouring walls now pointing the same way are one wall.
  const parallel = (a, b) => Math.abs(Math.sin(a.angle - b.angle)) < 0.05;
  for (let i = 0; walls.length > 2 && i < walls.length;) {
    const a = walls[i], next = (i + 1) % walls.length, b = walls[next];
    if (!parallel(a, b)) { i++; continue; }
    const length = a.length + b.length;
    a.x = (a.x * a.length + b.x * b.length) / length;
    a.y = (a.y * a.length + b.y * b.length) / length;
    a.length = length;
    walls.splice(next, 1);
    i = 0;
  }
  if (walls.length < 3) return null;

  return walls.map((b, i) => {
    const a = walls.at(i - 1);
    const da = { x: Math.cos(a.angle), y: Math.sin(a.angle) };
    const db = { x: Math.cos(b.angle), y: Math.sin(b.angle) };
    const t = ((b.x - a.x) * db.y - (b.y - a.y) * db.x) / (da.x * db.y - da.y * db.x);
    return { x: a.x + da.x * t, y: a.y + da.y * t };
  });
}

/**
 * Where the camera's line of sight meets the floor, in plan coordinates.
 * origin and dir are 3D, with y up. Null if aimed level, upwards or too far.
 */
export function floorPoint({ origin, dir }, floorY, range = 12) {
  const t = (floorY - origin.y) / dir.y;
  if (!(t > 0) || t * Math.hypot(dir.x, dir.z) > range) return null;
  return { x: origin.x + dir.x * t, y: origin.z + dir.z * t };
}

/** Closest point to p on the segment a–b. */
export function closestOnSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/**
 * New corner list with corner i moved to `to`. With keepSquare, if the corner
 * is a right angle its neighbours slide too, so the walls stay square.
 */
export function moveCorner(points, i, to, keepSquare) {
  const n = points.length, at = points[i];
  const out = points.map((p) => ({ x: p.x, y: p.y }));
  out[i] = { x: to.x, y: to.y };
  const sides = [(i + n - 1) % n, (i + 1) % n];
  const [u, v] = sides.map((j) => {
    const length = dist(at, points[j]) || 1;
    return { x: (points[j].x - at.x) / length, y: (points[j].y - at.y) / length };
  });
  if (!keepSquare || Math.abs(u.x * v.x + u.y * v.y) > 0.05) return out;
  const dx = to.x - at.x, dy = to.y - at.y;
  sides.forEach((j, k) => {
    const wall = k ? v : u; // the wall to this neighbour keeps its direction
    const along = dx * wall.x + dy * wall.y;
    out[j] = { x: points[j].x + dx - along * wall.x, y: points[j].y + dy - along * wall.y };
  });
  return out;
}

/** A door drawn from two taps on its frame, pulled onto the nearest wall. */
export function doorFrom(a, b, rooms) {
  let best = null, bestDist = 0.5;
  const mid = centroid([a, b]);
  for (const { points } of rooms) {
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      const d = dist(mid, closestOnSegment(mid, p, q));
      if (d < bestDist) [best, bestDist] = [[p, q], d];
    });
  }
  let angle = Math.atan2(b.y - a.y, b.x - a.x);
  let centre = mid;
  if (best) {
    angle = Math.atan2(best[1].y - best[0].y, best[1].x - best[0].x);
    centre = closestOnSegment(mid, ...best);
  }
  return { x: centre.x, y: centre.y, w: dist(a, b), d: 0.12, h: 2.03, angle };
}
