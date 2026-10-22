export type OrderType = 'buy' | 'sell';

export interface Order {
    id: string;
    creator: string;
    symbol: string;
    price: number;
    amount: number;
    type: OrderType;
    timestamp: string;
}

export interface OrderBook {
    symbol: string;
    bids: Order[]; // Buy orders
    asks: Order[]; // Sell orders
}

export interface MsgPlaceOrder {
    creator: string;
    symbol: string;
    price: number;
    amount: number;
    isBuy: boolean;
}

export interface OrderResponse {
    orderId: string;
    status: string;
}
