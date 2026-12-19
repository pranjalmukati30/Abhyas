from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field


Subject = Literal["PHYSICS", "CHEMISTRY", "MATHEMATICS"]
QuestionType = Literal[
    "SINGLE_CORRECT",
    "MULTIPLE_CORRECT",
    "NUMERICAL",
    "INTEGER",
    "ASSERTION_REASON",
    "MATCH_THE_COLUMN",
    "COMPREHENSION",
    "OTHER",
]
QuestionFormat = Literal["TEXT", "IMAGE"]
ExamPattern = Literal["JEE_MAIN", "JEE_ADVANCED", "CUSTOM"]
NtaPaletteStatus = Literal[
    "not_visited",
    "not_answered",
    "answered",
    "marked_for_review",
    "answered_and_marked",
]


class CamelModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, from_attributes=True)


class QuestionOptionSchema(CamelModel):
    label: str
    text: str


class ComprehensionGroupSchema(CamelModel):
    groupId: str
    subject: Subject
    chapter: str
    format: QuestionFormat
    content: str
    imageUrl: str | None = None


class QuestionSchema(CamelModel):
    id: str
    subject: Subject
    chapter: str
    type: QuestionType
    format: QuestionFormat
    options: list[str]
    optionItems: list[QuestionOptionSchema]
    shuffleOptions: bool
    groupId: str | None = None
    content: str
    promptText: str
    imageUrl: str | None = None
    imageAlt: str | None = None
    answerKey: str | None = None


class ValidationIssueSchema(CamelModel):
    severity: Literal["error", "warning"]
    code: str
    message: str
    questionId: str | None = None


class PaperMetadataSchema(CamelModel):
    formatVersion: str
    title: str
    declaredTotalQuestions: int


class UploadedPaperSchema(CamelModel):
    id: str
    fileName: str
    uploadedAt: str
    metadata: PaperMetadataSchema
    questions: list[QuestionSchema]
    groups: list[ComprehensionGroupSchema]
    answerKey: dict[str, str]
    hasAnswerKey: bool
    subjectCounts: dict[Subject, int]
    typeCounts: dict[str, int]
    source: Literal["demo", "upload"] = "upload"


class ParseSummarySchema(CamelModel):
    valid: bool
    metadata: PaperMetadataSchema | None = None
    totalParsedQuestions: int
    totalGroups: int
    subjectCounts: dict[Subject, int]
    typeCounts: dict[str, int]
    answerKeyCount: int
    unknownAnswerCount: int
    hasAnswerKey: bool
    imageQuestionCount: int
    errors: list[ValidationIssueSchema]
    warnings: list[ValidationIssueSchema]
    paper: UploadedPaperSchema | None = None


class ParseTextRequest(CamelModel):
    rawText: str = Field(..., min_length=1, max_length=2_000_000)
    fileName: str = Field(default="pasted_paper_v1.txt", max_length=255)


class MarkingRuleSchema(CamelModel):
    positive: float = Field(..., ge=0, le=20)
    negative: float = Field(..., ge=-20, le=0)
    partialMarking: bool | None = None
    numericalTolerance: float | None = Field(default=0.01, ge=0, le=10)


class TestDraftRequest(CamelModel):
    name: str = Field(..., min_length=1, max_length=255)
    paperId: str = Field(..., min_length=1, max_length=80)
    pattern: ExamPattern
    durationMinutes: int = Field(..., ge=1, le=360)
    candidateName: str | None = Field(default=None, max_length=120)
    subjectAllocations: dict[Subject, int]
    defaultMarking: MarkingRuleSchema
    typeMarkingOverrides: dict[str, MarkingRuleSchema] = Field(default_factory=dict)


class ExamTestConfigSchema(CamelModel):
    id: str
    name: str
    paperId: str
    paperTitle: str
    pattern: ExamPattern
    durationMinutes: int
    candidateName: str
    subjects: list[Subject]
    subjectAllocations: dict[Subject, int]
    defaultMarking: MarkingRuleSchema
    typeMarkingOverrides: dict[str, MarkingRuleSchema]
    hasAnswerKey: bool
    totalQuestions: int
    createdAt: str


class QuestionResponseSchema(CamelModel):
    questionId: str
    selectedOptions: list[str] = Field(default_factory=list)
    numericalAnswer: str = ""
    status: NtaPaletteStatus = "not_visited"
    timeSpentSeconds: int = Field(default=0, ge=0)
    visitedAt: str | None = None


class StartAttemptRequest(CamelModel):
    durationMinutes: int | None = Field(default=None, ge=1, le=360)
    testId: str = Field(..., min_length=1, max_length=80)
    candidateName: str | None = Field(default=None, max_length=120)


class UpdateAttemptStateRequest(CamelModel):
    remainingSeconds: int = Field(..., ge=0)
    currentQuestionIndex: int = Field(..., ge=0)
    responses: dict[str, QuestionResponseSchema]


class SubmitAttemptRequest(CamelModel):
    reason: Literal["manual", "timeout"] = "manual"
    remainingSeconds: int | None = Field(default=None, ge=0)
    responses: dict[str, QuestionResponseSchema] | None = None


class ExamAttemptSchema(CamelModel):
    id: str
    testId: str
    testName: str
    paperId: str
    pattern: ExamPattern
    candidateName: str
    attemptNumber: int
    startedAt: str
    submittedAt: str | None = None
    status: Literal["in_progress", "submitted"]
    submitReason: Literal["manual", "timeout"] | None = None
    durationMinutes: int
    remainingSeconds: int
    shuffleSeed: int
    questionOrder: list[str]
    optionOrderMap: dict[str, list[str]]
    currentQuestionIndex: int
    responses: dict[str, QuestionResponseSchema]
    result: dict[str, Any] | None = None
