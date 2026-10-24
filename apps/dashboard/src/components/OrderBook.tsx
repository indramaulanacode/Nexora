import React, { useEffect, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import type { OrderBook as OrderBookType } from '@nexora/sdk-js';
import { NexoraClient } from '@nexora/sdk-js';

const client = new NexoraClient('');

export default function OrderBook() {
  const [book, setBook] = useState<OrderBookType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [updatedAt, setUpdatedAt] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        const result = await client.getOrderBook('NEX/USDT');
        if (!cancelled) {
          setBook(result);
          setError(false);
          setUpdatedAt(
            new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit'
            })
          );
        }
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  if (!book && loading) {
    return (
      <section className="panel orderbook-panel">
        <div className="panel-heading">
          <div>
            <div className="panel-title">Order book</div>
            <div className="panel-subtitle">NEX/USDT · simulated</div>
          </div>
          <span className="local-only-tag">
            <i /> Local
          </span>
        </div>
        <div className="orderbook-loading">
          <span className="loading-pulse" /> Loading local demo market…
        </div>
      </section>
    );
  }

  if (!book) {
    return (
      <section className="panel orderbook-panel" role="alert">
        <div className="panel-heading">
          <div>
            <div className="panel-title">Order book</div>
            <div className="panel-subtitle">NEX/USDT · simulated</div>
          </div>
          <span className="local-only-tag">
            <i /> Local
          </span>
        </div>
        <div className="orderbook-empty">
          <Activity size={20} />
          <strong>Local market feed unavailable</strong>
          <p>
            {error
              ? 'Start the dashboard development server to load the simulated book.'
              : 'No demo market data is available yet.'}
          </p>
        </div>
      </section>
    );
  }

  const maxAmount = Math.max(
    1,
    ...book.asks.map((order) => order.amount),
    ...book.bids.map((order) => order.amount)
  );
  return (
    <section className="panel orderbook-panel">
      <div className="panel-heading">
        <div>
          <div className="panel-title">Order book</div>
          <div className="panel-subtitle">{book.symbol} · simulated</div>
        </div>
        <span className="local-only-tag">
          <i /> Local
        </span>
      </div>
      <div className="book-column-labels">
        <span>
          Price <small>(USDT)</small>
        </span>
        <span>
          Amount <small>(NEX)</small>
        </span>
        <span>Total</span>
      </div>
      <div className="book-rows book-asks">
        {book.asks
          .slice(0, 6)
          .slice()
          .reverse()
          .map((ask) => (
            <div className="book-row" key={ask.id}>
              <i
                className="book-depth ask-depth"
                style={{ width: (ask.amount / maxAmount) * 100 + '%' }}
              />
              <strong>{ask.price.toFixed(2)}</strong>
              <span>{ask.amount.toFixed(2)}</span>
              <small>{(ask.price * ask.amount).toFixed(2)}</small>
            </div>
          ))}
      </div>
      <div className="book-mid-price">
        <strong>
          {(((book.asks[0]?.price ?? 0) + (book.bids[0]?.price ?? 0)) / 2).toFixed(2)}
        </strong>
        <span>
          Spread {Math.abs((book.asks[0]?.price ?? 0) - (book.bids[0]?.price ?? 0)).toFixed(2)}
        </span>
      </div>
      <div className="book-rows book-bids">
        {book.bids.slice(0, 6).map((bid) => (
          <div className="book-row" key={bid.id}>
            <i
              className="book-depth bid-depth"
              style={{ width: (bid.amount / maxAmount) * 100 + '%' }}
            />
            <strong>{bid.price.toFixed(2)}</strong>
            <span>{bid.amount.toFixed(2)}</span>
            <small>{(bid.price * bid.amount).toFixed(2)}</small>
          </div>
        ))}
      </div>
      <div className="book-footer">
        <span>
          <i className="status-dot" /> Refreshes every 3 sec
        </span>
        <span>{updatedAt ? 'Updated ' + updatedAt : 'Waiting for feed'}</span>
        <RefreshCw size={13} />
      </div>
    </section>
  );
}
