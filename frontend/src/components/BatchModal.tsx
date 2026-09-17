import React, { useState } from 'react';
import { X, UploadCloud, CheckCircle2, AlertCircle, Loader2, Download, Zap } from 'lucide-react';
import { formatBytes } from '../utils/formatters';

interface BatchFileItem {
  file: File;
  status: 'pending' | 'processing' | 'done' | 'error';
  resultUrl?: string;
  inferMs?: number;
  error?: string;
}

interface BatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRefreshHistory: () => void;
}

export const BatchModal: React.FC<BatchModalProps> = ({ isOpen, onClose, onRefreshHistory }) => {
  const [queue, setQueue] = useState<BatchFileItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const handleFiles = (files: FileList | null) => {
    if (!files) return;
    const newItems: BatchFileItem[] = [];
    for (let i = 0; i < files.length; i++) {
      if (files[i].type.startsWith('image/')) {
        newItems.push({
          file: files[i],
          status: 'pending'
        });
      }
    }
    setQueue((prev) => [...prev, ...newItems]);
  };

  const processBatch = async () => {
    if (queue.length === 0 || isProcessing) return;
    setIsProcessing(true);

    for (let i = 0; i < queue.length; i++) {
      if (queue[i].status === 'done') continue;

      setQueue((prev) => {
        const copy = [...prev];
        copy[i].status = 'processing';
        return copy;
      });

      try {
        const formData = new FormData();
        formData.append('file', queue[i].file);
        formData.append('bg_mode', 'transparent');
        formData.append('refine_edges', 'true');

        const res = await fetch('/api/v1/remove-bg', {
          method: 'POST',
          body: formData
        });

        if (!res.ok) throw new Error('Pemrosesan gagal');

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const inferMs = parseFloat(res.headers.get('X-Inference-Time-Ms') || '0');

        setQueue((prev) => {
          const copy = [...prev];
          copy[i].status = 'done';
          copy[i].resultUrl = url;
          copy[i].inferMs = inferMs;
          return copy;
        });
      } catch (err: any) {
        setQueue((prev) => {
          const copy = [...prev];
          copy[i].status = 'error';
          copy[i].error = err.message || 'Error';
          return copy;
        });
      }
    }

    setIsProcessing(false);
    onRefreshHistory();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-3xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Modal Header */}
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-slate-900 dark:text-white">
                Pemrosesan Batch (Multi-Foto)
              </h3>
              <p className="text-xs text-slate-500">
                Akselerasi berurutan pada NPU Intel AI Boost tanpa batasan kuota.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {/* Dropzone */}
          <div className="relative border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 text-center hover:border-blue-500 transition-colors">
            <input
              type="file"
              multiple
              accept="image/*"
              onChange={(e) => handleFiles(e.target.files)}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <UploadCloud className="w-8 h-8 mx-auto text-blue-500 mb-2" />
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Klik atau Lepaskan Banyak Gambar Sekaligus
            </div>
            <div className="text-xs text-slate-500">PNG, JPG, WEBP</div>
          </div>

          {/* Queue List */}
          {queue.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Antrean Berkas ({queue.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden max-h-60 overflow-y-auto">
                {queue.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3 flex items-center justify-between text-xs bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <div className="flex items-center gap-2 max-w-[280px] truncate">
                      <span className="font-medium text-slate-900 dark:text-white truncate">
                        {item.file.name}
                      </span>
                      <span className="text-slate-400">({formatBytes(item.file.size)})</span>
                    </div>

                    <div className="flex items-center gap-3">
                      {item.status === 'pending' && (
                        <span className="text-slate-400">Menunggu</span>
                      )}
                      {item.status === 'processing' && (
                        <span className="flex items-center gap-1 text-blue-500 font-semibold">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Memproses NPU...
                        </span>
                      )}
                      {item.status === 'done' && (
                        <div className="flex items-center gap-2">
                          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {item.inferMs ? `${item.inferMs.toFixed(0)}ms` : 'Selesai'}
                          </span>
                          {item.resultUrl && (
                            <a
                              href={item.resultUrl}
                              download={`cutout_${item.file.name}`}
                              className="p-1 rounded bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300 hover:bg-blue-100"
                              title="Unduh"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      )}
                      {item.status === 'error' && (
                        <span className="flex items-center gap-1 text-red-500 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Gagal
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-850">
          <button
            onClick={() => setQueue([])}
            disabled={isProcessing || queue.length === 0}
            className="text-xs text-slate-500 hover:text-red-500 disabled:opacity-40"
          >
            Kosongkan Antrean
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              Tutup
            </button>
            <button
              onClick={processBatch}
              disabled={isProcessing || queue.length === 0}
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-md disabled:opacity-40 flex items-center gap-1.5"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memproses...</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5" />
                  <span>Proses {queue.length} Gambar di NPU</span>
                </>
              )}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
