"""
FastAPI Application for Local Remove.bg Engine.
"""
import hmac
import io
import ipaddress
import os
import socket
import uuid
from typing import Optional
from urllib.parse import urlparse
from fastapi import FastAPI, UploadFile, File, Form, Query, HTTPException
from fastapi.responses import Response, FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image

import httpx
from backend.engine.npu_engine import get_engine
from backend.database import (
    init_db,
    insert_history_record,
    get_history_paginated,
    delete_history_record,
    clear_all_history
)

# Base directories
BASE_DIR = os.path.dirname(os.path.dirname(__file__))
STORAGE_DIR = os.path.join(BASE_DIR, "storage")
OUTPUTS_DIR = os.path.join(STORAGE_DIR, "outputs")
THUMBS_DIR = os.path.join(STORAGE_DIR, "thumbs")

os.makedirs(OUTPUTS_DIR, exist_ok=True)
os.makedirs(THUMBS_DIR, exist_ok=True)

app = FastAPI(
    title="Local Remove.bg (Intel NPU Accelerated)",
    description="High-performance background removal running offline on Intel AI Boost NPU.",
    version="1.0.0"
)

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
MAX_FETCH_BYTES = 15 * 1024 * 1024
ALLOWED_IMAGE_MIMES = {"image/png", "image/jpeg", "image/webp"}

# CORS configuration — restrict to known local origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:7860",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Inference-Device", "X-Inference-Time-Ms", "X-Total-Process-Time-Ms"]
)


def _read_expected_password() -> str:
    val = os.environ.get("APP_ACCESS_PASSWORD", "").strip()
    if val:
        return val
    env_path = os.path.join(BASE_DIR, ".env")
    if os.path.isfile(env_path):
        try:
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line.startswith("APP_ACCESS_PASSWORD="):
                        return line.split("=", 1)[1].strip().strip("\"'")
        except OSError:
            pass
    return "123456"


def _validate_public_http_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Only valid http/https URLs are allowed")
    try:
        infos = socket.getaddrinfo(parsed.hostname, None)
    except socket.gaierror as err:
        raise HTTPException(status_code=400, detail="Could not resolve hostname") from err
    for info in infos:
        ip_str = info[4][0]
        ip_obj = ipaddress.ip_address(ip_str)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        ):
            raise HTTPException(status_code=403, detail="Access to private or local addresses is blocked")

# Mount static files for generated outputs and thumbnails
app.mount("/uploads/outputs", StaticFiles(directory=OUTPUTS_DIR), name="outputs")
app.mount("/uploads/thumbs", StaticFiles(directory=THUMBS_DIR), name="thumbs")

@app.on_event("startup")
def on_startup():
    init_db()
    # Initialize engine singleton
    get_engine()

@app.get("/api/v1/system/hardware")
def get_hardware_status():
    engine = get_engine()
    return engine.get_hardware_info()

@app.post("/api/v1/auth/login")
async def login_endpoint(payload: dict):
    password = str(payload.get("password", "")).strip()
    if not password:
        raise HTTPException(status_code=400, detail="Password is required")
    expected = _read_expected_password()
    if not hmac.compare_digest(password.encode("utf-8"), expected.encode("utf-8")):
        raise HTTPException(status_code=401, detail="Invalid access password")
    return {"ok": True}

@app.post("/api/v1/remove-bg")
async def remove_background_endpoint(
    file: UploadFile = File(...),
    device: Optional[str] = Form(None),
    refine_edges: bool = Form(True),
    mask_threshold: float = Form(0.5),
    bg_mode: str = Form("transparent"),
    bg_color: Optional[str] = Form(None),
    blur_radius: int = Form(15),
    output_format: str = Form("png"),
    custom_bg: Optional[UploadFile] = File(None)
):
    """
    Remove background for a single uploaded image.
    """
    try:
        if file.content_type and file.content_type not in ALLOWED_IMAGE_MIMES:
            raise HTTPException(status_code=400, detail="Unsupported image type (PNG, JPG, WEBP only)")
        content = await file.read()
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Image exceeds 20 MB limit")
        image = Image.open(io.BytesIO(content))
        orig_w, orig_h = image.size
        orig_bytes = len(content)

        custom_bg_img = None
        if custom_bg and bg_mode == "image":
            bg_bytes = await custom_bg.read()
            custom_bg_img = Image.open(io.BytesIO(bg_bytes))

        engine = get_engine()
        result_img, infer_ms, total_ms, dev_used = engine.remove_background(
            image=image,
            device_override=device,
            refine_edges=refine_edges,
            mask_threshold=mask_threshold,
            bg_mode=bg_mode,
            bg_color=bg_color,
            custom_bg_image=custom_bg_img,
            blur_radius=blur_radius
        )

        # Save to disk for persistence and history
        file_id = str(uuid.uuid4())
        ext = "png" if output_format.lower() == "png" else "webp"
        mime = f"image/{ext}"
        out_filename = f"{file_id}.{ext}"
        out_path = os.path.join(OUTPUTS_DIR, out_filename)
        thumb_filename = f"thumb_{file_id}.webp"
        thumb_path = os.path.join(THUMBS_DIR, thumb_filename)

        if ext == "png":
            result_img.save(out_path, format="PNG", optimize=True)
        else:
            result_img.save(out_path, format="WEBP", quality=90)

        # Create thumbnail (max 200x200)
        thumb_img = result_img.copy()
        thumb_img.thumbnail((200, 200), Image.Resampling.LANCZOS)
        thumb_img.save(thumb_path, format="WEBP", quality=80)

        # Record to SQLite database
        insert_history_record(
            original_filename=file.filename or "image.png",
            original_filesize_bytes=orig_bytes,
            image_width=orig_w,
            image_height=orig_h,
            model_used="rmbg-1.4",
            device_used=dev_used,
            inference_time_ms=infer_ms,
            total_time_ms=total_ms,
            bg_mode=bg_mode,
            output_filepath=f"/uploads/outputs/{out_filename}",
            thumbnail_filepath=f"/uploads/thumbs/{thumb_filename}"
        )

        # Read back for response stream
        with open(out_path, "rb") as f:
            resp_bytes = f.read()

        return Response(
            content=resp_bytes,
            media_type=mime,
            headers={
                "X-Inference-Device": dev_used,
                "X-Inference-Time-Ms": f"{infer_ms:.1f}",
                "X-Total-Process-Time-Ms": f"{total_ms:.1f}",
                "X-File-Id": file_id,
                "X-Output-Url": f"/uploads/outputs/{out_filename}",
                "X-Thumb-Url": f"/uploads/thumbs/{thumb_filename}"
            }
        )
    except HTTPException:
        raise
    except Exception as e:
        print(f"[remove-bg] processing error: {e}")
        raise HTTPException(status_code=500, detail="Failed to process image")

@app.get("/api/v1/history")
def get_history(
    page: int = Query(1, ge=1),
    limit: int = Query(20, description="Allowed limits: 20 or 50"),
    sort_by: str = Query("created_at"),
    sort_order: str = Query("DESC")
):
    return get_history_paginated(page=page, limit=limit, sort_by=sort_by, sort_order=sort_order)

@app.delete("/api/v1/history/{record_id}")
def delete_history_item(record_id: str):
    success = delete_history_record(record_id)
    if not success:
        raise HTTPException(status_code=404, detail="Record not found")
    return {"status": "success", "deleted_id": record_id}

@app.post("/api/v1/fetch-image-url")
async def fetch_image_from_url(payload: dict):
    """
    Fetch an image from an external URL and return it with appropriate content-type.
    Avoids browser CORS restrictions when fetching Google Images or supplier catalog photos.
    """
    url = str(payload.get("url", "")).strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")
    _validate_public_http_url(url)

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }
    try:
        async with httpx.AsyncClient(headers=headers, follow_redirects=False, timeout=15.0) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                raise HTTPException(status_code=400, detail=f"Failed to fetch image: HTTP {resp.status_code}")
            if len(resp.content) > MAX_FETCH_BYTES:
                raise HTTPException(status_code=413, detail="Remote image exceeds 15 MB limit")

            content_type = resp.headers.get("content-type", "")
            if not content_type.startswith("image/"):
                raise HTTPException(status_code=400, detail="Remote URL did not return an image")

            return Response(content=resp.content, media_type=content_type.split(";")[0].strip())
    except HTTPException:
        raise
    except Exception as e:
        print(f"[fetch-image-url] error: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch remote image")

@app.delete("/api/v1/history")
def clear_history():
    count = clear_all_history()
    return {"status": "success", "deleted_count": count}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host="127.0.0.1", port=7860, reload=False)
