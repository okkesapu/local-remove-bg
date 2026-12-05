import { Cpu, Zap, Sun, Moon, Layers, RefreshCw, Sparkles, ShoppingBag, Lock } from 'lucide-react';
import type { HardwareInfo, DeviceType, AppTab } from '../types';

interface NavbarProps {
  hardware: HardwareInfo | null;
  selectedDevice: DeviceType;
  onDeviceChange: (dev: DeviceType) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  lastInferenceMs: number | null;
  onRefreshHardware: () => void;
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onLock?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  hardware,
  selectedDevice,
  onDeviceChange,
  isDark,
  onToggleTheme,
  lastInferenceMs,
  onRefreshHardware,
  activeTab,
  onTabChange,
  onLock,
}) => {
  const isNpuActive = (hardware?.active_device === 'NPU') || (selectedDevice === 'NPU' && hardware?.npu_available);

  return (
    <header className="sticky top-0 z-50 backdrop-blur-md bg-white/85 dark:bg-[#0B0F17]/85 border-b border-slate-200 dark:border-slate-800 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        
        {/* Brand Logo & App Navigation */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => onTabChange('quick_bg')}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-slate-900 to-slate-700 dark:from-white dark:to-slate-300 bg-clip-text text-transparent">
                  LocalBG
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                  NPU
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
                Intel AI Boost • 100% Offline
              </p>
            </div>
          </div>

          {/* Dedicated Mode Navigation Menu */}
          <nav className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80">
            <button
              onClick={() => onTabChange('quick_bg')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'quick_bg'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-500" />
              <span>Quick Remove BG</span>
            </button>

            <button
              onClick={() => onTabChange('ecommerce_studio')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'ecommerce_studio'
                  ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm shadow-orange-500/20'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 text-amber-300" />
              <span>E-Commerce Studio</span>
              <span className="text-[9px] px-1 py-0.2 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 font-mono hidden sm:inline">
                1200px
              </span>
            </button>
          </nav>
        </div>

        {/* Center: Live NPU Hardware Telemetry Badge */}
        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <div className={`w-2.5 h-2.5 rounded-full ${isNpuActive ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
          <Zap className={`w-4 h-4 ${isNpuActive ? 'text-emerald-500' : 'text-amber-500'}`} />
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
            {isNpuActive ? 'Akselerator NPU Aktif:' : 'Device:'}
          </span>
          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
            {hardware?.device_names[hardware.active_device] || 'Intel(R) AI Boost'}
          </span>
          {lastInferenceMs !== null && (
            <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              ⚡ {lastInferenceMs.toFixed(0)} ms
            </span>
          )}
        </div>

        {/* Right: Device Selector & Theme Switcher */}
        <div className="flex items-center gap-3">
          
          {/* Hardware Device Selector */}
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/90 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
            <Cpu className="w-4 h-4 ml-1.5 text-slate-500 dark:text-slate-400" />
            <select
              value={selectedDevice}
              onChange={(e) => onDeviceChange(e.target.value as DeviceType)}
              className="text-xs font-semibold bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer pr-1"
              title="Pilih perangkat akselerasi AI"
            >
              {hardware?.available_devices?.map((dev) => (
                <option key={dev} value={dev} className="bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                  {dev === 'NPU' ? '⚡ NPU (Intel AI Boost)' : dev === 'GPU' ? '🎮 GPU (Intel Arc)' : '💻 CPU'}
                </option>
              )) || (
                <>
                  <option value="NPU">⚡ NPU (Intel AI Boost)</option>
                  <option value="GPU">🎮 GPU (Intel Arc)</option>
                  <option value="CPU">💻 CPU</option>
                </>
              )}
            </select>
          </div>

          <button
            onClick={onRefreshHardware}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Segarkan info hardware"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          {/* Light / Dark Mode Toggle */}
          <button
            onClick={onToggleTheme}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
            aria-label="Toggle Theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          </button>

          {onLock && (
            <button
              onClick={onLock}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Kunci / Logout"
              aria-label="Lock Studio"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}

        </div>

      </div>
    </header>
  );
};
