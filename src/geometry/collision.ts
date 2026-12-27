import earcut from "earcut";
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
  transform,
  edges,
  range,
  cross,
  inSpan,
  mid,
  boundary,
  inside,
  eps,
  roots,
  ordered,
  intersections,
} from "./geometry.ts";

const cache = new WeakMap<Poly, Poly[]>();
function pieces(p: Poly) {
  if (cache.has(p)) return cache.get(p)!;
  let out: Poly[] = [];
  if (
    edges(p).every(
      ({ a, b }, i) =>
        dot(normal(sub(b, a)), sub(p[(i + 2) % p.length], b)) >= -eps,
    )
  )
    out = [p];
  else {
    let ids = earcut(p.flat());
    for (let i = 0; i < ids.length; i += 3)
      out.push(ids.slice(i, i + 3).map((j) => p[j]));
  }
  cache.set(p, out);
  return out;
}
// Swept separating-axis test for polygon pairs. Curves and finite walls
// instead use contact events. A time of 1 means the entire motion is legal.
export function sweep(p: Poly, v: P, others: Poly[]) {
  let time = 1,
    axis: P = [0, 0];
  for (let q of others) {
    if (isSegment(q) || p.some((x) => x.arc) || q.some((x) => x.arc)) {
      let hit = curveSweep(p, v, q);
      if (hit && hit.time < time) {
        time = hit.time;
        axis = hit.axis;
      }
      continue;
    }
    for (let a of pieces(p))
      pair: for (let b of pieces(q)) {
        let enter = -Infinity,
          exit = Infinity,
          n: P = [0, 0];
        for (let e of [...edges(a), ...edges(b)]) {
          let u = unit(normal(sub(e.b, e.a))),
            [l, h] = range(a, u),
            [m, k] = range(b, u),
            speed = dot(v, u);
          if (Math.abs(speed) < eps) {
            if (h <= m + eps || k <= l + eps) continue pair;
            continue;
          }
          let start = (m - h) / speed,
            end = (k - l) / speed;
          if (start > end) [start, end] = [end, start];
          if (start > enter) {
            enter = start;
            n = u;
          }
          exit = Math.min(exit, end);
          if (enter >= exit - eps || exit <= eps || enter >= time)
            continue pair;
        }
        if (
          (enter < time && (1 - enter) * len(v) > eps) ||
          enter === -Infinity
        ) {
          time = Math.max(0, enter);
          axis = n;
        }
      }
  }
  return { time, axis };
}

export function slide(
  p: Poly,
  v: P,
  others: Poly[] | ((tile: Poly, step: P) => Poly[]),
) {
  let delta: P = [0, 0];
  for (let i = 0; i < 4 && len(v) > eps; i++) {
    let tile = transform(p, delta);
    let { time, axis } = sweep(
      tile,
      v,
      typeof others === "function" ? others(tile, v) : others,
    );
    delta = add(delta, mul(v, time));
    v = mul(sub(v, mul(axis, dot(axis, v))), 1 - time);
  }
  return delta;
}

// Straight, two-point paths represent zero-width walls. A cut lens or cap
// may also have only two vertices, but includes at least one arc.
function isSegment(p: Poly) {
  return p.length === 2 && !p[0].arc && !p[1].arc;
}
// For curved outlines, split at boundary intersections and classify open intervals.
// Coincident boundaries overlap only when their interiors face the same way.
function penetrates(p: Poly, q: Poly) {
  for (let e of edges(p)) {
    let points = ordered(e, [
      e.a,
      e.b,
      ...edges(q).flatMap((f) => intersections(e, f)),
      ...q.filter((x) =>
        e.a.arc
          ? inSpan(e, x) &&
            Math.abs(len(sub(x, e.a.arc.center)) - e.a.arc.r) < eps
          : Math.abs(cross(sub(e.b, e.a), sub(x, e.a))) < eps &&
            dot(sub(x, e.a), sub(x, e.b)) <= 0,
      ),
    ]);
    for (let i = 1; i < points.length; i++) {
      let a = mul(points[i - 1], 1);
      a.arc = e.a.arc;
      let b = points[i],
        m = mid({ a, b });
      if (inside(q, m)) return true;
      if (!isSegment(p) && boundary(q, m)) {
        let inward = normal(unit(sub(b, a)));
        if (inside(q, add(m, mul(inward, eps * 4)))) return true;
      }
    }
  }
  return false;
}

function overlap(p: Poly, q: Poly) {
  if (isSegment(q)) return penetrates(q, p);
  return penetrates(p, q) || penetrates(q, p);
}

// Topology can only change at endpoint contacts or tangencies. Enumerate
// candidate times in both frames, then test the intervals between them.
function curveSweep(p: Poly, v: P, q: Poly) {
  const events: { time: number; axis: P }[] = [];
  function event(time: number, axis: P) {
    if (time >= -1e-10 && time < 1 && len(axis) > eps)
      events.push({ time: time * len(v) < eps ? 0 : time, axis: unit(axis) });
  }
  if (len(v) < eps)
    return overlap(p, q) ? { time: 0, axis: [0, 0] as P } : undefined;
  function contacts(moving: Poly, fixed: Poly, w: P) {
    for (let a of moving)
      for (let e of edges(fixed)) {
        if (e.a.arc) {
          let { center, r } = e.a.arc;
          let o = sub(a, center);
          for (let t of roots(o, w, r))
            if (inSpan(e, add(a, mul(w, t)))) event(t, add(o, mul(w, t)));
          if (a.arc && moving === p) {
            let diff = sub(a.arc.center, center);
            for (let radius of [a.arc.r + r, Math.abs(a.arc.r - r)])
              for (let t of roots(diff, w, radius)) {
                let axis = add(diff, mul(w, t));
                event(t, len(axis) < eps ? w : axis);
              }
          }
        } else {
          let d = unit(sub(e.b, e.a)),
            n = normal(d),
            speed = dot(n, w);
          if (Math.abs(speed) < 1e-12) continue;
          let t = dot(n, sub(e.a, a)) / speed,
            x = add(a, mul(w, t));
          if (dot(sub(x, e.a), sub(x, e.b)) <= eps) event(t, n);
          if (a.arc)
            for (let k of [-1, 1])
              event((dot(n, sub(e.a, a.arc.center)) + k * a.arc.r) / speed, n);
        }
      }
  }
  contacts(p, q, v);
  contacts(q, p, mul(v, -1));
  events.sort((a, b) => a.time - b.time);
  events.push({ time: 1, axis: v });
  let last = 0,
    axis = v;
  for (let e of events) {
    if (
      (e.time - last) * len(v) > eps &&
      overlap(transform(p, mul(v, (last + e.time) / 2)), q)
    )
      return { time: last, axis: unit(axis) };
    last = e.time;
    axis = e.axis;
  }
}
