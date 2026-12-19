from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.config import settings
from app.database import Base, engine
from app.routers import attempts, papers, tests, raw_imports


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Ensure local storage directories exist
    _ = settings.storage_root
    if settings.AUTO_CREATE_TABLES:
        Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="Abhyas API",
    description="FastAPI + PostgreSQL + PyMuPDF backend for the Abhyas JEE Examination Simulator.",
    version="1.0.0",
    lifespan=lifespan,
)

# Strictly allow configured origins from backend/.env (no wildcard)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
)

app.include_router(papers.router)
app.include_router(tests.router)
app.include_router(attempts.router)
app.include_router(raw_imports.router)


@app.get("/api/health", tags=["system"])
def health_check():
    return {
        "status": "ok",
        "service": "abhyas-backend",
        "defaultCandidate": settings.DEFAULT_CANDIDATE_NAME,
    }


@app.get("/api/media/{paper_id}/{filename}", tags=["media"])
def serve_question_image(paper_id: str, filename: str):
    """Safely serves extracted question diagram images with strict path confinement."""
    safe_paper = Path(paper_id).name
    safe_file = Path(filename).name
    if safe_paper != paper_id or safe_file != filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid media path.")

    images_root = (settings.storage_root / "images").resolve()
    target_path = (images_root / safe_paper / safe_file).resolve()
    if not target_path.is_relative_to(images_root) or not target_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")

    return FileResponse(target_path)
