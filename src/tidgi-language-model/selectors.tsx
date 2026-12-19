import {
  type AgentChatToolbarProps,
  type ComposerAction,
  getGoalPanelLabels,
  getModelParameterFields,
  getReasoningEffortLabels,
  GoalDialog,
  ModelParameterFields,
  updateModelParameter,
} from '@memeloop/react-ui/agent';
import type { WebMemeLoopChatAdapter } from '@memeloop/react-ui/chat';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@mui/material';
import {
  type AgentModelConfig,
  type AgentModelParameters,
  type ModelCatalog,
  type ProviderAccountConfig,
  resolveWorkflowSettings,
  sameModelSelection,
  type WorkflowComposerAction,
} from 'memeloop';
import type { SharedModelAccount } from 'memeloop/device-network';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { WIKI_AGENT_HOST_LIMITS, type WikiAgentHostAdapter } from './hostAdapter';
import type { WikiWorkflow } from './hostEnvironment';
import type { WikiAgentLabels } from './labels';
import { type Picker, type PickerOption, WikiComposerControls } from './wikiComposerControls';
import { composerCopy } from './wikiComposerLabels';

export interface WikiComposerOptions {
  conversationId: string;
  definitionId: string;
  hostAdapter: WikiAgentHostAdapter;
  disabled: boolean;
  language: string;
  labels: WikiAgentLabels;
}

export interface WikiComposerResult {
  toolbar: AgentChatToolbarProps;
  actions: ComposerAction[];
  dialogs: ReactNode;
  sendModes: WebMemeLoopChatAdapter['sendModes'];
  defaultSendMode: WebMemeLoopChatAdapter['defaultSendMode'];
}

type Account = ProviderAccountConfig & Partial<Pick<SharedModelAccount, 'ownerPeerId' | 'ownerDisplayName'>>;
type Provider = ModelCatalog['providers'][number];
interface ModelOption extends PickerOption {
  selection: AgentModelConfig;
  model?: Provider['models'][number];
  provider?: Provider;
}

function modelKey(config: AgentModelConfig) {
  return JSON.stringify([config.ownerPeerId, config.providerId, config.modelId]);
}

export function projectModelOptions(accounts: readonly Account[], catalog: ModelCatalog | undefined, selection?: AgentModelConfig) {
  const options = new Map<string, ModelOption>();
  let selected: ModelOption | undefined;
  for (const account of accounts) {
    if (account.enabled === false) continue;
    const { providerId, ownerPeerId } = account;
    const provider = account.catalogProvider ?? catalog?.providers.find(item => item.id === providerId);
    for (const { modelId, wireModelId } of account.models) {
      const value = { providerId, modelId, ...(ownerPeerId && { ownerPeerId }) };
      const key = modelKey(value);
      if (options.has(key)) continue;
      const current = sameModelSelection(value, selection);
      if (!current && options.size >= WIKI_AGENT_HOST_LIMITS.modelOptions) continue;
      const model = provider?.models.find(item => item.id === modelId) ?? provider?.models.find(item => item.id === wireModelId);
      const option: ModelOption = {
        key, selection: current && selection ? selection : value, model, provider,
        label: model?.name || modelId,
        detail: [provider?.name, providerId, account.ownerDisplayName].filter((text, index, all) => text && all.indexOf(text) === index).join(' · '),
        search: [modelId, wireModelId, ownerPeerId].join(' '),
      };
      if (current) selected = option;
      options.set(key, option);
    }
  }
  if (selection && !selected) {
    selected = { key: modelKey(selection), selection, label: selection.modelId, detail: selection.providerId, disabled: true };
  }
  const items = [...options.values()];
  if (selected && (!options.has(selected.key) || items.length > WIKI_AGENT_HOST_LIMITS.modelOptions)) items.unshift(selected);
  return { selected, options: items.slice(0, WIKI_AGENT_HOST_LIMITS.modelOptions) };
}

function changeModel(option: ModelOption, config?: AgentModelConfig): AgentModelConfig {
  if (!config?.parameters) return option.selection;
  const parameters = { ...config.parameters };
  const effort = getModelParameterFields(option.model, option.provider).find(field => field.key === 'reasoningEffort');
  if (parameters.reasoningEffort && !effort?.options.includes(parameters.reasoningEffort)) delete parameters.reasoningEffort;
  if (option.model?.temperature === false) delete parameters.temperature;
  if (option.model?.limit?.output && (parameters.maxOutputTokens ?? 0) > option.model.limit.output) delete parameters.maxOutputTokens;
  return { ...option.selection, parameters };
}

async function loadComposer({ hostAdapter, conversationId, definitionId }: Pick<WikiComposerOptions, 'hostAdapter' | 'conversationId' | 'definitionId'>, signal: AbortSignal) {
  const host = hostAdapter.composer;
  const call = { signal };
  let failed = false;
  // A missing directory or workflow must not take the other controls offline.
  async function read<T>(promise?: Promise<T>) {
    try {
      return await promise;
    } catch (error) {
      signal.throwIfAborted();
      failed = true;
      hostAdapter.logError('MemeLoop Wiki composer data unavailable', error);
    }
  }
  const [devices, workspace, model, style] = await Promise.all([
    read(host?.getDevices(conversationId, call)),
    read(host?.getWorkspace(conversationId, call)),
    read(hostAdapter.getModelConfig(conversationId, definitionId, call)),
    read(host?.getSelectorStyle()),
  ]);
  signal.throwIfAborted();
  const local = devices?.local;
  const peerId = devices?.selectedPeerId !== local?.peerId ? devices?.selectedPeerId : undefined;
  const unavailable = peerId && !devices?.peers.some(item => item.peerId === peerId);
  const selectedWorkspace = workspace?.workspaces.find(item => item.id === workspace.selected);
  const [accounts, catalog, directory, capabilities, workflows] = await Promise.all([
    peerId ? undefined : read(hostAdapter.listProviderAccounts(call)),
    read(hostAdapter.getProviderCatalog(call)),
    unavailable ? undefined : read(host?.getDirectory(conversationId, definitionId, peerId, call)),
    unavailable ? undefined : read(host?.getWorkflow(conversationId, peerId, call)),
    peerId ? undefined : read(host?.getWorkflowChoices(conversationId, definitionId, selectedWorkspace, call)),
  ]);
  signal.throwIfAborted();
  const workflow: WikiWorkflow = capabilities ?? {};
  const config = model && !model.ownerPeerId && local ? { ...model, ownerPeerId: local.peerId } : model;
  const models = projectModelOptions([
    ...(accounts ?? []).map(account => local ? { ...account, ownerPeerId: local.peerId, ownerDisplayName: local.deviceName } : account),
    ...directory ?? [],
  ], catalog, config);
  const goal = workflow.goal || workflow.composerActions?.some(item => item.handler === 'goal') ? host?.goalClient(peerId) : undefined;
  return { devices, workspace, models, config, style, workflows, workflow, goal, failed };
}

type Editing = { kind: 'parameters'; value: AgentModelParameters } | { kind: 'input'; action: WorkflowComposerAction; value: string } | { kind: 'goal' };

export function useWikiComposer({ conversationId, definitionId, hostAdapter, disabled, language, labels }: WikiComposerOptions): WikiComposerResult {
  const host = hostAdapter.composer;
  const copy = useMemo(() => composerCopy(language), [language]);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadComposer>>>();
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState<Editing>();
  const pending = useRef<AbortController>();
  const refresh = () => { setRevision(value => value + 1); };
  useEffect(() => {
    setData(undefined);
    setEditing(undefined);
    setSaving(false);
    const unsubscribe = host?.subscribe(conversationId, definitionId, refresh);
    return () => {
      unsubscribe?.();
      pending.current?.abort();
      pending.current = undefined;
    };
  }, [conversationId, definitionId, hostAdapter, host]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError(undefined);
    void loadComposer({ hostAdapter, conversationId, definitionId }, signal).then(next => {
      if (signal.aborted) return;
      setData(next);
      if (next.failed) setError(labels.controlsUnavailable);
    }).catch((reason: unknown) => {
      if (signal.aborted) return;
      setError(labels.controlsUnavailable);
      hostAdapter.logError('MemeLoop Wiki controls failed to load', reason);
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => { controller.abort(); };
  }, [conversationId, definitionId, hostAdapter, revision, labels.controlsUnavailable]);
  const workflow = data?.workflow;
  const models = data?.models;
  const selected = models?.selected;
  const config = data?.config;
  const devices = data?.devices;
  useEffect(() => {
    setEditing(undefined);
  }, [selected?.key, devices?.selectedPeerId, workflow?.workflowId]);
  const busy = loading || saving || disabled;
  const close = () => { setEditing(undefined); };
  function perform(call: (options: { signal: AbortSignal }) => Promise<void>, message = labels.operationError, reload = true) {
    if (busy || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    setError(undefined);
    void call({ signal: controller.signal }).then(() => {
      if (controller.signal.aborted || !reload) return;
      close();
      refresh();
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      setError(message);
      hostAdapter.logError('MemeLoop Wiki composer operation failed', reason);
    }).finally(() => {
      if (pending.current === controller) {
        pending.current = undefined;
        setSaving(false);
      }
    });
  }
  const selectModel = (value: AgentModelConfig) => {
    perform(call => hostAdapter.selectModel(conversationId, value, call), labels.modelUpdateFailed);
  };
  const pickers: Picker[] = [{
    id: 'model-selector-button', label: labels.selectModel, options: models?.options ?? [], selected,
    choose(key) {
      const option = models?.options.find(item => item.key === key);
      if (option && !option.disabled && option !== selected) selectModel(changeModel(option, config));
    },
  }];
  const actions: ComposerAction[] = [];
  const fields = getModelParameterFields(selected?.model, selected?.provider);
  const effortLabels = getReasoningEffortLabels(copy.locale);
  if (config && !selected?.disabled && fields.length) {
    actions.push({
      id: 'conversation-model-parameters', label: copy.parameters, disabled: busy,
      run: () => { setEditing({ kind: 'parameters', value: { ...config.parameters } }); },
    });
    const effort = fields.find(field => field.key === 'reasoningEffort');
    if (data.style === 'rings' && effort) {
      const options = [{ key: '', label: copy.defaultValue }, ...effort.options.map(key => ({ key, label: effortLabels[key] }))];
      pickers.push({
        id: 'conversation-reasoning-effort', label: copy.reasoningEffort, options,
        selected: options.find(item => item.key === (config.parameters?.reasoningEffort ?? '')),
        choose: key => { selectModel({ ...config, parameters: updateModelParameter(config.parameters ?? {}, effort, key) }); },
      });
    }
  }
  const workspace = data?.workspace;
  if (host && workspace?.workspaces.length) {
    const options = [{ key: '', label: copy.none }, ...workspace.workspaces.map(item => ({ key: item.id, label: item.name }))];
    pickers.push({
      id: 'conversation-workspace-select', label: copy.workspace, options,
      selected: options.find(item => item.key === (workspace.selected ?? '')),
      choose: key => { perform(call => host.selectWorkspace(conversationId, key || null, call)); },
    });
  }
  const workflows = data?.workflows;
  if (workflows) {
    const options = workflows.choices.map(item => {
      if (item.unavailable) return { key: item.key, label: copy.chooseWorkflow, disabled: true };
      const script = item.builtinId === 'builtin:agent-tool-loop/default' ? copy.defaultWorkflow : item.scriptName;
      return { key: item.key, label: script ? `${script} · ${item.assistant}` : item.assistant };
    });
    pickers.push({
      id: 'conversation-workflow-select', label: copy.workflow, options, selected: options.find(item => item.key === workflows.current.key),
      choose: key => { perform(call => workflows.switchTo(key, call)); },
    });
  }
  if (host && devices) {
    const options: PickerOption[] = [
      { key: devices.local.peerId, label: copy.local, detail: devices.local.deviceName },
      ...devices.peers.map(item => ({ key: item.peerId, label: item.displayName })),
    ];
    if (!options.some(item => item.key === devices.selectedPeerId)) options.push({ key: devices.selectedPeerId, label: devices.selectedPeerId, disabled: true });
    pickers.push({
      id: 'execution-target-select', label: copy.device, options, selected: options.find(item => item.key === devices.selectedPeerId),
      choose: key => { perform(call => host.selectDevice(conversationId, key, call)); },
    });
  }
  const goalLabels = getGoalPanelLabels(copy.locale);
  const declarations = [...workflow?.composerActions ?? []];
  if (workflow?.goal && !declarations.some(item => item.handler === 'goal')) {
    declarations.push({ id: 'goal', kind: 'text', handler: 'goal', label: goalLabels.title });
  }
  for (const declaration of declarations) {
    const translations = (declaration as WorkflowComposerAction & {
      translations?: Record<string, Partial<Pick<WorkflowComposerAction, 'label' | 'description' | 'fieldLabel'>>>;
    }).translations;
    const translation = translations?.[copy.locale] ?? translations?.[copy.locale.split('-')[0]];
    const action = { ...declaration, ...translation };
    if (!host || (action.handler === 'goal' && !data?.goal)) continue;
    const goal = action.handler === 'goal';
    actions.push({
      id: `workflow-action-${action.id}`, label: goal && !translations ? goalLabels.title : action.label,
      description: action.description ?? (goal ? goalLabels.description : undefined), disabled: busy,
      run: () => {
        if (goal) {
          setEditing({ kind: 'goal' });
          return;
        }
        perform(async call => {
          const config = await hostAdapter.getAgentFrameworkConfig(conversationId, definitionId, call);
          call.signal.throwIfAborted();
          setEditing({ kind: 'input', action, value: config?.workflowInputs?.[action.id] ?? '' });
        }, labels.operationError, false);
      },
    });
  }
  const sendModes = useMemo(() => workflow?.sendModes?.map(mode => copy.mode(mode, workflow.workflowId)), [copy, workflow]);
  const mode = workflow && (workflow.defaultSendMode ?? resolveWorkflowSettings(workflow, undefined).defaultSendMode);
  return {
    toolbar: {
      primary: <WikiComposerControls pickers={pickers} disabled={busy} rings={data?.style === 'rings'} labels={labels} error={error} />,
      loading,
    },
    actions,
    sendModes,
    defaultSendMode: typeof mode === 'string' && sendModes?.some(item => item.id === mode) ? mode : undefined,
    dialogs: editing?.kind === 'goal'
      ? data?.goal && <GoalDialog client={data.goal} conversationId={conversationId} definitionId={definitionId} labels={goalLabels} onClose={close} />
      : editing && (
        <Dialog open fullWidth maxWidth='xs' onClose={saving ? undefined : close}>
          <DialogTitle>{editing.kind === 'parameters' ? `${copy.parameters} — ${selected?.label}` : editing.action.label}</DialogTitle>
          <DialogContent>
            {error && <Alert severity='error'>{error}</Alert>}
            {editing.kind === 'parameters'
              ? (
                <ModelParameterFields
                  model={selected?.model}
                  provider={selected?.provider}
                  value={editing.value}
                  disabled={busy}
                  labels={{ ...copy, unavailable: labels.noOptions }}
                  reasoningEffortLabels={effortLabels}
                  onChange={value => { setEditing({ ...editing, value }); }}
                />
              )
              : (
                <TextField
                  autoFocus fullWidth multiline minRows={4} margin='dense' disabled={busy}
                  label={editing.action.fieldLabel ?? editing.action.label}
                  helperText={editing.action.description}
                  value={editing.value}
                  onChange={event => { setEditing({ ...editing, value: event.target.value }); }}
                />
              )}
          </DialogContent>
          <DialogActions>
            <Button disabled={saving} onClick={close}>{labels.cancel}</Button>
            <Button disabled={busy} onClick={() => {
              if (editing.kind === 'parameters' && config) selectModel({ ...config, parameters: editing.value });
              if (editing.kind === 'input' && host) perform(call => host.saveInput(conversationId, definitionId, editing.action.id, editing.value, call));
            }}>{copy.save}</Button>
          </DialogActions>
        </Dialog>
      ),
  };
}
