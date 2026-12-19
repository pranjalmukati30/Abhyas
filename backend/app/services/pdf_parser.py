"""
Deterministic, rule-based FORMAT_VERSION 1.0 PDF / text parser.
Uses PyMuPDF (fitz) to extract real text streams and embedded question images
from uploaded binary PDFs — zero AI, zero fabrication.
"""

from __future__ import annotations

import re
import math
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pymupdf as fitz  # PyMuPDF


VALID_SUBJECTS = ("PHYSICS", "CHEMISTRY", "MATHEMATICS")
VALID_TYPES = (
    "SINGLE_CORRECT",
    "MULTIPLE_CORRECT",
    "NUMERICAL",
    "INTEGER",
    "ASSERTION_REASON",
    "MATCH_THE_COLUMN",
    "COMPREHENSION",
    "OTHER",
)
VALID_FORMATS = ("TEXT", "IMAGE")
OBJECTIVE_TYPES = {"SINGLE_CORRECT", "MULTIPLE_CORRECT", "ASSERTION_REASON", "MATCH_THE_COLUMN"}


def _parse_kv_lines(raw: str) -> dict[str, str]:
    mapping: dict[str, str] = {}
    for line in raw.splitlines():
        trimmed = line.strip()
        if not trimmed or ":" not in trimmed:
            continue
        key, val = trimmed.split(":", 1)
        mapping[key.strip().upper()] = val.strip()
    return mapping


def extract_text_options(content: str, expected_labels: list[str]) -> tuple[str, list[dict[str, str]]]:
    trimmed = content.strip()
    if not expected_labels:
        return trimmed, []

    normalized = [lbl.strip().upper() for lbl in expected_labels if lbl.strip()]
    escaped = "|".join(re.escape(lbl) for lbl in normalized)
    pattern = re.compile(rf"(?:^|\n)\s*(?:\(({escaped})\)|({escaped})[).])\s+")

    matches = list(pattern.finditer(trimmed))
    if len(matches) >= 2:
        prompt_text = trimmed[: matches[0].start()].strip()
        items: list[dict[str, str]] = []
        for idx, match in enumerate(matches):
            label = (match.group(1) or match.group(2) or "").upper()
            content_start = match.end()
            next_start = matches[idx + 1].start() if idx + 1 < len(matches) else len(trimmed)
            items.append({"label": label, "text": trimmed[content_start:next_start].strip()})
        return prompt_text, items

    return trimmed, [{"label": lbl, "text": ""} for lbl in normalized]


def extract_pdf_text_and_images(pdf_bytes: bytes, paper_id: str, images_base_dir: Path) -> tuple[str, dict[str, str]]:
    """Find each IMAGE block by its ID and render only the region between its content markers.

    Standardized blocks must fit on a single unrotated page. Never pair images by global
    document order: unrelated logos or comprehension images could shift the pairing.
    """
    target_dir = (images_base_dir / paper_id).resolve()
    if not target_dir.is_relative_to(images_base_dir.resolve()):
        raise ValueError("Invalid storage directory target.")
    target_dir.mkdir(parents=True, exist_ok=True)
    full_text_parts = []
    image_urls = {}
    with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
        if doc.needs_pass:
            raise ValueError("Password-protected PDF is not supported.")
        if len(doc) > 500:
            raise ValueError("PDF exceeds the 500-page limit.")
        for page in doc:
            text = page.get_text("text", sort=True) or ""
            full_text_parts.append(text)
            # Locate markers in visual order; a compliant block is contained on one page.
            starts = page.search_for("[CONTENT_START]")
            ends = page.search_for("[CONTENT_END]")
            starts.sort(key=lambda r: (r.y0, r.x0))
            ends.sort(key=lambda r: (r.y0, r.x0))
            blocks = list(re.finditer(r"\[(QUESTION|GROUP)_START\]([\s\S]*?)\[CONTENT_START\]([\s\S]*?)\[CONTENT_END\]", text))
            if len(starts) != len(ends) or len(blocks) != len(starts):
                raise ValueError("Content blocks must not cross page boundaries and markers must be readable.")
            for match, start, end in zip(blocks, starts, ends):
                kv = _parse_kv_lines(match.group(2))
                if kv.get("FORMAT", "").upper() != "IMAGE":
                    continue
                key = kv.get("ID") if match.group(1) == "QUESTION" else kv.get("GROUP_ID")
                if not key or end.y0 <= start.y1:
                    raise ValueError("Invalid IMAGE content boundary.")
                clip = fitz.Rect(page.rect.x0, start.y1, page.rect.x1, end.y0)
                # Require graphical content in the indicated region; text placeholders are invalid.
                images = page.get_image_info()
                drawings = page.get_drawings()
                if not any(fitz.Rect(i["bbox"]).intersects(clip) for i in images) and not any(fitz.Rect(d["rect"]).intersects(clip) for d in drawings):
                    raise ValueError(f"IMAGE block {key} lacks embedded graphical content.")
                zoom = min(300 / 72, 3600 / max(clip.width, clip.height))
                pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=clip, alpha=False)
                filename = f"{uuid.uuid4().hex}.png"
                pix.save(target_dir / filename)
                image_urls[f"{match.group(1)}:{key}"] = f"/api/media/{paper_id}/{filename}"
    return "\n".join(full_text_parts), image_urls


def validate_answer(value: str, q_type: str, options: list[str]) -> str:
    value = value.strip().upper()
    if value == "UNKNOWN":
        return value
    if q_type in {"NUMERICAL", "INTEGER"}:
        try:
            number = float(value)
            if not math.isfinite(number) or (q_type == "INTEGER" and not number.is_integer()):
                raise ValueError
        except ValueError:
            raise ValueError("Expected a finite numerical answer.")
        return value
    labels = [x.strip() for x in value.split(",")]
    if not labels or len(set(labels)) != len(labels) or any(x not in options for x in labels):
        raise ValueError("Answer references invalid or duplicate options.")
    if q_type != "MULTIPLE_CORRECT" and len(labels) != 1:
        raise ValueError("Expected exactly one option.")
    return ",".join(labels)

def parse_standardized_document(
    raw_text: str,
    file_name: str = "uploaded-paper.pdf",
    source: str = "upload",
    paper_id: str | None = None,
    extracted_image_urls: dict[str, str] | None = None,
) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []

    text = raw_text.replace("\r\n", "\n")
    empty_subjects = {"PHYSICS": 0, "CHEMISTRY": 0, "MATHEMATICS": 0}

    if not text.strip():
        return {
            "valid": False,
            "metadata": None,
            "totalParsedQuestions": 0,
            "totalGroups": 0,
            "subjectCounts": empty_subjects,
            "typeCounts": {},
            "answerKeyCount": 0,
            "unknownAnswerCount": 0,
            "hasAnswerKey": False,
            "imageQuestionCount": 0,
            "errors": [
                {
                    "severity": "error",
                    "code": "EMPTY_DOCUMENT",
                    "message": "The uploaded document contains no readable text.",
                }
            ],
            "warnings": warnings,
            "paper": None,
        }

    if "[DOCUMENT_START]" not in text:
        errors.append(
            {
                "severity": "error",
                "code": "MISSING_DOCUMENT_START",
                "message": "Missing required [DOCUMENT_START] marker.",
            }
        )
    if "[DOCUMENT_HEADER_END]" not in text:
        errors.append(
            {
                "severity": "error",
                "code": "MISSING_HEADER_END",
                "message": "Missing required [DOCUMENT_HEADER_END] marker.",
            }
        )
    if "[DOCUMENT_END]" not in text:
        warnings.append(
            {
                "severity": "warning",
                "code": "MISSING_DOCUMENT_END",
                "message": "Missing [DOCUMENT_END] marker at the end of the document.",
            }
        )

    metadata: dict[str, Any] | None = None
    header_match = re.search(r"\[DOCUMENT_START\]([\s\S]*?)\[DOCUMENT_HEADER_END\]", text)
    if header_match:
        kv = _parse_kv_lines(header_match.group(1))
        format_version = kv.get("FORMAT_VERSION", "")
        title = kv.get("TITLE", "")
        total_raw = kv.get("TOTAL_QUESTIONS", "")
        try:
            declared_total = int(total_raw)
        except ValueError:
            declared_total = 0

        if format_version != "1.0":
            errors.append(
                {
                    "severity": "error",
                    "code": "UNSUPPORTED_VERSION",
                    "message": f'Unsupported FORMAT_VERSION "{format_version or "missing"}". Only FORMAT_VERSION 1.0 is supported.',
                }
            )
        if not title:
            warnings.append(
                {
                    "severity": "warning",
                    "code": "MISSING_TITLE",
                    "message": "Document TITLE is missing; filename will be used as fallback.",
                }
            )
        if declared_total <= 0:
            errors.append(
                {
                    "severity": "error",
                    "code": "INVALID_TOTAL_QUESTIONS",
                    "message": f'TOTAL_QUESTIONS must be a positive integer (received "{total_raw or "missing"}").',
                }
            )

        metadata = {
            "formatVersion": format_version or "UNKNOWN",
            "title": title or re.sub(r"\.(pdf|txt)$", "", file_name, flags=re.IGNORECASE),
            "declaredTotalQuestions": max(0, declared_total),
        }

    available_images = extracted_image_urls or {}
    # Parse comprehension groups
    groups: list[dict[str, Any]] = []
    group_ids: set[str] = set()
    for g_match in re.finditer(r"\[GROUP_START\]([\s\S]*?)\[GROUP_END\]", text):
        block = g_match.group(1)
        content_match = re.search(r"\[CONTENT_START\]([\s\S]*?)\[CONTENT_END\]", block)
        if not content_match:
            errors.append(
                {
                    "severity": "error",
                    "code": "INCOMPLETE_GROUP_CONTENT",
                    "message": "A [GROUP_START] block is missing [CONTENT_START] or [CONTENT_END].",
                }
            )
            continue

        meta_section = block[: block.index("[CONTENT_START]")]
        kv = _parse_kv_lines(meta_section)
        group_id = kv.get("GROUP_ID", "").strip()
        subject_raw = kv.get("SUBJECT", "").upper()
        chapter = kv.get("CHAPTER", "General")
        format_raw = kv.get("FORMAT", "TEXT").upper()
        content = content_match.group(1).strip()

        if not group_id or group_id.upper() == "NONE":
            errors.append(
                {
                    "severity": "error",
                    "code": "INVALID_GROUP_ID",
                    "message": "Comprehension group is missing a valid GROUP_ID.",
                }
            )
            continue
        if group_id in group_ids:
            errors.append(
                {
                    "severity": "error",
                    "code": "DUPLICATE_GROUP_ID",
                    "message": f'Duplicate GROUP_ID "{group_id}" found.',
                }
            )
            continue
        if subject_raw not in VALID_SUBJECTS:
            errors.append(
                {
                    "severity": "error",
                    "code": "INVALID_GROUP_SUBJECT",
                    "message": f'Group "{group_id}" has invalid SUBJECT "{subject_raw or "missing"}".',
                }
            )
            continue
        if format_raw not in VALID_FORMATS:
            errors.append(
                {
                    "severity": "error",
                    "code": "INVALID_GROUP_FORMAT",
                    "message": f'Group "{group_id}" has invalid FORMAT "{format_raw}".',
                }
            )
            continue

        image_url = available_images.get(f"GROUP:{group_id}") if format_raw == "IMAGE" else None
        if (format_raw == "IMAGE" and not image_url) or (format_raw == "TEXT" and not content):
            errors.append({"severity": "error", "code": "MISSING_GROUP_CONTENT", "message": f"Group {group_id} is missing its content."})
            continue
        group_ids.add(group_id)
        groups.append(
            {
                "groupId": group_id,
                "subject": subject_raw,
                "chapter": chapter,
                "format": format_raw,
                "content": content,
                "imageUrl": image_url,
            }
        )

    # Parse answer key
    answer_key: dict[str, str] = {}
    has_answer_key = False
    unknown_answer_count = 0
    ak_match = re.search(r"\[ANSWER_KEY_START\]([\s\S]*?)\[ANSWER_KEY_END\]", text)
    if ak_match:
        has_answer_key = True
        for line in ak_match.group(1).splitlines():
            trimmed = line.strip()
            if not trimmed:
                continue
            if ":" not in trimmed:
                warnings.append(
                    {
                        "severity": "warning",
                        "code": "MALFORMED_ANSWER_LINE",
                        "message": f'Ignored malformed answer key line: "{trimmed}".',
                    }
                )
                continue
            q_id, val = trimmed.split(":", 1)
            q_id, val = q_id.strip(), val.strip()
            if not q_id or not val:
                warnings.append(
                    {
                        "severity": "warning",
                        "code": "INCOMPLETE_ANSWER_LINE",
                        "message": f'Ignored incomplete answer key entry: "{trimmed}".',
                    }
                )
                continue
            answer_key[q_id] = val
            if val.upper() == "UNKNOWN":
                unknown_answer_count += 1
    elif "[ANSWER_KEY_START]" in text:
        errors.append(
            {
                "severity": "error",
                "code": "INCOMPLETE_ANSWER_KEY",
                "message": "Found [ANSWER_KEY_START] without matching [ANSWER_KEY_END].",
            }
        )

    # Check unbalanced question markers
    q_start_count = text.count("[QUESTION_START]")
    q_end_count = text.count("[QUESTION_END]")
    if q_start_count != q_end_count:
        errors.append(
            {
                "severity": "error",
                "code": "UNBALANCED_QUESTION_MARKERS",
                "message": f"Unbalanced question markers: {q_start_count} [QUESTION_START] vs {q_end_count} [QUESTION_END].",
            }
        )

    # Parse questions
    questions: list[dict[str, Any]] = []
    seen_q_ids: set[str] = set()
    subject_counts = {"PHYSICS": 0, "CHEMISTRY": 0, "MATHEMATICS": 0}
    type_counts: dict[str, int] = {}
    image_question_count = 0

    for q_match in re.finditer(r"\[QUESTION_START\]([\s\S]*?)\[QUESTION_END\]", text):
        block = q_match.group(1)
        content_match = re.search(r"\[CONTENT_START\]([\s\S]*?)\[CONTENT_END\]", block)
        if not content_match:
            errors.append(
                {
                    "severity": "error",
                    "code": "INCOMPLETE_QUESTION_CONTENT",
                    "message": "A question block is missing [CONTENT_START] or [CONTENT_END].",
                }
            )
            continue

        meta_section = block[: block.index("[CONTENT_START]")]
        kv = _parse_kv_lines(meta_section)

        q_id = kv.get("ID", "").strip()
        subject_raw = kv.get("SUBJECT", "").upper()
        chapter = kv.get("CHAPTER", "General").strip() or "General"
        type_raw = kv.get("TYPE", "").upper()
        format_raw = kv.get("FORMAT", "").upper()
        options_raw = kv.get("OPTIONS", "NONE").strip() or "NONE"
        shuffle_raw = kv.get("SHUFFLE_OPTIONS", "NO").upper()
        group_raw = kv.get("GROUP_ID", "NONE").strip() or "NONE"
        content = content_match.group(1).strip()

        if not q_id:
            errors.append(
                {
                    "severity": "error",
                    "code": "MISSING_QUESTION_ID",
                    "message": "A question block is missing its required ID field.",
                }
            )
            continue
        if q_id in seen_q_ids:
            errors.append(
                {
                    "severity": "error",
                    "code": "DUPLICATE_QUESTION_ID",
                    "message": f'Duplicate question ID "{q_id}" detected.',
                    "questionId": q_id,
                }
            )
            continue
        seen_q_ids.add(q_id)

        if subject_raw not in VALID_SUBJECTS:
            errors.append(
                {
                    "severity": "error",
                    "code": "INVALID_SUBJECT",
                    "message": f'Question {q_id}: unsupported SUBJECT "{subject_raw or "missing"}".',
                    "questionId": q_id,
                }
            )
            continue

        if type_raw not in VALID_TYPES or type_raw in ("OTHER", "COMPREHENSION"):
            msg = (
                f'Question {q_id}: TYPE "OTHER" cannot be mapped automatically to an interactive control.'
                if type_raw == "OTHER"
                else (
                    f"Question {q_id}: comprehension questions must retain their actual response TYPE (e.g. SINGLE_CORRECT) and link via GROUP_ID."
                    if type_raw == "COMPREHENSION"
                    else f'Question {q_id}: invalid TYPE "{type_raw or "missing"}".'
                )
            )
            errors.append(
                {
                    "severity": "error",
                    "code": "INVALID_QUESTION_TYPE",
                    "message": msg,
                    "questionId": q_id,
                }
            )
            continue

        if format_raw not in VALID_FORMATS:
            errors.append(
                {
                    "severity": "error",
                    "code": "INVALID_FORMAT",
                    "message": f'Question {q_id}: invalid FORMAT "{format_raw or "missing"}". Expected TEXT or IMAGE.',
                    "questionId": q_id,
                }
            )
            continue

        if not content and format_raw == "TEXT":
            errors.append(
                {
                    "severity": "error",
                    "code": "EMPTY_CONTENT",
                    "message": f"Question {q_id}: content between [CONTENT_START] and [CONTENT_END] is empty.",
                    "questionId": q_id,
                }
            )
            continue

        group_id = group_raw if group_raw and group_raw.upper() != "NONE" else None
        if group_id and (group_id not in group_ids or not any(g["groupId"] == group_id and g["subject"] == subject_raw for g in groups)):
            errors.append(
                {
                    "severity": "error",
                    "code": "MISSING_GROUP_REFERENCE",
                    "message": f'Question {q_id}: references GROUP_ID "{group_id}" which is not defined in this document.',
                    "questionId": q_id,
                }
            )
            continue

        options = (
            []
            if options_raw.upper() == "NONE"
            else [o.strip().upper() for o in options_raw.split(",") if o.strip()]
        )
        requires_options = type_raw in OBJECTIVE_TYPES
        if len(options) != len(set(options)) or (requires_options and len(options) < 2) or (not requires_options and options):
            errors.append(
                {
                    "severity": "error",
                    "code": "MISSING_OPTIONS",
                    "message": f"Question {q_id} ({type_raw}) requires at least 2 options in OPTIONS metadata.",
                    "questionId": q_id,
                }
            )
            continue

        image_url: str | None = None
        if format_raw == "IMAGE":
            image_question_count += 1
            image_url = available_images.get(f"QUESTION:{q_id}")
            if not image_url:
                errors.append({"severity": "error", "code": "IMAGE_NOT_FOUND_IN_PDF", "message": f"Question {q_id} has no matching image.", "questionId": q_id})
                continue

        if format_raw == "TEXT" and requires_options:
            prompt_text, option_items = extract_text_options(content, options)
            if not prompt_text or [o["label"] for o in option_items] != options or any(not o["text"] for o in option_items):
                errors.append({"severity": "error", "code": "INVALID_TEXT_OPTIONS", "message": f"Question {q_id} is missing readable, correctly labeled options.", "questionId": q_id})
                continue
        else:
            prompt_text = "" if format_raw == "IMAGE" else content
            option_items = [{"label": lbl, "text": ""} for lbl in options]

        if q_id in answer_key:
            try:
                answer_key[q_id] = validate_answer(answer_key[q_id], type_raw, options)
            except ValueError as exc:
                errors.append({"severity": "error", "code": "INVALID_ANSWER", "message": f"{q_id}: {exc}", "questionId": q_id})
        questions.append(
            {
                "id": q_id,
                "subject": subject_raw,
                "chapter": chapter,
                "type": type_raw,
                "format": format_raw,
                "options": options,
                "optionItems": option_items,
                "shuffleOptions": shuffle_raw == "YES" and format_raw == "TEXT" and type_raw in {"SINGLE_CORRECT", "MULTIPLE_CORRECT"},
                "groupId": group_id,
                "content": content,
                "promptText": prompt_text,
                "imageUrl": image_url,
                "imageAlt": f"Question {q_id} diagram" if image_url else None,
                "answerKey": answer_key.get(q_id),
            }
        )
        subject_counts[subject_raw] += 1
        type_counts[type_raw] = type_counts.get(type_raw, 0) + 1

    # Orphan answer key warnings
    for q_id in answer_key:
        if q_id not in seen_q_ids:
            errors.append(
                {
                    "severity": "error",
                    "code": "ORPHAN_ANSWER_KEY",
                    "message": f'Answer key references unknown question ID "{q_id}".',
                    "questionId": q_id,
                }
            )

    if metadata and metadata["declaredTotalQuestions"] > 0 and len(questions) != metadata["declaredTotalQuestions"]:
        errors.append(
            {
                "severity": "error",
                "code": "QUESTION_COUNT_MISMATCH",
                "message": f'Header declares TOTAL_QUESTIONS: {metadata["declaredTotalQuestions"]}, but {len(questions)} valid questions were parsed.',
            }
        )

    if not questions and not errors:
        errors.append(
            {
                "severity": "error",
                "code": "NO_QUESTIONS_FOUND",
                "message": "No valid [QUESTION_START]...[QUESTION_END] blocks were found.",
            }
        )

    known_count = sum(1 for q in questions if answer_key.get(q["id"], "UNKNOWN").upper() != "UNKNOWN")
    has_answer_key = known_count > 0
    unknown_answer_count = len(questions) - known_count
    valid = len(errors) == 0 and metadata is not None
    paper_payload: dict[str, Any] | None = None
    if valid and metadata:
        resolved_paper_id = paper_id or f"paper-{uuid.uuid4().hex[:12]}"
        paper_payload = {
            "id": resolved_paper_id,
            "fileName": file_name,
            "uploadedAt": datetime.now(timezone.utc).isoformat(),
            "metadata": metadata,
            "questions": questions,
            "groups": groups,
            "answerKey": answer_key,
            "hasAnswerKey": has_answer_key,
            "subjectCounts": subject_counts,
            "typeCounts": type_counts,
            "source": source,
        }

    return {
        "valid": valid,
        "metadata": metadata,
        "totalParsedQuestions": len(questions),
        "totalGroups": len(groups),
        "subjectCounts": subject_counts,
        "typeCounts": type_counts,
        "answerKeyCount": known_count,
        "unknownAnswerCount": unknown_answer_count,
        "hasAnswerKey": has_answer_key,
        "imageQuestionCount": image_question_count,
        "errors": errors,
        "warnings": warnings,
        "paper": paper_payload,
    }
