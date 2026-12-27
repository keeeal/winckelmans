import { useState, useEffect, useRef } from "react";
import { Undo2, Redo2, X, Lock, Unlock, RotateCcw } from "lucide-react";
import {
  type P,
  type Poly,
  add,
  sub,
  mul,
  dot,
  normal,
  dir,
  range,
  box,
  center,
  outline,
  inside,
} from "../geometry/geometry.ts";
import { cut, cutVertices, cutSnap } from "../geometry/cuts.ts";
import { stepAngle } from "../geometry/rotation.ts";
import { resizeEdge, type Dimension } from "../geometry/measurements.ts";
import { MeasureInput, EdgeLabels } from "./EdgeLabels";
import { swatchUrl, type Colour, type Size } from "../catalogue";
import { arrowStep, rotationWheel } from "../input";
import { icon } from "../icon";

type CutterProps = {
  source: Poly;
  kind: string;
  size: Size;
  colour: Colour;
  close: () => void;
  onSave: (tile: Poly) => void;
};

export function Cutter({
  source,
  kind,
  size,
  colour,
  close,
  onSave,
}: CutterProps) {
  const [wheelStep] = useState(rotationWheel);
  const [edgeMode, setEdgeMode] = useState(true);
  const [error, setError] = useState("");
  const lastValid = useRef<{ point: P; offset: number }>(null);
  const [steps, setSteps] = useState([
      { piece: source, origin: source[0] as P },
    ]),
    [stepIndex, setStep] = useState(0),
    [locked, setLocked] = useState(false),
    [angle, setAngle] = useState(0),
    [cutOffset, setOffset] = useState(0),
    [pointer, setPointer] = useState<P>([0, 0]),
    [pending, setPending] = useState<ReturnType<typeof cut>>(),
    svg = useRef<SVGSVGElement>(null);
  const { piece: tile, origin } = steps[stepIndex],
    direction = dir(angle),
    axis = normal(direction),
    [minOffset, maxOffset] = range(tile, axis),
    candidate = pending || cut(tile, direction, cutOffset, pointer),
    bounds = box(tile),
    mmPerUnit =
      Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / 400;
  const motifSize = (source[1][0] - source[0][0]) / mmPerUnit;
  const [heldCutVertex, holdCutVertex] = useState<P>();
  const currentVertices = cutVertices(tile);
  function cursorOffset(at: P, normalAxis: P) {
    const pixelsPerMm = (svg.current?.getScreenCTM()?.a ?? 1) / mmPerUnit;
    const snap = cutSnap(
      currentVertices,
      normalAxis,
      at,
      pixelsPerMm,
      heldCutVertex,
    );
    holdCutVertex(snap.vertex);
    return snap.offset;
  }

  function toggleLock() {
    if (!locked && edgeMode && !candidate && lastValid.current) {
      setPointer(lastValid.current.point);
      setOffset(lastValid.current.offset);
    }
    setError("");
    setLocked(!locked);
  }

  function editLength(edge: Dimension, value: number) {
    const solution =
      candidate && resizeEdge(tile, direction, candidate, edge, value);
    if (!solution) {
      setError("That length cannot be cut here at this angle.");
      return false;
    }
    setError("");
    holdCutVertex(
      value === 0 ? (edge.edit === "start" ? edge.b : edge.a) : undefined,
    );
    setOffset(solution.offset);
    setPointer(solution.point);
    lastValid.current = solution;
    return true;
  }

  function reset(retained: Poly) {
    setPointer([0, 0]);
    lastValid.current = null;
    setError("");
    holdCutVertex(undefined);
    setPending(undefined);
    setLocked(false);
    let [u, v] = range(retained, axis);
    setOffset((u + v) / 2);
  }

  function restoreStep(i: number) {
    if (i >= 0 && i < steps.length) {
      setStep(i);
      reset(steps[i].piece);
    }
  }

  function rotate(v: number) {
    lastValid.current = null;
    setError("");
    let t = (v + 180) % 180;
    setAngle(t);
    let next = normal(dir(t)),
      [l, h] = range(tile, next);
    setOffset(
      locked
        ? l + ((cutOffset - minOffset) * (h - l)) / (maxOffset - minOffset)
        : cursorOffset(pointer, next),
    );
  }

  function locate(e: React.MouseEvent): P {
    let q = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
    return [q.x * mmPerUnit, q.y * mmPerUnit];
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const step = pending ? 0 : arrowStep(e);
      if (step) rotate(stepAngle(angle, step));
      if (e.key === "Escape") {
        if (pending) setPending(undefined);
        else if (locked) toggleLock();
        else close();
      }
      if (
        e.key === "Control" &&
        !e.repeat &&
        !pending &&
        !(e.target instanceof HTMLInputElement)
      )
        toggleLock();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        restoreStep(stepIndex + (e.shiftKey ? 1 : -1));
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <dialog className="editor" open>
      <header>
        <strong>Cut tile</strong>
        <small>
          {kind} · {size} mm
        </small>
        <div className="grow" />
        {icon(
          "Undo cut",
          Undo2,
          () => restoreStep(stepIndex - 1),
          false,
          !stepIndex,
        )}
        {icon(
          "Redo cut",
          Redo2,
          () => restoreStep(stepIndex + 1),
          false,
          stepIndex === steps.length - 1,
        )}
        {icon("Reset", RotateCcw, () => {
          setSteps([steps[0]]);
          setStep(0);
          setAngle(0);
          reset(steps[0].piece);
          setOffset(0);
        })}
        {icon("Cancel", X, close)}
      </header>
      <div className="fields">
        {pending ? (
          <strong>Choose the piece to keep</strong>
        ) : (
          <>
            <div className="tabs measureTabs">
              <button
                aria-pressed={edgeMode}
                className={edgeMode ? "active" : ""}
                onClick={() => {
                  setEdgeMode(true);
                  setError("");
                }}
              >
                Edge lengths
              </button>
              <button
                aria-pressed={!edgeMode}
                className={!edgeMode ? "active" : ""}
                onClick={() => {
                  setEdgeMode(false);
                  setError("");
                }}
              >
                Perpendicular
              </button>
            </div>
            {icon(
              locked ? "Unlock line" : "Lock line",
              locked ? Lock : Unlock,
              toggleLock,
              locked,
            )}
            <label>
              Angle °
              <input
                key={angle}
                type="number"
                defaultValue={angle}
                step={1}
                min={0}
                max={179}
                onFocus={(e) => {
                  setLocked(true);
                  e.target.select();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const input = e.currentTarget;
                  if (
                    input.validity.valid &&
                    Number.isInteger(input.valueAsNumber)
                  )
                    rotate(input.valueAsNumber);
                  else input.value = String(angle);
                }}
              />
            </label>
          </>
        )}
      </div>
      <svg
        ref={svg}
        className="workspace"
        viewBox="-310 -310 620 620"
        onPointerMove={(e) => {
          let q = locate(e);
          if (locked && !pending && edgeMode) {
            // Keep the active interval while moving onto its labels. A point
            // inside a different arm explicitly selects that interval.
            if (
              !document.activeElement?.closest(".edgeLengths") &&
              !(e.target as Element).closest(".edgeLengths") &&
              inside(tile, q) &&
              cut(tile, direction, cutOffset, q)
            )
              setPointer(q);
            return;
          }
          setPointer(q);
          if (!locked && !pending) {
            const h = cursorOffset(q, axis);
            setOffset(h);
            if (cut(tile, direction, h, q))
              lastValid.current = { point: q, offset: h };
          }
        }}
        onWheel={(e) => {
          if (pending) return;
          const step = wheelStep(e.deltaY, e.shiftKey);
          if (step) rotate(stepAngle(angle, step));
        }}
        onClick={(e) => {
          let q = locate(e);
          if (!inside(tile, q)) return;
          if (pending) {
            let chosen = pending.parts.find((t) => inside(t, q));
            if (chosen) {
              const retained = center(chosen);
              // Move the motif by the same translation used to centre the kept piece.
              const translated = add(origin, sub(retained[0], chosen[0]));
              setSteps([
                ...steps.slice(0, stepIndex + 1),
                { piece: retained, origin: translated },
              ]);
              setStep(stepIndex + 1);
              reset(retained);
            }
          } else {
            let h = locked ? cutOffset : cursorOffset(q, axis);
            setOffset(h);
            const hit = cut(tile, direction, h, q);
            setError("");
            setPending(hit);
          }
        }}
      >
        {colour.decorated && (
          <defs>
            <pattern
              id="decoration"
              patternUnits="userSpaceOnUse"
              x={origin[0] / mmPerUnit}
              y={origin[1] / mmPerUnit}
              width={motifSize}
              height={motifSize}
            >
              <image
                href={swatchUrl(colour)}
                width={motifSize}
                height={motifSize}
              />
            </pattern>
          </defs>
        )}
        {(pending?.parts || [tile]).map((part, i) => (
          <path
            key={i}
            d={outline(part, mmPerUnit)}
            fill={colour.decorated ? "url(#decoration)" : colour.hex}
            stroke="#395751"
            opacity={pending && !inside(part, pointer) ? 0.38 : 1}
          />
        ))}
        {!pending &&
          heldCutVertex &&
          currentVertices.map(
            (v, i) =>
              Math.abs(dot(v, axis) - cutOffset) < 1e-8 && (
                <circle
                  key={i}
                  cx={v[0] / mmPerUnit}
                  cy={v[1] / mmPerUnit}
                  r="7"
                  stroke="#10725f"
                  strokeWidth="3"
                  fill="white"
                />
              ),
          )}
        <g transform={"rotate(" + angle + ")"} stroke="#bd4528" fill="#bd4528">
          <path
            d={"M -1600 " + cutOffset / mmPerUnit + " h 3200"}
            strokeDasharray="6 5"
            strokeWidth="1.6"
          />
          {candidate && (
            <path
              strokeWidth="3"
              d={
                "M " +
                dot(candidate.ends[0], direction) / mmPerUnit +
                " " +
                cutOffset / mmPerUnit +
                " H " +
                dot(candidate.ends[1], direction) / mmPerUnit
              }
            />
          )}
          {!edgeMode &&
            !pending &&
            [minOffset, maxOffset].map((v, i) => {
              let y = v / mmPerUnit,
                t = cutOffset / mmPerUnit,
                w = (i ? 1 : -1) * 224;
              return (
                <g key={i}>
                  <path
                    fill="none"
                    d={
                      "M0 " +
                      y +
                      " H " +
                      w +
                      " V " +
                      t +
                      " m-6 -6 l6 6 6 -6 M " +
                      (w - 6) +
                      " " +
                      y +
                      " h12"
                    }
                  />
                </g>
              );
            })}
        </g>
        {!edgeMode &&
          !pending &&
          [minOffset, maxOffset].map((v, i) => {
            const prefix = i ? "B" : "A";
            const mm = Math.abs(v - cutOffset);
            const at = add(
              mul(direction, (i ? 1 : -1) * 224),
              mul(axis, (v + cutOffset) / (2 * mmPerUnit)),
            );
            const x = Math.max(-240, Math.min(240, at[0])),
              y = Math.max(-288, Math.min(288, at[1]));
            return (
              <g key={prefix}>
                <path d={"M" + at + "L" + [x, y]} stroke="#bd4528" />
                {locked ? (
                  <MeasureInput
                    x={x}
                    y={y}
                    prefix={prefix}
                    name={prefix + " mm"}
                    mm={mm}
                    onEdit={(value) => {
                      if (
                        !Number.isFinite(value) ||
                        value < 0 ||
                        value > maxOffset - minOffset + 1e-9
                      ) {
                        setError(
                          "Enter a distance between 0 and " +
                            (maxOffset - minOffset).toFixed(2) +
                            " mm.",
                        );
                        return false;
                      }
                      setError("");
                      setOffset(
                        Math.max(
                          minOffset,
                          Math.min(
                            maxOffset,
                            i ? maxOffset - value : minOffset + value,
                          ),
                        ),
                      );
                      return true;
                    }}
                  />
                ) : (
                  <>
                    <rect
                      x={x - 58}
                      y={y - 16}
                      rx="6"
                      width="116"
                      height="32"
                      fill="white"
                    />
                    <text
                      x={x}
                      y={y + 5}
                      textAnchor="middle"
                      fill="#bd4528"
                      fontSize="16"
                    >
                      {prefix} {mm.toFixed(2)} mm
                    </text>
                  </>
                )}
              </g>
            );
          })}
        {edgeMode && candidate && (
          <EdgeLabels
            tile={tile}
            split={candidate}
            z={mmPerUnit}
            editable={locked && !pending}
            onEdit={editLength}
          />
        )}
      </svg>
      <footer>
        <small>
          {error && !pending ? (
            <span role="alert">{error}</span>
          ) : locked && edgeMode && !candidate ? (
            "This line does not split the tile. Unlock to reposition it or adjust the angle."
          ) : locked && !pending ? (
            "Edit outlined lengths in mm · Enter to apply · Click inside to cut"
          ) : pending ? (
            "Esc to cancel this cut"
          ) : (
            (locked ? "Line locked" : "Move to position") +
            " · Ctrl to toggle lock · Scroll or ← / → to rotate · Click inside to cut"
          )}
        </small>
        <div className="grow" />
        <button onClick={close}>Cancel</button>
        <button
          className="primary"
          disabled={!stepIndex || !!pending}
          onClick={() => {
            onSave(center(tile));
            close();
          }}
        >
          Add custom tile
        </button>
      </footer>
    </dialog>
  );
}
