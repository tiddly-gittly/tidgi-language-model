import { getModelParameterFields } from '@memeloop/react-ui/agent';
import type { AgentModelConfig, ModelCatalog, ProviderAccountConfig } from 'memeloop';
import type { SharedModelAccount } from 'memeloop/device-network';
import type { WikiModelProvider } from './hostEnvironment';
import type { PickerOption } from './wikiComposerControls';

type Account = ProviderAccountConfig & Partial<Pick<SharedModelAccount, 'ownerPeerId' | 'ownerDisplayName'>>;
type Provider = ModelCatalog['providers'][number];
type Model = Provider['models'][number];
interface ModelOption extends PickerOption {
  wiki?: WikiModelProvider;
  selection: AgentModelConfig;
  model?: Model;
  provider?: Provider;
}

function modelKey(config: AgentModelConfig) {
  return JSON.stringify([config.ownerPeerId, config.providerId, config.modelId]);
}

/** Preserve first-match semantics for duplicate catalog IDs, including wire aliases. */
function indexById<T extends { id: string }>(items: readonly T[]) {
  const index = new Map<string, T>();
  for (const item of items) if (!index.has(item.id)) index.set(item.id, item);
  return index;
}

export function projectModelOptions(
  accounts: readonly Account[],
  catalog: ModelCatalog | undefined,
  selection?: AgentModelConfig,
  wikiProviders: readonly WikiModelProvider[] = [],
  localPeerId?: string,
) {
  const byKey = new Map<string, ModelOption>();
  const providers = indexById(catalog?.providers ?? []);
  const models = new Map<Provider, Map<string, Model>>();
  for (const wiki of wikiProviders) {
    // Credentials belong to the Wiki host, even when a paired peer runs the workflow.
    for (const { modelId, wireModelId } of wiki.models) {
      const value = { providerId: wiki.providerId, modelId, ...(localPeerId && { ownerPeerId: localPeerId }) };
      const key = modelKey(value);
      if (byKey.has(key)) continue;
      byKey.set(key, {
        key,
        wiki,
        selection: value,
        label: modelId,
        detail: `${wiki.name} · ${wiki.plugin}`,
        search: wireModelId,
      });
    }
  }
  for (const account of accounts) {
    if (account.enabled === false) continue;
    const { providerId, ownerPeerId } = account;
    const provider = account.catalogProvider ?? providers.get(providerId);
    if (provider && !models.has(provider)) models.set(provider, indexById(provider.models));
    const catalogModels = provider && models.get(provider);
    const detail = [...new Set([provider?.name, providerId, account.ownerDisplayName].filter(Boolean))].join(' · ');
    for (const { modelId, wireModelId } of account.models) {
      const value = { providerId, modelId, ...(ownerPeerId && { ownerPeerId }) };
      const key = modelKey(value);
      if (byKey.has(key)) continue;
      const model = catalogModels?.get(modelId) ?? catalogModels?.get(wireModelId);
      byKey.set(key, {
        key,
        selection: value,
        model,
        provider,
        detail,
        label: model?.name || modelId,
        search: [modelId, wireModelId, ownerPeerId].join(' '),
      });
    }
  }
  const options = [...byKey.values()];
  let selected: ModelOption | undefined;
  if (selection) {
    const key = modelKey(selection);
    selected = byKey.get(key);
    if (selected) selected.selection = selection;
    else {
      selected = { key, selection, label: selection.modelId, detail: selection.providerId, disabled: true };
      options.unshift(selected);
    }
  }
  return { selected, options, byKey };
}

export function changeModel(option: ModelOption, config?: AgentModelConfig): AgentModelConfig {
  if (!config?.parameters) return option.selection;
  const parameters = { ...config.parameters };
  const effort = getModelParameterFields(option.model, option.provider).find(field => field.key === 'reasoningEffort');
  if (parameters.reasoningEffort && !effort?.options.includes(parameters.reasoningEffort)) delete parameters.reasoningEffort;
  if (option.model?.temperature === false) delete parameters.temperature;
  if (option.model?.limit?.output && (parameters.maxOutputTokens ?? 0) > option.model.limit.output) delete parameters.maxOutputTokens;
  return { ...option.selection, parameters };
}
