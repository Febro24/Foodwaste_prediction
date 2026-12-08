import React, { useState, useEffect } from "react";
import {
  Panel,
  Table,
  Chart,
  Points,
  Select,
  Kpis,
  fmt,
  label,
  api,
} from "./ui";
export function Overview({ w, a = w.overview }) {
  let s = a.series,
    t = a.totals;
  return (
    <>
      <Kpis
        items={[
          ["Recorded waste", t.waste_kg, "kg"],
          ["Daily average", a.daily, "kg"],
          [
            "High-risk records",
            a.risk.High ?? (Object.keys(a.risk).length ? 0 : null),
            "",
          ],
          ["Prepared", t.prepared_kg, "kg"],
          ["Consumed", t.consumed_kg, "kg"],
          ["Waste share", a.percent, "%"],
        ]}
      />
      {s.date && (
        <Panel title="Food quantities over time" note={a.insights[0]}>
          <Chart data={s.date} x="date" ys={Object.keys(t)} line />
        </Panel>
      )}
      <div className="grid">
        {Object.entries(s)
          .filter(([c]) => c !== "date")
          .map(([c, rows]) => (
            <Panel
              key={c}
              title={"Food quantities by " + label(c)}
              note={a.insights.find((v) => v.includes("by " + label(c) + ":"))}
            >
              <Chart data={rows} x={c} ys={Object.keys(t)} />
            </Panel>
          ))}
      </div>
      {!Object.keys(s).length && (
        <Panel title="Grouping unavailable">
          Add date, weekday, menu, meal_type or food_category with measured
          weights to compare groups.
        </Panel>
      )}
    </>
  );
}
export function Explorer({ w, mutate }) {
  let p = w.schema;
  return (
    <>
      <div className="actions">
        <label className="button">
          Upload CSV
          <input
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => {
              let file = e.target.files[0];
              if (file)
                mutate(() =>
                  api("upload?name=" + encodeURIComponent(file.name), {
                    method: "POST",
                    body: file,
                  }),
                );
              e.target.value = "";
            }}
          />
        </label>
        <button
          onClick={() => mutate(() => api("default", { method: "POST" }))}
        >
          Load school dataset
        </button>
      </div>
      <p>
        Uploading replaces the local dataset and retrains the models. Use
        kilogram headers such as waste_kg, prepared_kg and consumed_kg.
      </p>
      <Kpis
        items={[
          ["Source rows", p.rows],
          ["Columns", p.columns],
          ["Duplicate rows", p.duplicates],
        ]}
      />
      <Panel
        title="Source preview"
        note={"First " + p.preview.length + " rows before preprocessing."}
      >
        <Table rows={p.preview} />
      </Panel>
      <div className="grid">
        <Panel title="Column types and missing values">
          <Table rows={p.schema} />
        </Panel>
        <Panel title="Descriptive statistics">
          <Table rows={p.statistics} />
        </Panel>
      </div>
      <Distribution a={w.overview} />
    </>
  );
}
function Distribution({ a }) {
  let [choice, set] = useState("");
  let c = a.boxes.find((v) => v.feature === choice) || a.boxes[0];
  if (!c) return <p>No numeric observations.</p>;
  return (
    <Panel
      title="Feature distribution"
      note={
        "Median " +
        fmt(c.median) +
        " · " +
        c.outliers +
        " observations beyond the 1.5 × IQR fences."
      }
    >
      <Select
        title="Measured feature"
        value={c.feature}
        onChange={set}
        items={a.boxes.map((v) => v.feature)}
      />
      <Chart
        data={a.hist.filter((r) => r.feature === c.feature)}
        x="bin"
        ys={["count"]}
      />
      <svg
        viewBox="0 0 500 42"
        role="img"
        aria-label={"Box plot for " + c.feature}
      >
        {(() => {
          let pos = (v) => 15 + (470 * (v - c.min)) / (c.max - c.min || 1);
          return (
            <g stroke="#08795c">
              <path d={"M15 21H" + pos(c.max)} />
              <rect
                x={pos(c.q1)}
                y="9"
                width={pos(c.q3) - pos(c.q1)}
                height="24"
                fill="#a7c4a0"
              />
              {[c.min, c.median, c.max].map((v, i) => (
                <path key={i} d={"M" + pos(v) + " 7v28"} />
              ))}
            </g>
          );
        })()}
      </svg>
      <Table rows={[c]} />
    </Panel>
  );
}
export function Analytics({ w }) {
  let [filters, set] = useState({}),
    [a, save] = useState(w.overview),
    [err, error] = useState("");
  useEffect(() => {
    let live = true;
    api("analytics?" + new URLSearchParams(filters))
      .then((v) => live && save(v))
      .catch((e) => live && error(e.message));
    return () => {
      live = false;
    };
  }, [filters]);
  let update = (k, v) => set({ ...filters, [k]: v });
  let cor = a.correlation
    .filter((r) => r.x !== r.y)
    .sort((u, v) => Math.abs(v.r) - Math.abs(u.r));
  return (
    <>
      <div className="actions">
        {w.overview.series.date &&
          ["start", "end"].map((k) => (
            <label key={k}>
              {k} date
              <input type="date" onChange={(e) => update(k, e.target.value)} />
            </label>
          ))}
        {["meal_type", "food_category"]
          .filter((k) => w.fields[k])
          .map((k) => (
            <Select
              key={k}
              title={label(k)}
              items={["All", ...w.fields[k].choices]}
              value={filters[k] || "All"}
              onChange={(v) => update(k, v === "All" ? "" : v)}
            />
          ))}
      </div>
      {err && <p>{err}</p>}
      <p>{a.rows} records match the filters.</p>
      <Overview w={w} a={a} />
      <Distribution a={a} />
      <Panel
        title="Pearson correlation"
        note={
          cor.length
            ? "Strongest absolute relationship: " +
              cor[0].x +
              " and " +
              cor[0].y +
              " (r = " +
              fmt(cor[0].r) +
              ")."
            : ""
        }
      >
        <div className="scroll">
          <table>
            <tbody>
              {[...new Set(a.correlation.map((r) => r.x))].map((x) => (
                <tr key={x}>
                  <th>{x}</th>
                  {a.correlation
                    .filter((r) => r.x === x)
                    .map((r) => (
                      <td
                        title={r.x + " × " + r.y}
                        key={r.y}
                        style={{
                          background:
                            r.r > 0
                              ? "rgba(16,185,129," + Math.abs(r.r) * 0.5 + ")"
                              : "rgba(245,158,11," + Math.abs(r.r) * 0.5 + ")",
                        }}
                      >
                        {r.y} {fmt(r.r)}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
export function Patterns({ w }) {
  let p = w.patterns;
  if (p.message) return <Panel title="Patterns unavailable">{p.message}</Panel>;
  let m = p.methods["K-Means"],
    peak = m.profiles
      .filter((r) => r.cluster >= 0 && r.waste_kg != null)
      .sort((a, b) => b.waste_kg - a.waste_kg)[0];
  return (
    <>
      <Kpis
        items={[
          ["Complete records", p.rows],
          ["Silhouette", m.silhouette],
          ["K-Means clusters", m.profiles.length],
        ]}
      />
      <div className="grid">
        <Panel
          title="PCA projection"
          note={"First two components of scaled " + p.features.join(", ") + "."}
        >
          <Points data={m.points} x="x" y="y" group="group" />
        </Panel>
        <Panel
          title="Elbow analysis"
          note="K-Means uses the candidate with the highest silhouette score."
        >
          <Chart data={p.elbow} x="k" ys={["inertia"]} line />
        </Panel>
      </div>
      <Panel
        title="Cluster averages"
        note={
          peak
            ? "Cluster " +
              peak.cluster +
              " has the highest mean waste at " +
              fmt(peak.waste_kg) +
              " kg."
            : "Means describe the selected measurements."
        }
      >
        <Table rows={m.profiles} />
      </Panel>
    </>
  );
}
