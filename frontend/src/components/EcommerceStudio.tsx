import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  Package, 
  Layers, 
  Download, 
  Sparkles, 
  Sliders, 
  Upload, 
  Link as LinkIcon, 
  RefreshCw, 
  Check, 
  Zap, 
  ArrowLeftRight, 
  ShieldCheck, 
  FileArchive,
  Sun,
  Palette,
  Trash2,
  BookmarkPlus,
  ZoomIn,
  Move,
  CheckCircle2,
  BoxSelect
} from 'lucide-react';
import type { DeviceType } from '../types';
import JSZip from 'jszip';

interface FrameConfig {
  x: number;      // Center X on 1200x1200 canvas
  y: number;      // Center Y on 1200x1200 canvas
  width: number;  // Frame container width
  height: number; // Frame container height
}

interface ItemState {
  originalFile: File | null;
  originalUrl: string | null;
  processedUrl: string | null;
  croppedImg: HTMLImageElement | null;
  isProcessing: boolean;
  zoom: number;       // 0.2 to 3.0
  panX: number;       // offset relative to frame center
  panY: number;       // offset relative to frame center
  flipX: boolean;
  croppedWidth: number;
  croppedHeight: number;
}

export interface CatalogTemplate {
  id: string;
  name: string;
  isCustom?: boolean;
  frame1: FrameConfig;
  frame2: FrameConfig;
  kemasanInFront: boolean;
}

interface EcommerceStudioProps {
  selectedDevice: DeviceType;
}

type OutputFormat = 'jpeg' | 'png' | 'webp';
type ViewMode = 'duo' | 'kemasan' | 'loose';

// Built-in Marketplace Presets
const DEFAULT_PRESETS: CatalogTemplate[] = [
  {
    id: 'side_by_side_duo',
    name: 'Berdampingan Proporsional (50:50)',
    frame1: { x: 380, y: 620, width: 480, height: 740 },
    frame2: { x: 820, y: 660, width: 460, height: 660 },
    kemasanInFront: false
  },
  {
    id: 'overlap_3d_classic',
    name: 'Tumpuk 3D (Kemasan Besar di Belakang)',
    frame1: { x: 500, y: 550, width: 620, height: 820 },
    frame2: { x: 760, y: 720, width: 460, height: 560 },
    kemasanInFront: false
  },
  {
    id: 'bottle_and_pouch',
    name: 'Katalog Botol & Pouch Standar',
    frame1: { x: 400, y: 600, width: 500, height: 800 },
    frame2: { x: 810, y: 700, width: 480, height: 540 },
    kemasanInFront: false
  },
  {
    id: 'diagonal_showcase',
    name: 'Showcase Kemasan Atas & Isi Bawah',
    frame1: { x: 600, y: 460, width: 680, height: 600 },
    frame2: { x: 600, y: 830, width: 520, height: 440 },
    kemasanInFront: false
  }
];

export const EcommerceStudio: React.FC<EcommerceStudioProps> = ({ selectedDevice }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // SKU and Metadata
  const [sku, setSku] = useState<string>('PRODUK-01');
  const [viewMode, setViewMode] = useState<ViewMode>('duo');
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('jpeg');
  const [jpegQuality] = useState<number>(0.92);

  // Frames configuration (Containers on 1200x1200px Canvas)
  const [frame1, setFrame1] = useState<FrameConfig>(DEFAULT_PRESETS[0].frame1);
  const [frame2, setFrame2] = useState<FrameConfig>(DEFAULT_PRESETS[0].frame2);
  const [kemasanInFront, setKemasanInFront] = useState<boolean>(false);
  const [showFrameGuides, setShowFrameGuides] = useState<boolean>(true);

  // Templates Management (LocalStorage + Presets)
  const [templates, setTemplates] = useState<CatalogTemplate[]>(() => {
    try {
      const saved = localStorage.getItem('localbg_catalog_templates');
      if (saved) {
        const customTemplates: CatalogTemplate[] = JSON.parse(saved);
        return [...DEFAULT_PRESETS, ...customTemplates];
      }
    } catch (e) {
      console.error('Failed to load saved templates:', e);
    }
    return DEFAULT_PRESETS;
  });
  const [activeTemplateId, setActiveTemplateId] = useState<string>('side_by_side_duo');
  const [templateNameInput, setTemplateNameInput] = useState<string>('');
  const [isSavingTemplateModal, setIsSavingTemplateModal] = useState<boolean>(false);

  // Products state (Kemasan = Item 1 & Loose = Item 2)
  const [kemasan, setKemasan] = useState<ItemState>({
    originalFile: null,
    originalUrl: null,
    processedUrl: null,
    croppedImg: null,
    isProcessing: false,
    zoom: 1.0,
    panX: 0,
    panY: 0,
    flipX: false,
    croppedWidth: 0,
    croppedHeight: 0,
  });

  const [loose, setLoose] = useState<ItemState>({
    originalFile: null,
    originalUrl: null,
    processedUrl: null,
    croppedImg: null,
    isProcessing: false,
    zoom: 1.0,
    panX: 0,
    panY: 0,
    flipX: false,
    croppedWidth: 0,
    croppedHeight: 0,
  });

  const [activeItem, setActiveItem] = useState<'kemasan' | 'loose'>('kemasan');

  // Background Settings
  const [bgType, setBgType] = useState<'white' | 'custom'>('white');
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [customBgImg, setCustomBgImg] = useState<HTMLImageElement | null>(null);
  const [bgOpacity, setBgOpacity] = useState<number>(100); // 0 to 100%
  const [bgBlur, setBgBlur] = useState<number>(0); // 0 to 30px
  const [baseBgColor] = useState<string>('#FFFFFF');

  // Ground & Contact Shadow Settings
  const [enableShadow, setEnableShadow] = useState<boolean>(true);
  const [shadowOpacity, setShadowOpacity] = useState<number>(45); // 0 to 100
  const [shadowBlur, setShadowBlur] = useState<number>(18);
  const [shadowOffsetY, setShadowOffsetY] = useState<number>(12);

  // Guides
  const [showSafeZone, setShowSafeZone] = useState<boolean>(false);

  // URL modal / input
  const [urlModalSlot, setUrlModalSlot] = useState<'kemasan' | 'loose' | 'bg' | null>(null);
  const [urlInput, setUrlInput] = useState<string>('');
  const [isFetchingUrl, setIsFetchingUrl] = useState<boolean>(false);

  // Canvas Dragging State (for Panning or Frame moving)
  const isDraggingRef = useRef<boolean>(false);
  const dragTargetRef = useRef<'kemasan' | 'loose' | null>(null);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const startPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // --------------------------------------------------------------------------
  // Background Presets
  // --------------------------------------------------------------------------
  const bgPresets = [
    {
      name: 'Studio White Podium',
      data: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200"><defs><radialGradient id="g" cx="50%" cy="45%" r="65%"><stop offset="0%" stop-color="%23FFFFFF"/><stop offset="60%" stop-color="%23F3F4F6"/><stop offset="100%" stop-color="%23E5E7EB"/></radialGradient></defs><rect width="1200" height="1200" fill="url(%23g)"/><ellipse cx="600" cy="980" rx="460" ry="110" fill="%23E2E8F0" opacity="0.6"/></svg>`
    },
    {
      name: 'Jalan Raya (Street Theme)',
      data: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="%2360A5FA"/><stop offset="100%" stop-color="%23E2E8F0"/></linearGradient><linearGradient id="asphalt" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="%23374151"/><stop offset="100%" stop-color="%23111827"/></linearGradient></defs><rect width="1200" height="700" fill="url(%23sky)"/><polygon points="0,700 1200,700 1200,1200 0,1200" fill="url(%23asphalt)"/><polygon points="560,700 640,700 660,1200 540,1200" fill="%23FACC15" opacity="0.8"/></svg>`
    },
    {
      name: 'Luar Angkasa (Outer Space)',
      data: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200"><defs><radialGradient id="space" cx="50%" cy="40%" r="70%"><stop offset="0%" stop-color="%231E1B4B"/><stop offset="50%" stop-color="%230F172A"/><stop offset="100%" stop-color="%23020617"/></radialGradient><radialGradient id="nebula" cx="70%" cy="30%" r="40%"><stop offset="0%" stop-color="%23EC4899" stop-opacity="0.3"/><stop offset="100%" stop-color="%23000" stop-opacity="0"/></radialGradient></defs><rect width="1200" height="1200" fill="url(%23space)"/><rect width="1200" height="1200" fill="url(%23nebula)"/><circle cx="200" cy="180" r="2" fill="%23FFF"/><circle cx="450" cy="120" r="1.5" fill="%23FFF"/><circle cx="850" cy="220" r="2.5" fill="%23FFF"/><circle cx="1020" cy="480" r="1.5" fill="%23FFF"/><circle cx="340" cy="800" r="2" fill="%23FFF"/><circle cx="950" cy="950" r="3" fill="%23A5B4FC"/><ellipse cx="600" cy="1000" rx="500" ry="120" fill="%23312E81" opacity="0.4"/></svg>`
    },
    {
      name: 'Marmer Mewah (Luxury Marble)',
      data: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200"><defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="%23F8FAFC"/><stop offset="50%" stop-color="%23F1F5F9"/><stop offset="100%" stop-color="%23E2E8F0"/></linearGradient></defs><rect width="1200" height="1200" fill="url(%23m)"/><path d="M0,200 Q400,300 600,100 T1200,400" stroke="%23CBD5E1" stroke-width="2" fill="none" opacity="0.6"/><path d="M100,1200 Q500,800 800,1000 T1200,700" stroke="%23CBD5E1" stroke-width="3" fill="none" opacity="0.5"/><ellipse cx="600" cy="960" rx="420" ry="90" fill="%2394A3B8" opacity="0.25"/></svg>`
    }
  ];

  // --------------------------------------------------------------------------
  // Auto-Crop Bounding Box (Trim Transparent Padding)
  // --------------------------------------------------------------------------
  const cropTransparentBoundingBox = (img: HTMLImageElement): Promise<{ croppedImg: HTMLImageElement; width: number; height: number }> => {
    return new Promise((resolve) => {
      const offCanvas = document.createElement('canvas');
      offCanvas.width = img.width;
      offCanvas.height = img.height;
      const ctx = offCanvas.getContext('2d');

      if (!ctx) {
        resolve({ croppedImg: img, width: img.width, height: img.height });
        return;
      }

      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, img.width, img.height);
      const data = imgData.data;

      let minX = img.width;
      let minY = img.height;
      let maxX = 0;
      let maxY = 0;
      let hasVisiblePixel = false;

      // Scan alpha channel (threshold > 12 to filter residual noise)
      for (let y = 0; y < img.height; y++) {
        for (let x = 0; x < img.width; x++) {
          const alphaIndex = (y * img.width + x) * 4 + 3;
          if (data[alphaIndex] > 12) {
            hasVisiblePixel = true;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (!hasVisiblePixel || minX >= maxX || minY >= maxY) {
        // Fallback to original if completely transparent
        resolve({ croppedImg: img, width: img.width, height: img.height });
        return;
      }

      const cropWidth = maxX - minX + 1;
      const cropHeight = maxY - minY + 1;

      const trimmedCanvas = document.createElement('canvas');
      trimmedCanvas.width = cropWidth;
      trimmedCanvas.height = cropHeight;
      const trimmedCtx = trimmedCanvas.getContext('2d');

      if (!trimmedCtx) {
        resolve({ croppedImg: img, width: img.width, height: img.height });
        return;
      }

      trimmedCtx.drawImage(
        offCanvas,
        minX, minY, cropWidth, cropHeight,
        0, 0, cropWidth, cropHeight
      );

      const trimmedImg = new Image();
      trimmedImg.crossOrigin = 'anonymous';
      trimmedImg.onload = () => {
        resolve({ croppedImg: trimmedImg, width: cropWidth, height: cropHeight });
      };
      trimmedImg.src = trimmedCanvas.toDataURL('image/png');
    });
  };

  // --------------------------------------------------------------------------
  // Process Single Image with Backend API
  // --------------------------------------------------------------------------
  const processImageWithApi = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('device', selectedDevice);
    formData.append('refine_edges', 'true');
    formData.append('mask_threshold', '0.5');
    formData.append('bg_mode', 'transparent');
    formData.append('output_format', 'png');

    const res = await fetch('/api/v1/remove-bg', {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      throw new Error(`Gagal memotong latar: ${res.statusText}`);
    }

    const blob = await res.blob();
    return URL.createObjectURL(blob);
  };

  // --------------------------------------------------------------------------
  // Upload Image Handler (Fixed: Never automatically mark as processed)
  // --------------------------------------------------------------------------
  const handleUploadImage = (slot: 'kemasan' | 'loose', file: File) => {
    const originalUrl = URL.createObjectURL(file);
    const updateTarget = slot === 'kemasan' ? setKemasan : setLoose;

    updateTarget(prev => ({
      ...prev,
      originalFile: file,
      originalUrl: originalUrl,
      processedUrl: null,   // Always null initially so remove-bg button is ALWAYS visible!
      croppedImg: null,
      isProcessing: false,
      zoom: 1.0,
      panX: 0,
      panY: 0,
      croppedWidth: 0,
      croppedHeight: 0
    }));

    setActiveItem(slot);
  };

  // --------------------------------------------------------------------------
  // Clear Image Handler
  // --------------------------------------------------------------------------
  const handleClearSlot = (slot: 'kemasan' | 'loose') => {
    const target = slot === 'kemasan' ? kemasan : loose;
    if (target.originalUrl) URL.revokeObjectURL(target.originalUrl);
    if (target.processedUrl) URL.revokeObjectURL(target.processedUrl);

    const updateTarget = slot === 'kemasan' ? setKemasan : setLoose;
    updateTarget({
      originalFile: null,
      originalUrl: null,
      processedUrl: null,
      croppedImg: null,
      isProcessing: false,
      zoom: 1.0,
      panX: 0,
      panY: 0,
      flipX: false,
      croppedWidth: 0,
      croppedHeight: 0
    });
  };

  // Load and auto-crop cutout image
  const loadAndCropImage = async (slot: 'kemasan' | 'loose', url: string) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      // Run automatic tight crop to remove any empty transparent margin
      const cropped = await cropTransparentBoundingBox(img);
      const updateTarget = slot === 'kemasan' ? setKemasan : setLoose;
      updateTarget(prev => ({
        ...prev,
        croppedImg: cropped.croppedImg,
        croppedWidth: cropped.width,
        croppedHeight: cropped.height,
        isProcessing: false
      }));
    };
    img.src = url;
  };

  // --------------------------------------------------------------------------
  // Process Single or Both Backgrounds
  // --------------------------------------------------------------------------
  const processSlot = async (slot: 'kemasan' | 'loose') => {
    const target = slot === 'kemasan' ? kemasan : loose;
    if (!target.originalFile) return;

    const setTarget = slot === 'kemasan' ? setKemasan : setLoose;
    setTarget(prev => ({ ...prev, isProcessing: true }));

    try {
      const cutoutUrl = await processImageWithApi(target.originalFile);
      setTarget(prev => ({ ...prev, processedUrl: cutoutUrl }));
      await loadAndCropImage(slot, cutoutUrl);
    } catch (err: any) {
      alert(`Gagal memproses ${slot === 'kemasan' ? 'Gambar 1' : 'Gambar 2'}: ${err.message}`);
      setTarget(prev => ({ ...prev, isProcessing: false }));
    }
  };

  const processBothWithNpu = async () => {
    if (!kemasan.originalFile && !loose.originalFile) {
      alert('Silakan unggah minimal satu gambar (Gambar 1 atau Gambar 2).');
      return;
    }
    const promises: Promise<void>[] = [];
    if (kemasan.originalFile && !kemasan.processedUrl) promises.push(processSlot('kemasan'));
    if (loose.originalFile && !loose.processedUrl) promises.push(processSlot('loose'));
    await Promise.all(promises);
  };

  // --------------------------------------------------------------------------
  // Fetch from URL Helper
  // --------------------------------------------------------------------------
  const handleFetchUrl = async () => {
    if (!urlInput.trim() || !urlModalSlot) return;
    setIsFetchingUrl(true);
    try {
      const res = await fetch('/api/v1/fetch-image-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlInput.trim() })
      });

      if (!res.ok) {
        throw new Error('Gagal mengambil gambar dari URL tersebut');
      }

      const blob = await res.blob();
      const file = new File([blob], `fetched_${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' });

      if (urlModalSlot === 'bg') {
        const bgUrl = URL.createObjectURL(file);
        setCustomBgUrl(bgUrl);
        setBgType('custom');
        const img = new Image();
        img.onload = () => setCustomBgImg(img);
        img.src = bgUrl;
      } else {
        handleUploadImage(urlModalSlot, file);
      }

      setUrlModalSlot(null);
      setUrlInput('');
    } catch (err: any) {
      alert(`Error fetching URL: ${err.message || 'Koneksi gagal'}`);
    } finally {
      setIsFetchingUrl(false);
    }
  };

  // --------------------------------------------------------------------------
  // Global Clipboard Paste Listener
  // --------------------------------------------------------------------------
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            if (activeItem === 'loose' || (kemasan.originalFile && !loose.originalFile)) {
              handleUploadImage('loose', file);
            } else {
              handleUploadImage('kemasan', file);
            }
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [activeItem, kemasan.originalFile, loose.originalFile]);

  // --------------------------------------------------------------------------
  // Background Image Upload & Presets
  // --------------------------------------------------------------------------
  const handleCustomBgUpload = (file: File) => {
    const url = URL.createObjectURL(file);
    setCustomBgUrl(url);
    setBgType('custom');
    const img = new Image();
    img.onload = () => setCustomBgImg(img);
    img.src = url;
  };

  const applyPresetBg = (dataUri: string) => {
    setCustomBgUrl(dataUri);
    setBgType('custom');
    const img = new Image();
    img.onload = () => setCustomBgImg(img);
    img.src = dataUri;
  };

  // --------------------------------------------------------------------------
  // Template & Preset Application
  // --------------------------------------------------------------------------
  const applyTemplate = (tpl: CatalogTemplate) => {
    setFrame1({ ...tpl.frame1 });
    setFrame2({ ...tpl.frame2 });
    setKemasanInFront(tpl.kemasanInFront);
    setActiveTemplateId(tpl.id);
  };

  const handleSaveCurrentAsTemplate = () => {
    const name = templateNameInput.trim();
    if (!name) return;

    const newTemplate: CatalogTemplate = {
      id: `custom_${Date.now()}`,
      name: name,
      isCustom: true,
      frame1: { ...frame1 },
      frame2: { ...frame2 },
      kemasanInFront: kemasanInFront
    };

    const updated = [...templates, newTemplate];
    setTemplates(updated);
    setActiveTemplateId(newTemplate.id);

    try {
      const customOnly = updated.filter(t => t.isCustom);
      localStorage.setItem('localbg_catalog_templates', JSON.stringify(customOnly));
    } catch (e) {
      console.error('Failed to save template to localStorage:', e);
    }

    setTemplateNameInput('');
    setIsSavingTemplateModal(false);
  };

  const handleDeleteCustomTemplate = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = templates.filter(t => t.id !== id);
    setTemplates(updated);
    if (activeTemplateId === id) {
      applyTemplate(DEFAULT_PRESETS[0]);
    }
    try {
      const customOnly = updated.filter(t => t.isCustom);
      localStorage.setItem('localbg_catalog_templates', JSON.stringify(customOnly));
    } catch (err) {
      console.error(err);
    }
  };

  // --------------------------------------------------------------------------
  // Ground Shadow Helper
  // --------------------------------------------------------------------------
  const drawGroundShadow = useCallback((
    ctx: CanvasRenderingContext2D,
    frame: FrameConfig,
    item: ItemState
  ) => {
    if (!enableShadow || !item.croppedImg) return;

    const baseWidth = Math.min(frame.width, item.croppedWidth * item.zoom) * 0.85;
    const baseHeight = Math.max(16, baseWidth * 0.18);
    const bottomY = frame.y + (frame.height / 2) + shadowOffsetY;

    ctx.save();
    ctx.translate(frame.x + item.panX, bottomY);

    const rad = ctx.createRadialGradient(0, 0, 2, 0, 0, baseWidth / 2);
    const alpha = (shadowOpacity / 100);
    rad.addColorStop(0, `rgba(0, 0, 0, ${alpha})`);
    rad.addColorStop(0.3, `rgba(15, 23, 42, ${alpha * 0.75})`);
    rad.addColorStop(0.7, `rgba(30, 41, 59, ${alpha * 0.25})`);
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.filter = `blur(${shadowBlur}px)`;
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.ellipse(0, 0, baseWidth / 2, baseHeight / 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }, [enableShadow, shadowOffsetY, shadowOpacity, shadowBlur]);

  // --------------------------------------------------------------------------
  // Product Inside Frame Helper (With Zoom & Auto-Fitting)
  // --------------------------------------------------------------------------
  const drawProductInFrame = useCallback((
    ctx: CanvasRenderingContext2D,
    frame: FrameConfig,
    item: ItemState,
    isSelected: boolean,
    slotLabel: string
  ) => {
    // 1. Draw Frame Guideline / Border (if enabled in UI)
    if (showFrameGuides && viewMode === 'duo') {
      ctx.save();
      ctx.strokeStyle = isSelected ? '#3B82F6' : 'rgba(148, 163, 184, 0.4)';
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.setLineDash(isSelected ? [8, 5] : [5, 5]);
      ctx.strokeRect(
        frame.x - frame.width / 2,
        frame.y - frame.height / 2,
        frame.width,
        frame.height
      );

      // Frame Slot Badge Indicator
      ctx.fillStyle = isSelected ? '#2563EB' : 'rgba(100, 116, 139, 0.7)';
      ctx.fillRect(frame.x - frame.width / 2, frame.y - frame.height / 2 - 24, 90, 24);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(slotLabel, frame.x - frame.width / 2 + 8, frame.y - frame.height / 2 - 8);

      ctx.restore();
    }

    if (!item.croppedImg || item.croppedWidth === 0 || item.croppedHeight === 0) return;

    // 2. Compute proportional fit into Frame
    const baseScale = Math.min(
      frame.width / item.croppedWidth,
      frame.height / item.croppedHeight
    );
    const finalScale = baseScale * item.zoom;
    const drawW = item.croppedWidth * finalScale;
    const drawH = item.croppedHeight * finalScale;

    ctx.save();
    // Center of product inside frame + manual pan offset
    const posX = frame.x + item.panX;
    const posY = frame.y + item.panY;

    ctx.translate(posX, posY);
    if (item.flipX) {
      ctx.scale(-1, 1);
    }

    ctx.drawImage(item.croppedImg, -drawW / 2, -drawH / 2, drawW, drawH);

    // Active Selection Highlight Ring
    if (isSelected && viewMode === 'duo') {
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(-drawW / 2 - 4, -drawH / 2 - 4, drawW + 8, drawH + 8);
    }

    ctx.restore();
  }, [showFrameGuides, viewMode]);

  // --------------------------------------------------------------------------
  // Main Render Canvas Function (1200 x 1200 px Locked)
  // --------------------------------------------------------------------------
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, 1200, 1200);

    // 1. Background
    if (outputFormat === 'png' && bgType === 'white' && bgOpacity === 0) {
      // Pure transparent
    } else {
      ctx.fillStyle = baseBgColor;
      ctx.fillRect(0, 0, 1200, 1200);

      if (bgType === 'custom' && customBgImg) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(100, bgOpacity)) / 100;
        if (bgBlur > 0) {
          ctx.filter = `blur(${bgBlur}px)`;
        }
        const bgRatio = customBgImg.width / customBgImg.height;
        let sW = 1200;
        let sH = 1200;
        if (bgRatio > 1) {
          sW = 1200 * bgRatio;
        } else {
          sH = 1200 / bgRatio;
        }
        const sX = (1200 - sW) / 2;
        const sY = (1200 - sH) / 2;
        ctx.drawImage(customBgImg, sX, sY, sW, sH);
        ctx.restore();
      }
    }

    // 2. Product Items & Ground Shadows
    if (viewMode === 'kemasan') {
      const soloFrame: FrameConfig = { x: 600, y: 600, width: 850, height: 950 };
      drawGroundShadow(ctx, soloFrame, kemasan);
      drawProductInFrame(ctx, soloFrame, kemasan, false, 'Gambar 1');
    } else if (viewMode === 'loose') {
      const soloFrame: FrameConfig = { x: 600, y: 600, width: 850, height: 950 };
      drawGroundShadow(ctx, soloFrame, loose);
      drawProductInFrame(ctx, soloFrame, loose, false, 'Gambar 2');
    } else {
      // Duo View in Layer Order
      if (kemasanInFront) {
        drawGroundShadow(ctx, frame2, loose);
        drawGroundShadow(ctx, frame1, kemasan);

        drawProductInFrame(ctx, frame2, loose, activeItem === 'loose', 'Frame 2 (Loose)');
        drawProductInFrame(ctx, frame1, kemasan, activeItem === 'kemasan', 'Frame 1 (Kemasan)');
      } else {
        drawGroundShadow(ctx, frame1, kemasan);
        drawGroundShadow(ctx, frame2, loose);

        drawProductInFrame(ctx, frame1, kemasan, activeItem === 'kemasan', 'Frame 1 (Kemasan)');
        drawProductInFrame(ctx, frame2, loose, activeItem === 'loose', 'Frame 2 (Loose)');
      }
    }

    // 3. Marketplace Safe Zone Overlay
    if (showSafeZone) {
      ctx.save();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.strokeRect(96, 96, 1008, 1008);

      ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('Marketplace Safe Area (8% Padding)', 106, 80);

      ctx.fillStyle = 'rgba(249, 115, 22, 0.25)';
      ctx.fillRect(96, 96, 240, 100);
      ctx.fillStyle = '#EA580C';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('Area Badge Promo / Star', 110, 150);

      ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
      ctx.fillRect(864, 1004, 240, 100);
      ctx.fillStyle = '#059669';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('Area Logo Bebas Ongkir', 878, 1060);

      ctx.restore();
    }
  }, [
    outputFormat,
    bgType,
    bgOpacity,
    baseBgColor,
    customBgImg,
    bgBlur,
    viewMode,
    kemasan,
    loose,
    frame1,
    frame2,
    kemasanInFront,
    activeItem,
    drawGroundShadow,
    drawProductInFrame,
    showSafeZone
  ]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  // --------------------------------------------------------------------------
  // Canvas Mouse Interaction: Two-Way Selection & Panning
  // --------------------------------------------------------------------------
  const getCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleFactor = 1200 / rect.width;
    return {
      x: (e.clientX - rect.left) * scaleFactor,
      y: (e.clientY - rect.top) * scaleFactor,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (viewMode !== 'duo') return;
    const { x, y } = getCanvasCoords(e);

    // Hit test frames
    const isInsideFrame = (frame: FrameConfig) => {
      return (
        x >= frame.x - frame.width / 2 &&
        x <= frame.x + frame.width / 2 &&
        y >= frame.y - frame.height / 2 &&
        y <= frame.y + frame.height / 2
      );
    };

    let target: 'kemasan' | 'loose' | null = null;
    if (kemasanInFront) {
      if (isInsideFrame(frame1)) target = 'kemasan';
      else if (isInsideFrame(frame2)) target = 'loose';
    } else {
      if (isInsideFrame(frame2)) target = 'loose';
      else if (isInsideFrame(frame1)) target = 'kemasan';
    }

    if (target) {
      isDraggingRef.current = true;
      dragTargetRef.current = target;
      dragStartRef.current = { x, y };
      const current = target === 'kemasan' ? kemasan : loose;
      startPanRef.current = { x: current.panX, y: current.panY };
      setActiveItem(target);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current || !dragTargetRef.current) return;
    const { x, y } = getCanvasCoords(e);
    const dx = x - dragStartRef.current.x;
    const dy = y - dragStartRef.current.y;

    const setTarget = dragTargetRef.current === 'kemasan' ? setKemasan : setLoose;
    setTarget(prev => ({
      ...prev,
      panX: Math.round(startPanRef.current.x + dx),
      panY: Math.round(startPanRef.current.y + dy)
    }));
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
    dragTargetRef.current = null;
  };

  // --------------------------------------------------------------------------
  // Export Single Canvas Output (1200 x 1200 px)
  // --------------------------------------------------------------------------
  const generateBlob = async (targetView: ViewMode): Promise<Blob> => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context error');

    if (outputFormat !== 'png' || bgType !== 'white' || bgOpacity > 0) {
      ctx.fillStyle = baseBgColor;
      ctx.fillRect(0, 0, 1200, 1200);

      if (bgType === 'custom' && customBgImg) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(100, bgOpacity)) / 100;
        if (bgBlur > 0) ctx.filter = `blur(${bgBlur}px)`;
        const bgRatio = customBgImg.width / customBgImg.height;
        let sW = 1200;
        let sH = 1200;
        if (bgRatio > 1) sW = 1200 * bgRatio;
        else sH = 1200 / bgRatio;
        const sX = (1200 - sW) / 2;
        const sY = (1200 - sH) / 2;
        ctx.drawImage(customBgImg, sX, sY, sW, sH);
        ctx.restore();
      }
    }

    if (targetView === 'kemasan') {
      const soloFrame: FrameConfig = { x: 600, y: 600, width: 850, height: 950 };
      drawGroundShadow(ctx, soloFrame, kemasan);
      drawProductInFrame(ctx, soloFrame, kemasan, false, '');
    } else if (targetView === 'loose') {
      const soloFrame: FrameConfig = { x: 600, y: 600, width: 850, height: 950 };
      drawGroundShadow(ctx, soloFrame, loose);
      drawProductInFrame(ctx, soloFrame, loose, false, '');
    } else {
      if (kemasanInFront) {
        drawGroundShadow(ctx, frame2, loose);
        drawGroundShadow(ctx, frame1, kemasan);
        drawProductInFrame(ctx, frame2, loose, false, '');
        drawProductInFrame(ctx, frame1, kemasan, false, '');
      } else {
        drawGroundShadow(ctx, frame1, kemasan);
        drawGroundShadow(ctx, frame2, loose);
        drawProductInFrame(ctx, frame1, kemasan, false, '');
        drawProductInFrame(ctx, frame2, loose, false, '');
      }
    }

    const mime = outputFormat === 'jpeg' ? 'image/jpeg' : outputFormat === 'webp' ? 'image/webp' : 'image/png';
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        b => (b ? resolve(b) : reject(new Error('ToBlob failed'))),
        mime,
        outputFormat === 'jpeg' || outputFormat === 'webp' ? jpegQuality : undefined
      );
    });
  };

  const handleDownloadSingle = async () => {
    try {
      const blob = await generateBlob(viewMode);
      const ext = outputFormat === 'jpeg' ? 'jpg' : outputFormat;
      const slotTag = viewMode === 'duo' ? '01_cover' : viewMode === 'kemasan' ? '02_kemasan' : '03_loose';
      const cleanSku = (sku || 'PRODUK').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `${cleanSku}_${slotTag}.${ext}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(`Gagal mengunduh: ${err.message}`);
    }
  };

  // --------------------------------------------------------------------------
  // Download All as ZIP (Cover Duo + Kemasan + Loose)
  // --------------------------------------------------------------------------
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);

  const handleDownloadAllZip = async () => {
    setIsExportingZip(true);
    try {
      const zip = new JSZip();
      const ext = outputFormat === 'jpeg' ? 'jpg' : outputFormat;
      const cleanSku = (sku || 'PRODUK').trim().replace(/[^a-zA-Z0-9_-]/g, '_');

      // 1. Cover Duo
      const coverBlob = await generateBlob('duo');
      zip.file(`${cleanSku}_01_cover_duo.${ext}`, coverBlob);

      // 2. Solo Kemasan
      if (kemasan.croppedImg) {
        const kemasanBlob = await generateBlob('kemasan');
        zip.file(`${cleanSku}_02_kemasan_detail.${ext}`, kemasanBlob);
      }

      // 3. Solo Loose
      if (loose.croppedImg) {
        const looseBlob = await generateBlob('loose');
        zip.file(`${cleanSku}_03_loose_detail.${ext}`, looseBlob);
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cleanSku}_Marketplace_Package.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(`Gagal membuat ZIP katalog: ${err.message}`);
    } finally {
      setIsExportingZip(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

      {/* Top Header & SKU Control Bar */}
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-lg shadow-orange-500/20">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                E-Commerce Catalog Studio
              </h1>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                1200 × 1200 px
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                4-MP & Desty Ready
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Alur kerja foto katalog marketplace dengan wadah Frame, Auto-Crop, dan Zoom Presisi
            </p>
          </div>
        </div>

        {/* Action controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* SKU Field */}
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">SKU:</span>
            <input
              type="text"
              value={sku}
              onChange={e => setSku(e.target.value)}
              placeholder="Kode SKU..."
              className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none w-28"
            />
          </div>

          {/* Format Selector */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            {(['jpeg', 'png', 'webp'] as OutputFormat[]).map(fmt => (
              <button
                key={fmt}
                onClick={() => setOutputFormat(fmt)}
                className={`text-xs px-2.5 py-1 rounded-lg font-bold uppercase transition-all ${
                  outputFormat === fmt
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {fmt === 'jpeg' ? 'JPEG (MP)' : fmt === 'png' ? 'PNG Trans' : 'WebP'}
              </button>
            ))}
          </div>

          {/* Download Single */}
          <button
            onClick={handleDownloadSingle}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold shadow-sm transition-all cursor-pointer"
            title="Unduh tampilan canvas saat ini (1200x1200px)"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Single
          </button>

          {/* Download 1-Click Catalog ZIP */}
          <button
            onClick={handleDownloadAllZip}
            disabled={isExportingZip}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white text-xs font-bold shadow-md shadow-orange-500/20 transition-all disabled:opacity-50 cursor-pointer"
            title="Unduh 3 foto katalog lengkap (Cover, Kemasan, Loose) sebagai file ZIP"
          >
            <FileArchive className="w-3.5 h-3.5" />
            {isExportingZip ? 'Mengompres...' : 'Download Paket ZIP'}
          </button>
        </div>
      </div>

      {/* STEP 1: Dual Product Ingestion (Gambar 1: Kemasan & Gambar 2: Loose) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        
        {/* SLOT 1: Gambar Kemasan */}
        <div 
          onClick={() => setActiveItem('kemasan')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            activeItem === 'kemasan'
              ? 'bg-blue-50/60 dark:bg-blue-950/30 border-blue-500 ring-2 ring-blue-500/30 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                activeItem === 'kemasan' ? 'bg-blue-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
              }`}>
                1
              </span>
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Gambar 1 (Kemasan / Box / Pouch)
              </h3>
            </div>
            
            <div className="flex items-center gap-2">
              {kemasan.croppedImg && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Siap di Frame 1
                </span>
              )}
              {kemasan.originalFile && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleClearSlot('kemasan');
                  }}
                  className="p-1 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                  title="Hapus / Kosongkan Gambar 1"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-3 items-center">
            {/* Thumbnail Preview */}
            <div className="w-24 h-24 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0 relative">
              {kemasan.croppedImg || kemasan.processedUrl || kemasan.originalUrl ? (
                <img
                  src={kemasan.processedUrl || kemasan.originalUrl || ''}
                  alt="Kemasan"
                  className="w-full h-full object-contain p-1"
                />
              ) : (
                <Package className="w-8 h-8 text-slate-400" />
              )}
              {kemasan.isProcessing && (
                <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center">
                  <RefreshCw className="w-5 h-5 text-white animate-spin" />
                </div>
              )}
            </div>

            {/* Ingestion & Action Buttons */}
            <div className="flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors">
                  <Upload className="w-3.5 h-3.5 text-blue-500" />
                  Pilih File
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      if (e.target.files?.[0]) handleUploadImage('kemasan', e.target.files[0]);
                    }}
                  />
                </label>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setUrlModalSlot('kemasan');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors"
                  title="Paste link foto dari Google Gambar"
                >
                  <LinkIcon className="w-3.5 h-3.5 text-indigo-500" />
                  Paste URL
                </button>

                <span className="text-[11px] text-slate-400 dark:text-slate-500 ml-1">
                  atau tekan <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-mono">Ctrl+V</kbd>
                </span>
              </div>

              {/* Action Buttons for Kemasan (Always Available!) */}
              <div className="flex items-center gap-2 pt-1">
                {kemasan.originalFile && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      processSlot('kemasan');
                    }}
                    disabled={kemasan.isProcessing}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition-all cursor-pointer"
                  >
                    <Zap className="w-3 h-3 text-amber-300" />
                    {kemasan.processedUrl ? 'Proses Ulang BG' : '⚡ Hapus BG Gambar 1'}
                  </button>
                )}
                
                {kemasan.croppedWidth > 0 && (
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                    Auto-Cropped: {kemasan.croppedWidth}×{kemasan.croppedHeight}px
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* SLOT 2: Gambar Loose */}
        <div 
          onClick={() => setActiveItem('loose')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            activeItem === 'loose'
              ? 'bg-orange-50/60 dark:bg-orange-950/30 border-orange-500 ring-2 ring-orange-500/30 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                activeItem === 'loose' ? 'bg-orange-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
              }`}>
                2
              </span>
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Gambar 2 (Loose / Isi Produk / Fisik Luar)
              </h3>
            </div>
            
            <div className="flex items-center gap-2">
              {loose.croppedImg && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Siap di Frame 2
                </span>
              )}
              {loose.originalFile && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleClearSlot('loose');
                  }}
                  className="p-1 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                  title="Hapus / Kosongkan Gambar 2"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-3 items-center">
            {/* Thumbnail Preview */}
            <div className="w-24 h-24 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0 relative">
              {loose.croppedImg || loose.processedUrl || loose.originalUrl ? (
                <img
                  src={loose.processedUrl || loose.originalUrl || ''}
                  alt="Loose"
                  className="w-full h-full object-contain p-1"
                />
              ) : (
                <Package className="w-8 h-8 text-slate-400" />
              )}
              {loose.isProcessing && (
                <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center">
                  <RefreshCw className="w-5 h-5 text-white animate-spin" />
                </div>
              )}
            </div>

            {/* Ingestion & Action Buttons */}
            <div className="flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors">
                  <Upload className="w-3.5 h-3.5 text-orange-500" />
                  Pilih File
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      if (e.target.files?.[0]) handleUploadImage('loose', e.target.files[0]);
                    }}
                  />
                </label>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setUrlModalSlot('loose');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors"
                  title="Paste link foto dari Google Gambar"
                >
                  <LinkIcon className="w-3.5 h-3.5 text-indigo-500" />
                  Paste URL
                </button>

                <span className="text-[11px] text-slate-400 dark:text-slate-500 ml-1">
                  atau tekan <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-mono">Ctrl+V</kbd>
                </span>
              </div>

              {/* Action Buttons for Loose (Always Available!) */}
              <div className="flex items-center gap-2 pt-1">
                {loose.originalFile && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      processSlot('loose');
                    }}
                    disabled={loose.isProcessing}
                    className="px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition-all cursor-pointer"
                  >
                    <Zap className="w-3 h-3 text-amber-300" />
                    {loose.processedUrl ? 'Proses Ulang BG' : '⚡ Hapus BG Gambar 2'}
                  </button>
                )}

                {loose.croppedWidth > 0 && (
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                    Auto-Cropped: {loose.croppedWidth}×{loose.croppedHeight}px
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* MASTER AI REMOVAL BUTTON (Appears whenever any uploaded image is unprocessed) */}
      {((kemasan.originalFile && !kemasan.processedUrl) || (loose.originalFile && !loose.processedUrl)) && (
        <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 p-3.5 rounded-2xl text-white flex items-center justify-between shadow-lg shadow-indigo-500/20">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h4 className="text-sm font-bold">Proses Sekaligus dengan Intel AI Boost NPU</h4>
              <p className="text-xs text-white/80">Hapus background Gambar 1 & Gambar 2 secara simultan (~185ms per gambar) + Auto-Crop bersih</p>
            </div>
          </div>
          <button
            onClick={processBothWithNpu}
            disabled={kemasan.isProcessing || loose.isProcessing}
            className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-indigo-900 font-bold text-xs shadow-md transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Zap className="w-4 h-4 text-amber-500" />
            {kemasan.isProcessing || loose.isProcessing ? 'Memproses NPU...' : '⚡ Proses Keduanya Sekarang'}
          </button>
        </div>
      )}

      {/* STEP 2: Main Studio Workspace (1200 x 1200 px Canvas + Frame Container Controls) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left/Center: 1200 x 1200 px Canvas Area (7 Cols) */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          
          {/* Canvas Header Controls & Template Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            
            {/* View Mode Tabs */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              <button
                onClick={() => setViewMode('duo')}
                className={`text-xs px-3 py-1 rounded-lg font-bold transition-all ${
                  viewMode === 'duo'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Cover Duo (1+2)
              </button>
              <button
                onClick={() => setViewMode('kemasan')}
                className={`text-xs px-3 py-1 rounded-lg font-bold transition-all ${
                  viewMode === 'kemasan'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Solo Gambar 1
              </button>
              <button
                onClick={() => setViewMode('loose')}
                className={`text-xs px-3 py-1 rounded-lg font-bold transition-all ${
                  viewMode === 'loose'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Solo Gambar 2
              </button>
            </div>

            {/* Helper Toggles: Frame Guides & Safe Zone */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowFrameGuides(prev => !prev)}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                  showFrameGuides
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-transparent'
                }`}
                title="Tampilkan / Sembunyikan garis panduan Frame 1 & Frame 2"
              >
                <BoxSelect className="w-3.5 h-3.5" />
                Garis Frame
              </button>

              <button
                onClick={() => setShowSafeZone(prev => !prev)}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                  showSafeZone
                    ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 border-orange-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-transparent'
                }`}
                title="Tampilkan batas aman 8% dan area badge diskon marketplace"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Safe Zone MP
              </button>
            </div>

          </div>

          {/* Interactive Canvas Container (1200 x 1200 px internal resolution) */}
          <div className="w-full aspect-square bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 flex items-center justify-center relative shadow-inner">
            <canvas
              ref={canvasRef}
              width={1200}
              height={1200}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              className="w-full h-full object-contain cursor-grab active:cursor-grabbing"
              title="Klik pada Frame atau Gambar untuk memilih & geser posisi (pan)"
            />

            {!kemasan.croppedImg && !loose.croppedImg && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none bg-white/70 dark:bg-slate-900/70 backdrop-blur-xs">
                <Package className="w-12 h-12 text-slate-400 mb-2 animate-bounce" />
                <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  Canvas Studio 1200 × 1200 px Siap Digunakan
                </h4>
                <p className="text-xs text-slate-500 max-w-sm mt-1">
                  Unggah foto Gambar 1 (Kemasan) & Gambar 2 (Loose), klik "⚡ Hapus BG", maka produk otomatis di-crop dan masuk ke dalam Frame.
                </p>
              </div>
            )}
          </div>

          {/* Template Presets Bar */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-blue-500" /> Template Frame:
              </span>
              <select
                value={activeTemplateId}
                onChange={e => {
                  const t = templates.find(item => item.id === e.target.value);
                  if (t) applyTemplate(t);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none"
              >
                {templates.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.isCustom ? '★ (Kustom)' : ''}
                  </option>
                ))}
              </select>

              {templates.find(t => t.id === activeTemplateId)?.isCustom && (
                <button
                  onClick={(e) => handleDeleteCustomTemplate(activeTemplateId, e)}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                  title="Hapus template kustom ini"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setIsSavingTemplateModal(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 text-xs font-bold transition-colors cursor-pointer"
                title="Simpan ukuran & posisi frame saat ini sebagai template preset baru"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                Simpan sebagai Template
              </button>

              {/* Swap Layer Button */}
              <button
                onClick={() => setKemasanInFront(prev => !prev)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                title="Tukar urutan lapisan depan / belakang"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                {kemasanInFront ? 'Kemasan di Depan' : 'Loose di Depan'}
              </button>
            </div>
          </div>

        </div>

        {/* Right: Frame Dimension & Zoom Tuning Panel (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">

          {/* SECTION A: Selected Item Zoom & Position Tuning */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-indigo-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Kontrol & Zoom: {activeItem === 'kemasan' ? 'Gambar 1 (Kemasan)' : 'Gambar 2 (Loose)'}
                </h3>
              </div>
              
              {/* Tab Selector */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[11px]">
                <button
                  onClick={() => setActiveItem('kemasan')}
                  className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                    activeItem === 'kemasan'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Slot 1
                </button>
                <button
                  onClick={() => setActiveItem('loose')}
                  className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                    activeItem === 'loose'
                      ? 'bg-orange-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Slot 2
                </button>
              </div>
            </div>

            {/* Current Item Controls */}
            {(() => {
              const currentItem = activeItem === 'kemasan' ? kemasan : loose;
              const setTarget = activeItem === 'kemasan' ? setKemasan : setLoose;
              const currentFrame = activeItem === 'kemasan' ? frame1 : frame2;
              const setFrame = activeItem === 'kemasan' ? setFrame1 : setFrame2;

              return (
                <div className="space-y-3 pt-1">
                  
                  {/* Zoom In / Out Slider */}
                  <div className="space-y-1 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                        <ZoomIn className="w-3.5 h-3.5 text-blue-500" />
                        Zoom In / Out Produk di Dalam Frame:
                      </span>
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                        {Math.round(currentItem.zoom * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="20"
                      max="250"
                      value={Math.round(currentItem.zoom * 100)}
                      onChange={e => setTarget(prev => ({ ...prev, zoom: Number(e.target.value) / 100 }))}
                      className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>20% (Kecil)</span>
                      <button
                        onClick={() => setTarget(prev => ({ ...prev, zoom: 1.0 }))}
                        className="text-blue-500 hover:underline"
                      >
                        Reset 100%
                      </button>
                      <span>250% (Besar)</span>
                    </div>
                  </div>

                  {/* Frame Dimensions (Width & Height) */}
                  <div className="space-y-2 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                      <BoxSelect className="w-3.5 h-3.5 text-indigo-500" />
                      Dimensi Wadah Frame ({activeItem === 'kemasan' ? 'Frame 1' : 'Frame 2'}):
                    </h4>

                    {/* Width */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">Lebar Frame (Width):</span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{currentFrame.width} px</span>
                      </div>
                      <input
                        type="range"
                        min="250"
                        max="1000"
                        value={currentFrame.width}
                        onChange={e => setFrame(prev => ({ ...prev, width: Number(e.target.value) }))}
                        className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                      />
                    </div>

                    {/* Height */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">Tinggi Frame (Height):</span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{currentFrame.height} px</span>
                      </div>
                      <input
                        type="range"
                        min="250"
                        max="1000"
                        value={currentFrame.height}
                        onChange={e => setFrame(prev => ({ ...prev, height: Number(e.target.value) }))}
                        className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                      />
                    </div>
                  </div>

                  {/* Action Buttons: Flip & Center Pan */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      onClick={() => setTarget(prev => ({ ...prev, flipX: !prev.flipX }))}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" /> Balik Horizontal
                    </button>

                    <button
                      onClick={() => setTarget(prev => ({ ...prev, panX: 0, panY: 0 }))}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-500 hover:text-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                      title="Kembalikan posisi produk tepat di tengah frame"
                    >
                      <Move className="w-3.5 h-3.5" /> Reset Pan Posisi
                    </button>
                  </div>

                </div>
              );
            })()}
          </div>

          {/* SECTION B: Background Controls & Opacity Slider */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-blue-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Latar Belakang (Background)
                </h3>
              </div>
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[11px]">
                <button
                  onClick={() => setBgType('white')}
                  className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                    bgType === 'white'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Putih Polos
                </button>
                <button
                  onClick={() => setBgType('custom')}
                  className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                    bgType === 'custom'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Custom Tema
                </button>
              </div>
            </div>

            {/* Custom Background Upload & Opacity Controls */}
            {bgType === 'custom' ? (
              <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 text-xs font-semibold hover:bg-blue-100 transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Foto Latar
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => {
                        if (e.target.files?.[0]) handleCustomBgUpload(e.target.files[0]);
                      }}
                    />
                  </label>

                  <button
                    onClick={() => setUrlModalSlot('bg')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-200 transition-colors"
                  >
                    <LinkIcon className="w-3.5 h-3.5" />
                    URL Latar
                  </button>

                  {customBgUrl && (
                    <div className="w-7 h-7 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-600 shrink-0">
                      <img src={customBgUrl} alt="Latar" className="w-full h-full object-cover" />
                    </div>
                  )}
                </div>

                {/* Preset Themes */}
                <div>
                  <label className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                    Pilih Tema Preset Kustom:
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {bgPresets.map((preset, idx) => (
                      <button
                        key={idx}
                        onClick={() => applyPresetBg(preset.data)}
                        className="text-left px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 truncate transition-colors"
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Opacity Slider */}
                <div className="space-y-1 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Transparansi Latar Belakang
                    </span>
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                      {bgOpacity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={bgOpacity}
                    onChange={e => setBgOpacity(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <p className="text-[10px] text-slate-500">
                    Turunkan transparansi agar produk tetap highlight dan tidak tenggelam dalam latar.
                  </p>
                </div>

                {/* Blur Slider */}
                <div className="space-y-1 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Blur Latar Belakang (Bokeh Efek)
                    </span>
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                      {bgBlur}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="30"
                    value={bgBlur}
                    onChange={e => setBgBlur(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-medium text-slate-800 dark:text-slate-100 mb-1">
                  Latar Belakang Putih Polos (#FFFFFF)
                </p>
                <p className="text-[11px] text-slate-500">
                  Standar wajib algoritma ranking pencarian Shopee & Tokopedia untuk foto utama katalog produk.
                </p>
              </div>
            )}
          </div>

          {/* SECTION C: Ground / Contact Shadow Controls */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sun className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Bayangan Studio Alami (Ground Shadow)
                </h3>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableShadow}
                  onChange={e => setEnableShadow(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500" />
              </label>
            </div>

            {enableShadow && (
              <div className="space-y-2.5 pt-1">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400">Kepekatan Bayangan:</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{shadowOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={shadowOpacity}
                    onChange={e => setShadowOpacity(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400">Kelembutan (Soft Blur):</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{shadowBlur}px</span>
                  </div>
                  <input
                    type="range"
                    min="2"
                    max="45"
                    value={shadowBlur}
                    onChange={e => setShadowBlur(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400">Jarak Alas (Offset Y):</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{shadowOffsetY}px</span>
                  </div>
                  <input
                    type="range"
                    min="-20"
                    max="40"
                    value={shadowOffsetY}
                    onChange={e => setShadowOffsetY(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                  />
                </div>
              </div>
            )}
          </div>

        </div>

      </div>

      {/* MODAL: Save As New Template */}
      {isSavingTemplateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookmarkPlus className="w-5 h-5 text-blue-500" />
              Simpan Tata Letak Frame sebagai Template
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Posisi dan ukuran Frame 1 (Kemasan) & Frame 2 (Loose) saat ini akan disimpan agar bisa digunakan kembali dengan 1-klik untuk produk katalog lainnya.
            </p>
            <input
              type="text"
              value={templateNameInput}
              onChange={e => setTemplateNameInput(e.target.value)}
              placeholder="Contoh: Template Kosmetik Duo, Template Botol & Pouch..."
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              autoFocus
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  setIsSavingTemplateModal(false);
                  setTemplateNameInput('');
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                onClick={handleSaveCurrentAsTemplate}
                disabled={!templateNameInput.trim()}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50 flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Simpan Template
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: URL Fetch */}
      {urlModalSlot && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <LinkIcon className="w-4 h-4 text-blue-500" />
              Paste URL Gambar ({urlModalSlot === 'kemasan' ? 'Gambar 1' : urlModalSlot === 'loose' ? 'Gambar 2' : 'Latar Belakang'})
            </h3>
            <p className="text-xs text-slate-500">
              Salin tautan gambar dari Google Gambar, supplier, atau marketplace lain, lalu tempel di sini:
            </p>
            <input
              type="url"
              value={urlInput}
              onChange={e => setUrlInput(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              autoFocus
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  setUrlModalSlot(null);
                  setUrlInput('');
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                onClick={handleFetchUrl}
                disabled={isFetchingUrl || !urlInput.trim()}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50 flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                {isFetchingUrl ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                {isFetchingUrl ? 'Mengambil...' : 'Gunakan Gambar'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
