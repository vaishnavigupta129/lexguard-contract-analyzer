# LexGuard — Hybrid Contract Risk & Compliance Auditor

LexGuard is a full-stack contract review tool that parses `.pdf`, `.docx`, and `.txt` agreements, flags risky clauses using a hybrid ML + rule-based pipeline, highlights missing protective provisions, and provides an interactive React/Vite audit dashboard with an AI advisory assistant and browser voice guidance.

## Key Features

- **Multi-Format Contract Parsing:** Extracts text from PDF, DOCX, and TXT files for section-by-section review.
- **Hybrid Risk Classification:** Combines a lazy-loaded `clause_classifier.joblib` (TF-IDF + Logistic Regression) with rule/keyword checks and fallback handling, exposing `source`, `confidence`, and `ml_model_loaded` telemetry in the UI.
- **Missing Clause Checks:** Flags omitted standard protections such as Confidentiality and Severability.
- **Executive Audit Dashboard:** Filter by severity, search findings, jump to source sections, and inspect risk proportions.
- **AI Advisory Chat & Voice Guidance:** Multi-session `/chat` endpoint powered by Gemini (`gemini-2.5-flash`) with static fallback responses, paired with browser `speechSynthesis` audio playback.
- **Single-Command Local Runner:** Uses `concurrently` from the project root (`npm start`) to start FastAPI and Vite together.

## Project Structure

legal-contract-analyzer/
├── backend/
│   ├── main.py                        # FastAPI app (/health, /analyze, /chat)
│   └── models/
│       └── clause_classifier.joblib   # Lazy-loaded ML classifier artifact
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.*
│   └── src/
│       ├── App.jsx
│       └── App.css
├── package.json                       # Root concurrently runner (npm start)
├── .gitignore
└── README.md

## Setup

### 1. Environment Variables
Create a `.env` file in the project root (do not commit it):

GEMINI_API_KEY=your_gemini_api_key_here

### 2. Backend Dependencies
py -m pip install fastapi uvicorn python-multipart pymupdf python-docx scikit-learn joblib google-genai pydantic

### 3. Frontend Dependencies
npm install
npm --prefix frontend install

## Running the App

From the project root:

npm start

- **Backend API:** http://127.0.0.1:8000 (`/health`, `/docs`, `/analyze`, `/chat`)
- **Frontend UI:** http://localhost:5173

## Notes & Current Scope

- Browser `speechSynthesis` is currently used as-is without custom Hindi/bilingual TTS voice routing.
- Keep `.env`, virtual environments, `node_modules/`, local SQLite/DB files, and large raw datasets (such as `data/CUAD_v1/`) out of version control.
