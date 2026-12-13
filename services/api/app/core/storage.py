import boto3
from botocore.config import Config
from app.core.config import get_settings


def _build_s3_client():
    settings = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=settings.S3_ENDPOINT_URL or None,
        region_name=settings.S3_REGION,
        aws_access_key_id=settings.S3_ACCESS_KEY_ID or None,
        aws_secret_access_key=settings.S3_SECRET_ACCESS_KEY or None,
        config=Config(signature_version="s3v4"),
    )


def create_presigned_upload_url(object_key: str, content_type: str) -> dict[str, str | int]:
    settings = get_settings()
    if not settings.S3_ACCESS_KEY_ID or not settings.S3_SECRET_ACCESS_KEY:
        # Safe local metadata mode when credentials have not been injected yet
        return {
            "upload_url": f"/api/v1/media/mock-put/{object_key}",
            "object_key": object_key,
            "expires_in": settings.S3_PRESIGN_EXPIRY_SECONDS,
            "mode": "unconfigured_stub",
        }

    client = _build_s3_client()
    url = client.generate_presigned_url(
        "put_object",
        Params={
            "Bucket": settings.S3_BUCKET_NAME,
            "Key": object_key,
            "ContentType": content_type,
        },
        ExpiresIn=settings.S3_PRESIGN_EXPIRY_SECONDS,
    )
    return {
        "upload_url": url,
        "object_key": object_key,
        "expires_in": settings.S3_PRESIGN_EXPIRY_SECONDS,
        "mode": "s3_presigned",
    }


def create_presigned_download_url(object_key: str) -> str:
    settings = get_settings()
    if not settings.S3_ACCESS_KEY_ID or not settings.S3_SECRET_ACCESS_KEY:
        return f"/api/v1/media/objects/{object_key}"

    client = _build_s3_client()
    return client.generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.S3_BUCKET_NAME, "Key": object_key},
        ExpiresIn=settings.S3_PRESIGN_EXPIRY_SECONDS,
    )
