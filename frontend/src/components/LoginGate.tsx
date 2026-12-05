import React, { useEffect, useState } from 'react';
import { Lock, Eye, EyeOff, Sun, Moon, ShieldCheck } from 'lucide-react';

interface LoginGateProps {
  hasLocalBackend: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onAuthenticated: () => void;
}

export const LoginGate: React.FC<LoginGateProps> = ({
  hasLocalBackend,
  isDark,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedCount, setFailedCount] = useState(0);
  const [lockSeconds, setLockSeconds] = useState(0);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || loading || lockSeconds > 0) return;
    setLoading(true);
    setError(null);
    try {
      const endpoint = hasLocalBackend ? '/api/v1/auth/login' : '/api/auth';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; detail?: string; token?: string };
      if (!res.ok || !data.ok) {
        const nextFails = failedCount + 1;
        setFailedCount(nextFails);
        if (nextFails >= 5) {
          setLockSeconds(30);
          setFailedCount(0);
          setError('Terlalu banyak percobaan salah. Tunggu 30 detik.');
        } else {
          setError(data.error || data.detail || 'Password akses salah.');
        }
        return;
      }
      sessionStorage.setItem('localbg_auth_ok', data.token || '1');
      onAuthenticated();
    } catch {
      setError('Gagal menghubungi layanan autentikasi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-[#F8FAFC] dark:bg-[#0B0F17] text-[#0F172A] dark:text-[#F8FAFC] transition-colors duration-200">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label="Toggle Theme"
        className="fixed top-4 right-4 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
      </button>

      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-xl space-y-5"
      >
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">LocalBG Studio</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Masukkan password akses untuk membuka studio.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="access-password" className="block text-sm font-medium">
            Access Password
          </label>
          <div className="relative">
            <input
              id="access-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password..."
              autoFocus
              className="w-full h-10 pl-3.5 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-500 dark:text-rose-400">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={!password.trim() || loading || lockSeconds > 0}
          className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>
            {lockSeconds > 0
              ? `Tunggu ${lockSeconds}s`
              : loading
                ? 'Memverifikasi...'
                : 'Masuk'}
          </span>
        </button>
      </form>
    </div>
  );
};
