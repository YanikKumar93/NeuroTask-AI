import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { cloudAuthEnabled, supabase, supabaseConfigurationError } from './supabaseClient';

interface AuthContextValue {
  enabled: boolean;
  loading: boolean;
  session: Session | null;
  recoveryPending: boolean;
  error: string | null;
  configurationError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  recoverPassword: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [loading, setLoading] = useState(cloudAuthEnabled);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setLoading(false);
    }).catch((sessionError: unknown) => {
      if (!active) return;
      setError(sessionError instanceof Error ? sessionError.message : 'Unable to load your session.');
      setLoading(false);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') setRecoveryPending(true);
      if (event === 'USER_UPDATED') setRecoveryPending(false);
      setError(null);
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error(supabaseConfigurationError ?? 'Cloud authentication is not configured.');
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError) throw authError;
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error(supabaseConfigurationError ?? 'Cloud authentication is not configured.');
    const { data, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    if (authError) throw authError;
    return Boolean(data.session);
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    const { error: authError } = await supabase.auth.signOut();
    if (authError) throw authError;
  }, []);

  const recoverPassword = useCallback(async (email: string) => {
    if (!supabase) throw new Error(supabaseConfigurationError ?? 'Cloud authentication is not configured.');
    const { error: authError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/`,
    });
    if (authError) throw authError;
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) throw new Error(supabaseConfigurationError ?? 'Cloud authentication is not configured.');
    const { error: authError } = await supabase.auth.updateUser({ password });
    if (authError) throw authError;
    setRecoveryPending(false);
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    enabled: cloudAuthEnabled,
    loading,
    session,
    recoveryPending,
    error,
    configurationError: supabaseConfigurationError,
    signIn,
    signUp,
    signOut,
    recoverPassword,
    updatePassword,
  }), [error, loading, recoveryPending, recoverPassword, session, signIn, signOut, signUp, updatePassword]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider.');
  return context;
}
