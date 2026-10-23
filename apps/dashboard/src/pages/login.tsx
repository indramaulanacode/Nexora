import { useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';

type Mode = 'login' | 'register';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');

    try {
      const response = await fetch('/api/auth/' + mode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password })
      });
      const body = (await response.json()) as { error?: string };

      if (!response.ok) {
        setError(body.error || 'Unable to authenticate. Please try again.');
        return;
      }
      await router.push('/');
    } catch {
      setError('Unable to connect to the authentication service.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="min-h-screen bg-nexora-bg text-nexora-text flex items-center justify-center px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-gray-800 bg-nexora-card p-8 shadow-xl">
        <Link href="/" className="text-sm text-nexora-muted hover:text-nexora-primary">
          ← Back to Nexora
        </Link>

        <div className="mt-6 mb-8">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-nexora-primary text-xl font-bold text-black">
            N
          </div>
          <p className="text-xs uppercase tracking-[0.25em] text-nexora-primary">
            Nexora Exchange · Local development
          </p>
          <h1 className="mt-2 text-3xl font-bold">
            {mode === 'login' ? 'Welcome back' : 'Create an account'}
          </h1>
          <p className="mt-2 text-sm text-nexora-muted">
            {mode === 'login'
              ? 'Sign in to your Nexora development account.'
              : 'Create a test account for the Nexora prototype.'}
          </p>
        </div>

        <div className="mb-6 grid grid-cols-2 gap-2 rounded-lg bg-black/20 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={
              'rounded-md px-3 py-2 text-sm ' +
              (mode === 'login' ? 'bg-gray-700 text-white' : 'text-nexora-muted')
            }
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={
              'rounded-md px-3 py-2 text-sm ' +
              (mode === 'register' ? 'bg-gray-700 text-white' : 'text-nexora-muted')
            }
          >
            Register
          </button>
        </div>

        <form onSubmit={submit} className="space-y-5">
          <label className="block text-sm font-medium">
            Email
            <input
              type="email"
              name="email"
              autoComplete="email"
              maxLength={254}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-2 w-full rounded-lg border border-gray-700 bg-black/20 px-3 py-3 outline-none focus:border-nexora-primary"
              placeholder="you@example.com"
            />
          </label>

          <label className="block text-sm font-medium">
            Password
            <input
              type="password"
              name="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'register' ? 12 : 1}
              maxLength={128}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-2 w-full rounded-lg border border-gray-700 bg-black/20 px-3 py-3 outline-none focus:border-nexora-primary"
              placeholder={mode === 'register' ? 'At least 12 characters' : 'Your password'}
            />
          </label>

          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-red-900 bg-red-950/30 p-3 text-sm text-red-300"
            >
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-lg bg-nexora-primary px-4 py-3 font-semibold text-black transition-opacity disabled:cursor-wait disabled:opacity-60"
          >
            {pending ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-xs leading-5 text-nexora-muted">
          This is a development prototype. Do not use a password from another service or deposit
          real funds. Session cookies are HttpOnly and are not exposed to browser JavaScript.
        </p>
      </section>
    </main>
  );
}
