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
} from "../src/geometry/geometry.ts";
import { shape } from "../src/geometry/shapes.ts";
import { sweep, slide } from "../src/geometry/collision.ts";
import {
  boundaryLine,
  rectangleLines,
  lineDistance,
  lineTarget,
  jointAngles,
} from "../src/geometry/boundaries.ts";
import { snap } from "../src/geometry/snapping.ts";
import { stepAngle } from "../src/geometry/rotation.ts";

const square = shape("Square", 100);
test("boundary segments quantize direction and length before chaining", () => {
  const a = [3.5, -8.2];
  const line = boundaryLine(a, add(a, mul(dir(-22.8), 103.7)));
  assert.equal(line.mm, 104);
  assert.equal(line.angle, 337);
  assert.ok(Math.abs(len(sub(line.b, a)) - 104) < 1e-10);
  const second = boundaryLine(line.b, add(line.b, [0.1, 45.2]));
  assert.equal(second.angle, 90);
  assert.equal(second.mm, 45);
  assert.ok(lineDistance(second, line.b) < 1e-10);
  assert.equal(boundaryLine(a, a).mm, 0);
});

test("two-sided boundary snaps use finite segments, endpoints and midpoints", () => {
  const line = boundaryLine([-100, 0], [100, 0]);
  const check = (x, y, a = 0, prev = undefined) =>
    snap(transform(square, [x, y], a), [], 1, prev, false, [line]);
  for (const side of [-1, 1]) {
    let result = check(2, side * 55);
    assert.deepEqual(result.adjust, [-2, -side * 5]);
    assert.ok(result.corner);
    assert.ok(check(2, side * 61, 0, result.next).next);
    assert.ok(!check(2, side * 64, 0, result.next).next);
    assert.deepEqual(check(53, side * 55).adjust, [-3, -side * 5]);
    assert.ok(!check(180, side * 55).next);
    assert.ok(!check(0, side * 55, 1).next);
  }
});

test("line cursor acquires both ends and midpoint, then releases", () => {
  const l = boundaryLine([0, 0], [100, 0]);
  for (const x of [0, 50, 100]) {
    const held = lineTarget([l], [x + 3, 0], 2);
    assert.deepEqual(held, [x, 0]);
    assert.deepEqual(lineTarget([l], [x + 5, 0], 2, [x, 40], held), [x, 0]);
    assert.equal(lineTarget([l], [x + 6, 0], 2, [x, 40], held), undefined);
  }
  assert.equal(lineTarget([l], [50, 0], 2, [50, 40.5]), undefined);
  assert.equal(lineTarget([l], [50, 0], 2, [50, 0]), undefined);
});

test("joint angles use outward rays, wrap at zero and follow the ruler", () => {
  const p = [0, 0];
  const a = boundaryLine(p, mul(dir(350), 100)),
    b = boundaryLine(p, mul(dir(10), 100));
  const c = boundaryLine([0, -100], p);
  assert.deepEqual(jointAngles([a, b]), [{ at: p, start: 350, degrees: 20 }]);
  assert.deepEqual(
    jointAngles([a, b, c]).map((j) => j.degrees),
    [20, 80, 100],
  );
  assert.deepEqual(
    jointAngles([a, b], c, false).map((j) => j.degrees),
    [80, 100],
  );
  assert.deepEqual(jointAngles([a, b], undefined, false), []);
  assert.deepEqual(jointAngles([boundaryLine([-50, 0], [50, 0]), c]), []);
});

test("boundary walls block on either side, allow sliding and end at their tips", () => {
  const wall = [
    [-100, 0],
    [100, 0],
  ];
  for (const side of [-1, 1]) {
    const tile = transform(square, [0, side * 70]);
    assert.deepEqual(slide(tile, [30, -side * 200], [wall]), [30, -side * 20]);
    assert.equal(
      sweep(transform(square, [0, side * 50]), [0, 0], [wall]).time,
      1,
    );
    assert.equal(
      sweep(transform(square, [0, side * 50], 1), [0, 0], [wall]).time,
      0,
    );
  }
  assert.equal(
    sweep(
      square,
      [0, 0],
      [
        [
          [-2, 0],
          [2, 0],
        ],
      ],
    ).time,
    0,
  );
  assert.equal(sweep(transform(square, [151, 100]), [0, -200], [wall]).time, 1);
  assert.equal(
    sweep(transform(square, [149, 100]), [0, -200], [wall]).time,
    0.25,
  );
});

test("boundary walls respect arcs and concave cutouts", () => {
  const round = shape("Round", 18);
  const wall = [
    [-100, 0],
    [100, 0],
  ];
  assert.equal(sweep(transform(round, [0, 9]), [0, 0], [wall]).time, 1);
  assert.equal(sweep(transform(round, [0, 8]), [0, 0], [wall]).time, 0);
  assert.equal(sweep(transform(round, [0, 19]), [0, -100], [wall]).time, 0.1);
  assert.equal(
    sweep(
      shape("Star", 37),
      [0, 0],
      [
        [
          [-5, -23],
          [5, -23],
        ],
      ],
    ).time,
    1,
  );
});

test("shift rotation uses absolute ticks in either direction", () => {
  for (let a = 0; a < 360; a++) {
    for (const step of [-15, 15]) {
      const next = stepAngle(a, step);
      assert.equal(next % 15 === 0, true);
      assert.ok((next - a) * step > 0 && Math.abs(next - a) <= 15);
    }
    assert.equal(stepAngle(a, 1), a + 1);
    assert.equal(stepAngle(a, -1), a - 1);
  }
});

test("shift boundary quantization overrides incompatible point snaps", () => {
  const p = [0, 0];
  for (let a = 0; a < 360; a++) {
    const q = mul(dir(a), 100);
    const l = boundaryLine(p, q, true);
    assert.equal(l.angle, (Math.round(a / 15) * 15) % 360);
    assert.equal(l.mm, 100);
    const fixed = boundaryLine(q, add(q, [100, 0]));
    assert.equal(!!lineTarget([fixed], q, 1, p, undefined, true), a % 15 === 0);
  }
});

test("rectangle boundaries close exactly with integral rotated sides in every quadrant", () => {
  const a = [12.5, -3.7];
  for (let angle = 0; angle < 360; angle++) {
    const u = dir(angle),
      v = normal(u);
    for (let x of [-1, 1])
      for (let y of [-1, 1]) {
        const cursor = add(a, add(mul(u, x * 70.7), mul(v, y * 91.3)));
        const lines = rectangleLines(a, cursor, angle);
        assert.deepEqual(
          lines.map((l) => l.mm),
          [71, 91, 71, 91],
        );
        assert.ok(len(sub(cursor, lines[1].b)) < 0.5);
        assert.equal(jointAngles([], lines, false).length, 4);
        for (let i = 0; i < 4; i++) {
          assert.deepEqual(lines[i].b, lines[(i + 1) % 4].a);
          assert.equal((lines[i].angle - angle + 360) % 90, 0);
        }
      }
  }
  assert.deepEqual(rectangleLines(a, add(a, [0.3, 25]), 0), []);
  assert.deepEqual(rectangleLines(a, a, 15), []);
});
