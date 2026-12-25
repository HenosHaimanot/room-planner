// Saved layouts, kept on this device (localStorage).

const KEY = 'room-planner-layouts';
const OLD_KEY = 'room-planner-v1'; // the single layout saved by earlier versions

export const newId = () => Math.random().toString(36).slice(2, 10);
export const blank = (name, units = 'ft') => ({ id: newId(), name, units, rooms: [], items: [] });

function parseOne(data, name) {
  const num = Number.isFinite;
  const okRoom = (r) => r && Array.isArray(r.points) && r.points.length >= 3 &&
    r.points.every((p) => p && num(p.x) && num(p.y));
  const okItem = (i) => i && [i.x, i.y, i.w, i.d, i.h, i.angle].every(num);
  if (!Array.isArray(data?.rooms) || !Array.isArray(data.items) ||
      !data.rooms.every(okRoom) || !data.items.every(okItem)) {
    throw new Error('Not a room layout file');
  }
  return { id: newId(), name: String(data.name || name), units: data.units === 'm' ? 'm' : 'ft',
    rooms: data.rooms, items: data.items };
}

/** The layouts in a backup file: one layout, or { layouts: [...] }. */
export function parseBackup(text, name = 'Restored layout') {
  const data = JSON.parse(text);
  const all = Array.isArray(data?.layouts) ? data.layouts : [data];
  if (!all.length) throw new Error('Not a room layout file');
  return all.map((one) => parseOne(one, name));
}

export function load(storage = localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY));
    if (saved.layouts.length) return saved;
  } catch { /* nothing saved yet */ }
  let layouts;
  try {
    layouts = parseBackup(storage.getItem(OLD_KEY), 'My home');
  } catch {
    layouts = [blank('My home')];
  }
  return { current: layouts[0].id, layouts };
}

export function save(library) {
  localStorage.setItem(KEY, JSON.stringify(library));
}
