"""One locally persisted workspace. Replace the complete snapshot after training succeeds."""

from io import BytesIO
import os
from threading import RLock
from tempfile import NamedTemporaryFile
import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from threadpoolctl import threadpool_limits
try:
    # Local development imports the app as ``backend.main``.
    from .data import ROOT, DEFAULT, PLANNING, clean, profile, summarize
    from .learning import train, LEVELS, constrain, decision_scores
    from .patterns import discover
except ImportError:
    # Vercel's backend service root is this directory, so its entrypoint is
    # imported as the top-level module ``main`` instead of ``backend.main``.
    from data import ROOT, DEFAULT, PLANNING, clean, profile, summarize
    from learning import train, LEVELS, constrain, decision_scores
    from patterns import discover

app = FastAPI(title="FoodWise")
lock = RLock()
cache = ROOT / "models/workspace.joblib"


def build(raw, name, low=None, high=None):
    if raw.empty or len(raw) > 10000 or len(raw.columns) > 100:
        raise ValueError("Use a CSV with 1–10,000 rows and up to 100 columns.")
    d = clean(raw)
    low, high = (
        (low, high)
        if low is not None
        else ((10, 20) if "prepared_kg" in d else (12, 22))
    )
    if high <= low:
        raise ValueError("High threshold must exceed the moderate threshold.")
    report = {}
    models = {}
    for task in ["regression", "classification"]:
        # Bound the size of dense one-hot encoded training inputs.
        if (
            sum(d[c].nunique() for c in PLANNING if c in d and d[c].dtype == object)
            > 90
        ):
            report[task] = {
                "message": "Reduce the planning categories to 90 distinct levels in total for local model training."
            }
            models[task] = {}
        else:
            report[task], models[task] = train(d, task, low, high)
    return dict(
        version=3,
        raw=raw,
        data=d,
        name=name,
        low=low,
        high=high,
        report=report,
        models=models,
        patterns=discover(d),
    )


# Build a complete workspace before replacing the saved snapshot.
def replace(raw, name, low=None, high=None):
    global state
    with lock, threadpool_limits(limits=1):
        new = build(raw, name, low, high)
        cache.parent.mkdir(exist_ok=True)
        with NamedTemporaryFile(dir=cache.parent, delete=False) as f:
            temp = f.name
        try:
            joblib.dump(new, temp, compress=3)
            os.replace(temp, cache)
        finally:
            if os.path.exists(temp):
                os.unlink(temp)
        state = new


if cache.exists():
    state = joblib.load(cache)
    if state.get("version") != 3:
        replace(state["raw"], state["name"], state["low"], state["high"])
else:
    replace(pd.read_csv(DEFAULT), "Western Finland school lunches")


def safe(obj):
    if isinstance(obj, dict):
        return {str(k): safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [safe(v) for v in obj]
    if isinstance(obj, (np.integer, np.floating)):
        obj = obj.item()
    if isinstance(obj, float) and not np.isfinite(obj):
        return None
    return obj


@app.get("/api/workspace")
def workspace():
    s = state
    d = s["data"]
    fields = {}
    for c in PLANNING:
        if c not in d or not d[c].count():
            continue
        numeric = pd.api.types.is_numeric_dtype(d[c])
        fields[c] = dict(
            value=float(d[c].median()) if numeric else str(d[c].mode()[0]),
            choices=None if numeric else sorted(map(str, d[c].dropna().unique())),
        )
    return safe(
        dict(
            name=s["name"],
            schema=profile(s["raw"]),
            fields=fields,
            low=s["low"],
            high=s["high"],
            unit="%" if "prepared_kg" in d else "kg",
            report=s["report"],
            patterns=s["patterns"],
            overview=summarize(d, s["low"], s["high"]),
        )
    )


@app.get("/api/analytics")
def analytics(
    start: str = "", end: str = "", meal_type: str = "", food_category: str = ""
):
    s = state
    d = s["data"]
    for c, v in [("meal_type", meal_type), ("food_category", food_category)]:
        if c in d and v:
            d = d[d[c] == v]
    if "date" in d:
        if start:
            d = d[d.date >= pd.Timestamp(start)]
        if end:
            d = d[d.date <= pd.Timestamp(end)]
    return safe(summarize(d, s["low"], s["high"]))


@app.post("/api/upload")
async def upload(request: Request):
    body = await request.body()
    if len(body) > 5_000_000:
        raise HTTPException(413, "Maximum CSV size is 5 MB.")
    try:
        raw = pd.read_csv(BytesIO(body))
        replace(raw, request.query_params.get("name", "Uploaded CSV"))
    except (ValueError, UnicodeError) as exc:
        raise HTTPException(422, str(exc))
    return {"rows": len(raw)}


@app.post("/api/default")
def restore():
    replace(pd.read_csv(DEFAULT), "Western Finland school lunches")
    return {"ok": True}


class Thresholds(BaseModel):
    low: float = Field(ge=0, allow_inf_nan=False)
    high: float = Field(gt=0, allow_inf_nan=False)


@app.post("/api/thresholds")
def thresholds(v: Thresholds):
    try:
        with lock:
            replace(state["raw"], state["name"], v.low, v.high)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    return {"ok": True}


class Scenario(BaseModel):
    values: dict
    regression: str = ""
    classification: str = ""
    buffer: float = Field(default=5, ge=0, le=100)


@app.post("/api/predict")
# Apply the saved regression and classification pipelines to planning inputs.
def predict(q: Scenario):
    s = state
    out = {}
    for task in ["regression", "classification"]:
        report = s["report"][task]
        if "best" not in report:
            continue
        name = getattr(q, task) or report["best"]
        if name not in s["models"][task]:
            raise HTTPException(422, "Unknown model")
        cols = report["features"]
        if any(c not in q.values for c in cols):
            raise HTTPException(422, "Supply all planning fields.")
        x = pd.DataFrame([{c: q.values[c] for c in cols}])
        for c in cols:
            if c in ["expected_diners", "prepared_kg"]:
                try:
                    x[c] = pd.to_numeric(x[c])
                except ValueError:
                    raise HTTPException(422, "Enter a numeric planning quantity.")
                if not np.isfinite(x[c].iloc[0]) or x[c].iloc[0] < 0:
                    raise HTTPException(422, "Enter a finite nonnegative quantity.")
            else:
                x[c] = x[c].astype(str)
        m = s["models"][task][name]
        pred = m.predict(x)
        if task == "regression":
            w = float(constrain(pred, x)[0])
            out.update(waste=w, model=name)
            if "prepared_kg" in x and x.prepared_kg[0] > 0:
                out["percent"] = 100 * w / x.prepared_kg[0]
            basis = out.get("percent") if "prepared_kg" in x else w
            if basis is not None:
                out["regression_risk"] = LEVELS[
                    int(basis >= s["low"]) + int(basis >= s["high"])
                ]
            factors = []
            for c in cols:
                ref = x.copy()
                ref[c] = (
                    s["data"][c].dropna().median()
                    if c in ["prepared_kg", "expected_diners"]
                    else s["data"][c].mode()[0]
                )
                factors.append(
                    dict(
                        feature=c,
                        change_kg=w - float(constrain(m.predict(ref), ref)[0]),
                    )
                )
            out["factors"] = sorted(factors, key=lambda f: -abs(f["change_kg"]))[:4]
        else:
            out.update(risk=pred[0], classifier=name)
            out["scores"] = dict(zip(m.classes_, decision_scores(m, x)[0]))
    return safe(out)


if (ROOT / "frontend/dist").exists():
    app.mount(
        "/", StaticFiles(directory=ROOT / "frontend/dist", html=True), name="frontend"
    )
