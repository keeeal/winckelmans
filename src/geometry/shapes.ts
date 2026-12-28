import { type Poly, mul, dir, transform, center, arc } from "./geometry.ts";

export function shape(k: string, s: string | number): Poly {
  const r = Math.SQRT2;
  // Canonical dimensions ensure square diagonals match adjacent sizes.
  const modular: Record<string, number> = { 12: 12.5, 35: 50 / r, 70: 50 * r };
  let w = modular[s] ?? Number(s),
    h = w;
  const reg = (n: number, R: number, start = 0) =>
    Array.from({ length: n }, (_, i) => mul(dir(start + (360 * i) / n), R));
  const four = (side: Poly) =>
    [0, 90, 180, 270].flatMap((a) => transform(side, [0, 0], a));
  switch (k) {
    case "Rectangle":
      [w, h] = String(s).replace("23.5", "25").split("×").map(Number);
      break;
    case "Triangle":
      return center([
        [0, 0],
        [w, 0],
        [0, w],
      ]);
    case "Isosceles":
      return center([
        [0, 42.5],
        [(85 * Math.sqrt(3)) / 2, 0],
        [85 * Math.sqrt(3), 42.5],
      ]);
    case "Equilateral":
      return center(reg(3, 55 / Math.sqrt(3), -90));
    case "Hexagon":
      return reg(6, w / Math.sqrt(3));
    case "Diamond":
      return [
        [-25, 0],
        [0, -25 / Math.sqrt(3)],
        [25, 0],
        [0, 25 / Math.sqrt(3)],
      ];
    case "Octagon": {
      let t = w / 2 - (w === 100 ? 25 : 50 / r);
      return four([
        [-t, -w / 2],
        [t, -w / 2],
      ]);
    }
    case "Shuttle": {
      // Match the 150 mm octagon's long edges and the 50 mm squares at each tip.
      const tip = w / 2;
      const halfWidth = 50 / r;
      const shoulder = tip - halfWidth;
      return [
        [-tip, 0],
        [-shoulder, -halfWidth],
        [shoulder, -halfWidth],
        [tip, 0],
        [shoulder, halfWidth],
        [-shoulder, halfWidth],
      ];
    }
    case "Cross":
      w /= 4;
      return four([
        [-w, -2 * w],
        [w, -2 * w],
        [w, -w],
      ]);
    case "Round":
      return four([arc([9, 0], [0, 0], 9, 1)]);
    case "Honeycomb":
      return four([arc([7, -16], [16, -16], 9, -1), [16, -7]]);
    case "Star":
      return four([arc([-26, -26], [0, -52], 26 * r, -1)]);
    case "Lens":
      return [
        arc([-26, 0], [0, 26], 26 * r, 1),
        arc([26, 0], [0, -26], 26 * r, 1),
      ];
  }
  return center([
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ]);
}
