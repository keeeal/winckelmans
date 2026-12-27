import {
  type P,
  type Poly,
  add,
  sub,
  mul,
  len,
  dot,
  unit,
  normal,
  dir,
  transform,
  edges,
  intersections,
} from "./geometry.ts";
import { cut, cutVertices } from "./cuts.ts";

type Split = NonNullable<ReturnType<typeof cut>>;
const close = (a: P, b: P) => len(sub(a, b)) < 1e-7;
export type Dimension = {
  a: P;
  b: P;
  mm: number;
  mid: P;
  out: P;
  edit: "start" | "end" | "arc" | "chord" | null;
  shared: boolean;
};

function arcPoint(a: P, mm: number) {
  const { center, sign, r } = a.arc!;
  const start = sub(a, center);
  const angle = Math.atan2(start[1], start[0]) + (sign * mm) / r;
  return add(center, mul(dir((angle * 180) / Math.PI), r));
}

// Each cut part starts and ends at the cut. Its closing edge is shared.
// Combine adjacent spans of a single circular edge before measuring it.
export function dimensions(p: Poly, split: Split): Dimension[] {
  const vertices = cutVertices(p);
  const result: Dimension[] = [];
  for (const part of split.parts) {
    for (let i = 0; i < part.length - 1;) {
      const a = part[i];
      let b = part[++i];
      let mm = len(sub(b, a)),
        mid = mul(add(a, b), 0.5),
        out = normal(unit(sub(a, b)));
      if (a.arc) {
        const { center, r, sign } = a.arc;
        mm = 0;
        for (;;) {
          const u = sub(part[i - 1], center),
            v = sub(b, center);
          mm += r * Math.atan2(Math.abs(dot(normal(u), v)), dot(u, v));
          if (
            !b.arc ||
            !close(b.arc.center, center) ||
            b.arc.sign !== sign ||
            i === part.length - 1
          )
            break;
          b = part[++i];
        }
        mid = arcPoint(a, mm / 2);
        out = mul(unit(sub(mid, center)), sign);
      }
      const start = !vertices.some((v) => close(v, a)),
        end = !vertices.some((v) => close(v, b));
      const edit = start && end ? "arc" : start ? "start" : end ? "end" : null;
      result.push({ a, b, mm, mid, out, edit, shared: false });
    }
  }
  const [a, b] = split.ends;
  // Parallel straight sides keep the chord length constant until the cut
  // reaches a corner. Other chords can be changed by translating the line.
  const supports = split.ends.map((x) =>
    result.find((e) => !e.a.arc && e.edit && (close(e.a, x) || close(e.b, x))),
  );
  const fixed =
    supports[0] &&
    supports[1] &&
    Math.abs(dot(normal(supports[0].out), supports[1].out)) < 1e-10;
  result.push({
    a,
    b,
    mid: mul(add(a, b), 0.5),
    out: normal(unit(sub(b, a))),
    mm: len(sub(b, a)),
    edit: fixed ? null : "chord",
    shared: true,
  });
  return result;
}

// Solve without stepping the line or rounding any coordinates. Verify each
// solution by recutting the actual outline, including concave intervals.
export function resizeEdge(
  p: Poly,
  d: P,
  split: Split,
  edge: Dimension,
  value: number,
) {
  if (!edge.edit || !Number.isFinite(value) || value < 0) return;
  const n = normal(d),
    c = dot(split.ends[0], n);
  // A collapsed side no longer exists in the result, so it cannot be
  // verified by finding a measured side of the requested length.
  if (value === 0) {
    if (edge.edit !== "start" && edge.edit !== "end") return;
    const vertex = edge.edit === "start" ? edge.b : edge.a;
    const intersection = edge.edit === "start" ? edge.a : edge.b;
    const offset = dot(vertex, n);
    const side = close(intersection, split.ends[0]) ? 1 : -1;
    const next = cut(p, d, offset, add(vertex, mul(d, side * 1e-7)));
    // A tangent is a valid guide position but cannot produce two pieces.
    const point =
      next && next.ends.some((x) => close(x, vertex))
        ? mul(add(next.ends[0], next.ends[1]), 0.5)
        : vertex;
    return { offset, point };
  }
  const proposals: { offset: number; point: P }[] = [];
  const propose = (x: P, point: P) =>
    proposals.push({ offset: dot(x, n), point });
  if (edge.edit === "chord") {
    // A chord of length L has one endpoint on the outline and the other
    // on a copy translated by -L along the direction of the cut.
    const shifted = edges(transform(p, mul(d, -value)));
    for (const a of edges(p))
      for (const b of shifted)
        for (const x of intersections(a, b))
          propose(x, add(x, mul(d, value / 2)));
  } else if (edge.edit === "arc") {
    const arc = edge.a.arc;
    if (!arc || value >= 2 * Math.PI * arc.r) return;
    for (const sign of [-1, 1]) {
      const point = add(
        arc.center,
        mul(n, sign * arc.r * Math.cos(value / (2 * arc.r))),
      );
      propose(point, point);
    }
  } else {
    const fromStart = edge.edit === "end";
    const distance = fromStart ? value : edge.mm - value;
    const x = edge.a.arc
      ? arcPoint(edge.a, distance)
      : add(edge.a, mul(unit(sub(edge.b, edge.a)), distance));
    // Pick just inside the segment adjacent to the edited intersection.
    const side = close(fromStart ? edge.b : edge.a, split.ends[0]) ? 1 : -1;
    propose(x, add(x, mul(d, side * 1e-6)));
  }
  const matches = [];
  for (const { offset, point } of proposals) {
    const next = cut(p, d, offset, point);
    if (!next) continue;
    const measured = dimensions(p, next);
    const valid = measured.some((m) => {
      if (Math.abs(m.mm - value) > 1e-7) return false;
      if (edge.edit === "chord") return m.shared;
      if (m.shared || !!m.a.arc !== !!edge.a.arc) return false;
      if (edge.a.arc && (!m.a.arc || !close(m.a.arc.center, edge.a.arc.center)))
        return false;
      if (edge.edit === "arc") return dot(edge.out, m.out) > 0;
      return edge.edit === "start" ? close(m.b, edge.b) : close(m.a, edge.a);
    });
    if (valid) {
      const center = mul(add(next.ends[0], next.ends[1]), 0.5);
      const oldCenter = mul(add(split.ends[0], split.ends[1]), 0.5);
      // Keep edits on the same arm of a concave shape.
      if (
        edge.edit === "chord" &&
        (dot(sub(next.ends[1], split.ends[0]), d) <= 0 ||
          dot(sub(split.ends[1], next.ends[0]), d) <= 0)
      )
        continue;
      matches.push({
        offset,
        point: center,
        travel: Math.abs(offset - c),
        distance: len(sub(center, oldCenter)),
      });
    }
  }
  return matches.sort(
    (a, b) => a.travel - b.travel || a.distance - b.distance,
  )[0];
}
