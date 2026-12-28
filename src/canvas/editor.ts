import { turn } from "./view";
import type { Project } from "../project";
import {
  type P,
  type Poly,
  center,
  add,
  sub,
  mul,
  len,
  dir,
  transform,
  range,
  box,
  boundary,
  inside,
} from "../geometry/geometry.ts";
import { shape } from "../geometry/shapes.ts";
import { sweep, slide } from "../geometry/collision.ts";
import {
  type BoundaryLine,
  boundaryLine,
  rectangleLines,
  lineDistance,
  lineTarget,
} from "../geometry/boundaries.ts";
import { snap } from "../geometry/snapping.ts";
import { stepAngle } from "../geometry/rotation.ts";
import RBush from "rbush";
import { sameShape } from "../geometry/match.ts";
import { formats, colours, type Size, type Colour } from "../catalogue";
import { arrowStep, rotationWheel } from "../input";
import { renderCanvas } from "./render";

export type Tile = { p: Poly; col: Colour };
export type Doc = { tiles: Tile[]; border: string; lines: BoundaryLine[] };
type Mode = "place" | "select" | "pan" | "line" | "rectangle";
export const DEFAULT_SCALE = 1.6;

// Pointer movement redraws the canvas without a React render. Notify the
// sidebar and toolbar only when their displayed state changes.
export function createEditor(refresh: () => void) {
  let canvas: HTMLCanvasElement,
    scale = DEFAULT_SCALE,
    turns = 0,
    origin: P = [0, 0],
    pointer: P = [0, 0],
    pos: P | null = null,
    angle = 0,
    mode: Mode = "place",
    kind = "Square",
    size: Size = 50,
    colour = colours[10],
    standardColour = colour,
    visible = false,
    space = false,
    drag = false;

  let anchor: P | undefined,
    dimensions = true,
    guideMode = false,
    replacing = false,
    squaresOnly = false;

  let doc: Doc = { tiles: [], border: "white", lines: [] },
    past: Doc[] = [],
    future: Doc[] = [],
    selected: Tile | BoundaryLine | undefined;
  const index = new RBush<ReturnType<typeof box> & { tile: Tile }>();
  const customs: Record<string, Poly> = {};
  // Outlines are immutable. Reuse the same local coordinates until a new brush is selected.
  let outline = shape(kind, size);
  function brush() {
    return outline;
  }
  function change(next: Doc, appended?: Tile) {
    past.push(doc);
    future = [];
    if (next.tiles === doc.tiles && next.lines === doc.lines) {
      doc = next;
      update();
      return;
    }
    load(next, appended);
  }

  function load(next: Doc, appended?: Tile) {
    replacing = false;
    const rebuild = next.tiles !== doc.tiles;
    doc = next;
    const previous = selected;
    selected =
      previous && "p" in previous
        ? doc.tiles.find((t) => t.p === previous.p)
        : undefined;
    if (selected) useColour(selected.col);
    pos = null;
    if (appended) index.insert({ ...box(appended.p), tile: appended });
    else if (rebuild)
      index.clear().load(doc.tiles.map((tile) => ({ ...box(tile.p), tile })));
    update();
  }

  function history(redo = false) {
    let next = (redo ? future : past).pop();
    if (next) {
      if (
        mode === "line" &&
        Math.abs(next.lines.length - doc.lines.length) === 1
      ) {
        const line = redo ? next.lines.at(-1) : doc.lines.at(-1);
        anchor = redo ? line?.b : line?.a;
      } else if (next.lines !== doc.lines) anchor = undefined;
      (redo ? past : future).push(doc);
      load(next);
    }
  }

  function remove() {
    if (selected && "mm" in selected)
      change({ ...doc, lines: doc.lines.filter((l) => l !== selected) });
    else if (selected)
      change({ ...doc, tiles: doc.tiles.filter((t) => t !== selected) });
  }
  // Expand once for both tile and boundary queries. Movement can travel
  // farther than the current viewport in one pointer event.
  function searchBounds(p: Poly, padding = 0, motion: P = [0, 0]) {
    const bounds = box(p);
    return {
      minX: bounds.minX - padding + Math.min(0, motion[0]),
      minY: bounds.minY - padding + Math.min(0, motion[1]),
      maxX: bounds.maxX + padding + Math.max(0, motion[0]),
      maxY: bounds.maxY + padding + Math.max(0, motion[1]),
    };
  }

  function nearby(p: Poly, padding = 0) {
    return index.search(searchBounds(p, padding)).map((t) => t.tile.p);
  }

  function obstacles(p: Poly, padding = 0, motion: P = [0, 0]) {
    const bounds = searchBounds(p, padding, motion);
    const result = index.search(bounds).map((t) => t.tile.p);
    for (const { a, b, guide } of doc.lines) {
      if (guide) continue;
      if (
        Math.max(a[0], b[0]) < bounds.minX ||
        Math.min(a[0], b[0]) > bounds.maxX ||
        Math.max(a[1], b[1]) < bounds.minY ||
        Math.min(a[1], b[1]) > bounds.maxY
      )
        continue;
      result.push([a, b]);
    }
    return result;
  }

  function world(x: P) {
    return mul(turn(sub(x, origin), -turns), 1 / scale);
  }

  function setMode(m: Mode) {
    anchor = undefined;
    heldLinePoint = undefined;
    if (m === "rectangle") rectangleAngle = 0;
    replacing = false;
    mode = m;
    pos = null;
    selected = undefined;
    update();
  }
  let snapped: P | undefined,
    vertex = false;
  function covers(p: Poly, x: P) {
    return inside(p, x) || boundary(p, x);
  }

  function detached() {
    if (!pos) return true;
    const target = world(pointer);
    return (
      len(sub(target, pos)) > 1e-8 &&
      !covers(transform(brush(), pos, angle), target)
    );
  }
  // A pocket may have exactly the brush's dimensions. Allow the same small
  // endpoint tolerance as normal snapping when looking for a legal landing.
  function landing(base: Poly, target: P) {
    const candidate = transform(base, target);
    const local = obstacles(candidate, 7 / scale);
    if (local.some((q) => covers(q, target))) return;
    if (sweep(candidate, [0, 0], local).time === 1) return target;
    let closest = 7 / scale,
      result: P | undefined;
    for (const q of local)
      for (const fixed of q)
        for (const moving of candidate) {
          const shift = sub(fixed, moving),
            distance = len(shift);
          if (distance >= closest) continue;
          const placed = transform(candidate, shift);
          if (
            covers(placed, target) &&
            sweep(placed, [0, 0], local).time === 1
          ) {
            closest = distance;
            result = add(target, shift);
          }
        }
    return result;
  }

  function move() {
    const target = world(pointer),
      base = transform(brush(), [0, 0], angle);
    if (pos) {
      const start = pos;
      pos = add(
        start,
        slide(transform(base, start), sub(target, start), (tile, step) =>
          obstacles(tile, 0, step),
        ),
      );
    }
    if (detached()) {
      const destination = landing(base, target);
      if (destination) {
        pos = destination;
        snapped = undefined;
        vertex = false;
      }
    }
    if (!pos) return;
    const p = transform(base, pos);
    const result = snap(
      p,
      nearby(p, 20 / scale),
      scale,
      snapped,
      vertex,
      doc.lines,
    );
    pos = add(pos, result.adjust);
    snapped = result.next;
    vertex = result.corner;
  }

  function rotate(step: number) {
    const delta = stepAngle(angle, step) - angle;
    let next = angle;
    for (let i = 0; i < Math.abs(delta); i++) {
      let a = (next + Math.sign(delta) + 360) % 360;
      if (pos) {
        let p = transform(brush(), pos, a);
        if (sweep(p, [0, 0], obstacles(p)).time < 1) return;
      }
      next = a;
    }
    angle = next;
    if (pos) move();
    update();
  }

  function zoom(
    k: number,
    x: P = [canvas.clientWidth / 2, canvas.clientHeight / 2],
  ) {
    let w = world(x);
    scale = Math.min(40, Math.max(0.03, scale * k));
    origin = sub(x, mul(turn(w, turns), scale));
    update();
  }

  function fit() {
    let w = canvas.clientWidth,
      h = canvas.clientHeight,
      b = { ...index.toJSON() };
    for (const line of doc.lines)
      for (const [x, y] of [line.a, line.b]) {
        b.minX = Math.min(x, b.minX);
        b.maxX = Math.max(x, b.maxX);
        b.minY = Math.min(y, b.minY);
        b.maxY = Math.max(y, b.maxY);
      }
    if (doc.tiles.length || doc.lines.length) {
      const [width, height] = turn([b.maxX - b.minX, b.maxY - b.minY], turns);
      scale = Math.min(
        10,
        Math.max(1, w - 120) / Math.abs(width),
        Math.max(1, h - 150) / Math.abs(height),
      );
      const center = turn(
        [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2],
        turns,
      );
      origin = sub([w / 2, h / 2], mul(center, scale));
    } else {
      scale = DEFAULT_SCALE;
      origin = [w / 2, h / 2];
    }
    update();
  }
  let heldLinePoint: P | undefined;
  let lineShift = false;
  let lineCtrl = false;
  let rectangleAngle = 0;
  function drawingBoundary() {
    return mode === "line" || mode === "rectangle";
  }

  function rectangleRotation() {
    return lineShift
      ? (Math.round(rectangleAngle / 15) * 15) % 360
      : rectangleAngle;
  }

  function lineProposal() {
    const cursor = world(pointer);
    const rotation = mode === "rectangle" ? rectangleRotation() : undefined;
    const lengthStep = lineCtrl ? 10 : 1;
    heldLinePoint = lineTarget(
      doc.lines,
      cursor,
      scale,
      anchor,
      heldLinePoint,
      lineShift,
      rotation,
      lengthStep,
    );
    const target = heldLinePoint ?? cursor;
    let preview: BoundaryLine[] = [];
    if (anchor) {
      if (rotation !== undefined)
        preview = rectangleLines(anchor, target, rotation, lengthStep);
      else {
        const line = boundaryLine(anchor, target, lineShift, lengthStep);
        if (line.mm) {
          if (heldLinePoint) line.b = heldLinePoint;
          preview = [line];
        }
      }
    }
    if (guideMode) {
      for (const line of preview) line.guide = true;
      return { target, preview, blocked: false, rotation };
    }
    const blocked = anchor
      ? preview.some((line) =>
          nearby([line.a, line.b]).some(
            (p) => sweep(p, [0, 0], [[line.a, line.b]]).time < 1,
          ),
        )
      : nearby([target]).some((p) => inside(p, target));
    return { target, preview, blocked, rotation };
  }

  function draw() {
    if (!canvas) return;
    const proposal =
      drawingBoundary() && visible && !space && !drag
        ? lineProposal()
        : undefined;
    const cursor = drag
      ? "grabbing"
      : space || mode === "pan"
        ? "grab"
        : mode === "select"
          ? "default"
          : (drawingBoundary() ? !heldLinePoint : detached())
            ? "crosshair"
            : "none";

    const preview =
      pos && visible && mode === "place" && !space
        ? { p: transform(brush(), pos, angle), pos, angle, colour }
        : undefined;
    const visibleTiles = index
      .search(
        box([world([0, 0]), world([canvas.clientWidth, canvas.clientHeight])]),
      )
      .map((t) => t.tile);
    renderCanvas(
      {
        canvas,
        turns,
        origin,
        scale,
        doc,
        selected,
        dimensions,
        anchor,
        heldLinePoint,
        pointer,
        proposal,
        preview,
        cursor,
        visibleTiles,
      },
      draw,
    );
  }
  let frame = 0;
  function update() {
    refresh();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }

  function bind(element: HTMLCanvasElement) {
    function rotateTool(step: number) {
      if (mode === "rectangle") {
        rectangleAngle = (stepAngle(rectangleAngle, step) + 360) % 360;
        draw();
      } else rotate(step);
    }
    const wheelStep = rotationWheel();
    canvas = element;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    function locate(e: MouseEvent) {
      lineShift = e.shiftKey;
      lineCtrl = e.ctrlKey;
      let b = canvas.getBoundingClientRect();
      pointer = [e.clientX - b.left, e.clientY - b.top];
    }
    canvas.onpointermove = (e) => {
      visible = true;
      if (drag) origin = add(origin, [e.movementX, e.movementY]);
      locate(e);
      if (mode === "place" && !drag && !space) move();
      draw();
    };
    canvas.onpointerleave = () => {
      visible = false;
      draw();
    };
    canvas.onpointerdown = (e) => {
      locate(e);
      visible = true;
      if (space || e.button === 1 || mode === "pan") {
        drag = true;
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button !== 0) return;
      if (drawingBoundary()) {
        const { target, preview, blocked } = lineProposal();
        if (blocked) {
          draw();
          return;
        }
        heldLinePoint = undefined;
        if (!anchor) {
          anchor = target;
          update();
        } else {
          if (!preview.length) return;
          anchor = mode === "rectangle" ? undefined : preview[0].b;
          change({ ...doc, lines: [...doc.lines, ...preview] });
        }
        return;
      }
      if (mode === "select") {
        replacing = false;
        selected =
          doc.lines.find((l) => lineDistance(l, world(pointer)) * scale <= 6) ??
          doc.tiles.find((t) => inside(t.p, world(pointer)));
        if (selected && "p" in selected) selectBrush(selected);
        update();
        return;
      }
      // Commit the displayed preview without resolving pointer movement again.
      if (!pos) move();
      if (!pos) {
        draw();
        return;
      }
      let old = pos,
        p = transform(brush(), pos, angle);
      if (sweep(p, [0, 0], obstacles(p)).time < 1) return;
      const tile = { p, col: colour };
      placedBrushes.set(p, { kind, size });
      change({ ...doc, tiles: [...doc.tiles, tile] }, tile);
      for (let a of [0, 90, 180, 270, 45, 135, 225, 315]) {
        let d = dir(a),
          [lo, hi] = range(p, d),
          delta = mul(d, hi - lo),
          q = transform(p, delta);
        if (sweep(q, [0, 0], obstacles(q)).time === 1) {
          pos = add(old, delta);
          break;
        }
      }
      draw();
    };
    canvas.onlostpointercapture = canvas.onpointerup = () => {
      drag = false;
      draw();
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      locate(e);
      if (mode === "line") return;
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * 0.002), pointer);
      else if (mode === "place" || mode === "rectangle") {
        const step = wheelStep(e.deltaY, e.shiftKey);
        if (step) rotateTool(step);
      }
    };
    function setModifiers(shift: boolean, ctrl: boolean) {
      if (lineShift === shift && lineCtrl === ctrl) return;
      lineShift = shift;
      lineCtrl = ctrl;
      if (drawingBoundary()) draw();
    }
    const onBlur = () => {
      space = false;
      drag = false;
      setModifiers(false, false);
      draw();
    };
    const keydown = (e: KeyboardEvent) => {
      setModifiers(e.shiftKey, e.ctrlKey);
      if (document.querySelector("dialog[open]")) return;
      const step = mode === "place" || mode === "rectangle" ? arrowStep(e) : 0;
      if (step) rotateTool(step);
      if (e.code === "Space") {
        space = true;
        e.preventDefault();
        draw();
      }
      if (mode === "line" && e.key === "Enter") {
        anchor = undefined;
        update();
      }
      if (e.key === "Escape") setMode("select");
      if (["Backspace", "Delete"].includes(e.key)) remove();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        history(e.shiftKey);
      }
    };
    const keyup = (e: KeyboardEvent) => {
      setModifiers(e.shiftKey, e.ctrlKey);
      if (e.code === "Space") {
        space = false;
        draw();
      }
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    fit();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      canvas.onpointerdown =
        canvas.onpointermove =
        canvas.onpointerup =
        canvas.onpointerleave =
        canvas.onlostpointercapture =
        canvas.onwheel =
          null;
    };
  }

  const placedBrushes = new WeakMap<Poly, { kind: string; size: Size }>();
  function useColour(next: Colour) {
    if (next.decorated && kind !== "Square") {
      kind = "Square";
      size = 50;
      outline = shape(kind, size);
      angle = 0;
    }
    colour = next;
    if (!next.decorated) standardColour = next;
  }

  function identify(p: Poly) {
    const known = placedBrushes.get(p);
    if (known) return known;
    for (const [kind, sizes] of Object.entries(formats))
      for (const size of sizes)
        if (sameShape(p, shape(kind, size))) return { kind, size };
    for (const [kind, outline] of Object.entries(customs))
      if (sameShape(p, outline)) return { kind, size: 0 };
    // Imported designs can contain a cut piece without a saved brush.
    const kind = "Custom " + (Object.keys(customs).length + 1);
    customs[kind] = center(p);
    return { kind, size: 0 };
  }

  function selectBrush(tile: Tile) {
    ({ kind, size } = identify(tile.p));
    outline = customs[kind] ?? shape(kind, size);
    angle = 0;
    useColour(tile.col);
  }

  function pick(k: string, s: Size) {
    if (k !== "Square") colour = standardColour;
    kind = k;
    size = s;
    outline = customs[k] ?? shape(kind, size);
    angle = 0;
    setMode("place");
  }
  const viewportCenter = (): P => [
    canvas.clientWidth / 2,
    canvas.clientHeight / 2,
  ];
  function project(): Project {
    return {
      doc,
      customs: Object.values(customs),
      kind,
      size,
      colour,
      standardColour,
      angle,
      dimensions,
      scale,
      center: world(viewportCenter()),
    };
  }
  function restore(saved: Project) {
    const shapes = Object.fromEntries(
      saved.customs.map((p, i) => ["Custom " + (i + 1), p]),
    );
    const nextBrush = shapes[saved.kind] ?? shape(saved.kind, saved.size);
    for (const key of Object.keys(customs)) delete customs[key];
    Object.assign(customs, shapes);
    ({ kind, size, colour, standardColour, angle, dimensions, scale } = saved);
    turns = 0;
    origin = sub(viewportCenter(), mul(saved.center, scale));
    outline = nextBrush;
    past = [];
    future = [];
    mode = "place";
    guideMode = false;
    anchor = heldLinePoint = snapped = undefined;
    vertex = visible = drag = space = lineShift = lineCtrl = false;
    rectangleAngle = 0;
    load(saved.doc);
  }
  return {
    project,
    rotateView() {
      const center = viewportCenter();
      origin = add(center, turn(sub(origin, center), 1));
      turns = (turns + 1) % 4;
      draw();
    },
    restore,
    bind,
    brush,
    pick,
    setMode,
    fit,
    history,
    remove,
    zoom,
    customs,
    snapshot: () => ({
      kind,
      size,
      colour,
      doc,
      mode,
      dimensions,
      guideMode,
      anchor,
      replacing,
      canDecorate: replacing ? squaresOnly : kind === "Square",
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      selected,
      scale,
    }),
    finishLine() {
      anchor = undefined;
      update();
    },
    toggleGuides() {
      guideMode = !guideMode;
      update();
    },
    toggleDimensions() {
      dimensions = !dimensions;
      update();
    },
    setBorder(border: string) {
      change({ ...doc, border });
    },
    selectLegendColour(source: Colour) {
      const cancel = replacing && colour === source;
      setMode("select");
      if (cancel) return;
      const squares = formats.Square.map((size) => shape("Square", size));
      squaresOnly = doc.tiles.every(
        (t) =>
          t.col !== source || squares.some((square) => sameShape(t.p, square)),
      );
      replacing = true;
      useColour(source);
      update();
    },
    selectColour(next: Colour) {
      if (replacing) {
        if (next.decorated && !squaresOnly) return;
        const source = colour;
        replacing = false;
        useColour(next);
        if (source === next) update();
        else
          change({
            ...doc,
            tiles: doc.tiles.map((t) =>
              t.col === source ? { ...t, col: next } : t,
            ),
          });
        return;
      }
      useColour(next);
      if (selected && "p" in selected) {
        if (selected.col !== next)
          change({
            ...doc,
            tiles: doc.tiles.map((t) =>
              t === selected ? { ...t, col: next } : t,
            ),
          });
        return;
      }
      if (mode !== "place") setMode("place");
      else update();
    },
    addCustom(p: Poly) {
      const name = "Custom " + (Object.keys(customs).length + 1);
      customs[name] = p;
      pick(name, 0);
    },
  };
}
