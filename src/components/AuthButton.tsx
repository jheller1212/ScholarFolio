import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LogIn, User, X, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { startOrcidSignIn } from '../lib/orcidSignIn';
import { setPendingEmailConsent, clearPendingEmailConsent } from '../lib/emailPreferences';
import { AuthLegalNotice } from './AuthLegalNotice';
import { OPEN_AUTH_EVENT, type OpenAuthDetail } from '../lib/openAuth';
import { trackEvent } from '../lib/analytics';
import { OrcidIcon } from './OrcidIcon';
import { DIGEST_SIGNUP_LABEL } from '../lib/digestConsent';
import { MONTHLY_FREE_LOOKUPS } from '../lib/constants';
import { useFocusTrap } from '../hooks/useFocusTrap';

export function AuthButton() {
  const { user, loading, signIn, signUp, signInWithGoogle } = useAuth();
  const [showModal, setShowModal] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);
  const [emailOptIn, setEmailOptIn] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const closeModal = () => setShowModal(false);
  const cardRef = useFocusTrap(closeModal, showModal);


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
          // Park consent locally only once signup succeeded; it's written to
          // the DB on first sign-in (email confirmation means no session yet).
          // The email is stored so the flush can verify it lands on the right
          // account on shared browsers.
          if (emailOptIn) setPendingEmailConsent({ digest_opt_in: true }, 'signup', email);
          else clearPendingEmailConsent();
          // No session until the emailed link is clicked; closing silently
          // left people wondering whether sign-up worked.
          if (needsConfirmation) {
            setConfirmSent(true);
          } else {
            setShowModal(false);
            resetForm();
          }
        }
      } else {
        // A sign-in must never inherit consent parked by someone else's
        // abandoned signup on this browser.
        clearPendingEmailConsent();
        const { error } = await signIn(email, password);
        if (error) {
          setError(error);
        } else {
          setShowModal(false);
          resetForm();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setEmail('');
    setPassword('');
    setError(null);
    setConfirmSent(false);
    setResetSent(false);
    setShowPassword(false);
    setEmailOptIn(false);
  };

  const openModal = (signUp: boolean) => {
    resetForm();
    setIsSignUp(signUp);
    setShowModal(true);
  };

  // Other parts of the page ("Create free account" on the landing page, the
  // year-in-review story) open this dialog through a window event.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<OpenAuthDetail>).detail;
      trackEvent('signup_prompt_click', { context: detail?.context ?? 'unknown', signUp: detail?.signUp ?? true });
      openModal(detail?.signUp ?? true);
    };
    window.addEventListener(OPEN_AUTH_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_AUTH_EVENT, onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openModal only resets local form state
  }, []);

  if (loading) return null;
  if (user) {
    return null;
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          onClick={() => openModal(false)}
          aria-label="Sign in"
          className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium text-[#1f5c5c] dark:text-[#5bbdbd] hover:bg-[#eaf4f4] dark:hover:bg-[#2d7d7d]/20 rounded-lg transition-colors"
        >
          <LogIn className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Sign in</span>
        </button>
        <button
          onClick={() => openModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium text-white bg-[#2d7d7d] hover:bg-[#1f5c5c] rounded-lg transition-colors"
          title={`Free account: ${MONTHLY_FREE_LOOKUPS} fresh lookups a month and a permanent profile URL`}
        >
          Sign up
        </button>
      </div>

      {showModal && createPortal(
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          onClick={closeModal}
        >
          <div ref={cardRef} className="bg-white dark:bg-gray-900 rounded-xl shadow-xl max-w-sm w-full p-6" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h2 id="auth-modal-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                {isSignUp ? 'Create account' : 'Sign in'}
              </h2>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Optional email consent — must stay unticked by default (GDPR) */}
            {isSignUp && (
              <label className="flex items-start gap-2 text-xs text-gray-600 mb-3">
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

            {/* Google sign-in */}
            <button
              onClick={async () => {
                // Consent must survive the OAuth redirect; flushed on return
                // (the flush verifies the account is newly created).
                if (isSignUp && emailOptIn) setPendingEmailConsent({ digest_opt_in: true }, 'signup');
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

            {/* ORCID sign-in */}
            <button
              onClick={() => {
                if (isSignUp && emailOptIn) setPendingEmailConsent({ digest_opt_in: true }, 'signup');
                else clearPendingEmailConsent();
                startOrcidSignIn().then(r => { if (r.error) setError(r.error); });
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors mt-2"
            >
              <OrcidIcon />
              Continue with ORCID
            </button>

            <div className="flex items-center gap-3 my-1">
              <div className="flex-1 h-px bg-gray-200" />
              <span className="text-xs text-gray-400">or</span>
              <div className="flex-1 h-px bg-gray-200" />
            </div>

            {confirmSent ? (
              <div className="text-center py-4">
                <div className="w-12 h-12 bg-[#eaf4f4] rounded-full flex items-center justify-center mx-auto mb-3">
                  <User className="h-6 w-6 text-[#2d7d7d]" />
                </div>
                <p className="text-sm text-gray-700 mb-1">Check your email</p>
                <p className="text-xs text-gray-500">
                  We sent a confirmation link to <strong>{email}</strong>
                </p>
                <button
                  onClick={closeModal}
                  className="mt-4 px-4 py-2 text-sm bg-[#2d7d7d] text-white rounded-lg hover:bg-[#1f5c5c]"
                >
                  Got it
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Email</label>
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2d7d7d]/20 focus:border-[#2d7d7d]"
                    placeholder="you@university.edu"
                  />
                </div>
                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Password</label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      required
                      minLength={6}
                      className="w-full px-3 py-2 pr-10 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2d7d7d]/20 focus:border-[#2d7d7d]"
                      placeholder="Min 6 characters"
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
                </div>

                {!isSignUp && !resetSent && (
                  <div className="text-right -mt-2">
                    <button
                      type="button"
                      disabled={sendingReset}
                      onClick={async () => {
                        if (!email.trim()) {
                          setError('Enter your email address first.');
                          return;
                        }
                        setSendingReset(true);
                        setError(null);
                        const { error } = await supabase.auth.resetPasswordForEmail(email, {
                          redirectTo: window.location.origin,
                        });
                        setSendingReset(false);
                        if (error) {
                          setError(error.message);
                        } else {
                          setResetSent(true);
                        }
                      }}
                      className="text-[10px] text-[#2d7d7d] hover:underline font-medium"
                    >
                      {sendingReset ? 'Sending...' : 'Forgot password?'}
                    </button>
                  </div>
                )}

                {resetSent && (
                  <p className="text-xs text-green-700 bg-green-50 px-3 py-2 rounded-lg">
                    Password reset link sent to <strong>{email}</strong>. Check your inbox.
                  </p>
                )}

                {error && (
                  <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg" role="alert">{error}</p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2 text-sm font-medium text-white bg-[#2d7d7d] rounded-lg hover:bg-[#1f5c5c] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Please wait...' : isSignUp ? 'Create account' : 'Sign in'}
                </button>

                {isSignUp && (
                  <p className="text-xs text-center text-gray-500">
                    You'll get <strong>{MONTHLY_FREE_LOOKUPS} free profile lookups every month</strong>.
                  </p>
                )}

                <p className="text-xs text-center text-gray-500">
                  {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                  <button
                    type="button"
                    onClick={() => { setIsSignUp(!isSignUp); setError(null); }}
                    className="text-[#2d7d7d] hover:underline font-medium"
                  >
                    {isSignUp ? 'Sign in' : 'Sign up'}
                  </button>
                </p>
              </form>
            )}

            <AuthLegalNotice className="mt-4 text-center" />
            <p className="mt-1 text-[11px] text-center text-gray-400">
              ScholarFolio is not intended for ranking or evaluating researchers.
            </p>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
