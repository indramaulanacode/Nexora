import React, { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import AuthGate from '@/components/AuthGate';
import OrderBook from '@/components/OrderBook';
import TradeForm from '@/components/TradeForm';

const DEV_WALLET_SESSION_KEY = 'nexora-demo-wallet';
const DEV_WALLETS = [
  { id: 'trader-1', name: 'Trader 1', address: 'nex1a659c2b7d3ae66213d0cbba3c4c371883b825e8a' },
  { id: 'trader-2', name: 'Trader 2', address: 'nex1a9929f6d81d92add22c3f550ffccb89f72d9bdfd' }
] as const;

type DevWallet = (typeof DEV_WALLETS)[number];

const recentDemoTrades = [
  { id: 'demo-tx-1', side: 'BUY', price: '99.90', amount: '0.40', color: 'text-green-400' },
  { id: 'demo-tx-2', side: 'SELL', price: '100.10', amount: '0.25', color: 'text-red-400' },
  { id: 'demo-tx-3', side: 'BUY', price: '99.80', amount: '0.75', color: 'text-green-400' }
];

export default function TradingDashboard() {
  const [wallet, setWallet] = useState<DevWallet | null>(null);
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);

  useEffect(() => {
    const savedWalletId = window.sessionStorage.getItem(DEV_WALLET_SESSION_KEY);
    setWallet(DEV_WALLETS.find((candidate) => candidate.id === savedWalletId) ?? null);
  }, []);

  function selectDevWallet(selectedWallet: DevWallet) {
    window.sessionStorage.setItem(DEV_WALLET_SESSION_KEY, selectedWallet.id);
    setWallet(selectedWallet);
    setWalletMenuOpen(false);
  }

  function disconnectDevWallet() {
    window.sessionStorage.removeItem(DEV_WALLET_SESSION_KEY);
    setWallet(null);
    setWalletMenuOpen(false);
  }

  return (
    <AuthGate>
      <div className="min-h-screen bg-nexora-bg p-6 text-nexora-text">
        <header className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-nexora-primary text-xl font-bold text-black">
              N
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              NEXORA <span className="text-nexora-primary">L1</span>
            </h1>
            <span className="rounded border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
              Local simulation · test data
            </span>
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setWalletMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={walletMenuOpen}
              aria-controls="dev-wallet-menu"
              className="flex items-center gap-2 rounded-lg border border-gray-700 bg-nexora-card px-4 py-2 transition-all hover:bg-gray-800"
            >
              <Wallet size={18} className="text-nexora-primary" />
              <span className="text-sm font-medium">
                {wallet
                  ? `${wallet.name} · ${wallet.address.slice(0, 10)}…${wallet.address.slice(-4)}`
                  : 'Connect dev wallet'}
              </span>
            </button>
            {walletMenuOpen && (
              <div
                id="dev-wallet-menu"
                role="menu"
                aria-label="Local development wallets"
                className="absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-gray-700 bg-nexora-card p-3 shadow-xl"
              >
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-nexora-muted">
                  Built-in public test accounts
                </p>
                <p className="mb-3 text-xs leading-5 text-amber-300">
                  Local development only. These identities use publicly derivable test keys and
                  must never hold real assets.
                </p>
                {DEV_WALLETS.map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={wallet?.id === candidate.id}
                    onClick={() => selectDevWallet(candidate)}
                    className="mb-2 block w-full rounded-md border border-gray-800 px-3 py-2 text-left hover:border-nexora-primary"
                  >
                    <span className="block text-sm font-medium text-nexora-text">
                      {candidate.name}
                      {wallet?.id === candidate.id ? ' · Connected' : ''}
                    </span>
                    <span className="mt-1 block break-all font-mono text-[10px] text-nexora-muted">
                      {candidate.address}
                    </span>
                  </button>
                ))}
                {wallet && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={disconnectDevWallet}
                    className="w-full rounded-md px-3 py-2 text-left text-sm text-nexora-muted hover:bg-gray-800 hover:text-white"
                  >
                    Disconnect wallet
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto grid max-w-7xl grid-cols-12 gap-6">
          <div className="col-span-12 space-y-6 lg:col-span-8">
            <div className="trading-card relative flex h-96 items-center justify-center overflow-hidden">
              <div className="z-10 text-center">
                <h2 className="mb-2 text-3xl font-bold">NEX / USDT</h2>
                <p className="font-mono text-xl text-nexora-primary">100.00 USDT</p>
                <p className="text-sm text-green-400">+2.45% (24h)</p>
              </div>
              <div
                className="pointer-events-none absolute inset-0 opacity-10"
                style={{
                  backgroundImage:
                    'linear-gradient(#444 1px, transparent 1px), linear-gradient(90deg, #444 1px, transparent 1px)',
                  backgroundSize: '40px 40px'
                }}
              />
            </div>

            <div className="trading-card">
              <h3 className="mb-4 text-lg font-bold">Recent Demo Trades</h3>
              <div className="space-y-2">
                {recentDemoTrades.map((trade) => (
                  <div
                    key={trade.id}
                    className="flex justify-between border-b border-gray-800 py-2 text-sm"
                  >
                    <span className="text-nexora-muted">{trade.id}</span>
                    <span className={`font-mono ${trade.color}`}>{trade.side}</span>
                    <span className="font-mono">{trade.price} USDT</span>
                    <span className="font-mono text-nexora-text">{trade.amount} NEX</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="col-span-12 space-y-6 lg:col-span-4">
            <OrderBook />
            <TradeForm walletAddress={wallet?.address ?? null} />
          </div>
        </main>
      </div>
    </AuthGate>
  );
}
