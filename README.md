# Room Planner AR

Plan room layouts with your phone camera. Runs in Chrome on ARCore-capable Android phones.

- **Scan room:** first set the floor on open carpet, then aim at each floor corner, tap *Mark corner*, then *Close room*. Walls are squared to right angles unless you untick the option.
- **Add by size:** add a rectangular room, optionally as a planned addition.
- **Arrange:** drag rooms and furniture, resize and rotate furniture.
- **Square walls:** select a saved room to fix its angles.
- **Join walls:** select a room to share its nearly touching walls with its neighbours. New connected rooms join automatically.
- **Restore measured:** undo squaring or joining.
- **Adjust:** drag a selected room's corners on the plan, or in AR aim at a corner and grab it.
- **Doors and connected rooms:** in AR, mark both sides of a door frame, then add the room behind it.
- **Layouts:** keep several on the phone; *Copy* one to try another arrangement.
- **3D furniture** in AR comes from Kenney's Furniture Kit (CC0). To use your own, add a `.glb`
  to `models/` (front facing Blender's -Y) and name it in `models/models.json`.
- **Shared designs:** files in `designs/`, listed in `designs/index.json`, appear in the app's
  layout list under *Load from GitHub* (picking one you already have offers to replace it). Edits stay on the phone until you *Back up* and upload.
- **3D:** a Sims-style view to turn and zoom. From there, **On a table (AR)** stands a scale
  model on a real table; swipe to turn it and pinch to resize.
- **View in AR:** choose two corners on the plan, mark the same two in the room, and see the layout full size.
  After restoring a backup, this puts it back in place.

**PDF** prints the plan to a standard scale. **CAD (DXF)** is a full-size 2D drawing with layers.

Layouts are saved on the phone. *Back up* downloads a copy.
Camera measurements are estimates: check with a tape measure before buying or building.

## Run

No build step. Serve this folder over HTTPS (for example GitHub Pages: Settings → Pages → Deploy from a branch → `main`, `/ (root)`).

Tests: `npm test`
