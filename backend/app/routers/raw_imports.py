from __future__ import annotations

import json
import re
import shutil
import time
import uuid
from collections import Counter
from pathlib import Path
from typing import Literal

import pymupdf as fitz
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field, model_validator
from sqlalchemy.orm import Session

from app.config import settings
from app.services import storage
from app.database import get_db
from app.models import PaperModel
from app.schemas import UploadedPaperSchema
from app.routers.papers import _persist_parsed_paper, serialize_paper
from app.services.pdf_parser import validate_answer
from app.services.raw_pdf import SUBJECTS, allocate_question_ids, inspect_pdf, render_crop, extract_key_rows, read_image_text, ocr_png

router = APIRouter(tags=["direct PDF import"])
Subject = Literal["PHYSICS", "CHEMISTRY", "MATHEMATICS"]
Kind = Literal["SINGLE_CORRECT", "MULTIPLE_CORRECT", "NUMERICAL", "INTEGER", "ASSERTION_REASON", "MATCH_THE_COLUMN"]


def staging_root() -> Path:
    root = settings.storage_root / "imports"
    root.mkdir(exist_ok=True)
    return root


def staging(import_id: str) -> Path:
    if not re.fullmatch(r"[a-f0-9]{32}", import_id):
        raise HTTPException(404, "Import not found.")
    folder = staging_root() / import_id
    if not (folder / "source.pdf").is_file():
        raise HTTPException(404, "Import expired or not found. Upload your PDF again.")
    return folder


def check_pdf(raw: bytes) -> fitz.Document:
    if not raw.startswith(b"%PDF-"):
        raise ValueError("Please choose a valid PDF file.")
    doc = fitz.open(stream=raw, filetype="pdf")
    if doc.needs_pass or len(doc) == 0 or len(doc) > 150:
        doc.close()
        raise ValueError("Use an unlocked PDF containing 1–150 pages.")
    return doc


async def file_bytes(file: UploadFile) -> bytes:
    data = await file.read(settings.max_upload_bytes+1)
    if not data or len(data) > settings.max_upload_bytes:
        raise HTTPException(413, f"Choose a non-empty file up to {settings.MAX_UPLOAD_MB} MB.")
    return data


@router.post("/api/imports")
def prepare_pdf(file: UploadFile = File(...), defaultSubject: Subject = Form("PHYSICS")):
    # Threadpool route: PDF rendering/OCR should not block the event loop.
    raw = file.file.read(settings.max_upload_bytes+1)
    if not raw or len(raw) > settings.max_upload_bytes:
        raise HTTPException(413, f"Choose a non-empty PDF up to {settings.MAX_UPLOAD_MB} MB.")
    root = staging_root()
    # Delete abandoned drafts after one day. Do not touch stored papers.
    for f in root.iterdir():
        if f.is_dir() and re.fullmatch(r"[a-f0-9]{32}", f.name) and time.time()-f.stat().st_mtime > 86400:
            shutil.rmtree(f, ignore_errors=True)
    import_id = uuid.uuid4().hex
    folder = root / import_id
    try:
        with check_pdf(raw) as doc:
            suggestions = inspect_pdf(doc, defaultSubject)
        folder.mkdir()
        (folder / "source.pdf").write_bytes(raw)
        name = Path(file.filename or "question-paper.pdf").name[:250]
        (folder / "name.json").write_text(json.dumps(name), encoding="utf-8")
        return {**suggestions, "importId": import_id, "fileName": name}
    except Exception as exc:
        shutil.rmtree(folder, ignore_errors=True)
        raise HTTPException(422, f"Could not process PDF: {exc}") from exc


@router.get("/api/imports/{import_id}/pages/{page_index}")
def preview_page(import_id: str, page_index: int):
    folder = staging(import_id)
    with fitz.open(folder / "source.pdf") as doc:
        if not 0 <= page_index < len(doc):
            raise HTTPException(404, "Page not found.")
        page = doc[page_index]
        zoom = min(1.7, 1800 / max(page.rect.width, page.rect.height))
        img = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False).tobytes("png")
    return Response(img, media_type="image/png", headers={"Cache-Control":"private, max-age=600"})


@router.delete("/api/imports/{import_id}", status_code=204)
def cancel_import(import_id: str):
    folder = staging(import_id)
    shutil.rmtree(folder, ignore_errors=True)


class Region(BaseModel):
    page: int = Field(ge=0, le=149)
    x0: float = Field(ge=0, le=1)
    y0: float = Field(ge=0, le=1)
    x1: float = Field(ge=0, le=1)
    y1: float = Field(ge=0, le=1)

    @model_validator(mode="after")
    def positive_area(self):
        if self.x1-self.x0 < .004 or self.y1-self.y0 < .004:
            raise ValueError("Draw a larger crop rectangle.")
        return self


class CropQuestion(BaseModel):
    number: str = Field(pattern=r"^\d{1,4}[A-Za-z]?$")
    subject: Subject
    chapter: str = Field(default="General", max_length=180)
    type: Kind
    options: list[str] = Field(default_factory=list, max_length=8)
    answer: str = Field(default="", max_length=100)
    regions: list[Region] = Field(min_length=1, max_length=6)
    groupId: str | None = Field(default=None, max_length=40)


class FinishImport(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    questions: list[CropQuestion] = Field(min_length=1, max_length=500)


@router.post("/api/imports/{import_id}/finish", status_code=201, response_model=UploadedPaperSchema)
def finish_import(import_id: str, body: FinishImport, db: Session = Depends(get_db)):
    folder = staging(import_id)
    file_name = json.loads((folder / "name.json").read_text(encoding="utf-8"))
    # Every detected question is retained, even when printed numbers repeat.
    ids = allocate_question_ids([(q.subject,q.number) for q in body.questions])
    paper_id = "paper-"+uuid.uuid4().hex[:12]
    target_folder = settings.storage_root / "images" / paper_id
    target_pdf = settings.storage_root / "pdfs" / f"{paper_id}.pdf"
    answer_key = {}
    questions = []
    try:
        target_folder.mkdir()
        with fitz.open(folder / "source.pdf") as doc:
            for i,(q,qid) in enumerate(zip(body.questions,ids)):
                options = [x.strip().upper() for x in q.options]
                if q.type in ("NUMERICAL","INTEGER"):
                    options = []
                elif len(options) < 2 or len(set(options)) != len(options) or any(not re.fullmatch(r"[A-H]|[1-8]", x) for x in options):
                    raise ValueError(f"Question {qid}: specify distinct printed option labels, e.g. A,B,C,D or 1,2,3,4.")
                if any(r.page >= len(doc) for r in q.regions):
                    raise ValueError(f"Question {qid}: source page does not exist.")
                if q.answer.strip():
                    answer_key[qid] = validate_answer(q.answer, q.type, options)
                name = f"q-{i+1:04d}.png"
                dpi = min(600, max(150, settings.QUESTION_DPI))
                render_crop(doc, [r.model_dump() for r in q.regions], target_folder / name, dpi)
                questions.append({
                    "id": qid, "subject": q.subject, "chapter": q.chapter or "General", "format":"IMAGE",
                    "type":q.type, "options":options, "optionItems":[{"label":o,"text":""} for o in options],
                    "shuffleOptions":False, "groupId":f"{q.subject}-{q.groupId.strip()}" if q.groupId and q.groupId.strip() else None,
                    "content":"", "promptText":"", "imageUrl":f"/api/media/{paper_id}/{name}",
                    "imageAlt":f"Original question {qid}", "answerKey":answer_key.get(qid),
                })
        shutil.copyfile(folder / "source.pdf", target_pdf)
        has_key = any(v != "UNKNOWN" for v in answer_key.values())
        payload = {
            "id":paper_id, "fileName":file_name, "source":"upload",
            "metadata":{"formatVersion":"RAW-1.0","title":body.title.strip() or Path(file_name).stem,"declaredTotalQuestions":len(questions)},
            "questions":questions, "groups":[], "answerKey":answer_key, "hasAnswerKey":has_key,
            "subjectCounts":{sub:sum(q["subject"]==sub for q in questions) for sub in SUBJECTS},
            "typeCounts":dict(Counter(q["type"] for q in questions)),
        }
        storage.publish(paper_id, f"pdfs/{paper_id}.pdf")
        saved = _persist_parsed_paper(db, payload, f"pdfs/{paper_id}.pdf")
        result = serialize_paper(saved)
    except Exception as exc:
        db.rollback()
        storage.remove(paper_id, f"pdfs/{paper_id}.pdf")
        shutil.rmtree(target_folder, ignore_errors=True)
        target_pdf.unlink(missing_ok=True)
        raise HTTPException(422, f"Could not save question paper: {exc}") from exc
    # Keep the staged draft available if save fails. Remove only after successful commit.
    shutil.rmtree(folder, ignore_errors=True)
    if storage.cloud():
        shutil.rmtree(target_folder, ignore_errors=True)
        target_pdf.unlink(missing_ok=True)
    return result


def _extract_from_file(raw: bytes, name: str) -> dict:
    if name.lower().endswith(".pdf") or raw.startswith(b"%PDF-"):
        with check_pdf(raw) as doc:
            parts = []
            scanned = 0
            for page in doc:
                text = page.get_text("text", sort=True)
                if len(text.strip()) < 12:
                    scanned += 1
                    if scanned > 25:
                        raise ValueError("Split scanned answer-key PDFs into documents with at most 25 scanned pages.")
                    pix = page.get_pixmap(dpi=200, alpha=False)
                    text = ocr_png(pix.tobytes("png"))
                parts.append(text)
            return extract_key_rows("\n".join(parts))
    return extract_key_rows(read_image_text(raw))


@router.post("/api/answer-key/extract")
def extract_key_image(file: UploadFile = File(...)):
    raw = file.file.read(settings.max_upload_bytes+1)
    if not raw or len(raw) > settings.max_upload_bytes:
        raise HTTPException(413, f"Choose a non-empty answer key up to {settings.MAX_UPLOAD_MB} MB.")
    try:
        return _extract_from_file(raw, file.filename or "")
    except Exception as exc:
        raise HTTPException(422, f"Could not read answer key: {exc}") from exc


@router.post("/api/papers/{paper_id}/answer-key/extract-original")
def extract_source_key(paper_id: str, db: Session = Depends(get_db)):
    paper = db.get(PaperModel, paper_id)
    if not paper or not paper.stored_file_path:
        raise HTTPException(404, "Original PDF is unavailable. Upload the answer key separately.")
    source = (settings.storage_root / paper.stored_file_path).resolve()
    if not source.is_relative_to(settings.storage_root.resolve()):
        raise HTTPException(404, "Original PDF is unavailable.")
    try:
        with fitz.open(stream=storage.read(paper.stored_file_path), filetype="pdf") as doc:
            result = inspect_pdf(doc, "PHYSICS")
        warnings = result["warnings"]
        if not result["entries"]:
            warnings.append("No answer key detected in the original PDF. Upload a separate image or enter answers manually.")
        return {"entries":result["entries"], "warnings":warnings}
    except FileNotFoundError:
        raise HTTPException(404, "Original PDF is unavailable.")
    except Exception as exc:
        raise HTTPException(422, f"Could not extract answer key: {exc}") from exc
