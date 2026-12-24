// The layout, saved on this device (localStorage).

const KEY = 'room-planner-v1';
const empty = () => ({ units: 'ft', rooms: [], items: [] });

export const newId = () => Math.random().toString(36).slice(2, 10);

export function parseLayout(text) {
  const data = JSON.parse(text);
  const num = Number.isFinite;
  const okRoom = (r) => r && Array.isArray(r.points) && r.points.length >= 3 &&
    r.points.every((p) => p && num(p.x) && num(p.y));
  const okItem = (i) => i && [i.x, i.y, i.w, i.d, i.h, i.angle].every(num);
  if (!Array.isArray(data.rooms) || !Array.isArray(data.items) ||
      !data.rooms.every(okRoom) || !data.items.every(okItem)) {
    throw new Error('Not a room layout file');
  }
  return { units: data.units === 'm' ? 'm' : 'ft', rooms: data.rooms, items: data.items };
}

export function load() {
  try {
    return parseLayout(localStorage.getItem(KEY));
  } catch {
    return empty();
  }
}

export function save(layout) {
  localStorage.setItem(KEY, JSON.stringify(layout));
}
