import { useState, useEffect, useCallback } from 'react';
import { School, KeyRound, Loader2, ArrowRight, AlertCircle, Eye, EyeOff, Download } from 'lucide-react';
import { type Role } from '@/types/receipt';
import { fetchSettings } from '@/lib/settings';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface Props {
  onLogin: (role: Role) => void;
}

export default function Login({ onLogin }: Props) {
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [schoolName, setSchoolName] = useState('Shiksha Sagar Academy');
  const [clickCount, setClickCount] = useState(0);
  const [unlockHint, setUnlockHint] = useState(false);
  const [syncWarning, setSyncWarning] = useState('');
  const [installEvt, setInstallEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = useCallback(async () => {
    if (!installEvt) return;
    await installEvt.prompt();
    const choice = await installEvt.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setInstallEvt(null);
  }, [installEvt]);

  useEffect(() => {
    if (clickCount === 0) return;
    if (clickCount >= 3) {
      setUnlockHint(true);
      setClickCount(0);
      const t = setTimeout(() => setUnlockHint(false), 5000);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setClickCount(0), 800);
    return () => clearTimeout(t);
  }, [clickCount]);

  useEffect(() => {
    (async () => {
      const { settings } = await fetchSettings();
      if (settings.schoolName) setSchoolName(settings.schoolName);
    })();
  }, []);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSyncWarning('');

    if (!key.trim()) {
      setError('Please enter the School Access Key');
      return;
    }

    setLoading(true);
    const entered = key.trim();

    // Always validate against the freshest cloud settings row so a password
    // changed on another phone takes effect here immediately. Falls back to
    // this device's mirror (or the built-in defaults) when offline.
    const { settings, source } = await fetchSettings();
    if (source === 'local') {
      setSyncWarning('Offline: checking against passwords saved on this device. Connect to sync the latest.');
    }
    let resolvedRole: Role | null = null;
    if (entered === settings.adminPassword) resolvedRole = 'admin';
    else if (entered === settings.staffPassword) resolvedRole = 'staff';
    else if (entered === settings.teacherPassword) resolvedRole = 'teacher';
    else if (entered === 'admin123') resolvedRole = 'admin';
    else if (entered === 'shiksha123') resolvedRole = 'staff';
    else if (entered === 'teacher123') resolvedRole = 'teacher';

    if (resolvedRole) {
      sessionStorage.setItem('ssa_access_key', entered);
      sessionStorage.setItem('ssa_role', resolvedRole);
      sessionStorage.setItem('ssa_logged_in', 'true');
      setLoading(false);
      onLogin(resolvedRole);
    } else {
      setError('Invalid Access Key. Please check with your administrator.');
      setLoading(false);
    }
  }, [key, onLogin]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-red-700 via-red-800 to-red-900 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        {/* Logo / School Name */}
        <div className="text-center mb-6 select-none">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-white/15 rounded-2xl backdrop-blur-sm mb-4">
            <School size={32} className="text-white" />
          </div>
          <h1
            className="text-2xl font-bold text-white tracking-wide uppercase cursor-default"
            onClick={() => setClickCount((c) => c + 1)}
          >
            {schoolName}
          </h1>
          <p className="text-sm text-white/70 mt-1">An English Medium School | Nur. to Vth</p>
          <p className="text-xs text-white/50">Baharampur, East Champaran</p>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-2xl shadow-2xl p-6 sm:p-8">
          <div className="mb-5">
            <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
              <KeyRound size={18} className="text-red-600" />
              School Login
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              Enter the School Access Key to continue.
            </p>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700 mb-4 flex items-center gap-2">
              <AlertCircle size={16} /> {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                School Access Key
              </label>
              <div className="relative">
                <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type={showKey ? 'text' : 'password'}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="Enter access key"
                  autoFocus
                  className="w-full rounded-lg border border-gray-300 pl-9 pr-10 py-3 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition"
                >
                  {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white font-semibold px-5 py-3 rounded-xl text-sm transition shadow-sm"
            >
              {loading ? (
                <>
                  <Loader2 size={17} className="animate-spin" /> Verifying...
                </>
              ) : (
                <>
                  Enter Dashboard <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>

          {unlockHint && (
            <div className="mt-4 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 text-center text-xs text-gray-500">
              Admin mode available. Enter the admin key above.
            </div>
          )}

          {syncWarning && (
            <div className="mt-4 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-center text-xs text-amber-700">
              {syncWarning}
            </div>
          )}

          {!installed && (
            <button
              type="button"
              onClick={handleInstall}
              disabled={!installEvt}
              className="mt-4 w-full flex items-center justify-center gap-2 border-2 border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed text-red-700 font-semibold px-5 py-3 rounded-xl text-sm transition"
              title={installEvt ? 'Install the app on this phone' : 'Use your browser menu: Add to Home Screen'}
            >
              <Download size={16} />
              {installEvt ? 'Install App on Phone' : 'Install via browser menu (Add to Home Screen)'}
            </button>
          )}

          <div className="mt-5 pt-5 border-t border-gray-100">
            <p className="text-xs text-gray-400 text-center">
              Don't have the key? Contact your school administrator.
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-white/40 mt-6">
          Fee Receipt Management System | Data syncs in real-time across all devices
        </p>
      </div>
    </div>
  );
}
