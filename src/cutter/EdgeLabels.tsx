import { type P, type Poly, add, mul } from "../geometry/geometry.ts";
import { cut } from "../geometry/cuts.ts";
import { dimensions, type Dimension } from "../geometry/measurements.ts";

export function MeasureInput({
  x,
  y,
  name,
  mm,
  prefix,
  onEdit,
}: {
  x: number;
  y: number;
  name: string;
  mm: number;
  prefix?: string;
  onEdit: (value: number) => boolean;
}) {
  const width = prefix ? 132 : 108;
  const text = mm.toFixed(2);
  return (
    <foreignObject
      x={x - width / 2}
      y={y - 18}
      width={width}
      height="36"
      pointerEvents="auto"
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <label className="edgeInput">
        {prefix && <span>{prefix}</span>}
        <input
          key={mm}
          aria-label={name}
          type="text"
          autoComplete="off"
          inputMode="decimal"
          defaultValue={text}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              e.stopPropagation();
              e.currentTarget.value = text;
              e.currentTarget.blur();
            }
          }}
          onBlur={(e) => {
            const field = e.currentTarget;
            if (field.value === text) return;
            if (!field.value.trim()) {
              field.value = text;
              return;
            }
            const value = Number(field.value.trim().replace(",", "."));
            if (!onEdit(value)) field.value = text;
          }}
        />
        mm
      </label>
    </foreignObject>
  );
}

export function EdgeLabels({
  tile,
  split,
  z,
  editable,
  onEdit,
}: {
  tile: Poly;
  split: NonNullable<ReturnType<typeof cut>>;
  z: number;
  editable: boolean;
  onEdit: (edge: Dimension, value: number) => boolean;
}) {
  const labels = dimensions(tile, split);
  const taken: P[] = [];
  // Reserve the centre of the cut first, then fan perimeter labels out.
  return (
    <g className="edgeLengths" pointerEvents="none">
      {[...labels].reverse().map((edge, i) => {
        const origin = mul(edge.mid, 1 / z);
        const active = editable && !!edge.edit;
        const target = edge.shared
          ? origin
          : add(origin, mul(edge.out, 30 + 38 * Math.abs(edge.out[0])));
        let best = Infinity,
          at = target;
        for (let x = -252; x <= 252; x += 6)
          for (let y = -288; y <= 288; y += 6) {
            const cost = (x - target[0]) ** 2 + (y - target[1]) ** 2;
            if (
              cost >= best ||
              taken.some(
                ([u, v]) => Math.abs(x - u) < 112 && Math.abs(y - v) < 40,
              )
            )
              continue;
            best = cost;
            at = [x, y];
          }
        taken.push(at);
        const [x, y] = at;
        const text = edge.mm.toFixed(2);
        const desc = edge.shared
          ? "Cut length"
          : edge.a.arc
            ? "Arc length"
            : "Edge length";
        return (
          <g key={i} data-measure={desc}>
            {!edge.shared && (
              <path
                d={"M" + origin + "L" + at}
                stroke="#6b827d"
                strokeWidth="1.2"
              />
            )}
            {active ? (
              <MeasureInput
                x={x}
                y={y}
                name={desc + " " + i + " mm"}
                mm={edge.mm}
                onEdit={(value) => onEdit(edge, value)}
              />
            ) : (
              <>
                <rect
                  x={x - 52}
                  y={y - 16}
                  width={104}
                  height={32}
                  rx={6}
                  fill={edge.shared ? "#93361e" : "white"}
                  stroke={edge.shared ? "none" : "#c9d4cf"}
                />
                <text
                  x={x}
                  y={y + 5}
                  textAnchor="middle"
                  fontSize="16"
                  fill={edge.shared ? "white" : "#243b37"}
                >
                  {text} mm
                </text>
              </>
            )}
          </g>
        );
      })}
    </g>
  );
}
