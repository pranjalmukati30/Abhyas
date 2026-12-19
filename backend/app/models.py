from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PaperModel(Base):
    __tablename__ = "papers"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    format_version: Mapped[str] = mapped_column(String(20), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    declared_total_questions: Mapped[int] = mapped_column(Integer, nullable=False)

    answer_key: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    has_answer_key: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    subject_counts: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    type_counts: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    source: Mapped[str] = mapped_column(String(20), default="upload", nullable=False)

    groups: Mapped[list["ComprehensionGroupModel"]] = relationship(
        back_populates="paper", cascade="all, delete-orphan"
    )
    questions: Mapped[list["QuestionModel"]] = relationship(
        back_populates="paper", cascade="all, delete-orphan"
    )
    tests: Mapped[list["TestConfigModel"]] = relationship(
        back_populates="paper", cascade="all, delete-orphan"
    )


class ComprehensionGroupModel(Base):
    __tablename__ = "comprehension_groups"

    pk: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    paper_id: Mapped[str] = mapped_column(ForeignKey("papers.id", ondelete="CASCADE"), index=True, nullable=False)
    group_id: Mapped[str] = mapped_column(String(80), nullable=False)
    subject: Mapped[str] = mapped_column(String(30), nullable=False)
    chapter: Mapped[str] = mapped_column(String(180), default="General", nullable=False)
    format: Mapped[str] = mapped_column(String(20), default="TEXT", nullable=False)
    content: Mapped[str] = mapped_column(Text, default="", nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    paper: Mapped[PaperModel] = relationship(back_populates="groups")


class QuestionModel(Base):
    __tablename__ = "questions"

    pk: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    paper_id: Mapped[str] = mapped_column(ForeignKey("papers.id", ondelete="CASCADE"), index=True, nullable=False)
    question_id: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    subject: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    chapter: Mapped[str] = mapped_column(String(180), default="General", nullable=False)
    type: Mapped[str] = mapped_column(String(40), nullable=False)
    format: Mapped[str] = mapped_column(String(20), nullable=False)
    options: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    option_items: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    shuffle_options: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    group_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    content: Mapped[str] = mapped_column(Text, default="", nullable=False)
    prompt_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    image_alt: Mapped[str | None] = mapped_column(String(255), nullable=True)
    answer_key: Mapped[str | None] = mapped_column(String(100), nullable=True)

    paper: Mapped[PaperModel] = relationship(back_populates="questions")


class TestConfigModel(Base):
    __tablename__ = "test_configs"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    paper_id: Mapped[str] = mapped_column(ForeignKey("papers.id", ondelete="CASCADE"), index=True, nullable=False)
    paper_title: Mapped[str] = mapped_column(String(255), nullable=False)
    pattern: Mapped[str] = mapped_column(String(30), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    candidate_name: Mapped[str] = mapped_column(String(120), nullable=False)
    subjects: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    subject_allocations: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    default_marking: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    type_marking_overrides: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    has_answer_key: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    total_questions: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    paper: Mapped[PaperModel] = relationship(back_populates="tests")
    attempts: Mapped[list["ExamAttemptModel"]] = relationship(
        back_populates="test", cascade="all, delete-orphan"
    )


class ExamAttemptModel(Base):
    __tablename__ = "exam_attempts"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    test_id: Mapped[str] = mapped_column(ForeignKey("test_configs.id", ondelete="CASCADE"), index=True, nullable=False)
    test_name: Mapped[str] = mapped_column(String(255), nullable=False)
    paper_id: Mapped[str] = mapped_column(ForeignKey("papers.id", ondelete="CASCADE"), index=True, nullable=False)
    pattern: Mapped[str] = mapped_column(String(30), nullable=False)
    candidate_name: Mapped[str] = mapped_column(String(120), nullable=False)
    attempt_number: Mapped[int] = mapped_column(Integer, nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="in_progress", nullable=False, index=True)
    submit_reason: Mapped[str | None] = mapped_column(String(20), nullable=True)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    remaining_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    shuffle_seed: Mapped[int] = mapped_column(Integer, nullable=False)
    question_order: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    option_order_map: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    current_question_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    responses: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    test: Mapped[TestConfigModel] = relationship(back_populates="attempts")
