import {
  AgentChatConfigError,
  type AgentChatErrorPresentation,
  AgentChatHeader,
  type AgentChatShellProps,
  AgentChatToolbar,
  AgentChatView,
  WikiAttachmentSelector,
} from '@memeloop/react-ui/agent';
import { MemeLoopComposer, type MemeLoopComposerProps } from '@memeloop/react-ui/chat';
import { createContext, type ReactNode, useContext, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Widget } from 'tiddlywiki';
import { attachScope } from './wikiSlots';

export const layoutConfig = '$:/config/AI/UI/Layout';
const layoutWidgets = '$:/plugins/linonetwo/tidgi-language-model/LayoutWidgets';
const regions = ['header', 'messages', 'composer'] as const;
type Targets = Record<typeof regions[number], HTMLDivElement>;

export function layoutTitle(parent: Widget) {
  return parent.getAttribute('layout', parent.wiki.getTiddlerText(layoutConfig, '')).trim();
}

export function makeTargets(): Targets {
  const targets = { header: document.createElement('div'), messages: document.createElement('div'), composer: document.createElement('div') };
  for (const name of regions) targets[name].className = `memeloop-layout-${name}`;
  return targets;
}

/** TW can replace its entire subtree on refresh. Move the same three portal
 * containers, never the React-owned children or their session/draft state. */
export function mountLayout(parent: Widget, title: string, conversationId: string, container: HTMLElement, targets: Targets) {
  const { wiki } = parent;
  const scope = parent.makeChildWidget({ type: 'widget' });
  scope.setVariable('conversationId', conversationId);
  scope.setVariable('memeloop-layout-scope', 'yes');
  const transclusion = wiki.makeTranscludeWidget(title, {
    parentWidget: scope,
    document,
    mode: 'block',
    importVariables: `${wiki.getTiddlerText('$:/core/config/GlobalImportFilter', '')} [[${layoutWidgets}]]`,
  });
  scope.children.push(transclusion);
  const detach = attachScope(parent, scope);
  const template = document.createElement('div');
  template.className = 'memeloop-layout-template';
  const fallback = document.createElement('div');
  container.append(template, fallback);
  function move(destination: HTMLElement, target: HTMLDivElement) {
    if (destination === target.parentNode) return;
    // A plain append reloads sandboxed message frames and loses input focus.
    if (target.isConnected && destination.isConnected && typeof destination.moveBefore === 'function') {
      destination.moveBefore(target, null);
    } else {
      destination.append(target);
    }
  }
  function place() {
    const mounts = regions.map(name => template.querySelectorAll<HTMLElement>(`[data-memeloop-region="${name}"]`));
    const valid = mounts.every(nodes => nodes.length === 1);
    template.style.display = valid ? '' : 'none';
    fallback.style.display = valid ? 'none' : '';
    for (const [index, name] of regions.entries()) {
      const destination = valid ? mounts[index][0] : fallback;
      move(destination, targets[name]);
    }
  }
  scope.refresh = changes => {
    const replacing = Object.hasOwn(changes, title) || Object.hasOwn(changes, layoutWidgets);
    if (replacing) {
      for (const name of regions) move(container, targets[name]);
    }
    const changed = scope.refreshChildren(changes);
    if (changed || replacing) place();
    return changed;
  };
  function cleanup(keepConnected = false) {
    for (const name of regions) {
      if (keepConnected) move(container, targets[name]);
      else targets[name].remove();
    }
    detach();
    template.remove();
    fallback.remove();
  }
  try {
    transclusion.render(template, null);
    place();
  } catch (error) {
    cleanup();
    throw error;
  }
  return cleanup;
}

const ComposerTarget = createContext<{ target: HTMLElement; footer?: ReactNode } | undefined>(undefined);

function PortalComposer(props: MemeLoopComposerProps) {
  const mount = useContext(ComposerTarget);
  return mount && createPortal(<><MemeLoopComposer {...props} />{mount.footer}</>, mount.target);
}

/** Custom layouts use the same view/runtime as AgentChatShell, with its public
 * header and composer overrides. No second controller, root or message reader. */
export function WikiLayout({ parent, title, conversationId, shell }: {
  parent: Widget;
  title: string;
  conversationId: string;
  shell: AgentChatShellProps;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [targets] = useState(makeTargets);
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => {
    const cleanup = mountLayout(parent, title, conversationId, container.current!, targets);
    setMounted(true);
    // On template switches the next layout effect reuses these nodes. On
    // unmount React removes the containing element together with the portals.
    return () => { cleanup(true); };
  }, [parent, title, conversationId, targets]);
  const {
    header, toolbar, footer, attachmentSelector, dialogs, renderMessageContent, onShellError, onErrorAction, resolveErrorPresentation,
    genericErrorPresentation, diagnosticLabel, ...view
  } = shell;
  function renderPresentation(presentation: AgentChatErrorPresentation) {
    return (
      <AgentChatConfigError
        {...presentation}
        diagnosticLabel={diagnosticLabel}
        onAction={onErrorAction && (() => onErrorAction(presentation))}
        onError={error => { onShellError?.(error, 'configure-error'); }}
      />
    );
  }
  const renderError = (error: Error) => renderPresentation(resolveErrorPresentation(error) ?? genericErrorPresentation);
  return (
    <>
      <div className='memeloop-layout' ref={container} />
      {mounted && createPortal(
        <ComposerTarget.Provider value={{ target: targets.composer, footer }}>
          <AgentChatView
            {...view}
            header={createPortal(<AgentChatHeader {...header} onError={error => { onShellError?.(error, 'rename-conversation'); }} />, targets.header)}
            composerComponent={PortalComposer}
            composerToolbar={toolbar && <AgentChatToolbar {...toolbar} />}
            renderAttachmentPicker={attachmentSelector && (controls => (
              <WikiAttachmentSelector {...attachmentSelector} {...controls} onSelect={controls.selectWikiTiddler} onError={onShellError} />
            ))}
            renderError={renderError}
            renderOperationError={renderError}
            renderMessageContent={(message, isUser, streaming) => {
              const error = resolveErrorPresentation(message);
              if (error || message.role === 'error') return renderPresentation(error ?? genericErrorPresentation);
              return renderMessageContent?.(message, isUser, streaming);
            }}
          />
          {dialogs}
        </ComposerTarget.Provider>,
        targets.messages,
      )}
    </>
  );
}
