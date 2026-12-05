import { useState, useEffect, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { StudioWorkspace } from './components/StudioWorkspace';
import { EcommerceStudio } from './components/EcommerceStudio';
import { LoginGate } from './components/LoginGate';
import type { HardwareInfo, DeviceType, AppTab } from './types';

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('quick_bg');
  const [authenticated, setAuthenticated] = useState<boolean>(() =>
    Boolean(sessionStorage.getItem('localbg_auth_ok')),
  );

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

  const [hardware, setHardware] = useState<HardwareInfo | null>(null);
  const [selectedDevice, setSelectedDevice] = useState<DeviceType>('NPU');
  const [lastInferenceMs, setLastInferenceMs] = useState<number | null>(null);

  const fetchHardware = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/system/hardware', {
        signal: AbortSignal.timeout(1200),
      });
      if (res.ok) {
        const data: HardwareInfo = await res.json();
        setHardware(data);
        if (data.active_device) {
          setSelectedDevice(data.active_device);
        }
      }
    } catch {
      setHardware(null);
    }
  }, []);

  useEffect(() => {
    void fetchHardware();
  }, [fetchHardware]);

  const handleLock = () => {
    sessionStorage.removeItem('localbg_auth_ok');
    setAuthenticated(false);
  };

  if (!authenticated) {
    return (
      <LoginGate
        hasLocalBackend={hardware !== null}
        isDark={isDark}
        onToggleTheme={() => setIsDark(!isDark)}
        onAuthenticated={() => setAuthenticated(true)}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B0F17] text-[#0F172A] dark:text-[#F8FAFC] transition-colors duration-200">
      <Navbar
        hardware={hardware}
        selectedDevice={selectedDevice}
        onDeviceChange={setSelectedDevice}
        isDark={isDark}
        onToggleTheme={() => setIsDark(!isDark)}
        lastInferenceMs={lastInferenceMs}
        onRefreshHardware={fetchHardware}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onLock={handleLock}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'ecommerce_studio' ? (
          <EcommerceStudio selectedDevice={selectedDevice} />
        ) : (
          <StudioWorkspace
            hardware={hardware}
            selectedDevice={selectedDevice}
            onInferenceComplete={(ms) => setLastInferenceMs(ms)}
          />
        )}
      </main>
    </div>
  );
}

export default App;
