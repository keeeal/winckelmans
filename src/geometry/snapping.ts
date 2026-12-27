import {
  type P,
  type Poly,
  type Edge,
  sub,
  mul,
  len,
  dot,
  unit,
  normal,
  edges,
  cross,
  mid,
  eps,
} from "./geometry.ts";
import { sweep } from "./collision.ts";
import { type BoundaryLine } from "./boundaries.ts";

export function arcSnap(
  p: Poly,
  q: Poly,
  limit: number,
  held?: P,
  release = limit,
) {
  let best: P | undefined, key: P | undefined;
  for (let e of edges(p))
    for (let f of edges(q)) {
      let a = e.a.arc,
        b = f.a.arc;
      if (!a || !b || a.sign === b.sign || Math.abs(a.r - b.r) > eps) continue;
      let v = sub(b.center, a.center);
      if (
        len(v) > (held === f.a ? release : limit) ||
        (best && len(best) <= len(v))
      )
        continue;
      // Require positive angular overlap, excluding a shared endpoint alone.
      const u = unit(sub(mid(e), a.center)),
        w = unit(sub(mid(f), b.center));
      const half = (edge: Edge) =>
        Math.asin(Math.min(1, len(sub(edge.a, edge.b)) / (2 * edge.a.arc!.r)));
      if (
        Math.acos(Math.max(-1, Math.min(1, dot(u, w)))) >=
        half(e) + half(f) - 1e-10
      )
        continue;
      best = v;
      key = f.a;
    }
  return best ? { shift: best, key } : undefined;
}

export function snap(
  p: Poly,
  local: Poly[],
  scale: number,
  snapped?: P,
  vertex = false,
  lines: BoundaryLine[] = [],
) {
  // Guides attract edges, but never obstruct a snap to another edge.
  const obs = [...local];
  const guides: Poly[] = [];
  for (const { a, b, guide } of lines) (guide ? guides : obs).push([a, b]);
  let best = Infinity,
    adjust: P = [0, 0],
    next: P | undefined,
    corner = false;
  const movingEdges = edges(p).filter((e) => !e.a.arc);

  for (let q of local) {
    const match = arcSnap(p, q, 8 / scale, snapped, 13 / scale);
    if (
      match &&
      len(match.shift) < best &&
      sweep(p, match.shift, obs).time === 1
    ) {
      best = len(match.shift);
      adjust = match.shift;
      next = match.key;
    }
  }
  if (next) return { adjust, next, corner };
  // A two-point path presents both orientations to the edge matcher.
  for (const q of obs.concat(guides))
    for (let e of edges(q)) {
      if (e.a.arc) continue;
      let u = unit(sub(e.b, e.a)),
        n = normal(u);
      for (let { a, b } of movingEdges) {
        let f = unit(sub(b, a));
        if (dot(u, f) >= 0 || Math.abs(cross(u, f)) > 1e-11) continue;
        let h = dot(n, sub(e.a, a)),
          distance = Math.abs(h) * scale,
          held = snapped === e.a;
        if (distance > (held ? 13 : 8) || distance + (held ? -2 : 0) >= best)
          continue;
        let x = dot(u, sub(e.a, b)),
          y = dot(u, sub(e.b, a));
        if (x >= len(sub(a, b)) - 1e-7 || y <= -len(sub(a, b)) + 1e-7) continue;
        // In the fixed edge's direction the moving edge runs from b to a.
        // Exclude the two endpoint pairs that would leave only point contact.
        const fixed = [e.a, mid(e), e.b];
        const moving = [b, mid({ a, b }), a];
        const candidates: { shift: P; distance: number }[] = [];
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) {
            if (Math.abs(i - j) === 2) continue;
            const shift = sub(fixed[i], moving[j]);
            const along = Math.abs(dot(u, shift)) * scale;
            if (along < (held && vertex ? 11 : 7))
              candidates.push({ shift, distance: along });
          }
        }
        const match = candidates
          .sort((a, b) => a.distance - b.distance)
          .find(({ shift }) => sweep(p, shift, obs).time === 1);
        const shift = match?.shift ?? mul(n, h);
        if (!match && sweep(p, shift, obs).time < 1) continue;
        best = distance + (held ? -2 : 0);
        adjust = shift;
        next = e.a;
        corner = !!match;
      }
    }
  return { adjust, next, corner };
}
