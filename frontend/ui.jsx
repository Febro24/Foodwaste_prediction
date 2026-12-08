import React from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ScatterChart,
  Scatter,
} from "recharts";
export const colors = [
  "#08795c",
  "#dfa037",
  "#6496a4",
  "#9377a2",
  "#76a552",
  "#c97758",
  "#60778a",
  "#473c63",
];
export const fmt = (v) =>
  v == null
    ? "—"
    : typeof v === "number"
      ? v.toLocaleString("en", { maximumFractionDigits: 2 })
      : String(v).replace(/T00:00:00.000$/, "");
export const label = (s) => s.replaceAll("_", " ");
export function Panel({ title, note, children }) {
  return (
    <section className="panel">
      <h3>{title}</h3>
      {note && <p>{note}</p>}
      {children}
    </section>
  );
}
export function Table({ rows = [] }) {
  if (!rows.length) return <p>No matching observations.</p>;
  const cols = Object.keys(rows[0]);
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c}>{label(c)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map((c) => (
                <td key={c}>{fmt(r[c])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Chart({ data = [], x, ys = [], line = false }) {
  if (!data.length) return <p>No observations for this selection.</p>;
  return (
    <ResponsiveContainer width="100%" height={245}>
      <ComposedChart
        data={data}
        margin={{ top: 12, right: 14, left: -15, bottom: 4 }}
      >
        <CartesianGrid vertical={false} stroke="#e7ece7" />
        <XAxis
          dataKey={x}
          tickFormatter={(v) => fmt(v).slice(0, 16)}
          minTickGap={25}
        />
        <YAxis />
        <Tooltip formatter={fmt} labelFormatter={fmt} />
        <Legend />
        {ys.map((k, i) =>
          line ? (
            <Line
              key={k}
              dataKey={k}
              name={label(k)}
              stroke={colors[i % 8]}
              strokeWidth={2}
              dot={false}
            />
          ) : (
            <Bar
              key={k}
              dataKey={k}
              name={label(k)}
              fill={colors[i % 8]}
              radius={[3, 3, 0, 0]}
            />
          ),
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
export function Points({ data, x, y, group }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ScatterChart margin={{ left: 0, right: 20, bottom: 12, top: 12 }}>
        <CartesianGrid stroke="#e7ece7" />
        <XAxis
          type="number"
          dataKey={x}
          name={x}
          label={{ value: x, position: "insideBottom", offset: -8 }}
        />
        <YAxis type="number" dataKey={y} name={y} />
        <Tooltip cursor={{ strokeDasharray: "3 3" }} />
        {group && <Legend />}
        {[...new Set(data.map((r) => (group ? r[group] : "")))].map((g, i) => (
          <Scatter
            key={g}
            name={g || y}
            fill={g === "Noise" ? "#dc2626" : colors[i % 8]}
            data={data.filter((r) => !group || r[group] === g)}
          />
        ))}
      </ScatterChart>
    </ResponsiveContainer>
  );
}
export function Select({ title, value, onChange, items }) {
  return (
    <label>
      {title}
      <select
        aria-label={title}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {items.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
}
export function Kpis({ items }) {
  return (
    <div className="kpis">
      {items
        .filter((i) => i[1] != null)
        .map(([k, v, u]) => (
          <div className="kpi" key={k}>
            <small>{k}</small>
            <strong>
              {fmt(v)} <em>{u}</em>
            </strong>
          </div>
        ))}
    </div>
  );
}
export async function api(path, options) {
  let r = await fetch("/api/" + path, options);
  if (!r.ok) {
    let e = await r.json().catch(() => ({}));
    throw Error(
      typeof e.detail === "string"
        ? e.detail
        : "Request failed. Check the inputs and try again.",
    );
  }
  return r.json();
}
export const post = (path, body) =>
  api(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
