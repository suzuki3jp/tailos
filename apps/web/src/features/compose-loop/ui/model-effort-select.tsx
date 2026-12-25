import { Fragment } from "react";
import { IconChevronDown } from "@tabler/icons-react";
import {
  agentEfforts,
  agentEngineLabels,
  agentEngines,
  agentModels,
  type AgentEngine,
} from "@tailos/core/models";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
} from "@/shared/ui/design-systems";
import { selectModel, type ModelSelection } from "../model/model-effort";

const effortLabels: Record<string, string> = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
  ultra: "Ultra",
  persistent: "Persistent",
};

/** Models listed per provider before the rest move to "More models". */
const listedModels = 5;
const defaultEffort = "default";

type Choice = { id: string; label: string; model?: string };

/** A provider's default, then its models, newest first. */
function modelChoices(engine: AgentEngine): Choice[] {
  return [
    { id: engine, label: `${agentEngineLabels[engine]} default` },
    ...agentModels(engine).map(({ model, label }) => ({
      id: `${engine}/${model}`,
      label,
      model,
    })),
  ];
}

/**
 * Chooses the Model Provider, model and effort. With `engine`, only that
 * provider's models are offered: a Session keeps its provider. The menu stays
 * open after a choice, so the model and effort can be set in one go.
 */
export function ModelEffortSelect({
  value,
  onValueChange,
  disabled,
  engine,
  placement = "top end",
}: {
  value: ModelSelection;
  onValueChange: (value: ModelSelection) => void;
  disabled?: boolean;
  engine?: AgentEngine;
  /** Where the menu opens: above the button unless the page wants below. */
  placement?: "top end" | "bottom end";
}) {
  const providers = (engine ? [engine] : agentEngines).map((provider) => {
    const choices = modelChoices(provider);
    return {
      engine: provider,
      listed: choices.slice(0, listedModels + 1),
      more: choices.slice(listedModels + 1),
    };
  });
  const withMore = providers.filter(({ more }) => more.length > 0);
  const selectedId = value.model
    ? `${value.engine}/${value.model}`
    : value.engine;
  // A saved model can have left the catalog since; show its identifier.
  const modelLabel =
    modelChoices(value.engine).find(({ id }) => id === selectedId)?.label ??
    value.model;
  const effortLabel = value.effort
    ? (effortLabels[value.effort] ?? value.effort)
    : undefined;
  const efforts = agentEfforts(value.engine, value.model);

  const group = (provider: AgentEngine, choices: readonly Choice[]) => (
    <DropdownMenuGroup
      label={agentEngineLabels[provider]}
      selectionMode="single"
      shouldCloseOnSelect={false}
      disallowEmptySelection
      selectedKeys={[selectedId]}
      onSelectionChange={(keys) => {
        const choice = choices.find(({ id }) => new Set(keys).has(id));
        if (choice) onValueChange(selectModel(value, provider, choice.model));
      }}
    >
      {choices.map(({ id, label }) => (
        <DropdownMenuItem key={id} id={id}>
          {label}
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  );

  return (
    <DropdownMenu>
      <Button
        variant="ghost"
        size="xs"
        isDisabled={disabled}
        aria-label={`Model and effort: ${[modelLabel, effortLabel].filter(Boolean).join(", ")}`}
        className="h-5.5 max-w-56 min-w-0 shrink rounded-md pr-1.5 text-control-xs font-normal text-foreground"
      >
        <span className="truncate">{modelLabel}</span>
        {effortLabel && (
          <span className="shrink-0 text-muted-foreground">{effortLabel}</span>
        )}
        <IconChevronDown
          aria-hidden="true"
          className="size-4 text-muted-foreground"
        />
      </Button>
      <DropdownMenuContent
        aria-label="Model and effort"
        placement={placement}
        className="min-w-56"
      >
        {providers.map(({ engine: provider, listed }) => (
          <Fragment key={provider}>
            {group(provider, listed)}
            <DropdownMenuSeparator />
          </Fragment>
        ))}
        <DropdownMenuSub>
          <DropdownMenuItem
            id="effort"
            value={effortLabel ?? "Default"}
            isDisabled={efforts.length === 0}
          >
            Effort
          </DropdownMenuItem>
          <DropdownMenuSubContent>
            <DropdownMenuGroup
              aria-label="Effort"
              selectionMode="single"
              shouldCloseOnSelect={false}
              disallowEmptySelection
              selectedKeys={[value.effort ?? defaultEffort]}
              onSelectionChange={(keys) => {
                const [key] = keys;
                const { effort: _effort, ...model } = value;
                onValueChange(
                  key === undefined || key === defaultEffort
                    ? model
                    : { ...model, effort: String(key) },
                );
              }}
            >
              {[defaultEffort, ...efforts].map((effort) => (
                <DropdownMenuItem key={effort} id={effort}>
                  {effort === defaultEffort
                    ? "Default"
                    : (effortLabels[effort] ?? effort)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {withMore.length > 0 && (
          <DropdownMenuSub>
            <DropdownMenuItem
              id="more-models"
              value={
                withMore
                  .flatMap(({ more }) => more)
                  .find(({ id }) => id === selectedId)?.label
              }
            >
              More models
            </DropdownMenuItem>
            <DropdownMenuSubContent>
              {withMore.map(({ engine: provider, more }) => (
                <Fragment key={provider}>{group(provider, more)}</Fragment>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
