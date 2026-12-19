"""
Deterministic seeded randomization & evaluation engine mirroring frontend/src/utils/examEngine.ts.
Preserves original question IDs, keeps comprehension passages grouped atomically, and supports
all JEE Main / JEE Advanced question types and marking schemes.
"""

from __future__ import annotations

import random
from typing import Any


SUBJECT_ORDER = ("PHYSICS", "CHEMISTRY", "MATHEMATICS")
NUMERIC_TYPES = {"NUMERICAL", "INTEGER"}
MULTI_SELECT_TYPES = {"MULTIPLE_CORRECT"}


def build_randomized_attempt_order(
    questions: list[dict[str, Any]],
    subject_allocations: dict[str, int],
    seed: int,
) -> tuple[list[str], dict[str, list[str]]]:
    rng = random.Random(seed)
    question_order: list[str] = []
    option_order_map: dict[str, list[str]] = {}

    for subject in SUBJECT_ORDER:
        limit = int(subject_allocations.get(subject, 0) or 0)
        if limit <= 0:
            continue

        subject_qs = [q for q in questions if q["subject"] == subject]
        group_map: dict[str, list[dict[str, Any]]] = {}
        units: list[list[dict[str, Any]]] = []

        for q in subject_qs:
            gid = q.get("groupId")
            if gid:
                if gid not in group_map:
                    arr: list[dict[str, Any]] = []
                    group_map[gid] = arr
                    units.append(arr)
                group_map[gid].append(q)
            else:
                units.append([q])

        rng.shuffle(units)
        # Subset-sum selection preserves complete comprehension groups and exact counts.
        choices: dict[int, list[int]] = {0: []}
        for index, unit in enumerate(units):
            for size, indexes in list(choices.items()):
                new_size = size + len(unit)
                if new_size <= limit and new_size not in choices:
                    choices[new_size] = indexes + [index]
            if limit in choices:
                break
        chosen = [q for index in choices.get(limit, []) for q in units[index]]

        for q in chosen:
            question_order.append(q["id"])
            options = list(q.get("options") or [])
            if q.get("shuffleOptions") and len(options) > 1:
                rng.shuffle(options)
                option_order_map[q["id"]] = options
            elif options:
                option_order_map[q["id"]] = options

    return question_order, option_order_map


def _normalize_list(raw: str) -> list[str]:
    return sorted(s.strip().upper() for s in raw.split(",") if s.strip())


def _has_response_value(resp: dict[str, Any] | None) -> bool:
    if not resp:
        return False
    if resp.get("selectedOptions"):
        return True
    return str(resp.get("numericalAnswer", "")).strip() != ""


def _format_response(resp: dict[str, Any] | None) -> str:
    if not resp:
        return "—"
    opts = resp.get("selectedOptions") or []
    if opts:
        return ", ".join(sorted(str(o).upper() for o in opts))
    num = str(resp.get("numericalAnswer", "")).strip()
    return num if num else "—"


def evaluate_attempt(
    question_order: list[str],
    responses: dict[str, dict[str, Any]],
    has_answer_key_flag: bool,
    default_marking: dict[str, Any],
    type_marking_overrides: dict[str, dict[str, Any]],
    questions_by_id: dict[str, dict[str, Any]],
    answer_key: dict[str, str],
) -> dict[str, Any]:
    has_answer_key = bool(has_answer_key_flag and any(answer_key.get(q, "UNKNOWN").strip().upper() not in {"", "UNKNOWN"} for q in question_order))

    attempted = 0
    correct = 0
    incorrect = 0
    partial = 0
    unattempted = 0
    unknown_key = 0
    score = 0.0
    max_score = 0.0
    total_time = 0

    subject_map: dict[str, dict[str, Any]] = {}
    type_map: dict[str, dict[str, Any]] = {}
    evaluations: list[dict[str, Any]] = []

    for idx, q_id in enumerate(question_order):
        q = questions_by_id.get(q_id)
        if not q:
            continue

        q_type = q["type"]
        rule = type_marking_overrides.get(q_type) or default_marking
        pos_marks = float(rule.get("positive", 4))
        neg_marks = float(rule.get("negative", -1))
        partial_marking = bool(rule.get("partialMarking", False))
        tolerance = float(rule.get("numericalTolerance", 0.01) or 0.0)

        resp = responses.get(q_id)
        time_spent = int((resp or {}).get("timeSpentSeconds", 0) or 0)
        total_time += time_spent

        status = (resp or {}).get("status", "not_visited")
        is_answered = status in ("answered", "answered_and_marked") and _has_response_value(resp)
        marked_for_review = status in ("marked_for_review", "answered_and_marked")
        student_resp_str = _format_response(resp) if is_answered else "—"

        raw_key = answer_key.get(q_id, "").strip() if has_answer_key else ""
        is_unknown_key = not has_answer_key or not raw_key or raw_key.upper() == "UNKNOWN"

        if not is_unknown_key:
            max_score += pos_marks

        outcome = "unattempted"
        marks_awarded = 0.0

        if not is_answered:
            unattempted += 1
        else:
            attempted += 1
            if is_unknown_key:
                unknown_key += 1
                outcome = "unknown_key"
            elif q_type in MULTI_SELECT_TYPES:
                expected = _normalize_list(raw_key)
                actual = sorted(str(o).upper() for o in (resp or {}).get("selectedOptions", []))
                has_wrong = any(opt not in expected for opt in actual)
                if actual == expected:
                    correct += 1
                    outcome = "correct"
                    marks_awarded = pos_marks
                elif not has_wrong and partial_marking and len(actual) > 0 and len(expected) > 0:
                    partial += 1
                    outcome = "partial"
                    per_opt = min(pos_marks / len(expected), 1.0)
                    marks_awarded = round(len(actual) * per_opt, 2)
                else:
                    incorrect += 1
                    outcome = "incorrect"
                    marks_awarded = neg_marks
            elif q_type in NUMERIC_TYPES:
                eff_tol = 0.0 if q_type == "INTEGER" else tolerance
                try:
                    expected_val = float(raw_key)
                    actual_val = float(str((resp or {}).get("numericalAnswer", "")).strip())
                    if abs(actual_val - expected_val) <= eff_tol + 1e-9:
                        correct += 1
                        outcome = "correct"
                        marks_awarded = pos_marks
                    else:
                        incorrect += 1
                        outcome = "incorrect"
                        marks_awarded = neg_marks
                except ValueError:
                    incorrect += 1
                    outcome = "incorrect"
                    marks_awarded = neg_marks
            else:
                expected = _normalize_list(raw_key)
                actual = sorted(str(o).upper() for o in (resp or {}).get("selectedOptions", []))
                if actual == expected:
                    correct += 1
                    outcome = "correct"
                    marks_awarded = pos_marks
                else:
                    incorrect += 1
                    outcome = "incorrect"
                    marks_awarded = neg_marks

        score += marks_awarded

        subj = q["subject"]
        if subj not in subject_map:
            subject_map[subj] = {
                "subject": subj,
                "total": 0,
                "attempted": 0,
                "correct": 0,
                "incorrect": 0,
                "partial": 0,
                "unattempted": 0,
                "unknownKey": 0,
                "score": 0.0,
                "maxScore": 0.0,
                "accuracy": 0,
                "timeSpentSeconds": 0,
            }
        s_sum = subject_map[subj]
        s_sum["total"] += 1
        s_sum["timeSpentSeconds"] += time_spent
        if not is_unknown_key:
            s_sum["maxScore"] += pos_marks
        if is_answered:
            s_sum["attempted"] += 1
        if outcome == "correct":
            s_sum["correct"] += 1
        elif outcome == "incorrect":
            s_sum["incorrect"] += 1
        elif outcome == "partial":
            s_sum["partial"] += 1
        elif outcome == "unknown_key":
            s_sum["unknownKey"] += 1
        else:
            s_sum["unattempted"] += 1
        s_sum["score"] = round(s_sum["score"] + marks_awarded, 2)

        if q_type not in type_map:
            type_map[q_type] = {
                "type": q_type,
                "total": 0,
                "attempted": 0,
                "correct": 0,
                "incorrect": 0,
                "partial": 0,
                "unattempted": 0,
                "score": 0.0,
                "maxScore": 0.0,
            }
        t_sum = type_map[q_type]
        t_sum["total"] += 1
        if not is_unknown_key:
            t_sum["maxScore"] += pos_marks
        if is_answered:
            t_sum["attempted"] += 1
        if outcome == "correct":
            t_sum["correct"] += 1
        elif outcome == "incorrect":
            t_sum["incorrect"] += 1
        elif outcome == "partial":
            t_sum["partial"] += 1
        elif outcome == "unattempted":
            t_sum["unattempted"] += 1
        t_sum["score"] = round(t_sum["score"] + marks_awarded, 2)

        prompt_preview = (
            q.get("imageAlt") or q.get("promptText", "")[:90]
            if q.get("format") == "IMAGE"
            else " ".join(q.get("promptText", "").split())[:90]
        )

        evaluations.append(
            {
                "questionId": q_id,
                "displayNumber": idx + 1,
                "subject": subj,
                "chapter": q.get("chapter", "General"),
                "type": q_type,
                "groupId": q.get("groupId"),
                "promptPreview": prompt_preview,
                "studentResponse": student_resp_str,
                "correctAnswer": None if is_unknown_key else raw_key,
                "outcome": outcome,
                "marksAwarded": marks_awarded,
                "maxMarks": 0 if is_unknown_key else pos_marks,
                "timeSpentSeconds": time_spent,
                "markedForReview": marked_for_review,
            }
        )

    subject_breakdown = []
    for s in subject_map.values():
        gradable = s["correct"] + s["incorrect"] + s["partial"]
        s["accuracy"] = round((s["correct"] / gradable) * 100) if gradable > 0 else 0
        subject_breakdown.append(s)

    total_gradable = correct + incorrect + partial
    rounded_score = round(score, 2)

    return {
        "hasAnswerKey": has_answer_key,
        "totalQuestions": len(question_order),
        "attempted": attempted,
        "correct": correct,
        "incorrect": incorrect,
        "partial": partial,
        "unattempted": unattempted,
        "unknownKey": unknown_key,
        "score": rounded_score,
        "maxScore": max_score,
        "percentage": round((rounded_score / max_score) * 100, 1) if max_score > 0 else 0,
        "accuracy": round((correct / total_gradable) * 100) if total_gradable > 0 else 0,
        "totalTimeSpentSeconds": total_time,
        "subjectBreakdown": subject_breakdown,
        "typeBreakdown": list(type_map.values()),
        "evaluations": evaluations,
    }
