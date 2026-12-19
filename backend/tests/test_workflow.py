"""Integration smoke test. DATABASE_URL points at a DISPOSABLE database.
By default, use isolated SQLite solely for automated tests. Set ABHYAS_TEST_DATABASE_URL
to a disposable PostgreSQL database to exercise the exact production dialect.
"""
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

tmp = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = os.environ.get("ABHYAS_TEST_DATABASE_URL", f"sqlite:///{Path(tmp.name)/'workflow.db'}")
os.environ["UPLOAD_DIR"] = str(Path(tmp.name)/"storage")
os.environ["AUTO_CREATE_TABLES"] = "true"

import pymupdf as fitz
from fastapi.testclient import TestClient
from app.main import app
from app.database import Base, engine, SessionLocal
from app.models import ExamAttemptModel
from app.services.pdf_parser import parse_standardized_document

HEADER = """[DOCUMENT_START]
FORMAT_VERSION: 1.0
TITLE: Integration Smoke Test
TOTAL_QUESTIONS: 3
[DOCUMENT_HEADER_END]"""
def question(id, fmt="TEXT"):
    return f"""[QUESTION_START]
ID: {id}
SUBJECT: PHYSICS
CHAPTER: Mechanics
TYPE: SINGLE_CORRECT
FORMAT: {fmt}
OPTIONS: A,B,C,D
SHUFFLE_OPTIONS: YES
GROUP_ID: NONE
[CONTENT_START]"""
END = "[CONTENT_END]\n[QUESTION_END]"
TEXT = "Which value is larger?\n(A) 1\n(B) 2\n(C) 3\n(D) 4"

def make_pdf():
    with fitz.open() as doc:
        page = doc.new_page()
        page.insert_text((40,40), HEADER, fontsize=11)
        page.insert_text((40,140), question("Q001")+"\n"+TEXT+"\n"+END, fontsize=11)
        page = doc.new_page()
        page.insert_text((40,40), question("Q002","IMAGE"), fontsize=11)
        # Original synthetic source image for testing cropping; no AI.
        with fitz.open() as image_doc:
            p = image_doc.new_page(width=400,height=120)
            p.insert_text((15,20), "Diagram question: choose a value.", fontsize=12)
            p.draw_rect(fitz.Rect(15,30,70,50), color=(0,0,0))
            p.insert_text((15,85), "(A) 1    (B) 2    (C) 3    (D) 4", fontsize=12)
            page.insert_image(fitz.Rect(40,210,440,330), stream=p.get_pixmap().tobytes("png"))
        page.insert_text((40,350), END, fontsize=11)
        page = doc.new_page()
        page.insert_text((40,40), question("Q003")+"\n"+TEXT+"\n"+END+"\n[ANSWER_KEY_START]\nQ001: UNKNOWN\nQ002: UNKNOWN\nQ003: UNKNOWN\n[ANSWER_KEY_END]\n[DOCUMENT_END]", fontsize=11)
        return doc.tobytes()

class Workflow(unittest.TestCase):
    def test_pdf_exam_delayed_key_expiry(self):
        with TestClient(app) as api:
            res = api.post("/api/papers/upload", files={"file": ("sample.pdf", make_pdf(), "application/pdf")})
            self.assertEqual(res.status_code,200,res.text)
            summary = res.json()
            self.assertTrue(summary["valid"],summary)
            self.assertFalse(summary["hasAnswerKey"])
            paper = summary["paper"]
            q2 = next(q for q in paper["questions"] if q["id"]=="Q002")
            self.assertFalse(q2["shuffleOptions"])
            self.assertEqual(api.get(q2["imageUrl"]).status_code,200)
            self.assertEqual(len(api.get("/api/papers").json()),1)
            test = api.post("/api/tests",json={
                "name":"Smoke","paperId":paper["id"],"pattern":"CUSTOM","durationMinutes":1,
                "subjectAllocations":{"PHYSICS":2,"CHEMISTRY":0,"MATHEMATICS":0},
                "defaultMarking":{"positive":4,"negative":-1},"typeMarkingOverrides":{}
            })
            self.assertEqual(test.status_code,201,test.text)
            test_id=test.json()["id"]
            att=api.post("/api/attempts/start",json={"testId":test_id}).json()
            qid=att["questionOrder"][0]
            att["responses"][qid].update(selectedOptions=["D"],status="answered",timeSpentSeconds=4)
            res=api.patch(f"/api/attempts/{att['id']}/state",json={k:att[k] for k in ["remainingSeconds","currentQuestionIndex","responses"]})
            self.assertEqual(res.status_code,200,res.text)
            saved=api.get(f"/api/attempts/{att['id']}").json()
            self.assertEqual(saved["responses"][qid]["selectedOptions"],["D"])
            self.assertEqual(saved["questionOrder"],att["questionOrder"])
            result=api.post(f"/api/attempts/{att['id']}/submit",json={"reason":"manual"}).json()
            self.assertFalse(result["result"]["hasAnswerKey"])
            key=api.patch(f"/api/papers/{paper['id']}/answer-key",json={"rawText":"Q001: D\nQ002: D\nQ003: D"})
            self.assertEqual(key.status_code,200,key.text)
            graded=api.get(f"/api/attempts/{att['id']}").json()
            self.assertEqual(graded["result"]["score"],4)
            again=api.post("/api/attempts/start",json={"testId":test_id}).json()
            self.assertEqual(set(again["questionOrder"]),set(att["questionOrder"]))
            with SessionLocal() as db:
                row=db.get(ExamAttemptModel,again["id"])
                row.started_at=datetime.now(timezone.utc)-timedelta(minutes=2)
                db.commit()
            expired=api.patch(f"/api/attempts/{again['id']}/state",json={
                "remainingSeconds":1000,"currentQuestionIndex":0,"responses":att["responses"]
            }).json()
            self.assertEqual(expired["status"],"submitted")
            self.assertEqual(expired["remainingSeconds"],0)
            self.assertEqual(expired["result"]["attempted"],0)
            self.assertEqual(api.delete(f"/api/tests/{test_id}").status_code,409)
            self.assertEqual(api.delete(f"/api/papers/{paper['id']}").status_code,409)
        # Only this test's isolated database is expected to contain test data.

    def test_raw_import_and_attempt_duration(self):
        with fitz.open() as doc:
            page=doc.new_page()
            page.insert_text((40,40), "PHYSICS\n1. Choose one value.\n(A) 1 (B) 2 (C) 3 (D) 4", fontsize=12)
            page.insert_text((40,160), "2. Choose another value.\n(1) A (2) B (3) C (4) D", fontsize=12)
            page=doc.new_page()
            page.insert_text((40,40), "Answer Key\n1: B\n2: 3", fontsize=12)
            pdf=doc.tobytes()
        with TestClient(app) as api:
            response=api.post("/api/imports", files={"file":("ordinary.pdf",pdf,"application/pdf")}, data={"defaultSubject":"PHYSICS"})
            self.assertEqual(response.status_code,200,response.text)
            import_data=response.json()
            ident=import_data["importId"]
            self.assertEqual(api.get(f"/api/imports/{ident}/pages/0").status_code,200)
            self.assertEqual(len(import_data["questions"]),2)
            self.assertEqual(len(import_data["entries"]),2)
            # Save now without answers; key can be added later.
            finished=api.post(f"/api/imports/{ident}/finish",json={"title":"Ordinary PDF","questions":import_data["questions"]})
            self.assertEqual(finished.status_code,201,finished.text)
            paper=finished.json()
            self.assertFalse(paper["hasAnswerKey"])
            self.assertEqual(api.get(f"/api/imports/{ident}/pages/0").status_code,404)
            for q in paper["questions"]:
                self.assertEqual(q["format"],"IMAGE")
                self.assertFalse(q["shuffleOptions"])
                self.assertEqual(api.get(q["imageUrl"]).status_code,200)
            source_key=api.post(f"/api/papers/{paper['id']}/answer-key/extract-original")
            self.assertEqual(source_key.status_code,200,source_key.text)
            self.assertEqual(len(source_key.json()["entries"]),2)
            key=api.patch(f"/api/papers/{paper['id']}/answer-key",json={"rawText":"1: B\n2: 3"})
            self.assertEqual(key.status_code,200,key.text)
            test=api.post("/api/tests",json={"name":"Raw time","paperId":paper["id"],"pattern":"CUSTOM","durationMinutes":5,"subjectAllocations":{"PHYSICS":2,"CHEMISTRY":0,"MATHEMATICS":0},"defaultMarking":{"positive":4,"negative":-1},"typeMarkingOverrides":{}})
            self.assertEqual(test.status_code,201,test.text)
            att=api.post("/api/attempts/start",json={"testId":test.json()["id"],"durationMinutes":9})
            self.assertEqual(att.status_code,201,att.text)
            self.assertEqual(att.json()["durationMinutes"],9)
            self.assertEqual(att.json()["optionOrderMap"]["2"],["1","2","3","4"])
            self.assertEqual(api.post("/api/attempts/start",json={"testId":test.json()["id"]}).json()["durationMinutes"],5)

    def test_rejects_missing_image_and_invalid_key(self):
        raw=HEADER.replace("TOTAL_QUESTIONS: 3","TOTAL_QUESTIONS: 1")+"\n"+question("Q001","IMAGE")+"\n"+END+"\n[DOCUMENT_END]"
        self.assertFalse(parse_standardized_document(raw)["valid"])
        raw=HEADER.replace("TOTAL_QUESTIONS: 3","TOTAL_QUESTIONS: 1")+"\n"+question("Q001")+"\n"+TEXT+"\n"+END+"\n[ANSWER_KEY_START]\nQ001: Z\n[ANSWER_KEY_END]\n[DOCUMENT_END]"
        self.assertFalse(parse_standardized_document(raw)["valid"])

if __name__ == "__main__":
    unittest.main()
