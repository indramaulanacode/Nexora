import React from 'react';
import OrderBook from '@/components/OrderBook';
import TradeForm from '@/components/TradeForm';
import AuthGate from '@/components/AuthGate';
import { Wallet } from 'lucide-react';

export default function TradingDashboard() {
    return (
        <AuthGate>
        <div className="min-h-screen p-6 bg-nexora-bg text-nexora-text">
            {/* Header */}
            <header className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-2">
                    <div className="w-10 h-10 bg-nexora-primary rounded-full flex items-center justify-center text-black font-bold text-xl">N</div>
                    <h1 className="text-2xl font-bold tracking-tight">NEXORA <span className="text-nexora-primary">L1</span></h1>
                </div>
                <div className="flex items-center gap-3">
                    <a href="/login" className="rounded-lg border border-gray-700 px-4 py-2 text-sm font-medium hover:border-nexora-primary">Sign in</a>
                    <button className="flex items-center gap-2 bg-nexora-card border border-gray-700 px-4 py-2 rounded-lg hover:bg-gray-800 transition-all">
                    <Wallet size={18} className="text-nexora-primary" />
                    <span className="text-sm font-medium">Connect Wallet</span>
                    </button>
                </div>
            </header>

            {/* Main Layout */}
            <main className="grid grid-cols-12 gap-6 max-w-7xl mx-auto">
                {/* Left: Market Info & Chart Placeholder */}
                <div className="col-span-12 lg:col-span-8 space-y-6">
                    <div className="trading-card h-96 flex items-center justify-center relative overflow-hidden">
                        <div className="text-center z-10">
                            <h2 className="text-3xl font-bold mb-2">NEX / USDT</h2>
                            <p className="text-nexora-primary text-xl font-mono">100.00 USDT</p>
                            <p className="text-green-400 text-sm">+2.45% (24h)</p>
                        </div>
                        {/* Decorative background grid */}
                        <div className="absolute inset-0 opacity-10 pointer-events-none" 
                             style={{ backgroundImage: 'linear-gradient(#444 1px, transparent 1px), linear-gradient(90deg, #444 1px, transparent 1px)', backgroundSize: '40px 40px' }}>
                        </div>
                    </div>

                    <div className="trading-card">
                        <h3 className="text-lg font-bold mb-4">Recent Trades</h3>
                        <div className="space-y-2">
                            {[1, 2, 3].map(i => (
                                <div key={i} className="flex justify-between text-sm py-2 border-b border-gray-800">
                                    <span className="text-nexora-muted">0x{Math.random().toString(16).slice(2, 10)}...</span>
                                    <span className="text-green-400 font-mono">BUY</span>
                                    <span className="font-mono">100.00 USDT</span>
                                    <span className="text-nexora-text font-mono">0.1 NEX</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Right: Order Book & Trade Form */}
                <div className="col-span-12 lg:col-span-4 space-y-6">
                    <OrderBook />
                    <TradeForm />
                </div>
            </main>
        </div>
        </AuthGate>
    );
}
