"""
FastAPI Application for Local Remove.bg Engine.
"""
import io
import os
import uuid
from typing import Optional, List
from fastapi import FastAPI, UploadFile, File, Form, Query, HTTPException
from fastapi.responses import Response, FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image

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

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Inference-Device", "X-Inference-Time-Ms", "X-Total-Process-Time-Ms"]
)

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
        content = await file.read()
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
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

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

@app.delete("/api/v1/history")
def clear_history():
    count = clear_all_history()
    return {"status": "success", "deleted_count": count}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host="127.0.0.1", port=7860, reload=False)
