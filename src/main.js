import { load, save, newId, parseLayout } from './store.js';
import { createPlan } from './plan.js';
import { startAr, arSupported } from './ar.js';
import { FURNITURE } from './furniture.js';
import { toPdf, toDxf } from './export.js';
import { toMetres, fromMetres, squareRoom, joinWalls } from './geometry.js';

const $ = (id) => document.getElementById(id);
let layout = load();

const plan = createPlan($('plan'), () => layout, { onSelect: showPanel, onChange: commit });

function commit() {
  save(layout);
  plan.draw();
  $('empty').hidden = layout.rooms.length + layout.items.length > 0;
  $('units').textContent = layout.units;
}

function selectedObject() {
  const sel = plan.selected();
  return sel && layout[sel.type === 'room' ? 'rooms' : 'items'].find((o) => o.id === sel.id);
}

function showPanel(sel) {
  $('panel').hidden = !sel;
  if (!sel) return;
  const item = sel.type === 'item';
  $('name').value = sel.object.name;
  $('size').hidden = !item;
  $('turn').hidden = !item;
  $('planned-row').hidden = item;
  $('planned').checked = Boolean(sel.object.planned);
  $('square').hidden = item;
  $('square').textContent = sel.object.raw ? 'Restore measured' : 'Square walls';
  $('join').hidden = item || layout.rooms.length < 2;
  if (item) {
    for (const key of ['w', 'd', 'h']) {
      $(key).value = +fromMetres(sel.object[key], layout.units).toFixed(2);
    }
  }
}

const copy = (points) => points.map(({ x, y }) => ({ x, y }));

function addRoom(points, raw) {
  const room = { id: newId(), name: `Room ${layout.rooms.length + 1}`, points: copy(points) };
  if (raw) room.raw = copy(raw); // as measured, so squaring can be undone
  layout.rooms.push(room);
  commit();
  return room;
}

function addDoor(shape) {
  const door = { id: newId(), name: 'Door', ...shape };
  layout.items.push(door);
  commit();
  return door;
}

async function openAr(mode, refs) {
  if (!(await arSupported())) {
    alert('AR is not available here. Open this page in Chrome on an ARCore-supported Android phone, ' +
      'over https, with “Google Play Services for AR” installed. ' +
      'You can still use “Add by size”.');
    return;
  }
  try {
    await startAr({ mode, refs, layout, overlay: $('ar'), onRoom: addRoom, onDoor: addDoor,
      onChange: commit, onEnd: () => plan.fit() });
  } catch (error) {
    alert(`Could not start AR: ${error.message}`);
  }
}

function endPick() {
  $('pick').hidden = true;
  plan.stopPick();
}

$('scan').onclick = () => {
  endPick();
  openAr('scan');
};
$('view').onclick = () => {
  if (!layout.rooms.length) return alert('Add or restore a room first.');
  $('pick').hidden = false;
  plan.startPick((picked) => {
    $('pick-start').disabled = picked.length < 2;
    $('pick-text').textContent = picked.length < 2
      ? `Tap corner ${picked.length + 1}: one you can find in the real room.`
      : 'Ready. In AR, mark corner 1, then corner 2.';
  });
};
$('pick-cancel').onclick = endPick;
$('pick-start').onclick = () => {
  const refs = plan.picked();
  endPick();
  openAr('view', refs);
};

$('join').onclick = () => {
  const room = selectedObject();
  const others = layout.rooms.filter((r) => r !== room).map((r) => r.points);
  const joined = joinWalls(room.points, others);
  if (!joined) {
    return alert('No wall of another room is close enough. Drag this room within about a foot, then try again.');
  }
  room.raw ??= room.points;
  room.points = joined;
  commit();
  plan.select(plan.selected());
};

$('square').onclick = () => {
  const room = selectedObject();
  if (room.raw) {
    room.points = room.raw;
    delete room.raw;
  } else {
    const squared = squareRoom(room.points);
    if (!squared) return alert('This room is too small or irregular to square.');
    room.raw = room.points;
    room.points = squared;
  }
  commit();
  plan.select(plan.selected());
};

$('units').onclick = () => {
  layout.units = layout.units === 'm' ? 'ft' : 'm';
  commit();
  plan.select(plan.selected());
};

$('add-room').onclick = () => {
  $('room-unit').textContent = $('room-unit2').textContent = layout.units;
  $('room-w').value = layout.units === 'm' ? 4 : 12;
  $('room-d').value = layout.units === 'm' ? 3 : 10;
  $('room-dialog').showModal();
};

$('room-dialog').addEventListener('close', () => {
  if ($('room-dialog').returnValue !== 'add') return;
  const w = toMetres(+$('room-w').value, layout.units);
  const d = toMetres(+$('room-d').value, layout.units);
  if (!(w > 0 && d > 0)) return;
  const xs = layout.rooms.flatMap((r) => r.points);
  const x = xs.length ? Math.max(...xs.map((p) => p.x)) : -w / 2;
  const y = xs.length ? Math.min(...xs.map((p) => p.y)) : -d / 2;
  const room = addRoom([{ x, y }, { x: x + w, y }, { x: x + w, y: y + d }, { x, y: y + d }]);
  room.planned = $('room-planned').checked;
  commit();
  plan.fit();
  plan.select({ type: 'room', id: room.id });
});

for (const [index, f] of FURNITURE.entries()) $('furniture').add(new Option(f.name, index));
$('furniture').onchange = (e) => {
  const item = { id: newId(), ...FURNITURE[e.target.value], ...plan.centre(), angle: 0 };
  e.target.value = '';
  layout.items.push(item);
  commit();
  plan.select({ type: 'item', id: item.id });
};

$('name').oninput = (e) => {
  selectedObject().name = e.target.value;
  commit();
};
for (const key of ['w', 'd', 'h']) {
  $(key).onchange = (e) => {
    const value = toMetres(+e.target.value, layout.units);
    if (value > 0) selectedObject()[key] = value;
    commit();
  };
}
$('planned').onchange = (e) => {
  selectedObject().planned = e.target.checked;
  commit();
};
$('turn').onclick = () => {
  selectedObject().angle += Math.PI / 12; // 15°
  commit();
};
$('delete').onclick = () => {
  const object = selectedObject();
  if (!confirm(`Delete ${object.name}?`)) return;
  layout.rooms = layout.rooms.filter((r) => r !== object);
  layout.items = layout.items.filter((i) => i !== object);
  plan.select(null);
  commit();
};

function download(data, type, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function exportPlan(make, type, name) {
  if (!layout.rooms.length) return alert('Add a room first.');
  download(make(layout, new Date().toLocaleDateString()), type, name);
}
$('pdf').onclick = () => exportPlan(toPdf, 'application/pdf', 'floor-plan.pdf');
$('dxf').onclick = () => exportPlan(toDxf, 'application/dxf', 'floor-plan.dxf');
$('export').onclick = () => download(JSON.stringify(layout), 'application/json', 'room-layout.json');
$('import').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const next = parseLayout(await file.text());
    if (layout.rooms.length && !confirm('Replace your current layout?')) return;
    layout = next;
    plan.select(null);
    commit();
    plan.fit();
  } catch {
    alert('That file is not a room layout.');
  }
};

window.addEventListener('resize', plan.draw);
new ResizeObserver(() => plan.draw()).observe($('plan'));
commit();
plan.fit();
