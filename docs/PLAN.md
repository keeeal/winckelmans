# Winckelmans tile pattern editor

Build a client-side React, TypeScript, Vite and Canvas 2D editor with shared geometry. Keep index.html at the repository root.

## 1. Catalogue and geometry

Scrape https://www.winckelmans.com/en/formats-and-colors/ and cross-check the manufacturer technical catalogue. Extract 32 plain and nine speckled colours with local samples. Record formats and nominal sizes in tiles.yaml. Follow individual products from /en/designs-borders/ and /en/mosaic-combinations/ for patterns.yaml (28 designs, 20 borders and nine mosaics). Allow all colour pairings with availability unverified.

Use exact modular mm internally. Squares labelled 12,20,35,50,70,100,150,200 use 12.5,20,50/√2,50,50√2,100,150,200. Rectangles use 25×50,50×100,50×150,100×200,25×150. Right triangles halve squares with legs labelled 35,50,70,100. Include 120° isosceles and equilateral triangles. Regular hexagons measured across flats share edges with 60° diamonds. Cut corners off 100 and 150 squares by dot side /√2 to fit 35 and 50 dots. Build shuttles from the 70 square and triangular ends, Greek crosses using modular subdivisions. Pair circular cutouts with rounds and matching arcs on stars and lenses where reliable. Preserve precise shared outline geometry for rendering, collision, snapping, measurement and cutting.

Verify repeats of Annandale, Brighton, Bristol, Basket Weave, Church, Diamonds and Hexagons, Eclipse, Honeycomb, Reef Knot, Tetrix, Textile and octagons with dots for closure without overlaps or drift.

## 2. Pattern editor

Full-window infinite neutral workspace, collapsible shape thumbnails, size selector, swatches, name/code, global white (default) or black thin borders, Cut and Custom tiles. No grout. Middle or Space drag pans, Ctrl/Cmd wheel zooms around pointer, fit action. Left click places repeated 55% previews with centred upright angle. Wheel rotates 1°, Shift 15°, wrap 360. Escape selects, click then Delete/Backspace removes. Ctrl/Cmd Z and Shift Z undo/redo placements, deletion and borders independently of camera.

Sweep continuously from last legal preview, stop against solid walls and slide tangentially even on fast motion. No crossing, including rotation. Spawn adjacent after placement. Only facing parallel edges attract within 8 screen px, release at 13. Slide along edge, snap endpoints at 7 and release at 11. Matching arcs use 8/13. Never auto-rotate. Collision takes precedence.

## 3. Cutting

Centred 85% modal over suspended design. Start with original catalogue shape, fit with dimension space. Infinite dashed pointer line, highlight only the continuous interior interval containing pointer. Wheel 1° or Shift 15° modulo 180. Perpendicular dimension arrows to both full remaining outline extrema via normal projections, two decimal mm, full precision internally. Ctrl toggles lock, also button or field focus. Edit integer angle and either distance, updating other. Locked pointer projects onto selected interval.

Only click inside to cut. Sort line intersections and classify intervals. Split outline only at selected chord, preserving unrelated arms and arcs. Reject tangency, boundary or zero area. Freeze until hover and click chooses one connected half. Escape cancels pending cut or unlocks. Successive cuts, independent undo/redo, reset, cancel. After at least one cut add named recentered brush with source and history, select immediately. Multiple brushes in memory until reload, all colours, rotation, collision and snapping. Never edit YAML. Zero kerf.

## 4. Verification

Test modular repeats, parallelism, endpoint release, collision sliding, narrow gaps, rapid motion, constrained rotation, navigation, history and 1000 tiles. Verify horizontal and diagonal bisection, 35/65 and 70.71 measurements, locked numeric entry, disjoint concave intervals, invalid cuts, retained pieces, successive cuts, undo, custom placement and reload. Use viewport culling, spatial indexing and high DPI rendering. Defer saving, export and automatic pattern generation.
