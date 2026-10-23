import type { NextApiRequest, NextApiResponse } from 'next';
import type { MsgPlaceOrder } from '@nexora/sdk-js';
import { placeDemoOrder } from '@/lib/demo-market';

export const config = {
  api: { bodyParser: { sizeLimit: '8kb' } }
};

function isSameOrigin(request: NextApiRequest): boolean {
  const origin = request.headers.origin;
  const host = request.headers.host;
  if (typeof origin !== 'string' || typeof host !== 'string') return false;

  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function isOrder(value: unknown): value is MsgPlaceOrder {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const order = value as Record<string, unknown>;
  return (
    order['symbol'] === 'NEX/USDT' &&
    typeof order['creator'] === 'string' &&
    order['creator'].length > 0 &&
    order['creator'].length <= 128 &&
    typeof order['price'] === 'number' &&
    Number.isFinite(order['price']) &&
    order['price'] > 0 &&
    typeof order['amount'] === 'number' &&
    Number.isFinite(order['amount']) &&
    order['amount'] > 0 &&
    typeof order['isBuy'] === 'boolean'
  );
}

export default function placeOrderApi(request: NextApiRequest, response: NextApiResponse): void {
  response.setHeader('Cache-Control', 'no-store');

  if (process.env.NODE_ENV === 'production') {
    response.status(404).json({ error: 'Market API is not configured' });
    return;
  }

  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    response.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!isSameOrigin(request)) {
    response.status(403).json({ error: 'Request origin not allowed' });
    return;
  }
  if (!isOrder(request.body)) {
    response.status(400).json({ error: 'Invalid demo order' });
    return;
  }

  response.status(201).json(placeDemoOrder(request.body));
}
