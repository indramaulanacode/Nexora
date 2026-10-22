import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';

type CurrentUser = { id: string; email: string; role: 'user' | 'admin' };

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [checking, setChecking] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      try {
        let response = await fetch('/api/auth/me', { credentials: 'same-origin' });

        if (response.status === 401) {
          const refreshed = await fetch('/api/auth/refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: '{}'
          });
          if (refreshed.ok) {
            response = await fetch('/api/auth/me', { credentials: 'same-origin' });
          }
        }

        if (!response.ok) {
          if (!cancelled) await router.replace('/login');
          return;
        }

        const result = (await response.json()) as { user?: CurrentUser };
        if (!result.user || typeof result.user.email !== 'string') {
          if (!cancelled) await router.replace('/login');
          return;
        }

        if (!cancelled) setEmail(result.user.email);
      } catch {
        if (!cancelled) await router.replace('/login');
      } finally {
        if (!cancelled) setChecking(false);
      }
    }

    void loadSession();
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: '{}'
      });
    } finally {
      await router.replace('/login');
    }
  }

  if (checking) {
    return (
      <main className="min-h-screen bg-nexora-bg text-nexora-muted flex items-center justify-center">
        Checking your Nexora session…
      </main>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between border-b border-gray-800 bg-nexora-bg px-6 py-3 text-sm">
        <span className="text-nexora-muted">
          Signed in as <strong className="text-nexora-text">{email}</strong>
        </span>
        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          className="rounded-lg border border-gray-700 px-3 py-2 hover:border-nexora-primary disabled:opacity-60"
        >
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      {children}
    </div>
  );
}
