import { colours, formats, type Colour, type Size } from "./catalogue";
import type { Doc } from "./canvas/editor";
import {
  type P,
  type Poly,
  arc,
  len,
  sub,
  edges,
  dir,
  mul,
} from "./geometry/geometry";

export type Project = {
  doc: Doc;
  customs: Poly[];
  kind: string;
  size: Size;
  colour: Colour;
  standardColour: Colour;
  angle: number;
  dimensions: boolean;
  center: P;
  scale: number;
};

const key = (c: Colour) => (c.variation ? c.code + "-" + c.variation : c.code);
const palette = new Map(colours.map((c) => [key(c), c]));
// Array properties like point.arc are otherwise dropped by JSON.stringify.
function encode(p: Poly) {
  return p.map((v) => (v.arc ? [v[0], v[1], v.arc] : [v[0], v[1]]));
}
export function serialize(project: Project) {
  const { doc, customs, colour, standardColour, ...settings } = project;
  return JSON.stringify({
    format: "Tile Studio",
    version: 1,
    ...settings,
    colour: key(colour),
    standardColour: key(standardColour),
    border: doc.border,
    lines: doc.lines,
    customs: customs.map(encode),
    tiles: doc.tiles.map((t) => ({ colour: key(t.col), points: encode(t.p) })),
  });
}
function check(ok: unknown): asserts ok {
  if (!ok)
    throw new Error("This file contains invalid Tile Studio project data.");
}
function point(v: unknown): P {
  check(
    Array.isArray(v) &&
      v.length === 2 &&
      v.every((n) => Number.isFinite(n) && Math.abs(n) < 1e12),
  );
  return [v[0], v[1]];
}
function polygon(data: unknown): Poly {
  check(Array.isArray(data) && data.length >= 2 && data.length <= 10000);
  const p = data.map((v) => {
    check(Array.isArray(v) && (v.length === 2 || v.length === 3));
    const a = point(v.slice(0, 2));
    if (v.length === 2) return a;
    const curve = v[2];
    check(
      curve &&
        Number.isFinite(curve.r) &&
        curve.r > 0 &&
        (curve.sign === 1 || curve.sign === -1),
    );
    return arc(a, point(curve.center), curve.r, curve.sign);
  });
  check(p.length >= 3 || p.some((v) => v.arc));
  for (const { a, b } of edges(p)) {
    check(len(sub(a, b)) > 0);
    if (a.arc) {
      const { center, r } = a.arc;
      for (const v of [a, b]) check(Math.abs(len(sub(v, center)) - r) < 1e-5);
    }
  }
  return p;
}
function colourFor(id: string) {
  const c = palette.get(id);
  if (!c)
    throw new Error("A swatch in this project is missing from the catalogue.");
  return c;
}
export function deserialize(text: string): Project {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }
  check(data?.format === "Tile Studio");
  if (data.version !== 1)
    throw new Error("Unsupported Tile Studio project version.");
  const { kind, size, angle, dimensions, scale, border } = data;
  check(
    Array.isArray(data.customs) &&
      Array.isArray(data.tiles) &&
      Array.isArray(data.lines),
  );
  const customs: Poly[] = data.customs.map(polygon);
  check(
    typeof kind === "string" &&
      (Object.hasOwn(formats, kind)
        ? formats[kind].includes(size)
        : size === 0 && customs.some((_, i) => kind === "Custom " + (i + 1))),
  );
  check(
    Number.isInteger(angle) &&
      angle >= 0 &&
      angle < 360 &&
      typeof dimensions === "boolean" &&
      Number.isFinite(scale) &&
      scale > 0 &&
      scale <= 40,
  );
  check(border === "white" || border === "black");
  const colour = colourFor(data.colour),
    standardColour = colourFor(data.standardColour);
  check(!standardColour.decorated && (!colour.decorated || kind === "Square"));
  const doc: Doc = {
    border,
    lines: data.lines.map((line: Record<string, unknown>) => {
      check(line);
      const { mm, angle } = line;
      check(
        typeof mm === "number" &&
          Number.isSafeInteger(mm) &&
          mm > 0 &&
          typeof angle === "number" &&
          Number.isInteger(angle) &&
          angle >= 0 &&
          angle < 360,
      );
      const a = point(line.a),
        b = point(line.b);
      check(len(sub(sub(b, a), mul(dir(angle), mm))) < 1e-5);
      check(line.guide === undefined || typeof line.guide === "boolean");
      return { a, b, angle, mm, guide: line.guide };
    }),
    tiles: data.tiles.map((tile: { colour: string; points: unknown }) => {
      check(tile);
      const p = polygon(tile.points),
        col = colourFor(tile.colour);
      check(!col.decorated || p.length === 4);
      return { p, col };
    }),
  };
  return {
    doc,
    customs,
    kind,
    size,
    angle,
    dimensions,
    scale,
    center: point(data.center),
    colour,
    standardColour,
  };
}
