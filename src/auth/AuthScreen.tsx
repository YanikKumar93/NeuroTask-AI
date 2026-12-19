import React, { useEffect, useState } from 'react';
import { AlertCircle, BrainCircuit, LoaderCircle, LockKeyhole, Mail } from 'lucide-react';
import { useAuth } from './AuthContext';

type AuthMode = 'sign_in' | 'sign_up' | 'recovery' | 'new_password';

export const AuthScreen: React.FC = () => {
  const {
    signIn,
    signUp,
    recoverPassword,
    updatePassword,
    recoveryPending,
    error: authContextError,
    configurationError,
  } = useAuth();
  const [mode, setMode] = useState<AuthMode>(recoveryPending ? 'new_password' : 'sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (recoveryPending) setMode('new_password');
  }, [recoveryPending]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'sign_in') await signIn(email, password);
      if (mode === 'sign_up') {
        const signedIn = await signUp(email, password);
        if (!signedIn) setNotice('Check your email to confirm your account, then sign in.');
      }
      if (mode === 'recovery') {
        await recoverPassword(email);
        setNotice('If that email belongs to an account, password recovery instructions are on the way.');
      }
      if (mode === 'new_password') {
        await updatePassword(password);
        setNotice('Password updated. Your account is ready.');
      }
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Authentication failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'sign_in' ? 'Welcome back' : mode === 'sign_up' ? 'Create your account' : mode === 'new_password' ? 'Choose a new password' : 'Reset your password';

  return (
    <main className="min-h-screen bg-[#0B1210] text-[#F1F5F2] flex items-center justify-center p-5">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500/25 to-teal-400/10 border border-emerald-400/20">
            <BrainCircuit className="h-7 w-7 text-emerald-300" aria-hidden="true" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-300">NeuroTask AI</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-[#A7B0AC]">Sign in to securely sync your personal workspace.</p>
        </div>

        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-emerald-400/15 bg-[#1A2823] p-6 shadow-2xl shadow-black/20">
          {mode !== 'new_password' && <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#A7B0AC]">Email address</span>
            <span className="relative block">
              <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A7B0AC]" aria-hidden="true" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-xl border border-emerald-400/15 bg-[#0B1210] py-2.5 pl-10 pr-3 text-sm outline-none focus:border-emerald-400/50 focus:ring-2 focus:ring-emerald-400/15"
              />
            </span>
          </label>}

          {mode !== 'recovery' && (
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-[#A7B0AC]">Password</span>
              <span className="relative block">
                <LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A7B0AC]" aria-hidden="true" />
                <input
                  type="password"
                  required
                  minLength={mode === 'sign_in' ? undefined : 8}
                  autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-xl border border-emerald-400/15 bg-[#0B1210] py-2.5 pl-10 pr-3 text-sm outline-none focus:border-emerald-400/50 focus:ring-2 focus:ring-emerald-400/15"
                />
              </span>
            </label>
          )}

          {(configurationError || authContextError || error) && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-400/20 bg-rose-400/10 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {configurationError || authContextError || error}
            </p>
          )}
          {notice && <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-xs text-emerald-200">{notice}</p>}

          <button
            type="submit"
            disabled={busy || Boolean(configurationError)}
            className="nt-btn-glow flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {mode === 'sign_in' ? 'Sign in' : mode === 'sign_up' ? 'Create account' : mode === 'new_password' ? 'Update password' : 'Send recovery link'}
          </button>

          <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-emerald-400/10 pt-4 text-xs text-[#A7B0AC]">
            {!recoveryPending && mode !== 'sign_in' && <button type="button" onClick={() => { setMode('sign_in'); setError(null); setNotice(null); }} className="hover:text-emerald-200">Sign in</button>}
            {!recoveryPending && mode !== 'sign_up' && <button type="button" onClick={() => { setMode('sign_up'); setError(null); setNotice(null); }} className="hover:text-emerald-200">Create account</button>}
            {!recoveryPending && mode !== 'recovery' && <button type="button" onClick={() => { setMode('recovery'); setError(null); setNotice(null); }} className="hover:text-emerald-200">Forgot password?</button>}
          </div>
        </form>
        <p className="mt-5 text-center text-[11px] leading-5 text-[#A7B0AC]">Your account is protected by Supabase Auth. Personal data is isolated by authenticated user policies.</p>
      </div>
    </main>
  );
};
