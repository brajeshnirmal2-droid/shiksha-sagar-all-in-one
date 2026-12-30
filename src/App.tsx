import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { FilePlus, LayoutDashboard, School, Loader2, LogOut, Wifi, WifiOff, Settings, AlertTriangle, CalendarCheck2 } from 'lucide-react';
import { type Receipt, type Role, liveRowToReceipt, receiptInputToLive } from '@/types/receipt';
import { supabase } from '@/lib/supabase';
import { SETTINGS_BILL_NO } from '@/lib/settings';
import { SYNC_BILL_ROSTER, SYNC_BILL_TATT, SYNC_BILL_SATT, onSyncError } from '@/lib/attendance';
import { computeStudents } from '@/lib/students';
import ReceiptForm from '@/components/ReceiptForm';
import Dashboard from '@/components/Dashboard';
import PendingDuesList from '@/components/PendingDuesList';
import Login from '@/components/Login';
import AdminSettings from '@/components/AdminSettings';
import AttendanceTab from '@/components/AttendanceTab';
import StudentProfile from '@/components/StudentProfile';

type Tab = 'create' | 'dashboard' | 'dues' | 'attendance' | 'settings';

interface ProfileTarget {
  name: string;
  standard: string;
  guardianName: string;
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(() => sessionStorage.getItem('ssa_logged_in') === 'true');
  const [role, setRole] = useState<Role>(() => {
    const saved = sessionStorage.getItem('ssa_role');
    return saved === 'admin' || saved === 'teacher' ? saved : 'staff';
  });
  const [tab, setTab] = useState<Tab>('create');
  const [profileTarget, setProfileTarget] = useState<ProfileTarget | null>(null);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingReceipt, setEditingReceipt] = useState<Receipt | null>(null);
  const [collectPrefill, setCollectPrefill] = useState<{ name: string; standard: string; guardianName: string } | null>(null);
  const [loadError, setLoadError] = useState('');
  const [syncError, setSyncError] = useState('');
  const syncErrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const fetchReceipts = useCallback(async () => {
    setLoadError('');
    const { data, error } = await supabase
      .from('receipts')
      .select('*')
      .neq('bill_no', SETTINGS_BILL_NO)
      .neq('bill_no', SYNC_BILL_ROSTER)
      .neq('bill_no', SYNC_BILL_TATT)
      .neq('bill_no', SYNC_BILL_SATT)
      .order('created_at', { ascending: false });
    if (error) {
      setLoadError(error.message);
    } else {
      setReceipts(((data as unknown as Parameters<typeof liveRowToReceipt>[0][]) || []).map(liveRowToReceipt));
    }
    setLoading(false);
  }, []);

  // Realtime subscription
  useEffect(() => {
    if (!loggedIn) return;

    fetchReceipts();

    const channel = supabase
      .channel('receipts-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'receipts' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const raw = payload.new as Parameters<typeof liveRowToReceipt>[0];
          if (raw.bill_no === SETTINGS_BILL_NO || raw.bill_no.startsWith('-')) return;
          const mapped = liveRowToReceipt(raw);
          setReceipts((prev) => {
            if (prev.some((r) => r.id === mapped.id)) return prev;
            return [mapped, ...prev];
          });
        } else if (payload.eventType === 'UPDATE') {
          const raw = payload.new as Parameters<typeof liveRowToReceipt>[0];
          if (raw.bill_no === SETTINGS_BILL_NO || raw.bill_no.startsWith('-')) return;
          const mapped = liveRowToReceipt(raw);
          setReceipts((prev) => prev.map((r) => (r.id === mapped.id ? mapped : r)));
        } else if (payload.eventType === 'DELETE') {
          setReceipts((prev) => prev.filter((r) => r.id !== payload.old.id));
        }
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [loggedIn, fetchReceipts]);

  // Teachers can only ever be on the attendance tab.
  useEffect(() => {
    if (loggedIn && role === 'teacher' && tab !== 'attendance') setTab('attendance');
  }, [loggedIn, role, tab]);

  const handleLogin = useCallback((r: Role) => {
    setRole(r);
    setLoggedIn(true);
    setTab(r === 'teacher' ? 'attendance' : 'create');
  }, []);

  // Visible banner when any attendance/roster cloud write fails.
  useEffect(() => {
    return onSyncError((message) => {
      setSyncError(message);
      if (syncErrorTimer.current) clearTimeout(syncErrorTimer.current);
      syncErrorTimer.current = setTimeout(() => setSyncError(''), 8000);
    });
  }, []);

  const handleLogout = useCallback(() => {
    sessionStorage.removeItem('ssa_logged_in');
    sessionStorage.removeItem('ssa_access_key');
    sessionStorage.removeItem('ssa_role');
    setLoggedIn(false);
    setRole('staff');
    setReceipts([]);
    setTab('create');
    setProfileTarget(null);
  }, []);

  const handleSaved = useCallback(() => {
    fetchReceipts();
  }, [fetchReceipts]);

  const handleClearEdit = useCallback(() => {
    setEditingReceipt(null);
    setCollectPrefill(null);
  }, []);

  const handleCollectDues = useCallback(
    (student: { name: string; standard: string; guardianName: string }) => {
      setEditingReceipt(null);
      setCollectPrefill(student);
      setTab('create');
    },
    []
  );

  const handleEdit = useCallback((receipt: Receipt) => {
    setEditingReceipt(receipt);
    setTab('create');
  }, []);

  const [clearingName, setClearingName] = useState<string | null>(null);

  const handleClearDues = useCallback(
    async (student: { name: string }) => {
      const key = student.name.trim().toLowerCase();
      const target = receipts
        .filter((r) => r.student_name.trim().toLowerCase() === key)
        .sort(
          (a, b) =>
            new Date(b.bill_date + 'T00:00:00').getTime() -
              new Date(a.bill_date + 'T00:00:00').getTime() ||
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )[0];
      if (!target) return;
      setClearingName(student.name);
      const { error } = await supabase
        .from('receipts')
        .update({ remaining_dues: 0, pending_dues_months: '' })
        .eq('id', target.id);
      setClearingName(null);
      if (!error) fetchReceipts();
    },
    [receipts, fetchReceipts]
  );

  const openProfile = useCallback((name: string, standard: string, guardianName: string) => {
    setProfileTarget({ name, standard, guardianName });
  }, []);

  const profileStudent = useMemo(() => {
    if (!profileTarget) return null;
    const key = profileTarget.name.trim().toLowerCase();
    const found = computeStudents(receipts).find(
      (s) => s.name.trim().toLowerCase() === key
    );
    return (
      found || {
        name: profileTarget.name,
        standard: profileTarget.standard,
        guardianName: profileTarget.guardianName,
        totalPaid: 0,
        pendingDues: 0,
        cashPaid: 0,
        onlinePaid: 0,
        receiptCount: 0,
        lastPaymentDate: '',
        dueMonths: '',
        receipts: [],
      }
    );
  }, [profileTarget, receipts]);

  if (!loggedIn) {
    return <Login onLogin={handleLogin} />;
  }

  if (profileTarget && profileStudent) {
    return (
      <StudentProfile
        student={profileStudent}
        onBack={() => setProfileTarget(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Top Header */}
      <header className="bg-red-700 text-white shadow-md print:hidden">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center w-10 h-10 bg-white/15 rounded-lg backdrop-blur-sm">
                <School size={22} />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold tracking-wide uppercase leading-tight">
                  Shiksha Sagar Academy
                </h1>
                <p className="text-xs opacity-80 hidden sm:block">
                  An English Medium School | Nur. to Vth | Baharampur, East Champaran
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-1.5 text-xs">
                {realtimeConnected ? (
                  <>
                    <Wifi size={14} className="text-green-300" />
                    <span className="text-green-200">Live</span>
                  </>
                ) : (
                  <>
                    <WifiOff size={14} className="text-yellow-200" />
                    <span className="text-yellow-200">Connecting...</span>
                  </>
                )}
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 rounded-lg px-3 py-2 text-xs font-medium transition"
              >
                <LogOut size={14} /> <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Tab Navigation */}
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-30 print:hidden">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="flex">
            {role !== 'teacher' && (
              <button
                onClick={() => setTab('create')}
              className={`flex items-center gap-2 px-4 sm:px-6 py-3.5 text-sm font-medium border-b-2 transition ${
                tab === 'create'
                  ? 'border-red-600 text-red-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <FilePlus size={17} />
              <span className="hidden sm:inline">Create Receipt</span>
              <span className="sm:hidden">Create</span>
            </button>
            )}
            {role !== 'teacher' && (
              <button
                onClick={() => setTab('dashboard')}
              className={`flex items-center gap-2 px-4 sm:px-6 py-3.5 text-sm font-medium border-b-2 transition ${
                tab === 'dashboard'
                  ? 'border-red-600 text-red-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <LayoutDashboard size={17} />
              <span className="hidden sm:inline">Dashboard</span>
              <span className="sm:hidden">Dashboard</span>
            </button>
            )}
            {role !== 'teacher' && (
              <button
                onClick={() => setTab('dues')}
              className={`flex items-center gap-2 px-4 sm:px-6 py-3.5 text-sm font-medium border-b-2 transition ${
                tab === 'dues'
                  ? 'border-red-600 text-red-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <AlertTriangle size={17} />
              <span className="hidden sm:inline">Pending Dues</span>
              <span className="sm:hidden">Dues</span>
            </button>
            )}
            {(role === 'admin' || role === 'teacher') && (
              <button
                onClick={() => setTab('attendance')}
                className={`flex items-center gap-2 px-4 sm:px-6 py-3.5 text-sm font-medium border-b-2 transition ${
                  tab === 'attendance'
                    ? 'border-red-600 text-red-700'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <CalendarCheck2 size={17} />
                <span className="hidden sm:inline">Attendance</span>
                <span className="sm:hidden">Attend.</span>
              </button>
            )}
            {role === 'admin' && (
              <button
                onClick={() => setTab('settings')}
                className={`flex items-center gap-2 px-4 sm:px-6 py-3.5 text-sm font-medium border-b-2 transition ${
                  tab === 'settings'
                    ? 'border-red-600 text-red-700'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <Settings size={17} />
                <span className="hidden sm:inline">Settings</span>
                <span className="sm:hidden">Settings</span>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 print:p-0 print:max-w-none">
        {syncError && (
          <div className="bg-red-600 border border-red-700 rounded-lg px-4 py-3 text-sm text-white mb-4 flex items-center gap-2 shadow-md">
            <AlertTriangle size={16} /> Cloud sync failed — {syncError} Your data is saved on this device and will need re-entering on other phones until this is fixed.
          </div>
        )}

        {loadError && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700 mb-4">
            Failed to load receipts: {loadError}
          </div>
        )}

        {tab === 'attendance' && (role === 'admin' || role === 'teacher') && (
          <AttendanceTab role={role} receipts={receipts} onOpenProfile={openProfile} />
        )}

        {tab === 'create' && role !== 'teacher' && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-4 flex items-center gap-2">
              <FilePlus size={18} className="text-red-600" />
              {editingReceipt ? 'Edit Receipt' : 'New Fee Receipt'}
            </h2>
            <ReceiptForm
              receipts={receipts}
              collectPrefill={collectPrefill}
              onSaved={handleSaved}
              editingReceipt={editingReceipt}
              onClearEdit={handleClearEdit}
            />
          </div>
        )}

        {tab === 'dues' && role !== 'teacher' && (
          <div>
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 size={28} className="text-red-500 animate-spin" />
              </div>
            ) : (
              <PendingDuesList
                receipts={receipts}
                role={role}
                onCollectDues={handleCollectDues}
                onClearDues={handleClearDues}
                clearingName={clearingName}
                onOpenProfile={openProfile}
              />
            )}
          </div>
        )}

        {tab === 'settings' && role === 'admin' && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
            <AdminSettings accessKey={sessionStorage.getItem('ssa_access_key') || ''} />
          </div>
        )}

        {tab === 'dashboard' && role !== 'teacher' && (
          <div>
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 size={28} className="text-red-500 animate-spin" />
              </div>
            ) : (
              <Dashboard receipts={receipts} role={role} onDeleted={fetchReceipts} onEdit={handleEdit} onOpenProfile={openProfile} />
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="text-center py-6 text-xs text-gray-400 print:hidden">
        Shiksha Sagar Academy | Fee Receipt Management System
      </footer>
    </div>
  );
}
