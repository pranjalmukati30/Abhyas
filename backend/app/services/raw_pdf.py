"""Best-effort question detection on ordinary PDFs. Automatically detect question regions, with optional corrections.

PDF text/OCR is used only for metadata, numbering and boundaries. The actual question
pixels are always rendered from the original PDF at print resolution.
"""
from __future__ import annotations

import csv
import io
import re
import shutil
import subprocess
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import pymupdf as fitz
from PIL import Image, ImageOps, ImageChops
from app.config import settings

SUBJECTS = ("PHYSICS", "CHEMISTRY", "MATHEMATICS")
# Avoid mistaking parenthesized options for question starts.
QUESTION_RE = re.compile(r"^\s*(?:Q(?:UESTION)?\s*[.:#-]?\s*)?(\d{1,4})\s*[.)\]:-](?:\s+(\S.*)|\s*)$", re.I)
QUESTION_EXPLICIT = re.compile(r"^\s*Q(?:UESTION)?\s*[.:#-]?\s*(\d{1,4})(?:\s+|$)(.*)$", re.I)
KEY_HEADING = re.compile(r"^\s*(?:\[ANSWER_KEY_START\]|(?:final\s+)?answer\s*key\b|answers?\s*(?::|$)|(?:correct\s+)?answers?\s+table\b)", re.I)
SUBJECT_HEADING = re.compile(r"^\s*(?:(?:subject|part|section)\s*[:\-A-Z0-9]*\s*[-:]?\s*)?(PHYSICS|CHEMISTRY|MATHEMATICS|MATHS|MATH)\s*(?:[-:–].*)?$", re.I)
NUMERIC_TYPE = re.compile(r"\b(?:numerical|integer)(?:\s+(?:value|type|answer|based))?\s*(?:questions?|section|type|answer|\(|:|$)", re.I)
MULTI_TYPE = re.compile(r"\b(?:multiple\s+correct|multiple\s+answer|one\s+or\s+more\s+correct)\b", re.I)


def allocate_question_ids(items: list[tuple[str, str]]) -> list[str]:
    """Keep every physical question, including repeated printed numbers."""
    numbers = [str(int(re.match(r"\d+", n).group())) + re.sub(r"\d+", "", n).upper() for _,n in items]
    counts = Counter(numbers)
    bases = [f"{subject}-{n}" if counts[n] > 1 else n for (subject,_),n in zip(items,numbers)]
    base_counts = Counter(bases)
    occurrences = Counter()
    ids = []
    for (subject,_),n,base in zip(items,numbers,bases):
        occurrences[base] += 1
        ids.append(f"{subject}-R{occurrences[base]}-{n}" if base_counts[base] > 1 else base)
    return ids


def tesseract_command() -> str | None:
    configured = settings.TESSERACT_CMD.strip().strip('"')
    if configured:
        return configured if Path(configured).is_file() or shutil.which(configured) else None
    candidate = shutil.which("tesseract")
    if candidate:
        return candidate
    windows_default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    return str(windows_default) if windows_default.is_file() else None


def ocr_png(png: bytes, output: str = "text", psm: int = 6) -> str:
    cmd = tesseract_command()
    if not cmd:
        raise ValueError("Tesseract OCR is not installed. Install it (see README) or enter the answer key / crop manually.")
    args = [cmd, "stdin", "stdout", "-l", "eng", "--psm", str(psm)]
    if output == "tsv":
        args.append("tsv")
    try:
        result = subprocess.run(args, input=png, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=45, check=True)
    except (subprocess.SubprocessError, OSError) as exc:
        raise ValueError("OCR could not read this image. Try a clear image or enter answers manually.") from exc
    return result.stdout.decode("utf-8", errors="replace")


def read_image_text(raw: bytes) -> str:
    with Image.open(io.BytesIO(raw)) as original:
        if original.width * original.height > 45_000_000:
            raise ValueError("Answer key image is too large.")
        original.load()
        img = ImageOps.exif_transpose(original).convert("RGB")
        if img.width < 1400:
            factor = min(2, 1400 / img.width)
            img = img.resize((round(img.width * factor), round(img.height * factor)), Image.Resampling.LANCZOS)
        # Preserve actual labels; light contrast correction only for OCR.
        img = ImageOps.autocontrast(ImageOps.grayscale(img))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
    return ocr_png(buf.getvalue())


def subject_heading(text: str) -> str | None:
    m = SUBJECT_HEADING.match(text)
    if not m:
        return None
    value = m.group(1).upper()
    return "MATHEMATICS" if value in ("MATH", "MATHS") else value


def _key_rows(text: str, initial_subject: str | None = None) -> tuple[list[dict], list[str]]:
    """Conservative numbered pair parsing; ambiguous/conflicting entries are not guessed."""
    rows: dict[tuple[str | None, str], set[str]] = defaultdict(set)
    subject = initial_subject
    # Whitespace pairs, separated pairs and parenthesized option formats.
    pair = re.compile(
        r"(?<![\w.])(?:Q\s*0*)?(\d{1,4})\s*(?:[.):=|\-–]\s*|\s+)"
        r"(?:\(\s*)?([A-E](?:\s*[,/]\s*[A-E])*|[+-]?\d+(?:\.\d+)?)(?:\s*\))?(?=\s|[,;|]|$)", re.I)
    lines = [x.strip() for x in text.splitlines() if x.strip()]
    for idx, line in enumerate(lines):
        if subject_heading(line):
            subject = subject_heading(line)
            continue
        if KEY_HEADING.match(line):
            # Permit a title followed immediately by key pairs.
            line = re.sub(r"^.*?(?:key|answers?)\s*[:\-–]?\s*", "", line, count=1, flags=re.I)
        # Common answer table: numbers in a row, letters in the next row.
        nums = re.findall(r"\d+", line)
        if len(nums) >= 2 and re.fullmatch(r"[\d\s|,]+", line) and idx+1 < len(lines):
            labels = re.findall(r"[A-E]", lines[idx+1], re.I)
            if len(labels) == len(nums) and re.fullmatch(r"[A-Ea-e\s|,()]+", lines[idx+1]):
                for n, answer in zip(nums, labels):
                    rows[(subject, str(int(n)))].add(answer.upper())
                continue
        # A lone series of integers without explicit separators is ambiguous.
        if re.fullmatch(r"[\d\s|,]+", line) and len(nums) > 2:
            continue
        for m in pair.finditer(line):
            number = str(int(m.group(1)))
            answer = re.sub(r"\s+", "", m.group(2)).replace("/", ",").upper()
            rows[(subject, number)].add(answer)
    results = []
    warnings = []
    for (sub, number), answers in rows.items():
        if len(answers) == 1:
            results.append({"number": number, "subject": sub, "answer": next(iter(answers))})
        else:
            warnings.append(f"Conflicting answers for {sub or 'question'} {number}; enter the correct answer manually.")
    return results, warnings


def extract_key_rows(text: str) -> dict:
    rows, warnings = _key_rows(text)
    if not rows:
        warnings.append("No clear numbered answer pairs detected. Enter the answers manually using original question numbers.")
    return {"entries": rows, "warnings": warnings}


def _lines(page: fitz.Page) -> list[tuple[fitz.Rect, str]]:
    out = []
    # Coordinates in the visual rotation space (preview and crops use the same space).
    for block in page.get_text("dict")["blocks"]:
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            txt = "".join(span.get("text", "") for span in line.get("spans", [])).strip()
            if txt:
                out.append((fitz.Rect(line["bbox"]) * page.rotation_matrix, txt))
    return sorted(out, key=lambda v: (v[0].y0, v[0].x0))


def _key_lines(lines: list[tuple[fitz.Rect, str]]) -> list[str]:
    rows: list[list[tuple[fitz.Rect, str]]] = []
    for r, txt in lines:
        cy = (r.y0 + r.y1) / 2
        last_center = (rows[-1][0][0].y0 + rows[-1][0][0].y1) / 2 if rows else -1000
        if rows and abs(cy - last_center) <= max(3, r.height * .35):
            rows[-1].append((r, txt))
        else:
            rows.append([(r, txt)])
    return [" ".join(t for _, t in sorted(row, key=lambda a: a[0].x0)) for row in rows]


def _ocr_lines(page: fitz.Page) -> list[tuple[fitz.Rect, str]]:
    zoom = min(200 / 72, 2600 / max(page.rect.width, page.rect.height))
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    tsv = ocr_png(pix.tobytes("png"), "tsv", 3)
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for row in csv.DictReader(io.StringIO(tsv), delimiter="\t"):
        if row.get("level") == "5" and row.get("text", "").strip():
            groups[tuple(row[k] for k in ("block_num", "par_num", "line_num"))].append(row)
    results = []
    for words in groups.values():
        x0 = min(int(w["left"]) for w in words)
        y0 = min(int(w["top"]) for w in words)
        x1 = max(int(w["left"])+int(w["width"]) for w in words)
        y1 = max(int(w["top"])+int(w["height"]) for w in words)
        rect = fitz.Rect(x0*page.rect.width/pix.width, y0*page.rect.height/pix.height,
                         x1*page.rect.width/pix.width, y1*page.rect.height/pix.height)
        results.append((rect, " ".join(w["text"] for w in words)))
    return sorted(results, key=lambda v: (v[0].y0, v[0].x0))


def _printed_options(text: str) -> list[str]:
    # Statement labels (A), (B), ... can precede numbered response options.
    # Prefer a complete response-label sequence occurring last.
    labels = [
        (m.start(), m.group(1).upper() if m.group(1) else m.group(2).upper())
        for m in re.finditer(r"\(([A-H1-8])\)|(?<!\w)([A-H])[.)]\s", text, re.I)
    ]
    sequences = []
    for alphabet in ("12345678", "ABCDEFGH"):
        positions = {label: pos for pos, label in labels if label in alphabet}
        if all(label in positions for label in alphabet[:3]):
            length = 3
            while length < len(alphabet) and alphabet[length] in positions:
                length += 1
            # Use the position of the first option, not the last statement label
            # repeated inside a combination option.
            first = next(pos for pos, label in labels if label == alphabet[0])
            sequences.append((first, list(alphabet[:length])))
    return max(sequences, default=(-1, []), key=lambda item: item[0])[1]


def _guess_options(text: str, qtype: str) -> list[str]:
    if qtype in ("NUMERICAL", "INTEGER"):
        return []
    return _printed_options(text) or ["A", "B", "C", "D"]


def _heading(text: str) -> bool:
    return bool(subject_heading(text) or (
        len(text) < 80 and not QUESTION_RE.match(text)
        and (NUMERIC_TYPE.search(text) or MULTI_TYPE.search(text)
             or re.search(r"\bsingle\s+correct\b", text, re.I))
    ))


def _columns(anchors, lines, width):
    """Select aligned question margins rather than equation fragments."""
    groups = []
    tolerance = max(5, min(10, width*.015))
    for anchor in sorted(anchors, key=lambda a: a[0].x0):
        if groups and anchor[0].x0 - groups[-1][0][0].x0 <= tolerance:
            groups[-1].append(anchor)
        else:
            groups.append([anchor])
    if not groups:
        return []
    first = groups[0]
    left_x = first[0][0].x0
    for other in groups[1:]:
        right_x = other[0][0].x0
        if right_x-left_x < width*.27:
            continue
        # A true second column has a gutter; wide question text spanning
        # its putative start is evidence of a single-column page.
        crossing = any(left_x <= r.x0 < right_x-12 and r.x1 > right_x+10
                       and len(t) > 15 for r,t in lines)
        if not crossing:
            return [first, other]
    return [first]


def _question_top(rect, lines, left, right):
    # Raised exponents/fractions can start above the printed number.
    tops = [r.y0 for r,t in lines
            if left <= r.x0 < right and rect.y0-8 <= r.y0 < rect.y0
            and r.y1 >= rect.y0+4]
    return max(0, min([rect.y0, *tops])-1.5)


def inspect_pdf(doc: fitz.Document, default_subject: str) -> dict:
    candidates: list[dict] = []
    warnings: list[str] = []
    key_parts: list[str] = []
    subject = default_subject
    question_type = "SINGLE_CORRECT"
    key_mode = False
    saw_scanned = False
    ocr_failed = False
    ocr_count = 0
    ocr_limited = False
    for page_index, page in enumerate(doc):
        lines = _lines(page)
        if not lines or (len(" ".join(t for _, t in lines)) < 30 and bool(page.get_image_info())):
            saw_scanned = True
            if tesseract_command() and ocr_count < 25:
                ocr_count += 1
                try:
                    lines = _ocr_lines(page)
                except ValueError:
                    ocr_failed = True
            elif tesseract_command():
                ocr_limited = True
        if not lines:
            continue
        width, height = page.rect.width, page.rect.height
        key_index = next((i for i, (_, t) in enumerate(lines) if KEY_HEADING.match(t)), None)
        footer = [r.y0-1 for r,t in lines if r.y0 > height*.85 and re.fullmatch(r"\d+\s*\|\s*P\s*a\s*g\s*e",t,re.I)]
        # Exclude the footer's horizontal rule as well as its page number.
        if footer:
            footer.extend(d["rect"].y0-.5 for d in page.get_drawings()
                          if d["rect"].width > width*.65 and d["rect"].height < 2
                          and min(footer)-5 <= d["rect"].y0 <= min(footer)+2)
        cutoff = min([height-3, *footer])
        if key_mode:
            key_parts.extend(_key_lines(lines))
            continue
        if key_index is not None:
            cutoff = min(cutoff, lines[key_index][0].y0)
            key_parts.extend(_key_lines(lines[key_index:]))
            key_mode = True
        lines_before = [(r,t) for r,t in lines if r.y0 < cutoff - 0.2]
        anchors = []
        current_subject, current_type = subject, question_type
        for rect, txt in lines_before:
            heading = subject_heading(txt)
            if heading:
                current_subject, current_type = heading, "SINGLE_CORRECT"
                continue
            # Section instructions only, not a question statement.
            if len(txt) < 110 and not QUESTION_RE.match(txt):
                if NUMERIC_TYPE.search(txt):
                    current_type = "INTEGER" if "integer" in txt.lower() else "NUMERICAL"
                elif MULTI_TYPE.search(txt):
                    current_type = "MULTIPLE_CORRECT"
                elif re.search(r"\bsingle\s+correct\b", txt, re.I):
                    current_type = "SINGLE_CORRECT"
            match = QUESTION_RE.match(txt) or QUESTION_EXPLICIT.match(txt)
            if not match:
                continue
            if not (match.group(2) or "").strip() and not any(0 <= following.y0 - rect.y0 <= 28 and following.x0 >= rect.x0 and following_text != txt and not QUESTION_RE.match(following_text) for following, following_text in lines_before):
                continue
            # Isolated numeric answer options are normally indented and parenthesized.
            anchors.append((rect, str(int(match.group(1))), current_subject, current_type))
        subject, question_type = current_subject, current_type
        columns = _columns(anchors, lines_before, width)
        for col_index, col in enumerate(columns):
            col.sort(key=lambda a: a[0].y0)
            left = max(0, min(a[0].x0 for a in col)-6)
            right = width-3 if col_index == len(columns)-1 else min(a[0].x0 for a in columns[col_index+1])-7
            tops = [_question_top(a[0], lines_before, left, right) for a in col]
            # A page may begin with the previous question's remaining options.
            # Only join when the preceding question has no complete option set
            # and the prefix looks like continuing text/options, not a heading.
            if col_index == 0 and candidates:
                prev = candidates[-1]
                prefix = [(r,t) for r,t in lines_before if left <= r.x0 < right and r.y1 <= tops[0]+.5 and not _heading(t)]
                prefix_text = "\n".join(t for r,t in prefix)
                continuation = bool(re.search(r"\([A-H1-8]\)", prefix_text)) or (
                    len(prefix_text) > 45 and len(prefix) >= 2)
                if (prev["regions"][-1]["page"] == page_index-1
                    and len(_printed_options(prev["_text"])) < 4
                    and continuation and prefix
                    and prev["regions"][-1]["y1"] > .8):
                    prev["regions"].append({"page":page_index,"x0":left/width,
                        "y0":max(0,min(r.y0 for r,t in prefix)-2)/height,
                        "x1":right/width,"y1":tops[0]/height})
                    prev["_text"] += "\n" + prefix_text
            for i, (rect, number, sub, qtype) in enumerate(col):
                top = tops[i]
                next_top = tops[i+1] if i+1 < len(col) else cutoff
                headings = [r.y0-2 for r,t in lines_before if top+8 < r.y0 < next_top and left <= r.x0 < right and _heading(t)]
                bottom = min([next_top, *headings])
                if right-left < 10 or bottom-top < 6:
                    continue
                block_text = "\n".join(t for r,t in lines_before if top <= r.y0 < bottom and left <= r.x0 < right)
                candidates.append({
                    "number": number, "subject": sub, "type": qtype, "_text": block_text,
                    "regions": [{"page": page_index, "x0": left/width, "y0": top/height,
                                 "x1": right/width, "y1": bottom/height}],
                })
        # A page with no numbered starts can be a continuation of an unfinished
        # question, but never automatically append a separate answer-key page.
        if not columns and candidates and lines_before and key_index is None:
            prev = candidates[-1]
            prefix_text = "\n".join(t for r,t in lines_before)
            if (prev["regions"][-1]["page"] == page_index-1 and
                not _printed_options(prev["_text"]) and _printed_options(prefix_text)
                and len(prev["regions"]) < 6):
                prev["regions"].append({"page":page_index,"x0":prev["regions"][-1]["x0"],
                    "y0":max(0,min(r.y0 for r,t in lines_before)-2)/height,
                    "x1":prev["regions"][-1]["x1"],"y1":cutoff/height})
                prev["_text"] += "\n"+prefix_text
    for q in candidates:
        text = q.pop("_text")
        options = _printed_options(text)
        # A fill-in-the-blank question without printed choices is numerical.
        if not options and (re.search(r"_{2,}|\b(?:nearest integer|round off|integer value)\b", text, re.I)):
            q["type"] = "NUMERICAL"
        elif MULTI_TYPE.search(text):
            q["type"] = "MULTIPLE_CORRECT"
        q["options"] = _guess_options(text,q["type"])
    if saw_scanned:
        if not tesseract_command():
            warnings.append("Some pages are scanned. Install Tesseract for automatic detection, or draw the question boxes manually.")
        elif ocr_failed:
            warnings.append("OCR could not read some scanned pages. Draw those question boxes manually.")
        else:
            warnings.append("Scanned pages were processed with OCR; check question numbers and boundaries.")
    if ocr_limited:
        warnings.append("Automatic OCR is limited to 25 scanned pages per import. Crop remaining pages manually or split the PDF.")
    if not candidates:
        warnings.append("No numbered question starts were detected. Draw boxes manually on the PDF preview.")
    rows, key_warnings = _key_rows("\n".join(key_parts))
    warnings.extend(key_warnings)
    if key_parts and not rows:
        warnings.append("An answer key heading was detected, but the entries need manual review.")
    return {"questions": candidates, "entries": rows, "warnings": warnings, "pageCount": len(doc), "ocrAvailable": bool(tesseract_command())}


def render_crop(doc: fitz.Document, regions: list[dict], output: Path, dpi: int = 300) -> None:
    """Capture complete question regions incl. all options, combine continuations losslessly."""
    imgs = []
    for region in regions:
        page = doc[region["page"]]
        if page.rect.is_empty:
            raise ValueError("Invalid PDF page.")
        w, h = page.rect.width, page.rect.height
        rect = fitz.Rect(region["x0"]*w, region["y0"]*h, region["x1"]*w, region["y1"]*h)
        if rect.width < 4 or rect.height < 4:
            raise ValueError("Crop is too small.")
        zoom = min(dpi/72, 3600/max(rect.width, rect.height))
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=rect, alpha=False)
        image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        # Remove only blank outer rows, keeping the original width/scale and all ink.
        # This avoids rendering the last question as a mostly blank full page.
        mask = ImageChops.difference(image, Image.new("RGB", image.size, "white")).convert("L")
        bounds = mask.point(lambda value: 255 if value > 4 else 0).getbbox()
        if bounds:
            y0 = max(0, bounds[1]-18)
            y1 = min(image.height, bounds[3]+18)
            image = image.crop((0, y0, image.width, y1))
        imgs.append(image)
    if len(imgs) == 1:
        imgs[0].save(output, format="PNG")
    else:
        width = max(im.width for im in imgs)
        height = sum(im.height for im in imgs) + 12*(len(imgs)-1)
        if width*height > 45_000_000:
            raise ValueError("Combined question is too large. Use smaller crop regions.")
        combined = Image.new("RGB", (width, height), "white")
        y = 0
        for im in imgs:
            combined.paste(im, (0, y))
            y += im.height+12
        combined.save(output, format="PNG")
