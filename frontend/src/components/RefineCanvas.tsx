import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Eraser,
  Paintbrush,
  Scissors,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Maximize,
  Check,
  Zap,
  Sparkles,
  Crosshair,
  Info
} from 'lucide-react';

interface RefineCanvasProps {
  originalUrl: string;
  cutoutUrl: string;
  onSave: (refinedBlobUrl: string) => void;
  onCancel: () => void;
}

type ToolMode = 'erase' | 'restore' | 'lasso';
type PreviewBg = 'checkerboard' | 'white' | 'dark' | 'overlay';

export const RefineCanvas: React.FC<RefineCanvasProps> = ({
  originalUrl,
  cutoutUrl,
  onSave,
  onCancel
}) => {
  // Tool state
  const [mode, setMode] = useState<ToolMode>('erase');
  const [isSmartMode, setIsSmartMode] = useState<boolean>(true); // Smart Magic Brush active by default
  const [brushSize, setBrushSize] = useState<number>(28);
  const [brushSoftness, setBrushSoftness] = useState<number>(20); // 0 to 100
  const [colorTolerance, setColorTolerance] = useState<number>(25); // 5 to 60 %
  const [previewBg, setPreviewBg] = useState<PreviewBg>('checkerboard');
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // History stack for Undo / Redo
  const [history, setHistory] = useState<ImageData[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  // References
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const origImgRef = useRef<HTMLImageElement | null>(null);
  const cutoutImgRef = useRef<HTMLImageElement | null>(null);

  // Offscreen canvas holding original image data for fast color sampling
  const origDataRef = useRef<ImageData | null>(null);

  const isDrawing = useRef<boolean>(false);
  const isPanning = useRef<boolean>(false);
  const lastMousePos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const seedColorRef = useRef<{ r: number; g: number; b: number } | null>(null);
  const [lassoPoints, setLassoPoints] = useState<{ x: number; y: number }[]>([]);
  const lassoPointsRef = useRef<{ x: number; y: number }[]>([]);

  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Push current canvas state to history stack
  const saveStateToHistory = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setHistory((prev) => {
      const trimmed = prev.slice(0, historyIndex + 1);
      if (trimmed.length >= 20) trimmed.shift(); // Max 20 snapshots
      return [...trimmed, snapshot];
    });
    setHistoryIndex((prev) => Math.min(prev + 1, 19));
  }, [historyIndex]);

  // Load and initialize images onto the canvas and offscreen buffer
  useEffect(() => {
    const orig = new Image();
    orig.crossOrigin = 'anonymous';
    orig.src = originalUrl;

    const cutout = new Image();
    cutout.crossOrigin = 'anonymous';
    cutout.src = cutoutUrl;

    let loadedCount = 0;
    const handleLoad = () => {
      loadedCount++;
      if (loadedCount === 2) {
        origImgRef.current = orig;
        cutoutImgRef.current = cutout;

        const canvas = canvasRef.current;
        if (!canvas) return;

        canvas.width = orig.naturalWidth || 800;
        canvas.height = orig.naturalHeight || 600;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(cutout, 0, 0, canvas.width, canvas.height);

        // Capture original image pixel buffer for fast color matching
        const offCanvas = document.createElement('canvas');
        offCanvas.width = canvas.width;
        offCanvas.height = canvas.height;
        const offCtx = offCanvas.getContext('2d');
        if (offCtx) {
          offCtx.drawImage(orig, 0, 0, canvas.width, canvas.height);
          origDataRef.current = offCtx.getImageData(0, 0, canvas.width, canvas.height);
        }

        // Initial snapshot
        const initialData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        setHistory([initialData]);
        setHistoryIndex(0);
      }
    };

    orig.onload = handleLoad;
    cutout.onload = handleLoad;
  }, [originalUrl, cutoutUrl]);

  // Undo / Redo
  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const newIdx = historyIndex - 1;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.putImageData(history[newIdx], 0, 0);
    setHistoryIndex(newIdx);
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const newIdx = historyIndex + 1;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.putImageData(history[newIdx], 0, 0);
    setHistoryIndex(newIdx);
  }, [history, historyIndex]);

  const isSpaceDown = useRef<boolean>(false);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpaceDown.current = true;
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'e' || e.key === 'E') {
        setMode('erase');
      } else if (e.key === 'r' || e.key === 'R') {
        setMode('restore');
      } else if (e.key === 's' || e.key === 'S') {
        setIsSmartMode((sm) => !sm);
      } else if (e.key === '[') {
        setBrushSize((s) => Math.max(5, s - 5));
      } else if (e.key === ']') {
        setBrushSize((s) => Math.min(100, s + 5));
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpaceDown.current = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [handleUndo, handleRedo]);

  // Convert client coordinates to image canvas coordinates
  const getCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  };

  // Standard brush stroke
  const drawStandardBrush = (x: number, y: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    const radius = brushSize;
    const softnessRatio = brushSoftness / 100;

    if (mode === 'erase') {
      ctx.globalCompositeOperation = 'destination-out';
      if (softnessRatio > 0.05) {
        const radGrad = ctx.createRadialGradient(
          x, y, radius * (1 - softnessRatio),
          x, y, radius
        );
        radGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
        radGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = radGrad;
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 1)';
      }
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const origImg = origImgRef.current;
      if (origImg) {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(origImg, 0, 0, canvas.width, canvas.height);
      }
    }
    ctx.restore();
  };

  // Smart Magic Brush: Color-difference bounded erasing
  const drawSmartBrush = (cx: number, cy: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !origDataRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const radius = brushSize;
    const r2 = radius * radius;

    // Define localized sub-region
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(w - 1, Math.ceil(cx + radius));
    const minY = Math.max(0, Math.floor(cy - radius));
    const maxY = Math.min(h - 1, Math.ceil(cy + radius));

    const regionW = maxX - minX + 1;
    const regionH = maxY - minY + 1;
    if (regionW <= 0 || regionH <= 0) return;

    const origBuffer = origDataRef.current.data;
    const currentRegion = ctx.getImageData(minX, minY, regionW, regionH);
    const currData = currentRegion.data;

    // Sample seed color on first click if not set
    if (!seedColorRef.current) {
      const centerIdx = (Math.floor(cy) * w + Math.floor(cx)) * 4;
      seedColorRef.current = {
        r: origBuffer[centerIdx],
        g: origBuffer[centerIdx + 1],
        b: origBuffer[centerIdx + 2]
      };
    }

    const seed = seedColorRef.current;
    const tolDistance = (colorTolerance / 100) * 441.67; // max Euclidean dist = sqrt(3 * 255^2) = 441.67
    const tolDistanceSq = tolDistance * tolDistance;

    for (let py = minY; py <= maxY; py++) {
      const dy = py - cy;
      const dy2 = dy * dy;

      for (let px = minX; px <= maxX; px++) {
        const dx = px - cx;
        const distSq = dx * dx + dy2;

        if (distSq <= r2) {
          const globalIdx = (py * w + px) * 4;
          const localIdx = ((py - minY) * regionW + (px - minX)) * 4;

          const origR = origBuffer[globalIdx];
          const origG = origBuffer[globalIdx + 1];
          const origB = origBuffer[globalIdx + 2];

          // Compute color difference from seed
          const diffR = origR - seed.r;
          const diffG = origG - seed.g;
          const diffB = origB - seed.b;
          const colorDistSq = diffR * diffR + diffG * diffG + diffB * diffB;

          // If color is similar to the seed background color
          if (colorDistSq <= tolDistanceSq) {
            if (mode === 'erase') {
              // Erase this background pixel
              currData[localIdx + 3] = 0;
            } else {
              // Restore original pixel
              currData[localIdx] = origR;
              currData[localIdx + 1] = origG;
              currData[localIdx + 2] = origB;
              currData[localIdx + 3] = 255;
            }
          }
        }
      }
    }

    ctx.putImageData(currentRegion, minX, minY);
  };

  // Route brush stroke to standard or smart engine
  const executeBrushStroke = (x: number, y: number) => {
    if (isSmartMode) {
      drawSmartBrush(x, y);
    } else {
      drawStandardBrush(x, y);
    }
  };

  // Mouse / Pointer handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || isSpaceDown.current) {
      isPanning.current = true;
      lastMousePos.current = { x: e.clientX, y: e.clientY };
      return;
    }

    if (e.button !== 0) return; // Left click only for brush

    isDrawing.current = true;
    seedColorRef.current = null; // Reset seed on new stroke
    const coords = getCanvasCoords(e.clientX, e.clientY);

    if (mode === 'lasso') {
      lassoPointsRef.current = [coords];
      setLassoPoints([coords]);
    } else {
      executeBrushStroke(coords.x, coords.y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (containerRef.current) {
      const contRect = containerRef.current.getBoundingClientRect();
      setCursorPos({
        x: e.clientX - contRect.left,
        y: e.clientY - contRect.top,
        visible: true
      });
    }

    if (isPanning.current) {
      const dx = e.clientX - lastMousePos.current.x;
      const dy = e.clientY - lastMousePos.current.y;
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      lastMousePos.current = { x: e.clientX, y: e.clientY };
      return;
    }

    if (!isDrawing.current) return;
    const coords = getCanvasCoords(e.clientX, e.clientY);

    if (mode === 'lasso') {
      lassoPointsRef.current.push(coords);
      setLassoPoints([...lassoPointsRef.current]);
    } else {
      executeBrushStroke(coords.x, coords.y);
    }
  };

  const handlePointerUp = () => {
    if (isDrawing.current) {
      isDrawing.current = false;
      seedColorRef.current = null;

      if (mode === 'lasso') {
        const pts = lassoPointsRef.current;
        if (pts.length >= 3 && canvasRef.current) {
          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
              ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.closePath();
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = 'black';
            ctx.fill();
            ctx.restore();
            showToast('✓ Area seleksi lasso berhasil dipotong!');
          }
        }
        lassoPointsRef.current = [];
        setLassoPoints([]);
      }

      saveStateToHistory();
    }
    isPanning.current = false;
  };

  const handlePointerLeave = () => {
    if (isDrawing.current) {
      isDrawing.current = false;
      seedColorRef.current = null;
      lassoPointsRef.current = [];
      setLassoPoints([]);
      saveStateToHistory();
    }
    isPanning.current = false;
    setCursorPos((prev) => ({ ...prev, visible: false }));
  };

  // 1-Click Feature: Auto-Clean Enclosed Residual Background Gaps
  const handleAutoCleanGaps = () => {
    const canvas = canvasRef.current;
    if (!canvas || !origDataRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const origData = origDataRef.current.data;

    // Sample corner colors of original image as background reference
    const corners = [
      0,
      (w - 1) * 4,
      ((h - 1) * w) * 4,
      ((h - 1) * w + (w - 1)) * 4
    ];

    const bgSamples = corners.map((idx) => ({
      r: origData[idx],
      g: origData[idx + 1],
      b: origData[idx + 2]
    }));

    const tolDistSq = Math.pow((colorTolerance / 100) * 441.67, 2);
    let cleanedCount = 0;

    // Scan for pixels that match corner background color within tolerance
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a > 20) {
        const r = origData[i];
        const g = origData[i + 1];
        const b = origData[i + 2];

        // Check if pixel matches any corner background sample
        let matchesBg = false;
        for (const bg of bgSamples) {
          const dR = r - bg.r;
          const dG = g - bg.g;
          const dB = b - bg.b;
          if (dR * dR + dG * dG + dB * dB <= tolDistSq) {
            matchesBg = true;
            break;
          }
        }

        if (matchesBg) {
          data[i + 3] = 0; // Erase residual background pixel
          cleanedCount++;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    saveStateToHistory();
    showToast(`✓ Berhasil membersihkan ${cleanedCount.toLocaleString('id-ID')} piksel sisa latar belakang!`);
  };

  // 1-Click Feature: Auto Edge Defringe (Menghilangkan Garis Halo Tipis di Sekeliling Tepi)
  const handleAutoDefringe = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Decontaminate semi-transparent edge pixels (10 < alpha < 230)
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = (y * w + x) * 4;
        const a = data[idx + 3];

        if (a > 10 && a < 230) {
          // Check neighboring opaque pixels to propagate clean interior color
          let bestNeighborIdx = -1;
          const neighbors = [
            ((y - 1) * w + x) * 4,
            ((y + 1) * w + x) * 4,
            (y * w + (x - 1)) * 4,
            (y * w + (x + 1)) * 4
          ];

          for (const nIdx of neighbors) {
            if (data[nIdx + 3] > 240) {
              bestNeighborIdx = nIdx;
              break;
            }
          }

          if (bestNeighborIdx !== -1) {
            // Replace edge halo with interior foreground color
            data[idx] = data[bestNeighborIdx];
            data[idx + 1] = data[bestNeighborIdx + 1];
            data[idx + 2] = data[bestNeighborIdx + 2];
            // Slightly suppress fringe alpha
            data[idx + 3] = Math.max(0, Math.floor(a * 0.85));
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    saveStateToHistory();
    showToast('✓ Berhasil membersihkan garis halo tepi (Defringe)!');
  };

  // Export refined image
  const handleFinish = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.toBlob((blob) => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        onSave(url);
      }
    }, 'image/png');
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col space-y-4 p-6 transition-colors relative">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-slate-900 text-white dark:bg-blue-600 shadow-2xl text-xs font-semibold flex items-center gap-2 animate-bounce">
          <Sparkles className="w-4 h-4 text-amber-300" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
        
        {/* Left: Mode Switcher (Erase vs Restore) & Smart Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          
          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
            <button
              onClick={() => setMode('erase')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                mode === 'erase'
                  ? 'bg-red-500 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Kuas Hapus: Buang sisa background (Hotkey: E)"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Hapus Latar</span>
            </button>

            <button
              onClick={() => setMode('restore')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                mode === 'restore'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Kuas Pulihkan: Kembalikan objek asli yang terpotong (Hotkey: R)"
            >
              <Paintbrush className="w-3.5 h-3.5" />
              <span>Pulihkan Objek</span>
            </button>

            <button
              onClick={() => setMode('lasso')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                mode === 'lasso'
                  ? 'bg-purple-600 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Lasso Potong: Lingkari area sisa background ramai untuk dipotong bersih sekaligus"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Lasso Potong</span>
            </button>
          </div>

          {/* Smart Magic Brush Toggle */}
          <button
            onClick={() => setIsSmartMode(!isSmartMode)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-bold border transition-all cursor-pointer ${
              isSmartMode
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-400 shadow-md shadow-amber-500/20'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
            title="Kuas Pintar: Otomatis mendeteksi kesamaan warna latar dan melindungi baju/kulit (Hotkey: S)"
          >
            <Zap className={`w-3.5 h-3.5 ${isSmartMode ? 'animate-pulse text-amber-200' : 'text-slate-400'}`} />
            <span>Kuas Pintar (Auto-Detect)</span>
          </button>

          {/* Undo / Redo */}
          <div className="flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-2">
            <button
              onClick={handleUndo}
              disabled={historyIndex <= 0}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
              title="Undo (Ctrl+Z)"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={historyIndex >= history.length - 1}
              className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
              title="Redo (Ctrl+Y)"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </div>

        </div>

        {/* Center: Sliders (Brush Size & Color Tolerance) */}
        <div className="flex flex-wrap items-center gap-4 text-xs">
          
          {/* Brush Size */}
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Ukuran:</span>
            <input
              type="range"
              min="5"
              max="100"
              value={brushSize}
              onChange={(e) => setBrushSize(parseInt(e.target.value))}
              className="w-20 accent-blue-600 cursor-pointer"
            />
            <span className="font-mono w-7 text-right font-bold text-slate-800 dark:text-slate-200">
              {brushSize}px
            </span>
          </div>

          {/* Color Tolerance Slider (Enabled when Smart Mode is active) */}
          {isSmartMode && (
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50">
              <span className="font-semibold text-amber-900 dark:text-amber-200">Toleransi Warna:</span>
              <input
                type="range"
                min="5"
                max="60"
                value={colorTolerance}
                onChange={(e) => setColorTolerance(parseInt(e.target.value))}
                className="w-20 accent-amber-500 cursor-pointer"
              />
              <span className="font-mono w-7 text-right font-bold text-amber-700 dark:text-amber-300">
                {colorTolerance}%
              </span>
            </div>
          )}

          {/* Brush Softness (when in standard mode) */}
          {!isSmartMode && (
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Kelembutan:</span>
              <input
                type="range"
                min="0"
                max="100"
                value={brushSoftness}
                onChange={(e) => setBrushSoftness(parseInt(e.target.value))}
                className="w-16 accent-blue-600 cursor-pointer"
              />
              <span className="font-mono w-7 text-right font-bold text-slate-800 dark:text-slate-200">
                {brushSoftness}%
              </span>
            </div>
          )}

          {/* Preview Background Toggle */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            <button
              onClick={() => setPreviewBg('checkerboard')}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                previewBg === 'checkerboard' ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-600' : 'text-slate-500'
              }`}
            >
              Transparan
            </button>
            <button
              onClick={() => setPreviewBg('white')}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                previewBg === 'white' ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-600' : 'text-slate-500'
              }`}
            >
              Putih
            </button>
            <button
              onClick={() => setPreviewBg('dark')}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                previewBg === 'dark' ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-600' : 'text-slate-500'
              }`}
            >
              Gelap
            </button>
            <button
              onClick={() => setPreviewBg('overlay')}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                previewBg === 'overlay' ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-600' : 'text-slate-500'
              }`}
              title="Tampilkan foto asli dengan transparansi untuk panduan"
            >
              Overlay
            </button>
          </div>

        </div>

        {/* Right: Zoom & Reset */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Perkecil"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="font-mono text-xs font-semibold px-1">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Perbesar"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Reset Zoom"
          >
            <Maximize className="w-4 h-4" />
          </button>
        </div>

      </div>

      {/* One-Click Smart Cleanup Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <Info className="w-4 h-4 text-blue-500 shrink-0" />
          <span>
            {isSmartMode
              ? 'Mode Kuas Pintar: Sapukan kuas di dekat sisa background. Warna subjek otomatis terlindungi!'
              : 'Mode Kuas Bebas: Menghapus atau memulihkan semua piksel secara manual tanpa deteksi warna.'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* One-Click Clean Enclosed Gaps Button */}
          <button
            onClick={handleAutoCleanGaps}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-slate-200 dark:border-slate-600 text-slate-800 dark:text-slate-100 font-bold shadow-sm transition-all cursor-pointer"
            title="Memindai dan melubangi sisa latar belakang yang terkurung di celah ketiak, tas, atau aksesoris"
          >
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            <span>⚡ Bersihkan Celah Otomatis</span>
          </button>

          {/* One-Click Edge Defringe Button */}
          <button
            onClick={handleAutoDefringe}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-700 hover:bg-purple-50 dark:hover:bg-purple-950/40 border border-slate-200 dark:border-slate-600 text-slate-800 dark:text-slate-100 font-bold shadow-sm transition-all cursor-pointer"
            title="Menghilangkan garis halo putih/kontras di sekeliling batas potongan"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-500" />
            <span>✨ Bersihkan Halo Tepi</span>
          </button>
        </div>
      </div>

      {/* Main Interactive Canvas Viewport */}
      <div
        ref={containerRef}
        className={`relative w-full h-[520px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 flex items-center justify-center cursor-crosshair select-none ${
          previewBg === 'checkerboard'
            ? 'bg-checkerboard'
            : previewBg === 'white'
            ? 'bg-white'
            : previewBg === 'dark'
            ? 'bg-[#0B0F17]'
            : 'bg-checkerboard'
        }`}
      >
        {/* Semi-transparent reference overlay of original image if selected */}
        {previewBg === 'overlay' && (
          <div
            className="absolute pointer-events-none transition-transform duration-75"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              opacity: 0.35
            }}
          >
            <img
              src={originalUrl}
              alt="Overlay Panduan"
              className="max-h-[480px] object-contain select-none"
            />
          </div>
        )}

        {/* Editable Layer Canvas */}
        <div
          className="relative transition-transform duration-75 flex items-center justify-center"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center'
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerLeave}
            className="max-h-[480px] object-contain touch-none shadow-lg"
          />

          {/* Realtime Live Lasso Path Preview */}
          {mode === 'lasso' && lassoPoints.length > 1 && canvasRef.current && (
            <svg
              className="absolute inset-0 pointer-events-none w-full h-full z-20"
              viewBox={`0 0 ${canvasRef.current.width} ${canvasRef.current.height}`}
            >
              <polyline
                points={lassoPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="rgba(168, 85, 247, 0.25)"
                stroke="#a855f7"
                strokeWidth="2.5"
                strokeDasharray="4 4"
              />
            </svg>
          )}
        </div>


        {/* Circular Brush Cursor Indicator */}
        {cursorPos.visible && (
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_8px_rgba(0,0,0,0.8)] z-30 transition-none flex items-center justify-center"
            style={{
              left: `${cursorPos.x}px`,
              top: `${cursorPos.y}px`,
              width: `${brushSize * 2 * zoom}px`,
              height: `${brushSize * 2 * zoom}px`,
              backgroundColor: isSmartMode
                ? mode === 'erase'
                  ? 'rgba(245, 158, 11, 0.22)'
                  : 'rgba(59, 130, 246, 0.22)'
                : mode === 'erase'
                ? 'rgba(239, 68, 68, 0.25)'
                : 'rgba(59, 130, 246, 0.25)'
            }}
          >
            {isSmartMode && <Crosshair className="w-3 h-3 text-white/90 drop-shadow-md" />}
          </div>
        )}

        {/* Status / Instruction Pill */}
        <div className="absolute bottom-4 left-4 z-20 px-3 py-1.5 rounded-xl bg-black/70 backdrop-blur-md text-white text-xs flex items-center gap-2 pointer-events-none">
          <span
            className={`w-2 h-2 rounded-full ${
              isSmartMode ? 'bg-amber-400 animate-pulse' : mode === 'erase' ? 'bg-red-400' : 'bg-blue-400'
            }`}
          />
          <span>
            {isSmartMode ? '⚡ Kuas Pintar Aktif:' : 'Kuas Bebas:'}{' '}
            <strong>{mode === 'erase' ? 'Hapus Latar' : 'Pulihkan Objek'}</strong>
            {' • '}
            {isSmartMode
              ? `Hanya menghapus warna sisa latar (toleransi ${colorTolerance}%)`
              : 'Menghapus semua piksel di bawah kuas'}
          </span>
        </div>
      </div>

      {/* Bottom Action Buttons */}
      <div className="flex items-center justify-between pt-2">
        <div className="text-xs text-slate-500">
          Tip: Tekan <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">S</kbd> untuk toggle Kuas Pintar, <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">E</kbd> untuk Hapus, <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">R</kbd> untuk Pulihkan.
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={onCancel}
            className="px-5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Batal
          </button>

          <button
            onClick={handleFinish}
            className="px-6 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-lg shadow-blue-500/25 flex items-center gap-2 cursor-pointer transition-all"
          >
            <Check className="w-4 h-4" />
            <span>Terapkan Hasil Koreksi</span>
          </button>
        </div>
      </div>

    </div>
  );
};
