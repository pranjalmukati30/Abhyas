from __future__ import annotations

import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.services import storage
from app.database import get_db
from app.models import ComprehensionGroupModel, PaperModel, QuestionModel, TestConfigModel, ExamAttemptModel
from app.schemas import ParseSummarySchema, ParseTextRequest, UploadedPaperSchema
from app.services.pdf_parser import extract_pdf_text_and_images, parse_standardized_document, validate_answer
from app.routers.attempts import evaluate_saved_attempt
from pydantic import BaseModel, Field


router = APIRouter(prefix="/api/papers", tags=["papers"])

ALLOWED_EXTENSIONS = {".pdf", ".txt"}


def serialize_paper(paper: PaperModel) -> UploadedPaperSchema:
    return UploadedPaperSchema(
        id=paper.id,
        fileName=paper.file_name,
        uploadedAt=paper.uploaded_at.isoformat(),
        metadata={
            "formatVersion": paper.format_version,
            "title": paper.title,
            "declaredTotalQuestions": paper.declared_total_questions,
        },
        questions=[
            {
                "id": q.question_id,
                "subject": q.subject,
                "chapter": q.chapter,
                "type": q.type,
                "format": q.format,
                "options": q.options,
                "optionItems": q.option_items,
                "shuffleOptions": q.shuffle_options,
                "groupId": q.group_id,
                "content": q.content,
                "promptText": q.prompt_text,
                "imageUrl": q.image_url,
                "imageAlt": q.image_alt,
                "answerKey": q.answer_key,
            }
            for q in paper.questions
        ],
        groups=[
            {
                "groupId": g.group_id,
                "subject": g.subject,
                "chapter": g.chapter,
                "format": g.format,
                "content": g.content,
                "imageUrl": g.image_url,
            }
            for g in paper.groups
        ],
        answerKey=paper.answer_key or {},
        hasAnswerKey=paper.has_answer_key,
        subjectCounts=paper.subject_counts,
        typeCounts=paper.type_counts,
        source="demo" if paper.source == "demo" else "upload",
    )


def _persist_parsed_paper(
    db: Session,
    paper_payload: dict,
    stored_file_path: str | None = None,
) -> PaperModel:
    meta = paper_payload["metadata"]
    paper_model = PaperModel(
        id=paper_payload["id"],
        file_name=paper_payload["fileName"],
        stored_file_path=stored_file_path,
        uploaded_at=datetime.now(timezone.utc),
        format_version=meta["formatVersion"],
        title=meta["title"],
        declared_total_questions=meta["declaredTotalQuestions"],
        answer_key=paper_payload["answerKey"],
        has_answer_key=paper_payload["hasAnswerKey"],
        subject_counts=paper_payload["subjectCounts"],
        type_counts=paper_payload["typeCounts"],
        source=paper_payload["source"],
    )

    for grp in paper_payload["groups"]:
        paper_model.groups.append(
            ComprehensionGroupModel(
                group_id=grp["groupId"],
                subject=grp["subject"],
                chapter=grp["chapter"],
                format=grp["format"],
                content=grp["content"],
                image_url=grp.get("imageUrl"),
            )
        )

    for q in paper_payload["questions"]:
        paper_model.questions.append(
            QuestionModel(
                question_id=q["id"],
                subject=q["subject"],
                chapter=q["chapter"],
                type=q["type"],
                format=q["format"],
                options=q["options"],
                option_items=q["optionItems"],
                shuffle_options=q["shuffleOptions"],
                group_id=q["groupId"],
                content=q["content"],
                prompt_text=q["promptText"],
                image_url=q.get("imageUrl"),
                image_alt=q.get("imageAlt"),
                answer_key=q.get("answerKey"),
            )
        )

    db.add(paper_model)
    db.commit()
    db.refresh(paper_model)
    return paper_model


@router.get("", response_model=list[UploadedPaperSchema])
def list_papers(db: Session = Depends(get_db)):
    stmt = (
        select(PaperModel)
        .options(selectinload(PaperModel.questions), selectinload(PaperModel.groups))
        .order_by(PaperModel.uploaded_at.desc())
    )
    papers = db.scalars(stmt).all()
    return [serialize_paper(p) for p in papers]


@router.get("/{paper_id}", response_model=UploadedPaperSchema)
def get_paper(paper_id: str, db: Session = Depends(get_db)):
    stmt = (
        select(PaperModel)
        .where(PaperModel.id == paper_id)
        .options(selectinload(PaperModel.questions), selectinload(PaperModel.groups))
    )
    paper = db.scalar(stmt)
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question paper not found.")
    return serialize_paper(paper)


@router.post("/parse-text", response_model=ParseSummarySchema)
def parse_and_save_text(body: ParseTextRequest, db: Session = Depends(get_db)):
    safe_name = Path(body.fileName).name or "pasted_paper_v1.txt"
    summary = parse_standardized_document(
        raw_text=body.rawText,
        file_name=safe_name,
        source="upload",
    )
    if summary["valid"] and summary["paper"]:
        saved = _persist_parsed_paper(db, summary["paper"])
        summary["paper"] = serialize_paper(saved).model_dump()
    return summary


@router.post("/upload", response_model=ParseSummarySchema)
async def upload_paper_file(file: UploadFile = File(...), db: Session = Depends(get_db)):
    original_name = Path(file.filename or "uploaded_paper.pdf").name
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only standardized .pdf or .txt files are allowed.",
        )

    raw_bytes = await file.read(settings.max_upload_bytes + 1)
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(raw_bytes) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB.",
        )

    paper_id = f"paper-{uuid.uuid4().hex[:12]}"
    pdfs_dir = settings.storage_root / "pdfs"
    images_dir = settings.storage_root / "images"
    stored_rel_path: str | None = None
    extracted_images: dict[str, str] = {}

    if ext == ".pdf":
        # Verify PDF magic header to reject renamed non-PDF uploads
        if not raw_bytes.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded .pdf file is invalid or corrupted (missing PDF header).",
            )
        safe_disk_name = f"{paper_id}.pdf"
        dest_path = (pdfs_dir / safe_disk_name).resolve()
        if not dest_path.is_relative_to(pdfs_dir.resolve()):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid upload path.")
        dest_path.write_bytes(raw_bytes)
        stored_rel_path = f"pdfs/{safe_disk_name}"

        try:
            extracted_text, extracted_images = extract_pdf_text_and_images(raw_bytes, paper_id, images_dir)
        except Exception as exc:
            dest_path.unlink(missing_ok=True)
            shutil.rmtree(images_dir / paper_id, ignore_errors=True)
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Could not extract content from PDF: {exc}",
            ) from exc
    else:
        try:
            extracted_text = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            extracted_text = raw_bytes.decode("latin-1", errors="replace")

    summary = parse_standardized_document(
        raw_text=extracted_text,
        file_name=original_name,
        source="upload",
        paper_id=paper_id,
        extracted_image_urls=extracted_images,
    )

    if summary["valid"] and summary["paper"]:
        try:
            storage.publish(paper_id, stored_rel_path)
            saved = _persist_parsed_paper(db, summary["paper"], stored_file_path=stored_rel_path)
        except Exception:
            db.rollback()
            storage.remove(paper_id, stored_rel_path)
            raise
        summary["paper"] = serialize_paper(saved).model_dump()
        if storage.cloud():
            if stored_rel_path:
                (settings.storage_root / stored_rel_path).unlink(missing_ok=True)
            shutil.rmtree(images_dir / paper_id, ignore_errors=True)
    else:
        # Clean up unused stored files when validation fails
        if stored_rel_path:
            (settings.storage_root / stored_rel_path).unlink(missing_ok=True)
        img_folder = (images_dir / paper_id).resolve()
        if img_folder.exists() and img_folder.is_relative_to(images_dir.resolve()):
            shutil.rmtree(img_folder, ignore_errors=True)

    return summary


@router.delete("/{paper_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_paper(paper_id: str, db: Session = Depends(get_db)):
    paper = db.get(PaperModel, paper_id)
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question paper not found.")

    if paper.tests:
        raise HTTPException(409, "Delete unused linked tests first; papers with history are protected.")
    stored_path = paper.stored_file_path
    db.delete(paper)
    db.commit()

    storage.remove(paper_id, stored_path)
    # Best-effort confined cleanup of stored PDF and extracted images
    if stored_path:
        target_pdf = (settings.storage_root / stored_path).resolve()
        if target_pdf.is_relative_to(settings.storage_root.resolve()):
            target_pdf.unlink(missing_ok=True)

    images_dir = settings.storage_root / "images"
    img_folder = (images_dir / paper_id).resolve()
    if img_folder.exists() and img_folder.is_relative_to(images_dir.resolve()):
        shutil.rmtree(img_folder, ignore_errors=True)


class AnswerKeyRequest(BaseModel):
    rawText: str = Field(min_length=1, max_length=100000)


@router.patch("/{paper_id}/answer-key", response_model=UploadedPaperSchema)
def update_answer_key(paper_id: str, body: AnswerKeyRequest, db: Session = Depends(get_db)):
    paper = db.get(PaperModel, paper_id)
    if not paper:
        raise HTTPException(404, "Question paper not found.")
    questions = {q.question_id: q for q in paper.questions}
    answer_key = dict(paper.answer_key or {})
    seen = set()
    for raw in body.rawText.splitlines():
        line = raw.strip()
        if not line or line in {"[ANSWER_KEY_START]", "[ANSWER_KEY_END]"}:
            continue
        key, sep, value = line.partition(":")
        key = key.strip()
        if not sep or key not in questions or key in seen:
            raise HTTPException(422, f"Invalid or duplicate question ID: {key}")
        seen.add(key)
        try:
            answer_key[key] = validate_answer(value, questions[key].type, questions[key].options)
        except ValueError as exc:
            raise HTTPException(422, f"{key}: {exc}") from exc
    if not seen:
        raise HTTPException(422, "No answer entries supplied.")
    paper.answer_key = answer_key
    paper.has_answer_key = any(v != "UNKNOWN" for v in answer_key.values())
    for q in paper.questions:
        q.answer_key = answer_key.get(q.question_id)
    for test in paper.tests:
        test.has_answer_key = paper.has_answer_key
    for att in db.scalars(select(ExamAttemptModel).where(ExamAttemptModel.paper_id == paper_id, ExamAttemptModel.status == "submitted")):
        evaluate_saved_attempt(db, att)
    db.commit()
    db.refresh(paper)
    return serialize_paper(paper)
