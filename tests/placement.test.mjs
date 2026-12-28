import test from "node:test";
import assert from "node:assert/strict";
import {
  add,
  sub,
  mul,
  len,
  normal,
  dir,
  transform,
  edges,
  area,
} from "../src/geometry/geometry.ts";
import { shape } from "../src/geometry/shapes.ts";
import { sweep, slide } from "../src/geometry/collision.ts";
import { snap, arcSnap } from "../src/geometry/snapping.ts";

const square = shape("Square", 100);
test("wall sliding and contact", () => {
  assert.deepEqual(
    slide(square, [500, 20], [transform(square, [150, 0])]),
    [50, 20],
  );
  assert.equal(sweep(square, [0, 0], [transform(square, [100, 0])]).time, 1);
  assert.equal(sweep(square, [0, 0], [transform(square, [99, 0])]).time, 0);
});

test("modular edges", () => {
  let side = (k, s, i = 0) => {
    let { a, b } = edges(shape(k, s))[i];
    return len(sub(a, b));
  };
  for (let [a, b] of [
    [35, 50],
    [50, 70],
    [70, 100],
  ])
    assert.ok(
      Math.abs(
        side("Triangle", a, 1) - b * (b === 70 ? (Math.SQRT2 * 5) / 7 : 1),
      ) < 1e-6,
    );
  for (let [a, b] of [
    [100, 35],
    [150, 50],
  ])
    assert.ok(Math.abs(side("Octagon", a, 1) - side("Square", b)) < 1e-6);
  assert.ok(Math.abs(side("Shuttle", 150, 1) - side("Octagon", 150)) < 1e-6);
  assert.ok(Math.abs(side("Shuttle", 150) - side("Square", 50)) < 1e-6);
  assert.ok(Math.abs(side("Diamond", 50) - side("Hexagon", 50)) < 1e-6);
});

test("repeats cover full cells without overlap", () => {
  const eq = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " vs " + b);
  const A = (k, s) => area(shape(k, s));
  for (const [w, d] of [
    [100, 35],
    [150, 50],
  ])
    eq(A("Octagon", w) + A("Square", d), w * w);
  eq(3 * A("Diamond", 50), A("Hexagon", 50));
  eq(A("Star", 37) + 2 * A("Lens", 52), 52 * 52);
  eq(A("Round", 18) + A("Honeycomb", 32), 32 * 32);
  // A diagonal repeat contains one octagon, two shuttles and five squares.
  const pitch = 50 + 150 / Math.SQRT2;
  eq(
    A("Octagon", 150) + 2 * A("Shuttle", 150) + 5 * A("Square", 50),
    2 * pitch ** 2,
  );
  eq(A("Cross", 70) + A("Square", 35), A("Square", 70));
  eq(8 * A("Square", 12), A("Rectangle", "23.5×50"));
  for (let [k, s, other, t, delta] of [
    ["Star", 37, "Lens", 52, [0, -26]],
    ["Honeycomb", 32, "Round", 18, [16, 16]],
  ]) {
    let p = shape(k, s),
      q = transform(shape(other, t), delta);
    assert.equal(sweep(p, [0, 0], [q]).time, 1);
    assert.equal(sweep(p, delta, [q]).time, 0);
  }
});

test("curved sweep stops at tangency without tunnelling", () => {
  let p = shape("Round", 18),
    v = mul(dir(17), 200);
  let q = transform(p, mul(dir(17), 50), 11);
  assert.ok(Math.abs(sweep(p, v, [q]).time - 0.16) < 1e-10);
  assert.equal(sweep(p, [100, 0], [transform(p, [50, 18])]).time, 1);
  let wall = transform(shape("Square", 100), [100, 0]);
  assert.ok(Math.abs(sweep(p, [100, 0], [wall]).time - 0.41) < 1e-10);
});

test("centre snaps require complementary spans and matching radii", () => {
  let h = shape("Honeycomb", 32),
    p = transform(shape("Round", 18), [18, 18], 13);
  let match = snap(p, [h], 1);
  assert.ok(len(sub(match.adjust, [-2, -2])) < 1e-9);
  assert.equal(arcSnap(h, shape("Lens", 52), 100), undefined);
  assert.equal(arcSnap(p, p, 10), undefined);
  let star = shape("Star", 37),
    lens = transform(shape("Lens", 52), [0, -29]);
  assert.deepEqual(snap(lens, [star], 1).adjust, [0, 3]);
});

test("10000 sequential endpoint snaps with deliberate pointer offsets", () => {
  const w = 50 * Math.SQRT2,
    u = dir(23),
    n = normal(u),
    base = transform(shape("Square", 70), [0, 0], 23);
  let last = base,
    max = 0,
    pos = [0, 0];
  for (let i = 1; i <= 10000; i++) {
    pos = add(pos, add(mul(u, w + 1.3), mul(n, 1.1)));
    let noisy = transform(base, pos);
    let result = snap(noisy, [last], 2);
    assert.ok(result.corner, String(i));
    pos = add(pos, result.adjust);
    last = transform(base, pos);
    max = Math.max(max, len(sub(sub(last[0], base[0]), mul(u, i * w))));
  }
  console.log("Max drift (mm)", max);
  assert.ok(max < 0.00001);
});

test("1000 alternating lens and star joins rotated by 23 degrees", () => {
  const u = dir(113);
  let pos = [0, 0],
    last = transform(shape("Star", 37), pos, 23),
    max = 0;
  for (let i = 1; i <= 1000; i++) {
    let base = shape(i % 2 ? "Lens" : "Star", i % 2 ? 52 : 37);
    pos = add(pos, mul(u, 27.5));
    const noisy = transform(base, pos, 23),
      result = snap(noisy, [last], 2);
    assert.ok(result.next, "join " + i);
    pos = add(pos, result.adjust);
    last = transform(base, pos, 23);
    max = Math.max(max, len(sub(pos, mul(u, 26 * i))));
  }
  console.log("Max curved drift (mm)", max);
  assert.ok(max < 1e-6);
});

test("aligned edges snap endpoints and virtual midpoints in both directions", () => {
  const fixed = shape("Square", 200);
  for (const x of [-100, -50, 0, 50, 100]) {
    const result = snap(transform(square, [x + 2, -151]), [fixed], 2);
    assert.ok(result.corner);
    assert.deepEqual(result.adjust, [-2, 1]);
  }
  const offset = transform([[3, -151]], [0, 0], 23)[0];
  const aligned = snap(
    transform(square, offset, 23),
    [transform(fixed, [0, 0], 23)],
    1,
  );
  assert.ok(aligned.corner);
  assert.ok(
    len(sub(aligned.adjust, transform([[-3, 1]], [0, 0], 23)[0])) < 1e-9,
  );
});

test("midpoints release independently of edge contact and respect obstacles", () => {
  const fixed = shape("Square", 200);
  const at = (x) => transform(square, [x, -151]);
  const held = snap(at(2), [fixed], 1);
  assert.ok(!snap(at(9), [fixed], 1).corner);
  assert.ok(snap(at(9), [fixed], 1, held.next, held.corner).corner);
  const released = snap(at(12), [fixed], 1, held.next, held.corner);
  assert.ok(!released.corner);
  assert.ok(released.next);
  assert.equal(released.adjust[1], 1);
  const blocked = snap(at(4), [fixed, transform(square, [-98, -151])], 1);
  assert.ok(!blocked.corner);
  assert.equal(blocked.adjust[1], 1);
  assert.ok(!snap(transform(square, [0, -151], 1), [fixed], 1).next);
});
