import { type Poly, sub, len, cross, dot, unit } from "./geometry.ts";

// Saved outlines may start at any vertex and traverse the perimeter either way.
// Compare coordinates in a frame aligned with the first edge of each outline.
export function sameShape(a: Poly, b: Poly) {
  const n = a.length;
  if (b.length !== n) return false;
  const tolerance = 1e-5;
  const axis = unit(sub(a[1], a[0]));
  for (let start = 0; start < n; start++) {
    direction: for (const step of [1, -1]) {
      const at = (i: number) => b[(start + step * i + n) % n];
      const first = sub(at(1), at(0));
      if (Math.abs(len(first) - len(sub(a[1], a[0]))) > tolerance) continue;
      const other = unit(first);
      for (let i = 0; i < n; i++) {
        const p = sub(a[i], a[0]),
          q = sub(at(i), at(0));
        if (
          Math.abs(dot(axis, p) - dot(other, q)) > tolerance ||
          Math.abs(cross(axis, p) - cross(other, q)) > tolerance
        )
          continue direction;
        const arc = a[i].arc,
          candidate = at(step === 1 ? i : i + 1).arc;
        if (arc || candidate) {
          if (
            !arc ||
            !candidate ||
            arc.sign !== step * candidate.sign ||
            Math.abs(arc.r - candidate.r) > tolerance
          )
            continue direction;
        }
      }
      return true;
    }
  }
  return false;
}
