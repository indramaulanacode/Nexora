import React from 'react';
import { Wallet } from 'lucide-react';
import AuthGate from '@/components/AuthGate';
import OrderBook from '@/components/OrderBook';
import TradeForm from '@/components/TradeForm';

export default function TradingDashboard() {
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
          </div>
          <button className="flex items-center gap-2 rounded-lg border border-gray-700 bg-nexora-card px-4 py-2 transition-all hover:bg-gray-800">
            <Wallet size={18} className="text-nexora-primary" />
            <span className="text-sm font-medium">Connect Wallet</span>
          </button>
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
              <h3 className="mb-4 text-lg font-bold">Recent Trades</h3>
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="flex justify-between border-b border-gray-800 py-2 text-sm"
                  >
                    <span className="text-nexora-muted">
                      0x{Math.random().toString(16).slice(2, 10)}...
                    </span>
                    <span className="font-mono text-green-400">BUY</span>
                    <span className="font-mono">100.00 USDT</span>
                    <span className="font-mono text-nexora-text">0.1 NEX</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="col-span-12 space-y-6 lg:col-span-4">
            <OrderBook />
            <TradeForm />
          </div>
        </main>
      </div>
    </AuthGate>
  );
}
