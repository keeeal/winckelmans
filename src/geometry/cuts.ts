import {
  type P,
  type Poly,
  add,
  sub,
  mul,
  len,
  dot,
  normal,
  edges,
  area,
  inside,
  eps,
  ordered,
  lineHits,
} from "./geometry.ts";

export function cut(p: Poly, d: P, c: number, x: P) {
  let n = normal(d),
    o = mul(n, c),
    t = dot(x, d),
    q: Poly = [];
  for (let e of edges(p)) {
    q.push(e.a);
    for (let h of ordered(e, lineHits(e, o, d))) {
      if (len(sub(h, e.a)) < eps || len(sub(h, e.b)) < eps) continue;
      if (e.a.arc) h.arc = e.a.arc;
      q.push(h);
    }
  }
  let hits = q
    .map((a, i) => ({ a, i, t: dot(a, d) }))
    .filter((h) => Math.abs(dot(h.a, n) - c) < eps)
    .sort((u, v) => u.t - v.t);
  for (let j = 1; j < hits.length; j++) {
    let l = hits[j - 1],
      r = hits[j];
    if (l.t >= t - eps || r.t <= t + eps || !inside(p, add(o, mul(d, t))))
      continue;
    let i = Math.min(l.i, r.i),
      k = Math.max(l.i, r.i);
    let parts = [q.slice(i, k + 1), q.slice(k).concat(q.slice(0, i + 1))];
    // The infinite guide may hit other arms of a concave tile. Only the
    // chosen interval splits edges; leave the other arms intact.
    parts = parts.map((part) =>
      part.filter((v, i) => i === 0 || i === part.length - 1 || p.includes(v)),
    );
    for (let part of parts) {
      part[part.length - 1] = mul(part.at(-1)!, 1);
      if (area(part) <= eps) return;
    }
    return { ends: [l.a, r.a], parts };
  }
}
// Ignore internal subdivision points on a single smooth circular edge.
export function cutVertices(source: Poly) {
  return source.filter((p, i) => {
    const before = source[(i + source.length - 1) % source.length].arc;
    return !before || !p.arc || len(sub(before.center, p.arc.center)) > eps;
  });
}

export function cutSnap(
  vertices: Poly,
  n: P,
  pointer: P,
  pixelsPerMm: number,
  held?: P,
) {
  const raw = dot(pointer, n);
  let vertex: P | undefined,
    best = Infinity;
  for (const v of vertices) {
    const distance = Math.abs(dot(v, n) - raw) * pixelsPerMm;
    if (distance <= (held === v ? 11 : 7) && distance < best) {
      vertex = v;
      best = distance;
    }
  }
  return { vertex, offset: vertex ? dot(vertex, n) : raw };
}
