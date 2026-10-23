import type { NextApiRequest, NextApiResponse } from 'next';
import { getDemoOrderBook } from '@/lib/demo-market';

export default function orderBookApi(request: NextApiRequest, response: NextApiResponse): void {
  response.setHeader('Cache-Control', 'no-store');

  if (process.env.NODE_ENV === 'production') {
    response.status(404).json({ error: 'Market API is not configured' });
    return;
  }

  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    response.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const symbol = request.query['symbol'];
  if (typeof symbol !== 'string') {
    response.status(400).json({ error: 'A single market symbol is required' });
    return;
  }

  const orderBook = getDemoOrderBook(symbol);
  if (!orderBook) {
    response.status(404).json({ error: 'Unknown market' });
    return;
  }

  response.status(200).json(orderBook);
}
