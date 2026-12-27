# Winckelmans Tile Studio

[![Tests](https://github.com/keeeal/winckelmans/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/keeeal/winckelmans/actions/workflows/tests.yml)
[![Format](https://github.com/keeeal/winckelmans/actions/workflows/format.yml/badge.svg?branch=main)](https://github.com/keeeal/winckelmans/actions/workflows/format.yml)

Run `make dev` from the repository root and open the URL printed by Vite.
Use Node 24+ with npm and GNU Make. The app uses the checked-in catalogue.
The entry point is `index.html`.

## Layout

- `src/App.tsx` contains the tile library and toolbar. `src/main.tsx` mounts the app.
- `src/canvas/` owns canvas interaction, placement, history and rendering.
- `src/cutter/` contains the cutting workspace and editable measurement labels.
- `src/geometry/` contains the shared geometry algorithms. Coordinates are millimetres and screen tolerances are pixels.
- `data/` holds the generated tile and pattern catalogues. Local images live in `public/swatches/` and `public/patterns/`.
- `tests/` contains geometry tests and the Playwright browser suite.
- [Original implementation plan](docs/PLAN.md) records the initial design.

## Development

Run `make format` for Prettier and Ruff. The Python formatter uses
[uv](https://docs.astral.sh/uv/) via `uvx`. With Ruff already installed,
use `make format RUFF=ruff`. Generated files are excluded.

| Make target  | Action                                                                |
| ------------ | --------------------------------------------------------------------- |
| deps         | Install locked npm dependencies                                       |
| scrape-deps  | Check for Pillow and PyYAML, installing into a local venv if missing  |
| catalogue    | Refresh both catalogues, swatches and pattern images from Winckelmans |
| format       | Format app, tests, scripts, configuration and README                  |
| format-check | Check formatting without rewriting files                              |
| check        | Type-check the app                                                    |
| test         | Run geometry tests                                                    |
| build        | Check, test and build dist/                                           |
| browser      | Build and run the Chromium smoke test                                 |
| reproduce    | Refresh the catalogue and run the browser build and checks            |
| clean        | Remove dist/                                                          |

Catalogue refresh requires curl and Python 3 with Pillow and PyYAML or venv support.
The format diagram is transcribed in `scripts/scrape.py`. Review it manually if the image changes.
Geometry uses modular dimensions and analytic circular arcs with matching radii for complementary shapes.
The manufacturer swatches are for planning and colours may vary.

## Controls

Click to place, scroll to rotate, hold Space and drag to pan, and Ctrl/Cmd-scroll to zoom.
Press Escape to select tiles, then Delete to remove them. When the crosshair appears, move it into free space to bring the preview across an obstacle. The whole tile must fit.
In Cut tile, tap Ctrl to freeze the line, adjust measurements, click within the desired
interval, then choose a piece. Custom brushes and the canvas last until reload.

Choose Boundary → Line and click a start point, then click each successive endpoint.
Lengths round to whole millimetres and directions to whole degrees clockwise from right.
Finish or Enter ends a run without closing it. The ruler toggles saved lengths.
Escape enters selection mode for deleting lines. Parallel tile edges snap on either
side of a line, including at endpoints and midpoints. Tiles may touch lines but cannot straddle them. A red line preview intersects a placed tile and cannot be committed.

In Line mode a green ring marks a snapped endpoint or midpoint. A segment can
join the point exactly only if its angle and length are both whole numbers.
The ruler shows the smaller angle for each pair of incident lines. With the
ruler off, only angles involving the line being drawn are shown.

The cutter defaults to Edge lengths. Both pieces are measured, including true
arc lengths. Their shared edge is labelled once. Lock the cut with Ctrl or
the padlock, edit a green field in millimetres and press Enter. Each edit
moves the line at its current angle and recalculates all other lengths.
Impossible values leave the cut unchanged. For distances to the outer
limits of the remaining tile, select Perpendicular.

For a rectangular boundary, click opposite corners in Rectangle mode. Scroll
or use the arrow keys to rotate the axes about the first corner. Shift uses
multiples of 15°. The second click places four independently selectable
lines in a single undo step. Escape cancels an unfinished rectangle.

### Swatch sources

Plain and speckled samples come from the [colour chart](https://www.winckelmans.com/en/formats-and-colors/). Square product images include grout, which would affect the average colour. The [Encaustics listing](https://www.winckelmans.com/en/decorated-tiles/) links to product pages with variation data. The scraper saves each available original by motif code and variation ID and reports missing images. Each motif starts a new row in the Decorated palette.

### Local projects

Save writes a versioned JSON file with the extension `.tiles`. Load opens a local file and replaces the current design after validation. Projects include placed geometry in millimetres, circular edges, swatch identifiers, boundaries, all custom shapes, the active brush, view, ruler and border settings. Swatches come from the installed catalogue. Undo history and unfinished edits are session only.

Browsers with a native Save As picker let you choose the destination directly. In Firefox, enable **Settings → General → Downloads → Always ask you where to save files** to choose a folder for every download.
