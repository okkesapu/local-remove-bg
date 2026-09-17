import { useState, useEffect, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { Dropzone } from './components/Dropzone';
import { ComparisonSlider } from './components/ComparisonSlider';
import { BackgroundStudio } from './components/BackgroundStudio';
import { RefineCanvas } from './components/RefineCanvas';
import { HistoryTable } from './components/HistoryTable';
import { BatchModal } from './components/BatchModal';
import type { HardwareInfo, DeviceType, ProcessSettings, HistoryResponse, HistoryItem } from './types';
import { Sparkles, FolderUp, ArrowLeft, Zap, ShieldCheck } from 'lucide-react';



export function App() {
  // Theme state
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDark]);

  // Hardware state
  const [hardware, setHardware] = useState<HardwareInfo | null>(null);
  const [selectedDevice, setSelectedDevice] = useState<DeviceType>('NPU');
  const [lastInferenceMs, setLastInferenceMs] = useState<number | null>(null);

  const fetchHardware = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/system/hardware');
      if (res.ok) {
        const data: HardwareInfo = await res.json();
        setHardware(data);
        if (data.active_device) {
          setSelectedDevice(data.active_device);
        }
      }
    } catch (e) {
      console.warn('Hardware API not reachable yet:', e);
    }
  }, []);

  useEffect(() => {
    fetchHardware();
  }, [fetchHardware]);

  // Image & Processing State
  const [originalFile, setOriginalFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isBatchOpen, setIsBatchOpen] = useState<boolean>(false);
  const [isRefining, setIsRefining] = useState<boolean>(false);

  // Settings
  const [settings, setSettings] = useState<ProcessSettings>({
    device: 'NPU',
    refine_edges: true,
    mask_threshold: 0.50,
    bg_mode: 'transparent',
    bg_color: '#D32F2F', // Default Merah KTP
    blur_radius: 15,
    output_format: 'png',
    custom_bg_file: null
  });

  const updateSettings = (updates: Partial<ProcessSettings>) => {
    setSettings((prev) => ({ ...prev, ...updates }));
  };

  // Process single image via API
  const processImage = async (fileToProcess: File, customSettings?: ProcessSettings) => {
    const activeCfg = customSettings || settings;
    setIsProcessing(true);

    try {
      const formData = new FormData();
      formData.append('file', fileToProcess);
      formData.append('device', selectedDevice);
      formData.append('refine_edges', activeCfg.refine_edges ? 'true' : 'false');
      formData.append('mask_threshold', activeCfg.mask_threshold.toString());
      formData.append('bg_mode', activeCfg.bg_mode);
      formData.append('bg_color', activeCfg.bg_color);
      formData.append('blur_radius', activeCfg.blur_radius.toString());
      formData.append('output_format', activeCfg.output_format);

      if (activeCfg.bg_mode === 'image' && activeCfg.custom_bg_file) {
        formData.append('custom_bg', activeCfg.custom_bg_file);
      }

      const res = await fetch('/api/v1/remove-bg', {
        method: 'POST',
        body: formData
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Gagal memproses gambar: ${errorText}`);
      }

      const blob = await res.blob();
      const newUrl = URL.createObjectURL(blob);
      setResultUrl(newUrl);

      const inferMsHeader = res.headers.get('X-Inference-Time-Ms');
      if (inferMsHeader) {
        setLastInferenceMs(parseFloat(inferMsHeader));
      }

      // Refresh history table
      fetchHistory();
    } catch (err: any) {
      alert(err.message || 'Terjadi kesalahan saat memproses gambar.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelect = (file: File) => {
    setOriginalFile(file);
    const origObjUrl = URL.createObjectURL(file);
    setOriginalUrl(origObjUrl);
    setResultUrl(null);
    setIsRefining(false);
    processImage(file);
  };

  const handleApplyChanges = () => {
    if (originalFile) {
      processImage(originalFile, settings);
    }
  };

  const handleDownload = () => {
    if (!resultUrl) return;
    const a = document.createElement('a');
    a.href = resultUrl;
    const ext = settings.output_format;
    const baseName = originalFile ? originalFile.name.replace(/\.[^/.]+$/, '') : 'removed_bg';
    a.download = `${baseName}_cutout.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleResetWorkspace = () => {
    setOriginalFile(null);
    setOriginalUrl(null);
    setResultUrl(null);
    setIsRefining(false);
  };


  // History & Table State (Synced with URL Query Params per CLAUDE.md)
  const [historyData, setHistoryData] = useState<HistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);

  // Read URL query params on mount
  const getUrlParams = () => {
    const params = new URLSearchParams(window.location.search);
    const page = parseInt(params.get('page') || '1', 10);
    const rawLimit = parseInt(params.get('limit') || '20', 10);
    const limit: 20 | 50 = rawLimit === 50 ? 50 : 20;
    const sort_by = params.get('sort_by') || 'created_at';
    const sort_order = (params.get('sort_order') || 'DESC').toUpperCase() as 'ASC' | 'DESC';
    return { page, limit, sort_by, sort_order };
  };

  const setUrlParams = (page: number, limit: 20 | 50, sort_by: string, sort_order: 'ASC' | 'DESC') => {
    const params = new URLSearchParams();
    params.set('page', page.toString());
    params.set('limit', limit.toString());
    params.set('sort_by', sort_by);
    params.set('sort_order', sort_order);
    const newUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState({}, '', newUrl);
  };

  const fetchHistory = useCallback(async () => {
    const { page, limit, sort_by, sort_order } = getUrlParams();
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/v1/history?page=${page}&limit=${limit}&sort_by=${sort_by}&sort_order=${sort_order}`);
      if (res.ok) {
        const data: HistoryResponse = await res.json();
        setHistoryData(data);
      }
    } catch (e) {
      console.warn('Failed to fetch history:', e);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handlePageChange = (newPage: number) => {
    const { limit, sort_by, sort_order } = getUrlParams();
    setUrlParams(newPage, limit, sort_by, sort_order);
    fetchHistory();
  };

  const handleLimitChange = (newLimit: 20 | 50) => {
    const { sort_by, sort_order } = getUrlParams();
    setUrlParams(1, newLimit, sort_by, sort_order);
    fetchHistory();
  };

  const handleSortChange = (column: string) => {
    const { page, limit, sort_by, sort_order } = getUrlParams();
    const newOrder: 'ASC' | 'DESC' = sort_by === column && sort_order === 'DESC' ? 'ASC' : 'DESC';
    setUrlParams(page, limit, column, newOrder);
    fetchHistory();
  };

  const handleDeleteRecord = async (id: string) => {
    if (!confirm('Hapus rekaman ini dari riwayat lokal?')) return;
    try {
      const res = await fetch(`/api/v1/history/${id}`, { method: 'DELETE' });
      if (res.ok) fetchHistory();
    } catch (e) {
      console.error(e);
    }
  };

  const handleSelectHistoryRecord = (item: HistoryItem) => {
    setResultUrl(item.output_filepath);
    setOriginalUrl(item.output_filepath);
    setLastInferenceMs(item.inference_time_ms);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Demo synthetic sample loader
  const handleLoadSample = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Gradient background
    const grad = ctx.createLinearGradient(0, 0, 600, 600);
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(1, '#818cf8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 600, 600);

    // Subject avatar
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(300, 240, 100, 0, Math.PI * 2);
    ctx.fill();

    // Body
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.roundRect(200, 360, 200, 240, 40);
    ctx.fill();

    canvas.toBlob((blob) => {
      if (blob) {
        const file = new File([blob], 'sample_portrait.png', { type: 'image/png' });
        handleFileSelect(file);
      }
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B0F17] text-[#0F172A] dark:text-[#F8FAFC] transition-colors duration-200">
      
      {/* Navbar */}
      <Navbar
        hardware={hardware}
        selectedDevice={selectedDevice}
        onDeviceChange={setSelectedDevice}
        isDark={isDark}
        onToggleTheme={() => setIsDark(!isDark)}
        lastInferenceMs={lastInferenceMs}
        onRefreshHardware={fetchHardware}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
        
        {/* Hero Section */}
        {!originalUrl && (
          <div className="text-center max-w-3xl mx-auto space-y-4 pt-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold border border-blue-200 dark:border-blue-900 shadow-sm">
              <Zap className="w-4 h-4 text-blue-500 animate-pulse" />
              <span>Didukung Kompilasi Model OpenVINO NPU FP16</span>
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
              Hapus Latar Belakang Foto <br className="hidden sm:inline" />
              <span className="bg-gradient-to-r from-blue-600 to-indigo-500 bg-clip-text text-transparent">
                100% Offline di Intel NPU Laptop
              </span>
            </h1>

            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl mx-auto">
              Alternatif privat tanpa batas kuota remove.bg. Memanfaatkan NPU <strong>Intel AI Boost</strong> pada
              prosesor Intel Core Ultra untuk segmentasi presisi tinggi helai rambut dalam ~180 milidetik.
            </p>

            {/* Quick Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={() => setIsBatchOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-xs shadow-sm hover:border-blue-500 transition-all cursor-pointer"
              >
                <FolderUp className="w-4 h-4 text-blue-500" />
                <span>Pemrosesan Batch (Banyak Foto)</span>
              </button>

              <button
                onClick={handleLoadSample}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold text-xs hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-blue-500" />
                <span>Coba Sampel Gambar Cepat</span>
              </button>
            </div>
          </div>
        )}

        {/* Dropzone Workspace (Visible when no image uploaded) */}
        {!originalUrl && (
          <div className="max-w-3xl mx-auto">
            <Dropzone onFileSelect={handleFileSelect} isProcessing={isProcessing} />
          </div>
        )}

        {/* Active Editing Workspace (Visible after image selection) */}
        {originalUrl && (
          <div className="space-y-6">
            
            {/* Top Workspace Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <button
                onClick={handleResetWorkspace}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Unggah Foto Lain</span>
              </button>

              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-slate-500 truncate max-w-[200px]">
                  {originalFile?.name || 'Gambar Terpilih'}
                </span>

                {lastInferenceMs !== null && (
                  <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5" />
                    Waktu NPU: {lastInferenceMs.toFixed(0)} ms
                  </span>
                )}
              </div>
            </div>

            {/* If in Manual Touch-up Refine Mode, render RefineCanvas */}
            {isRefining && originalUrl && resultUrl ? (
              <RefineCanvas
                originalUrl={originalUrl}
                cutoutUrl={resultUrl}
                onSave={(refinedBlobUrl) => {
                  setResultUrl(refinedBlobUrl);
                  setIsRefining(false);
                }}
                onCancel={() => setIsRefining(false)}
              />
            ) : (
              /* Split Comparison Viewport + Studio Control Sidebar */
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
                
                {/* Left 2 Cols: Comparison Slider */}
                <div className="lg:col-span-2">
                  {resultUrl ? (
                    <ComparisonSlider
                      originalUrl={originalUrl}
                      resultUrl={resultUrl}
                      isTransparent={settings.bg_mode === 'transparent'}
                    />
                  ) : (
                    <div className="w-full h-[520px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col items-center justify-center gap-3 text-slate-400 shadow-xl">
                      <div className="w-12 h-12 rounded-full border-4 border-blue-500 border-t-transparent animate-spin" />
                      <span className="font-semibold text-sm text-slate-700 dark:text-slate-200">
                        Mengeksekusi Model BRIA RMBG-1.4 pada Intel AI Boost NPU...
                      </span>
                      <span className="text-xs text-slate-500 font-mono">
                        Target Tensor: [1, 3, 1024, 1024] FP16
                      </span>
                    </div>
                  )}
                </div>

                {/* Right 1 Col: Background Studio Controls */}
                <div className="lg:col-span-1">
                  <BackgroundStudio
                    settings={settings}
                    onUpdateSettings={updateSettings}
                    onApplyChanges={handleApplyChanges}
                    onDownload={handleDownload}
                    onOpenRefineTool={() => setIsRefining(true)}
                    isProcessing={isProcessing}
                    hasResult={!!resultUrl}
                  />
                </div>

              </div>
            )}

          </div>
        )}

        {/* Feature Highlights Banner */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-start gap-4">
            <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-600">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white mb-1">
                Ultra Hemat Baterai (NPU)
              </h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Inference offload langsung ke NPU dedicated tanpa membebani CPU atau menguras baterai laptop saat bepergian.
              </p>
            </div>
          </div>

          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-start gap-4">
            <div className="p-3 rounded-2xl bg-blue-500/10 text-blue-600">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white mb-1">
                100% Privat & Tanpa Kuota
              </h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Foto Anda tidak pernah diunggah ke internet atau server pihak ketiga. Seluruh pemrosesan berjalan di komputer lokal.
              </p>
            </div>
          </div>

          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-start gap-4">
            <div className="p-3 rounded-2xl bg-purple-500/10 text-purple-600">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white mb-1">
                Potongan Tepi Rambut Halus
              </h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Model resolusi tinggi 1024×1024 dipadukan dengan filter bilateral untuk memisahkan rambut kusut dan aksesoris rumit.
              </p>
            </div>
          </div>
        </div>

        {/* History Table (Strictly 20 or 50 rows per CLAUDE.md) */}
        <section className="pt-6">
          <HistoryTable
            historyData={historyData}
            isLoading={historyLoading}
            onPageChange={handlePageChange}
            onLimitChange={handleLimitChange}
            onSortChange={handleSortChange}
            onDeleteRecord={handleDeleteRecord}
            onSelectRecord={handleSelectHistoryRecord}
          />
        </section>

      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-6 mt-12 text-center text-xs text-slate-500">
        <p>LocalBG • Ditenagai oleh Intel(R) AI Boost & OpenVINO Toolkit • Berjalan di localhost</p>
      </footer>

      {/* Batch Processing Modal */}
      <BatchModal
        isOpen={isBatchOpen}
        onClose={() => setIsBatchOpen(false)}
        onRefreshHistory={fetchHistory}
      />

    </div>
  );
}
export default App;
