// Undo and redo for one layout's rooms and items, kept while the app is open.
const LIMIT = 100;
const snapshot = ({ rooms, items }) => JSON.stringify({ rooms, items });

export function createHistory(layout) {
  let past = [], future = [], now = snapshot(layout);

  function restore(target, to) {
    now = to;
    Object.assign(target, JSON.parse(to));
  }

  return {
    /** Call after every change; does nothing if the layout is the same. */
    record(target) {
      const next = snapshot(target);
      if (next === now) return;
      past = [...past, now].slice(-LIMIT);
      future = [];
      now = next;
    },
    undo(target) {
      if (!past.length) return;
      future.push(now);
      restore(target, past.pop());
    },
    redo(target) {
      if (!future.length) return;
      past.push(now);
      restore(target, future.pop());
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
  };
}
