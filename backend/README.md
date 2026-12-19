# Abhyas backend

See ../README.md for setup and smoke testing. Run `python run.py` from this directory after configuring backend/.env and installing requirements.txt.

FastAPI + SQLAlchemy + PostgreSQL + PyMuPDF. Tables are created on first startup when AUTO_CREATE_TABLES=true. Uploads and image crops reside in UPLOAD_DIR; keep it persistent. The frontend must use the correct VITE_API_BASE_URL and CORS_ORIGINS must include the frontend origin. Interactive API documentation is available at /docs.
