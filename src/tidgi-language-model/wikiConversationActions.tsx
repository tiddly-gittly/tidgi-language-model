import type { ComposerAction } from '@memeloop/react-ui/agent';
import { ConversationBindingDialog } from '@memeloop/react-ui/chat';
import EditOutlined from '@mui/icons-material/EditOutlined';
import LinkOutlined from '@mui/icons-material/LinkOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import DefaultPropsProvider from '@mui/material/DefaultPropsProvider';
import React, { useEffect, useState } from 'react';
import { createWikiConversationBindings } from './wikiConversationBindings';
import { WikiPromptDialog } from './wikiPromptDialog';
import { wikiPromptLabels } from './wikiPromptLabels';

interface WikiConversationOptions {
  conversationId: string;
  definitionId: string;
  language: string;
  refresh: () => void;
}

type OpenDialog = Pick<WikiConversationOptions, 'conversationId' | 'definitionId'> & (
  | { mode: 'edit' | 'preview'; draft: string }
  | { mode: 'bind'; port: ReturnType<typeof createWikiConversationBindings> }
);

export function useWikiConversationActions({
  conversationId, definitionId, language, refresh,
}: WikiConversationOptions): { actions: ComposerAction[]; dialogs: React.ReactNode } {
  const [dialog, setDialog] = useState<OpenDialog>();
  const copy = wikiPromptLabels(language);
  const scope = { conversationId, definitionId };
  const actions: ComposerAction[] = [
    {
      id: 'prompt-edit-action', label: copy.edit, icon: <EditOutlined />,
      run: draft => { setDialog({ ...scope, mode: 'edit', draft }); },
    },
    {
      id: 'prompt-preview-action', label: copy.preview, description: copy.description, icon: <VisibilityOutlined />,
      run: draft => { setDialog({ ...scope, mode: 'preview', draft }); },
    },
    {
      id: 'bind-conversation-entries', label: copy.bind, description: copy.bindDescription, icon: <LinkOutlined />,
      run: () => { setDialog({ ...scope, mode: 'bind', port: createWikiConversationBindings(conversationId, refresh) }); },
    },
  ];
  const close = () => { setDialog(undefined); };
  const inScope = dialog?.conversationId === conversationId && dialog.definitionId === definitionId;
  useEffect(() => {
    if (dialog && !inScope) setDialog(undefined);
  }, [dialog, inScope]);
  if (!inScope) return { actions, dialogs: null };
  const dialogs = dialog.mode === 'bind'
    ? (
      <DefaultPropsProvider value={{ MuiDialog: { className: 'memeloop-tw-binding' } }}>
        <ConversationBindingDialog
          open
          conversationId={conversationId}
          locale={copy.locale}
          labels={{ title: copy.bind, description: copy.bindDescription }}
          port={dialog.port}
          onClose={close}
        />
      </DefaultPropsProvider>
    )
    : <WikiPromptDialog {...scope} initialMode={dialog.mode} draft={dialog.draft} copy={copy} refresh={refresh} onClose={close} />;
  return { actions, dialogs };
}
