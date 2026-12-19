from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import PaperModel, TestConfigModel
from app.schemas import ExamTestConfigSchema, TestDraftRequest
from app.services.exam_engine import build_randomized_attempt_order


router = APIRouter(prefix="/api/tests", tags=["tests"])

SUBJECT_ORDER = ("PHYSICS", "CHEMISTRY", "MATHEMATICS")


def serialize_test(t: TestConfigModel) -> ExamTestConfigSchema:
    return ExamTestConfigSchema(
        id=t.id,
        name=t.name,
        paperId=t.paper_id,
        paperTitle=t.paper_title,
        pattern=t.pattern,
        durationMinutes=t.duration_minutes,
        candidateName=t.candidate_name,
        subjects=t.subjects,
        subjectAllocations=t.subject_allocations,
        defaultMarking=t.default_marking,
        typeMarkingOverrides=t.type_marking_overrides or {},
        hasAnswerKey=t.has_answer_key,
        totalQuestions=t.total_questions,
        createdAt=t.created_at.isoformat(),
    )


@router.get("", response_model=list[ExamTestConfigSchema])
def list_tests(db: Session = Depends(get_db)):
    tests = db.scalars(select(TestConfigModel).order_by(TestConfigModel.created_at.desc())).all()
    return [serialize_test(t) for t in tests]


@router.get("/{test_id}", response_model=ExamTestConfigSchema)
def get_test(test_id: str, db: Session = Depends(get_db)):
    t = db.get(TestConfigModel, test_id)
    if not t:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Test configuration not found.")
    return serialize_test(t)


@router.post("", response_model=ExamTestConfigSchema, status_code=status.HTTP_201_CREATED)
def create_test(draft: TestDraftRequest, db: Session = Depends(get_db)):
    paper = db.get(PaperModel, draft.paperId)
    if not paper:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected question paper was not found.",
        )

    alloc: dict[str, int] = {}
    for sub in SUBJECT_ORDER:
        requested = max(0, int(draft.subjectAllocations.get(sub, 0)))
        available = int(paper.subject_counts.get(sub, 0))
        if requested > available:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Requested {requested} {sub} questions, but only {available} exist in the uploaded paper.",
            )
        alloc[sub] = requested

    active_subjects = [sub for sub in SUBJECT_ORDER if alloc[sub] > 0]
    total_questions = sum(alloc.values())
    if total_questions <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select at least 1 question across Physics, Chemistry, or Mathematics.",
        )

    order, _ = build_randomized_attempt_order(
        [{"id": q.question_id, "subject": q.subject, "groupId": q.group_id} for q in paper.questions],
        alloc, 1,
    )
    if len(order) != total_questions:
        raise HTTPException(400, "Selected question counts split a comprehension group. Choose compatible counts.")

    overrides_dump = {
        k: v.model_dump(exclude_none=True) for k, v in (draft.typeMarkingOverrides or {}).items()
    }
    test_model = TestConfigModel(
        id=f"test-{uuid.uuid4().hex[:12]}",
        name=draft.name.strip(),
        paper_id=paper.id,
        paper_title=paper.title,
        pattern=draft.pattern,
        duration_minutes=draft.durationMinutes,
        candidate_name=(draft.candidateName or "").strip() or settings.DEFAULT_CANDIDATE_NAME,
        subjects=active_subjects,
        subject_allocations=alloc,
        default_marking=draft.defaultMarking.model_dump(exclude_none=True),
        type_marking_overrides=overrides_dump,
        has_answer_key=paper.has_answer_key,
        total_questions=total_questions,
        created_at=datetime.now(timezone.utc),
    )

    db.add(test_model)
    db.commit()
    db.refresh(test_model)
    return serialize_test(test_model)


@router.delete("/{test_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_test(test_id: str, db: Session = Depends(get_db)):
    test_model = db.get(TestConfigModel, test_id)
    if not test_model:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Test configuration not found.")
    if test_model.attempts:
        raise HTTPException(409, "This test has attempt history. Delete the attempts explicitly first.")
    db.delete(test_model)
    db.commit()
