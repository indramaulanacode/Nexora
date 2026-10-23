import React, { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import AuthGate from '@/components/AuthGate';
import OrderBook from '@/components/OrderBook';
import TradeForm from '@/components/TradeForm';

const DEMO_WALLET_ADDRESS = 'nex1a659c2b7d3ae66213d0cbba3c4c371883b825e8a';
const DEMO_WALLET_SESSION_KEY = 'nexora-demo-wallet';

const recentDemoTrades = [
  { id: 'demo-tx-1', side: 'BUY', price: '99.90', amount: '0.40', color: 'text-green-400' },
  { id: 'demo-tx-2', side: 'SELL', price: '100.10', amount: '0.25', color: 'text-red-400' },
  { id: 'demo-tx-3', side: 'BUY', price: '99.80', amount: '0.75', color: 'text-green-400' }
];

export default function TradingDashboard() {
  const [walletAddress, setWalletAddress] = useState<string | null>(null);

  useEffect(() => {
    if (window.sessionStorage.getItem(DEMO_WALLET_SESSION_KEY) === 'trader-1') {
      setWalletAddress(DEMO_WALLET_ADDRESS);
    }
  }, []);

  function toggleDemoWallet() {
    if (walletAddress) {
      window.sessionStorage.removeItem(DEMO_WALLET_SESSION_KEY);
      setWalletAddress(null);
      return;
    }

    window.sessionStorage.setItem(DEMO_WALLET_SESSION_KEY, 'trader-1');
    setWalletAddress(DEMO_WALLET_ADDRESS);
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
          {walletAddress ? (
            <div className="flex items-center gap-3 rounded-lg border border-gray-700 bg-nexora-card px-4 py-2">
              <span className="flex items-center gap-2 text-sm font-medium" aria-live="polite">
                <Wallet size={18} className="text-nexora-primary" />
                <span title={walletAddress}>Demo · {walletAddress.slice(0, 10)}…</span>
              </span>
              <button
                type="button"
                onClick={toggleDemoWallet}
                className="text-xs text-nexora-muted hover:text-white"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={toggleDemoWallet}
              title="Connect the local public test account. No private key is stored."
              className="flex items-center gap-2 rounded-lg border border-gray-700 bg-nexora-card px-4 py-2 transition-all hover:bg-gray-800"
            >
              <Wallet size={18} className="text-nexora-primary" />
              <span className="text-sm font-medium">Connect demo wallet</span>
            </button>
          )}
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
            <TradeForm walletAddress={walletAddress} />
          </div>
        </main>
      </div>
    </AuthGate>
  );
}
