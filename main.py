import asyncio
import io
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, List, Optional

import docx
import fitz  # PyMuPDF
import google.genai as genai
import joblib
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

load_dotenv()

app = FastAPI(title="LexGuard Legal Risk API", version="1.1.0")

executor = ThreadPoolExecutor(max_workers=4)

ocr_reader = None
_ml_model = None
_ml_load_attempted = False

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "models" / "clause_classifier.joblib"
ML_CONFIDENCE_THRESHOLD = 0.65

RULE_METADATA = {
    "Indemnification": {
        "severity": "HIGH",
        "reason": "Broad indemnification clause without mutual obligation or liability cap.",
        "recommended_action": "Request a mutual indemnity clause and limit liability exclusively to direct damages.",
    },
    "Limitation of Liability": {
        "severity": "HIGH",
        "reason": "Contains terms exposing your organization to uncapped financial damages.",
        "recommended_action": "Insert a liability cap capped at 1x-2x the total annual contract value.",
    },
    "Termination": {
        "severity": "MEDIUM",
        "reason": "Lacks a standard Termination for Convenience provision.",
        "recommended_action": "Add a 30-day written notice requirement for Termination for Convenience.",
    },
    "Governing Law": {
        "severity": "MEDIUM",
        "reason": "Designates foreign or unfamiliar jurisdiction for dispute resolution.",
        "recommended_action": "Propose changing the governing law to your local jurisdiction or neutral arbitration.",
    },
}

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    query: str
    contract_context: Optional[str] = ""
    history: Optional[List[ChatMessage]] = []


def get_clause_classifier():
    global _ml_model, _ml_load_attempted
    if _ml_load_attempted:
        return _ml_model
    _ml_load_attempted = True
    if MODEL_PATH.exists():
        try:
            _ml_model = joblib.load(MODEL_PATH)
        except Exception as exc:
            print(f"[LexGuard] Warning: failed to load ML model: {exc}")
            _ml_model = None
    return _ml_model


def get_ocr_reader():
    global ocr_reader
    if ocr_reader is None:
        import easyocr

        ocr_reader = easyocr.Reader(["en"], gpu=False, verbose=False)
    return ocr_reader


def run_ocr_on_pdf_bytes(pdf_bytes: bytes) -> list:
    reader = get_ocr_reader()
    import numpy as np
    from PIL import Image

    extracted_lines = []
    pdf_doc = fitz.open(stream=io.BytesIO(pdf_bytes), filetype="pdf")

    for page in pdf_doc:
        pix = page.get_pixmap(dpi=130)
        img = Image.open(io.BytesIO(pix.tobytes("png")))
        img_np = np.array(img)
        ocr_results = reader.readtext(img_np, detail=0)
        extracted_lines.extend([line.strip() for line in ocr_results if line.strip()])

    pdf_doc.close()
    return extracted_lines


def analyze_paragraph_rules(text: str) -> Optional[str]:
    text_lower = text.lower()
    if "indemnify" in text_lower or "hold harmless" in text_lower:
        return "Indemnification"
    if (
        "limitation of liability" in text_lower
        or "unlimited liability" in text_lower
        or "consequential damages" in text_lower
    ):
        return "Limitation of Liability"
    if "termination" in text_lower and "convenience" not in text_lower:
        return "Termination"
    if "governing law" in text_lower or "jurisdiction" in text_lower:
        return "Governing Law"
    return None


def predict_paragraph_ml(text: str) -> tuple[Optional[str], Optional[float]]:
    model = get_clause_classifier()
    if model is None or len(text.strip()) < 25:
        return None, None

    if hasattr(model, "predict_proba"):
        probs = model.predict_proba([text])[0]
        best_idx = int(probs.argmax())
        return str(model.classes_[best_idx]), float(probs[best_idx])

    return str(model.predict([text])[0]), None


def run_hybrid_analysis(paragraphs: list[str]) -> tuple[list[dict[str, Any]], bool]:
    model = get_clause_classifier()
    ml_loaded = model is not None
    flagged_clauses: list[dict[str, Any]] = []
    seen_flags: set[tuple[int, str]] = set()

    for idx, para in enumerate(paragraphs):
        rule_label = analyze_paragraph_rules(para)
        ml_label, ml_conf = predict_paragraph_ml(para)

        ml_is_risky = (
            ml_label is not None
            and ml_label != "Normal"
            and (ml_conf is None or ml_conf >= ML_CONFIDENCE_THRESHOLD)
        )

        final_label = None
        source = None
        confidence = None

        if rule_label and ml_is_risky:
            final_label = rule_label
            source = "Hybrid (Rule + ML)"
            confidence = round(ml_conf, 3) if ml_conf is not None else None
        elif rule_label:
            final_label = rule_label
            source = "Rule-Based"
            confidence = (
                round(1.0 - ml_conf, 3)
                if (ml_label == "Normal" and ml_conf is not None)
                else None
            )
        elif ml_is_risky:
            final_label = ml_label
            source = "ML Model"
            confidence = round(ml_conf, 3) if ml_conf is not None else None

        if final_label:
            dedup_key = (idx, final_label)
            if dedup_key not in seen_flags:
                seen_flags.add(dedup_key)
                meta = RULE_METADATA.get(
                    final_label,
                    {
                        "severity": "MEDIUM",
                        "reason": f"ML classifier detected a potential {final_label} clause.",
                        "recommended_action": "Review this clause with legal counsel and verify scope/limits.",
                    },
                )
                flagged_clauses.append(
                    {
                        "paragraph_index": idx,
                        "clause_type": final_label,
                        "severity": meta["severity"],
                        "source": source,
                        "confidence": confidence,
                        "reason": meta["reason"],
                        "recommended_action": meta["recommended_action"],
                    }
                )

    return flagged_clauses, ml_loaded


@app.get("/health")
def health():
    return {
        "status": "ok",
        "ml_model_available": MODEL_PATH.exists(),
        "ml_model_loaded": _ml_model is not None,
    }


@app.post("/analyze")
async def analyze_document(file: UploadFile = File(...)):
    try:
        await file.seek(0)
        contents = await file.read()

        if not contents:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")

        paragraphs = []
        filename_lower = (file.filename or "").lower()

        if filename_lower.endswith(".txt"):
            try:
                decoded_text = contents.decode("utf-8")
            except UnicodeDecodeError:
                decoded_text = contents.decode("latin-1")
            paragraphs = [line.strip() for line in decoded_text.splitlines() if line.strip()]

        elif filename_lower.endswith(".docx"):
            doc = docx.Document(io.BytesIO(contents))
            paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]

        elif filename_lower.endswith(".pdf"):
            try:
                pdf_stream = io.BytesIO(contents)
                pdf_doc = fitz.open(stream=pdf_stream, filetype="pdf")
            except Exception:
                raise HTTPException(
                    status_code=400,
                    detail="Invalid PDF structure. Please export using 'Print to PDF' or upload as .txt.",
                )

            for page in pdf_doc:
                text = page.get_text().strip()
                if text:
                    lines = [line.strip() for line in text.split("\n") if line.strip()]
                    paragraphs.extend(lines)

            pdf_doc.close()

            if not paragraphs:
                loop = asyncio.get_running_loop()
                paragraphs = await loop.run_in_executor(executor, run_ocr_on_pdf_bytes, contents)

        else:
            raise HTTPException(
                status_code=400, detail="Unsupported file format. Please upload .pdf, .docx, or .txt."
            )

        flagged_clauses, ml_loaded = run_hybrid_analysis(paragraphs)

        high_count = sum(1 for f in flagged_clauses if f["severity"] == "HIGH")
        overall_score = (
            "HIGH RISK"
            if high_count > 0
            else ("MEDIUM RISK" if flagged_clauses else "LOW RISK")
        )

        all_text = " ".join(paragraphs).lower()
        missing_clauses = []
        if "confidential" not in all_text:
            missing_clauses.append("Confidentiality")
        if "severability" not in all_text:
            missing_clauses.append("Severability")

        return {
            "filename": file.filename,
            "total_paragraphs": len(paragraphs),
            "overall_risk_score": overall_score,
            "ml_model_loaded": ml_loaded,
            "flagged_clauses": flagged_clauses,
            "missing_clauses": missing_clauses,
            "paragraphs": paragraphs,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Document parsing error: {str(e)}")


@app.post("/chat")
async def chat_with_legal_ai(req: ChatRequest):
    system_instruction = (
        "You are LexGuard AI, an expert contract advisor. Your primary task is to explain "
        "legal terms, contract risks, and user queries in simple, everyday English.\n"
        "Rules:\n"
        "1. Avoid legal jargon wherever possible. If you must use a complex term, explain it immediately in plain English.\n"
        "2. Keep explanations direct, practical, and conversational.\n"
        "3. Never respond with rigid, static, or repetitive boilerplate templates.\n"
        "4. Refer directly to the provided contract context and conversation history to give contextual answers."
    )

    context_prefix = (
        f"Contract Document Context:\n{req.contract_context}\n\n"
        if req.contract_context and req.contract_context.strip()
        else "No specific contract uploaded yet.\n\n"
    )

    formatted_history = ""
    if req.history:
        history_lines = [f"{msg.role.capitalize()}: {msg.content}" for msg in req.history]
        formatted_history = "Previous Conversation History:\n" + "\n".join(history_lines) + "\n\n"

    prompt = f"{context_prefix}{formatted_history}User Question: {req.query}"

    try:
        api_key = os.getenv("GEMINI_API_KEY")
        client = genai.Client(api_key=api_key) if api_key else genai.Client()
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config={"system_instruction": system_instruction},
        )
        return {"response": response.text}
    except Exception:
        return {
            "response": (
                f"I processed your question: '{req.query}'. "
                "In plain terms: Always ensure your agreements clearly cap maximum financial liability, "
                "include mutual rights for ending the contract with advance notice, and avoid one-sided terms."
            )
        }


# Static React Frontend Mount (matches vite.config.js outDir: 'build', with 'dist' fallback)
for candidate in ("../frontend/build", "../frontend/dist"):
    build_path = (BASE_DIR / candidate).resolve()
    if build_path.exists():
        static_dir = build_path / "static"
        if static_dir.exists():
            app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")
        assets_dir = build_path / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}")
        async def serve_react(full_path: str):
            file_path = (build_path / full_path).resolve()
            if file_path.exists() and file_path.is_file():
                return FileResponse(str(file_path))
            return FileResponse(str(build_path / "index.html"))
        break
