# ⚖️ LexGuard — Hybrid Contract Risk & Compliance Auditor

<div align="center">

**AI-assisted contract review with hybrid ML + rule-based risk scoring, missing-clause detection, Gemini advisory chat, and browser voice guidance.**

![Python](https://img.shields.io/badge/Backend-FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white) ![React](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61DAFB?style=flat-square&logo=react&logoColor=black) ![scikit-learn](https://img.shields.io/badge/ML-TF--IDF%20%2B%20LogReg-F7931E?style=flat-square&logo=scikit-learn&logoColor=white) ![Gemini](https://img.shields.io/badge/Advisory-Gemini%202.5%20Flash-4285F4?style=flat-square&logo=googlegemini&logoColor=white)

</div>

---

## ✨ Key Features

* 📄 **Multi-Format Parsing:** Extracts clauses from `.pdf`, `.docx`, and `.txt` contracts for section-by-section review.
* 🧠 **Hybrid Risk Classification:** Combines a lazy-loaded `clause_classifier.joblib` (TF-IDF + Logistic Regression) with rule/keyword checks and fallbacks, surfacing `source`, `confidence`, and `ml_model_loaded` telemetry.
* 🚨 **Missing Clause Checks:** Flags omitted baseline protections such as **Confidentiality** and **Severability**.
* 📊 **Executive Audit Dashboard:** Filter findings by severity, search clauses, jump straight to source sections, and inspect risk proportions.
* 🤖 **AI Advisory Chat:** Multi-session `/chat` endpoint powered by Gemini (`gemini-2.5-flash`) with static fallback responses.
* 🔊 **Audio Guidance:** Uses browser `speechSynthesis` out of the box (no custom Hindi/bilingual TTS routing yet).
* ⚡ **One-Command Runner:** Uses `concurrently` from the repo root (`npm start`) to launch FastAPI and Vite together.

---

## 🗂️ Project Structure

```text
legal-contract-analyzer/
├── 📁 backend/
│   ├── 📄 main.py                        # FastAPI app (/health, /analyze, /chat)
│   └── 📁 models/
│       └── 📦 clause_classifier.joblib   # Lazy-loaded ML classifier artifact
├── 📁 frontend/
│   ├── 📄 index.html
│   ├── 📄 package.json
│   ├── 📄 vite.config.*
│   └── 📁 src/
│       ├── ⚛️ App.jsx
│       └── 🎨 App.css
├── 📄 package.json                       # Root concurrently runner (npm start)
├── 🙈 .gitignore
└── 📖 README.md
```

---

## 🛠️ Setup & Installation

### 1️⃣ Environment Variables

Create a `.env` file in the project root (never commit it):

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

### 2️⃣ Backend Dependencies

```cmd
py -m pip install fastapi uvicorn python-multipart pymupdf python-docx scikit-learn joblib google-genai pydantic
```

### 3️⃣ Frontend Dependencies

```cmd
npm install
npm --prefix frontend install
```

---

## 🚀 Running Locally

From the project root:

```cmd
npm start
```

| Service | URL | Notes |
| :--- | :--- | :--- |
| 🖥️ **Frontend UI** | `http://localhost:5173` | Vite dev server |
| ⚙️ **Backend API** | `http://127.0.0.1:8000` | `/health`, `/docs`, `/analyze`, `/chat` |

---

## 📌 Scope & Repo Hygiene

* 🎙️ **Voice scope:** Browser `speechSynthesis` runs as-is without custom Hindi/bilingual voice switching.
* 🔒 **Keep out of Git:** `.env`, virtual environments, `node_modules/`, local SQLite/DB files, and large raw datasets (such as `data/CUAD_v1/`).
