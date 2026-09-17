"""
Script to download RMBG-1.4 ONNX model and convert/optimize it for Intel NPU using OpenVINO.
"""
import os
import sys
import urllib.request
import openvino as ov

MODEL_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "models")
ONNX_URL = "https://huggingface.co/briaai/RMBG-1.4/resolve/main/onnx/model.onnx"
ONNX_PATH = os.path.join(MODEL_DIR, "rmbg-1.4.onnx")
IR_DIR = os.path.join(MODEL_DIR, "rmbg-1.4-openvino-fp16")
CACHE_DIR = os.path.join(MODEL_DIR, "model_cache")

def download_file(url: str, dest: str):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and os.path.getsize(dest) > 100_000_000:
        print(f"[Model Loader] Found existing ONNX model: {dest} ({os.path.getsize(dest)} bytes)")
        return
    
    print(f"[Model Loader] Downloading RMBG-1.4 ONNX from {url}...")
    def reporthook(blocknum, blocksize, totalsize):
        readsofar = blocknum * blocksize
        if totalsize > 0:
            percent = readsofar * 1e2 / totalsize
            s = f"\r[Download Progress] {percent:5.1f}% ({readsofar / (1024*1024):.1f} MB / {totalsize / (1024*1024):.1f} MB)"
            sys.stderr.write(s)
            if readsofar >= totalsize:
                sys.stderr.write("\n")
    
    urllib.request.urlretrieve(url, dest, reporthook=reporthook)
    print(f"[Model Loader] Download completed: {dest}")

def convert_to_openvino_fp16():
    xml_path = os.path.join(IR_DIR, "rmbg-1.4.xml")
    if os.path.exists(xml_path):
        print(f"[Model Converter] Found OpenVINO FP16 model: {xml_path}")
        return xml_path
    
    print(f"[Model Converter] Converting ONNX model to OpenVINO FP16 static shape [1, 3, 1024, 1024]...")
    os.makedirs(IR_DIR, exist_ok=True)
    
    core = ov.Core()
    # Read and reshape to static shape [1, 3, 1024, 1024] for NPU compatibility
    model = core.read_model(ONNX_PATH)
    model.reshape({"input": [1, 3, 1024, 1024]})
    
    # Save as OpenVINO IR in FP16 precision
    ov.save_model(model, xml_path, compress_to_fp16=True)
    print(f"[Model Converter] Model saved successfully: {xml_path}")
    return xml_path

def test_npu_compile(xml_path: str):
    core = ov.Core()
    os.makedirs(CACHE_DIR, exist_ok=True)
    core.set_property({"CACHE_DIR": CACHE_DIR})
    
    devices = core.available_devices
    print(f"[OpenVINO Test] Available devices: {devices}")
    
    target_device = "NPU" if "NPU" in devices else ("GPU" if "GPU" in devices else "CPU")
    print(f"[OpenVINO Test] Attempting to compile model on target device: {target_device}...")
    
    try:
        model = core.read_model(xml_path)
        compiled = core.compile_model(model, target_device)
        print(f"[OpenVINO Test] SUCCESS! Model successfully compiled on {target_device}!")
        return True
    except Exception as e:
        print(f"[OpenVINO Test] Error compiling on {target_device}: {e}")
        if target_device != "CPU":
            print("[OpenVINO Test] Testing fallback to CPU...")
            compiled = core.compile_model(model, "CPU")
            print("[OpenVINO Test] Successfully compiled on CPU fallback.")
        return False

if __name__ == "__main__":
    download_file(ONNX_URL, ONNX_PATH)
    xml_path = convert_to_openvino_fp16()
    test_npu_compile(xml_path)
