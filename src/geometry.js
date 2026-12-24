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
 */
export function alignment(a, b, a2, b2) {
  const angle = Math.atan2(b2.y - a2.y, b2.x - a2.x) - Math.atan2(b.y - a.y, b.x - a.x);
  return {
    angle,
    apply(p) {
      const r = rotate(p, angle, a);
      return { x: r.x + a2.x - a.x, y: r.y + a2.y - a.y };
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
