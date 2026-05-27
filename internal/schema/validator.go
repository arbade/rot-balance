package schema

import (
	"encoding/json"
	"fmt"

	"github.com/arbade/rot-balance/pkg/models"
)

var validActions = map[models.Action]int{
	models.ActionCreateKey:      1,
	models.ActionUpdateConsumer: 2,
	models.ActionDeactivateKey:  3,
	models.ActionDeleteKey:      4,
}

func ValidatePlan(data []byte) (*models.RotationPlan, error) {
	var plan models.RotationPlan
	if err := json.Unmarshal(data, &plan); err != nil {
		return nil, fmt.Errorf("invalid JSON: %w", err)
	}

	if plan.PlanID == "" {
		return nil, fmt.Errorf("missing plan_id")
	}
	if len(plan.Steps) == 0 {
		return nil, fmt.Errorf("plan has no steps")
	}

	for i, step := range plan.Steps {
		if step.Sequence != i+1 {
			return nil, fmt.Errorf("step %d has wrong sequence number %d", i+1, step.Sequence)
		}
		if _, ok := validActions[step.Action]; !ok {
			return nil, fmt.Errorf("step %d has invalid action: %s", step.Sequence, step.Action)
		}
	}

	if err := validateLogicalOrder(plan.Steps); err != nil {
		return nil, err
	}

	return &plan, nil
}

func validateLogicalOrder(steps []models.RotationStep) error {
	keyCreated := make(map[string]bool)
	keyDeactivated := make(map[string]bool)

	for _, step := range steps {
		keyID := step.Parameters["key_id"]

		switch step.Action {
		case models.ActionCreateKey:
			keyCreated[keyID] = true

		case models.ActionUpdateConsumer:
			// consumer update can reference new or old keys

		case models.ActionDeactivateKey:
			if keyCreated[keyID] {
				return fmt.Errorf("step %d: cannot deactivate a newly created key %s", step.Sequence, keyID)
			}
			keyDeactivated[keyID] = true

		case models.ActionDeleteKey:
			if keyCreated[keyID] {
				return fmt.Errorf("step %d: cannot delete a newly created key %s", step.Sequence, keyID)
			}
			if !keyDeactivated[keyID] && keyID != "" {
				return fmt.Errorf("step %d: cannot delete key %s before deactivating it", step.Sequence, keyID)
			}
		}
	}

	return nil
}
