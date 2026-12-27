import { ProjectFiles } from "./ProjectFiles";
import { useState, useEffect, useRef } from "react";
import {
  Undo2,
  Redo2,
  Trash2,
  Scissors,
  Minus,
  Plus,
  Maximize,
  MousePointer2,
  Hand,
  PanelLeft,
  X,
  Check,
  Grid2X2,
  HelpCircle,
  Slash,
  RectangleHorizontal,
  Ruler,
} from "lucide-react";
import { type Poly, box, outline } from "./geometry/geometry.ts";
import { shape } from "./geometry/shapes.ts";
import { Cutter } from "./cutter/Cutter";
import { createEditor, DEFAULT_SCALE } from "./canvas/editor";
import { formats, colours, swatchUrl } from "./catalogue";
import { icon } from "./icon";

function preview(p: Poly) {
  let b = box(p);
  return (
    <svg
      width="28"
      height="28"
      viewBox={[b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY].join(" ")}
    >
      <path fill="currentColor" d={outline(p)} />
    </svg>
  );
}

export function App() {
  let [, render] = useState(0),
    [modal, show] = useState(""),
    [group, groupSet] = useState("Plain");
  const [closed, setClosed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [editor] = useState(() => createEditor(() => render((i) => i + 1)));
  useEffect(() => editor.bind(canvas.current!), [editor]);
  const {
    kind,
    size,
    colour,
    doc,
    mode,
    dimensions,
    guideMode,
    anchor,
    canUndo,
    canRedo,
    selected,
    scale,
  } = editor.snapshot();
  const { setMode, fit, pick, history, remove, zoom, customs } = editor;

  const groups =
    kind === "Square"
      ? ["Plain", "Speckled", "Decorated"]
      : ["Plain", "Speckled"];
  const palette = groups.includes(group)
    ? group
    : colour.speckled
      ? "Speckled"
      : "Plain";
  return (
    <>
      <header inert={!!modal}>
        <span className="logo">❖</span>
        <strong>Winckelmans</strong>
        <span className="brand">Tile Studio</span>
        <ProjectFiles
          current={editor.project}
          restore={(project) => {
            editor.restore(project);
            groupSet(
              project.colour.decorated
                ? "Decorated"
                : project.colour.speckled
                  ? "Speckled"
                  : "Plain",
            );
          }}
        />
        <div className="grow" />
        <small>
          {doc.tiles.length} tile{doc.tiles.length === 1 ? "" : "s"}
        </small>
        {icon("Canvas controls", HelpCircle, () => show("help"))}
      </header>
      <main inert={!!modal}>
        {!closed && (
          <aside>
            <section className="boundaryTools">
              <h3>
                Boundary{" "}
                <small>
                  {doc.lines.length} {doc.lines.length === 1 ? "line" : "lines"}
                </small>
              </h3>
              <div className="boundaryActions">
                <button
                  className={mode === "line" ? "active" : ""}
                  aria-pressed={mode === "line"}
                  onClick={() => setMode(mode === "line" ? "place" : "line")}
                >
                  <Slash size={16} />
                  Line
                </button>
                <button
                  aria-label="Rectangle boundary"
                  className={mode === "rectangle" ? "active" : ""}
                  aria-pressed={mode === "rectangle"}
                  onClick={() =>
                    setMode(mode === "rectangle" ? "place" : "rectangle")
                  }
                >
                  <RectangleHorizontal size={16} />
                  Rectangle
                </button>
                {mode === "line" && (
                  <button
                    className="finishBoundary"
                    disabled={!anchor}
                    onClick={editor.finishLine}
                  >
                    Finish
                  </button>
                )}
                <button
                  title="Draw dashed guides"
                  aria-label="Draw dashed guides"
                  aria-pressed={guideMode}
                  className={guideMode ? "active" : ""}
                  onClick={editor.toggleGuides}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 18 18"
                    aria-hidden="true"
                  >
                    <path
                      d="M2 16L16 2"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeDasharray="3 5"
                    />
                  </svg>
                </button>
                {icon(
                  "Show boundary lengths",
                  Ruler,
                  editor.toggleDimensions,
                  dimensions,
                )}
              </div>
            </section>
            <section>
              <h3>
                Tile shape <small>{kind}</small>
              </h3>
              <div className="shapes">
                {Object.keys(formats).map((k) => (
                  <button
                    key={k}
                    className={kind === k ? "active" : ""}
                    title={k}
                    onClick={() => pick(k, formats[k][0])}
                  >
                    {preview(shape(k, formats[k][0]))}
                  </button>
                ))}
              </div>
              {Object.keys(customs).length > 0 && (
                <>
                  <h3>Custom tiles</h3>
                  <div className="shapes">
                    {Object.entries(customs).map(([k, p]) => (
                      <button
                        key={k}
                        className={k === kind ? "active" : ""}
                        title={k}
                        onClick={() => pick(k, 0)}
                      >
                        {preview(p)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {!customs[kind] && (
                <>
                  <h3>
                    Size <small>mm</small>
                  </h3>
                  <div className="sizes">
                    {formats[kind].map((s) => (
                      <button
                        key={s}
                        className={s === size ? "active" : ""}
                        onClick={() => pick(kind, s)}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <button className="cut" onClick={() => show("cut")}>
                    <Scissors size={16} />
                    Cut tile
                  </button>
                </>
              )}
            </section>
            <section>
              <h3>
                Colour{" "}
                <small>
                  {colour.name} · {colour.code}
                </small>
              </h3>
              <div className="tabs">
                {groups.map((s) => (
                  <button
                    key={s}
                    className={palette === s ? "active" : ""}
                    onClick={() => groupSet(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div
                className={
                  palette === "Decorated" ? "swatches decorated" : "swatches"
                }
              >
                {colours
                  .filter(
                    (c) =>
                      (c.decorated
                        ? "Decorated"
                        : c.speckled
                          ? "Speckled"
                          : "Plain") === palette,
                  )
                  .map((c, index, paletteColours) => (
                    <button
                      key={swatchUrl(c)}
                      style={{
                        background:
                          c.decorated || c.speckled
                            ? `url(${swatchUrl(c)}) center/cover`
                            : c.hex,
                        gridColumnStart:
                          c.decorated &&
                          paletteColours[index - 1]?.code !== c.code
                            ? 1
                            : undefined,
                      }}
                      title={c.name + " · " + c.code}
                      className={colour === c ? "chosen" : ""}
                      onClick={() => editor.selectColour(c)}
                    >
                      {colour === c && <Check size={17} />}
                    </button>
                  ))}
              </div>
            </section>
            <section>
              <h3>Tile borders</h3>
              <div className="tabs">
                {["white", "black"].map((b) => (
                  <button
                    key={b}
                    className={doc.border === b ? "active" : ""}
                    onClick={() => editor.setBorder(b)}
                  >
                    <i style={{ background: b }} />
                    {b}
                  </button>
                ))}
              </div>
            </section>
          </aside>
        )}
        <article>
          <canvas ref={canvas} />
          <div className="bar tools">
            {icon("Toggle library", PanelLeft, () => {
              setClosed(!closed);
            })}
            <em />
            {icon(
              "Place tile",
              Grid2X2,
              () => setMode("place"),
              mode === "place",
            )}
            {icon(
              "Select (Esc)",
              MousePointer2,
              () => setMode("select"),
              mode === "select",
            )}
            {icon("Pan (Space)", Hand, () => setMode("pan"), mode === "pan")}
            <em />
            {icon("Undo", Undo2, () => history(), false, !canUndo)}
            {icon("Redo", Redo2, () => history(true), false, !canRedo)}
            {icon("Delete", Trash2, remove, false, !selected)}
          </div>
          <div className="bar zoom">
            {icon("Zoom out", Minus, () => zoom(0.8))}
            <span>{Math.round((scale / DEFAULT_SCALE) * 100)}%</span>
            {icon("Zoom in", Plus, () => zoom(1.25))}
            <em />
            {icon("Fit design", Maximize, fit)}
          </div>
        </article>
      </main>
      {modal === "cut" && (
        <Cutter
          source={editor.brush()}
          kind={kind}
          size={size}
          colour={colour}
          onSave={editor.addCustom}
          close={() => show("")}
        />
      )}
      {modal === "help" && (
        <dialog open>
          <section>
            <h3>Canvas controls {icon("Close", X, () => show(""))}</h3>
            Click to place a tile. Press Esc, then click a tile to select it.
            <br />
            Press Delete or Backspace to remove the selected tile.
            <br />
            Scroll or ← / → to rotate 1° · Shift steps to multiples of 15°
            <br />
            Drag with the Pan tool, Space or the middle mouse button.
            <br />
            Ctrl / ⌘ + scroll to zoom
            <br />
            Ctrl / ⌘ + Z to undo · Add Shift to redo
            <br />
            When the crosshair appears, move it to an empty space
            <br />
            where the whole tile fits.
            <br />
            Choose Line and click points. Shift constrains directions to 15°
            multiples.
            <br />
            Rectangle uses opposite corners. Scroll to rotate, Shift for 15°.
            <br />
            Hold Ctrl for 10 mm increments on lines and both rectangle sides.
            Combine with Shift to constrain angles too.
            <br />
            A green ring marks a compatible endpoint or midpoint.
            <br />
            Finish or Enter ends a run. Esc switches to selection.
            <br />
            Toggle the dashed line to draw guides with Line or Rectangle. Tiles
            snap to guides and can cross them.
            <br />
            Use the ruler to toggle lengths. Scroll is off in Line mode.
            <br />
            In Cut tile, press Ctrl to lock the line and edit green lengths.
            <br />
            Perpendicular shows distances to the tile’s outer limits.
            <br />
            Click inside the tile to cut, then choose the piece to keep.
          </section>
        </dialog>
      )}
    </>
  );
}
