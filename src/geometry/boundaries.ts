import {
  type P,
  add,
  sub,
  mul,
  len,
  dot,
  normal,
  dir,
  eps,
} from "./geometry.ts";

export type BoundaryLine = {
  guide?: boolean;
  a: P;
  b: P;
  mm: number;
  angle: number;
};
export function boundaryLine(
  a: P,
  pointer: P,
  coarse = false,
  lengthStep = 1,
): BoundaryLine {
  const v = sub(pointer, a);
  const tick = coarse ? 15 : 1;
  const angle =
    (Math.round((Math.atan2(v[1], v[0]) * 180) / Math.PI / tick) * tick + 360) %
    360;
  const mm = Math.round(len(v) / lengthStep) * lengthStep;
  return { a: [a[0], a[1]], b: add(a, mul(dir(angle), mm)), angle, mm };
}
// Project the diagonal into the rotated axes. Round the two dimensions
// once, then reuse corners so the loop closes in every drag direction.
export function rectangleLines(
  a: P,
  opposite: P,
  angle: number,
  lengthStep = 1,
): BoundaryLine[] {
  const u = dir(angle),
    v = normal(u),
    delta = sub(opposite, a);
  const width = Math.round(dot(delta, u) / lengthStep) * lengthStep,
    height = Math.round(dot(delta, v) / lengthStep) * lengthStep;
  if (!width || !height) return [];
  const b = add(a, mul(u, width)),
    d = add(a, mul(v, height)),
    c = add(b, mul(v, height));
  const corners = [a, b, c, d];
  return corners.map((start, i) => {
    const end = corners[(i + 1) % 4];
    return { ...boundaryLine(start, end), b: end };
  });
}

export function lineDistance(line: BoundaryLine, p: P) {
  const d = dir(line.angle);
  const t = Math.min(line.mm, Math.max(0, dot(sub(p, line.a), d)));
  return len(sub(p, add(line.a, mul(d, t))));
}

// Screen-space attraction, with a wider release radius for the held point.
export function lineTarget(
  lines: BoundaryLine[],
  pointer: P,
  scale: number,
  start?: P,
  held?: P,
  coarse = false,
  rectangleAngle?: number,
  lengthStep = 1,
) {
  let best = Infinity,
    point: P | undefined;
  for (const { a, b } of lines) {
    for (const candidate of [a, b, mul(add(a, b), 0.5)]) {
      const distance = len(sub(candidate, pointer)) * scale;
      const retained = held && len(sub(candidate, held)) < eps;
      if (distance > (retained ? 11 : 7) || distance >= best) continue;
      if (start) {
        const line =
          rectangleAngle === undefined
            ? boundaryLine(start, candidate, coarse, lengthStep)
            : rectangleLines(start, candidate, rectangleAngle, lengthStep)[1];
        if (!line) continue;
        // Do not claim an exact join if it would require a fractional length or angle.
        if (!line.mm || len(sub(line.b, candidate)) > eps) continue;
      }
      point = candidate;
      best = distance;
    }
  }
  return point;
}

export function jointAngles(
  lines: BoundaryLine[],
  active?: BoundaryLine | BoundaryLine[],
  showSaved = true,
) {
  type Ray = { at: P; direction: number; line: BoundaryLine };
  const buckets = new Map<string, Ray[]>();
  const joints: { at: P; start: number; degrees: number }[] = [];
  const preview = Array.isArray(active) ? active : active ? [active] : [];
  for (const line of [...lines, ...preview]) {
    if (!line.mm) continue;
    for (const end of [false, true]) {
      const at = end ? line.b : line.a,
        direction = (line.angle + (end ? 180 : 0)) % 360;
      const x = Math.floor(at[0]),
        y = Math.floor(at[1]);
      if (showSaved || preview.includes(line)) {
        for (let i = x - 1; i <= x + 1; i++)
          for (let j = y - 1; j <= y + 1; j++) {
            for (const ray of buckets.get(i + "," + j) ?? []) {
              if (ray.line === line || len(sub(ray.at, at)) > eps) continue;
              const delta = (direction - ray.direction + 360) % 360;
              joints.push({
                at,
                start: delta <= 180 ? ray.direction : direction,
                degrees: Math.min(delta, 360 - delta),
              });
            }
          }
      }
      const key = x + "," + y;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push({ at, direction, line });
    }
  }
  return joints;
}
