export type DeviceType = 'NPU' | 'GPU' | 'CPU';
export type AppTab = 'quick_bg' | 'ecommerce_studio';

export interface HardwareInfo {
  available_devices: DeviceType[];
  active_device: DeviceType;
  preferred_device: DeviceType;
  npu_available: boolean;
  device_names: Record<string, string>;
}

export type BgMode = 'transparent' | 'color' | 'blur' | 'image';

export interface ProcessSettings {
  device: DeviceType;
  refine_edges: boolean;
  mask_threshold: number;
  bg_mode: BgMode;
  bg_color: string;
  blur_radius: number;
  output_format: 'png' | 'webp';
  custom_bg_file?: File | null;
}

export interface HistoryItem {
  id: string;
  original_filename: string;
  original_filesize_bytes: number;
  image_width: number;
  image_height: number;
  model_used: string;
  device_used: string;
  inference_time_ms: number;
  total_time_ms: number;
  bg_mode: string;
  output_filepath: string;
  thumbnail_filepath: string;
  created_at: string;
}

export interface HistoryResponse {
  items: HistoryItem[];
  total_items: number;
  page: number;
  limit: 20 | 50;
  total_pages: number;
  sort_by: string;
  sort_order: 'ASC' | 'DESC';
}
