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
  post,
  colors,
} from "./ui";
const levels = ["Low", "Moderate", "High"];
function Matrix({ m }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Actual ↓ / Predicted →</th>
            {levels.map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {m.map((row, i) => (
            <tr key={i}>
              <th>{levels[i]}</th>
              {row.map((v, j) => (
                <td
                  key={j}
                  style={{
                    background:
                      "rgba(16,185,129," +
                      (0.08 + (0.55 * v) / Math.max(1, ...m.flat())) +
                      ")",
                  }}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Performance({ w }) {
  let [task, set] = useState("regression");
  let r = w.report[task],
    name = r.best,
    d = r.details?.[name],
    reg = task === "regression";
  const residuals = d?.points?.map((p) => p.residual) || [],
    min = Math.min(...residuals),
    step = (Math.max(...residuals) - min || 1) / 10;
  return (
    <>
      <Select
        title="Evaluation task"
        value={task}
        items={Object.keys(w.report)}
        onChange={set}
      />
      {!d ? (
        <p>{r.message}</p>
      ) : (
        <>
          <Panel
            title={name}
            note={
              r.split +
              " · " +
              r.train_rows +
              " development and " +
              r.test_rows +
              " final test records. Three-fold validation reports " +
              (reg
                ? "mean absolute error (lower is better)."
                : "macro F1 (higher is better).")
            }
          >
            <Table rows={r.metrics} />
            <Chart data={r.metrics} x="model" ys={["train", "validation"]} />
          </Panel>
          <div className="grid">
            <Panel
              title="Learning curve"
              note="Training and validation scores by fold training size."
            >
              <Chart data={d.curve} x="n" ys={["train", "validation"]} line />
            </Panel>
            {reg ? (
              <Panel
                title="Actual vs predicted waste"
                note="Each point represents one held-out observation in kilograms."
              >
                <Points data={d.points} x="actual" y="predicted" />
              </Panel>
            ) : (
              <Panel title="Confusion matrix">
                <Matrix m={d.matrix} />
              </Panel>
            )}
          </div>
          {reg ? (
            <Panel
              title="Residual distribution"
              note="Positive residuals indicate underprediction."
            >
              <Chart
                x="range"
                ys={["count"]}
                data={Array.from({ length: 10 }, (_, i) => ({
                  range: fmt(min + i * step),
                  count: residuals.filter(
                    (v) => Math.min(9, Math.floor((v - min) / step)) === i,
                  ).length,
                }))}
              />
            </Panel>
          ) : (
            <Panel
              title="One-vs-rest ROC"
              note="Axes show false-positive rate and true-positive rate. AUC averages evaluable classes. Precision, recall and F1 use equal weights across the three configured classes."
            >
              <svg viewBox="0 0 400 200" aria-label="ROC curves" role="img">
                <path
                  d="M20 185 L380 10 M20 10V185H380"
                  fill="none"
                  stroke="#b8c6bc"
                />
                {levels.map((k, i) => (
                  <polyline
                    key={k}
                    fill="none"
                    stroke={colors[i]}
                    strokeWidth="2"
                    points={d.roc
                      .filter((p) => p.label === k)
                      .map((p) =>
                        [20 + 360 * p.fpr, 185 - 175 * p.tpr].join(","),
                      )
                      .join(" ")}
                  />
                ))}
              </svg>
              {levels.map((k, i) => (
                <small key={k} style={{ color: colors[i], marginRight: 12 }}>
                  {k}
                </small>
              ))}
            </Panel>
          )}
          {reg && (
            <Panel
              title="Gradient descent training loss"
              note="Mean squared error across parameter updates for the NumPy regressor."
            >
              <Chart
                data={r.details["Gradient descent"].loss
                  .map((mse, i) => ({ iteration: i, mse }))
                  .filter((_, i) => i % 8 === 0)}
                x="iteration"
                ys={["mse"]}
                line
              />
            </Panel>
          )}
        </>
      )}
    </>
  );
}
function WasteForecast({ waste }) {
  if (!Number.isFinite(waste)) return null;
  const largest = Math.max(waste, 1);
  const unit = 10 ** Math.floor(Math.log10(largest));
  const ceiling = Math.ceil(largest / unit) * unit;
  return (
    <Panel title="Predicted food waste">
      <figure className="waste-forecast" aria-label={`Estimated food waste: ${fmt(waste)} kilograms`}>
          <div className="forecast-label">
            <strong>Estimated waste</strong>
            <span>{fmt(waste)} kg</span>
          </div>
          <div className="forecast-track" aria-hidden="true">
            <div className="forecast-proposed" style={{ width: (100 * waste / ceiling) + "%" }} />
          </div>
        <div className="forecast-axis" aria-hidden="true">
          <span>0 kg</span><span>{fmt(ceiling / 2)}</span><span>{fmt(ceiling)} kg</span>
        </div>
        <figcaption>Estimated food waste for the selected meal plan</figcaption>
      </figure>
    </Panel>
  );
}

function WastePrediction({ w }) {
  const [values, setValues] = useState(() => Object.fromEntries(
    Object.entries(w.fields).map(([key, field]) => [key, field.value]),
  ));
  const [prediction, setPrediction] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function predict(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setPrediction(null);
    try {
      const result = await post("predict", { values });
      if (!Number.isFinite(result.waste)) {
        throw new Error(w.report.regression.message || "Waste prediction is unavailable for this dataset.");
      }
      setPrediction(result.waste);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Panel title="Meal details" note="Choose the information available before service.">
        <form onSubmit={predict}>
          <fieldset disabled={loading}>
            <div className="controls">
              {Object.entries(w.fields).map(([key, field]) =>
                field.choices ? (
                  <Select key={key} title={label(key)} value={values[key]} items={field.choices}
                    onChange={(value) => { setValues({ ...values, [key]: value }); setPrediction(null); }} />
                ) : (
                  <label key={key}>{label(key)}
                    <input type="number" min="0" step="any" required value={values[key]}
                      onChange={(event) => { setValues({ ...values, [key]: event.target.value }); setPrediction(null); }} />
                  </label>
                ),
              )}
            </div>
            <button type="submit">{loading ? "Predicting…" : "Predict Waste"}</button>
          </fieldset>
        </form>
      </Panel>
      {error && <p role="alert">{error}</p>}
      {loading && <p role="status">Calculating prediction…</p>}
      {prediction !== null && <WasteForecast waste={prediction} />}
    </>
  );
}

export function Planning({ w, mode, mutate }) {
  if (mode === "Waste Prediction") return <WastePrediction w={w} />;
  return <RiskPlanning w={w} mutate={mutate} />;
}

function RiskPlanning({ w, mutate }) {
  const defaults = Object.fromEntries(
    Object.entries(w.fields).map(([k, v]) => [k, v.value]),
  );
  const [values, set] = useState(defaults),
    [pair, result] = useState(null),
    [err, E] = useState(""),
    [low, L] = useState(w.low),
    [high, H] = useState(w.high);
  useEffect(() => {
    let live = true;
    result(null);
    let timer = setTimeout(() => {
      let get = (v) =>
        post("predict", {
          values: v,
        });
      Promise.all([get(values)])
        .then((p) => {
          if (live) {
            result(p);
            E("");
          }
        })
        .catch((e) => {
          if (live) E(e.message);
        });
    }, 160);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [values]);
  const r = w.report.classification;
  const detail = pair?.[0];
  return (
    <>
      {(
        <Panel
          title="Risk thresholds"
          note={
            "Low is below the first cutoff. High starts at the second cutoff. Thresholds use " +
            (w.unit === "%"
              ? "percent of prepared quantity."
              : "kilograms per record.")
          }
        >
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault();
              mutate(() =>
                post("thresholds", { low: Number(low), high: Number(high) }),
              );
            }}
          >
            {[
              ["Moderate begins", low, L],
              ["High begins", high, H],
            ].map(([k, v, f]) => (
              <label key={k}>
                {k} ({w.unit})
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={v}
                  onChange={(e) => f(e.target.value)}
                />
              </label>
            ))}
            <button>Apply and retrain</button>
          </form>
        </Panel>
      )}
      <Panel
        title="Classify a meal plan"
        note="Choose the information available before service."
      >
        <div className="controls">
          {Object.entries(w.fields).map(([k, f]) =>
            f.choices ? (
              <Select
                key={k}
                title={label(k)}
                value={values[k]}
                items={f.choices}
                onChange={(v) => set({ ...values, [k]: v })}
              />
            ) : (
              <label key={k}>
                {label(k)}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={values[k]}
                  onChange={(e) => set({ ...values, [k]: e.target.value })}
                />
              </label>
            ),
          )}
        </div>
      </Panel>
      {err && <p role="alert">{err}</p>}
      {!pair && !err && <p role="status">Calculating prediction…</p>}
      {pair && (
        <>
          {(
            <Panel title="Predicted waste risk">
              <Kpis items={[["Risk level", detail.risk]]} />
            </Panel>
          )}
          {(
            <div className="grid">
              <Panel title="Observed risk distribution">
                <Chart
                  data={Object.entries(w.overview.risk).map(
                    ([risk, count]) => ({ risk, count }),
                  )}
                  x="risk"
                  ys={["count"]}
                />
              </Panel>
              <Panel title="Classifier confusion matrix" note="Rows show observed risk and columns show predicted risk on the held-out dates.">
                {r.details?.[r.best] && <Matrix m={r.details[r.best].matrix} />}
              </Panel>
            </div>
          )}
        </>
      )}
      {[w.report.regression.message, r.message].filter(Boolean).map((m, i) => (
        <p key={i}>{m}</p>
      ))}
    </>
  );
}
