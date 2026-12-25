import { widget as Widget } from '$:/plugins/linonetwo/tw-react/widget.js';
import { AgentChatConfigError, AgentSessionProvider } from '@memeloop/react-ui/agent';
import { ConversationTimelineWindowController, DEFAULT_RESIDENT_CONTENT_BYTE_LIMIT, DEFAULT_RESIDENT_MESSAGE_LIMIT } from '@memeloop/react-ui/chat';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { AgentSessionController, type AgentSessionTarget } from 'memeloop';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { IChangedTiddlers } from 'tiddlywiki';
import { BoundMemeLoopWikiChat } from './boundChat';
import type { MemeLoopAgentChatProps } from './chatTypes';
import { createDesktopWikiAgentHostAdapter, type WikiAgentHostAdapter } from './hostAdapter';
import { createWikiAgentConversationClient, createWikiAgentInstanceClient, createWikiConversationTimelineClient } from './hostBindings';
import { getWikiAgentLabels } from './labels';
import { resolveWikiAgentColorScheme, resolveWikiAgentDirection } from './presentation';
import { readRelatedChats } from './relatedChats';
import { RelatedChats } from './relatedChatsView';
import { readSlots, slotsChanged } from './wikiSlots';
import { layoutConfig } from './wikiLayout';
import { useWikiNavigation } from './wikiNavigation';

function useWikiAgentTarget(
  requestedAgentId: string | undefined,
  controller: AgentSessionController,
  hostAdapter: WikiAgentHostAdapter,
) {
  const [target, setTarget] = useState<AgentSessionTarget>();
  const [discoveryFailed, setDiscoveryFailed] = useState(false);
  const generationReference = useRef(0);

  useEffect(() => {
    const generation = generationReference.current + 1;
    generationReference.current = generation;
    const abortController = new AbortController();
    setTarget(undefined);
    setDiscoveryFailed(false);
    controller.stop();
    void hostAdapter.resolveAgentTarget(requestedAgentId, { signal: abortController.signal }).then(async nextTarget => {
      if (generation !== generationReference.current || abortController.signal.aborted) return;
      await controller.start(nextTarget);
      if (generation === generationReference.current) setTarget(nextTarget);
    }).catch((error: unknown) => {
      if (generation !== generationReference.current || abortController.signal.aborted) return;
      controller.stop();
      setDiscoveryFailed(true);
      hostAdapter.logError('MemeLoop Wiki agent discovery failed', error);
    });
    return () => {
      generationReference.current += 1;
      abortController.abort();
      controller.stop();
    };
  }, [controller, hostAdapter, requestedAgentId]);

  return { target, discoveryFailed };
}

function HostUnavailable({ hostAdapter, labels, mode }: { hostAdapter: WikiAgentHostAdapter; labels: ReturnType<typeof getWikiAgentLabels>; mode: 'full' | 'sidebar' }) {
  const [actionFailed, setActionFailed] = useState(false);
  return (
    <div className={`memeloop-tw-chat memeloop-tw-chat--${mode} memeloop-tw-chat--loading`}>
      <AgentChatConfigError
        title={labels.configErrorTitle}
        message={actionFailed ? labels.settingsUnavailable : labels.hostUnavailable}
        actionLabel={labels.configure}
        actionId='open-external-api-settings'
        onAction={async () => {
          setActionFailed(false);
          try {
            await hostAdapter.openSettings();
          } catch (error) {
            setActionFailed(true);
            hostAdapter.logError('MemeLoop Wiki settings action failed', error);
          }
        }}
      />
    </div>
  );
}

function MemeLoopWikiChat({
  agentId,
  relatedChats = [],
  colorScheme = 'light',
  hostAdapter: injectedHostAdapter,
  language = navigator.language,
  mode = 'full',
  parentWidget,
  slots,
}: MemeLoopAgentChatProps) {
  const hostAdapter = useMemo(() => injectedHostAdapter ?? createDesktopWikiAgentHostAdapter(), [injectedHostAdapter]);
  const direction = resolveWikiAgentDirection(language);
  const theme = useMemo(
    () => createTheme({ palette: { mode: colorScheme }, direction, typography: { fontFamily: 'inherit' } }),
    [colorScheme, direction],
  );
  const labels = getWikiAgentLabels(language);
  const defaultAgentId = agentId || relatedChats[0];
  const navigation = useWikiNavigation(defaultAgentId);
  const controller = useMemo(() =>
    new AgentSessionController({
      agentInstanceClient: createWikiAgentInstanceClient(),
      conversationClient: createWikiAgentConversationClient(),
      maxResidentMessages: DEFAULT_RESIDENT_MESSAGE_LIMIT,
      maxResidentBytes: DEFAULT_RESIDENT_CONTENT_BYTE_LIMIT,
    }), []);
  const timelineController = useMemo(() => new ConversationTimelineWindowController(createWikiConversationTimelineClient()), []);
  const { target, discoveryFailed } = useWikiAgentTarget(navigation.destination.id, controller, hostAdapter);
  useEffect(() => () => {
    timelineController.dispose();
  }, [timelineController]);

  const content = !hostAdapter.isReady()
    ? <HostUnavailable hostAdapter={hostAdapter} labels={labels} mode={mode} />
    : !target
    ? (
      <div className={`memeloop-tw-chat memeloop-tw-chat--${mode} memeloop-tw-chat--loading`}>
        {discoveryFailed
          ? <AgentChatConfigError title={labels.configErrorTitle} message={labels.genericError} actionLabel={labels.configure} onAction={() => hostAdapter.openSettings()} />
          : labels.loading}
      </div>
    )
    : (
      <AgentSessionProvider controller={controller}>
        <BoundMemeLoopWikiChat
          key={target.conversationId}
          conversationId={target.conversationId}
          hostAdapter={hostAdapter}
          language={language}
          mode={mode}
          navigation={navigation}
          onAgentChange={navigation.select}
          parentWidget={parentWidget}
          slots={slots}
          timelineController={timelineController}
        />
      </AgentSessionProvider>
    );

  return (
    <ThemeProvider theme={theme}>
      <div className='memeloop-tw-host' data-color-scheme={colorScheme} data-testid={`memeloop-wiki-agent-${mode}`} dir={direction} lang={localeLanguageTag(language)}>
        <RelatedChats conversationIds={relatedChats} currentId={target?.conversationId ?? null} hostAdapter={hostAdapter} labels={labels} onOpen={navigation.select} />
        {content}
      </div>
    </ThemeProvider>
  );
}

function localeLanguageTag(language: string): string {
  return language.replace(/^\$:\/languages\//u, '') || 'en';
}

function wikiPresentationProps(): Pick<MemeLoopAgentChatProps, 'colorScheme' | 'language'> {
  const language = $tw.wiki.getTiddlerText('$:/language', '') || navigator.language;
  const paletteTitle = $tw.wiki.getTiddlerText('$:/palette', '$:/palettes/Vanilla');
  const palette = $tw.wiki.getTiddler(paletteTitle);
  return { language, colorScheme: resolveWikiAgentColorScheme(palette?.fields['color-scheme']) };
}

class MemeLoopAgentChatWidget extends Widget<MemeLoopAgentChatProps> {
  reactComponent = MemeLoopWikiChat;
  private slots = readSlots(this.wiki);
  render(parent: Element, nextSibling: Element | null) {
    // A layout that accidentally transcludes the chat tiddler must not
    // recursively start more sessions. Regions are supplied by the owner.
    if (this.getVariable('memeloop-layout-scope') === 'yes') return;
    super.render(parent, nextSibling);
  }
  removeChildDomNodes() {
    // The parent element observed by tw-react can outlive this widget (e.g.
    // inside a conditional list). Stop subscriptions when TW removes us.
    this.destroy();
    this.root = undefined;
    this.containerElement?.remove();
    this.containerElement = undefined;
    this.domNodes = [];
  }
  // tw-react calls execute() even on refreshSelf(). The base TW implementation
  // replaces children, orphaning the mounted layout and template scopes.
  execute() {
    // React owns child registration and removal.
  }
  private relatedTiddlerTitle = '';
  private currentRelatedTiddler(): string {
    return this.getAttribute('tiddler', this.getVariable('currentTiddler'));
  }
  getProps = (): MemeLoopAgentChatProps => ({
    agentId: this.getAttribute('agentId'),
    relatedChats: readRelatedChats($tw.wiki, this.relatedTiddlerTitle = this.currentRelatedTiddler()),
    mode: this.getAttribute('mode', 'full') === 'sidebar' ? 'sidebar' : 'full',
    parentWidget: this,
    slots: this.slots,
    ...wikiPresentationProps(),
  });

  refresh(changedTiddlers: IChangedTiddlers): boolean {
    const changedAttributes = this.computeAttributes();
    const currentTitle = this.currentRelatedTiddler();
    const relatedChanged = currentTitle !== this.relatedTiddlerTitle || Object.hasOwn(changedTiddlers, currentTitle);
    const paletteTitle = $tw.wiki.getTiddlerText('$:/palette', '$:/palettes/Vanilla');
    const presentationChanged = ['$:/language', '$:/palette', '$:/info/tidgi/workspaceName', '$:/SiteTitle', paletteTitle]
      .some(title => Object.hasOwn(changedTiddlers, title));
    const refreshSlots = slotsChanged($tw.wiki, this.slots, changedTiddlers);
    if (refreshSlots) this.slots = readSlots($tw.wiki);
    const refreshed = this.refreshChildren(changedTiddlers);
    const layout = this.getAttribute('layout', $tw.wiki.getTiddlerText(layoutConfig, ''));
    const layoutChanged = Object.hasOwn(changedTiddlers, layoutConfig) || !!layout && Object.hasOwn(changedTiddlers, layout.trim());
    if (!refreshSlots && !presentationChanged && !relatedChanged && !layoutChanged && Object.keys(changedAttributes).length === 0) return refreshed;
    this.refreshSelf();
    return true;
  }
}

/** Notes mount a chat only while an existing related conversation is expanded. */
function MemeLoopRelatedChats(props: MemeLoopAgentChatProps) {
  const { relatedChats = [], hostAdapter: injectedHostAdapter, language = navigator.language } = props;
  const [selected, setSelected] = useState<string>();
  const hostAdapter = useMemo(() => injectedHostAdapter ?? createDesktopWikiAgentHostAdapter(), [injectedHostAdapter]);
  const labels = getWikiAgentLabels(language);
  return (
    <>
      <RelatedChats conversationIds={relatedChats} currentId={selected ?? null} hostAdapter={hostAdapter} labels={labels} onOpen={id => { setSelected(id === selected ? undefined : id); }} />
      {selected && relatedChats.includes(selected) && <MemeLoopWikiChat {...props} hostAdapter={hostAdapter} relatedChats={[]} agentId={selected} />}
    </>
  );
}

class MemeLoopRelatedChatsWidget extends MemeLoopAgentChatWidget {
  reactComponent = MemeLoopRelatedChats;
}

const pluginExports = module.exports as Record<string, unknown>;
pluginExports.MemeLoopAgentChatWidget = MemeLoopAgentChatWidget;

pluginExports.MemeLoopRelatedChatsWidget = MemeLoopRelatedChatsWidget;
