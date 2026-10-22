import { OrderBook, MsgPlaceOrder, OrderResponse } from '../../shared-types';

export class NexoraClient {
    private rpcUrl: string;

    constructor(rpcUrl: string = 'http://localhost:8080') {
        this.rpcUrl = rpcUrl;
    }

    /**
     * Fetches the current order book for a specific trading pair.
     */
    async getOrderBook(symbol: string): Promise<OrderBook> {
        const response = await fetch(`${this.rpcUrl}/api/v1/orderbook?symbol=${symbol}`);
        if (!response.ok) throw new Error(`Failed to fetch order book: ${response.statusText}`);
        return response.json();
    }

    /**
     * Broadcasts a new order to the Nexora network.
     */
    async placeOrder(order: MsgPlaceOrder): Promise<OrderResponse> {
        const response = await fetch(`${this.rpcUrl}/api/v1/order`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(order),
        });
        if (!response.ok) throw new Error(`Failed to place order: ${response.statusText}`);
        return response.json();
    }
}
