# FoodWise
Predict Smarter. Prepare Better. Waste Less.

A local React and FastAPI workspace for measured food waste, advance meal planning and an Advanced Machine Learning viva. Includes a trained Joblib workspace, an executable notebook, eight dashboard pages, and the original school measurement workbook.

## Run locally
Use Python 3.11 and Node 22. From the project root on Windows:

# TO RUN : cd "D:\projects\AML Microproject"
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000

cd "D:\projects\AML Microproject\frontend"
npm.cmd run build
npm run dev


```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python -m pip install -r backend/requirements.txt
cd frontend
npm.cmd ci
npm.cmd run build
cd ..
.\.venv\Scripts\python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000 and select **Launch Dashboard**. Interactive API documentation lives at /docs. For development, start the same FastAPI server, then use `npm run dev` inside frontend. Vite proxies /api to port 8000. Use a single server worker for this local, single-user workspace.

## Dataset and attribution
Arja Kuusisto, Jenni Latva and Ella Wilén, *Food waste dataset: secondary school in Finland 2024–2025*. [Zenodo record and original workbook](https://doi.org/10.5281/zenodo.20825233), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The local CSV renames DATE, MENU, DINERS, KSW kg and PW kg, omits redundant gram columns, and sums both kilogram streams for waste_kg only when both are present. The study contains 155 lunch days. One day lacks kitchen and serving waste. Aggregate total waste and its daily average cover 154 complete days. The last 20 days involved an intervention. Results describe one secondary school in Western Finland. The menu labels, such as Menu 1, identify recipes but do not provide recipe names. Actual attendance is retrospective. The school did not record preparation or consumption weights, prices, carbon factors, or realised savings. Landing photograph [source on Unsplash Images](https://images.unsplash.com/photo-1512621776951-a57141f2eefd).

## Use your own records
Upload a UTF-8 CSV from Dataset Explorer. Upload replaces the active workspace after training succeeds. **Load school dataset** restores the included data and models. Each record should describe a comparable meal, day or service unit. Use consistent units and ISO dates. Recognised headers (case-insensitive, spaces become underscores):

| Field | Meaning |
|---|---|
| waste_kg | Measured total waste, regression target |
| prepared_kg | Quantity committed or known at planning time. Include only if available before service |
| consumed_kg | Measured consumption used for retrospective analysis and demand estimates |
| date | Service date, supplies weekday and month |
| menu, weekday, meal_type, food_category, event, holiday, weather | Categories known at planning time. Supply weather forecasts if used |
| expected_diners | Advance estimate of attendance |
| diners, plate_kg, kitchen_kg | Retrospective measurements |

Other columns remain in the explorer. Numeric quantities without documented kilogram units are not mapped automatically. Invalid or negative weights become missing, repeated source rows are removed and missing targets excluded from training. Missing planning values are imputed inside each training fold. Missing dates are excluded from time-based evaluation. Undated files use a seeded random split. Numeric distributions and Tukey fences describe the cleaned dataset. Missing capabilities are marked in the UI. Local limits are 5 MB, 10,000 rows and 100 columns. Dense one-hot encoding limits categorical levels to 90 in total. Clustering uses up to 800 reproducibly sampled complete records.

## Models and interpretation
- Linear regression trained with gradient descent predicts discarded kilograms. Linear SVM classifies the risk from advance planning inputs. K-means groups measured service records, with the cluster count chosen by silhouette score. PCA projects those clusters onto two axes for display.
- The latest fifth of distinct dates forms the final test. Three development folds measure validation MAE for waste and macro F1 for risk. Each pipeline is then fitted on the development records and evaluated on the holdout.
- Regression outputs are constrained to zero or above and capped at planned preparation if provided. The same constraints apply during scoring. Features with zero validation support can have uncertain effects. The risk classifier is a separate estimate and may disagree with the regression-derived risk band.
- With prepared_kg, bands begin at 10% and 20% of preparation by default. A zero denominator excludes the record from risk labelling. Otherwise, bands begin at 12 and 22 kg per record. Change boundaries on Risk Classification. These are illustrative planning cutoffs.
- Specificity is macro true-negative rate over evaluable classes. Macro F1 includes the three configured labels with zero for undefined scores. AUC averages one-vs-rest classes with both outcomes on the holdout.
- Scenario sensitivities replace one input with its historical median or mode. Effects may overlap. The simulator keeps a baseline while you change inputs.
- The dated school holdout includes an intervention and returns weak predictive scores. Use the app to study model behaviour and evaluate it against local operating data before using forecasts for production planning.

## Academic notebook
Install Jupyter and Matplotlib in the Python environment, then open the notebook:

```powershell
.\.venv\Scripts\python -m pip install jupyter matplotlib
.\.venv\Scripts\python -m jupyter notebook notebooks/FoodWise_ML.ipynb
```

The notebook reads the included CSV, trains its own models and plots real outputs using the shared backend functions. The dashboard snapshot is independent. To rebuild the distributed snapshot, select **Load school dataset**. Keep the model file local and load only trusted project artifacts.

