import {
  agentEngineLabels,
  agentEngines,
  agentModels,
  type AgentEngine,
} from "@tailos/core/models";
import { Select, type SelectGroup } from "@/shared/ui/design-systems";
import { defaultModelEffort, modelEffortValue } from "../model/model-effort";

const effortLabels: Record<string, string> = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
  ultra: "Ultra",
};

/** The choices of one Model Provider: its default, then each model. */
function providerGroups(engine: AgentEngine): SelectGroup[] {
  const provider = agentEngineLabels[engine];
  return [
    {
      id: engine,
      label: provider,
      options: [
        {
          id: modelEffortValue(engine),
          label: `${provider} / Default model`,
        },
      ],
    },
    ...agentModels(engine).map(({ model, efforts }) => ({
      id: `${engine}/${model}`,
      label: `${provider} · ${model}`,
      options: [undefined, ...efforts].map((effort) => ({
        id: modelEffortValue(engine, model, effort),
        label: `${model} / ${effort ? (effortLabels[effort] ?? effort) : "Default effort"}`,
      })),
    })),
  ];
}

/**
 * Chooses the Model Provider, model and effort. With `engine`, only that
 * provider's models are offered: a Session keeps its provider.
 */
export function ModelEffortSelect({
  value,
  onValueChange,
  disabled,
  engine,
  previousSelection,
}: {
  value?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  engine?: AgentEngine;
  previousSelection?: { model: string | null; effort: string | null };
}) {
  const groups = (engine ? [engine] : agentEngines).flatMap(providerGroups);
  const previousId =
    engine && previousSelection?.model
      ? modelEffortValue(
          engine,
          previousSelection.model,
          previousSelection.effort ?? undefined,
        )
      : undefined;
  const previousOption = groups
    .flatMap((group) => group.options)
    .find((option) => option.id === previousId);
  let defaultLabel = "Default model / effort";
  if (previousOption) {
    defaultLabel = `${previousOption.label} (previous Turn)`;
  } else if (previousSelection?.model || previousSelection?.effort) {
    defaultLabel = "Use previous model / effort";
  } else if (engine) {
    defaultLabel = `${agentEngineLabels[engine]} / Default model / effort`;
  }
  return (
    <Select
      aria-label="Model provider, model and effort"
      options={[{ id: defaultModelEffort, label: defaultLabel }, ...groups]}
      {...(value === undefined
        ? { defaultValue: defaultModelEffort }
        : { value })}
      onValueChange={(next) => {
        if (next !== null) onValueChange?.(next);
      }}
      disabled={disabled}
      variant="ghost"
      size="xs"
      className="max-w-48"
      placement="top end"
      popoverClassName="min-w-64 max-w-[calc(100vw-2rem)]"
    />
  );
}
