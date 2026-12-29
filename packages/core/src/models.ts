export type AgentModel = {
  readonly model: string;
  /** The name people see. */
  readonly label: string;
  readonly more?: boolean;
  readonly efforts: readonly string[];
};

/** The Model Providers a Turn can run on. */
export const agentEngines = ["codex", "claude"] as const;
export type AgentEngine = (typeof agentEngines)[number];

/**
 * Codex CLI version whose bundled catalog `codexModels` mirrors. A Runner test
 * keeps it equal to `TAILOS_CODEX_VERSION` in the Runner Dockerfile.
 */
export const codexCatalogVersion = "0.179.0";

const gpt6Efforts = ["low", "medium", "high", "xhigh", "max", "ultra"];
const lunaEfforts = ["low", "medium", "high", "xhigh", "max"];

/**
 * Codex models and reasoning efforts Tailos offers.
 *
 * Mirrors the models listed (visibility "list") in the catalog bundled with
 * Codex CLI `codexCatalogVersion`, in its priority order. Update this list and
 * the version together when the Runner's Codex CLI changes.
 */
export const codexModels: readonly AgentModel[] = [
  {
    model: "gpt-6.3-astra",
    label: "GPT-6.3 Astra",
    efforts: [...gpt6Efforts, "persistent"],
  },
  { model: "gpt-6.2-sol", label: "GPT-6.2 Sol", efforts: gpt6Efforts },
  { model: "gpt-6.2-astra", label: "GPT-6.2 Astra", efforts: gpt6Efforts },
  { model: "gpt-6.1-terra", label: "GPT-6.1 Terra", efforts: gpt6Efforts },
  { model: "gpt-6.1-sol", label: "GPT-6.1 Sol", efforts: gpt6Efforts },
  {
    model: "gpt-6-astra",
    label: "GPT-6 Astra",
    efforts: gpt6Efforts,
    more: true,
  },
  { model: "gpt-6-sol", label: "GPT-6 Sol", efforts: gpt6Efforts, more: true },
  {
    model: "gpt-6-luna",
    label: "GPT-6 Luna",
    efforts: lunaEfforts,
    more: true,
  },
  {
    model: "gpt-5.6-sol",
    label: "GPT-5.6 Sol",
    efforts: gpt6Efforts,
    more: true,
  },
  {
    model: "gpt-5.6-terra",
    label: "GPT-5.6 Terra",
    efforts: gpt6Efforts,
    more: true,
  },
  {
    model: "gpt-5.6-luna",
    label: "GPT-5.6 Luna",
    efforts: lunaEfforts,
    more: true,
  },
  {
    model: "gpt-5.5",
    label: "GPT-5.5",
    more: true,
    efforts: ["low", "medium", "high", "xhigh"],
  },
];

/**
 * Agent SDK version whose bundled Claude Code `claudeModels` mirrors. A Runner
 * test keeps it equal to `TAILOS_CLAUDE_AGENT_SDK_VERSION` in the Runner
 * Dockerfile.
 */
export const claudeCatalogVersion = "0.3.358";

const claudeEfforts = ["low", "medium", "high", "xhigh", "max"];

/**
 * Claude models and efforts Tailos offers.
 *
 * Resolve supportedModels() aliases, then check older models explicitly by ID.
 * An alias moving to a newer version must not invalidate saved Routines.
 */
export const claudeModels: readonly AgentModel[] = [
  { model: "claude-opus-5-6", label: "Opus 5.6", efforts: claudeEfforts },
  { model: "claude-fable-5-2", label: "Fable 5.2", efforts: claudeEfforts },
  { model: "claude-sonnet-5-6", label: "Sonnet 5.6", efforts: claudeEfforts },
  { model: "claude-haiku-5-5", label: "Haiku 5.5", efforts: claudeEfforts },
  {
    model: "claude-opus-5-5",
    label: "Opus 5.5",
    efforts: claudeEfforts,
    more: true,
  },
  {
    model: "claude-sonnet-5-5",
    label: "Sonnet 5.5",
    efforts: claudeEfforts,
    more: true,
  },
  {
    model: "claude-fable-5-1",
    label: "Fable 5.1",
    efforts: claudeEfforts,
    more: true,
  },
];

/** The models and efforts Tailos offers for a Model Provider. */
export function agentModels(engine: AgentEngine): readonly AgentModel[] {
  return engine === "claude" ? claudeModels : codexModels;
}

/**
 * The efforts a model supports. Without a model the provider picks its
 * default, so only the efforts every model supports are safe.
 */
export function agentEfforts(
  engine: AgentEngine,
  model?: string,
): readonly string[] {
  const catalog = agentModels(engine);
  const candidates = model
    ? catalog.filter((item) => item.model === model)
    : catalog;
  return (candidates[0]?.efforts ?? []).filter((effort) =>
    candidates.every((item) => item.efforts.includes(effort)),
  );
}

/** The name people see for a Model Provider. */
export const agentEngineLabels: Record<AgentEngine, string> = {
  codex: "Codex",
  claude: "Claude",
};

/**
 * Whether the Model Provider can run the model and effort. Without a model,
 * the provider picks its default, so the effort must be available on every
 * model.
 */
export function supportsSelection(
  engine: AgentEngine,
  model?: string,
  effort?: string,
) {
  const catalog = agentModels(engine);
  const candidates = model
    ? catalog.filter((item) => item.model === model)
    : catalog;
  if (!candidates.length) return "unsupported_model" as const;
  if (!effort) return null;
  if (!candidates.some((item) => item.efforts.includes(effort)))
    return "unsupported_effort" as const;
  return candidates.every((item) => item.efforts.includes(effort))
    ? null
    : ("ambiguous_effort" as const);
}

/** Whether Codex can run the model and effort. */
export function supportsCodexSelection(model?: string, effort?: string) {
  return supportsSelection("codex", model, effort);
}
