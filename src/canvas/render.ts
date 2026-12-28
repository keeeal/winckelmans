import { turn } from "./view";
import {
  type P,
  type Poly,
  add,
  sub,
  mul,
  dot,
  normal,
  dir,
  edges,
} from "../geometry/geometry.ts";
import { type BoundaryLine, jointAngles } from "../geometry/boundaries.ts";
import { swatchUrl, type Colour } from "../catalogue";
import type { Doc, Tile } from "./editor";

function path(c: CanvasRenderingContext2D, p: Poly) {
  c.beginPath();
  c.moveTo(p[0][0], p[0][1]);
  for (let { a, b } of edges(p)) {
    if (!a.arc) c.lineTo(b[0], b[1]);
    else {
      let { center, r, sign } = a.arc;
      let angle = (p: P) => Math.atan2(p[1] - center[1], p[0] - center[0]);
      c.arc(center[0], center[1], r, angle(a), angle(b), sign < 0);
    }
  }
  c.closePath();
}
const images = new Map<string, HTMLImageElement>();
function paint(
  c: CanvasRenderingContext2D,
  p: Poly,
  col: Colour,
  line: string,
  width: number,
  redraw: () => void,
) {
  path(c, p);
  c.fillStyle = col.hex;
  if (col.speckled || col.decorated) {
    const url = swatchUrl(col);
    let img = images.get(url);
    if (!img) {
      img = new Image();
      images.set(url, img);
      img.onload = redraw;
      img.src = url;
    }
    if (img.naturalWidth) {
      const pattern = c.createPattern(img, "repeat")!;
      if (col.decorated) {
        // Map the image axes onto the two edges meeting at the first corner.
        const [x, y] = p[0];
        const [a, b] = sub(p[1], p[0]);
        const [d, e] = sub(p[3], p[0]);
        pattern.setTransform(
          new DOMMatrix([a, b, d, e, x, y]).scale(
            1 / img.naturalWidth,
            1 / img.naturalHeight,
          ),
        );
      } else pattern.setTransform(new DOMMatrix().scale(0.25));
      c.fillStyle = pattern;
    }
  }
  c.fill();
  c.lineWidth = width;
  c.strokeStyle = line;
  c.stroke();
}
type Frame = {
  turns: number;
  canvas: HTMLCanvasElement;
  origin: P;
  scale: number;
  pointer: P;
  doc: Doc;
  selected?: BoundaryLine;
  selectedTiles: Set<Tile>;
  marqueeStart?: P;
  dimensions: boolean;
  proposal?: {
    preview: BoundaryLine[];
    blocked: boolean;
    target: P;
    rotation?: number;
  };
  anchor?: P;
  heldLinePoint?: P;
  cursor: string;
  visibleTiles: Tile[];
  preview?: { p: Poly; pos: P; angle: number; colour: Colour };
};

function drawBoundary(c: CanvasRenderingContext2D, frame: Frame) {
  const {
    canvas,
    origin,
    scale,
    pointer,
    doc,
    selected,
    dimensions,
    proposal,
    anchor,
    heldLinePoint,
  } = frame;
  if (!doc.lines.length && !proposal) return;
  c.save();
  c.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  const screen = (p: P) => add(origin, mul(turn(p, frame.turns), scale));
  const label = (p: P, text: string, dark = false) => {
    c.font = "bold 13px system-ui";
    const width = c.measureText(text).width + 16;
    const x = Math.max(
      width / 2 + 3,
      Math.min(canvas.clientWidth - width / 2 - 3, p[0]),
    );
    const y = Math.max(14, Math.min(canvas.clientHeight - 14, p[1]));
    c.fillStyle = dark ? "#183632" : "#ffffffef";
    c.beginPath();
    c.roundRect(x - width / 2, y - 12, width, 24, 6);
    c.fill();
    c.fillStyle = dark ? "white" : "#183632";
    c.textAlign = "center";
    c.fillText(text, x, y + 4);
  };
  const active = proposal?.preview ?? [];
  const lines = [...doc.lines, ...active];
  const rectCenter =
    active.length === 4
      ? screen(mul(add(active[0].a, active[1].b), 0.5))
      : undefined;
  c.lineCap = "round";
  for (const line of lines) {
    const a = screen(line.a),
      b = screen(line.b);
    c.beginPath();
    c.moveTo(a[0], a[1]);
    c.lineTo(b[0], b[1]);
    c.setLineDash(line.guide ? [10, 9] : []);
    if (selected === line) {
      c.strokeStyle = "#00ac88";
      c.lineWidth = 9;
      c.stroke();
    }
    c.strokeStyle =
      active.includes(line) && proposal?.blocked ? "#be3924" : "black";
    c.lineWidth = line.guide ? 3 : 5;
    c.stroke();
  }
  c.setLineDash([]);
  for (const line of lines) {
    if (!dimensions && !active.includes(line) && selected !== line) continue;
    const m = screen(mul(add(line.a, line.b), 0.5));
    if (
      !active.includes(line) &&
      (m[0] < 0 ||
        m[1] < 0 ||
        m[0] > canvas.clientWidth ||
        m[1] > canvas.clientHeight)
    )
      continue;
    const n = turn(normal(dir(line.angle)), frame.turns);
    const text = line.mm + " mm";
    c.font = "bold 13px system-ui";
    const clearance =
      Math.abs(n[0]) * (c.measureText(text).width / 2 + 8) +
      Math.abs(n[1]) * 12 +
      10;
    const gap =
      active.includes(line) && line.mm * scale < 130
        ? clearance + 36
        : clearance;
    const flip =
      rectCenter && active.includes(line)
        ? dot(n, sub(m, rectCenter)) < 0
        : n[1] > 0;
    let at = add(m, mul(n, flip ? -gap : gap));
    if (at[0] < 42 || at[0] > canvas.clientWidth - 42 || at[1] < 15)
      at = sub(m, sub(at, m));
    label(at, text);
  }
  const placed: { x: number; y: number }[] = [];
  for (const { at, start: worldStart, degrees } of jointAngles(
    doc.lines,
    active,
    dimensions,
  )) {
    if (degrees === 180) continue;
    const start = worldStart + 90 * frame.turns;
    const [x, y] = screen(at);
    if (x < 0 || y < 0 || x > canvas.clientWidth || y > canvas.clientHeight)
      continue;
    c.lineWidth = 1.5;
    c.strokeStyle = "#10725f";
    if (degrees === 90) {
      const [dx, dy] = mul(dir(start), 15);
      c.beginPath();
      c.moveTo(x + dx, y + dy);
      c.lineTo(x + dx - dy, y + dy + dx);
      c.lineTo(x - dy, y + dx);
      c.stroke();
      continue;
    }
    const bisector = dir(start + degrees / 2);
    const r = Math.min(
      115,
      Math.max(46, 22 / Math.sin((degrees * Math.PI) / 360)),
    );
    let radius = r;
    const point = () => add([x, y], mul(bisector, radius));
    while (
      radius < r + 180 &&
      placed.some(
        (p) =>
          Math.abs(p.x - point()[0]) < 52 && Math.abs(p.y - point()[1]) < 26,
      )
    )
      radius += 30;
    const [lx, ly] = point();
    placed.push({ x: lx, y: ly });
    c.beginPath();
    c.arc(
      x,
      y,
      radius - 21,
      (start * Math.PI) / 180,
      ((start + degrees) * Math.PI) / 180,
    );
    c.stroke();
    label([lx, ly], degrees + "°");
  }
  if (proposal && anchor && proposal.rotation !== undefined && !active.length) {
    const [x, y] = screen(anchor);
    c.beginPath();
    c.arc(x, y, 4, 0, 2 * Math.PI);
    c.fillStyle = "#10725f";
    c.fill();
  }
  if (proposal && heldLinePoint) {
    const [x, y] = screen(heldLinePoint);
    c.beginPath();
    c.arc(x, y, 7, 0, 2 * Math.PI);
    c.fillStyle = "white";
    c.fill();
    c.strokeStyle = "#10725f";
    c.lineWidth = 2;
    c.stroke();
  }
  if (
    active.length ||
    (proposal && anchor && proposal.rotation !== undefined)
  ) {
    const end = screen(active[1]?.b ?? active[0]?.b ?? proposal!.target);
    c.fillStyle = "#10725f";
    c.beginPath();
    c.arc(end[0], end[1], 4, 0, 2 * Math.PI);
    c.fill();
    const [cx, cy] = heldLinePoint ? end : pointer;
    const above =
      cy >= 35 &&
      !placed.some(
        (p) => Math.abs(p.x - cx) < 48 && Math.abs(p.y - (cy - 22)) < 26,
      );
    label(
      [cx, above ? cy - 22 : cy + 22],
      (proposal?.rotation ?? active[0].angle) + "°",
      true,
    );
  }
  c.restore();
}

export function renderCanvas(frame: Frame, redraw: () => void) {
  const { canvas, scale, origin, doc, selectedTiles, preview } = frame;
  let w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = devicePixelRatio;
  if (
    canvas.width !== Math.round(w * d) ||
    canvas.height !== Math.round(h * d)
  ) {
    canvas.width = w * d;
    canvas.height = h * d;
  }
  let c = canvas.getContext("2d")!;
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, w, h);
  c.fillStyle = "#c7ccc8";
  let step = 25 * scale;
  while (step < 16) step *= 2;
  while (step > 34) step /= 2;
  for (let x = origin[0] % step; x < w; x += step)
    for (let y = origin[1] % step; y < h; y += step) c.fillRect(x, y, 1.4, 1.4);
  c.translate(origin[0], origin[1]);
  const rotation = (frame.turns * Math.PI) / 2;
  c.rotate(rotation);
  c.scale(scale, scale);
  for (let t of frame.visibleTiles) {
    paint(
      c,
      t.p,
      t.col,
      selectedTiles.has(t) ? "#00ac88" : doc.border,
      (selectedTiles.has(t) ? 3 : 1) / scale,
      redraw,
    );
  }
  drawBoundary(c, frame);
  if (frame.marqueeStart) {
    const [x, y] = frame.marqueeStart;
    const [width, height] = sub(frame.pointer, frame.marqueeStart);
    c.setTransform(d, 0, 0, d, 0, 0);
    c.fillStyle = "#13766420";
    c.strokeStyle = "#137664";
    c.lineWidth = 1;
    c.fillRect(x, y, width, height);
    c.strokeRect(x, y, width, height);
  }
  canvas.style.cursor = frame.cursor;
  if (preview) {
    const { pos, angle, colour } = preview;
    c.globalAlpha = 0.55;
    paint(c, preview.p, colour, doc.border, 1 / scale, redraw);
    c.globalAlpha = 1;
    c.translate(pos[0], pos[1]);
    c.rotate(-rotation);
    c.scale(1 / scale, 1 / scale);
    c.textAlign = "center";
    c.font = "bold 13px sans-serif";
    c.fillStyle = "#183632dc";
    c.beginPath();
    c.roundRect(-22, -12, 44, 24, 7);
    c.fill();
    c.fillStyle = "white";
    c.fillText(angle + "°", 0, 5);
  }
}
