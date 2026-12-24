# Room Planner AR

Plan room layouts with your phone camera. Runs in Chrome on ARCore-capable Android phones.

- **Scan room:** aim at each floor corner, tap *Mark corner*, then *Close room*.
- **Add by size:** add a rectangular room, optionally as a planned addition.
- **Arrange:** drag rooms and furniture, resize and rotate furniture.
- **View in AR:** tap a saved room's first two corners to see the layout full size.

Layouts are saved on the phone. *Back up* downloads a copy.
Camera measurements are estimates: check with a tape measure before buying or building.

## Run

No build step. Serve this folder over HTTPS (for example GitHub Pages: Settings → Pages → Deploy from a branch → `main`, `/ (root)`).

Tests: `npm test`
