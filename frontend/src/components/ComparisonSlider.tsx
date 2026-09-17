import React, { useState, useRef, useCallback } from 'react';
import { ArrowLeftRight } from 'lucide-react';

interface ComparisonSliderProps {
  originalUrl: string;
  resultUrl: string;
  isTransparent?: boolean;
}

export const ComparisonSlider: React.FC<ComparisonSliderProps> = ({
  originalUrl,
  resultUrl,
  isTransparent = true
}) => {
  const [sliderPos, setSliderPos] = useState<number>(50); // 0 to 100
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleMove = useCallback((clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    const percent = (x / rect.width) * 100;
    setSliderPos(percent);
  }, []);

  const handleMouseDown = () => setIsDragging(true);
  const handleMouseUp = () => setIsDragging(false);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging) {
      handleMove(e.clientX);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length > 0) {
      handleMove(e.touches[0].clientX);
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    handleMove(e.clientX);
  };

  return (
    <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 select-none">
      <div
        ref={containerRef}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchMove={handleTouchMove}
        className="relative w-full h-[520px] cursor-ew-resize overflow-hidden flex items-center justify-center"
      >
        {/* Underneath Layer: Result Image (After) */}
        <div className={`absolute inset-0 flex items-center justify-center ${isTransparent ? 'bg-checkerboard' : ''}`}>
          <img
            src={resultUrl}
            alt="Hasil Remove.bg"
            className="max-h-full max-w-full object-contain pointer-events-none"
          />
        </div>

        {/* Top Layer: Original Image (Before), clipped by slider position */}
        <div
          className="absolute inset-0 overflow-hidden flex items-center justify-center bg-slate-900/30 backdrop-blur-[0.5px]"
          style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
        >
          <img
            src={originalUrl}
            alt="Foto Asli"
            className="max-h-full max-w-full object-contain pointer-events-none"
          />
        </div>

        {/* Vertical Divider Line */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_10px_rgba(0,0,0,0.5)] z-20"
          style={{ left: `${sliderPos}%` }}
        >
          {/* Circular Handle */}
          <div
            onMouseDown={handleMouseDown}
            onTouchStart={() => setIsDragging(true)}
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-white dark:bg-slate-900 border-2 border-blue-500 shadow-xl flex items-center justify-center cursor-grab active:cursor-grabbing text-slate-800 dark:text-white"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </div>
        </div>

        {/* Labels */}
        <div className="absolute top-4 left-4 z-10 px-3 py-1 rounded-md bg-black/60 backdrop-blur-md text-white text-xs font-semibold uppercase tracking-wider">
          Sebelum
        </div>
        <div className="absolute top-4 right-4 z-10 px-3 py-1 rounded-md bg-blue-600/80 backdrop-blur-md text-white text-xs font-semibold uppercase tracking-wider">
          Sesudah (NPU)
        </div>

        {/* Floating Hint */}
        <div className="absolute bottom-4 inset-x-0 mx-auto w-fit z-10 px-3 py-1 rounded-full bg-black/40 backdrop-blur-md text-white/80 text-[11px] pointer-events-none">
          Geser garis untuk membandingkan potongan tepi
        </div>
      </div>
    </div>
  );
};
