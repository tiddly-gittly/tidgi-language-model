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
import { type AgentModelConfig, type AgentModelParameters, resolveWorkflowSettings, type WorkflowComposerAction } from 'memeloop';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { WikiAgentHostAdapter } from './hostAdapter';
import type { WikiWorkflow } from './hostEnvironment';
import type { WikiAgentLabels } from './labels';
import { type Picker, type PickerOption, WikiComposerControls } from './wikiComposerControls';
import { composerCopy } from './wikiComposerLabels';
import { useWikiConversationActions } from './wikiConversationActions';
import { changeModel, projectModelOptions } from './wikiModelOptions';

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
  executionBlocked: boolean;
  workflowRecovery?: ReactNode;
  actions: ComposerAction[];
  dialogs: ReactNode;
  sendModes: WebMemeLoopChatAdapter['sendModes'];
  defaultSendMode: WebMemeLoopChatAdapter['defaultSendMode'];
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
  const [devices, workspace, model] = await Promise.all([
    read(host?.getDevices(conversationId, call)),
    read(host?.getWorkspace(conversationId, call)),
    read(hostAdapter.getModelConfig(conversationId, definitionId, call)),
  ]);
  signal.throwIfAborted();
  const local = devices?.local;
  const peerId = devices?.selectedPeerId !== local?.peerId ? devices?.selectedPeerId : undefined;
  const unavailable = peerId && !devices?.peers.some(item => item.peerId === peerId);
  const selectedWorkspace = workspace?.workspaces.find(item => item.id === workspace.selected);
  // A stale binding deliberately rejects capability inspection. Use the selector's
  // structured state to distinguish it from a transport or directory failure.
  const [accounts, catalog, directory, capabilities, workflows, wikiProviders, localWorkflow] = await Promise.all([
    peerId ? undefined : read(hostAdapter.listProviderAccounts(call)),
    read(hostAdapter.getProviderCatalog(call)),
    unavailable ? undefined : read(host?.getDirectory(conversationId, definitionId, peerId, call)),
    unavailable ? undefined : host?.getWorkflow(conversationId, peerId, call).then(value => ({ value }), (error: unknown) => ({ error })),
    peerId ? undefined : read(host?.getWorkflowChoices(conversationId, definitionId, selectedWorkspace, call)),
    selectedWorkspace && (!peerId || devices?.peers.some(item => item.peerId === peerId && item.paired))
      ? read(host?.getWikiProviders(conversationId, call))
      : undefined,
    peerId ? read(host?.hasLocalWorkflow(conversationId, definitionId)) : undefined,
  ]);
  signal.throwIfAborted();
  const blocked = !!workflows?.current.unavailable;
  const workflowUnknown = !peerId && !workflows && !!capabilities && 'error' in capabilities;
  if (!blocked && capabilities && 'error' in capabilities) {
    failed = true;
    hostAdapter.logError('MemeLoop Wiki workflow capabilities unavailable', capabilities.error);
  }
  const workflow: WikiWorkflow = !blocked && capabilities && 'value' in capabilities ? capabilities.value : {};
  const config = model && !model.ownerPeerId && local ? { ...model, ownerPeerId: local.peerId } : model;
  const models = projectModelOptions([
    ...(accounts ?? []).map(account => local ? { ...account, ownerPeerId: local.peerId, ownerDisplayName: local.deviceName } : account),
    ...directory ?? [],
  ], catalog, config, wikiProviders?.filter(provider => provider.workspaceId === selectedWorkspace?.id), local?.peerId);
  const goal = workflow.goal || workflow.composerActions?.some(item => item.handler === 'goal') ? host?.goalClient(peerId) : undefined;
  return { devices, workspace, models, config, workflows, workflow, goal, failed, localWorkflow, blocked, workflowUnknown };
}

type Editing = { kind: 'parameters'; value: AgentModelParameters } | { kind: 'input'; action: WorkflowComposerAction; value: string } | { kind: 'goal' };

export function useWikiComposer({ conversationId, definitionId, hostAdapter, disabled, language, labels }: WikiComposerOptions): WikiComposerResult {
  const host = hostAdapter.composer;
  const copy = useMemo(() => composerCopy(language), [language]);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadComposer>>>();
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rings, setRings] = useState(false);
  useEffect(() => host?.watchSelectorStyle(setRings), [host]);
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState<Editing>();
  const pending = useRef<AbortController>();
  const refresh = () => { setRevision(value => value + 1); };
  const conversation = useWikiConversationActions({ conversationId, definitionId, language, refresh });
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
      // A failed refresh is not proof that the user has approved or restored a binding.
      setData(previous => previous?.blocked && next.workflowUnknown && (!next.workspace || previous.workspace?.selected === next.workspace.selected)
        ? { ...next, blocked: true, workspace: next.workspace ?? previous.workspace, workflows: previous.workflows }
        : next);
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
      const option = models?.byKey.get(key);
      if (!option || option.disabled) return;
      const { wiki } = option;
      if (wiki && !wiki.authorized && host) {
        perform(async call => {
          if (await host.reviewWikiProvider(conversationId, wiki.providerId, call)) {
            await hostAdapter.selectModel(conversationId, changeModel(option, config), call);
          }
        }, labels.modelUpdateFailed);
      } else if (option !== selected) selectModel(changeModel(option, config));
    },
  }];
  const actions: ComposerAction[] = [];
  if (workflow?.workflowId && ((workflow.sendModes?.length ?? 0) > 1 || Object.keys(workflow.settings ?? {}).length)
    && devices?.selectedPeerId === devices?.local.peerId) {
    actions.push({
      id: 'wiki-workflow-settings', label: copy.workflowSettings, description: data?.workflows?.current.scriptName,
      run: () => { perform(() => hostAdapter.openSettings({ kind: 'runtime', section: 'agent' }), labels.operationError, false); },
    });
  }
  const activeProvider = selected?.wiki;
  if (host && activeProvider) {
    actions.push({
      id: 'wiki-provider-access', label: copy.providerAccess, description: activeProvider.name, disabled: busy,
      run: () => {
        perform(async call => {
          await host.reviewWikiProvider(conversationId, activeProvider.providerId, call);
        });
      },
    });
  }
  const fields = getModelParameterFields(selected?.model, selected?.provider);
  const effortLabels = getReasoningEffortLabels(copy.locale);
  if (config && !selected?.disabled && fields.length) {
    actions.push({
      id: 'conversation-model-parameters', label: copy.parameters, disabled: busy,
      run: () => { setEditing({ kind: 'parameters', value: { ...config.parameters } }); },
    });
    const effort = fields.find(field => field.key === 'reasoningEffort');
    if (rings && effort) {
      const options = [{ key: '', label: copy.defaultValue }, ...effort.options.map(key => ({ key, label: effortLabels[key] }))];
      pickers.push({
        id: 'conversation-reasoning-effort', label: copy.reasoningEffort, options,
        selected: options.find(item => item.key === (config.parameters?.reasoningEffort ?? '')),
        choose: key => { selectModel({ ...config, parameters: updateModelParameter(config.parameters ?? {}, effort, key) }); },
      });
    }
  }
  const workspace = data?.workspace;
  const workspaceId = workspace?.selected;
  useEffect(() => {
    if (workspaceId) return host?.watchWorkspace(workspaceId, refresh);
  }, [host, workspaceId]);
  if (host && workspace?.workspaces.length) {
    const options = [{ key: '', label: copy.none }, ...workspace.workspaces.map(item => ({ key: item.id, label: item.name }))];
    pickers.push({
      id: 'conversation-workspace-select', label: copy.workspace, options,
      selected: options.find(item => item.key === (workspace.selected ?? '')),
      choose: key => { perform(call => host.selectWorkspace(conversationId, key || null, call)); },
    });
  }
  const workflows = data?.workflows;
  let workflowRecovery: ReactNode;
  if (workflows) {
    const choose = (key: string) => { perform(call => workflows.switchTo(key, call)); };
    if (workflows.current.unavailable) {
      const { wiki, scriptName } = workflows.current;
      const replacement = wiki && workflows.choices.find(item => !item.unavailable && !item.current &&
        item.wiki?.workspaceId === wiki.workspaceId && item.wiki.title === wiki.title && item.wiki.plugin === wiki.plugin);
      const restore = workflows.choices.find(item => !item.unavailable && item.restoreBase);
      const previous = [scriptName || wiki?.title, wiki?.version].filter(Boolean).join(' · ');
      workflowRecovery = (
        <Alert severity='warning' data-testid='wiki-workflow-recovery'>
          {previous && <strong>{previous} — </strong>}
          {replacement ? copy.workflowChanged : copy.workflowMissing}
          <div>
            {replacement && (
              <Button type='button' disabled={busy} onClick={() => { choose(replacement.key); }}>
                {copy.reviewWorkflow} {replacement.wiki?.version}
              </Button>
            )}
            {restore && <Button type='button' disabled={busy} onClick={() => { choose(restore.key); }}>{copy.restoreWorkflow}</Button>}
          </div>
        </Alert>
      );
    }
    const options = workflows.choices.map(item => {
      if (item.unavailable) return { key: item.key, label: [item.scriptName || copy.chooseWorkflow, item.wiki?.version].filter(Boolean).join(' · '), disabled: true };
      if (item.wiki) return {
        key: item.key, label: [item.scriptName || item.wiki.title, item.wiki.version].filter(Boolean).join(' · '),
        detail: [item.wiki.plugin, item.wiki.description].filter(Boolean).join(' · '),
        search: item.wiki.title,
      };
      const script = item.builtinId === 'builtin:agent-tool-loop/default' ? copy.defaultWorkflow : item.scriptName;
      return { key: item.key, label: script ? `${script} · ${item.assistant}` : item.assistant };
    });
    pickers.push({
      id: 'conversation-workflow-select', label: copy.workflow, options, selected: options.find(item => item.key === workflows.current.key),
      choose,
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
        perform(
          async call => {
            const value = await hostAdapter.getWorkflowInput(conversationId, definitionId, action.id, call);
            call.signal.throwIfAborted();
            setEditing({ kind: 'input', action, value: value ?? '' });
          },
          labels.operationError,
          false,
        );
      },
    });
  }
  const sendModes = useMemo(() => workflow?.sendModes?.map(mode => copy.mode(mode, workflow.workflowId)), [copy, workflow]);
  const mode = workflow && (workflow.defaultSendMode ?? resolveWorkflowSettings(workflow, undefined).defaultSendMode);
  const controls = <WikiComposerControls pickers={pickers} disabled={busy} rings={rings} labels={labels} error={error} />;
  return {
    executionBlocked: !!data?.blocked || (!!host && !data && loading),
    workflowRecovery,
    toolbar: {
      primary: data?.localWorkflow ? <>{controls}<Alert severity='info'>{copy.localWorkflow}</Alert></> : controls,
      loading,
    },
    actions: [...conversation.actions, ...actions],
    sendModes,
    defaultSendMode: typeof mode === 'string' && sendModes?.some(item => item.id === mode) ? mode : undefined,
    dialogs: conversation.dialogs ?? (editing?.kind === 'goal'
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
      )),
  };
}
