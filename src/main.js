import { load, save, newId, blank, parseBackup } from './store.js';
import { createPlan } from './plan.js';
import { startAr, arSupported } from './ar.js';
import { FURNITURE } from './furniture.js';
import { toPdf, toDxf } from './export.js';
import { createHistory } from './history.js';
import { openViewer } from './viewer.js';
import { startTabletop } from './tabletop.js';
import { toMetres, fromMetres, squareRoom, joinWalls } from './geometry.js';

const $ = (id) => document.getElementById(id);
const library = load();
let layout = library.layouts.find((l) => l.id === library.current) ?? library.layouts[0];

const plan = createPlan($('plan'), () => layout, { onSelect: showPanel, onChange: commit });

const histories = new Map(); // one for each layout opened

function history() {
  if (!histories.has(layout.id)) histories.set(layout.id, createHistory(layout));
  return histories.get(layout.id);
}

function commit() {
  history().record(layout);
  $('undo').disabled = !history().canUndo();
  $('redo').disabled = !history().canRedo();
  save(library);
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

let closeViewer = null;
function showViewer() {
  if (!layout.rooms.length && !layout.items.length) return alert('Add a room first.');
  endPick();
  try {
    closeViewer = openViewer(layout, $('viewer'));
  } catch (error) {
    $('viewer').hidden = true;
    alert(`Could not show 3D: ${error.message}`);
  }
}
$('show-3d').onclick = showViewer;
$('viewer-close').onclick = () => closeViewer();
$('viewer-table').onclick = async () => {
  if (!(await arSupported())) return alert('AR is not available in this browser.');
  closeViewer();
  try {
    await startTabletop({ layout, overlay: $('table-ar'), onEnd: showViewer });
  } catch (error) {
    alert(`Could not start AR: ${error.message}`);
    showViewer();
  }
};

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
  plan.fit(); // the picker takes some room: keep every corner in view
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
  save(library);
  plan.draw();
};
$('name').onchange = commit; // one undo step for the whole name, not one a letter

for (const step of ['undo', 'redo']) {
  $(step).onclick = () => {
    endPick();
    history()[step](layout);
    plan.select(null);
    commit();
  };
}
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
$('export').onclick = () =>
  download(JSON.stringify(layout), 'application/json', `${layout.name}.json`);
$('export-all').onclick = () => download(JSON.stringify({ layouts: library.layouts }),
  'application/json', 'all-layouts.json');

function listLayouts() {
  $('layouts').replaceChildren(...library.layouts.map((l) => new Option(l.name, l.id)));
  if (shared.length) {
    const group = document.createElement('optgroup');
    group.label = 'Load from GitHub';
    group.append(...shared.map((d) => new Option(d.name, `file:${d.file}`)));
    $('layouts').append(group);
  }
  $('layouts').value = layout.id;
}

/** Designs kept in the repository's designs folder. */
let shared = [];
fetch('designs/index.json').then((r) => r.json()).then((list) => {
  shared = list;
  listLayouts();
}).catch(() => { /* offline: only the layouts on this phone */ });

async function addShared(file) {
  try {
    const response = await fetch(`designs/${file}`);
    if (!response.ok) throw new Error(response.statusText);
    const [design] = parseBackup(await response.text(), file);
    const mine = library.layouts.find((l) => l.name === design.name);
    if (!mine) return add(design);
    open(mine);
    if (confirm(`Replace your copy of “${mine.name}” with the one from GitHub?`)) {
      Object.assign(mine, { rooms: design.rooms, items: design.items });
      open(mine); // same layout, so Undo brings your copy back
    }
  } catch {
    listLayouts();
    alert('Could not load that design. Check your connection and try again.');
  }
}

function open(next) {
  endPick();
  plan.select(null);
  layout = next;
  library.current = next.id;
  listLayouts();
  commit();
  plan.fit();
}

function add(...next) {
  library.layouts.push(...next);
  open(next[0]);
}

/** A name for a new layout, or null if cancelled. */
const askName = (suggested) => prompt('Name this layout', suggested)?.trim() || null;

$('layouts').onchange = (e) => {
  const { value } = e.target;
  if (value.startsWith('file:')) addShared(value.slice(5));
  else open(library.layouts.find((l) => l.id === value));
};
$('layout-new').onclick = () => {
  const name = askName(`Layout ${library.layouts.length + 1}`);
  if (name) add(blank(name, layout.units));
};
$('layout-copy').onclick = () => {
  const name = askName(`${layout.name} copy`);
  if (name) add({ ...structuredClone(layout), id: newId(), name });
};
$('layout-rename').onclick = () => {
  const name = askName(layout.name);
  if (!name) return;
  layout.name = name;
  listLayouts();
  commit();
};
$('layout-delete').onclick = () => {
  if (!confirm(`Delete the layout “${layout.name}” from this phone?`)) return;
  library.layouts = library.layouts.filter((l) => l !== layout);
  if (!library.layouts.length) library.layouts.push(blank('My home', layout.units));
  open(library.layouts[0]);
};

$('import').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let restored;
  try {
    restored = parseBackup(await file.text(), file.name.replace(/\.json$/i, ''));
  } catch {
    return alert('That file is not a room layout.');
  }
  add(...restored); // added alongside what you have, never over it
};

window.addEventListener('resize', plan.draw);
new ResizeObserver(() => plan.draw()).observe($('plan'));
listLayouts();
commit();
plan.fit();
