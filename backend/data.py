"""Local CSV schema and descriptive statistics. All weights are in kilograms."""

from pathlib import Path
import re
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT / "data/school.csv"
PLANNING = [
    "weekday",
    "month",
    "menu",
    "meal_type",
    "food_category",
    "expected_diners",
    "prepared_kg",
    "event",
    "holiday",
    "weather",
]
MASS = ["prepared_kg", "consumed_kg", "waste_kg"]
ALIASES = {
    "food_waste_kg": "waste_kg",
    "quantity_wasted_kg": "waste_kg",
    "food_prepared_kg": "prepared_kg",
    "quantity_prepared_kg": "prepared_kg",
    "food_consumed_kg": "consumed_kg",
    "quantity_consumed_kg": "consumed_kg",
    "day_of_week": "weekday",
    "special_event": "event",
}


# Normalize uploaded records before analysis and model training.
def clean(raw):
    d = raw.drop_duplicates().copy()
    d.columns = [re.sub(r"[^a-z0-9]+", "_", str(c).lower()).strip("_") for c in d]
    d = d.rename(columns=ALIASES)
    if d.columns.duplicated().any():
        raise ValueError("Multiple columns map to the same field.")
    if "date" in d:
        d["date"] = pd.to_datetime(
            d.date, errors="coerce", format="mixed"
        ).dt.normalize()
        d["weekday"] = d.date.dt.day_name()
        d["month"] = d.date.dt.month.astype("Int64").astype("string")
    for c in set(MASS + ["expected_diners", "diners", "plate_kg", "kitchen_kg"]) & set(
        d
    ):
        d[c] = pd.to_numeric(d[c], errors="coerce").replace([np.inf, -np.inf], np.nan)
        d.loc[d[c] < 0, c] = np.nan
    for c in set(PLANNING) & set(d) - {"prepared_kg", "expected_diners"}:
        d[c] = d[c].astype("string").str.strip().replace("", pd.NA).astype(object)
        d[c] = d[c].where(d[c].notna(), np.nan)
    return (
        d.sort_values("date", kind="stable").reset_index(drop=True)
        if "date" in d
        else d.reset_index(drop=True)
    )


def records(frame):
    import json

    return json.loads(frame.to_json(orient="records", date_format="iso"))


def profile(raw):
    return {
        "rows": len(raw),
        "columns": len(raw.columns),
        "duplicates": int(raw.duplicated().sum()),
        "preview": records(raw.head(60)),
        "schema": [
            {
                "column": c,
                "dtype": str(raw[c].dtype),
                "missing": int(raw[c].isna().sum()),
                "unique": raw[c].nunique(),
            }
            for c in raw
        ],
        "statistics": records(
            raw.describe(include="all").T.rename_axis("column").reset_index()
        ),
    }


def summarize(d, low, high):
    numeric = d.select_dtypes("number")
    series = {}
    boxes = []
    hist = []
    for c in numeric:
        x = numeric[c].dropna()
        if x.empty:
            continue
        a, b, m, e, z = x.quantile([0, 0.25, 0.5, 0.75, 1])
        boxes.append(
            dict(
                feature=c,
                min=a,
                q1=b,
                median=m,
                q3=e,
                max=z,
                outliers=int(((x < b - 1.5 * (e - b)) | (x > e + 1.5 * (e - b))).sum()),
            )
        )
        counts, edges = np.histogram(x, bins=10)
        hist.extend(
            dict(feature=c, bin=f"{i:.1f}–{j:.1f}", count=int(n))
            for i, j, n in zip(edges, edges[1:], counts)
        )
    masses = [c for c in MASS if c in d and d[c].count()]
    for c in ["date", "weekday", "menu", "meal_type", "food_category"]:
        if c in d and masses:
            g = d.groupby(c)[masses].sum(min_count=1).reset_index()
            series[c] = records(g)
    totals = {c: float(d[c].sum()) for c in masses}
    corr = numeric.corr().stack().rename("r").rename_axis(["x", "y"]).reset_index()
    insights = []
    if "waste_kg" in d:
        for c, rows in series.items():
            valid = [r for r in rows if r.get("waste_kg") is not None]
            if valid:
                best = max(valid, key=lambda r: r["waste_kg"])
                insights.append(
                    f"Highest recorded total by {c.replace('_',' ')}: {str(best[c]).split('T')[0]} ({best['waste_kg']:.1f} kg)."
                )
    risk = risk_labels(d, low, high)
    paired = (
        d[["waste_kg", "prepared_kg"]].dropna()
        if set(["waste_kg", "prepared_kg"]) <= set(d)
        else pd.DataFrame()
    )
    paired = paired[paired.prepared_kg > 0] if len(paired) else paired
    return dict(
        rows=len(d),
        totals=totals,
        series=series,
        boxes=boxes,
        hist=hist,
        correlation=records(corr),
        insights=insights,
        risk=risk.value_counts().to_dict(),
        daily=(
            d.groupby("date").waste_kg.sum(min_count=1).mean()
            if "date" in series and "waste_kg" in masses
            else None
        ),
        percent=(
            100 * paired.waste_kg.sum() / paired.prepared_kg.sum()
            if len(paired)
            else None
        ),
    )


# Convert measured waste into the three risk classes used by the classifier.
def risk_labels(d, low, high):
    y = d.get("waste_kg", pd.Series(np.nan, index=d.index, dtype=float))
    if "prepared_kg" in d:
        y = 100 * y / d.prepared_kg.where(d.prepared_kg > 0)
    return pd.cut(
        y, [-np.inf, low, high, np.inf], labels=["Low", "Moderate", "High"], right=False
    ).astype(object)
