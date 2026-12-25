// Typical sizes in metres: width, depth, height. Editable after adding.
// The third column names the 3D model (see models/models.json).
export const FURNITURE = [
  ['Queen bed', 'bed', 1.52, 2.03, 0.6],
  ['King bed', 'bed', 1.93, 2.03, 0.6],
  ['Twin bed', 'bed', 0.97, 1.9, 0.6],
  ['Sofa', 'sofa', 2.1, 0.9, 0.85],
  ['Armchair', 'armchair', 0.85, 0.85, 0.85],
  ['Coffee table', 'coffee-table', 1.1, 0.6, 0.45],
  ['Dining table', 'table', 1.6, 0.9, 0.75],
  ['Desk', 'desk', 1.4, 0.7, 0.75],
  ['Dresser', 'cabinet', 1.5, 0.5, 0.8],
  ['Wardrobe', 'cabinet', 1.2, 0.6, 2.0],
  ['Bookshelf', 'bookshelf', 0.8, 0.3, 1.8],
  ['TV stand', 'tv', 1.6, 0.4, 1.2],
  ['Kitchen counter', 'counter', 0.6, 0.6, 0.9],
  ['Kitchen sink', 'kitchen-sink', 0.8, 0.6, 0.9],
  ['Range', 'range', 0.76, 0.65, 0.9],
  ['Fridge', 'fridge', 0.9, 0.75, 1.75],
  ['Toilet', 'toilet', 0.45, 0.7, 0.8],
  ['Bathroom sink', 'bath-sink', 0.6, 0.45, 0.85],
  ['Shower', 'shower', 0.9, 0.9, 2.0],
  ['Bathtub', 'tub', 0.76, 1.52, 0.55],
  ['Stairs', 'stairs', 0.95, 1.45, 1.4],
  ['Door', 'door', 0.9, 0.12, 2.0],
  ['Window', 'window', 1.2, 0.12, 1.2],
  ['Wall', 'wall', 1.8, 0.1, 2.4],
  ['Custom box', 'box', 1.0, 1.0, 1.0],
].map(([name, model, w, d, h]) => ({ name, model, w, d, h }));

/** The kind of an item; layouts saved before kinds existed are matched by name. */
export const kindOf = (item) =>
  item.model ?? FURNITURE.find((f) => f.name === item.name)?.model ?? 'box';

export const isStructure = (item) => ['wall', 'door', 'window', 'opening'].includes(kindOf(item));
