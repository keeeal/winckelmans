import type { P } from "../geometry/geometry";

// Exact quarter turns keep the canvas axes aligned with the screen.
export function turn([x, y]: P, turns: number): P {
  switch ((turns + 4) % 4) {
    case 1:
      return [-y, x];
    case 2:
      return [-x, -y];
    case 3:
      return [y, -x];
    default:
      return [x, y];
  }
}
