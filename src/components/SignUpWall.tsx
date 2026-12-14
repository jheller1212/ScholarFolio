import React, { useState } from 'react';
import { X, Mail, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { setPendingEmailConsent, clearPendingEmailConsent } from '../lib/emailPreferences';
import { startOrcidSignIn } from '../lib/orcidSignIn';
import { AuthLegalNotice } from './AuthLegalNotice';
import { OrcidIcon } from './OrcidIcon';
import { DIGEST_SIGNUP_LABEL } from '../lib/digestConsent';
import { ANON_FREE_LOOKUPS, MONTHLY_FREE_LOOKUPS } from '../lib/constants';
import { useFocusTrap } from '../hooks/useFocusTrap';

/**
 * How the wall was closed. The caller keeps the visitor's pending intent
 * (the profile they wanted) unless they actually walked away, because an
 * email confirmation finishes in another tab long after this closes.
 */
export type SignUpWallOutcome = 'dismissed' | 'awaiting-confirmation' | 'signed-in';

interface SignUpWallProps {
  onClose: (outcome: SignUpWallOutcome) => void;
  /** Set when the visitor came from "claim this profile" rather than the search limit. */
  claimSlug?: string;
}

export function SignUpWall({ onClose, claimSlug }: SignUpWallProps) {
  const { signIn, signUp, signInWithGoogle } = useAuth();
  const [isSignUp, setIsSignUp] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);
  const [emailOptIn, setEmailOptIn] = useState(false);

  const dismiss = () => onClose(confirmSent ? 'awaiting-confirmation' : 'dismissed');
  const cardRef = useFocusTrap(dismiss);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (isSignUp) {
        const { error, needsConfirmation } = await signUp(email, password);
        if (error) {
          setError(error);
        } else {
          // Park consent locally only once signup succeeded; written to the
          // DB on first sign-in. Email stored so the flush verifies ownership.
          if (emailOptIn) setPendingEmailConsent({ digest_opt_in: true }, 'signup-wall', email);
          else clearPendingEmailConsent();
          // With email confirmation on there is no session yet; closing here
          // looked like nothing happened, so say where the next step is.
          if (needsConfirmation) setConfirmSent(true);
          else onClose('signed-in');
        }
      } else {
        // A sign-in must never inherit consent parked by someone else's
        // abandoned signup on this browser.
        clearPendingEmailConsent();
        const { error } = await signIn(email, password);
        if (error) {
          setError(error);
        } else {
          onClose('signed-in');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signup-wall-title"
      onClick={dismiss}
    >
      <div ref={cardRef} className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl max-w-sm w-full p-6 modal-card" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 id="signup-wall-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            {confirmSent
              ? 'Check your inbox'
              : claimSlug
                ? 'Claim your profile'
                : isSignUp ? 'Sign up to continue' : 'Sign in to continue'}
          </h2>
          <button onClick={dismiss} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        {confirmSent ? (
          <div className="text-center py-2" role="status">
            <div className="w-12 h-12 bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 rounded-full flex items-center justify-center mx-auto mb-3">
              <Mail className="h-6 w-6 text-[#2d7d7d]" />
            </div>
            <p className="text-sm text-gray-700 dark:text-gray-300 mb-1">
              We sent a confirmation link to <strong>{email}</strong>.
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Click it to activate your account. We&apos;ll bring you straight back to {claimSlug ? 'finish claiming your profile' : 'the profile you were opening'}.
              No email after a few minutes? Check your spam folder.
            </p>
            <button
              onClick={dismiss}
              className="mt-4 px-4 py-2 text-sm bg-[#2d7d7d] text-white rounded-lg hover:bg-[#1f5c5c]"
            >
              Got it
            </button>
          </div>
        ) : (
          <>
            {claimSlug ? (
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-5">
                Get <strong>scholarfolio.org/{claimSlug}</strong> as your permanent profile link, free. We confirm it&apos;s you through your ORCID iD, so signing in with ORCID is the quickest route.
              </p>
            ) : (
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-5">
                You've used your {ANON_FREE_LOOKUPS} free lookups. Sign up to <strong>claim your research profile</strong> and get a permanent URL — plus {MONTHLY_FREE_LOOKUPS} fresh profile lookups every month, free.
              </p>
            )}

            {/* Claiming is verified via ORCID, so offer it first on that path */}
            {claimSlug && (
              <button
                onClick={() => {
                  if (isSignUp && emailOptIn) setPendingEmailConsent({ digest_opt_in: true }, 'signup-wall');
                  else clearPendingEmailConsent();
                  startOrcidSignIn().then(r => { if (r.error) setError(r.error); });
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 mb-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
              >
                <OrcidIcon className="h-4 w-4" />
                Continue with ORCID
              </button>
            )}

            {/* Optional email consent — must stay unticked by default (GDPR) */}
            {isSignUp && (
              <label className="flex items-start gap-2 text-xs text-gray-600 dark:text-gray-400 mb-3">
                <input
                  type="checkbox"
                  checked={emailOptIn}
                  onChange={e => setEmailOptIn(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 text-[#2d7d7d] focus:ring-[#2d7d7d]"
                />
                <span>
                  {DIGEST_SIGNUP_LABEL} <span className="text-gray-400">(optional, unsubscribe anytime)</span>
                </span>
              </label>
            )}

            {/* Google sign-up */}
            <button
              onClick={async () => {
                // Consent must survive the OAuth redirect; flushed on return
                // (the flush verifies the account is newly created).
                if (isSignUp && emailOptIn) setPendingEmailConsent({ digest_opt_in: true }, 'signup-wall');
                else clearPendingEmailConsent();
                const { error } = await signInWithGoogle();
                if (error) setError(error);
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Continue with Google
            </button>

            <div className="flex items-center gap-3 my-3">
              <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
              <span className="text-xs text-gray-400">or</span>
              <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  aria-label="Email"
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2d7d7d]/20 focus:border-[#2d7d7d]"
                  placeholder="you@university.edu"
                />
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  minLength={6}
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  aria-label="Password"
                  className="w-full px-3 py-2 pr-10 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2d7d7d]/20 focus:border-[#2d7d7d]"
                  placeholder="Password (min 6 characters)"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              {error && (
                <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">{error}</p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2 text-sm font-medium text-white bg-[#2d7d7d] rounded-lg hover:bg-[#1f5c5c] disabled:opacity-50 transition-colors"
              >
                {submitting ? 'Please wait...' : isSignUp ? 'Create account' : 'Sign in'}
              </button>

              <p className="text-xs text-center text-gray-500">
                {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                <button
                  type="button"
                  onClick={() => { setIsSignUp(!isSignUp); setError(null); }}
                  className="text-[#2d7d7d] hover:underline font-medium"
                >
                  {isSignUp ? 'Sign in' : 'Sign up free'}
                </button>
              </p>
            </form>

            <AuthLegalNotice className="mt-4 text-center" />
          </>
        )}
      </div>
    </div>
  );
}
