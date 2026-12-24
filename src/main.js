import { load, save, newId, parseLayout } from './store.js';
import { createPlan } from './plan.js';
import { startAr, arSupported } from './ar.js';
import { FURNITURE } from './furniture.js';
import { toMetres, fromMetres } from './geometry.js';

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
  if (item) {
    for (const key of ['w', 'd', 'h']) {
      $(key).value = +fromMetres(sel.object[key], layout.units).toFixed(2);
    }
  }
}

function addRoom(points) {
  const room = { id: newId(), name: `Room ${layout.rooms.length + 1}`,
    points: points.map(({ x, y }) => ({ x, y })) };
  layout.rooms.push(room);
  commit();
  return room;
}

// Each AR session has its own origin, so park newly scanned rooms beside the old ones.
function makeSessionPlacer() {
  const existing = layout.rooms.flatMap((r) => r.points);
  let offset = null;
  return (points) => {
    if (!offset) {
      offset = { x: 0, y: 0 };
      if (existing.length) {
        offset.x = Math.max(...existing.map((p) => p.x)) + 1 - Math.min(...points.map((p) => p.x));
        offset.y = Math.min(...existing.map((p) => p.y)) - Math.min(...points.map((p) => p.y));
      }
    }
    return addRoom(points.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y })));
  };
}

async function openAr(mode) {
  if (!(await arSupported())) {
    alert('AR is not available here. Open this page in Chrome on an ARCore-supported Android phone, ' +
      'over https, with “Google Play Services for AR” installed. ' +
      'You can still use “Add by size”.');
    return;
  }
  let room;
  if (mode === 'view') {
    const sel = plan.selected();
    room = (sel?.type === 'room' && selectedObject()) || layout.rooms[0];
    if (!room) return alert('Add a room first.');
  }
  try {
    await startAr({ mode, room, layout, overlay: $('ar'), onRoom: makeSessionPlacer(),
      onEnd: () => plan.fit() });
  } catch (error) {
    alert(`Could not start AR: ${error.message}`);
  }
}

$('scan').onclick = () => openAr('scan');
$('view').onclick = () => openAr('view');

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

$('export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(layout)], { type: 'application/json' }));
  link.download = 'room-layout.json';
  link.click();
  URL.revokeObjectURL(link.href);
};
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
