import type { resolveWikiAgentLocale } from './labels';

interface HistoryLabels {
  create: string;
  history: string;
  trash: string;
  move: string;
  restore: string;
  search: string;
  empty: string;
  newer: string;
  older: string;
}

export const historyLabels: Record<ReturnType<typeof resolveWikiAgentLocale>, HistoryLabels> = {
  en: {
    create: 'New chat',
    history: 'Chat history',
    trash: 'Trash',
    move: 'Move to trash',
    restore: 'Restore',
    search: 'Search by title',
    empty: 'No conversations found',
    newer: 'Newer',
    older: 'Older',
  },
  fr: {
    create: 'Nouvelle conversation',
    history: 'Historique',
    trash: 'Corbeille',
    move: 'Mettre à la corbeille',
    restore: 'Restaurer',
    search: 'Rechercher par titre',
    empty: 'Aucune conversation trouvée',
    newer: 'Plus récentes',
    older: 'Plus anciennes',
  },
  ja: {
    create: '新しいチャット',
    history: 'チャット履歴',
    trash: 'ゴミ箱',
    move: 'ゴミ箱に移動',
    restore: '復元',
    search: 'タイトルで検索',
    empty: 'チャットが見つかりません',
    newer: 'より新しいチャット',
    older: 'より古いチャット',
  },
  ru: {
    create: 'Новый чат',
    history: 'История чатов',
    trash: 'Корзина',
    move: 'В корзину',
    restore: 'Восстановить',
    search: 'Поиск по названию',
    empty: 'Чаты не найдены',
    newer: 'Новее',
    older: 'Старее',
  },
  'zh-Hans': {
    create: '新建会话',
    history: '会话历史',
    trash: '回收站',
    move: '移至回收站',
    restore: '恢复',
    search: '按标题搜索',
    empty: '未找到会话',
    newer: '较新',
    older: '较早',
  },
  'zh-Hant': {
    create: '新增對話',
    history: '對話記錄',
    trash: '資源回收筒',
    move: '移至資源回收筒',
    restore: '還原',
    search: '依標題搜尋',
    empty: '找不到對話',
    newer: '較新',
    older: '較早',
  },
};
