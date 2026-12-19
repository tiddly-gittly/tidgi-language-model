import { type AgentChatErrorPresentation, AgentChatShell, useAgentSession, useAgentSessionChatAdapter } from '@memeloop/react-ui/agent';
import {
  ConversationTimelineWindowController,
  DEFAULT_RESIDENT_CONTENT_BYTE_LIMIT,
  DEFAULT_RESIDENT_MESSAGE_LIMIT,
  RenderedMessageContent,
  type WebMemeLoopChatAdapter,
  type WebSelectedAttachmentBatch,
} from '@memeloop/react-ui/chat';
import { type ConversationMessageListProjection, extractAgentRunError } from 'memeloop';
import { useCallback, useMemo, useState } from 'react';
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

export function BoundMemeLoopWikiChat({
  conversationId,
  hostAdapter,
  language,
  mode,
  onAgentChange,
  parentWidget,
  slots,
  timelineController,
}: Required<Pick<MemeLoopAgentChatProps, 'language' | 'mode'>> & Pick<MemeLoopAgentChatProps, 'parentWidget' | 'slots'> & {
  conversationId: string;
  hostAdapter: WikiAgentHostAdapter;
  onAgentChange: (agentId: string) => void;
  timelineController: ConversationTimelineWindowController;
}) {
  const { snapshot } = useAgentSession();
  const [attachments, setAttachments] = useState<AttachmentSelection>(EMPTY_ATTACHMENTS);
  const workspaceName = $tw.wiki.getTiddlerText('$:/info/tidgi/workspaceName', '') || $tw.wiki.getTiddlerText('$:/SiteTitle', 'Wiki');
  const locale = resolveWikiAgentLocale(language);
  const labels = getWikiAgentLabels(language);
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
  const composer = useWikiComposer({
    conversationId,
    definitionId: snapshot.agent?.agentDefId || 'memeloop:general-assistant',
    hostAdapter,
    disabled: baseAdapter.isRunning,
    language,
    labels,
  });
  const extensions = useMemo(() => wikiChatExtensions(parentWidget, slots, conversationId), [parentWidget, slots, conversationId]);
  const adapter = useMemo((): WebMemeLoopChatAdapter => ({
    ...baseAdapter,
    sendModes: composer.sendModes,
    defaultSendMode: composer.defaultSendMode,
    onOpenToolConversation: reference => { onAgentChange(reference.conversationId); },
    participants: {
      agent: { id: conversationId, conversationId, name: snapshot.agent?.name || labels.agent, avatarUrl: snapshot.agent?.avatarUrl },
      onOpen: participant => {
        if (participant.conversationId) onAgentChange(participant.conversationId);
      },
    },
    resolveAskQuestion: (questionId, answer) => resolveAskQuestion(conversationId, questionId, answer),
    residentContentByteLimit: DEFAULT_RESIDENT_CONTENT_BYTE_LIMIT,
    residentMessageLimit: DEFAULT_RESIDENT_MESSAGE_LIMIT,
  }), [baseAdapter, conversationId, composer.sendModes, composer.defaultSendMode, onAgentChange, labels.agent, snapshot.agent?.name, snapshot.agent?.avatarUrl]);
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
    <div className={`memeloop-tw-chat memeloop-tw-chat--${mode}`}>
      <AgentChatShell
        adapter={adapter}
        header={{
          navigation: <WikiHistory conversationId={conversationId} onOpen={onAgentChange} language={language} />,
          title: snapshot.agent?.name || labels.agent,
          editTitleLabel: labels.editTitle,
          onTitleChange: async name => {
            await getWikiAgentHost()?.agentInstance?.updateAgent(conversationId, { name });
          },
          actions: extensions.slot('ChatHeader'),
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
        disabled={!snapshot.agent || adapter.isRunning}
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
    </div>
  );
}
