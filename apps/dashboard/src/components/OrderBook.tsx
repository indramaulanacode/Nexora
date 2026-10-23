import React, { useState, useEffect } from 'react';
import type { OrderBook as OrderBookType } from '@nexora/sdk-js';
import { NexoraClient } from '@nexora/sdk-js';

const client = new NexoraClient('');

export default function OrderBook() {
  const [book, setBook] = useState<OrderBookType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchBook = async () => {
    try {
      const data = await client.getOrderBook('NEX/USDT');
      setBook(data);
      setError(false);
    } catch (e) {
      console.error('Error fetching orderbook', e);
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBook();
    const interval = setInterval(fetchBook, 3000);
    return () => clearInterval(interval);
  }, []);

  if (loading) return <div className="text-nexora-muted animate-pulse">Loading Order Book...</div>;
  if (!book) {
    return (
      <div role="alert" className="trading-card text-sm text-red-300">
        {error
          ? 'The local demo market feed is unavailable. Make sure the Nexora dashboard server is running.'
          : 'No demo market data is available.'}
      </div>
    );
  }

  return (
    <div className="trading-card h-full flex flex-col">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold text-nexora-text">Order Book: {book.symbol}</h3>
        <span className="rounded bg-amber-400/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
          Simulated
        </span>
      </div>

      <div className="flex-1 overflow-hidden">
        {/* ASKS (Sellers) - Rendered top to bottom, but highest price at top */}
        <div className="flex flex-col-reverse mb-4">
          {book.asks.map((ask, i) => (
            <div
              key={i}
              className="flex justify-between text-sm py-1 hover:bg-gray-800 transition-colors"
            >
              <span className="text-red-400 font-mono">{ask.price.toFixed(2)}</span>
              <span className="text-nexora-text font-mono">{ask.amount.toFixed(2)}</span>
            </div>
          ))}
        </div>

        <div className="py-2 my-2 border-y border-gray-700 text-center font-bold text-xl text-nexora-primary">
          {book.asks[0]?.price.toFixed(2) || '---'}
        </div>

        {/* BIDS (Buyers) - Rendered top to bottom, highest price at top */}
        <div>
          {book.bids.map((bid, i) => (
            <div
              key={i}
              className="flex justify-between text-sm py-1 hover:bg-gray-800 transition-colors"
            >
              <span className="text-green-400 font-mono">{bid.price.toFixed(2)}</span>
              <span className="text-nexora-text font-mono">{bid.amount.toFixed(2)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
