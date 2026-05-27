package models

import "time"

type Inventory struct {
	ScannedAt time.Time         `json:"scanned_at"`
	Provider  Provider          `json:"provider"`
	Keys      []CredentialEntry `json:"keys"`
}

type CredentialEntry struct {
	Provider     Provider   `json:"provider"`
	KeyID        string     `json:"key_id"`
	UserName     string     `json:"user_name"`
	CreationDate time.Time  `json:"creation_date"`
	Status       string     `json:"status"`
	AgeDays      int        `json:"age_days"`
	Consumers    []Consumer `json:"consumers"`
}

type Consumer struct {
	Type       string `json:"type"`
	Name       string `json:"name"`
	SecretName string `json:"secret_name"`
}
