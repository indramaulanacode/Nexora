import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, Lock, ShieldCheck } from 'lucide-react';
import { NexoraClient } from '@nexora/sdk-js';
import type { MsgPlaceOrder } from '@nexora/sdk-js';

const client = new NexoraClient('');

export type LocalOrder = {
  orderId: string;
  side: 'BUY' | 'SELL';
  price: number;
  amount: number;
  createdAt: string;
};

type TradeFormProps = {
  walletAddress: string | null;
  onOrderAdded: (order: LocalOrder) => void;
  confirmOrders?: boolean;
};

export default function TradeForm({
  walletAddress,
  onOrderAdded,
  confirmOrders = true
}: TradeFormProps) {
  const [price, setPrice] = useState('100');
  const [amount, setAmount] = useState('1');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [pending, setPending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function submitOrder(confirmed = false) {
    setStatus('');
    setError('');
    const parsedPrice = Number(price);
    const parsedAmount = Number(amount);
    if (!walletAddress) {
      setError('Connect a local demo wallet before submitting.');
      return;
    }
    if (
      !Number.isFinite(parsedPrice) ||
      parsedPrice <= 0 ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0
    ) {
      setError('Enter a valid price and amount greater than zero.');
      return;
    }
    if (confirmOrders && !confirmed) {
      setConfirmOpen(true);
      return;
    }

    setPending(true);
    try {
      const order: MsgPlaceOrder = {
        creator: walletAddress,
        symbol: 'NEX/USDT',
        price: parsedPrice,
        amount: parsedAmount,
        isBuy: side === 'BUY'
      };
      const response = await client.placeOrder(order);
      onOrderAdded({
        orderId: response.orderId,
        side,
        price: parsedPrice,
        amount: parsedAmount,
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
      setStatus('Added to the simulated local order book.');
      setConfirmOpen(false);
    } catch {
      setError('Could not submit the simulated order. Check that the dashboard server is running.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel trade-form">
      <div className="panel-heading">
        <div>
          <div className="panel-title">Place limit order</div>
          <div className="panel-subtitle">NEX / USDT · simulation only</div>
        </div>
        <span className="local-only-tag">
          <i /> Local
        </span>
      </div>
      <div className="order-type-tabs">
        <button className="order-type-active" type="button">
          Limit
        </button>
        <button type="button" disabled title="Market orders are not supported by the current API">
          Market <small>Soon</small>
        </button>
      </div>
      <div className="side-toggle" role="group" aria-label="Order side">
        <button
          type="button"
          className={side === 'BUY' ? 'side-buy-active' : ''}
          onClick={() => setSide('BUY')}
          aria-pressed={side === 'BUY'}
        >
          <ArrowDown size={15} /> Buy
        </button>
        <button
          type="button"
          className={side === 'SELL' ? 'side-sell-active' : ''}
          onClick={() => setSide('SELL')}
          aria-pressed={side === 'SELL'}
        >
          <ArrowUp size={15} /> Sell
        </button>
      </div>
      <div className="trade-input-group">
        <label htmlFor="order-price">Price</label>
        <div className="trade-input">
          <input
            id="order-price"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
          <span>USDT</span>
        </div>
        <div className="quick-values">
          <button type="button" onClick={() => setPrice('99.90')}>
            Bid 99.90
          </button>
          <button type="button" onClick={() => setPrice('100.10')}>
            Ask 100.10
          </button>
          <button type="button" onClick={() => setPrice('100.00')}>
            Last
          </button>
        </div>
      </div>
      <div className="trade-input-group">
        <label htmlFor="order-amount">Amount</label>
        <div className="trade-input">
          <input
            id="order-amount"
            type="number"
            min="0"
            step="0.0001"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <span>NEX</span>
        </div>
        <div className="amount-presets">
          {['25%', '50%', '75%', '100%'].map((preset) => (
            <button
              type="button"
              key={preset}
              onClick={() =>
                setAmount(
                  preset === '25%'
                    ? '0.25'
                    : preset === '50%'
                      ? '0.50'
                      : preset === '75%'
                        ? '0.75'
                        : '1.00'
                )
              }
            >
              {preset}
            </button>
          ))}
        </div>
      </div>
      <div className="order-total">
        <span>Estimated total</span>
        <strong>{(Number(price || 0) * Number(amount || 0)).toFixed(2)} USDT</strong>
      </div>
      <button
        className={'submit-order ' + (side === 'BUY' ? 'submit-buy' : 'submit-sell')}
        type="button"
        onClick={() => void submitOrder()}
        disabled={!walletAddress || pending}
      >
        {pending ? 'Submitting…' : side === 'BUY' ? 'Buy NEX' : 'Sell NEX'}{' '}
        <ChevronDown size={15} />
      </button>
      {!walletAddress ? (
        <p className="form-hint">
          <Lock size={13} /> Connect a local demo wallet to continue.
        </p>
      ) : null}
      {error ? (
        <p className="form-message form-error" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="form-message form-success" role="status">
          <Check size={14} />
          {status}
        </p>
      ) : null}
      <div className="form-disclaimer">
        This is a simulated order. No funds are moved and no blockchain transaction is signed.
      </div>
      {confirmOpen ? (
        <div className="order-confirm-backdrop">
          <div
            className="order-confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-confirm-title"
          >
            <span className="confirm-icon">
              <ShieldCheck size={18} />
            </span>
            <h4 id="order-confirm-title">Review simulated order</h4>
            <p>
              {side} {Number(amount).toFixed(4)} NEX at {Number(price).toFixed(2)} USDT
            </p>
            <small>
              This only updates the local demo order book. No assets or chain state are affected.
            </small>
            <div>
              <button type="button" onClick={() => setConfirmOpen(false)}>
                Go back
              </button>
              <button type="button" onClick={() => void submitOrder(true)} disabled={pending}>
                {pending ? 'Submitting…' : 'Confirm order'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
