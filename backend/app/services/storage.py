"""Persistent paper assets; local files remain the development default."""
from functools import lru_cache
from pathlib import Path
import mimetypes
import logging
from app.config import settings

@lru_cache(maxsize=1)
def client():
    import boto3
    from botocore.config import Config
    return boto3.client('s3', endpoint_url=settings.AWS_ENDPOINT_URL_S3,
        aws_access_key_id=settings.AWS_ACCESS_KEY_ID, aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
        region_name=settings.AWS_REGION, config=Config(signature_version='s3v4', s3={'addressing_style':'path'}))

def cloud():
    return settings.STORAGE_PROVIDER == 's3'

def key(path):
    return Path(path).resolve().relative_to(settings.storage_root.resolve()).as_posix()

def publish(paper_id, pdf=None):
    if not cloud(): return
    paths = list((settings.storage_root/'images'/paper_id).glob('*'))
    if pdf: paths.append(settings.storage_root/pdf)
    for path in paths:
        if path.is_file():
            client().upload_file(str(path), settings.S3_BUCKET_NAME, key(path), ExtraArgs={'ContentType':mimetypes.guess_type(path.name)[0] or 'application/octet-stream'})

def read(relative):
    path = (settings.storage_root/relative).resolve()
    key(path)
    if not cloud(): return path.read_bytes()
    from botocore.exceptions import ClientError
    try:
        result = client().get_object(Bucket=settings.S3_BUCKET_NAME, Key=key(path))
        with result['Body'] as body: return body.read()
    except ClientError as exc:
        if exc.response['Error']['Code'] in ('NoSuchKey','404','NotFound'): raise FileNotFoundError(relative) from exc
        raise

def remove(paper_id, pdf=None):
    if not cloud(): return
    try:
        c = client(); bucket = settings.S3_BUCKET_NAME
        for page in c.get_paginator('list_objects_v2').paginate(Bucket=bucket, Prefix=f'images/{paper_id}/'):
            for obj in page.get('Contents', []): c.delete_object(Bucket=bucket, Key=obj['Key'])
        if pdf: c.delete_object(Bucket=bucket, Key=key(settings.storage_root/pdf))
    except Exception:
        logging.exception('Cloud asset cleanup failed for %s', paper_id)
