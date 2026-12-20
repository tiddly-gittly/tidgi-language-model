import { type AgentChatErrorPresentation, AgentChatShell, type AgentChatShellProps, useAgentSession, useAgentSessionChatAdapter } from '@memeloop/react-ui/agent';
import {
  ConversationTimelineWindowController,
  DEFAULT_RESIDENT_CONTENT_BYTE_LIMIT,
  DEFAULT_RESIDENT_MESSAGE_LIMIT,
  RenderedMessageContent,
  type WebMemeLoopChatAdapter,
  type WebSelectedAttachmentBatch,
} from '@memeloop/react-ui/chat';
import ArrowBack from '@mui/icons-material/ArrowBack';
import { Alert, Box, Button, IconButton } from '@mui/material';
import { type ConversationMessageListProjection, extractAgentRunError } from 'memeloop';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type AttachmentSelection, clearAttachmentSelectionAtRevision, EMPTY_ATTACHMENTS, nextAttachmentSelection } from './attachmentSelection';
import type { MemeLoopAgentChatProps } from './chatTypes';
import { resolveTiddlyWikiDrop } from './dropPayload';
import type { WikiAgentHostAdapter } from './hostAdapter';
import { createFileAttachmentSource, createSecureBrowserUuid, resolveAskQuestion } from './hostBindings';
import { formatTimelineMessage, getWikiAgentLabels, resolveWikiAgentLocale } from './labels';
import { wikiAgentI18n } from './localization';
import { localizeAgentRunError } from './localizeAgentRunError';
import { useWikiComposer } from './selectors';
import { wikiChatExtensions } from './wikiSlots';
import { getWikiAgentHost } from './hostEnvironment';
import { wikiMessagePorts } from './wikiMessagePorts';
import { WikiHistory } from './wikiHistory';
import { layoutTitle, WikiLayout } from './wikiLayout';
import { WikiSlotMenus } from './wikiSlotsMenus';
import { useWikiBranchRecovery, useWikiEditing } from './wikiEditing';
import { interactionLabels } from './wikiInteractionLabels';
import { useWikiFocus, type useWikiNavigation } from './wikiNavigation';
import { useWikiParticipants } from './wikiParticipants';
import { useWikiRun } from './useWikiRun';

function rejectUnavailableWorkflow(): Promise<never> {
  return Promise.reject(new Error('wiki_workflow_unavailable'));
}

function ChatShell({ parent, conversationId, ...shell }: AgentChatShellProps & {
  parent: MemeLoopAgentChatProps['parentWidget'];
  conversationId: string;
}) {
  const title = parent && layoutTitle(parent);
  if (!parent || !title || !parent.wiki.getTiddler(title)) return <AgentChatShell {...shell} />;
  return <WikiLayout parent={parent} conversationId={conversationId} title={title} shell={shell} />;
}

export function BoundMemeLoopWikiChat({
  conversationId,
  hostAdapter,
  language,
  mode,
  navigation,
  onAgentChange,
  parentWidget,
  slots,
  timelineController,
}: Required<Pick<MemeLoopAgentChatProps, 'language' | 'mode'>> & Pick<MemeLoopAgentChatProps, 'parentWidget' | 'slots'> & {
  conversationId: string;
  hostAdapter: WikiAgentHostAdapter;
  navigation: ReturnType<typeof useWikiNavigation>;
  onAgentChange: (agentId: string) => void;
  timelineController: ConversationTimelineWindowController;
}) {
  const { controller, snapshot } = useAgentSession();
  const [attachments, setAttachments] = useState<AttachmentSelection>(EMPTY_ATTACHMENTS);
  const workspaceName = $tw.wiki.getTiddlerText('$:/info/tidgi/workspaceName', '') || $tw.wiki.getTiddlerText('$:/SiteTitle', 'Wiki');
  const locale = resolveWikiAgentLocale(language);
  const labels = getWikiAgentLabels(language);
  const interactions = interactionLabels[locale];
  const [navigationFailed, setNavigationFailed] = useState(false);
  const report = useCallback((error: unknown) => {
    hostAdapter.logError('MemeLoop Wiki conversation operation failed', error);
  }, [hostAdapter]);
  const navigationError = useCallback((error: unknown) => {
    report(error);
    setNavigationFailed(true);
  }, [report]);
  const { destination, follow, back } = navigation;
  const messageFocusRequest = useWikiFocus(controller, conversationId, destination, navigationError);
  const generation = useRef<number | null>(0);
  useEffect(() => {
    generation.current = 0;
    return () => { generation.current = null; };
  }, []);
  const open = useCallback(async (id: string, messageId?: string, signal?: AbortSignal) => {
    signal?.throwIfAborted();
    if (generation.current === null) return;
    const current = ++generation.current;
    setNavigationFailed(false);
    if (id !== conversationId) {
      try {
        const target = await getWikiAgentHost()?.agentInstance?.getAgentMetadata(id);
        if (current !== generation.current || signal?.aborted) return;
        if (target?.id !== id || target.closed) throw new Error('conversation_not_available');
      } catch (error) {
        if (current !== generation.current || signal?.aborted) return;
        setNavigationFailed(true);
        throw error;
      }
    }
    follow(conversationId, id, messageId);
  }, [conversationId, follow]);
  const presentation = useWikiParticipants(conversationId, snapshot, language, hostAdapter, open, report);
  const translator = useMemo(() => wikiAgentI18n.getFixedT(locale, 'agent'), [locale]);
  const adapterOptions = useMemo(() => ({
    ...wikiMessagePorts(getWikiAgentHost()?.agentInstance),
    conversationId,
    timelineController,
    createId: createSecureBrowserUuid,
    mapFile: createFileAttachmentSource,
    onError: (error: Error, operation: string) => {
      hostAdapter.logError(`MemeLoop Wiki chat operation failed: ${operation}`, error);
    },
  }), [conversationId, hostAdapter, timelineController]);
  const baseAdapter = useAgentSessionChatAdapter(adapterOptions);
  const branch = useWikiBranchRecovery(conversationId, open, report);
  const run = useWikiRun(conversationId, report);
  const isRunning = run.running || baseAdapter.isRunning || branch.state === 'running';
  const disabled = isRunning || branch.state === 'checking';
  const editing = useWikiEditing(conversationId, snapshot, baseAdapter.timeline, open, report);
  const composer = useWikiComposer({
    conversationId,
    definitionId: snapshot.agent?.agentDefId || 'memeloop:general-assistant',
    hostAdapter,
    disabled,
    language,
    labels,
  });
  const extensions = useMemo(() => wikiChatExtensions(parentWidget, slots, conversationId), [parentWidget, slots, conversationId]);
  // Do not pass this back into useWikiComposer: the picker is how the user recovers.
  const { executionBlocked } = composer;
  const adapter = useMemo((): WebMemeLoopChatAdapter => ({
    ...baseAdapter,
    ...presentation,
    isRunning,
    cancel: run.cancel ?? baseAdapter.cancel,
    canContinue: !disabled && !executionBlocked && baseAdapter.canContinue,
    ...(executionBlocked && {
      sendMessage: rejectUnavailableWorkflow,
      retryTurn: rejectUnavailableWorkflow,
      continueConversation: undefined,
    }),
    editing: executionBlocked && editing ? { ...editing, submit: rejectUnavailableWorkflow } : editing,
    messageFocusRequest,
    runningStatus: snapshot.agent?.status.progress || interactions.working,
    sendModes: composer.sendModes,
    defaultSendMode: composer.defaultSendMode,
    resolveAskQuestion: (questionId, answer) => resolveAskQuestion(conversationId, questionId, answer),
    residentContentByteLimit: DEFAULT_RESIDENT_CONTENT_BYTE_LIMIT,
    residentMessageLimit: DEFAULT_RESIDENT_MESSAGE_LIMIT,
  }), [baseAdapter, conversationId, composer.sendModes, composer.defaultSendMode, presentation, editing, messageFocusRequest, snapshot.agent?.status.progress, interactions, isRunning, run.cancel, disabled, executionBlocked]);
  const selectAttachments = useCallback((batch: WebSelectedAttachmentBatch) => {
    setAttachments(current => nextAttachmentSelection(current, batch));
  }, []);
  const clearAttachmentsForRevision = useMemo(() => {
    const sentRevision = attachments.revision;
    return () => {
      setAttachments(current => clearAttachmentSelectionAtRevision(current, sentRevision));
    };
  }, [attachments.revision]);
  const timestampFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
    [locale],
  );
  const formatTimestamp = useCallback((timestamp: number) => timestampFormatter.format(new Date(timestamp)), [timestampFormatter]);
  const resolveErrorPresentation = useCallback((value: Error | ConversationMessageListProjection): AgentChatErrorPresentation | null => {
    const runError = value instanceof Error ? extractAgentRunError(value) : extractAgentRunError(value.metadata?.agentRunError);
    if (!runError) return null;
    return {
      title: labels.configErrorTitle,
      message: localizeAgentRunError(runError, translator),
      diagnosticId: runError.diagnosticId,
      settingTarget: runError.settingTarget,
      ...(runError.settingTarget === undefined ? {} : { actionLabel: labels.configure, actionId: 'open-external-api-settings' }),
    };
  }, [labels.configErrorTitle, labels.configure, translator]);
  const renderHtml = useCallback((text: string, signal: AbortSignal) => {
    signal.throwIfAborted();
    return Promise.resolve($tw.wiki.renderText('text/html', 'text/vnd.tiddlywiki', text, { parentWidget }));
  }, [parentWidget]);

  return (
    <Box
      className={`memeloop-tw-chat memeloop-tw-chat--${mode}`}
      // The shared shell has no per-action visibility flag. Keep copy, delete, draft and branch navigation available.
      sx={executionBlocked ? { '& [data-testid="turn-action-retry"], & [data-testid="message-edit-send"]': { display: 'none' } } : undefined}
    >
      {navigationFailed && <Alert severity='error' onClose={() => { setNavigationFailed(false); }}>{labels.conversationOpenFailed}</Alert>}
      {composer.workflowRecovery}
      {branch.state === 'failed' && <Alert severity='error' action={<Button disabled={executionBlocked} onClick={branch.retry}>{labels.retry}</Button>}>{interactions.branchFailed}</Alert>}
      <ChatShell
        parent={parentWidget}
        conversationId={conversationId}
        adapter={adapter}
        header={{
          navigation: (
            <>
              {back && <IconButton size='small' title={interactions.back} aria-label={interactions.back} onClick={back}><ArrowBack fontSize='small' /></IconButton>}
              <WikiHistory conversationId={conversationId} onOpen={onAgentChange} language={language} />
            </>
          ),
          title: snapshot.agent?.name || labels.agent,
          editTitleLabel: labels.editTitle,
          onTitleChange: async name => {
            await getWikiAgentHost()?.agentInstance?.updateAgent(conversationId, { name });
          },
          actions: (
            <>
              {extensions.slot('ChatHeader')}
              <WikiSlotMenus language={language} menu={extensions.slot('ConversationMenu')} settings={extensions.slot('Settings')} />
            </>
          ),
        }}
        toolbar={{
          ...composer.toolbar,
          primary: <>{extensions.slot('ChatToolbar')}{composer.toolbar.primary}{extensions.slot('ComposerSelectors')}</>,
          loading: adapter.isLoading,
          status: snapshot.agent?.status.progress ? <span className='memeloop-tw-chat__status'>{snapshot.agent.status.progress}</span> : undefined,
        }}
        footer={extensions.slot('ComposerFooter')}
        empty={extensions.slot('ChatEmpty')}
        toolResultRenderers={extensions.toolResultRenderers}
        renderMessageContent={(message, isUser, streaming) =>
          extensions.decorate(message, (
            <RenderedMessageContent
              message={message}
              isUser={isUser}
              isStreaming={streaming}
              preferredFormat='wikitext'
              renderHtml={renderHtml}
              onInternalLink={title => parentWidget?.dispatchEvent({ type: 'tm-navigate', navigateTo: title })}
            />
          ), streaming)}
        attachmentSelector={{
          actions: [...composer.actions, ...extensions.actions],
          loadOptions: signal => {
            signal.throwIfAborted();
            return Promise.resolve($tw.wiki.filterTiddlers('[all[tiddlers]!is[system]!is[draft]]').map(tiddlerTitle => ({ id: tiddlerTitle, workspaceName, tiddlerTitle })));
          },
          labels: { addAttachment: labels.actions, addFile: labels.addFile, searchPlaceholder: labels.search, noOptions: labels.noOptions },
        }}
        dialogs={composer.dialogs}
        resolveErrorPresentation={resolveErrorPresentation}
        genericErrorPresentation={{ title: labels.configErrorTitle, message: labels.genericError }}
        onErrorAction={async presentation => {
          if (presentation.settingTarget) await hostAdapter.openSettings(presentation.settingTarget);
        }}
        onShellError={(error, operation) => {
          hostAdapter.logError(`MemeLoop Wiki shell operation failed: ${operation}`, error);
        }}
        selectedFile={attachments.file}
        selectedWikiTiddlers={attachments.wikiTiddlers}
        onAttachmentsSelect={selectAttachments}
        onClearFile={() => {
          setAttachments(current => nextAttachmentSelection(current, { wikiTiddlers: current.wikiTiddlers }));
        }}
        onClearAttachments={clearAttachmentsForRevision}
        onRemoveWikiTiddler={index => {
          setAttachments(current =>
            nextAttachmentSelection(current, {
              ...(current.file === undefined ? {} : { file: current.file }),
              wikiTiddlers: current.wikiTiddlers.filter((_, itemIndex) => itemIndex !== index),
            })
          );
        }}
        resolveDroppedWikiTiddlers={drop => resolveTiddlyWikiDrop(drop, workspaceName)}
        onWikiTiddlerClick={tiddler => {
          parentWidget?.dispatchEvent({ type: 'tm-navigate', navigateTo: tiddler.tiddlerTitle });
        }}
        disabled={!snapshot.agent || disabled || executionBlocked}
        placeholder={labels.placeholder}
        loadingMessage={labels.loading}
        emptyMessage={labels.empty}
        operationErrorMessage={labels.operationError}
        composerLabels={{
          input: labels.composerInput,
          send: labels.send,
          cancel: labels.cancel,
          continueConversation: labels.continueConversation,
          addFile: labels.addFile,
          removeFile: labels.removeFile,
          removeTiddler: labels.removeTiddler,
        }}
        timelineLabels={{
          navigation: labels.timelineNavigation,
          message: (index, total, role) => formatTimelineMessage(index, total, role, locale),
          compacted: labels.compacted,
          backToLatest: labels.backToLatest,
          seek: labels.seek,
          close: labels.close,
          newMessages: labels.newMessages,
        }}
        formatTimelineTimestamp={formatTimestamp}
        actionLabels={{ retry: labels.retry, deleteTurn: labels.deleteTurn, copy: labels.copy, copyAll: labels.copyAll, user: labels.user, agent: labels.agent }}
        messageLabels={{
          ...interactions.messages,
          attachmentAlt: labels.attachment,
          attachmentLoadFailed: labels.attachmentLoadFailed,
          noDetails: labels.noDetails,
          loadDetails: labels.loadDetails,
          reloadDetails: labels.reloadDetails,
          hideDetails: labels.hideDetails,
          showDetails: labels.showDetails,
          detailTruncated: labels.detailTruncated,
          detailLoadFailed: labels.detailLoadFailed,
          exportFullMessage: labels.exportFullMessage,
          reasoning: labels.reasoning,
          thinking: labels.thinking,
          showReasoning: labels.showReasoning,
          hideReasoning: labels.hideReasoning,
          loadMoreReasoning: labels.loadMoreReasoning,
          reasoningLoadFailed: labels.reasoningLoadFailed,
          error: labels.error,
          toolResult: labels.toolResult,
          toolCall: labels.toolCall,
          truncated: labels.truncated,
          askQuestion: { answerPlaceholder: labels.answerPlaceholder, submit: labels.submit, confirmSelection: labels.confirmSelection, answered: labels.answered },
        }}
      />
    </Box>
  );
}
