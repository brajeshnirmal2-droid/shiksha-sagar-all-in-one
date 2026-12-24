import { useState, useEffect } from 'react';
import { Settings, KeyRound, Loader2, CheckCircle2, AlertCircle, ShieldCheck, Users, CalendarCheck2 } from 'lucide-react';
import { fetchSettings, persistSettings, type SchoolSettings } from '@/lib/settings';

interface Props {
  accessKey: string;
}

export default function AdminSettings({ accessKey }: Props) {
  const [current, setCurrent] = useState<SchoolSettings | null>(null);
  const [adminPass, setAdminPass] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [teacherPass, setTeacherPass] = useState('');
  const [confirmAdmin, setConfirmAdmin] = useState('');
  const [confirmStaff, setConfirmStaff] = useState('');
  const [confirmTeacher, setConfirmTeacher] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    (async () => {
      const { settings } = await fetchSettings();
      setCurrent(settings);
    })();
  }, []);

  const handleSave = async () => {
    setError('');
    setSuccess('');

    const adminPassword = current?.adminPassword || 'admin123';

    if (adminPass || confirmAdmin) {
      if (adminPass.length < 4) {
        setError('New Admin password must be at least 4 characters.');
        return;
      }
      if (adminPass !== confirmAdmin) {
        setError('New Admin passwords do not match.');
        return;
      }
    }

    if (staffPass || confirmStaff) {
      if (staffPass.length < 4) {
        setError('New Staff password must be at least 4 characters.');
        return;
      }
      if (staffPass !== confirmStaff) {
        setError('New Staff passwords do not match.');
        return;
      }
    }

    if (teacherPass || confirmTeacher) {
      if (teacherPass.length < 4) {
        setError('New Attendance Teacher password must be at least 4 characters.');
        return;
      }
      if (teacherPass !== confirmTeacher) {
        setError('New Attendance Teacher passwords do not match.');
        return;
      }
    }

    if (!adminPass && !staffPass && !teacherPass) {
      setError('Enter a new password for Admin, Staff, and/or Attendance Teacher first.');
      return;
    }

    setSaving(true);
    const next: SchoolSettings = {
      adminPassword: adminPass ? adminPass : adminPassword,
      staffPassword: staffPass ? staffPass : current?.staffPassword || 'shiksha123',
      teacherPassword: teacherPass ? teacherPass : current?.teacherPassword || 'teacher123',
      schoolName: current?.schoolName || 'Shiksha Sagar Academy',
    };
    const result = await persistSettings(next);
    setSaving(false);

    if (!result.ok) {
      setError('Could not update passwords. Please try again.');
      return;
    }
    setSuccess(
      result.cloud
        ? 'Passwords updated! All phones will use the new passwords at next login.'
        : 'Passwords saved on this device only — cloud sync unavailable. Other phones keep the old passwords.'
    );
    setAdminPass('');
    setStaffPass('');
    setTeacherPass('');
    setConfirmAdmin('');
    setConfirmStaff('');
    setConfirmTeacher('');
    setTimeout(() => setSuccess(''), 5000);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-10 h-10 bg-red-50 rounded-xl">
          <Settings size={20} className="text-red-600" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-gray-800">Admin Settings</h2>
          <p className="text-xs text-gray-500">Manage login passwords for Admin and Staff roles.</p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle size={16} /> {error}
        </div>
      )}
      {success && (
        <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 text-sm text-green-700 flex items-center gap-2">
          <CheckCircle2 size={16} /> {success}
        </div>
      )}

      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
        <ShieldCheck size={18} className="text-blue-600 mt-0.5" />
        <div className="text-sm text-blue-800">
          <p className="font-semibold mb-1">Role overview</p>
          <p className="text-xs leading-relaxed">
            <strong>Admin</strong> — full access: edit or delete receipts, view all analytics, change passwords.<br />
            <strong>Staff</strong> — can only create new fee receipts and view student dues. Edit, Delete, and Settings are hidden.<br />
            <strong>Attendance Teacher</strong> — can only open the Attendance tab to mark daily attendance. Cannot edit or delete past attendance or receipts. Settings is completely hidden.
          </p>
        </div>
      </div>

      {/* Admin password */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-red-600" />
          <h3 className="text-sm font-semibold text-gray-700">Change Admin Password</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">New Admin Password</label>
            <div className="relative">
              <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                value={adminPass}
                onChange={(e) => setAdminPass(e.target.value)}
                placeholder="Enter new admin password"
                className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Confirm Admin Password</label>
            <div className="relative">
              <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                value={confirmAdmin}
                onChange={(e) => setConfirmAdmin(e.target.value)}
                placeholder="Re-enter admin password"
                className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Staff password */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Users size={16} className="text-red-600" />
          <h3 className="text-sm font-semibold text-gray-700">Change Staff Password</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">New Staff Password</label>
            <div className="relative">
              <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                value={staffPass}
                onChange={(e) => setStaffPass(e.target.value)}
                placeholder="Enter new staff password"
                className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Confirm Staff Password</label>
            <div className="relative">
              <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                value={confirmStaff}
                onChange={(e) => setConfirmStaff(e.target.value)}
                placeholder="Re-enter staff password"
                className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Teacher password */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <CalendarCheck2 size={16} className="text-red-600" />
          <h3 className="text-sm font-semibold text-gray-700">Change Attendance Teacher Password</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">New Teacher Password</label>
            <div className="relative">
              <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                value={teacherPass}
                onChange={(e) => setTeacherPass(e.target.value)}
                placeholder="Enter new teacher password"
                className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Confirm Teacher Password</label>
            <div className="relative">
              <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                value={confirmTeacher}
                onChange={(e) => setConfirmTeacher(e.target.value)}
                placeholder="Re-enter teacher password"
                className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
              />
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white font-semibold px-5 py-3 rounded-xl text-sm transition shadow-sm"
      >
        {saving ? <><Loader2 size={17} className="animate-spin" /> Saving...</> : <><KeyRound size={17} /> Save Passwords</>}
      </button>
    </div>
  );
}
