package main

import (
	"fmt"
	"os"
	"time"

	"github.com/nexora/chain/app"
)

func main() {
	fmt.Println("--------------------------------------------------")
	fmt.Println("🚀 Nexora L1 Node & RPC API Server")
	fmt.Println("--------------------------------------------------")

	chainID := "nexora-testnet-1"
	
	// Create a single node
	node := app.NewApp("Node-1", 4101, chainID)

	if err := node.Init(); err != nil {
		fmt.Printf("Critical Error during Init: %v\n", err)
		os.Exit(1)
	}

	// Start the RPC API Server on port 8080
	node.StartAPIServer(8080)

	fmt.Println("Node is running. Use the following endpoints:")
	fmt.Println("GET  http://localhost:8080/api/v1/orderbook?symbol=NEX/USDT")
	fmt.Println("POST http://localhost:8080/api/v1/order")
	fmt.Println("\nPress Ctrl+C to stop the node.")

	// Keep the main thread alive
	for {
		time.Sleep(time.Second * 1)
	}
}
