package main

import (
	"testing"

	"github.com/cucumber/godog"
	steps "herbst-server/steps"
)

// TestFeatures is part of the Herbst Mud implementation.
func TestFeatures(t *testing.T) {
	suite := godog.TestSuite{
		ScenarioInitializer: steps.InitializeScenario,
		Options: &godog.Options{
			Format: "pretty",
			Paths: []string{
				"../features/", // Main features directory
				"./",           // Server root for server-specific features
			},
			TestingT: t, // Testing instance that will run subtests.
		},
	}

	if suite.Run() != 0 {
		t.Fatal("non-zero status returned, failed to run feature tests")
	}
}
