// Typical sizes in metres: width, depth, height. Editable after adding.
export const FURNITURE = [
  ['Queen bed', 1.52, 2.03, 0.6],
  ['King bed', 1.93, 2.03, 0.6],
  ['Twin bed', 0.97, 1.9, 0.6],
  ['Sofa', 2.1, 0.9, 0.85],
  ['Armchair', 0.85, 0.85, 0.85],
  ['Coffee table', 1.1, 0.6, 0.45],
  ['Dining table', 1.6, 0.9, 0.75],
  ['Desk', 1.4, 0.7, 0.75],
  ['Dresser', 1.5, 0.5, 0.8],
  ['Wardrobe', 1.2, 0.6, 2.0],
  ['Bookshelf', 0.8, 0.3, 1.8],
  ['TV stand', 1.6, 0.4, 0.5],
  ['Door', 0.9, 0.12, 2.0],
  ['Window', 1.2, 0.12, 1.2],
  ['Custom box', 1.0, 1.0, 1.0],
].map(([name, w, d, h]) => ({ name, w, d, h }));
