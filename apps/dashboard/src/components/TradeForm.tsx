import React, { useState } from 'react';
import { NexoraClient, MsgPlaceOrder } from '@nexora/sdk-js';

const client = new NexoraClient('http://localhost:8080');

export default function TradeForm() {
    const [price, setPrice] = useState('100');
    const [amount, setAmount] = useState('1');
    const [isBuy, setIsBuy] = useState(true);
    const [status, setStatus] = useState('');

    const handleTrade = async () => {
        setStatus('Processing...');
        try {
            const response = await client.placeOrder({
                creator: 'User_Dashboard',
                symbol: 'NEX/USDT',
                price: parseFloat(price),
                amount: parseFloat(amount),
                isBuy: isBuy,
            });
            setStatus(`Success! Order ID: ${response.orderId}`);
            setTimeout(() => setStatus(''), 5000);
        } catch (e) {
            setStatus('Error placing order');
        }
    };

    return (
        <div className="trading-card">
            <h3 className="text-lg font-bold mb-4 text-nexora-text">Place Order</h3>
            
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
                    className={`w-full py-3 rounded font-bold text-black transition-all ${isBuy ? 'bg-green-500 hover:bg-green-400' : 'bg-red-500 hover:bg-red-400'}`}
                >
                    {isBuy ? 'Buy NEX' : 'Sell NEX'}
                </button>
                {status && <p className="text-center text-sm text-nexora-muted mt-2">{status}</p>}
            </div>
        </div>
    );
}
