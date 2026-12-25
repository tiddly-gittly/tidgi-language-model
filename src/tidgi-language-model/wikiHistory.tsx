import AddCommentOutlined from '@mui/icons-material/AddCommentOutlined';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import DeleteForeverOutlined from '@mui/icons-material/DeleteForeverOutlined';
import History from '@mui/icons-material/History';
import Restore from '@mui/icons-material/Restore';
import { Alert, Box, Button, IconButton, List, ListItem, ListItemButton, ListItemText, Popover, TextField, Typography } from '@mui/material';
import type { AgentInstanceMetadata, ConversationListPage, GetConversationListPageOptions } from 'memeloop';
import { useEffect, useRef, useState } from 'react';
import { resolveWikiAgentId } from './agentDiscovery';
import { getWikiAgentHost, getWikiAgentObservables, type WikiAgentDesktopHost } from './hostEnvironment';
import { getWikiAgentLabels, resolveWikiAgentLocale } from './labels';
import { historyLabels } from './wikiHistoryLabels';

type HistoryService = Pick<NonNullable<WikiAgentDesktopHost['agentInstance']>, 'createAgent' | 'getAgentMetadata' | 'deleteAgent'> & {
  getAgentConversationListPage(localNodeId: string, options: GetConversationListPageOptions): Promise<ConversationListPage>;
  getAgents(page: number, pageSize: number, options?: { closed?: boolean; searchName?: string }): Promise<AgentInstanceMetadata[]>;
  restoreConversation(agentId: string): Promise<void>;
  purgeConversation?(agentId: string): Promise<void>;
};

export interface HistoryUpdates {
  subscribeToConversationListUpdates?(): { subscribe(listener: () => void): { unsubscribe(): void } };
}

function historyService() {
  const service = getWikiAgentHost()?.agentInstance as HistoryService | undefined;
  if (!service) throw new Error('agent_instance_unavailable');
  return service;
}

type Position = number | Pick<GetConversationListPageOptions, 'beforeCursor' | 'afterCursor' | 'expectedRevision'>;
interface HistoryPage {
  items: { id: string; title?: string; preview?: string }[];
  newer?: Position;
  older?: Position;
}

const limit = 20;

async function loadPage(trash: boolean, search: string, position: Position): Promise<HistoryPage> {
  const service = historyService();
  // The cursor API doesn't accept a title predicate. Desktop's name search
  // uses one-based offset pages and returns no count.
  if (search) {
    const number = typeof position === 'number' ? position : 1;
    const filter = { closed: trash, searchName: search };
    const matches = await service.getAgents(number, limit, filter);
    const hasOlder = matches.length === limit && (await service.getAgents(number * limit + 1, 1, filter)).length > 0;
    return {
      items: matches.map(({ id, name }) => ({ id, title: name })),
      older: hasOlder ? number + 1 : undefined,
      newer: number > 1 ? number - 1 : undefined,
    };
  }
  const identity = await getWikiAgentHost()?.deviceNetwork?.getLocalIdentity();
  if (!identity) throw new Error('local_identity_unavailable');
  const options: GetConversationListPageOptions = { limit, maxBytes: 256 * 1024, query: { scope: trash ? 'trash' : 'active' } };
  let page = await service.getAgentConversationListPage(identity.peerId, typeof position === 'number' ? options : { ...options, ...position });
  if (page.reset) page = await service.getAgentConversationListPage(identity.peerId, options);
  if (page.reset) throw new Error('conversation_directory_reset');
  return {
    items: page.items.map(item => ({ id: item.conversationId, title: item.title, preview: item.lastMessagePreview })),
    newer: page.hasMoreAfter && page.startCursor ? { afterCursor: page.startCursor, expectedRevision: page.revision } : undefined,
    older: page.hasMoreBefore && page.endCursor ? { beforeCursor: page.endCursor, expectedRevision: page.revision } : undefined,
  };
}

interface WikiHistoryProps {
  conversationId: string;
  onOpen: (conversationId: string) => void;
  language: string;
}

export function WikiHistory({ conversationId, onOpen, language }: WikiHistoryProps) {
  const labels = historyLabels[resolveWikiAgentLocale(language)];
  const common = getWikiAgentLabels(language);
  const canPurge = typeof (getWikiAgentHost()?.agentInstance as HistoryService | undefined)?.purgeConversation === 'function';
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [trash, setTrash] = useState(false);
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<Position>({});
  const [page, setPage] = useState<HistoryPage>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const updates = getWikiAgentObservables()?.agentInstance as HistoryUpdates | undefined;
    const subscription = updates?.subscribeToConversationListUpdates?.().subscribe(() => {
      setPosition({});
    });
    return () => subscription?.unsubscribe();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setPage(undefined);
    setFailed(false);
    const timer = setTimeout(() => {
      void loadPage(trash, search.trim(), position).then(result => {
        if (current) setPage(result);
      }).catch(() => {
        if (current) setFailed(true);
      });
    }, search.trim() ? 200 : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [open, position, search, trash]);

  function close() {
    setOpen(false);
    setSearch('');
    setTrash(false);
    setPosition({});
    setActionFailed(false);
  }

  function select(id: string) {
    close();
    onOpen(id);
  }

  function retry() {
    setPosition({});
  }

  async function change(id?: string, purgeTitle?: string) {
    if (purgeTitle !== undefined && (!trash || !window.confirm(`${labels.confirmPurge}\n${purgeTitle}`))) return;
    setBusy(true);
    setActionFailed(false);
    try {
      const service = historyService();
      if (id === undefined) {
        const current = await service.getAgentMetadata(conversationId);
        select((await service.createAgent(current?.agentDefId || 'memeloop:general-assistant')).id);
      } else {
        if (purgeTitle !== undefined) {
          if (!service.purgeConversation) throw new Error('conversation_purge_unavailable');
          await service.purgeConversation(id);
        } else if (trash) await service.restoreConversation(id);
        else await service.deleteAgent(id);
        setPosition({});
        if ((!trash || purgeTitle !== undefined) && id === conversationId) select(await resolveWikiAgentId(undefined, service));
      }
    } catch {
      setActionFailed(true);
      setOpen(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <IconButton size='small' title={labels.create} aria-label={labels.create} disabled={busy} onClick={() => void change()}>
        <AddCommentOutlined fontSize='small' />
      </IconButton>
      <IconButton
        ref={anchor}
        size='small'
        title={labels.history}
        aria-label={labels.history}
        aria-expanded={open}
        aria-haspopup='dialog'
        onClick={() => {
          setOpen(true);
        }}
      >
        <History fontSize='small' />
      </IconButton>
      <Popover open={open} anchorEl={anchor.current} onClose={close} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        <Box role='dialog' aria-label={trash ? labels.trash : labels.history} sx={{ p: 1.5, width: 'min(22rem, 85vw)', boxSizing: 'border-box' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <Typography variant='subtitle2'>{trash ? labels.trash : labels.history}</Typography>
            <Button
              size='small'
              disabled={busy}
              onClick={() => {
                setTrash(!trash);
                setPosition({});
                setActionFailed(false);
              }}
            >
              {trash ? labels.history : labels.trash}
            </Button>
          </Box>
          <TextField
            fullWidth
            size='small'
            type='search'
            label={labels.search}
            value={search}
            onChange={event => {
              setSearch(event.target.value);
              setPosition({});
            }}
          />
          {actionFailed && <Alert severity='error'>{common.operationError}</Alert>}
          {failed
            ? <Alert severity='error' action={<Button onClick={retry}>{common.retry}</Button>}>{common.genericError}</Alert>
            : !page
            ? <Typography role='status'>{common.loading}</Typography>
            : page.items.length === 0 && <Typography role='status'>{labels.empty}</Typography>}
          <List dense sx={{ maxHeight: '45vh', overflowY: 'auto' }}>
            {page?.items.map(({ id, title, preview }, index) => {
              const name = title || common.conversationNumber(index + 1);
              const action = `${trash ? labels.restore : labels.move}: ${name}`;
              return (
                <ListItem key={id} disablePadding>
                  <ListItemButton
                    disabled={trash || busy}
                    selected={conversationId === id}
                    aria-current={conversationId === id || undefined}
                    onClick={() => {
                      select(id);
                    }}
                    sx={{ minWidth: 0 }}
                  >
                    <ListItemText primary={name} secondary={preview} slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }} />
                  </ListItemButton>
                  <IconButton size='small' disabled={busy} title={action} aria-label={action} onClick={() => void change(id)}>
                    {trash ? <Restore fontSize='small' /> : <DeleteOutlined fontSize='small' />}
                  </IconButton>
                  {trash && canPurge && (
                    <IconButton
                      size='small'
                      disabled={busy}
                      title={`${labels.purge}: ${name}`}
                      aria-label={`${labels.purge}: ${name}`}
                      onClick={() => void change(id, name)}
                    >
                      <DeleteForeverOutlined fontSize='small' />
                    </IconButton>
                  )}
                </ListItem>
              );
            })}
          </List>
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Button
              size='small'
              disabled={busy || !page?.newer}
              onClick={() => {
                if (page?.newer) setPosition(page.newer);
              }}
            >
              {labels.newer}
            </Button>
            <Button
              size='small'
              disabled={busy || !page?.older}
              onClick={() => {
                if (page?.older) setPosition(page.older);
              }}
            >
              {labels.older}
            </Button>
          </Box>
        </Box>
      </Popover>
    </>
  );
}
