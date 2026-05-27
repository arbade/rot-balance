package rollback

import (
	"errors"
	"testing"

	"github.com/arbade/rot-balance/pkg/models"
)

func TestEngine_LIFO_Order(t *testing.T) {
	engine := New()
	var order []int

	engine.Push(1, models.ActionCreateKey, func() error {
		order = append(order, 1)
		return nil
	})
	engine.Push(2, models.ActionUpdateConsumer, func() error {
		order = append(order, 2)
		return nil
	})
	engine.Push(3, models.ActionDeactivateKey, func() error {
		order = append(order, 3)
		return nil
	})

	errs := engine.Execute()
	if len(errs) != 0 {
		t.Fatalf("expected no errors, got %v", errs)
	}
	if len(order) != 3 || order[0] != 3 || order[1] != 2 || order[2] != 1 {
		t.Fatalf("expected LIFO order [3, 2, 1], got %v", order)
	}
}

func TestEngine_CollectsErrors(t *testing.T) {
	engine := New()
	engine.Push(1, models.ActionCreateKey, func() error {
		return nil
	})
	engine.Push(2, models.ActionUpdateConsumer, func() error {
		return errors.New("github api down")
	})

	errs := engine.Execute()
	if len(errs) != 1 {
		t.Fatalf("expected 1 error, got %d", len(errs))
	}
}

func TestEngine_EmptyStack(t *testing.T) {
	engine := New()
	errs := engine.Execute()
	if len(errs) != 0 {
		t.Fatalf("expected no errors for empty stack, got %v", errs)
	}
}

func TestEngine_Depth(t *testing.T) {
	engine := New()
	if engine.Depth() != 0 {
		t.Fatal("expected depth 0")
	}
	engine.Push(1, models.ActionCreateKey, func() error { return nil })
	if engine.Depth() != 1 {
		t.Fatal("expected depth 1")
	}
}
