import { RuleConfig, RuleType } from "@onchain-checkers/shared-types";

export const RULE_CONFIGS: Record<RuleType, RuleConfig> = {
  [RuleType.AMERICAN]: {
    name: "American Checkers",
    ruleType: RuleType.AMERICAN,
    boardSize: 8,
    rows: 3,
    mandatoryCapture: true,
    flyingKings: false,
    backwardCapture: false,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: false,
  },

  [RuleType.INTERNATIONAL]: {
    name: "International Draughts",
    ruleType: RuleType.INTERNATIONAL,
    boardSize: 10,
    rows: 4,
    mandatoryCapture: true,
    flyingKings: true,
    backwardCapture: true,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: true,
  },

  [RuleType.FRENCH]: {
    name: "French Checkers",
    ruleType: RuleType.FRENCH,
    boardSize: 10,
    rows: 4,
    mandatoryCapture: true,
    flyingKings: true,
    backwardCapture: true,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: false,
  },

  [RuleType.BRAZILIAN]: {
    name: "Brazilian Checkers",
    ruleType: RuleType.BRAZILIAN,
    boardSize: 8,
    rows: 3,
    mandatoryCapture: true,
    flyingKings: true,
    backwardCapture: true,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: true,
  },

  [RuleType.TURKISH]: {
    name: "Turkish Checkers",
    ruleType: RuleType.TURKISH,
    boardSize: 8,
    rows: 2,
    mandatoryCapture: true,
    flyingKings: true,
    backwardCapture: true,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: true,
  },

  [RuleType.RUSSIAN]: {
    name: "Russian Checkers",
    ruleType: RuleType.RUSSIAN,
    boardSize: 8,
    rows: 3,
    mandatoryCapture: true,
    flyingKings: true,
    backwardCapture: true,
    captureWithKing: true,
    multipleCaptures: true,
    menCaptureBackward: true,
  },
};

export function getRuleConfig(ruleType: RuleType): RuleConfig {
  return RULE_CONFIGS[ruleType];
}
