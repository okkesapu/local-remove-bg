"""
OpenVINO Intel NPU Background Removal Engine.
Optimized for Intel Core Ultra 7 155H with Intel(R) AI Boost (Meteor Lake NPU).
"""
import os
import time
import cv2
import numpy as np
import openvino as ov
from PIL import Image, ImageFilter
from typing import Tuple, Dict, Any, Optional

MODELS_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "models")
IR_DIR = os.path.join(MODELS_DIR, "rmbg-1.4-openvino-fp16")
IR_XML = os.path.join(IR_DIR, "rmbg-1.4.xml")
CACHE_DIR = os.path.join(MODELS_DIR, "model_cache")

class NPURemoveBgEngine:
    _instance = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super(NPURemoveBgEngine, cls).__new__(cls)
            cls._instance._initialized = False
        return cls._instance

    def __init__(self):
        if self._initialized:
            return
        
        self.core = ov.Core()
        os.makedirs(CACHE_DIR, exist_ok=True)
        self.core.set_property({"CACHE_DIR": CACHE_DIR})
        
        self.available_devices = self.core.available_devices
        self.preferred_device = self._determine_preferred_device()
        self.active_device = self.preferred_device
        self.compiled_model = None
        self.input_layer = None
        self.output_layer = None
        self.model_shape = (1, 3, 1024, 1024)
        
        self._load_model()
        self._initialized = True

    def _determine_preferred_device(self) -> str:
        if "NPU" in self.available_devices:
            return "NPU"
        elif "GPU" in self.available_devices:
            return "GPU"
        return "CPU"

    def get_hardware_info(self) -> Dict[str, Any]:
        info = {
            "available_devices": self.available_devices,
            "active_device": self.active_device,
            "preferred_device": self.preferred_device,
            "npu_available": "NPU" in self.available_devices,
            "device_names": {}
        }
        for dev in self.available_devices:
            try:
                info["device_names"][dev] = self.core.get_property(dev, "FULL_DEVICE_NAME")
            except Exception:
                info["device_names"][dev] = dev
        return info

    def _load_model(self, target_device: Optional[str] = None):
        device = target_device or self.preferred_device
        if not os.path.exists(IR_XML):
            raise FileNotFoundError(f"Model file not found at {IR_XML}. Please run download_model.py first.")
        
        print(f"[NPU Engine] Loading model into OpenVINO Core for device: {device}...")
        try:
            model = self.core.read_model(IR_XML)
            self.compiled_model = self.core.compile_model(model, device)
            self.active_device = device
            print(f"[NPU Engine] Model successfully compiled and loaded on {device}!")
        except Exception as e:
            print(f"[NPU Engine] Failed to compile on {device}: {e}. Falling back...")
            # Fallback cascade: NPU -> GPU -> CPU
            fallback_devices = [d for d in ["GPU", "CPU"] if d in self.available_devices and d != device]
            loaded = False
            for fb_dev in fallback_devices:
                try:
                    print(f"[NPU Engine] Attempting fallback to {fb_dev}...")
                    model = self.core.read_model(IR_XML)
                    self.compiled_model = self.core.compile_model(model, fb_dev)
                    self.active_device = fb_dev
                    print(f"[NPU Engine] Model loaded on fallback device: {fb_dev}")
                    loaded = True
                    break
                except Exception as fb_err:
                    print(f"[NPU Engine] Fallback to {fb_dev} failed: {fb_err}")
            
            if not loaded:
                raise RuntimeError("Could not compile OpenVINO model on any available device.")

        self.input_layer = self.compiled_model.input(0)
        self.output_layer = self.compiled_model.output(0)

    def preprocess(self, pil_image: Image.Image) -> Tuple[np.ndarray, Tuple[int, int], Tuple[int, int, int, int]]:
        """
        Letterbox image to static 1024x1024 with symmetric padding for NPU tensor consistency.
        """
        orig_w, orig_h = pil_image.size
        target_size = 1024

        # Calculate scale and padding
        scale = min(target_size / orig_w, target_size / orig_h)
        new_w = int(orig_w * scale)
        new_h = int(orig_h * scale)

        resized_img = pil_image.resize((new_w, new_h), Image.Resampling.BILINEAR)

        # Create padded canvas
        pad_w = (target_size - new_w) // 2
        pad_h = (target_size - new_h) // 2
        
        canvas = Image.new("RGB", (target_size, target_size), (128, 128, 128))
        canvas.paste(resized_img, (pad_w, pad_h))

        # Convert to numpy array and normalize
        np_img = np.array(canvas, dtype=np.float32) / 255.0
        # RMBG-1.4 standard normalization: (x - 0.5) / 0.5
        np_img = (np_img - 0.5) / 0.5

        # Transpose HWC -> CHW -> NCHW
        tensor = np.transpose(np_img, (2, 0, 1))
        tensor = np.expand_dims(tensor, axis=0)

        padding_info = (pad_w, pad_h, new_w, new_h)
        return tensor, (orig_w, orig_h), padding_info

    def postprocess(
        self,
        raw_output: np.ndarray,
        orig_size: Tuple[int, int],
        padding_info: Tuple[int, int, int, int],
        refine_edges: bool = True,
        mask_threshold: float = 0.5
    ) -> np.ndarray:
        """
        Unpad mask and apply bilateral alpha feathering for high-fidelity hair/boundary edges.
        Includes adaptive threshold scaling for cluttered / heterogeneous backgrounds.
        """
        orig_w, orig_h = orig_size
        pad_w, pad_h, new_w, new_h = padding_info

        # Extract 2D mask array (1024x1024)
        mask = raw_output[0, 0]

        # Apply min-max normalization
        min_val = mask.min()
        max_val = mask.max()
        if max_val - min_val > 1e-6:
            mask = (mask - min_val) / (max_val - min_val)
        else:
            mask = np.zeros_like(mask)

        # Crop out padding
        cropped_mask = mask[pad_h:pad_h + new_h, pad_w:pad_w + new_w]

        # Adaptive thresholding for heterogeneous / noisy backgrounds:
        # If threshold > 0.5 (aggressive mode), push ambiguous grey/background textures down to 0
        if abs(mask_threshold - 0.5) > 0.02:
            shift = 0.5 - mask_threshold
            shifted = np.clip(cropped_mask + shift, 0.0, 1.0)
            # S-curve contrast enhancement centered at threshold
            cropped_mask = np.where(shifted < 0.5, 2.0 * (shifted ** 2), 1.0 - 2.0 * ((1.0 - shifted) ** 2))
            cropped_mask = np.clip(cropped_mask, 0.0, 1.0)

        # Resize back to original dimensions
        resized_mask = cv2.resize(cropped_mask, (orig_w, orig_h), interpolation=cv2.INTER_LINEAR)

        # Edge refinement via guided/bilateral filter smoothing if enabled
        if refine_edges:
            # Scale to 0-255 uint8 for fast OpenCV processing
            mask_u8 = (resized_mask * 255).astype(np.uint8)
            # Subtle guided bilateral filter to preserve sharp edges while smoothing matte fringes
            smoothed = cv2.bilateralFilter(mask_u8, d=5, sigmaColor=30, sigmaSpace=30)
            return smoothed
        
        return (resized_mask * 255).astype(np.uint8)

    def remove_background(
        self,
        image: Image.Image,
        device_override: Optional[str] = None,
        refine_edges: bool = True,
        mask_threshold: float = 0.5,
        bg_mode: str = "transparent",
        bg_color: Optional[str] = None,
        custom_bg_image: Optional[Image.Image] = None,
        blur_radius: int = 15
    ) -> Tuple[Image.Image, float, float, str]:
        """
        Full background removal pipeline.
        Returns: (result_image, inference_time_ms, total_time_ms, device_used)
        """
        start_total = time.perf_counter()

        # Handle device switch if requested
        if device_override and device_override != self.active_device and device_override in self.available_devices:
            self._load_model(device_override)

        # Ensure image is in RGB format for inference
        rgb_image = image.convert("RGB")
        
        # 1. Preprocess
        tensor, orig_size, padding_info = self.preprocess(rgb_image)

        # 2. Inference
        start_infer = time.perf_counter()
        infer_request = self.compiled_model.create_infer_request()
        infer_request.set_tensor(self.input_layer, ov.Tensor(tensor.astype(np.float32)))
        infer_request.infer()
        raw_output = infer_request.get_tensor(self.output_layer).data
        inference_time_ms = (time.perf_counter() - start_infer) * 1000.0

        # 3. Postprocess with thresholding
        alpha_mask = self.postprocess(
            raw_output,
            orig_size,
            padding_info,
            refine_edges=refine_edges,
            mask_threshold=mask_threshold
        )

        # 4. Composite based on bg_mode
        pil_mask = Image.fromarray(alpha_mask, mode="L")
        result_img = self._composite(rgb_image, pil_mask, bg_mode, bg_color, custom_bg_image, blur_radius)


        total_time_ms = (time.perf_counter() - start_total) * 1000.0
        return result_img, inference_time_ms, total_time_ms, self.active_device

    def _composite(
        self,
        fg_image: Image.Image,
        alpha_mask: Image.Image,
        bg_mode: str,
        bg_color: Optional[str],
        custom_bg_image: Optional[Image.Image],
        blur_radius: int
    ) -> Image.Image:
        w, h = fg_image.size
        
        if bg_mode == "transparent":
            rgba = fg_image.copy().convert("RGBA")
            rgba.putalpha(alpha_mask)
            return rgba

        elif bg_mode == "color":
            # Parse hex or default to white
            hex_col = bg_color if (bg_color and bg_color.startswith("#")) else "#FFFFFF"
            hex_col = hex_col.lstrip("#")
            if len(hex_col) == 6:
                r, g, b = tuple(int(hex_col[i:i+2], 16) for i in (0, 2, 4))
            else:
                r, g, b = (255, 255, 255)
            
            bg = Image.new("RGB", (w, h), (r, g, b))
            bg.paste(fg_image, (0, 0), alpha_mask)
            return bg

        elif bg_mode == "blur":
            radius = max(1, min(blur_radius, 50))
            blurred_bg = fg_image.filter(ImageFilter.GaussianBlur(radius=radius))
            blurred_bg.paste(fg_image, (0, 0), alpha_mask)
            return blurred_bg

        elif bg_mode == "image" and custom_bg_image is not None:
            # Resize custom background to fill canvas
            bg = custom_bg_image.convert("RGB").resize((w, h), Image.Resampling.BICUBIC)
            bg.paste(fg_image, (0, 0), alpha_mask)
            return bg

        # Fallback to transparent
        rgba = fg_image.copy().convert("RGBA")
        rgba.putalpha(alpha_mask)
        return rgba

# Singleton accessor
_engine_instance: Optional[NPURemoveBgEngine] = None

def get_engine() -> NPURemoveBgEngine:
    global _engine_instance
    if _engine_instance is None:
        _engine_instance = NPURemoveBgEngine()
    return _engine_instance
