import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Sprout,
  Leaf,
  LayoutDashboard,
  Database,
  ChartNoAxesCombined,
  SlidersHorizontal,
  ShieldCheck,
  Network,
  ChartColumn,
  BookOpen,
  ArrowUpRight,
  ArrowRight,
  Menu,
  X,
  Utensils,
  Scale,
} from "lucide-react";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./style.css";
import { api, Panel, Table } from "./ui";
import { Overview, Explorer, Analytics, Patterns } from "./Analysis";
import { Performance, Planning } from "./Models";
const pages = [
  "Overview",
  "Dataset Explorer",
  "Waste Analytics",
  "Waste Prediction",
  "Risk Classification",
  "Consumption Patterns",
  "Model Performance",
  "About Project",
];
const icons = [
  LayoutDashboard,
  Database,
  ChartNoAxesCombined,
  SlidersHorizontal,
  ShieldCheck,
  Network,
  ChartColumn,
  BookOpen,
];
const slug = (p) => p.toLowerCase().replaceAll(" ", "-");
function Brand() {
  return (
    <a className="brand" href="#">
      <span>
        <Sprout size={25} />
      </span>
      FoodWise
    </a>
  );
}
function Landing() {
  return (
    <main className="landing">
      <header>
        <Brand />
        <a className="launch" href="#overview">
          Launch Dashboard <ArrowUpRight size={17} />
        </a>
      </header>
      <section className="hero">
        <div>
          <div className="eyebrow">
            <Leaf size={15} />
            Institutional food intelligence
          </div>
          <h1>
            Predict smarter.
            <br />
            Prepare better.
            <br />
            <i>Waste less.</i>
          </h1>
          <p>
            Bring the kitchen log to the planning table. Explore service-day
            waste, forecast leftovers and compare meal plans before preparation
            begins.
          </p>
          <a className="launch" href="#overview">
            Launch Dashboard <ArrowRight size={18} />
          </a>
        </div>
        <figure>
          <img
            src="/harvest.jpg"
            alt="Fresh vegetables, grains and greens arranged in a bowl"
          />
          <figcaption>
            <Sprout /> Sustainable meal planning
          </figcaption>
        </figure>
      </section>
      <section className="capabilities">
        {[
          [
            Scale,
            "Measure waste",
            "Explore recorded quantities and find the meals with the highest waste.",
          ],
          [
            Network,
            "Forecast service",
            "Evaluate waste and risk predictions and discover recurring consumption patterns.",
          ],
          [
            Utensils,
            "Plan preparation",
            "Compare predicted waste for different meal plans.",
          ],
        ].map(([Icon, title, description]) => (
          <article key={title}>
            <Icon />
            <h2>{title}</h2>
            <p>{description}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
const modules = [
  [
    "1",
    "Parameter estimation and regression",
    "Linear regression trained with gradient descent",
  ],
  [
    "2",
    "Regularisation and classification",
    "Linear SVM for waste risk",
  ],
  ["3", "Unsupervised learning", "K-Means clustering with a PCA plot"],
  [
    "5",
    "Evaluation and sampling",
    "Validation folds and independent holdout",
  ],
];
function About() {
  return (
    <>
      <Panel title="Advanced Machine Learning microproject">
        <p>
          FoodWise uses measured meal-service records to study waste, forecast
          future service and compare preparation scenarios.
        </p>
        <Table
          rows={modules.map(([module, topic, implementation]) => ({
            module,
            topic,
            implementation,
          }))}
        />
      </Panel>
      <Panel title="Default dataset and limitations">
        <p>
          Kuusisto, Latva and Wilén recorded 155 school days in Western Finland.
          Total waste combines kitchen and serving waste with plate waste when
          both weights exist. The final 20 days involved an intervention. One
          school and one menu cycle limit transfer to other kitchens.
        </p>
        <p>
          Labels such as Menu 1 identify dishes. The school did not provide recipe names,
          prepared quantities or consumption weights. Risk cutoffs are planning
          assumptions. Actual diner counts stay in retrospective analysis.
        </p>
        <a href="https://doi.org/10.5281/zenodo.20825233">
          Dataset record and CC BY 4.0 attribution ↗
        </a>
      </Panel>
    </>
  );
}
// Load the workspace and render the page selected by the URL hash.
function App() {
  let route = () => pages.find((p) => slug(p) === location.hash.slice(1)) || "";
  let [page, P] = useState(route),
    [w, W] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [open, O] = useState(false),
    [rev, V] = useState(0);
  useEffect(() => {
    let f = () => {
      P(route());
      O(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  async function load() {
    E("");
    try {
      W(await api("workspace"));
      V((x) => x + 1);
    } catch (e) {
      E(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  async function mutate(fn) {
    B(true);
    E("");
    try {
      await fn();
      await load();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  if (!page) return <Landing />;
  return (
    <div className="shell">
      <aside className={open ? "open" : ""}>
        <Brand />
        <small>WORKSPACE</small>
        <nav>
          {pages.map((p, i) => {
            let Icon = icons[i];
            return (
              <a
                key={p}
                aria-current={p === page ? "page" : undefined}
                href={"#" + slug(p)}
              >
                <Icon size={17} />
                {p}
              </a>
            );
          })}
        </nav>
        <div className="sidefoot">
          <Sprout size={17} /> Sustainable operations
        </div>
      </aside>
      <main className="workspace">
        <header>
          <button
            className="menubtn"
            aria-label="Toggle navigation"
            onClick={() => O(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
          <span>
            Workspace <b>/</b> {page}
          </span>
          <Leaf size={18} />
        </header>
        <div className="content">
          <div className="pagehead">
            <div className="eyebrow">FoodWise intelligence</div>
            <h1>{page}</h1>
            <p>
              {page === "Waste Prediction"
                ? "Estimate food waste with a linear regression model"
                : page === "Risk Classification"
                  ? "Classify food waste risk with a linear SVM"
                  : page === "Consumption Patterns"
                    ? "Explore similar lunch services with K-means clustering"
                : w?.name}
            </p>
          </div>
          {error && (
            <div role="alert">
              {error} <button onClick={load}>Reload workspace</button>
            </div>
          )}
          {busy && (
            <div role="status">Updating the dataset and training models…</div>
          )}
          {!w && !error && <p role="status">Loading workspace…</p>}
          {w && (
            <fieldset disabled={busy} key={rev}>
              {page === "Overview" ? (
                <Overview w={w} />
              ) : page === "Dataset Explorer" ? (
                <Explorer w={w} mutate={mutate} />
              ) : page === "Waste Analytics" ? (
                <Analytics w={w} />
              ) : page === "Consumption Patterns" ? (
                <Patterns w={w} />
              ) : page === "Model Performance" ? (
                <Performance w={w} />

              ) : page === "About Project" ? (
                <About />
              ) : (
                <Planning key={page} w={w} mode={page} mutate={mutate} />
              )}
            </fieldset>
          )}
        </div>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
