package ibc

import (
	"fmt"
)

// Packet represents a cross-chain message for Inter-Blockchain Communication
type Packet struct {
	SourceChain string
	DestChain   string
	Asset       string
	Amount      float64
	Sender      string
	Receiver    string
}

// IBCModule handles the cross-chain asset transfers
type IBCModule struct {
	processedPackets map[string]bool
}

func NewIBCModule() *IBCModule {
	return &IBCModule{
		processedPackets: make(map[string]bool),
	}
}

// ReceivePacket simulates receiving a token from another chain (e.g., Cosmos Hub)
func (m *IBCModule) ReceivePacket(p Packet) error {
	packetID := fmt.Sprintf("%s-%s-%f-%s", p.SourceChain, p.DestChain, p.Amount, p.Sender)
	
	if m.processedPackets[packetID] {
		return fmt.Errorf("packet %s already processed", packetID)
	}

	fmt.Printf("🌐 IBC: Received %f %s from %s for user %s\n", p.Amount, p.Asset, p.SourceChain, p.Receiver)
	
	// In a production app, this would trigger a minting event in x/bank
	m.processedPackets[packetID] = true
	return nil
}

// SendPacket simulates sending a token to another chain
func (m *IBCModule) SendPacket(p Packet) {
	fmt.Printf("🌐 IBC: Sending %f %s to %s for user %s\n", p.Amount, p.Asset, p.DestChain, p.Receiver)
}
