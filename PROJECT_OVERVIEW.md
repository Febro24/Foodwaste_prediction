# FoodWise project overview

FoodWise is a local application that explores school lunch waste, estimates waste in kilograms, classifies waste risk, and groups similar records. The React interface talks to a FastAPI backend.

## Dataset

The included `data/school.csv` contains 155 lunch-day records from a secondary school in Western Finland. Its columns are `date`, `menu` (a recipe identifier), `diners`, `kitchen_kg`, `plate_kg`, and `waste_kg`. Total waste combines kitchen and serving waste with plate waste when both measurements are available. One record lacks a complete total. The final 20 days involved an intervention.

The source workbook is `data/school.xlsx`. The dataset and its attribution are described in the README. Actual diners and measured waste components are known after service, so the prediction models use available planning fields such as menu, weekday, and month instead.

## How the application works

1. FastAPI loads the saved workspace or builds it from the school CSV. Uploading another CSV or changing risk thresholds rebuilds the workspace.
2. `backend/data.py` cleans column names and values, derives weekday and month from dates, and calculates descriptive summaries and risk labels.
3. `backend/learning.py` trains a linear regression model using gradient descent to predict waste kilograms and a linear SVM to predict Low, Moderate, or High risk. For dated data, the latest fifth of dates is held out for testing and earlier dates are used in expanding validation folds. Preprocessing is fitted within each fold.
4. `backend/patterns.py` scales measured values, runs K-means for several cluster counts, selects the highest silhouette score, and uses PCA to display the groups.
5. The backend stores the trained pipelines, data and results in `models/workspace.joblib`. The frontend requests the workspace and sends planning inputs to the prediction API.
6. The dashboard shows dataset exploration, analytics, predictions, risk classification, clusters and model performance.

For the included data the default risk boundaries are 12 and 22 kg per record. For uploaded data with a `prepared_kg` column, the default thresholds are 10% and 20% of preparation. These thresholds can be changed in the dashboard.

## Files

| File | Purpose |
| --- | --- |
| `backend/main.py` | FastAPI endpoints, workspace rebuilding, persistence and scenario prediction. |
| `backend/data.py` | Dataset cleaning, supported planning fields, summaries and risk labels. |
| `backend/learning.py` | Preprocessing, gradient descent regression, linear SVM, validation and metrics. |
| `backend/patterns.py` | Scaling, K-means clustering, silhouette scores and PCA coordinates. |
| `backend/requirements.txt` | Python dependencies. |
| `frontend/App.jsx` | Landing page, navigation, workspace loading and page routing. |
| `frontend/Analysis.jsx` | Overview, dataset explorer, analytics and cluster views. |
| `frontend/Models.jsx` | Model evaluation, prediction and risk screens. |
| `frontend/ui.jsx` | Shared charts, tables, controls and API requests. |
| `frontend/style.css` | Dashboard layout, colours and responsive styles. |
| `frontend/index.html` | HTML entry point for the React app. |
| `frontend/vite.config.js` | Vite configuration and development API proxy. |
| `frontend/package.json` and `package-lock.json` | Frontend dependencies, scripts and locked versions. |
| `frontend/public/harvest.jpg` | Landing page image. |
| `frontend/dist/` | Built frontend served by FastAPI. |
| `data/school.csv` and `data/school.xlsx` | Default dataset and source workbook. |
| `models/workspace.joblib` | Saved dataset, models and calculated results. |
| `notebooks/FoodWise_ML.ipynb` | Exploratory analysis and model evaluation using backend functions. |
| `README.md` | Setup, dataset attribution and usage details. |
| `.gitignore` | Files Git should ignore. |

## Prediction example

In Waste Prediction, choose a menu and other available planning fields. The frontend posts those values to `/api/predict`. The backend applies the saved preprocessing and regression pipeline, constrains the result to a nonnegative value, and returns estimated waste. The SVM returns a risk label and decision scores. The baseline button lets you compare the current inputs with a second scenario.
