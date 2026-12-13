import uuid
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AuthenticatedActor, require_permission
from app.core.storage import create_presigned_download_url, create_presigned_upload_url
from app.modules.media.models import MediaAsset

router = APIRouter(prefix="/media", tags=["Media & Object Storage"])


class PresignRequest(BaseModel):
    entity_type: str = Field(pattern="^(farmer_photo|farmer_id|monitoring_photo|waybill_doc)$")
    entity_id: str
    filename: str
    content_type: str = "image/jpeg"
    byte_size: int = Field(ge=0, default=0)


class PresignResponse(BaseModel):
    media_id: str
    object_key: str
    upload_url: str
    expires_in: int
    mode: str


@router.post("/presign", response_model=PresignResponse)
def request_presigned_upload(
    payload: PresignRequest,
    actor: AuthenticatedActor = Depends(require_permission("media:write")),
    db: Session = Depends(get_db),
):
    media_id = str(uuid.uuid4())
    safe_name = payload.filename.replace("/", "_").replace("..", "_")
    object_key = f"{payload.entity_type}/{payload.entity_id}/{media_id}-{safe_name}"

    asset = MediaAsset(
        id=media_id,
        entity_type=payload.entity_type,
        entity_id=payload.entity_id,
        object_key=object_key,
        content_type=payload.content_type,
        byte_size=payload.byte_size,
        upload_status="PENDING",
        uploaded_by=actor.user_id,
    )
    db.add(asset)
    db.commit()

    signed = create_presigned_upload_url(object_key, payload.content_type)
    return PresignResponse(
        media_id=media_id,
        object_key=object_key,
        upload_url=str(signed["upload_url"]),
        expires_in=int(signed["expires_in"]),
        mode=str(signed["mode"]),
    )


@router.post("/{media_id}/confirm")
def confirm_media_upload(
    media_id: str,
    _actor: AuthenticatedActor = Depends(require_permission("media:write")),
    db: Session = Depends(get_db),
):
    asset = db.query(MediaAsset).filter(MediaAsset.id == media_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Media asset not found.")
    asset.upload_status = "CONFIRMED"
    db.commit()
    return {
        "media_id": asset.id,
        "object_key": asset.object_key,
        "download_url": create_presigned_download_url(asset.object_key),
    }


@router.get("/{media_id}/url")
def get_signed_download_url(
    media_id: str,
    _actor: AuthenticatedActor = Depends(require_permission("farmers:read", "monitoring:read")),
    db: Session = Depends(get_db),
):
    asset = db.query(MediaAsset).filter(MediaAsset.id == media_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Media asset not found.")
    return {
        "media_id": asset.id,
        "download_url": create_presigned_download_url(asset.object_key),
    }
