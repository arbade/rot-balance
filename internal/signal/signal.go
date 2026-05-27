package signal

import (
	"fmt"
	"os"
	"os/signal"
	"sync"
	"syscall"
)

var (
	shutdownHandlers []func()
	mu               sync.Mutex
)

func Setup() {
	ch := make(chan os.Signal, 1)
	signal.Notify(ch, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		sig := <-ch
		fmt.Fprintf(os.Stderr, "\nReceived %s, initiating graceful shutdown...\n", sig)
		runShutdownHandlers()
		os.Exit(1)
	}()
}

func OnShutdown(fn func()) {
	mu.Lock()
	defer mu.Unlock()
	shutdownHandlers = append(shutdownHandlers, fn)
}

func runShutdownHandlers() {
	mu.Lock()
	defer mu.Unlock()
	for i := len(shutdownHandlers) - 1; i >= 0; i-- {
		shutdownHandlers[i]()
	}
}
