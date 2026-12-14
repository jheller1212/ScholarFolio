import { useState, useEffect } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { Coins, Heart, Shield, LogOut, User, ChevronDown, Trash2, Loader2, Download, Mail } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { AuthButton } from './AuthButton';
import { EmailPreferencesModal } from './EmailPreferencesModal';
import { useAuth } from '../contexts/AuthContext';
import { ANON_FREE_LOOKUPS } from '../lib/constants';
import { supabase } from '../lib/supabase';
import { ADMIN_EMAIL } from '../lib/constants';
import { isPlaceholderEmail } from '../lib/accountEmail';

interface AuthHeaderControlsProps {
  onBuyCredits: () => void;
  onAdmin?: () => void;
  anonSearchesUsed?: number;
  anonFreeLimit?: number;
}

export function AuthHeaderControls({ onBuyCredits, onAdmin, anonSearchesUsed = 0, anonFreeLimit = ANON_FREE_LOOKUPS }: AuthHeaderControlsProps) {
  const { user, credits, signOut } = useAuth();
  const isAdmin = user?.email === ADMIN_EMAIL;
  // ORCID-only logins have a placeholder address; never present it as theirs.
  const needsEmail = isPlaceholderEmail(user?.email);
  const [unresolvedCount, setUnresolvedCount] = useState(0);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showEmailPrefs, setShowEmailPrefs] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [exporting, setExporting] = useState(false);

  const closeDeleteDialog = () => {
    if (deleting) return;
    setShowDeleteConfirm(false);
    setDeleteError(null);
    setDeleteConfirmText('');
  };
  const deleteDialogRef = useFocusTrap(closeDeleteDialog, showDeleteConfirm);

  useEffect(() => {
    if (!isAdmin) return;
    supabase
      .from('profile_reports')
      .select('id', { count: 'exact', head: true })
      .eq('resolved', false)
      .then(({ count }) => { if (count != null) setUnresolvedCount(count); });
  }, [isAdmin]);

  const handleExportData = async () => {
    setExporting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL || ''}/functions/v1/export-data`,
        {
          headers: { Authorization: `Bearer ${session.access_token}` },
        }
      );
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scholarfolio-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Data export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Not authenticated');
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL || ''}/functions/v1/delete-account`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
        }
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to delete account');
      await supabase.auth.signOut();
      window.location.reload();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Something went wrong');
      setDeleting(false);
    }
  };

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        {anonSearchesUsed > 0 && (
          // Visible on phones too: it is the only warning before the sign-up wall.
          <span
            className="text-[10px] sm:text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap"
            aria-label={`${Math.max(0, anonFreeLimit - anonSearchesUsed)} of ${anonFreeLimit} free lookups left`}
            title="Free profile lookups left before signing up. Cached profiles and direct links are always free."
          >
            <span className="sm:hidden">{Math.max(0, anonFreeLimit - anonSearchesUsed)} free</span>
            <span className="hidden sm:inline">{Math.max(0, anonFreeLimit - anonSearchesUsed)}/{anonFreeLimit} free</span>
          </span>
        )}
        <AuthButton />
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {credits !== null && (
        <button
          onClick={onBuyCredits}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            credits <= 2 && credits > 0
              ? 'text-amber-700 bg-amber-50 border border-amber-200 hover:bg-amber-100'
              : credits <= 0
                ? 'text-red-700 bg-red-50 border border-red-200 hover:bg-red-100'
                : 'text-[#2d7d7d] bg-[#eaf4f4] border border-[#2d7d7d]/20 hover:bg-[#d5ebeb]'
          }`}
          title="Fresh lookups left (this month's free allowance plus any extras). Cached profiles are always free."
        >
          <Coins className="h-3.5 w-3.5" />
          {credits} lookup{credits !== 1 ? 's' : ''}
        </button>
      )}

      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#2d7d7d]"
            aria-label="Account menu"
          >
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2d7d7d]/10">
              <User className="h-3.5 w-3.5 text-[#2d7d7d]" />
            </div>
            <ChevronDown className="h-3 w-3 text-gray-400" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="dropdown-content z-50 min-w-[200px] overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900"
            sideOffset={6}
            align="end"
          >
            <DropdownMenu.Label className="px-3 pt-3 pb-1">
              <p className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate max-w-[180px]">
                {needsEmail ? 'Signed in with ORCID' : user.email}
              </p>
              {needsEmail && (
                <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">No email address yet</p>
              )}
              {credits !== null && (
                <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                  {credits} fresh lookup{credits !== 1 ? 's' : ''} left
                </p>
              )}
            </DropdownMenu.Label>

            <DropdownMenu.Separator className="my-1.5 h-px bg-gray-200 dark:bg-gray-700" />

            <DropdownMenu.Item
              className="flex items-center gap-2 px-3 py-2 text-xs text-gray-700 dark:text-gray-300 outline-none cursor-pointer hover:bg-[#eaf4f4] dark:hover:bg-[#2d7d7d]/20 hover:text-[#2d7d7d] transition-colors"
              onSelect={onBuyCredits}
            >
              <Heart className="h-3.5 w-3.5" />
              Support ScholarFolio
            </DropdownMenu.Item>

            <DropdownMenu.Item
              className="flex items-center gap-2 px-3 py-2 text-xs text-gray-700 dark:text-gray-300 outline-none cursor-pointer hover:bg-[#eaf4f4] dark:hover:bg-[#2d7d7d]/20 hover:text-[#2d7d7d] transition-colors"
              onSelect={handleExportData}
              disabled={exporting}
            >
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              {exporting ? 'Exporting...' : 'Download my data'}
            </DropdownMenu.Item>

            <DropdownMenu.Item
              className="flex items-center gap-2 px-3 py-2 text-xs text-gray-700 dark:text-gray-300 outline-none cursor-pointer hover:bg-[#eaf4f4] dark:hover:bg-[#2d7d7d]/20 hover:text-[#2d7d7d] transition-colors"
              onSelect={() => setShowEmailPrefs(true)}
            >
              <Mail className="h-3.5 w-3.5" />
              {needsEmail ? 'Add your email for updates' : 'Email preferences'}
            </DropdownMenu.Item>

            {isAdmin && onAdmin && (
              <DropdownMenu.Item
                className="flex items-center gap-2 px-3 py-2 text-xs text-gray-700 dark:text-gray-300 outline-none cursor-pointer hover:bg-[#eaf4f4] dark:hover:bg-[#2d7d7d]/20 hover:text-[#2d7d7d] transition-colors"
                onSelect={onAdmin}
              >
                <div className="relative">
                  <Shield className="h-3.5 w-3.5" />
                  {unresolvedCount > 0 && (
                    <span className="absolute -top-1 -right-1.5 min-w-[12px] h-[12px] flex items-center justify-center bg-red-500 text-white text-[8px] font-bold rounded-full px-0.5">
                      {unresolvedCount}
                    </span>
                  )}
                </div>
                Admin Dashboard
              </DropdownMenu.Item>
            )}

            <DropdownMenu.Separator className="my-1.5 h-px bg-gray-200 dark:bg-gray-700" />

            <DropdownMenu.Item
              className="flex items-center gap-2 px-3 py-2 text-xs text-gray-700 dark:text-gray-300 outline-none cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              onSelect={signOut}
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </DropdownMenu.Item>

            <DropdownMenu.Item
              className="flex items-center gap-2 px-3 py-2 text-xs text-red-600 dark:text-red-400 outline-none cursor-pointer hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
              onSelect={() => setShowDeleteConfirm(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete account
            </DropdownMenu.Item>

            <div className="h-1.5" />
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      {showEmailPrefs && <EmailPreferencesModal onClose={() => setShowEmailPrefs(false)} />}

      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto p-4 bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          onClick={closeDeleteDialog}
        >
          <div ref={deleteDialogRef} className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 p-6 max-w-sm w-full m-auto" onClick={e => e.stopPropagation()}>
            <h3 id="delete-account-title" className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-2">Delete your account?</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              This will permanently delete your account, credits, and all associated data. This action cannot be undone.
            </p>
            <div className="mb-4">
              <label htmlFor="delete-account-confirm" className="block text-sm text-gray-600 dark:text-gray-400 mb-1.5">
                Type <span className="font-mono font-semibold text-red-600">DELETE</span> to confirm
              </label>
              <input
                id="delete-account-confirm"
                type="text"
                value={deleteConfirmText}
                onChange={e => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent"
                autoFocus
              />
            </div>
            {deleteError && (
              <p className="text-xs text-red-600 dark:text-red-400 mb-3 bg-red-50 dark:bg-red-900/20 rounded-lg p-2">
                {deleteError}
              </p>
            )}
            <div className="flex gap-3 justify-end">
              <button
                onClick={closeDeleteDialog}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={deleting || deleteConfirmText !== 'DELETE'}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  'Delete permanently'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
