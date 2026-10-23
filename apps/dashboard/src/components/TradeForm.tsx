import React, { useState } from 'react';
import { NexoraClient } from '@nexora/sdk-js';
import type { MsgPlaceOrder } from '@nexora/sdk-js';

const client = new NexoraClient('');

export default function TradeForm({ walletAddress }: { walletAddress: string | null }) {
  const [price, setPrice] = useState('100');
  const [amount, setAmount] = useState('1');
  const [isBuy, setIsBuy] = useState(true);
  const [status, setStatus] = useState('');

  const handleTrade = async () => {
    if (!walletAddress) {
      setStatus('Connect the demo wallet before submitting an order.');
      return;
    }

    setStatus('Processing...');
    try {
      const response = await client.placeOrder({
        creator: walletAddress,
        symbol: 'NEX/USDT',
        price: parseFloat(price),
        amount: parseFloat(amount),
        isBuy: isBuy
      });
      setStatus(`Demo order added to the local book: ${response.orderId}`);
      setTimeout(() => setStatus(''), 5000);
    } catch (e) {
      setStatus('Could not submit the demo order. Check that the dashboard server is running.');
    }
  };

  return (
    <div className="trading-card">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold text-nexora-text">Place Demo Order</h3>
        <span className="rounded bg-amber-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
          Local only
        </span>
      </div>

      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setIsBuy(true)}
          className={`flex-1 py-2 rounded font-bold transition-all ${isBuy ? 'bg-green-500 text-black' : 'bg-gray-700 text-gray-400'}`}
        >
          BUY
        </button>
        <button
          onClick={() => setIsBuy(false)}
          className={`flex-1 py-2 rounded font-bold transition-all ${!isBuy ? 'bg-red-500 text-black' : 'bg-gray-700 text-gray-400'}`}
        >
          SELL
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-xs text-nexora-muted mb-1">Price (USDT)</label>
          <input
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full bg-[#0a0b0d] border border-gray-700 rounded p-2 text-nexora-text font-mono"
          />
        </div>
        <div>
          <label className="block text-xs text-nexora-muted mb-1">Amount (NEX)</label>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full bg-[#0a0b0d] border border-gray-700 rounded p-2 text-nexora-text font-mono"
          />
        </div>
        <button
          onClick={handleTrade}
          disabled={!walletAddress}
          className={`w-full rounded py-3 font-bold text-black transition-all disabled:cursor-not-allowed disabled:opacity-50 ${isBuy ? 'bg-green-500 hover:bg-green-400' : 'bg-red-500 hover:bg-red-400'}`}
        >
          {isBuy ? 'Buy NEX' : 'Sell NEX'}
        </button>
        {!walletAddress && (
          <p className="text-center text-xs text-nexora-muted">
            Connect the local demo wallet to submit a simulated order.
          </p>
        )}
        {status && <p className="text-center text-sm text-nexora-muted mt-2">{status}</p>}
      </div>
    </div>
  );
}
