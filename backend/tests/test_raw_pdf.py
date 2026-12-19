import io
import tempfile
import unittest
from pathlib import Path
import pymupdf as fitz
from PIL import Image, ImageDraw, ImageFont


class RawPDFTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        global inspect_pdf, render_crop, extract_key_rows, read_image_text, tesseract_command
        from app.services.raw_pdf import inspect_pdf, render_crop, extract_key_rows, read_image_text, tesseract_command

    def test_crop_vector_pdf_and_key(self):
        with fitz.open() as doc, tempfile.TemporaryDirectory() as tmp:
            page = doc.new_page(width=595,height=842)
            page.insert_text((40,40),"PHYSICS")
            page.insert_text((40,70),"1. Find the correct value.\n(A) one (B) two\n(C) three (D) four",fontsize=12)
            page.draw_rect(fitz.Rect(60,130,100,140))
            page.insert_text((40,180),"2. Choose a value.\n(1) one (2) two\n(3) three (4) four",fontsize=12)
            page=doc.new_page()
            page.insert_text((40,40),"ANSWER KEY",fontsize=12)
            # Real tables may use one text block per cell.
            for y,n,a in [(75,"1","B"),(95,"2","3")]:
                page.insert_text((40,y),n,fontsize=12)
                page.insert_text((120,y),a,fontsize=12)
            parsed=inspect_pdf(doc,"CHEMISTRY")
            self.assertEqual(len(parsed["questions"]),2)
            self.assertEqual(parsed["questions"][0]["subject"],"PHYSICS")
            self.assertEqual(parsed["questions"][1]["options"],["1","2","3","4"])
            self.assertEqual({r["number"]:r["answer"] for r in parsed["entries"]},{"1":"B","2":"3"})
            path=Path(tmp)/"crop.png"
            render_crop(doc,parsed["questions"][1]["regions"],path)
            with Image.open(path) as png:
                self.assertGreater(png.width,2000)
                self.assertLess(png.height,700)
                self.assertEqual(png.format,"PNG")

    def test_key_formats_and_conflict(self):
        result=extract_key_rows("1 2 3\nA B D\n4. (A,C)\n5: -12.5\n6 | B\n6 | C")
        self.assertEqual({r["number"]:r["answer"] for r in result["entries"]},{"1":"A","2":"B","3":"D","4":"A,C","5":"-12.5"})
        self.assertTrue(result["warnings"])

    def test_image_answer_key(self):
        if not tesseract_command():
            self.skipTest("Tesseract not installed")
        image=Image.new("RGB",(1600,520),"white")
        draw=ImageDraw.Draw(image)
        try:
            font=ImageFont.truetype("DejaVuSans.ttf",48)
        except OSError:
            self.skipTest("Test font unavailable")
        draw.text((60,40),"ANSWER KEY\n1. B\n2. D\n3. 12.5",font=font,fill="black")
        data=io.BytesIO()
        image.save(data,format="PNG")
        result=extract_key_rows(read_image_text(data.getvalue()))
        self.assertEqual({r["number"]:r["answer"] for r in result["entries"]},{"1":"B","2":"D","3":"12.5"})

    def test_two_column_and_manual_continuation(self):
        with fitz.open() as doc, tempfile.TemporaryDirectory() as tmp:
            page=doc.new_page(width=600,height=800)
            for x,y,n in [(35,70,1),(35,180,2),(315,70,3),(315,180,4)]:
                page.insert_text((x,y),f"{n}. Choose a number.\n(A) 1 (B) 2 (C) 3 (D) 4",fontsize=10)
            page=doc.new_page(width=600,height=800)
            page.insert_text((35,70),"Continuation diagram and options.",fontsize=12)
            result=inspect_pdf(doc,"PHYSICS")
            self.assertEqual(len(result["questions"]),4)
            self.assertLess(result["questions"][0]["regions"][0]["x1"],.6)
            self.assertGreater(result["questions"][2]["regions"][0]["x0"],.45)
            path=Path(tmp)/"combined.png"
            render_crop(doc,[result["questions"][0]["regions"][0],{"page":1,"x0":.03,"y0":.03,"x1":.7,"y1":.2}],path)
            self.assertTrue(path.exists())


    def test_decimal_fragments_duplicate_numbers_and_page_break(self):
        from app.services.raw_pdf import allocate_question_ids
        with fitz.open() as doc:
            page=doc.new_page(width=600,height=800)
            page.insert_text((35,70),"1. First question")
            page.insert_text((225,85),"2.5eV")
            page.insert_text((60,105),"(1) first (2) second (3) third (4) fourth")
            page.insert_text((35,670),"1. Repeated printed number; choose the correct statement.")
            page.insert_text((60,695),"(A) one (B) two (C) three")
            page.insert_text((510,770),"1 | P a g e")
            page=doc.new_page(width=600,height=800)
            page.insert_text((60,50),"(D) four (E) five")
            page.insert_text((60,65),"(1) A,C (2) B,D (3) C,E (4) A,E")
            page.insert_text((35,100),"2. The numerical result is ____.")
            page=doc.new_page(width=600,height=800)
            page.insert_text((35,50),"Answer Key")
            page.insert_text((35,70),"2. 9")
            result=inspect_pdf(doc,"PHYSICS")
            questions=result["questions"]
            self.assertEqual([q["number"] for q in questions],["1","1","2"])
            self.assertEqual(len(questions[1]["regions"]),2)
            self.assertEqual(questions[1]["options"],["1","2","3","4"])
            self.assertEqual(questions[2]["type"],"NUMERICAL")
            self.assertEqual(allocate_question_ids([(q["subject"],q["number"]) for q in questions]),
                             ["PHYSICS-R1-1","PHYSICS-R2-1","2"])
