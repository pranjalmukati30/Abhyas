from __future__ import annotations

import math
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.database import get_db
from app.models import ExamAttemptModel, PaperModel, TestConfigModel
from app.schemas import (
    ExamAttemptSchema,
    StartAttemptRequest,
    SubmitAttemptRequest,
    UpdateAttemptStateRequest,
)
from app.services.exam_engine import build_randomized_attempt_order, evaluate_attempt


router = APIRouter(prefix="/api/attempts", tags=["attempts"])


def deadline(att: ExamAttemptModel) -> datetime:
    started = att.started_at
    if started.tzinfo is None:  # SQLite integration tests use naive UTC datetimes
        started = started.replace(tzinfo=timezone.utc)
    return started + timedelta(minutes=att.duration_minutes)


def remaining(att: ExamAttemptModel) -> int:
    return max(0, math.ceil((deadline(att) - datetime.now(timezone.utc)).total_seconds()))


def evaluate_saved_attempt(db: Session, att: ExamAttemptModel):
    test = db.get(TestConfigModel, att.test_id)
    paper = db.get(PaperModel, att.paper_id)
    if not test or not paper:
        raise HTTPException(404, "Linked test or paper is missing.")
    questions = {q.question_id: {
        "id": q.question_id, "subject": q.subject, "chapter": q.chapter,
        "type": q.type, "format": q.format, "groupId": q.group_id,
        "promptText": q.prompt_text, "imageAlt": q.image_alt,
    } for q in paper.questions}
    att.result = evaluate_attempt(
        question_order=att.question_order, responses=att.responses or {},
        has_answer_key_flag=paper.has_answer_key, default_marking=test.default_marking,
        type_marking_overrides=test.type_marking_overrides or {},
        questions_by_id=questions, answer_key=paper.answer_key or {},
    )


def finalize_expired(db: Session, att: ExamAttemptModel) -> bool:
    if att.status == "in_progress" and remaining(att) == 0:
        att.status = "submitted"
        att.submit_reason = "timeout"
        att.submitted_at = deadline(att)
        att.remaining_seconds = 0
        evaluate_saved_attempt(db, att)
        db.commit()
        return True
    return False


def serialize_attempt(att: ExamAttemptModel) -> ExamAttemptSchema:
    return ExamAttemptSchema(
        id=att.id,
        testId=att.test_id,
        testName=att.test_name,
        paperId=att.paper_id,
        pattern=att.pattern,
        candidateName=att.candidate_name,
        attemptNumber=att.attempt_number,
        startedAt=(att.started_at if att.started_at.tzinfo else att.started_at.replace(tzinfo=timezone.utc)).isoformat(),
        submittedAt=att.submitted_at.isoformat() if att.submitted_at else None,
        status=att.status,
        submitReason=att.submit_reason,
        durationMinutes=att.duration_minutes,
        remainingSeconds=remaining(att) if att.status == "in_progress" else att.remaining_seconds,
        shuffleSeed=att.shuffle_seed,
        questionOrder=att.question_order or [],
        optionOrderMap=att.option_order_map or {},
        currentQuestionIndex=att.current_question_index,
        responses=att.responses or {},
        result=att.result,
    )


@router.get("", response_model=list[ExamAttemptSchema])
def list_attempts(db: Session = Depends(get_db)):
    rows = db.scalars(select(ExamAttemptModel).order_by(ExamAttemptModel.started_at.desc())).all()
    for att in rows:
        finalize_expired(db, att)
    return [serialize_attempt(a) for a in rows]


@router.get("/{attempt_id}", response_model=ExamAttemptSchema)
def get_attempt(attempt_id: str, db: Session = Depends(get_db)):
    att = db.get(ExamAttemptModel, attempt_id, with_for_update=True)
    if not att:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam attempt not found.")
    finalize_expired(db, att)
    return serialize_attempt(att)


@router.post("/start", response_model=ExamAttemptSchema, status_code=status.HTTP_201_CREATED)
def start_attempt(body: StartAttemptRequest, db: Session = Depends(get_db)):
    test = db.get(TestConfigModel, body.testId)
    if not test:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Test configuration not found.")

    paper = db.scalar(
        select(PaperModel)
        .where(PaperModel.id == test.paper_id)
        .options(selectinload(PaperModel.questions))
    )
    if not paper:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question paper linked to this test is missing.",
        )

    existing_count = db.scalar(
        select(func.count(ExamAttemptModel.id)).where(ExamAttemptModel.test_id == test.id)
    ) or 0

    seed = secrets.randbelow(2**31 - 1) + 1
    questions_payload = [
        {
            "id": q.question_id,
            "subject": q.subject,
            "groupId": q.group_id,
            "options": q.options,
            "shuffleOptions": q.shuffle_options,
        }
        for q in sorted(paper.questions, key=lambda q: q.pk)
    ]

    # Fix the subset for each test independently of attempt history, then shuffle it.
    selection_seed = int.from_bytes(hashlib.sha256(test.id.encode()).digest()[:8], "big")
    selected_order, _ = build_randomized_attempt_order(questions_payload, test.subject_allocations, selection_seed)
    selected = set(selected_order)
    questions_payload = [q for q in questions_payload if q["id"] in selected]
    question_order, option_order_map = build_randomized_attempt_order(
        questions=questions_payload,
        subject_allocations=test.subject_allocations,
        seed=seed,
    )

    if len(question_order) != test.total_questions:
        raise HTTPException(400, "Selected counts split a comprehension group. Choose a compatible question count.")
    now_iso = datetime.now(timezone.utc).isoformat()
    initial_responses = {
        q_id: {
            "questionId": q_id,
            "selectedOptions": [],
            "numericalAnswer": "",
            "status": "not_answered" if idx == 0 else "not_visited",
            "timeSpentSeconds": 0,
            "visitedAt": now_iso if idx == 0 else None,
        }
        for idx, q_id in enumerate(question_order)
    }

    resolved_name = (
        (body.candidateName or "").strip()
        or test.candidate_name
        or settings.DEFAULT_CANDIDATE_NAME
    )

    duration = body.durationMinutes if body.durationMinutes is not None else test.duration_minutes
    att = ExamAttemptModel(
        id=f"att-{uuid.uuid4().hex[:12]}",
        test_id=test.id,
        test_name=test.name,
        paper_id=paper.id,
        pattern=test.pattern,
        candidate_name=resolved_name,
        attempt_number=int(existing_count) + 1,
        started_at=datetime.now(timezone.utc),
        submitted_at=None,
        status="in_progress",
        duration_minutes=duration,
        remaining_seconds=duration * 60,
        shuffle_seed=seed,
        question_order=question_order,
        option_order_map=option_order_map,
        current_question_index=0,
        responses=initial_responses,
        result=None,
    )

    db.add(att)
    db.commit()
    db.refresh(att)
    return serialize_attempt(att)


@router.patch("/{attempt_id}/state", response_model=ExamAttemptSchema)
def update_attempt_state(
    attempt_id: str,
    body: UpdateAttemptStateRequest,
    db: Session = Depends(get_db),
):
    att = db.get(ExamAttemptModel, attempt_id, with_for_update=True)
    if not att:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam attempt not found.")
    if finalize_expired(db, att) or att.status != "in_progress":
        return serialize_attempt(att)

    att.remaining_seconds = remaining(att)
    att.current_question_index = min(body.currentQuestionIndex, max(0, len(att.question_order) - 1))
    att.responses = {k: v.model_dump() for k, v in body.responses.items() if k in att.question_order}

    db.commit()
    db.refresh(att)
    return serialize_attempt(att)


@router.post("/{attempt_id}/submit", response_model=ExamAttemptSchema)
def submit_attempt(
    attempt_id: str,
    body: SubmitAttemptRequest,
    db: Session = Depends(get_db),
):
    att = db.get(ExamAttemptModel, attempt_id, with_for_update=True)
    if not att:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam attempt not found.")
    if finalize_expired(db, att) or att.status == "submitted":
        return serialize_attempt(att)

    if body.reason == "timeout":
        raise HTTPException(409, "The server deadline has not yet expired.")
    if body.responses is not None:
        att.responses = {k: v.model_dump() for k, v in body.responses.items() if k in att.question_order}
    att.remaining_seconds = remaining(att)
    evaluate_saved_attempt(db, att)
    att.status = "submitted"
    att.submit_reason = "manual"
    att.submitted_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(att)
    return serialize_attempt(att)


@router.delete("/{attempt_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_attempt(attempt_id: str, db: Session = Depends(get_db)):
    att = db.get(ExamAttemptModel, attempt_id, with_for_update=True)
    if not att:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam attempt not found.")
    db.delete(att)
    db.commit()
