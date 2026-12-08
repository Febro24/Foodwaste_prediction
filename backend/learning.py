"""Fold-local transformations, validation, and independent holdout evaluation."""

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, RegressorMixin, clone
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.impute import SimpleImputer
from sklearn.svm import SVC
from sklearn.model_selection import TimeSeriesSplit, KFold, train_test_split
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score,
    accuracy_score,
    precision_recall_fscore_support,
    confusion_matrix,
    roc_curve,
    auc,
    f1_score,
)
from .data import PLANNING, risk_labels

SEED = 42
LEVELS = ["Low", "Moderate", "High"]


class GradientDescent(RegressorMixin, BaseEstimator):
    def fit(self, X, y):
        # A zero vector gives reproducible initial weights. Include an intercept.
        a = np.column_stack([np.ones(len(X)), X])
        self.weights_ = np.zeros(a.shape[1])
        y = np.asarray(y)
        # For quadratic MSE the largest Hessian eigenvalue bounds a stable step.
        rate = 0.9 / max(2 * np.linalg.norm(a, 2) ** 2 / len(a), 1e-12)
        self.loss_ = []
        for _ in range(1500):
            error = a @ self.weights_ - y
            self.loss_.append(float(np.mean(error**2)))
            gradient = 2 * a.T @ error / len(y)
            self.weights_ -= rate * gradient
            if len(self.loss_) > 1 and abs(self.loss_[-2] - self.loss_[-1]) < 1e-7:
                break
        return self

    def predict(self, X):
        return X @ self.weights_[1:] + self.weights_[0]


# Fit missing-value handling and encoding within each training fold.
def transform(x):
    nums = list(x.select_dtypes("number"))
    cats = [c for c in x if c not in nums]
    steps = [
        SimpleImputer(strategy="median", keep_empty_features=True),
        StandardScaler(),
    ]
    return ColumnTransformer(
        [
            ("num", make_pipeline(*steps), nums),
            (
                "cat",
                make_pipeline(
                    SimpleImputer(strategy="most_frequent", keep_empty_features=True),
                    OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                ),
                cats,
            ),
        ],
        verbose_feature_names_out=False,
    )


def decision_scores(model, x):
    scores = model.decision_function(x)
    if scores.ndim == 1:
        return np.column_stack([-scores, scores])
    return scores


def constrain(values, x):
    upper = x.prepared_kg.fillna(np.inf) if "prepared_kg" in x else np.inf
    return (
        np.clip(np.asarray(values), 0, upper).to_numpy()
        if isinstance(upper, pd.Series)
        else np.clip(values, 0, upper)
    )


# Train and evaluate one prediction pipeline for the requested task.
def train(d, task, low, high):
    classification = task == "classification"
    y = (
        risk_labels(d, low, high)
        if classification
        else d.get("waste_kg", pd.Series(np.nan, index=d.index))
    )
    dated = "date" in d
    valid = y.notna() & (d.date.notna() if dated else True)
    x = d.loc[valid, [c for c in PLANNING if c in d and d.loc[valid, c].notna().any()]]
    y = y.loc[valid]
    fail = lambda msg: ({"message": msg}, {})
    if len(x) < 20 or x.shape[1] == 0:
        return fail(
            "Training requires 20 labelled rows and at least one supported planning feature."
        )
    groups = d.loc[valid, "date"].to_numpy() if dated else np.arange(len(x))
    units = np.unique(groups)
    if len(units) < 10:
        return fail("Training needs at least ten independent dates or records.")
# Keep later dates for the final test to imitate forecasting future services.
    if dated:
        split = int(0.8 * len(units))
        development, test = units[:split], units[split:]
        folds = TimeSeriesSplit(3).split(development)
    else:
        development, test = train_test_split(units, test_size=0.2, random_state=SEED)
        folds = KFold(3, shuffle=True, random_state=SEED).split(development)
    rows = lambda group: np.flatnonzero(np.isin(groups, group))
    tr, te = rows(development), rows(test)
    folds = [(rows(development[a]), rows(development[b])) for a, b in folds]
    if classification and any(y.iloc[a].nunique() < 2 for a, _ in folds):
        return fail(
            "An early training fold has fewer than two risk classes. Review thresholds or add observations."
        )
    if classification:
        name = "Linear SVM"
        estimator = SVC(kernel="linear")
    else:
        name = "Gradient descent"
        estimator = GradientDescent()
    pipeline = make_pipeline(transform(x), estimator)
    curve = []
    for a, b in folds:
        model = clone(pipeline).fit(x.iloc[a], y.iloc[a])

        def score(ix):
            pred = model.predict(x.iloc[ix])
            return (
                f1_score(
                    y.iloc[ix],
                    pred,
                    average="macro",
                    labels=LEVELS,
                    zero_division=0,
                )
                if classification
                else mean_absolute_error(
                    y.iloc[ix], constrain(pred, x.iloc[ix])
                )
            )

        curve.append(dict(n=len(a), train=score(a), validation=score(b)))
    cv = float(np.mean([p["validation"] for p in curve]))
    pipe = pipeline.fit(x.iloc[tr], y.iloc[tr])
    pred = pipe.predict(x.iloc[te])
    actual = y.iloc[te]
    info = {"curve": curve}
    row = {
        "model": name,
        "validation": cv,
        "train": float(np.mean([p["train"] for p in curve])),
    }
    if classification:
        matrix = confusion_matrix(actual, pred, labels=LEVELS)
        negatives = matrix.sum() - matrix.sum(axis=1)
        tn = negatives - (matrix.sum(axis=0) - matrix.diagonal())
        precision, recall, f1, _ = precision_recall_fscore_support(
            actual, pred, labels=LEVELS, average="macro", zero_division=0
        )
        row.update(
            accuracy=accuracy_score(actual, pred),
            precision=precision,
            recall=recall,
            F1=f1,
            specificity=(
                np.mean(tn[negatives > 0] / negatives[negatives > 0])
                if any(negatives > 0)
                else None
            ),
        )
        info["matrix"] = matrix.tolist()
        info["roc"] = []
        scores = decision_scores(pipe, x.iloc[te])
        areas = []
        for j, label in enumerate(pipe.classes_):
            target = actual == label
            if target.nunique() < 2:
                continue
            fp, tp, _ = roc_curve(target, scores[:, j])
            areas.append(auc(fp, tp))
            info["roc"].extend(
                dict(label=label, fpr=u, tpr=v) for u, v in zip(fp, tp)
            )
        row["AUC"] = float(np.mean(areas)) if areas else None
    else:
        pred = constrain(pred, x.iloc[te])
        row.update(
            MAE=mean_absolute_error(actual, pred),
            RMSE=np.sqrt(mean_squared_error(actual, pred)),
            R2=r2_score(actual, pred) if len(actual) > 1 else None,
        )
        info["points"] = [
            dict(actual=a, predicted=b, residual=a - b)
            for a, b in zip(actual, pred)
        ]
        info["loss"] = pipe[-1].loss_
    return (
        dict(
            best=name,
            metrics=[row],
            details={name: info},
            features=list(x),
            train_rows=len(tr),
            test_rows=len(te),
            split="Chronological by date" if dated else "Seeded random holdout",
        ),
        {name: pipe},
    )
