"""
SQLite Database module for Local Remove.bg History & Audit Records.
"""
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import List, Dict, Any, Tuple, Optional

DB_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
DB_PATH = os.path.join(DB_DIR, "app_history.db")

def get_connection():
    os.makedirs(DB_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS processing_history (
            id TEXT PRIMARY KEY,
            original_filename TEXT NOT NULL,
            original_filesize_bytes INTEGER NOT NULL,
            image_width INTEGER NOT NULL,
            image_height INTEGER NOT NULL,
            model_used TEXT NOT NULL,
            device_used TEXT NOT NULL,
            inference_time_ms REAL NOT NULL,
            total_time_ms REAL NOT NULL,
            bg_mode TEXT NOT NULL DEFAULT 'transparent',
            output_filepath TEXT NOT NULL,
            thumbnail_filepath TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """)
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_history_created_at ON processing_history(created_at DESC)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_history_device ON processing_history(device_used)")
        conn.commit()

def insert_history_record(
    original_filename: str,
    original_filesize_bytes: int,
    image_width: int,
    image_height: int,
    model_used: str,
    device_used: str,
    inference_time_ms: float,
    total_time_ms: float,
    bg_mode: str,
    output_filepath: str,
    thumbnail_filepath: str
) -> Dict[str, Any]:
    record_id = str(uuid.uuid4())
    created_at = datetime.now(timezone.utc).isoformat()
    
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("""
        INSERT INTO processing_history (
            id, original_filename, original_filesize_bytes, image_width, image_height,
            model_used, device_used, inference_time_ms, total_time_ms, bg_mode,
            output_filepath, thumbnail_filepath, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            record_id, original_filename, original_filesize_bytes, image_width, image_height,
            model_used, device_used, inference_time_ms, total_time_ms, bg_mode,
            output_filepath, thumbnail_filepath, created_at
        ))
        conn.commit()
    
    return {
        "id": record_id,
        "original_filename": original_filename,
        "original_filesize_bytes": original_filesize_bytes,
        "image_width": image_width,
        "image_height": image_height,
        "model_used": model_used,
        "device_used": device_used,
        "inference_time_ms": inference_time_ms,
        "total_time_ms": total_time_ms,
        "bg_mode": bg_mode,
        "output_filepath": output_filepath,
        "thumbnail_filepath": thumbnail_filepath,
        "created_at": created_at
    }

ALLOWED_SORT_COLUMNS = {
    "created_at": "created_at",
    "original_filename": "original_filename",
    "image_width": "image_width",
    "device_used": "device_used",
    "inference_time_ms": "inference_time_ms",
    "total_time_ms": "total_time_ms",
    "original_filesize_bytes": "original_filesize_bytes"
}

def get_history_paginated(
    page: int = 1,
    limit: int = 20,
    sort_by: str = "created_at",
    sort_order: str = "DESC"
) -> Dict[str, Any]:
    # Enforce strictly 20 or 50 as per CLAUDE.md guidelines
    if limit not in (20, 50):
        limit = 20
    if page < 1:
        page = 1
        
    column = ALLOWED_SORT_COLUMNS.get(sort_by, "created_at")
    direction = "ASC" if sort_order.upper() == "ASC" else "DESC"
    offset = (page - 1) * limit

    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) as total FROM processing_history")
        total_items = cursor.fetchone()["total"]
        
        query = f"""
        SELECT * FROM processing_history
        ORDER BY {column} {direction}
        LIMIT ? OFFSET ?
        """
        cursor.execute(query, (limit, offset))
        rows = cursor.fetchall()
        
        items = [dict(row) for row in rows]
        total_pages = (total_items + limit - 1) // limit if total_items > 0 else 1

        return {
            "items": items,
            "total_items": total_items,
            "page": page,
            "limit": limit,
            "total_pages": total_pages,
            "sort_by": column,
            "sort_order": direction
        }

def delete_history_record(record_id: str) -> bool:
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM processing_history WHERE id = ?", (record_id,))
        conn.commit()
        return cursor.rowcount > 0

def clear_all_history() -> int:
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM processing_history")
        deleted = cursor.rowcount
        conn.commit()
        return deleted

init_db()
