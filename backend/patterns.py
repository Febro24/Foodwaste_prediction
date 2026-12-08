import numpy as np
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import silhouette_score
from .data import records


# Group complete measured records and project them onto two display axes.
def discover(d):
    cols = [
        c
        for c in [
            "prepared_kg",
            "consumed_kg",
            "waste_kg",
            "diners",
            "expected_diners",
            "plate_kg",
            "kitchen_kg",
        ]
        if c in d and d[c].nunique() > 1
    ]
    # Total waste is exactly the sum of both streams in the default dataset.
    if {"plate_kg", "kitchen_kg", "waste_kg"} <= set(cols):
        cols.remove("waste_kg")
    if len(cols) < 2:
        return {"message": "PCA requires two varying measured quantities."}
    sample = d.dropna(subset=cols)
    if len(sample) > 800:
        sample = sample.sample(800, random_state=42).sort_index()
    if len(sample) < 5:
        return {"message": "Clustering needs five complete records."}
    z = StandardScaler().fit_transform(sample[cols])
    coords = PCA(2).fit_transform(z)
    elbow = []
    best = None
    for k in range(2, min(8, len(sample) - 1, len(np.unique(z, axis=0))) + 1):
        km = KMeans(k, n_init=10, random_state=42).fit(z)
        score = silhouette_score(z, km.labels_)
        elbow.append(dict(k=k, inertia=km.inertia_, silhouette=score))
        if best is None or score > best[0]:
            best = (score, k, km.labels_)
    if best is None:
        return {"message": "Insufficient distinct observations."}
    score, _, labels = best
    groups = sample.assign(cluster=labels).groupby("cluster")
    stats = groups[list(dict.fromkeys(cols + (["waste_kg"] if "waste_kg" in sample else [])))].mean()
    stats["records"] = groups.size()
    result = dict(
        points=[dict(x=x, y=y, group=str(int(g))) for (x, y), g in zip(coords, labels)],
        profiles=records(stats.reset_index()),
        silhouette=score,
    )
    return dict(features=cols, rows=len(sample), elbow=elbow, methods={"K-Means": result})
