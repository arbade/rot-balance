package schema

import (
	"testing"
)

func TestValidatePlan_ValidPlan(t *testing.T) {
	input := []byte(`{
		"plan_id": "test-001",
		"steps": [
			{"sequence": 1, "provider": "aws", "action": "CREATE_KEY", "parameters": {"user": "deploy-bot", "key_id": "new"}},
			{"sequence": 2, "provider": "github", "action": "UPDATE_CONSUMER", "parameters": {"repo": "core-backend", "secret": "AWS_ACCESS_KEY_ID"}},
			{"sequence": 3, "provider": "aws", "action": "DEACTIVATE_KEY", "parameters": {"key_id": "old"}},
			{"sequence": 4, "provider": "aws", "action": "DELETE_KEY", "parameters": {"key_id": "old"}}
		]
	}`)

	plan, err := ValidatePlan(input)
	if err != nil {
		t.Fatalf("expected valid plan, got error: %v", err)
	}
	if plan.PlanID != "test-001" {
		t.Errorf("expected plan_id test-001, got %s", plan.PlanID)
	}
	if len(plan.Steps) != 4 {
		t.Errorf("expected 4 steps, got %d", len(plan.Steps))
	}
}

func TestValidatePlan_MissingPlanID(t *testing.T) {
	input := []byte(`{"steps": [{"sequence": 1, "provider": "aws", "action": "CREATE_KEY", "parameters": {}}]}`)
	_, err := ValidatePlan(input)
	if err == nil {
		t.Fatal("expected error for missing plan_id")
	}
}

func TestValidatePlan_EmptySteps(t *testing.T) {
	input := []byte(`{"plan_id": "test", "steps": []}`)
	_, err := ValidatePlan(input)
	if err == nil {
		t.Fatal("expected error for empty steps")
	}
}

func TestValidatePlan_WrongSequence(t *testing.T) {
	input := []byte(`{
		"plan_id": "test",
		"steps": [
			{"sequence": 2, "provider": "aws", "action": "CREATE_KEY", "parameters": {}}
		]
	}`)
	_, err := ValidatePlan(input)
	if err == nil {
		t.Fatal("expected error for wrong sequence number")
	}
}

func TestValidatePlan_InvalidAction(t *testing.T) {
	input := []byte(`{
		"plan_id": "test",
		"steps": [
			{"sequence": 1, "provider": "aws", "action": "INVALID_ACTION", "parameters": {}}
		]
	}`)
	_, err := ValidatePlan(input)
	if err == nil {
		t.Fatal("expected error for invalid action")
	}
}

func TestValidatePlan_DeleteBeforeDeactivate(t *testing.T) {
	input := []byte(`{
		"plan_id": "test",
		"steps": [
			{"sequence": 1, "provider": "aws", "action": "CREATE_KEY", "parameters": {"key_id": "new"}},
			{"sequence": 2, "provider": "aws", "action": "DELETE_KEY", "parameters": {"key_id": "old"}}
		]
	}`)
	_, err := ValidatePlan(input)
	if err == nil {
		t.Fatal("expected error for delete before deactivate")
	}
}

func TestValidatePlan_DeactivateNewKey(t *testing.T) {
	input := []byte(`{
		"plan_id": "test",
		"steps": [
			{"sequence": 1, "provider": "aws", "action": "CREATE_KEY", "parameters": {"key_id": "new"}},
			{"sequence": 2, "provider": "aws", "action": "DEACTIVATE_KEY", "parameters": {"key_id": "new"}}
		]
	}`)
	_, err := ValidatePlan(input)
	if err == nil {
		t.Fatal("expected error for deactivating newly created key")
	}
}

func TestValidatePlan_InvalidJSON(t *testing.T) {
	_, err := ValidatePlan([]byte(`not json`))
	if err == nil {
		t.Fatal("expected error for invalid JSON")
	}
}
