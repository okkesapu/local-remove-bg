import React, { useState } from 'react';
import { Download, Sliders, Image as ImageIcon, Palette, Sparkles, EyeOff, Check, Eraser } from 'lucide-react';
import type { ProcessSettings } from '../types';

interface BackgroundStudioProps {
  settings: ProcessSettings;
  onUpdateSettings: (updates: Partial<ProcessSettings>) => void;
  onApplyChanges: () => void;
  onDownload: () => void;
  onOpenRefineTool: () => void;
  isProcessing: boolean;
  hasResult: boolean;
}

const COLOR_PRESETS = [
  { name: 'Merah KTP', hex: '#D32F2F' },
  { name: 'Biru Paspor', hex: '#1976D2' },
  { name: 'Putih Formal', hex: '#FFFFFF' },
  { name: 'Hitam Studio', hex: '#111827' },
  { name: 'Abu-abu Netral', hex: '#64748B' },
  { name: 'Kuning Segar', hex: '#F59E0B' },
  { name: 'Hijau Toska', hex: '#0D9488' },
  { name: 'Ungu Lavender', hex: '#7C3AED' }
];

export const BackgroundStudio: React.FC<BackgroundStudioProps> = ({
  settings,
  onUpdateSettings,
  onApplyChanges,
  onDownload,
  onOpenRefineTool,
  isProcessing,
  hasResult
}) => {
  const [customBgFileName, setCustomBgFileName] = useState<string | null>(null);

  const handleCustomBgFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setCustomBgFileName(file.name);
      onUpdateSettings({ bg_mode: 'image', custom_bg_file: file });
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xl space-y-6">
      
      {/* Studio Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Sliders className="w-5 h-5 text-blue-500" />
          <h3 className="font-bold text-base text-slate-900 dark:text-white">
            Studio Latar Belakang
          </h3>
        </div>
        <span className="text-xs text-slate-400">Penyuntingan Instan</span>
      </div>

      {/* Manual Touch-Up Pen Tool Trigger Card */}
      {hasResult && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-blue-200 dark:border-blue-900/60 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-600 text-white shadow-sm">
              <Eraser className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Kuas Perbaiki Manual (Pen)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Hapus sisa background / pulihkan objek
              </div>
            </div>
          </div>
          <button
            onClick={onOpenRefineTool}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-300 text-xs font-bold hover:bg-blue-600 hover:text-white transition-all shadow-sm cursor-pointer whitespace-nowrap"
          >
            Buka Kuas
          </button>
        </div>
      )}


      {/* Mode Switcher Tabs */}
      <div className="grid grid-cols-4 gap-2 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl">
        <button
          onClick={() => onUpdateSettings({ bg_mode: 'transparent' })}
          className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl text-xs font-semibold transition-all ${
            settings.bg_mode === 'transparent'
              ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <EyeOff className="w-4 h-4" />
          <span>Transparan</span>
        </button>

        <button
          onClick={() => onUpdateSettings({ bg_mode: 'color' })}
          className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl text-xs font-semibold transition-all ${
            settings.bg_mode === 'color'
              ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Palette className="w-4 h-4" />
          <span>Warna</span>
        </button>

        <button
          onClick={() => onUpdateSettings({ bg_mode: 'blur' })}
          className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl text-xs font-semibold transition-all ${
            settings.bg_mode === 'blur'
              ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Blur Bokeh</span>
        </button>

        <button
          onClick={() => onUpdateSettings({ bg_mode: 'image' })}
          className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl text-xs font-semibold transition-all ${
            settings.bg_mode === 'image'
              ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>Gambar</span>
        </button>
      </div>

      {/* Mode-Specific Settings */}
      {settings.bg_mode === 'color' && (
        <div className="space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Preset Warna Pas Foto & Formal:
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-slate-500">{settings.bg_color}</span>
              <input
                type="color"
                value={settings.bg_color}
                onChange={(e) => onUpdateSettings({ bg_color: e.target.value })}
                className="w-7 h-7 rounded-lg border-0 cursor-pointer overflow-hidden bg-transparent"
                title="Pilih warna kustom"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2.5">
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset.hex}
                onClick={() => onUpdateSettings({ bg_color: preset.hex })}
                className={`relative flex flex-col items-center gap-1.5 p-2 rounded-xl border text-[11px] font-medium transition-all ${
                  settings.bg_color.toLowerCase() === preset.hex.toLowerCase()
                    ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/50 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div
                  className="w-6 h-6 rounded-full border border-black/10 shadow-inner flex items-center justify-center"
                  style={{ backgroundColor: preset.hex }}
                >
                  {settings.bg_color.toLowerCase() === preset.hex.toLowerCase() && (
                    <Check className={`w-3.5 h-3.5 ${preset.hex === '#FFFFFF' ? 'text-black' : 'text-white'}`} />
                  )}
                </div>
                <span className="text-slate-700 dark:text-slate-300 text-center leading-tight">
                  {preset.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {settings.bg_mode === 'blur' && (
        <div className="space-y-3 animate-fadeIn">
          <div className="flex justify-between items-center text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Radius Blur Bokeh</span>
            <span className="font-mono text-blue-600 dark:text-blue-400">{settings.blur_radius} px</span>
          </div>
          <input
            type="range"
            min="2"
            max="45"
            value={settings.blur_radius}
            onChange={(e) => onUpdateSettings({ blur_radius: parseInt(e.target.value) })}
            className="w-full accent-blue-600 cursor-pointer"
          />
          <p className="text-[11px] text-slate-500">
            Memburamkan latar belakang asli gambar untuk menciptakan efek potret kamera DSLR.
          </p>
        </div>
      )}

      {settings.bg_mode === 'image' && (
        <div className="space-y-3 animate-fadeIn">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
            Unggah Latar Belakang Baru:
          </label>
          <div className="relative border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl p-4 text-center hover:border-blue-500 transition-colors">
            <input
              type="file"
              accept="image/*"
              onChange={handleCustomBgFile}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <div className="flex flex-col items-center gap-1 text-slate-500">
              <ImageIcon className="w-6 h-6 text-blue-500 mb-1" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {customBgFileName ? customBgFileName : 'Pilih foto pemandangan, studio, kantor...'}
              </span>
              <span className="text-[10px]">JPG, PNG, WEBP</span>
            </div>
          </div>
        </div>
      )}

      {/* Cluttered Background & Cut Aggressiveness Preset Selector */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Kebersihan Latar (Agresivitas):
          </label>
          <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 font-bold">
            {settings.mask_threshold >= 0.60
              ? 'Bersih Maksimal'
              : settings.mask_threshold <= 0.40
              ? 'Rambut Halus'
              : 'Seimbang'}
          </span>
        </div>

        {/* 3 Preset Buttons */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/70 rounded-xl text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => onUpdateSettings({ mask_threshold: 0.35 })}
            className={`py-1.5 px-1 rounded-lg transition-all text-center ${
              settings.mask_threshold <= 0.40
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm font-bold'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
            title="Mempertahankan helai rambut tipis (cocok untuk studio/polos)"
          >
            Rambut Tipis
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ mask_threshold: 0.50 })}
            className={`py-1.5 px-1 rounded-lg transition-all text-center ${
              settings.mask_threshold > 0.40 && settings.mask_threshold < 0.60
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm font-bold'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
            title="Pengaturan standar seimbang"
          >
            Seimbang
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ mask_threshold: 0.68 })}
            className={`py-1.5 px-1 rounded-lg transition-all text-center ${
              settings.mask_threshold >= 0.60
                ? 'bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-400 shadow-sm font-bold'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
            title="Memangkas habis sisa-sisa latar belakang heterogen/ramai/berantakan"
          >
            Bersih Ramai ⚡
          </button>
        </div>
        <p className="text-[10px] text-slate-500 leading-tight">
          Pilih <strong>Bersih Ramai</strong> untuk memotong latar pemandangan luar ruangan, kafe, atau ruangan berantakan.
        </p>
      </div>

      {/* Advanced Edge Refinement Toggle */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div>
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Haluskan Tepi (Bilateral Filter)
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Menghilangkan artefak warna dan menghaluskan helai rambut.
          </div>
        </div>
        <input
          type="checkbox"
          checked={settings.refine_edges}
          onChange={(e) => onUpdateSettings({ refine_edges: e.target.checked })}
          className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
        />
      </div>

      {/* Actions: Apply & Download */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-3">
        
        <button
          onClick={onApplyChanges}
          disabled={isProcessing}
          className="w-full py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-semibold text-sm transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          <Sliders className="w-4 h-4" />
          <span>{isProcessing ? 'Memproses di NPU...' : 'Terapkan Pengaturan'}</span>
        </button>

        {hasResult && (
          <div className="flex items-center gap-2">
            <select
              value={settings.output_format}
              onChange={(e) => onUpdateSettings({ output_format: e.target.value as 'png' | 'webp' })}
              className="py-3 px-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:outline-none"
            >
              <option value="png">Format PNG (Kualitas Penuh)</option>
              <option value="webp">Format WEBP (Ringan)</option>
            </select>

            <button
              onClick={onDownload}
              className="flex-1 py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-all shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Unduh Gambar</span>
            </button>
          </div>
        )}

      </div>

    </div>
  );
};
