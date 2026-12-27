// Coordinates are in millimetres. Each vertex owns its outgoing edge.
// A circular edge spans at most a quarter turn.
type Arc = { center: P; r: number; sign: 1 | -1 };
export type P = [number, number] & { arc?: Arc };
export type Poly = P[];
export const add = ([x, y]: P, [u, v]: P): P => [x + u, y + v],
  mul = ([x, y]: P, k: number): P => [x * k, y * k],
  sub = (a: P, b: P) => add(a, mul(b, -1)),
  dot = ([x, y]: P, [u, v]: P) => x * u + y * v,
  len = (a: P) => Math.hypot(...a),
  normal = ([x, y]: P): P => [-y, x],
  unit = (a: P) => mul(a, 1 / len(a)),
  dir = (a: number): P => [
    Math.cos((a * Math.PI) / 180),
    Math.sin((a * Math.PI) / 180),
  ];
export function transform(p: Poly, c: P, a = 0) {
  let [u, v] = dir(a);
  const apply = ([x, y]: P) => add(c, [u * x - v * y, v * x + u * y]);
  return p.map((pt) =>
    pt.arc
      ? arc(apply(pt), apply(pt.arc.center), pt.arc.r, pt.arc.sign)
      : apply(pt),
  );
}

export function edges(p: Poly) {
  return p.map((a, i) => ({ a, b: p[(i + 1) % p.length] }));
}

export function range(p: Poly, n: P) {
  let v = p.map((a) => dot(a, n));
  for (let e of edges(p))
    if (e.a.arc) {
      let { center, r } = e.a.arc;
      for (let k of [-1, 1]) {
        let x = add(center, mul(n, k * r));
        if (inSpan(e, x)) v.push(dot(n, x));
      }
    }
  return [Math.min(...v), Math.max(...v)];
}

export function box(p: Poly) {
  let [minX, maxX] = range(p, [1, 0]),
    [minY, maxY] = range(p, [0, 1]);
  return { minX, minY, maxX, maxY };
}

export function center(p: Poly) {
  let b = box(p);
  return transform(p, [-(b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2]);
}
export type Edge = { a: P; b: P };
export const cross = (a: P, b: P) => dot(normal(a), b);
export function arc(p: P, center: P, r: number, sign: 1 | -1): P {
  p.arc = { center, r, sign };
  return p;
}

export function inSpan({ a, b }: Edge, x: P) {
  const { center, sign } = a.arc!;
  const v = sub(x, center);
  return (
    sign * cross(sub(a, center), v) >= -eps &&
    sign * cross(v, sub(b, center)) >= -eps
  );
}

export function mid({ a, b }: Edge) {
  let m = mul(add(a, b), 0.5);
  if (!a.arc) return m;
  let { center, r } = a.arc;
  return add(center, mul(unit(sub(m, center)), r));
}

export function boundary(p: Poly, x: P) {
  return edges(p).some((e) => {
    let { a, b } = e;
    if (a.arc)
      return (
        Math.abs(len(sub(x, a.arc.center)) - a.arc.r) < eps && inSpan(e, x)
      );
    return (
      Math.abs(cross(unit(sub(b, a)), sub(x, a))) < eps &&
      dot(sub(x, a), sub(x, b)) <= eps * eps
    );
  });
}

export function outline(p: Poly, z = 1) {
  return (
    "M" +
    mul(p[0], 1 / z) +
    edges(p)
      .map(({ a, b }) =>
        a.arc
          ? "A" +
            a.arc.r / z +
            " " +
            a.arc.r / z +
            " 0 0 " +
            (a.arc.sign > 0 ? 1 : 0) +
            " " +
            mul(b, 1 / z)
          : "L" + mul(b, 1 / z),
      )
      .join("") +
    "Z"
  );
}

export function area(p: Poly) {
  return edges(p).reduce((v, { a, b }) => {
    let s = cross(a, b);
    if (a.arc) {
      let { center, r } = a.arc,
        u = sub(a, center),
        w = sub(b, center);
      s += r * r * Math.atan2(cross(u, w), dot(u, w)) - cross(u, w);
    }
    return v + s / 2;
  }, 0);
}

export function inside(p: Poly, x: P) {
  if (boundary(p, x)) return false;
  let hit = false;
  for (let { a, b } of edges(p)) {
    if (
      a[1] > x[1] !== b[1] > x[1] &&
      x[0] < a[0] + ((x[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1])
    )
      hit = !hit;
    // Toggle the circular segment between the chord and its arc.
    if (a.arc && len(sub(x, a.arc.center)) < a.arc.r) {
      let side = cross(sub(b, a), sub(x, a));
      if (Math.abs(side) < 1e-10 && dot(sub(x, a), sub(x, b)) < 0)
        return a.arc.sign > 0;
      if (side * a.arc.sign < 0) hit = !hit;
    }
  }
  return hit;
}
export const eps = 1e-8;
export function roots(o: P, v: P, r: number) {
  const speed = len(v);
  if (!speed) return [];
  const d = unit(v),
    t = -dot(o, d),
    h2 = r * r - cross(o, d) ** 2;
  if (h2 < -eps) return [];
  let h = Math.sqrt(h2 < 1e-10 ? 0 : h2);
  return [(t - h) / speed, (t + h) / speed];
}

export function lineHits(e: Edge, o: P, d: P) {
  let { a, b } = e;
  if (a.arc)
    return roots(sub(o, a.arc.center), d, a.arc.r)
      .map((t) => add(o, mul(d, t)))
      .filter((x) => inSpan(e, x));
  const u = cross(d, sub(a, o)),
    v = cross(d, sub(b, o));
  if (Math.abs(u - v) < 1e-12) return [];
  let t = u / (u - v);
  return t >= -1e-12 && t <= 1 + 1e-12 ? [add(a, mul(sub(b, a), t))] : [];
}

export function ordered(e: Edge, points: P[]) {
  return points
    .sort((u, v) => len(sub(u, e.a)) - len(sub(v, e.a)))
    .filter((x, i, l) => !i || len(sub(x, l[i - 1])) > eps);
}

export function intersections(e: Edge, f: Edge): P[] {
  if (!e.a.arc)
    return lineHits(f, e.a, unit(sub(e.b, e.a))).filter(
      (x) => dot(sub(x, e.a), sub(x, e.b)) <= eps,
    );
  if (!f.a.arc) return intersections(f, e);
  let { center: o, r } = e.a.arc,
    { center: c, r: s } = f.a.arc;
  let v = sub(c, o),
    l = len(v);
  if (l < eps) return [];
  let d = unit(v),
    m = (r * r - s * s + l * l) / (2 * l),
    h = r * r - m * m;
  if (h < -eps) return [];
  return [-1, 1]
    .map((k) =>
      add(add(o, mul(d, m)), mul(normal(d), k * Math.sqrt(h < 1e-10 ? 0 : h))),
    )
    .filter((x) => inSpan(e, x) && inSpan(f, x));
}
