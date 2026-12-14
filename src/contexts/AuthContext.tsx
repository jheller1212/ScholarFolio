import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { logError } from '../lib/errorLogger';
import { trackEvent } from '../lib/analytics';
import { flushPendingEmailConsent } from '../lib/emailPreferences';
import { startOrcidLink } from '../lib/orcidSignIn';
import { parseLookupAllowance, lookupsAvailable, type LookupAllowance } from '../lib/allowance';

interface AuthState {
  user: User | null;
  session: Session | null;
  /** Fresh lookups available now (monthly allowance left + extras). */
  credits: number | null;
  /** Breakdown of `credits`; null when signed out or the server predates the monthly allowance. */
  allowance: LookupAllowance | null;
  loading: boolean;
  showWelcome: boolean;
  showPasswordReset: boolean;
  dismissWelcome: () => void;
  dismissPasswordReset: () => void;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  /** needsConfirmation: account created but no session until the emailed link is clicked. */
  signUp: (email: string, password: string) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  /** Connect ORCID to the signed-in account (leaves for ORCID on success). */
  linkOrcid: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshCredits: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [allowance, setAllowance] = useState<LookupAllowance | null>(null);
  const [loading, setLoading] = useState(true);
  const [showWelcome, setShowWelcome] = useState(false);
  const [showPasswordReset, setShowPasswordReset] = useState(false);
  const dismissWelcome = () => setShowWelcome(false);
  const dismissPasswordReset = () => setShowPasswordReset(false);

  const updatePassword = async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: error.message };
    setShowPasswordReset(false);
    return { error: null };
  };

  const fetchCredits = async (userId: string) => {
    const { data: allowanceData, error: allowanceError } = await supabase.rpc('get_lookup_allowance');
    const parsed = allowanceError ? null : parseLookupAllowance(allowanceData);
    if (parsed) {
      setAllowance(parsed);
      setCredits(lookupsAvailable(parsed));
      return;
    }

    // Fallback for a database without the monthly-allowance migration: the
    // plain balance is still the number of lookups the server will allow.
    setAllowance(null);
    const { data, error } = await supabase
      .from('user_credits')
      .select('credits_remaining')
      .eq('user_id', userId)
      .maybeSingle();

    if (!error && data) {
      setCredits(data.credits_remaining);
    } else if (error) {
      // A transient fetch failure is not "no lookups left": keep the balance
      // unknown (null) so the UI never opens the support wall on a guess. The
      // server enforces the allowance on the next lookup either way.
      logError({ category: 'auth', message: `Credit fetch failed: ${error.message}`, component: 'AuthContext', action: 'fetch-credits', context: { code: error.code } });
      setCredits(null);
    } else {
      // No row yet (brand-new account before the trigger ran): nothing to spend.
      setCredits(0);
    }
  };

  const refreshCredits = async () => {
    if (user) {
      await fetchCredits(user.id);
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchCredits(session.user.id);
        // Consent given on a signup form lands before the session exists
        // (email confirm / OAuth redirect) — persist it now.
        flushPendingEmailConsent(session.user);
      }
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        if (session?.user) {
          fetchCredits(session.user.id);
          flushPendingEmailConsent(session.user);
          // Show password reset modal when user clicks recovery link
          if (event === 'PASSWORD_RECOVERY') {
            setShowPasswordReset(true);
          }
          // Detect new sign-up (account created in the last 30s, not a returning ORCID user)
          if (event === 'SIGNED_IN') {
            const createdAt = new Date(session.user.created_at).getTime();
            const now = Date.now();
            const isNewAccount = now - createdAt < 30000;
            const provider = session.user.app_metadata?.provider;
            // ORCID magic-link sign-ins for existing users should not trigger welcome
            const isOrcidReturning = session.user.app_metadata?.orcid_id && provider !== 'orcid';
            if (isNewAccount) {
              trackEvent('signup', { provider: provider || 'email' });
              if ((provider === 'google' || session.user.user_metadata?.provider === 'orcid') && !isOrcidReturning) {
                setShowWelcome(true);
              }
            }
          }
        } else {
          setCredits(null);
          setAllowance(null);
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  };

  const signUp = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('already registered') || msg.includes('already been registered') || msg.includes('duplicate') || msg.includes('unique constraint')) {
        return { error: 'This email is already registered. If you signed up with Google, please use "Continue with Google" to sign in.', needsConfirmation: false };
      }
      return { error: error.message, needsConfirmation: false };
    }
    trackEvent('signup', { provider: 'email' });
    return { error: null, needsConfirmation: !data.session };
  };

  const signInWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    return { error: error?.message ?? null };
  };

  const linkOrcid = async () => {
    const { data: { session: current } } = await supabase.auth.getSession();
    if (!current) return { error: 'Please sign in first.' };
    return startOrcidLink(current.access_token);
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setCredits(null);
    setAllowance(null);
  };

  return (
    <AuthContext.Provider value={{ user, session, credits, allowance, loading, showWelcome, showPasswordReset, dismissWelcome, dismissPasswordReset, updatePassword, signIn, signUp, signInWithGoogle, linkOrcid, signOut, refreshCredits }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- hook lives with its provider
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
