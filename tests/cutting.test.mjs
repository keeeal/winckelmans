import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import YAML from "yaml";
import {
  sub,
  mul,
  len,
  dot,
  normal,
  dir,
  transform,
  range,
  outline,
  area,
  inside,
} from "../src/geometry/geometry.ts";
import { shape } from "../src/geometry/shapes.ts";
import { cut, cutVertices, cutSnap } from "../src/geometry/cuts.ts";
import { sweep } from "../src/geometry/collision.ts";
import { snap } from "../src/geometry/snapping.ts";
import { dimensions, resizeEdge } from "../src/geometry/measurements.ts";

const square = shape("Square", 100);
test("measurements and bisection", () => {
  assert.deepEqual(range(square, [0, 1]), [-50, 50]);
  assert.equal(cut(square, [1, 0], -15, [0, -15]).parts[0].length, 4);
  assert.deepEqual(
    cut(square, dir(45), 0, [0, 0]).parts.map((p) => p.length),
    [3, 3],
  );
  assert.ok(Math.abs(range(square, dir(45))[1] - 70.710678) < 0.00001);
  assert.equal(cut(square, [1, 0], 50, [0, 50]), undefined);
});

test("cut one arm only", () => {
  let p = [
    [-4, -4],
    [-2, -4],
    [-2, 2],
    [2, 2],
    [2, -4],
    [4, -4],
    [4, 4],
    [-4, 4],
  ];
  for (let x of [-3, 3])
    assert.ok(cut(p, [1, 0], 0, [x, 0]).ends.every(([v]) => v * x > 0));
});

test("circular arcs survive oblique cuts, including a two-vertex cap", () => {
  let p = shape("Round", 18),
    d = dir(31),
    n = normal(d);
  assert.ok(Math.abs(area(p) - Math.PI * 81) < 1e-9);
  assert.ok(Math.abs(range(p, n)[1] - 9) < 1e-10);
  let split = cut(p, d, 8.9, mul(n, 8.9));
  assert.ok(split.parts.some((q) => q.length === 2));
  assert.ok(
    Math.abs(split.parts.reduce((s, q) => s + area(q), 0) - area(p)) < 1e-9,
  );
  for (let q of split.parts) assert.match(outline(q), /A9 9/);
  assert.equal(cut(p, d, 9, mul(n, 9)), undefined);
  let half = cut(p, [1, 0], 0, [0, 0]).parts.find((q) => inside(q, [0, 4]));
  let quarter = cut(half, [0, 1], 0, [0, 5]);
  for (let q of quarter.parts)
    assert.ok(Math.abs(area(q) - (Math.PI * 81) / 4) < 1e-8);
});

test("a cut round keeps the matching radius and seats in a concave arc", () => {
  const round = shape("Round", 18),
    h = shape("Honeycomb", 32);
  let half = cut(round, [1, 0], 0, [0, 0]).parts.find((q) => inside(q, [0, 3]));
  const p = transform(half, [17, -17]);
  const { adjust, next } = snap(p, [h], 2);
  assert.ok(next);
  assert.ok(len(sub(adjust, [-1, 1])) < 1e-8);
  assert.equal(sweep(transform(p, adjust), [0, 0], [h]).time, 1);
});

test("cut line attracts original corners by perpendicular distance and releases", () => {
  const vertices = cutVertices(square);
  const n = normal(dir(45));
  const near = cutSnap(vertices, n, [0, 4], 2);
  assert.ok(near.vertex);
  assert.ok(Math.abs(near.offset) < 1e-9);
  assert.ok(cutSnap(vertices, n, [0, 7], 2, near.vertex).vertex);
  assert.equal(cutSnap(vertices, n, [0, 7], 2).vertex, undefined);
  assert.equal(cutSnap(vertices, n, [0, 9], 2, near.vertex).vertex, undefined);
  assert.deepEqual(
    cut(square, dir(45), near.offset, [0, 4]).parts.map((p) => p.length),
    [3, 3],
  );
  assert.equal(cutVertices(shape("Round", 18)).length, 0);
  assert.equal(cutVertices(shape("Lens", 52)).length, 2);
});

test("edge dimensions show both parts, sharing the cut only once", () => {
  const d = [1, 0],
    split = cut(square, d, -15, [0, -15]);
  const labels = dimensions(square, split);
  assert.deepEqual(
    labels.map((e) => e.mm).sort((a, b) => a - b),
    [35, 35, 65, 65, 100, 100, 100],
  );
  assert.equal(labels.filter((e) => e.edit).length, 4);
  assert.equal(labels.find((e) => e.shared).edit, null);
  for (const edge of labels.filter((e) => e.edit)) {
    const next = resizeEdge(square, d, split, edge, 27.375);
    assert.ok(next);
    assert.ok(
      Math.abs(next.offset - (edge.mm === 35 ? -22.625 : 22.625)) < 1e-8,
    );
    const tangent = resizeEdge(square, d, split, edge, 0);
    assert.equal(tangent.offset, edge.mm === 35 ? -50 : 50);
    assert.equal(cut(square, d, tangent.offset, tangent.point), undefined);
    for (const value of [-1, NaN, Infinity, 100, 111])
      assert.equal(resizeEdge(square, d, split, edge, value), undefined);
  }
});

test("oblique cut and exact diagonal support direct chord editing", () => {
  const d = dir(45);
  for (const c of [0, 10, -10]) {
    const split = cut(square, d, c, mul(normal(d), c));
    const chord = dimensions(square, split).find((e) => e.shared);
    const next = resizeEdge(square, d, split, chord, 60);
    assert.ok(next);
    const result = cut(square, d, next.offset, next.point);
    assert.ok(Math.abs(len(sub(...result.ends)) - 60) < 1e-7);
    if (c) assert.equal(Math.sign(next.offset), Math.sign(c));
    assert.equal(resizeEdge(square, d, split, chord, 150), undefined);
  }
});

test("concave dimensions do not split or move the opposite arm", () => {
  const p = [
    [-4, -4],
    [-2, -4],
    [-2, 2],
    [2, 2],
    [2, -4],
    [4, -4],
    [4, 4],
    [-4, 4],
  ];
  const d = [1, 0],
    split = cut(p, d, 0, [-3, 0]),
    labels = dimensions(p, split);
  assert.equal(labels.length, 11);
  assert.equal(labels.filter((m) => m.edit).length, 4);
  assert.ok(labels.filter((m) => m.edit).every((m) => m.mid[0] < 0));
  for (const label of labels.filter((m) => m.edit)) {
    const next = resizeEdge(p, d, split, label, label.mm - 0.5);
    assert.ok(next.point[0] < 0);
  }
});

test("circle labels merge artificial arc seams, preserve radius and choose the nearest chord", () => {
  const p = shape("Round", 18),
    d = dir(17);
  for (const c of [-2, 0, 2]) {
    const split = cut(p, d, c, mul(normal(d), c)),
      labels = dimensions(p, split);
    assert.equal(labels.length, 3);
    assert.ok(Math.abs(labels[0].mm + labels[1].mm - 18 * Math.PI) < 1e-7);
    for (const edge of labels) {
      let next = resizeEdge(p, d, split, edge, 12);
      assert.ok(next);
      let after = dimensions(p, cut(p, d, next.offset, next.point));
      assert.ok(
        after.some(
          (m) => m.shared === edge.shared && Math.abs(m.mm - 12) < 1e-7,
        ),
      );
      if (edge.shared && c) assert.equal(Math.sign(next.offset), Math.sign(c));
    }
  }
});

test("catalogue cut dimensions recover the original position across angles and offsets", () => {
  const { formats } = YAML.parse(
    readFileSync(new URL("../data/tiles.yaml", import.meta.url), "utf8"),
  );
  let count = 0;
  for (const [kind, sizes] of Object.entries(formats)) {
    const tile = shape(kind, sizes[0]);
    for (let angle = 0; angle < 180; angle += 11) {
      const d = dir(angle),
        n = normal(d),
        [lo, hi] = range(tile, n);
      for (let i = 1; i < 10; i++) {
        const offset = lo + ((hi - lo) * i) / 10;
        const split = cut(tile, d, offset, mul(n, offset));
        if (!split) continue;
        const labels = dimensions(tile, split);
        for (const edge of labels) {
          if (!edge.edit) continue;
          const result = resizeEdge(tile, d, split, edge, edge.mm);
          assert.ok(
            result && Math.abs(result.offset - offset) < 1e-6,
            kind + " " + angle + " " + offset + " " + edge.edit,
          );
          count++;
        }
      }
    }
  }
  assert.ok(count > 7500);
});

test("zero side length moves the cut exactly through its fixed vertex", () => {
  const d = dir(45),
    n = normal(d);
  for (const c of [8, -8]) {
    const split = cut(square, d, c, mul(n, c));
    const labels = dimensions(square, split);
    for (const edge of labels.filter((m) => m.edit && m.mm < 20)) {
      const next = resizeEdge(square, d, split, edge, 0);
      const vertex = edge.edit === "start" ? edge.b : edge.a;
      assert.equal(next.offset, dot(vertex, n));
      const snapped = cut(square, d, next.offset, next.point);
      assert.deepEqual(
        snapped.parts.map((p) => p.length),
        [3, 3],
      );
      assert.ok(dimensions(square, snapped).every((m) => m.mm > 0));
    }
    assert.equal(
      resizeEdge(
        square,
        d,
        split,
        labels.find((m) => m.shared),
        0,
      ),
      undefined,
    );
  }
});

test("edited length on an already cut tile uses the remaining boundary", () => {
  const p = cut(square, [1, 0], 0, [0, 0]).parts.find((q) =>
    inside(q, [0, 10]),
  );
  const split = cut(p, [1, 0], 25, [0, 25]);
  const edge = dimensions(p, split).find((m) => m.edit);
  assert.ok(resizeEdge(p, [1, 0], split, edge, 10));
  assert.equal(resizeEdge(p, [1, 0], split, edge, 55), undefined);
});
