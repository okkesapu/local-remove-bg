import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Eye,
  Scissors,
  RotateCcw,
  Upload,
  HelpCircle,
  Copy,
  Download,
  Sparkles,
  Check,
} from 'lucide-react';
import type { BgMode, DeviceType, HardwareInfo, ProcessSettings } from '../types';
import { runBrowserRemoveBg } from '../engine/browserRemoveBg';

type ActionMode = 'none' | 'erase' | 'restore';
type MagicRipple = { id: number; x: number; y: number; kind: 'erase' | 'restore' };

interface StudioWorkspaceProps {
  hardware: HardwareInfo | null;
  selectedDevice: DeviceType;
  onInferenceComplete?: (ms: number) => void;
}

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%), ' +
    'linear-gradient(-45deg, rgba(128,128,128,0.14) 25%, transparent 25%), ' +
    'linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.14) 75%), ' +
    'linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.14) 75%)',
  backgroundSize: '20px 20px',
  backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image'));
    img.src = src;
  });
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  hardware,
  selectedDevice,
  onInferenceComplete,
}) => {
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState(false);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [bgMode, setBgMode] = useState<BgMode>('transparent');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [blurRadius, setBlurRadius] = useState(15);
  const [refineEdges, setRefineEdges] = useState(true);
  const [maskThreshold, setMaskThreshold] = useState(0.5);
  const [cleanInnerCutouts, setCleanInnerCutouts] = useState(false);
  const [outputFormat, setOutputFormat] = useState<'png' | 'webp'>('png');
  const [customBgFile, setCustomBgFile] = useState<File | null>(null);

  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasResult, setHasResult] = useState(false);
  const [baseResultUrl, setBaseResultUrl] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<{ device: string; ms: number } | null>(null);

  const [activeAction, setActiveAction] = useState<ActionMode>('none');
  const [magicEnabled, setMagicEnabled] = useState(false);
  const [brushSize, setBrushSize] = useState(28);
  const [magicTolerance, setMagicTolerance] = useState(32);
  const [undoStack, setUndoStack] = useState<ImageData[]>([]);
  const [magicRipples, setMagicRipples] = useState<MagicRipple[]>([]);
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [brushCursor, setBrushCursor] = useState({
    visible: false,
    x: 0,
    y: 0,
    diameter: 28,
  });
  const [contextMenu, setContextMenu] = useState({ visible: false, x: 0, y: 0 });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const customBgInputRef = useRef<HTMLInputElement | null>(null);
  const resultCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceImageDataRef = useRef<ImageData | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const requestSeqRef = useRef(0);
  const rippleSeqRef = useRef(0);
  const onInferenceCompleteRef = useRef(onInferenceComplete);
  useEffect(() => {
    onInferenceCompleteRef.current = onInferenceComplete;
  }, [onInferenceComplete]);
  const settingsChangedAfterLoadRef = useRef(false);

  const initResultCanvas = useCallback(
    async (resultUrl: string, origDataUrl: string) => {
      const canvas = resultCanvasRef.current;
      if (!canvas) return;
      const [resImg, srcImg] = await Promise.all([
        loadHtmlImage(resultUrl),
        loadHtmlImage(origDataUrl),
      ]);
      canvas.width = resImg.naturalWidth;
      canvas.height = resImg.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(resImg, 0, 0);

      const offscreen = document.createElement('canvas');
      offscreen.width = canvas.width;
      offscreen.height = canvas.height;
      const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
      if (offCtx) {
        offCtx.drawImage(srcImg, 0, 0, canvas.width, canvas.height);
        sourceImageDataRef.current = offCtx.getImageData(0, 0, canvas.width, canvas.height);
      }
      setUndoStack([]);
    },
    [],
  );

  const runProcess = useCallback(
    async (file: File, origDataUrl: string) => {
      const mySeq = ++requestSeqRef.current;
      setProcessing(true);
      setErrorMsg(null);
      try {
        const settings: ProcessSettings & { clean_inner_cutouts?: boolean } = {
          device: selectedDevice,
          refine_edges: refineEdges,
          mask_threshold: maskThreshold,
          bg_mode: bgMode,
          bg_color: bgColor,
          blur_radius: blurRadius,
          output_format: outputFormat,
          custom_bg_file: customBgFile,
          clean_inner_cutouts: cleanInnerCutouts,
        };

        let outUrl: string;
        let deviceLabel: string;
        let inferMs: number;

        if (hardware) {
          const form = new FormData();
          form.append('file', file);
          form.append('device', selectedDevice);
          form.append('refine_edges', String(refineEdges));
          form.append('mask_threshold', String(maskThreshold));
          form.append('bg_mode', bgMode === 'color' ? 'solid' : bgMode);
          form.append('bg_color', bgColor);
          form.append('blur_radius', String(blurRadius));
          form.append('output_format', outputFormat);
          if (bgMode === 'image' && customBgFile) {
            form.append('custom_bg', customBgFile);
          }
          const res = await fetch('/api/v1/remove-bg', { method: 'POST', body: form });
          if (!res.ok) throw new Error(`Server error (${res.status})`);
          const blob = await res.blob();
          outUrl = await readFileAsDataUrl(
            new File([blob], 'result', { type: blob.type || 'image/png' }),
          );
          deviceLabel = res.headers.get('X-Inference-Device') || selectedDevice;
          inferMs = Number(res.headers.get('X-Inference-Time-Ms') || 0);
        } else {
          const browserRes = await runBrowserRemoveBg(file, origDataUrl, settings);
          outUrl = browserRes.dataUrl;
          deviceLabel = browserRes.deviceLabel;
          inferMs = browserRes.inferenceMs;
        }

        if (mySeq !== requestSeqRef.current) return;
        setBaseResultUrl(outUrl);
        setHasResult(true);
        setMetrics({ device: deviceLabel, ms: inferMs });
        onInferenceCompleteRef.current?.(inferMs);
        requestAnimationFrame(() => {
          void initResultCanvas(outUrl, origDataUrl);
        });
      } catch (err) {
        if (mySeq === requestSeqRef.current) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (mySeq === requestSeqRef.current) {
          setProcessing(false);
        }
      }
    },
    [
      bgColor,
      bgMode,
      blurRadius,
      cleanInnerCutouts,
      customBgFile,
      hardware,
      initResultCanvas,
      maskThreshold,
      outputFormat,
      refineEdges,
      selectedDevice,
    ],
  );

  const runProcessRef = useRef(runProcess);
  useEffect(() => {
    runProcessRef.current = runProcess;
  }, [runProcess]);

  const loadInputFile = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Format file harus PNG, JPG, atau WEBP.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg('Ukuran gambar maksimal 20 MB.');
      return;
    }
    const url = await readFileAsDataUrl(file);
    settingsChangedAfterLoadRef.current = false;
    setSourceFile(file);
    setSourceDataUrl(url);
    setHasResult(false);
    setBaseResultUrl(null);
    setMetrics(null);
    setUndoStack([]);
    sourceImageDataRef.current = null;
    void runProcessRef.current(file, url);
  }, []);

  useEffect(() => {
    if (!sourceFile || !sourceDataUrl) return;
    if (!settingsChangedAfterLoadRef.current) {
      settingsChangedAfterLoadRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      void runProcessRef.current(sourceFile, sourceDataUrl);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    bgColor,
    bgMode,
    blurRadius,
    cleanInnerCutouts,
    customBgFile,
    maskThreshold,
    outputFormat,
    refineEdges,
    selectedDevice,
    sourceDataUrl,
    sourceFile,
  ]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            void loadInputFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadInputFile]);

  const undoEdit = useCallback(() => {
    const canvas = resultCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    ctx.putImageData(prev, 0, 0);
  }, [undoStack]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undoStack.length > 0) {
        e.preventDefault();
        undoEdit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoEdit, undoStack.length]);

  const canvasCursorClass = useMemo(() => {
    if (activeAction === 'none') return 'cursor-default';
    if (magicEnabled) return 'cursor-crosshair';
    return 'cursor-none';
  }, [activeAction, magicEnabled]);

  const canvasPointFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = resultCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * canvas.height);
    return {
      x: Math.max(0, Math.min(canvas.width - 1, x)),
      y: Math.max(0, Math.min(canvas.height - 1, y)),
    };
  };

  const updateBrushCursor = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = resultCanvasRef.current;
    if (!canvas || activeAction === 'none' || magicEnabled) {
      setBrushCursor((c) => (c.visible ? { ...c, visible: false } : c));
      return;
    }
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const radius = Math.max(2, Math.round((brushSize / 2) * (canvas.width / 512)));
    const diameter = Math.max(8, Math.round((radius * 2 * rect.width) / canvas.width));
    setBrushCursor({ visible: true, x: e.clientX, y: e.clientY, diameter });
  };

  const applyBrushStroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = resultCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx || activeAction === 'none') return;
    const radius = Math.max(2, Math.round((brushSize / 2) * (canvas.width / 512)));
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    const srcData = sourceImageDataRef.current?.data;
    const isErase = activeAction === 'erase';
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(1, radius / 3)));
    const r2 = radius * radius;

    for (let s = 0; s <= steps; s++) {
      const cx = Math.round(from.x + (dx * s) / steps);
      const cy = Math.round(from.y + (dy * s) / steps);
      const minX = Math.max(0, cx - radius);
      const maxX = Math.min(canvas.width - 1, cx + radius);
      const minY = Math.max(0, cy - radius);
      const maxY = Math.min(canvas.height - 1, cy + radius);
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r2) continue;
          const idx = (y * canvas.width + x) * 4;
          if (isErase) {
            data[idx + 3] = 0;
          } else if (srcData) {
            data[idx] = srcData[idx];
            data[idx + 1] = srcData[idx + 1];
            data[idx + 2] = srcData[idx + 2];
            data[idx + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  };

  const applyMagicFloodFill = (startX: number, startY: number, restore: boolean) => {
    const canvas = resultCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    const srcImgData = sourceImageDataRef.current;
    if (!canvas || !ctx) return;
    if (restore && !srcImgData) return;

    const w = canvas.width;
    const h = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const refData = restore && srcImgData ? srcImgData.data : data;
    const seedIdx = (startY * w + startX) * 4;
    if (!restore && data[seedIdx + 3] < 5) return;

    const sr = refData[seedIdx];
    const sg = refData[seedIdx + 1];
    const sb = refData[seedIdx + 2];
    const tolSq = magicTolerance * magicTolerance * 3;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    queue[tail++] = startY * w + startX;
    visited[startY * w + startX] = 1;

    while (head < tail) {
      const pos = queue[head++];
      const idx = pos * 4;
      const dr = refData[idx] - sr;
      const dg = refData[idx + 1] - sg;
      const db = refData[idx + 2] - sb;
      if (dr * dr + dg * dg + db * db > tolSq) continue;

      if (restore && srcImgData) {
        data[idx] = refData[idx];
        data[idx + 1] = refData[idx + 1];
        data[idx + 2] = refData[idx + 2];
        data[idx + 3] = 255;
      } else {
        if (data[idx + 3] < 5) continue;
        data[idx + 3] = 0;
      }

      const x = pos % w;
      const y = (pos - x) / w;
      if (x > 0 && !visited[pos - 1]) {
        visited[pos - 1] = 1;
        queue[tail++] = pos - 1;
      }
      if (x + 1 < w && !visited[pos + 1]) {
        visited[pos + 1] = 1;
        queue[tail++] = pos + 1;
      }
      if (y > 0 && !visited[pos - w]) {
        visited[pos - w] = 1;
        queue[tail++] = pos - w;
      }
      if (y + 1 < h && !visited[pos + w]) {
        visited[pos + w] = 1;
        queue[tail++] = pos + w;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  };

  const getActiveResultDataUrl = (): string | null => {
    const canvas = resultCanvasRef.current;
    if (canvas && hasResult && canvas.width > 0) {
      const mime = outputFormat === 'webp' ? 'image/webp' : 'image/png';
      return canvas.toDataURL(mime, 0.92);
    }
    return baseResultUrl;
  };

  const copyResult = async () => {
    const url = getActiveResultDataUrl();
    if (!url) return;
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
      setCopiedFeedback(true);
      window.setTimeout(() => setCopiedFeedback(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Clipboard copy failed');
    }
  };

  const downloadResult = () => {
    const url = getActiveResultDataUrl();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    const stem = (sourceFile?.name || 'image').replace(/\.[^.]+$/, '');
    a.download = `${stem}-nobg.${outputFormat}`;
    a.click();
  };

  return (
    <div
      className="flex flex-col gap-4 h-[calc(100vh-8.5rem)] min-h-[540px]"
      onClick={() => setContextMenu((c) => (c.visible ? { ...c, visible: false } : c))}
    >
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-sm text-rose-500 dark:text-rose-400">
          {errorMsg}
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-row gap-4 overflow-hidden">
        <aside className="shrink-0 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 transition-all duration-200 overflow-hidden">
          {!sidebarExpanded ? (
            <div className="w-14 flex flex-col items-center py-3 gap-2.5 h-full">
              <button
                type="button"
                title="Expand Studio Controls"
                onClick={() => setSidebarExpanded(true)}
                className="flex size-10 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <SlidersHorizontal className="size-5" />
              </button>
              <div className="w-7 h-px bg-slate-200 dark:bg-slate-800" />
              <button
                type="button"
                title="Normal Mode"
                onClick={() => setActiveAction('none')}
                className={`flex size-10 items-center justify-center rounded-lg ${
                  activeAction === 'none'
                    ? 'bg-blue-500/15 text-blue-500'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Eye className="size-5" />
              </button>
              <button
                type="button"
                title="Erase Mode"
                onClick={() => setActiveAction('erase')}
                className={`flex size-10 items-center justify-center rounded-lg ${
                  activeAction === 'erase'
                    ? 'bg-rose-500/20 text-rose-500'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Scissors className="size-5" />
              </button>
              <button
                type="button"
                title="Restore Mode"
                onClick={() => setActiveAction('restore')}
                className={`flex size-10 items-center justify-center rounded-lg ${
                  activeAction === 'restore'
                    ? 'bg-emerald-500/20 text-emerald-500'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <RotateCcw className="size-5" />
              </button>
            </div>
          ) : (
            <div className="w-72 flex flex-col gap-4 p-4 h-full overflow-y-auto">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-800">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <SlidersHorizontal className="size-4 text-slate-500" />
                  <span>Studio Controls</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSidebarExpanded(false)}
                  className="flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="size-4" />
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <button
                  type="button"
                  onClick={() => setSettingsExpanded((v) => !v)}
                  className="flex items-center justify-between w-full text-sm font-semibold"
                >
                  <span>Settings</span>
                  {settingsExpanded ? (
                    <ChevronDown className="size-4" />
                  ) : (
                    <ChevronRight className="size-4" />
                  )}
                </button>

                {settingsExpanded && (
                  <div className="flex flex-col gap-3.5 pt-3 mt-3 border-t border-slate-200 dark:border-slate-800 text-sm">
                    <div>
                      <label className="block font-medium mb-1.5">Background Mode</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            ['transparent', 'Transparent'],
                            ['color', 'Solid Color'],
                            ['blur', 'Blur BG'],
                            ['image', 'Custom Image'],
                          ] as const
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setBgMode(val)}
                            className={`h-9 rounded-lg border font-medium ${
                              bgMode === val
                                ? 'border-blue-500 bg-blue-500/15 text-blue-500'
                                : 'border-slate-200 dark:border-slate-700 text-slate-500'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {bgMode === 'color' && (
                      <div className="flex items-center justify-between">
                        <label className="font-medium">Color</label>
                        <input
                          type="color"
                          value={bgColor}
                          onChange={(e) => setBgColor(e.target.value)}
                          className="h-8 w-11 rounded border border-slate-300 dark:border-slate-700"
                        />
                      </div>
                    )}

                    {bgMode === 'blur' && (
                      <div>
                        <div className="flex justify-between mb-1 tabular-nums">
                          <span className="font-medium">Blur Radius</span>
                          <span>{blurRadius}px</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={50}
                          value={blurRadius}
                          onChange={(e) => setBlurRadius(Number(e.target.value))}
                          className="w-full"
                        />
                      </div>
                    )}

                    {bgMode === 'image' && (
                      <div>
                        <button
                          type="button"
                          onClick={() => customBgInputRef.current?.click()}
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-left truncate"
                        >
                          {customBgFile?.name || 'Select background image...'}
                        </button>
                        <input
                          ref={customBgInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => setCustomBgFile(e.target.files?.[0] || null)}
                        />
                      </div>
                    )}

                    <label className="flex items-center justify-between cursor-pointer">
                      <span
                        className="flex items-center gap-1.5 font-medium"
                        title="Smooths cutout borders and tightens edge contrast to reduce jagged lines and background color halo."
                      >
                        <span>Refine Edges</span>
                        <HelpCircle className="size-4 text-slate-400" />
                      </span>
                      <input
                        type="checkbox"
                        checked={refineEdges}
                        onChange={(e) => setRefineEdges(e.target.checked)}
                        className="size-4"
                      />
                    </label>

                    <div>
                      <div className="flex justify-between mb-1 tabular-nums">
                        <span
                          className="flex items-center gap-1.5 font-medium"
                          title="Controls foreground cutoff sensitivity when Refine Edges is enabled. Lower values preserve fine details like hair; higher values trim leftover background aggressively."
                        >
                          <span>Mask Threshold</span>
                          <HelpCircle className="size-4 text-slate-400" />
                        </span>
                        <span className="font-mono">{maskThreshold.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={maskThreshold}
                        onChange={(e) => setMaskThreshold(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>

                    <label className="flex items-center justify-between cursor-pointer">
                      <span
                        className="flex items-center gap-1.5 font-medium"
                        title="Removes enclosed background-colored holes (e.g. packaging peg holes). Keep OFF for white subjects on white backgrounds."
                      >
                        <span>Clean Inner Cutouts</span>
                        <HelpCircle className="size-4 text-slate-400" />
                      </span>
                      <input
                        type="checkbox"
                        checked={cleanInnerCutouts}
                        onChange={(e) => setCleanInnerCutouts(e.target.checked)}
                        className="size-4"
                      />
                    </label>

                    <div>
                      <label className="block font-medium mb-1">Output Format</label>
                      <select
                        value={outputFormat}
                        onChange={(e) => setOutputFormat(e.target.value as 'png' | 'webp')}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
                      >
                        <option value="png">PNG (Lossless Alpha)</option>
                        <option value="webp">WEBP</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-3.5 text-sm">
                <div className="font-semibold">Touch-Up Mode</div>
                <div className="grid grid-cols-3 rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveAction('none')}
                    className={`h-8 rounded-md font-medium ${
                      activeAction === 'none' ? 'bg-blue-500/15 text-blue-500' : 'text-slate-500'
                    }`}
                  >
                    Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAction('erase')}
                    className={`h-8 rounded-md font-medium ${
                      activeAction === 'erase' ? 'bg-rose-500/20 text-rose-500' : 'text-slate-500'
                    }`}
                  >
                    Erase
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAction('restore')}
                    className={`h-8 rounded-md font-medium ${
                      activeAction === 'restore'
                        ? 'bg-emerald-500/20 text-emerald-500'
                        : 'text-slate-500'
                    }`}
                  >
                    Restore
                  </button>
                </div>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-medium">Magic (Auto)</span>
                  <input
                    type="checkbox"
                    checked={magicEnabled}
                    onChange={(e) => setMagicEnabled(e.target.checked)}
                    className="size-4"
                  />
                </label>

                {!magicEnabled ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between tabular-nums">
                      <span className="font-medium">Brush Size</span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-block rounded-full border ${
                            activeAction === 'restore'
                              ? 'border-emerald-400 bg-emerald-400/20'
                              : 'border-rose-400 bg-rose-400/20'
                          }`}
                          style={{
                            width: Math.max(8, Math.min(26, Math.round(brushSize / 4))),
                            height: Math.max(8, Math.min(26, Math.round(brushSize / 4))),
                          }}
                        />
                        <span className="font-mono">{brushSize}px</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={100}
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex justify-between tabular-nums">
                      <span className="font-medium">Magic Tolerance</span>
                      <span className="font-mono">{magicTolerance}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={80}
                      value={magicTolerance}
                      onChange={(e) => setMagicTolerance(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!hasResult || undoStack.length === 0}
                    onClick={undoEdit}
                    className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 font-medium disabled:opacity-40"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    disabled={!hasResult || !baseResultUrl || !sourceDataUrl}
                    onClick={() => {
                      if (baseResultUrl && sourceDataUrl) {
                        void initResultCanvas(baseResultUrl, sourceDataUrl);
                      }
                    }}
                    className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 font-medium disabled:opacity-40"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>

        <div className="flex-1 min-w-0 flex flex-col gap-4 min-h-0">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 min-h-0">
            <div className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 overflow-hidden min-h-0">
              <div className="flex items-center justify-between h-11 shrink-0 px-4 border-b border-slate-200 dark:border-slate-800 text-sm">
                <span className="font-medium text-slate-600 dark:text-slate-300 truncate">
                  Original{sourceFile ? ` · ${sourceFile.name}` : ''}
                </span>
                {sourceDataUrl && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-sm font-medium text-blue-500 hover:underline shrink-0 ml-2"
                  >
                    Change Image
                  </button>
                )}
              </div>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void loadInputFile(f);
                }}
                onClick={() => {
                  if (!sourceDataUrl) fileInputRef.current?.click();
                }}
                className={`flex-1 flex items-center justify-center p-4 min-h-0 ${
                  isDragging
                    ? 'bg-blue-500/10 border-2 border-dashed border-blue-500'
                    : 'bg-slate-50 dark:bg-slate-950/50'
                } ${!sourceDataUrl ? 'cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-900' : ''}`}
              >
                {sourceDataUrl ? (
                  <img
                    src={sourceDataUrl}
                    alt="Original"
                    className="max-h-full max-w-full w-auto h-auto rounded shadow-sm"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-3 text-center p-6">
                    <Upload className="size-10 text-slate-400" />
                    <span className="text-sm font-medium">
                      Drop image here, click to upload, or paste (Ctrl+V)
                    </span>
                    <span className="text-sm text-slate-500">
                      {hardware ? 'Runs on Local Intel NPU' : 'Runs 100% in Browser (WebGPU / WASM)'}
                    </span>
                  </div>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void loadInputFile(f);
                }}
              />
            </div>

            <div className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 overflow-hidden min-h-0">
              <div className="flex items-center justify-between h-11 shrink-0 px-4 border-b border-slate-200 dark:border-slate-800 text-sm tabular-nums">
                <span className="font-medium text-slate-600 dark:text-slate-300">Result</span>
                {metrics && !processing ? (
                  <span className="font-mono text-sm text-blue-500">
                    {metrics.device} · {metrics.ms.toFixed(0)}ms
                  </span>
                ) : processing ? (
                  <span className="text-sm font-medium text-blue-500 animate-pulse">
                    Processing...
                  </span>
                ) : null}
              </div>

              <div
                className="flex-1 flex items-center justify-center p-4 min-h-0 relative overflow-hidden"
                style={CHECKERBOARD_STYLE}
              >
                <canvas
                  ref={resultCanvasRef}
                  style={{ display: hasResult ? 'block' : 'none' }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (hasResult) setContextMenu({ visible: true, x: e.clientX, y: e.clientY });
                  }}
                  onPointerEnter={updateBrushCursor}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || activeAction === 'none') return;
                    const pt = canvasPointFromEvent(e);
                    if (!pt) return;
                    const canvas = resultCanvasRef.current;
                    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
                    if (canvas && ctx) {
                      const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
                      setUndoStack((s) => [...s.slice(-19), snap]);
                    }
                    if (magicEnabled) {
                      const isRestore = activeAction === 'restore';
                      const id = ++rippleSeqRef.current;
                      setMagicRipples((r) => [
                        ...r,
                        { id, x: e.clientX, y: e.clientY, kind: isRestore ? 'restore' : 'erase' },
                      ]);
                      window.setTimeout(
                        () => setMagicRipples((r) => r.filter((x) => x.id !== id)),
                        380,
                      );
                      applyMagicFloodFill(pt.x, pt.y, isRestore);
                      return;
                    }
                    isDrawingRef.current = true;
                    lastPointRef.current = pt;
                    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
                    updateBrushCursor(e);
                    applyBrushStroke(pt, pt);
                  }}
                  onPointerMove={(e) => {
                    updateBrushCursor(e);
                    if (!isDrawingRef.current || !lastPointRef.current) return;
                    const pt = canvasPointFromEvent(e);
                    if (!pt) return;
                    applyBrushStroke(lastPointRef.current, pt);
                    lastPointRef.current = pt;
                  }}
                  onPointerUp={() => {
                    isDrawingRef.current = false;
                    lastPointRef.current = null;
                  }}
                  onPointerLeave={() => {
                    isDrawingRef.current = false;
                    lastPointRef.current = null;
                    setBrushCursor((c) => ({ ...c, visible: false }));
                  }}
                  className={`max-h-full max-w-full w-auto h-auto rounded shadow-sm touch-none transition-opacity duration-200 ${canvasCursorClass} ${
                    processing ? 'opacity-45' : 'opacity-100'
                  }`}
                />

                {processing && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                    <div className="scan-sweep-line" />
                    <div className="relative z-10 flex items-center gap-2.5 px-4 py-2 rounded-full border border-blue-500/40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm shadow-lg text-sm font-medium">
                      <Sparkles className="size-4 text-blue-500 animate-spin" />
                      <span>
                        {hardware ? `Removing background on ${selectedDevice}...` : 'Removing background in Browser...'}
                      </span>
                    </div>
                  </div>
                )}

                {!hasResult && !processing && (
                  <span className="text-sm text-slate-500">
                    Upload or drop an image on the left to start
                  </span>
                )}

                {brushCursor.visible && activeAction !== 'none' && !magicEnabled && hasResult && (
                  <div
                    className={`pointer-events-none fixed z-40 rounded-full border-2 -translate-x-1/2 -translate-y-1/2 ${
                      activeAction === 'erase'
                        ? 'border-rose-400 bg-rose-400/15'
                        : 'border-emerald-400 bg-emerald-400/15'
                    }`}
                    style={{
                      left: brushCursor.x,
                      top: brushCursor.y,
                      width: brushCursor.diameter,
                      height: brushCursor.diameter,
                    }}
                  />
                )}

                {magicRipples.map((ripple) => (
                  <div
                    key={ripple.id}
                    className={`magic-ripple pointer-events-none fixed z-40 rounded-full border-2 -translate-x-1/2 -translate-y-1/2 ${
                      ripple.kind === 'erase'
                        ? 'border-rose-400 bg-rose-400/20'
                        : 'border-emerald-400 bg-emerald-400/20'
                    }`}
                    style={{ left: ripple.x, top: ripple.y }}
                  />
                ))}
              </div>
            </div>
          </div>

          {hasResult && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 text-sm">
              {copiedFeedback ? (
                <span className="flex items-center gap-1.5 font-medium text-emerald-500">
                  <Check className="size-4" /> Copied to clipboard (ready to paste).
                </span>
              ) : (
                <span className="text-slate-500">
                  Right-click result to copy, or use Touch-Up Mode on the left.
                </span>
              )}
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => void copyResult()}
                  className="flex items-center gap-2 h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  <Copy className="size-4" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={downloadResult}
                  className="flex items-center gap-2 h-9 px-4 rounded-lg bg-blue-600 text-white hover:bg-blue-500 font-medium"
                >
                  <Download className="size-4" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {contextMenu.visible && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1.5 text-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              setContextMenu((c) => ({ ...c, visible: false }));
              void copyResult();
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
          >
            <Copy className="size-4" />
            <span>Copy Image</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setContextMenu((c) => ({ ...c, visible: false }));
              downloadResult();
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
          >
            <Download className="size-4" />
            <span>Download</span>
          </button>
        </div>
      )}
    </div>
  );
};
