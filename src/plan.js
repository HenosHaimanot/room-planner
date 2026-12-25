// Top-down floor plan: draw, pan, pinch-zoom, drag rooms and furniture.
import {
  dist, area, centroid, pointInPolygon, itemCorners, snapOffset, moveCorner, treads, formatLength,
  formatArea,
} from './geometry.js';
import { kindOf, isStructure } from './furniture.js';

export function createPlan(canvas, getLayout, { onSelect, onChange }) {
  const ctx = canvas.getContext('2d');
  const view = { x: 0, y: 0, scale: 60 }; // world point at canvas centre, px per metre
  const pointers = new Map();
  let selected = null;
  let drag = null;
  let picking = null; // { points, changed } while choosing AR reference corners

  const toScreen = (p) => ({
    x: (p.x - view.x) * view.scale + canvas.clientWidth / 2,
    y: (p.y - view.y) * view.scale + canvas.clientHeight / 2,
  });
  const toWorld = (p) => ({
    x: (p.x - canvas.clientWidth / 2) / view.scale + view.x,
    y: (p.y - canvas.clientHeight / 2) / view.scale + view.y,
  });
  const find = (sel) => sel &&
    getLayout()[sel.type === 'room' ? 'rooms' : 'items'].find((o) => o.id === sel.id);

  function path(points) {
    ctx.beginPath();
    points.map(toScreen).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }

  function label(text, at, color = '#1d2733') {
    ctx.fillStyle = color;
    ctx.fillText(text, at.x, at.y);
  }

  function draw() {
    const ratio = window.devicePixelRatio || 1;
    const { clientWidth: w, clientHeight: h } = canvas;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#f6f4ef';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '12px system-ui, sans-serif';

    const layout = getLayout();
    const step = layout.units === 'm' ? 1 : 0.3048 * 2; // grid: 1 m or 2 ft
    ctx.strokeStyle = '#e4e0d6';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const from = toWorld({ x: 0, y: 0 }), to = toWorld({ x: w, y: h });
    for (let x = Math.ceil(from.x / step) * step; x < to.x; x += step) {
      const s = toScreen({ x, y: 0 }).x;
      ctx.moveTo(s, 0);
      ctx.lineTo(s, h);
    }
    for (let y = Math.ceil(from.y / step) * step; y < to.y; y += step) {
      const s = toScreen({ x: 0, y }).y;
      ctx.moveTo(0, s);
      ctx.lineTo(w, s);
    }
    ctx.stroke();

    const labelled = []; // shared walls get one length, not two on top of each other
    for (const room of layout.rooms) {
      const on = selected?.id === room.id;
      path(room.points);
      ctx.fillStyle = room.planned ? 'rgba(255,170,50,.16)' : 'rgba(255,255,255,.9)';
      ctx.fill();
      ctx.setLineDash(room.planned ? [8, 6] : []);
      ctx.strokeStyle = on ? '#1668e3' : room.planned ? '#c47600' : '#3b4754';
      ctx.lineWidth = on ? 4 : 3;
      ctx.stroke();
      ctx.setLineDash([]);
      room.points.forEach((a, i) => {
        const b = room.points[(i + 1) % room.points.length];
        const sa = toScreen(a), sb = toScreen(b);
        if (dist(sa, sb) < 56) return;
        const mid = { x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2 };
        if (labelled.some((p) => dist(p, mid) < 44)) return;
        labelled.push(mid);
        const c = toScreen(centroid(room.points));
        const len = dist(mid, c) || 1;
        label(formatLength(dist(a, b), layout.units),
          { x: mid.x + ((c.x - mid.x) / len) * 14, y: mid.y + ((c.y - mid.y) / len) * 14 }, '#5b6673');
      });
      const c = toScreen(centroid(room.points));
      label(room.name, { x: c.x, y: c.y - 8 });
      label(formatArea(area(room.points), layout.units), { x: c.x, y: c.y + 8 }, '#5b6673');
    }

    // Gaps in walls go down first, so what stands in them is drawn over the top.
    for (const gap of layout.items.filter((i) => kindOf(i) === 'opening')) {
      path(itemCorners(gap));
      ctx.fillStyle = '#fff';
      ctx.fill();
    }

    for (const item of layout.items) {
      const on = selected?.id === item.id;
      path(itemCorners(item));
      const kind = kindOf(item);
      if (kind === 'opening') continue;
      const solid = kind === 'wall' ? (item.name === 'New wall' ? '#b5542a' : '#3b4754') : null;
      ctx.fillStyle = on ? 'rgba(22,104,227,.3)' : solid ?? (kind === 'door' ? '#fff' : 'rgba(92,128,110,.35)');
      ctx.fill();
      ctx.strokeStyle = on ? '#1668e3' : solid ?? (kind === 'door' ? '#b5542a' : '#46624f');
      ctx.lineWidth = on ? 3 : 1.5;
      ctx.stroke();
      if (isStructure(item)) continue;
      if (kind === 'stairs') {
        ctx.beginPath();
        for (const [a, b] of treads(item).map((line) => line.map(toScreen))) {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      // A heavier edge marks the front of the piece.
      const [, , c, d] = itemCorners(item).map(toScreen);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.lineWidth = 4;
      ctx.stroke();
      if (Math.max(item.w, item.d) * view.scale > 44) label(item.name, toScreen(item));
    }
    if (picking) drawPicks();
    else if (selected?.type === 'room') {
      for (const p of find(selected)?.points ?? []) {
        const s = toScreen(p);
        ctx.beginPath();
        ctx.arc(s.x, s.y, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.strokeStyle = '#1668e3';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  }

  function drawPicks() {
    for (const room of getLayout().rooms) {
      for (const p of room.points) {
        const s = toScreen(p);
        const n = picking.points.findIndex((q) => dist(p, q) < 0.01);
        ctx.beginPath();
        ctx.arc(s.x, s.y, n < 0 ? 8 : 13, 0, Math.PI * 2);
        ctx.fillStyle = n < 0 ? '#fff' : '#1668e3';
        ctx.fill();
        ctx.strokeStyle = '#1668e3';
        ctx.lineWidth = 3;
        ctx.stroke();
        if (n >= 0) label(String(n + 1), s, '#fff');
      }
    }
  }

  function pick(at) {
    const near = getLayout().rooms.flatMap((r) => r.points)
      .map((p) => ({ p, d: dist(toScreen(p), at) }))
      .sort((a, b) => a.d - b.d)[0];
    if (!near || near.d > 30) return;
    const i = picking.points.findIndex((q) => dist(near.p, q) < 0.01);
    if (i >= 0) picking.points.splice(i, 1);
    else if (picking.points.length < 2) picking.points.push({ ...near.p });
    picking.changed(picking.points);
    draw();
  }

  function hit(world) {
    const { rooms, items } = getLayout();
    const slop = 12 / view.scale; // make thin doors and windows easy to grab
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (kindOf(it) === 'opening') continue;
      const grown = { ...it, w: Math.max(it.w, slop * 2), d: Math.max(it.d, slop * 2) };
      if (pointInPolygon(world, itemCorners(grown))) return { type: 'item', id: it.id };
    }
    for (let i = rooms.length - 1; i >= 0; i--) {
      if (pointInPolygon(world, rooms[i].points)) return { type: 'room', id: rooms[i].id };
    }
    return null;
  }

  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function select(sel) {
    selected = sel;
    onSelect(sel && { type: sel.type, object: find(sel) });
    draw();
  }

  /** A second finger means zooming: put back whatever the first one had moved. */
  function cancelDrag() {
    if (!drag) return;
    const { object, original, before } = drag;
    drag = null;
    if (object) Object.assign(object, original);
    if (before !== undefined) select(before);
    else draw();
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, local(e));
    if (pointers.size > 1) {
      cancelDrag();
      return;
    }
    const at = local(e), world = toWorld(at);
    if (picking) { // taps choose corners; drags only pan
      drag = { start: at, moved: false, view: { ...view } };
      return;
    }
    // A corner handle of the selected room wins over whatever is under it.
    const room = selected?.type === 'room' && find(selected);
    const corner = room ? room.points.findIndex((p) => dist(toScreen(p), at) < 22) : -1;
    if (corner >= 0) {
      drag = { start: at, object: room, type: 'corner', corner, moved: false,
        original: structuredClone(room) };
      return;
    }
    const before = selected;
    const sel = hit(world);
    select(sel);
    const object = find(sel);
    drag = { start: at, world, object, type: sel?.type, moved: false, before,
      original: object && structuredClone(object), view: { ...view } };
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const before = [...pointers.values()];
    pointers.set(e.pointerId, local(e));
    const now = [...pointers.values()];
    if (now.length === 2) {
      const zoom = dist(now[0], now[1]) / (dist(before[0], before[1]) || 1);
      view.scale = Math.min(300, Math.max(12, view.scale * zoom));
      return draw();
    }
    if (!drag) return;
    const at = now[0];
    if (!drag.moved && dist(at, drag.start) < 6) return;
    drag.moved = true;
    const dx = (at.x - drag.start.x) / view.scale, dy = (at.y - drag.start.y) / view.scale;
    const { object, original } = drag;
    if (!object) {
      view.x = drag.view.x - dx;
      view.y = drag.view.y - dy;
    } else if (drag.type === 'corner') {
      const from = original.points[drag.corner];
      object.points = moveCorner(original.points, drag.corner,
        { x: from.x + dx, y: from.y + dy }, true);
      delete object.raw;
    } else if (drag.type === 'item') {
      object.x = original.x + dx;
      object.y = original.y + dy;
    } else {
      const moved = original.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      const others = getLayout().rooms.filter((r) => r !== object).flatMap((r) => r.points);
      const snap = snapOffset(moved, others, 14 / view.scale);
      object.points = moved.map((p) => ({ x: p.x + snap.x, y: p.y + snap.y }));
      if (original.raw) {
        object.raw = original.raw.map((p) => ({ x: p.x + dx + snap.x, y: p.y + dy + snap.y }));
      }
    }
    draw();
  });

  const end = (e) => {
    pointers.delete(e.pointerId);
    if (picking && drag && !drag.moved && e.type === 'pointerup') pick(drag.start);
    if (drag?.moved && drag.object) {
      onChange();
      onSelect(selected && { type: selected.type, object: find(selected) });
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  function fit() {
    const all = getLayout().rooms.flatMap((r) => r.points)
      .concat(getLayout().items.flatMap(itemCorners));
    if (all.length && canvas.clientWidth) {
      const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      view.x = (minX + maxX) / 2;
      view.y = (minY + maxY) / 2;
      view.scale = Math.min(150, Math.max(12,
        0.85 * Math.min(canvas.clientWidth / (maxX - minX || 1),
          canvas.clientHeight / (maxY - minY || 1))));
    }
    draw();
  }

  function startPick(changed) {
    select(null);
    picking = { points: [], changed };
    changed(picking.points);
    draw();
  }
  const picked = () => picking.points;
  function stopPick() {
    picking = null;
    draw();
  }

  return { draw, fit, select, startPick, stopPick, picked, centre: () => ({ x: view.x, y: view.y }),
    selected: () => selected };
}
