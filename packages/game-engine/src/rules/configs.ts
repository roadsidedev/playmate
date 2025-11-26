import { RuleConfig, RuleType } from "@onchain-checkers/shared-types";

// Checkers rule configurations (chess uses separate engine)
export const RULE_CONFIGS: Partial<Record<RuleType, RuleConfig>> = {
  [RuleType.AMERICAN]: {
    name: "American Checkers",
    ruleType: RuleType.AMERICAN,
    boardSize: 8,
    rows: 3,
    mandatoryCapture: true,
    mandatoryMaximumCapture: false,
    flyingKings: false,
    backwardCapture: false,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: false,
    allowOrthogonalMovement: false,
  },

  [RuleType.INTERNATIONAL]: {
    name: "International Draughts",
    ruleType: RuleType.INTERNATIONAL,
    boardSize: 10,
    rows: 4,
    mandatoryCapture: true,
    mandatoryMaximumCapture: false, // MODIFIED: Allow player to choose any capture path
    flyingKings: true,
    backwardCapture: true,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: true,
    allowOrthogonalMovement: true, // MODIFIED: Allow horizontal and vertical movement
  },

  [RuleType.FRENCH]: {
    name: "French Checkers",
    ruleType: RuleType.FRENCH,
    boardSize: 10,
    rows: 4,
    mandatoryCapture: true,
    mandatoryMaximumCapture: true, // French requires maximum capture
    flyingKings: true,
    backwardCapture: true,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: false,
    allowOrthogonalMovement: false,
  },

  [RuleType.BRAZILIAN]: {
    name: "Brazilian Checkers",
    ruleType: RuleType.BRAZILIAN,
    boardSize: 8,
    rows: 3,
    mandatoryCapture: true,
    mandatoryMaximumCapture: true, // Brazilian requires maximum capture
    flyingKings: true,
    backwardCapture: true,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: true,
    allowOrthogonalMovement: false,
  },

  [RuleType.TURKISH]: {
    name: "Turkish Checkers",
    ruleType: RuleType.TURKISH,
    boardSize: 8,
    rows: 2,
    mandatoryCapture: true,
    mandatoryMaximumCapture: true, // Turkish requires maximum capture
    flyingKings: true,
    backwardCapture: true, // Kings can capture backward
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: false, // Turkish men can only capture forward/sideways, NOT backward
    allowOrthogonalMovement: true, // Turkish uses orthogonal movement
  },

  [RuleType.RUSSIAN]: {
    name: "Russian Checkers",
    ruleType: RuleType.RUSSIAN,
    boardSize: 8,
    rows: 3,
    mandatoryCapture: true,
    mandatoryMaximumCapture: false, // Russian allows choosing any capture path, not necessarily maximum
    flyingKings: true,
    backwardCapture: true,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: true,
    allowOrthogonalMovement: false,
  },
};

export function getRuleConfig(ruleType: RuleType): RuleConfig {
  const config = RULE_CONFIGS[ruleType];
  if (!config) {
    throw new Error(
      `Rule type ${ruleType} is not supported by the checkers engine`,
    );
  }
  return config;
}
