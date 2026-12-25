import { AlertTriangle, CheckCircle2, Eye, EyeOff, Loader2, Mail, Lock, User } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { BrandMark, IGRIS_BG_SRC } from './BrandMark.tsx';

type AuthMode = 'login' | 'signup' | 'reset';

export function AuthScreen() {
  const { loginWithGoogle, loginWithEmail, registerWithEmail, resetPassword } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setSuccess(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setSubmitting(true);
      try {
        await resetPassword(trimmedEmail);
        setSuccess(
          'If an account exists for that email, a password reset link has been sent. Check your inbox.'
        );
      } catch (err) {
        setError((err as Error)?.message || 'Unable to send password reset email.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(trimmedEmail, password);
      } else {
        await registerWithEmail(trimmedEmail, password, displayName);
      }
    } catch (err) {
      setError((err as Error)?.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccess(null);
    setGoogleLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError((err as Error)?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const busy = submitting || googleLoading;

  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-[#080D1A] px-4 py-10 text-[#F1F5F9]">
      {/* Subtle atmospheric backdrop */}
      <img
        src={IGRIS_BG_SRC}
        alt=""
        aria-hidden="true"
        className="igris-bg-mask pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(37,99,235,0.12),transparent_55%),radial-gradient(circle_at_80%_80%,rgba(220,38,38,0.08),transparent_50%)]"
      />

      <div className="relative z-10 w-full max-w-[420px]">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandMark size="lg" showWordmark={false} />
          <h1 className="mt-3 font-display text-2xl font-bold uppercase tracking-[0.22em] text-[#F1F5F9]">
            IGRIS
          </h1>
          <p className="mt-1.5 text-sm text-[#94A3B8]">
            {mode === 'login'
              ? 'Sign in to sync your conversations across every device.'
              : mode === 'signup'
                ? 'Create your account to save chats securely in the cloud.'
                : 'Enter your email to receive a password reset link.'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#26334B] bg-[#111B30]/92 p-6 shadow-2xl shadow-black/50 backdrop-blur-md">
          {/* Mode tabs */}
          {mode !== 'reset' && (
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="mb-5 grid grid-cols-2 rounded-xl border border-[#26334B] bg-[#0D1425] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#162238] text-[#F1F5F9] shadow-xs'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[#162238] text-[#F1F5F9] shadow-xs'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#7F1D1D] bg-[#7F1D1D]/20 px-3.5 py-2.5 text-xs leading-relaxed text-[#FCA5A5]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{success}</span>
            </div>
          )}

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleSignIn()}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-[#26334B] bg-[#0D1425] px-4 text-sm font-medium text-[#F1F5F9] transition-colors hover:border-[#3B82F6]/60 hover:bg-[#162238] disabled:opacity-60 cursor-pointer"
              >
                {googleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#60A5FA]" />
                ) : (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 5.04c1.73 0 3.29.6 4.52 1.77l3.39-3.39C17.85 1.52 15.17.5 12 .5 7.42.5 3.47 3.13 1.55 6.97l3.94 3.06C6.42 7.12 8.99 5.04 12 5.04z"
                    />
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45c-.28 1.49-1.12 2.75-2.38 3.6l3.85 2.99c2.25-2.08 3.57-5.14 3.57-8.62z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.49 14.97a6.94 6.94 0 0 1 0-4.47L1.55 7.44a11.49 11.49 0 0 0 0 10.59l3.94-3.06z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23.5c3.24 0 5.96-1.07 7.95-2.91l-3.85-2.99c-1.07.72-2.44 1.15-4.1 1.15-3.01 0-5.58-2.08-6.51-4.88l-3.94 3.06C3.47 20.87 7.42 23.5 12 23.5z"
                    />
                  </svg>
                )}
                <span>Continue with Google</span>
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-[#26334B]" />
                <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#64748B]">
                  or continue with email
                </span>
                <div className="h-px flex-1 bg-[#26334B]" />
              </div>
            </>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="mb-1.5 block text-xs font-medium text-[#CBD5E1]"
                >
                  Display name
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                    autoComplete="name"
                    className="h-11 w-full rounded-xl border border-[#26334B] bg-[#0D1425] pl-10 pr-3 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                Email address
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="h-11 w-full rounded-xl border border-[#26334B] bg-[#0D1425] pl-10 pr-3 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-[11px] font-medium text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="h-11 w-full rounded-xl border border-[#26334B] bg-[#0D1425] pl-10 pr-10 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] hover:text-[#F1F5F9] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="mb-1.5 block text-xs font-medium text-[#CBD5E1]"
                >
                  Confirm password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    className="h-11 w-full rounded-xl border border-[#26334B] bg-[#0D1425] pl-10 pr-3 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#3B82F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                    ? 'Create Account'
                    : 'Send Reset Link'}
              </span>
            </button>
          </form>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="mt-4 w-full text-center text-xs font-medium text-[#60A5FA] hover:underline cursor-pointer"
            >
              Back to Sign In
            </button>
          )}
        </div>

        <p className="mt-5 text-center text-[11px] text-[#64748B]">
          Protected by Firebase Authentication. Each account accesses only its own synced chats.
        </p>
      </div>
    </div>
  );
}
