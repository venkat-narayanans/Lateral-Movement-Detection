<a href=".github/readme/model.stl">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset=".github/readme/hero-still.webp">
    <img src=".github/readme/hero.webp" width="100%" alt="A red line hops from computer to computer across a network, turning each screen red, until a yellow magnifying glass catches it">
  </picture>
</a>

<p align="center"><sub>Click the scene to open it as a 3D model you can turn and zoom.</sub></p>

# Lateral Movement Detection & SOC Triage System

Finds attackers who are already inside a network and moving from computer to computer, using real login records from Los Alamos National Laboratory (LANL). A machine learning model scores each login, and a dashboard shows a security analyst which ones look suspicious and why.

Final-year research and engineering project.

## Results

The first model looked excellent and then failed on later data. Finding out why, and fixing it, is the main result of this project.

Both models below were tested on the same held-out window: 2,174,232 login events, 92 of them real attacks, recorded days after the training data. That window was never used for training or for choosing thresholds.

| On the held-out window | First model | Final model |
|---|---|---|
| PR-AUC | 0.126 | **0.716** |
| Precision | 8.2% | **73.1%** |
| Recall | **48.9%** | 41.3% |
| False alarms | 506 (253 per hour) | **14 (7 per hour)** |

- **What went wrong:** the first model scored 0.952 PR-AUC on its own test window. It relied on counters that only ever went up, so later activity looked different from anything it had learned.
- **What fixed it:** 23 features measured over sliding 5-minute and 1-hour windows, plus training on six separate time windows. Changing the features alone, with the same training data, raised PR-AUC from 0.126 to 0.653.
- **What did not help:** graph neural networks. Adding a graph attention network to the behavioural features gave no reliable gain and raised many more false alarms.

### Limitations

- The final model is tuned for few false alarms, and it misses more than half of the attacks in the held-out window. A version trained on one window catches 68.5% of them, with 29 false alarms.
- Nearly all recorded attacks in this dataset (701 of 749) come from one source computer. In a separate check on a different attacking computer, with only 5 attack events, the final model ranked them highly but raised no alerts.
- The first model's 0.952 comes from a test set with only 11 attacks, so treat it with caution.

## How it works

```mermaid
flowchart LR
    A[LANL login records] --> B[Event stream]
    B --> C[Behavioural features]
    B --> D[Temporal graph]
    C --> E[XGBoost detector]
    D --> F[Graph neural network experiments]
    E --> G[TreeSHAP explanations]
    G --> H[Replay API]
    H --> I[Analyst dashboard]
```

1. **Stream** the login records in bounded time windows, without loading the full 7.6 GB file into memory.
2. **Build features** for each login using only what happened before it, so the model never sees the future.
3. **Score** each login with XGBoost. The alert threshold is chosen on validation data and then frozen.
4. **Explain** each alert with exact TreeSHAP values.
5. **Replay** the held-out window through the API, which never sends the dashboard anything later than the replay clock.

An event counts as an attack only when its time, user, source and destination exactly match LANL's red-team records.

## Open it up

<details>
<summary><b>The dashboard, page by page</b></summary>
<br>

| Page | What it shows |
|---|---|
| Overview | Replay status and key figures |
| Alerts | Suspicious logins to filter and triage |
| Investigation | Why one login was flagged, with related activity |
| Network Graph | Connections between computers and users |
| Digital Twin | A 3D simulation of a 25-computer network |
| Experiments | Model comparisons and curves |
| Pipeline | Data and processing statistics |
| Demo Lab | Made-up attack scenarios run through the real model |

The live view is a replay of historical data, not a connection to a real network. The Demo Lab uses synthetic events, which are never counted in the results above.

</details>

<details>
<summary><b>Tech stack</b></summary>
<br>

- **Machine learning:** Python, XGBoost, PyTorch, PyTorch Geometric, scikit-learn, TreeSHAP (through XGBoost)
- **Backend:** aiohttp, server-sent events
- **Frontend:** Next.js, React, TypeScript, Tailwind CSS, Cytoscape.js, Three.js
- **Testing:** pytest

</details>

<details>
<summary><b>Run it yourself</b></summary>
<br>

The project was developed on Windows with Python 3.10. You also need Node.js. The commands below are for PowerShell.

### 1. Install

```powershell
git clone https://github.com/venkat-narayanans/Lateral-Movement-Detection.git
cd Lateral-Movement-Detection
py -3.10 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-base.txt -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pip install -r requirements-gnn.txt --extra-index-url https://download.pytorch.org/whl/cu124
npm --prefix frontend install
```

`requirements-gnn.txt` installs the CUDA build of PyTorch and also brings in `aiohttp` and `psutil`, which the API and experiment scripts use. For a CPU-only computer, follow the note inside that file.

### 2. Get the data

The dataset is not included. Download `auth.txt.gz` and `redteam.txt.gz` from [LANL](https://csr.lanl.gov/data/cyber1/) and put them in `data/raw/lanl/`.

### 3. Prepare the dashboard data

Run these in order. The first takes about 10 minutes and the second about 17 on the development laptop.

```powershell
.\.venv\Scripts\python.exe scripts/build_dashboard_data.py
.\.venv\Scripts\python.exe scripts/build_v2_windows.py
.\.venv\Scripts\python.exe scripts/build_dashboard_v2.py
```

### 4. Start it

```powershell
.\start_dashboard.bat
```

This builds the frontend the first time, starts the API on port 8000 and opens the dashboard at `http://localhost:3000`.

### Tests and experiments

The tests use small synthetic examples, so they do not need the LANL data.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe scripts/run_m5_upgrade.py
```

The second command reproduces the model comparison and needs the data from step 3.

</details>

<details>
<summary><b>Project structure</b></summary>
<br>

```text
ml/         Features, graph building, models and evaluation
backend/    Replay API, alerts, explanations and the digital twin
frontend/   Analyst dashboard
scripts/    Data preparation, experiments and launch scripts
tests/      Automated tests
docs/       Early research notes, threat model and data dictionary
```

Every experiment, including the ones that failed, is recorded in [PROJECT_STATE.md](PROJECT_STATE.md). The final results are in section 40.

</details>

## Data source

A. D. Kent, *Comprehensive, Multi-Source Cyber-Security Events*, Los Alamos National Laboratory, 2015. [doi:10.17021/1179829](https://doi.org/10.17021/1179829)

## Author

Built by Venkat Narayanan S. [GitHub](https://github.com/venkat-narayanans) | [LinkedIn](https://www.linkedin.com/in/venkatnarayanans/)
