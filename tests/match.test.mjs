import test from "node:test";
import assert from "node:assert/strict";
import { transform } from "../src/geometry/geometry.ts";
import { sameShape } from "../src/geometry/match.ts";
import { shape } from "../src/geometry/shapes.ts";

test("identify saved tiles regardless of rotation, starting vertex or winding", () => {
  const tile = shape("Octagon", 150);
  const saved = transform(tile, [127, -89], 37).reverse();
  saved.push(saved.shift());
  assert.ok(sameShape(saved, tile));
  assert.ok(!sameShape(saved, shape("Octagon", 100)));
  const cut = [
    [0, 0],
    [35, 0],
    [19, 33],
    [0, 9],
  ];
  assert.ok(sameShape(transform(cut, [123, 456], 178), cut));
  assert.ok(
    !sameShape(
      cut.map(([x, y]) => [-x, y]),
      cut,
    ),
  );
});

test("recognise curved brushes without conflating arcs and chords", () => {
  const tile = shape("Round", 18);
  assert.ok(sameShape(transform(tile, [20, 50], 12), tile));
  assert.ok(
    !sameShape(
      tile.map((p) => [...p]),
      tile,
    ),
  );
});
