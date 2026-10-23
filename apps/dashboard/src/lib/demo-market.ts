import type { OrderBook, OrderResponse, MsgPlaceOrder } from '@nexora/sdk-js';

const marketSymbol = 'NEX/USDT';
const seededAt = new Date().toISOString();

const orderBook: OrderBook = {
  symbol: marketSymbol,
  asks: [
    {
      id: 'demo-ask-001',
      creator: 'demo-seller',
      symbol: marketSymbol,
      price: 100.1,
      amount: 1.9,
      type: 'sell',
      timestamp: seededAt
    },
    {
      id: 'demo-ask-002',
      creator: 'demo-seller',
      symbol: marketSymbol,
      price: 100.2,
      amount: 3.6,
      type: 'sell',
      timestamp: seededAt
    },
    {
      id: 'demo-ask-003',
      creator: 'demo-seller',
      symbol: marketSymbol,
      price: 100.3,
      amount: 5.1,
      type: 'sell',
      timestamp: seededAt
    },
    {
      id: 'demo-ask-004',
      creator: 'demo-seller',
      symbol: marketSymbol,
      price: 100.4,
      amount: 2.8,
      type: 'sell',
      timestamp: seededAt
    },
    {
      id: 'demo-ask-005',
      creator: 'demo-seller',
      symbol: marketSymbol,
      price: 100.5,
      amount: 4.2,
      type: 'sell',
      timestamp: seededAt
    }
  ],
  bids: [
    {
      id: 'demo-bid-001',
      creator: 'demo-buyer',
      symbol: marketSymbol,
      price: 99.9,
      amount: 2.4,
      type: 'buy',
      timestamp: seededAt
    },
    {
      id: 'demo-bid-002',
      creator: 'demo-buyer',
      symbol: marketSymbol,
      price: 99.8,
      amount: 4.7,
      type: 'buy',
      timestamp: seededAt
    },
    {
      id: 'demo-bid-003',
      creator: 'demo-buyer',
      symbol: marketSymbol,
      price: 99.7,
      amount: 3.2,
      type: 'buy',
      timestamp: seededAt
    },
    {
      id: 'demo-bid-004',
      creator: 'demo-buyer',
      symbol: marketSymbol,
      price: 99.6,
      amount: 6.1,
      type: 'buy',
      timestamp: seededAt
    },
    {
      id: 'demo-bid-005',
      creator: 'demo-buyer',
      symbol: marketSymbol,
      price: 99.5,
      amount: 2.5,
      type: 'buy',
      timestamp: seededAt
    }
  ]
};

let nextOrderId = 1;

export function getDemoOrderBook(symbol: string): OrderBook | null {
  if (symbol !== marketSymbol) return null;
  return {
    symbol: orderBook.symbol,
    asks: orderBook.asks.map((order) => ({ ...order })),
    bids: orderBook.bids.map((order) => ({ ...order }))
  };
}

export function placeDemoOrder(input: MsgPlaceOrder): OrderResponse {
  const order: OrderBook['asks'][number] = {
    id: `demo-order-${String(nextOrderId++).padStart(4, '0')}`,
    creator: input.creator,
    symbol: input.symbol,
    price: input.price,
    amount: input.amount,
    type: input.isBuy ? 'buy' : 'sell',
    timestamp: new Date().toISOString()
  };

  const side = input.isBuy ? orderBook.bids : orderBook.asks;
  side.push(order);
  side.sort((a, b) => (input.isBuy ? b.price - a.price : a.price - b.price));

  return { orderId: order.id, status: 'simulated' };
}
