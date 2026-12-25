// Floor plan files: a to-scale PDF to print and a DXF drawing for CAD programs.
import {
  area, centroid, dist, itemCorners, treads, mainDirection, rotate, formatLength, formatArea,
} from './geometry.js';
import { kindOf, isStructure } from './furniture.js';

/** The layout turned so the biggest room's walls run straight across the page. */
function straighten({ units, rooms, items }) {
  const biggest = rooms.reduce((a, b) => (area(b.points) > area(a.points) ? b : a), rooms[0]);
  const angle = biggest ? -mainDirection(biggest.points) : 0;
  return {
    units,
    rooms: rooms.map((r) => ({ ...r, points: r.points.map((p) => rotate(p, angle)) })),
    items: items.map((i) => ({ ...i, ...rotate(i, angle), angle: i.angle + angle })),
  };
}

function bounds({ rooms, items }) {
  const all = rooms.flatMap((r) => r.points).concat(items.flatMap(itemCorners));
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** Plain characters only: the files' built-in fonts have no prime marks. */
const plain = (text) => String(text).replace(/[′’‘]/g, "'").replace(/[″“”]/g, '"');

/** One label per wall, just inside its room; shared walls are labelled once. */
function wallLabels(layout, offset) {
  const placed = [];
  for (const room of layout.rooms) {
    const centre = centroid(room.points);
    room.points.forEach((a, i) => {
      const b = room.points[(i + 1) % room.points.length];
      const mid = centroid([a, b]);
      if (placed.some((p) => dist(p.mid, mid) < offset * 2)) return;
      // Step off the wall at right angles, towards the middle of the room.
      let nx = -(b.y - a.y) / dist(a, b), ny = (b.x - a.x) / dist(a, b);
      if (nx * (centre.x - mid.x) + ny * (centre.y - mid.y) < 0) [nx, ny] = [-nx, -ny];
      let angle = Math.atan2(b.y - a.y, b.x - a.x);
      if (angle >= Math.PI / 2 - 0.01) angle -= Math.PI;
      if (angle < -Math.PI / 2 - 0.01) angle += Math.PI;
      placed.push({ mid, at: { x: mid.x + nx * offset, y: mid.y + ny * offset }, angle,
        length: dist(a, b), text: plain(formatLength(dist(a, b), layout.units)) });
    });
  }
  return placed;
}

// Scales as [name, points on paper per metre].
const FOOT = 0.3048;
const SCALES = {
  ft: [['1/2"', 36], ['3/8"', 27], ['1/4"', 18], ['3/16"', 13.5], ['1/8"', 9], ['3/32"', 6.75],
    ['1/16"', 4.5]].map(([n, pts]) => [`${n} = 1'`, pts / FOOT]),
  m: [20, 25, 50, 75, 100, 200, 500].map((n) => [`1:${n}`, 72 / 0.0254 / n]),
};

/** Approximate width of Helvetica text, for centring it. */
const textWidth = (value, size) => size * [...value].reduce((sum, c) =>
  sum + (/[ .,:;'!il|()\[\]/-]/.test(c) ? 0.3 : /[A-Z]/.test(c) ? 0.68 : 0.55), 0);

export function toPdf(original, date = '') {
  const layout = straighten(original);
  const box = bounds(layout);
  const width = box.maxX - box.minX, height = box.maxY - box.minY;
  const [short, long] = layout.units === 'm' ? [595, 842] : [612, 792]; // A4 or Letter
  const [pageW, pageH] = width > height ? [long, short] : [short, long];
  const margin = 40, header = 50, footer = 40 + layout.rooms.length * 14;
  const room = { w: pageW - margin * 2, h: pageH - margin * 2 - header - footer };
  const scales = SCALES[layout.units];
  const fitting = Math.min(room.w / width, room.h / height);
  const [scaleName, scale] = scales.find(([, s]) => s <= fitting) ?? ['fit to page', fitting];

  const left = (pageW - width * scale) / 2;
  const top = margin + header + (room.h - height * scale) / 2;
  const at = (p) => ({ x: left + (p.x - box.minX) * scale, y: pageH - top - (p.y - box.minY) * scale });
  const out = [];
  const n = (v) => v.toFixed(2);

  const shape = (points, paint) => {
    points.map(at).forEach((p, i) => out.push(`${n(p.x)} ${n(p.y)} ${i ? 'l' : 'm'}`));
    out.push(`h ${paint}`);
  };
  // Text centred on a page position; angle is clockwise, as on the plan.
  const text = (value, x, y, size = 9, angle = 0) => {
    const safe = plain(value).replace(/[^\x20-\x7e\xa0-\xff]/g, '?').replace(/[\\()]/g, '\\$&');
    const half = textWidth(plain(value), size) / 2;
    const c = Math.cos(-angle), s = Math.sin(-angle);
    out.push(`BT /F1 ${size} Tf ${n(c)} ${n(s)} ${n(-s)} ${n(c)} ` +
      `${n(x - c * half + s * size * 0.35)} ${n(y - s * half - c * size * 0.35)} Tm (${safe}) Tj ET`);
  };

  for (const r of layout.rooms) {
    out.push(r.planned ? '[6 4] 0 d' : '[] 0 d', '2 w 0 G');
    shape(r.points, 'S');
  }
  out.push('[] 0 d 0.8 w');
  for (const gap of layout.items.filter((i) => kindOf(i) === 'opening')) {
    out.push('1 g');
    shape(itemCorners(gap), 'f');
  }
  for (const item of layout.items) {
    if (kindOf(item) === 'opening') continue;
    out.push(kindOf(item) === 'wall' ? '0 g 0 G' : '1 g 0.25 G');
    shape(itemCorners(item), 'B');
    if (kindOf(item) === 'stairs') {
      for (const [a, b] of treads(item).map((line) => line.map(at))) {
        out.push(`${n(a.x)} ${n(a.y)} m ${n(b.x)} ${n(b.y)} l S`);
      }
    }
    out.push('0 g');
    const long = Math.max(item.w, item.d) * scale;
    if (kindOf(item) !== 'wall' && long > 30) {
      const p = at(item);
      // Run the name along the longer side.
      const turn = item.angle + (item.d > item.w ? Math.PI / 2 : 0);
      const upright = Math.abs(Math.sin(turn)) > 0.7 ? -Math.PI / 2 : 0;
      text(item.name, p.x, p.y - (item.name === 'Door' ? 9 : 0), 7,
        isStructure(item) ? 0 : upright);
    }
  }
  out.push('0 g');
  for (const label of wallLabels(layout, 8 / scale)) {
    const size = label.length * scale > 34 ? 8 : 6;
    if (label.length * scale > 14) {
      const p = at(label.at);
      text(label.text, p.x, p.y, size, label.angle);
    }
  }
  for (const r of layout.rooms) {
    const p = at(centroid(r.points));
    const xs = r.points.map((q) => q.x * scale);
    // Turn the name sideways in rooms too narrow for it.
    const turned = Math.max(...xs) - Math.min(...xs) < textWidth(r.name, 10) + 24;
    const [dx, dy] = turned ? [-6, 0] : [0, 6];
    const angle = turned ? -Math.PI / 2 : 0;
    text(r.name, p.x + dx, p.y + dy, 10, angle);
    text(formatArea(area(r.points), layout.units), p.x - dx, p.y - dy, 8, angle);
  }

  text(`Floor plan${date ? `  -  ${date}` : ''}`, pageW / 2, pageH - margin - 8, 16);
  text(`Scale ${scaleName}  (print at 100% / actual size)`, pageW / 2, pageH - margin - 28, 9);
  let y = margin + footer - 18;
  for (const r of layout.rooms) {
    text(`${r.name}: ${formatArea(area(r.points), layout.units)}${r.planned ? ' (planned)' : ''}`,
      pageW / 2, y, 9);
    y -= 14;
  }
  // Scale bar, so the drawing can be checked with a ruler.
  const unit = layout.units === 'm' ? 1 : FOOT * 5;
  const barX = margin, barY = margin;
  out.push(`1.5 w 0 G ${barX} ${barY} m ${n(barX + unit * scale)} ${barY} l S`,
    `${barX} ${barY - 3} m ${barX} ${barY + 3} l S`,
    `${n(barX + unit * scale)} ${barY - 3} m ${n(barX + unit * scale)} ${barY + 3} l S`);
  text(layout.units === 'm' ? '1 m' : '5 ft', barX + (unit * scale) / 2, barY + 9, 8);
  text('Measured by phone camera: verify before building.', pageW - margin - 110, margin, 7);

  const stream = out.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Contents 4 0 R ` +
      '/Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0)); // every character is one byte
}

/** AutoCAD R12 DXF. Drawn full size, in inches (ft layouts) or metres. */
export function toDxf(original) {
  const layout = straighten(original);
  const metric = layout.units === 'm';
  const k = metric ? 1 : 1 / 0.0254;
  const out = [];
  const add = (...pairs) => {
    for (let i = 0; i < pairs.length; i += 2) out.push(pairs[i], pairs[i + 1]);
  };
  const xy = (p) => [10, (p.x * k).toFixed(4), 20, (-p.y * k).toFixed(4), 30, 0]; // CAD's y points up
  const ascii = (s) => plain(s).replace(/²/g, '2').replace(/[^\x20-\x7e]/g, '?');
  const outline = (points, layer) => {
    add(0, 'POLYLINE', 8, layer, 66, 1, 10, 0, 20, 0, 30, 0, 70, 1);
    for (const p of points) add(0, 'VERTEX', 8, layer, ...xy(p));
    add(0, 'SEQEND', 8, layer);
  };
  const text = (value, p, layer, size, angle = 0) => {
    const degrees = ((-angle * 180) / Math.PI).toFixed(2);
    const [, x, , y] = xy(p);
    add(0, 'TEXT', 8, layer, ...xy(p), 40, (size * k).toFixed(4), 1, ascii(value), 50, degrees,
      72, 1, 11, x, 21, y, 31, 0, 73, 2); // centred on the point
  };

  const layers = [['WALLS', 7], ['PLANNED', 30], ['DOORS', 5], ['FURNITURE', 3],
    ['DIMENSIONS', 1], ['ROOM_NAMES', 2]];
  add(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009',
    9, '$INSUNITS', 70, metric ? 6 : 1, 0, 'ENDSEC');
  add(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 1,
    0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, 0, 0, 'ENDTAB',
    0, 'TABLE', 2, 'LAYER', 70, layers.length);
  for (const [name, colour] of layers) add(0, 'LAYER', 2, name, 70, 0, 62, colour, 6, 'CONTINUOUS');
  add(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  for (const r of layout.rooms) {
    outline(r.points, r.planned ? 'PLANNED' : 'WALLS');
    const c = centroid(r.points);
    text(r.name, { x: c.x, y: c.y - 0.12 }, 'ROOM_NAMES', 0.18);
    text(formatArea(area(r.points), layout.units), { x: c.x, y: c.y + 0.14 }, 'ROOM_NAMES', 0.13);
  }
  for (const item of layout.items) {
    if (kindOf(item) === 'opening') continue;
    if (kindOf(item) === 'stairs') {
      for (const line of treads(item)) outline(line, 'FURNITURE');
    }
    const layer = { wall: 'WALLS', door: 'DOORS', window: 'DOORS' }[kindOf(item)] ?? 'FURNITURE';
    outline(itemCorners(item), layer);
    if (!isStructure(item)) text(item.name, item, layer, 0.1);
  }
  for (const l of wallLabels(layout, 0.15)) text(l.text, l.at, 'DIMENSIONS', 0.11, l.angle);
  add(0, 'ENDSEC', 0, 'EOF');
  return `${out.join('\n')}\n`;
}
