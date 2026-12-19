import { useConversationPresentation } from '@memeloop/react-ui/chat';
import type { AgentSessionSnapshot } from 'memeloop';
import { useMemo } from 'react';
import type { WikiAgentHostAdapter } from './hostAdapter';
import { createSecureBrowserUuid, createWikiAgentInstanceClient } from './hostBindings';
import { getWikiAgentHost } from './hostEnvironment';
import { getWikiAgentLabels, resolveWikiAgentLocale } from './labels';
import { interactionLabels } from './wikiInteractionLabels';

interface AvatarService {
  uploadAgentAvatar?(conversationId: string, dataUrl: string): Promise<{ avatarUrl: string }>;
}

const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

function pickAvatar(signal: AbortSignal) {
  return new Promise<File | undefined>((resolve, reject) => {
    signal.throwIfAborted();
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = imageTypes.join(',');
    input.hidden = true;
    document.body.append(input);
    function cleanup() {
      signal.removeEventListener('abort', abort);
      input.remove();
    }
    function abort() {
      cleanup();
      reject(new DOMException('Avatar selection aborted', 'AbortError'));
    }
    signal.addEventListener('abort', abort, { once: true });
    input.onchange = input.oncancel = () => {
      cleanup();
      resolve(input.files?.[0]);
    };
    try {
      input.click();
    } catch (error) {
      cleanup();
      reject(error instanceof Error ? error : new Error('avatar_picker_failed'));
    }
  });
}

export async function avatarThumbnail(file: File, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!imageTypes.includes(file.type) || !file.size || file.size > 16 * 1024 * 1024) throw new Error('avatar_image_invalid');
  const image = await createImageBitmap(file);
  try {
    signal.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d');
    const side = Math.min(image.width, image.height);
    if (!context || !side) throw new Error('avatar_image_decode_failed');
    context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 128, 128);
    const data = canvas.toDataURL('image/png');
    if (!data.startsWith('data:image/png;base64,') || data.length > 512 * 1024) throw new Error('avatar_thumbnail_invalid');
    return data;
  } finally {
    image.close();
  }
}

export function useWikiParticipants(
  conversationId: string,
  { agent, messages }: AgentSessionSnapshot,
  language: string,
  hostAdapter: WikiAgentHostAdapter,
  openConversation: (id: string, messageId?: string, signal?: AbortSignal) => Promise<void>,
  onError: (error: unknown) => void,
) {
  const labels = getWikiAgentLabels(language);
  const text = interactionLabels[resolveWikiAgentLocale(language)];
  // The session already observes the current agent. The shared hook retains
  // only visible tool targets and message sources (up to 64 distinct IDs).
  const metadataClient = useMemo(createWikiAgentInstanceClient, []);
  const service = getWikiAgentHost()?.agentInstance as AvatarService | undefined;
  const uploadAvatar = useMemo(() => service?.uploadAgentAvatar && (async (id: string, signal: AbortSignal) => {
    const file = await pickAvatar(signal);
    if (!file) return;
    const data = await avatarThumbnail(file, signal);
    signal.throwIfAborted();
    await service.uploadAgentAvatar!(id, data);
    signal.throwIfAborted();
  }), [service]);
  const participantLabels = useMemo(() => ({
    user: labels.user,
    agent: labels.agent,
    uploadAvatar: text.uploadAvatar,
    generateAvatar: text.generateAvatar,
    openProfile: (name: string) => `${text.open}: ${name}`,
    avatarActions: (name: string) => `${labels.actions}: ${name}`,
  }), [labels, text]);
  const presentation = useConversationPresentation({
    conversationId, messages, metadataClient, openConversation, onError, uploadAvatar,
    title: agent?.name || labels.agent,
    shortName: agent?.shortName,
    avatarUrl: agent?.avatarUrl,
    userLabel: labels.user,
    labels: participantLabels,
    avatarPrompt: text.prompt,
    createId: createSecureBrowserUuid,
  });
  const participants = presentation.participants;
  if (participants) {
    presentation.participants = {
      ...participants,
      onOpen: async (participant, context) => {
        context.signal.throwIfAborted();
        if (participant.id === participants.user?.id) {
          const host = getWikiAgentHost();
          const test = await host?.context?.get('isTest');
          context.signal.throwIfAborted();
          await host?.deepLink?.openDeepLink(`${test ? 'tidgi-test' : 'tidgi'}://preferences/wiki`);
        } else if (participant.id === conversationId && !participant.messageId) {
          await hostAdapter.openConversation?.(conversationId);
        } else {
          await openConversation(participant.conversationId ?? participant.id, participant.messageId, context.signal);
        }
      },
    };
  }
  return presentation;
}
