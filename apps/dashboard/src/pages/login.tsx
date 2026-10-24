import { useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ArrowRight,
  ArrowUpRight,
  CandlestickChart,
  Globe,
  ShieldCheck,
  Sparkles
} from 'lucide-react';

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
    <main className="login-page">
      <section className="login-panel">
        <Link href="/" className="login-brand">
          <span className="brand-mark">
            N<i />
          </span>
          <span className="brand-name">
            nexora<span>.</span>
          </span>
        </Link>
        <div className="login-content">
          <div className="eyebrow">NEXORA EXCHANGE · LOCAL PREVIEW</div>
          <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
          <p className="login-intro">
            {mode === 'login'
              ? 'Sign in to your Nexora development workspace.'
              : 'Create a test account for the Nexora prototype.'}
          </p>
          <div className="login-tabs" role="tablist" aria-label="Authentication method">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={mode === 'login' ? 'login-tab-active' : ''}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={mode === 'register' ? 'login-tab-active' : ''}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Create account
            </button>
          </div>
          <form onSubmit={submit} className="login-form">
            <label htmlFor="login-email">Email address</label>
            <input
              id="login-email"
              type="email"
              name="email"
              autoComplete="email"
              maxLength={254}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
            />
            <div className="password-label">
              <label htmlFor="login-password">Password</label>
              {mode === 'register' ? <span>At least 12 characters</span> : null}
            </div>
            <input
              id="login-password"
              type="password"
              name="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'register' ? 12 : 1}
              maxLength={128}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={mode === 'register' ? 'Create a strong password' : 'Enter your password'}
            />
            {error ? (
              <p role="alert" className="login-error">
                {error}
              </p>
            ) : null}
            <button type="submit" disabled={pending} className="login-submit">
              {pending ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}{' '}
              <ArrowRight size={16} />
            </button>
          </form>
          <div className="login-security">
            <ShieldCheck size={15} />
            <span>Session cookies are HttpOnly and are not exposed to browser JavaScript.</span>
          </div>
          <p className="login-warning">
            Development prototype only. Do not reuse another service’s password or deposit real
            funds.
          </p>
        </div>
        <div className="login-copyright">© 2026 Nexora · Local development environment</div>
      </section>
      <aside className="login-visual">
        <div className="login-visual-top">
          <span>
            <i className="status-dot" /> NEXORA TEST ENVIRONMENT
          </span>
          <span>PREVIEW · 0.1.0</span>
        </div>
        <div className="login-art">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-core">
            <span>N</span>
            <i />
          </div>
          <div className="art-node node-one">
            <CandlestickChart size={17} />
          </div>
          <div className="art-node node-two">
            <Globe size={17} />
          </div>
          <div className="art-node node-three">
            <Sparkles size={17} />
          </div>
          <div className="art-line art-line-one" />
          <div className="art-line art-line-two" />
          <div className="art-line art-line-three" />
        </div>
        <div className="login-visual-copy">
          <span className="eyebrow">A NEW KIND OF EXCHANGE</span>
          <h2>Explore the next layer of digital assets.</h2>
          <p>Markets, wallets and chain data come together in one development workspace.</p>
          <Link href="/" className="visual-link">
            Discover Nexora <ArrowUpRight size={15} />
          </Link>
        </div>
        <div className="visual-disclaimer">
          <span>
            <i className="status-dot" /> Development preview
          </span>
          <span>All values shown are illustrative</span>
        </div>
      </aside>
    </main>
  );
}
