import io
import pytest
from PIL import Image, ImageDraw
from fastapi.testclient import TestClient
from backend.main import app

client = TestClient(app)

def create_sample_image_bytes():
    img = Image.new("RGB", (400, 300), color=(100, 150, 200))
    draw = ImageDraw.Draw(img)
    draw.ellipse([150, 80, 250, 220], fill=(255, 200, 150))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()

def test_hardware_endpoint():
    response = client.get("/api/v1/system/hardware")
    assert response.status_code == 200
    data = response.json()
    assert "available_devices" in data
    assert "active_device" in data
    assert data["npu_available"] is True

def test_remove_background_transparent():
    img_bytes = create_sample_image_bytes()
    response = client.post(
        "/api/v1/remove-bg",
        files={"file": ("test.png", img_bytes, "image/png")},
        data={"bg_mode": "transparent", "refine_edges": "true"}
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert "x-inference-device" in response.headers
    assert "x-inference-time-ms" in response.headers
    
    # Check that output is valid RGBA image
    res_img = Image.open(io.BytesIO(response.content))
    assert res_img.mode == "RGBA"
    assert res_img.size == (400, 300)

def test_history_pagination_and_sorting():
    # Test strict limit 20
    response = client.get("/api/v1/history?page=1&limit=20&sort_by=created_at&sort_order=DESC")
    assert response.status_code == 200
    data = response.json()
    assert data["limit"] == 20
    assert data["page"] == 1
    assert "items" in data
    assert len(data["items"]) >= 1

    # Test invalid limit defaults to 20
    response_invalid = client.get("/api/v1/history?page=1&limit=10")
    assert response_invalid.json()["limit"] == 20

    # Test allowed limit 50
    response_50 = client.get("/api/v1/history?page=1&limit=50")
    assert response_50.json()["limit"] == 50
