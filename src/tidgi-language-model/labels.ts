import type { ConversationTimelineMessageRole } from 'memeloop';

export interface WikiAgentLabels {
  relatedChats: string;
  conversationNumber: (number: number) => string;
  defaultConversation: string;
  conversationOpenFailed: string;
  agent: string;
  agentControls: string;
  selector: { open: string; close: string; clear: string };
  selectAgent: string;
  selectModel: string;
  noOptions: string;
  loadingOptions: string;
  controlsUnavailable: string;
  agentSwitchFailed: string;
  modelUpdateFailed: string;
  configErrorTitle: string;
  configErrorMessage: (code: string) => string;
  configure: string;
  hostUnavailable: string;
  settingsUnavailable: string;
  placeholder: string;
  loading: string;
  empty: string;
  genericError: string;
  operationError: string;
  composerInput: string;
  send: string;
  cancel: string;
  addFile: string;
  removeFile: (fileName: string) => string;
  removeTiddler: (workspaceName: string, tiddlerTitle: string) => string;
  timelineNavigation: string;
  compacted: (count: number) => string;
  backToLatest: string;
  continueConversation: string;
  actions: string;
  search: string;
  editTitle: string;
  seek: string;
  close: string;
  newMessages: (count: number) => string;
  retry: string;
  deleteTurn: string;
  copy: string;
  copyAll: string;
  user: string;
  attachment: string;
  attachmentLoadFailed: string;
  noDetails: string;
  loadDetails: string;
  reloadDetails: string;
  hideDetails: string;
  showDetails: string;
  detailTruncated: string;
  detailLoadFailed: string;
  exportFullMessage: string;
  reasoning: string;
  thinking: string;
  showReasoning: string;
  hideReasoning: string;
  loadMoreReasoning: string;
  reasoningLoadFailed: string;
  error: string;
  toolResult: string;
  toolCall: (toolName: string) => string;
  truncated: (originalCharacterCount: number) => string;
  answerPlaceholder: string;
  submit: string;
  confirmSelection: string;
  answered: string;
}

type SupportedLocale = 'en' | 'fr' | 'ja' | 'ru' | 'zh-Hans' | 'zh-Hant';

const labelsByLocale: Record<SupportedLocale, WikiAgentLabels> = {
  en: {
    relatedChats: 'Related conversations',
    conversationNumber: number => `Conversation ${number}`,
    defaultConversation: 'Default',
    conversationOpenFailed: 'The conversation could not be opened.',
    agent: 'Agent',
    agentControls: 'Agent controls',
    selector: { open: 'Open', close: 'Close', clear: 'Clear' },
    selectAgent: 'Agent',
    selectModel: 'Model',
    noOptions: 'No options available',
    loadingOptions: 'Loading options…',
    controlsUnavailable: 'Agent controls are temporarily unavailable.',
    agentSwitchFailed: 'The agent could not be switched.',
    modelUpdateFailed: 'The model could not be updated.',
    configErrorTitle: 'Agent configuration required',
    configErrorMessage: code => `Review the AI provider settings and try again. Error code: ${code}`,
    configure: 'Open AI settings',
    hostUnavailable: 'MemeLoop host services are not ready. Configure the Desktop app before using this Wiki view.',
    settingsUnavailable: 'Settings could not be opened. Start the Desktop host and try again.',
    placeholder: 'Message the agent, or drop tiddlers as attachments…',
    loading: 'Loading conversation…',
    empty: 'Start a conversation',
    genericError: 'The conversation could not be loaded.',
    operationError: 'The operation could not be completed.',
    composerInput: 'Message',
    send: 'Send message',
    cancel: 'Stop generating',
    addFile: 'Add file',
    removeFile: file => `Remove ${file}`,
    removeTiddler: (wiki, title) => `Remove ${wiki}: ${title}`,
    timelineNavigation: 'Conversation timeline',
    compacted: count => `${count} messages compacted`,
    backToLatest: 'Jump to latest',
    continueConversation: 'Continue generating',
    actions: 'Actions and attachments',
    search: 'Search actions and notes',
    editTitle: 'Edit title',
    seek: 'Seek in conversation',
    close: 'Close timeline',
    newMessages: count => `${count} new messages — jump to latest`,
    retry: 'Retry',
    deleteTurn: 'Delete turn',
    copy: 'Copy',
    copyAll: 'Copy all',
    user: 'User',
    attachment: 'Attachment',
    attachmentLoadFailed: 'Attachment preview could not be loaded.',
    noDetails: 'No details available.',
    loadDetails: 'Load details',
    reloadDetails: 'Reload details',
    hideDetails: 'Hide details',
    showDetails: 'Show details',
    detailTruncated: 'Only a bounded detail fragment is shown. Export the conversation for complete content.',
    detailLoadFailed: 'Details could not be loaded.',
    exportFullMessage: 'Export full message',
    reasoning: 'Reasoning',
    thinking: 'Thinking…',
    showReasoning: 'Show reasoning',
    hideReasoning: 'Hide reasoning',
    loadMoreReasoning: 'Load more reasoning',
    reasoningLoadFailed: 'Reasoning could not be loaded.',
    error: 'Error',
    toolResult: 'Tool result',
    toolCall: tool => `Tool call: ${tool}`,
    truncated: count => `Message shortened for display (${count} characters). Export the conversation or load details for the complete content.`,
    answerPlaceholder: 'Your answer…',
    submit: 'Submit',
    confirmSelection: 'Confirm selection',
    answered: 'Answered',
  },
  fr: {
    relatedChats: 'Conversations associées',
    conversationNumber: number => `Conversation ${number}`,
    defaultConversation: 'Par défaut',
    conversationOpenFailed: 'Impossible d’ouvrir la conversation.',
    agent: 'Agent',
    agentControls: 'Commandes de l’agent',
    selector: { open: 'Ouvrir', close: 'Fermer', clear: 'Effacer' },
    selectAgent: 'Agent',
    selectModel: 'Modèle',
    noOptions: 'Aucune option disponible',
    loadingOptions: 'Chargement des options…',
    controlsUnavailable: 'Les commandes de l’agent sont temporairement indisponibles.',
    agentSwitchFailed: 'Impossible de changer d’agent.',
    modelUpdateFailed: 'Impossible de mettre à jour le modèle.',
    configErrorTitle: 'Configuration de l’agent requise',
    configErrorMessage: code => `Vérifiez les paramètres du fournisseur IA puis réessayez. Code d’erreur : ${code}`,
    configure: 'Ouvrir les paramètres IA',
    hostUnavailable: 'Les services hôtes MemeLoop ne sont pas prêts. Configurez l’application Desktop avant d’utiliser cette vue Wiki.',
    settingsUnavailable: 'Impossible d’ouvrir les paramètres. Démarrez l’hôte Desktop puis réessayez.',
    placeholder: 'Écrivez à l’agent ou déposez des tiddlers en pièces jointes…',
    loading: 'Chargement de la conversation…',
    empty: 'Démarrer une conversation',
    genericError: 'Impossible de charger la conversation.',
    operationError: 'Impossible de terminer l’opération.',
    composerInput: 'Message',
    send: 'Envoyer le message',
    cancel: 'Arrêter la génération',
    addFile: 'Ajouter un fichier',
    removeFile: file => `Retirer ${file}`,
    removeTiddler: (wiki, title) => `Retirer ${wiki} : ${title}`,
    timelineNavigation: 'Chronologie de la conversation',
    compacted: count => `${count} messages compactés`,
    backToLatest: 'Aller au dernier message',
    continueConversation: 'Continuer la génération',
    actions: 'Actions et pièces jointes',
    search: 'Rechercher des actions et des notes',
    editTitle: 'Modifier le titre',
    seek: 'Parcourir la conversation',
    close: 'Fermer la chronologie',
    newMessages: count => `${count} nouveaux messages — aller aux plus récents`,
    retry: 'Réessayer',
    deleteTurn: 'Supprimer ce tour',
    copy: 'Copier',
    copyAll: 'Tout copier',
    user: 'Utilisateur',
    attachment: 'Pièce jointe',
    attachmentLoadFailed: 'Impossible de charger l’aperçu de la pièce jointe.',
    noDetails: 'Aucun détail disponible.',
    loadDetails: 'Charger les détails',
    reloadDetails: 'Recharger les détails',
    hideDetails: 'Masquer les détails',
    showDetails: 'Afficher les détails',
    detailTruncated: 'Seul un extrait limité est affiché. Exportez la conversation pour obtenir le contenu complet.',
    detailLoadFailed: 'Impossible de charger les détails.',
    exportFullMessage: 'Exporter le message complet',
    reasoning: 'Raisonnement',
    thinking: 'Réflexion…',
    showReasoning: 'Afficher le raisonnement',
    hideReasoning: 'Masquer le raisonnement',
    loadMoreReasoning: 'Charger davantage de raisonnement',
    reasoningLoadFailed: 'Impossible de charger le raisonnement.',
    error: 'Erreur',
    toolResult: 'Résultat de l’outil',
    toolCall: tool => `Appel d’outil : ${tool}`,
    truncated: count => `Message raccourci pour l’affichage (${count} caractères). Exportez la conversation ou chargez les détails pour voir le contenu complet.`,
    answerPlaceholder: 'Votre réponse…',
    submit: 'Envoyer',
    confirmSelection: 'Confirmer la sélection',
    answered: 'Répondu',
  },
  ja: {
    relatedChats: '関連する会話',
    conversationNumber: number => `会話 ${number}`,
    defaultConversation: '既定',
    conversationOpenFailed: '会話を開けませんでした。',
    agent: 'エージェント',
    agentControls: 'エージェント操作',
    selector: { open: '開く', close: '閉じる', clear: 'クリア' },
    selectAgent: 'エージェント',
    selectModel: 'モデル',
    noOptions: '選択肢がありません',
    loadingOptions: '選択肢を読み込み中…',
    controlsUnavailable: 'エージェント操作を一時的に利用できません。',
    agentSwitchFailed: 'エージェントを切り替えられませんでした。',
    modelUpdateFailed: 'モデルを更新できませんでした。',
    configErrorTitle: 'エージェントの設定が必要です',
    configErrorMessage: code => `AI プロバイダー設定を確認して再試行してください。エラーコード: ${code}`,
    configure: 'AI 設定を開く',
    hostUnavailable: 'MemeLoop ホストサービスの準備ができていません。この Wiki ビューを使う前に Desktop アプリを設定してください。',
    settingsUnavailable: '設定を開けませんでした。Desktop ホストを起動して再試行してください。',
    placeholder: 'メッセージを入力するか、Tiddler を添付としてドロップ…',
    loading: '会話を読み込み中…',
    empty: '会話を始める',
    genericError: '会話を読み込めませんでした。',
    operationError: '操作を完了できませんでした。',
    composerInput: 'メッセージ',
    send: 'メッセージを送信',
    cancel: '生成を停止',
    addFile: 'ファイルを追加',
    removeFile: file => `${file} を削除`,
    removeTiddler: (wiki, title) => `${wiki}: ${title} を削除`,
    timelineNavigation: '会話タイムライン',
    compacted: count => `${count} 件のメッセージを圧縮済み`,
    backToLatest: '最新へ移動',
    continueConversation: '生成を続ける',
    actions: '操作と添付ファイル',
    search: '操作とノートを検索',
    editTitle: 'タイトルを編集',
    seek: '会話内を移動',
    close: 'タイムラインを閉じる',
    newMessages: count => `新着メッセージ ${count} 件 — 最新へ移動`,
    retry: '再試行',
    deleteTurn: 'このターンを削除',
    copy: 'コピー',
    copyAll: 'すべてコピー',
    user: 'ユーザー',
    attachment: '添付ファイル',
    attachmentLoadFailed: '添付ファイルのプレビューを読み込めませんでした。',
    noDetails: '詳細はありません。',
    loadDetails: '詳細を読み込む',
    reloadDetails: '詳細を再読み込み',
    hideDetails: '詳細を隠す',
    showDetails: '詳細を表示',
    detailTruncated: '制限された詳細のみ表示しています。完全な内容は会話をエクスポートしてください。',
    detailLoadFailed: '詳細を読み込めませんでした。',
    exportFullMessage: '完全なメッセージをエクスポート',
    reasoning: '推論過程',
    thinking: '思考中…',
    showReasoning: '推論過程を表示',
    hideReasoning: '推論過程を隠す',
    loadMoreReasoning: '推論過程をさらに読み込む',
    reasoningLoadFailed: '推論過程を読み込めませんでした。',
    error: 'エラー',
    toolResult: 'ツールの結果',
    toolCall: tool => `ツール呼び出し: ${tool}`,
    truncated: count => `表示用にメッセージを短縮しました（${count} 文字）。完全な内容は会話をエクスポートするか詳細を読み込んでください。`,
    answerPlaceholder: '回答を入力…',
    submit: '送信',
    confirmSelection: '選択を確定',
    answered: '回答済み',
  },
  ru: {
    relatedChats: 'Связанные беседы',
    conversationNumber: number => `Беседа ${number}`,
    defaultConversation: 'По умолчанию',
    conversationOpenFailed: 'Не удалось открыть беседу.',
    agent: 'Агент',
    agentControls: 'Управление агентом',
    selector: { open: 'Открыть', close: 'Закрыть', clear: 'Очистить' },
    selectAgent: 'Агент',
    selectModel: 'Модель',
    noOptions: 'Нет доступных вариантов',
    loadingOptions: 'Загрузка вариантов…',
    controlsUnavailable: 'Управление агентом временно недоступно.',
    agentSwitchFailed: 'Не удалось переключить агента.',
    modelUpdateFailed: 'Не удалось обновить модель.',
    configErrorTitle: 'Требуется настройка агента',
    configErrorMessage: code => `Проверьте настройки поставщика ИИ и повторите попытку. Код ошибки: ${code}`,
    configure: 'Открыть настройки ИИ',
    hostUnavailable: 'Службы MemeLoop ещё не готовы. Настройте Desktop-приложение перед использованием этого Wiki-представления.',
    settingsUnavailable: 'Не удалось открыть настройки. Запустите Desktop-хост и повторите попытку.',
    placeholder: 'Напишите агенту или перетащите тиддлеры как вложения…',
    loading: 'Загрузка диалога…',
    empty: 'Начать диалог',
    genericError: 'Не удалось загрузить диалог.',
    operationError: 'Не удалось выполнить операцию.',
    composerInput: 'Сообщение',
    send: 'Отправить сообщение',
    cancel: 'Остановить генерацию',
    addFile: 'Добавить файл',
    removeFile: file => `Удалить ${file}`,
    removeTiddler: (wiki, title) => `Удалить ${wiki}: ${title}`,
    timelineNavigation: 'Хронология диалога',
    compacted: count => `Сжато сообщений: ${count}`,
    backToLatest: 'К последнему сообщению',
    continueConversation: 'Продолжить генерацию',
    actions: 'Действия и вложения',
    search: 'Поиск действий и заметок',
    editTitle: 'Изменить название',
    seek: 'Перейти в диалоге',
    close: 'Закрыть хронологию',
    newMessages: count => `Новых сообщений: ${count} — перейти к последним`,
    retry: 'Повторить',
    deleteTurn: 'Удалить ход',
    copy: 'Копировать',
    copyAll: 'Копировать всё',
    user: 'Пользователь',
    attachment: 'Вложение',
    attachmentLoadFailed: 'Не удалось загрузить предварительный просмотр вложения.',
    noDetails: 'Подробности недоступны.',
    loadDetails: 'Загрузить подробности',
    reloadDetails: 'Перезагрузить подробности',
    hideDetails: 'Скрыть подробности',
    showDetails: 'Показать подробности',
    detailTruncated: 'Показан только ограниченный фрагмент. Экспортируйте диалог, чтобы получить полное содержимое.',
    detailLoadFailed: 'Не удалось загрузить подробности.',
    exportFullMessage: 'Экспортировать сообщение полностью',
    reasoning: 'Рассуждение',
    thinking: 'Размышление…',
    showReasoning: 'Показать рассуждение',
    hideReasoning: 'Скрыть рассуждение',
    loadMoreReasoning: 'Загрузить ещё',
    reasoningLoadFailed: 'Не удалось загрузить рассуждение.',
    error: 'Ошибка',
    toolResult: 'Результат инструмента',
    toolCall: tool => `Вызов инструмента: ${tool}`,
    truncated: count => `Сообщение сокращено для отображения (${count} символов). Экспортируйте диалог или загрузите подробности для полного содержимого.`,
    answerPlaceholder: 'Ваш ответ…',
    submit: 'Отправить',
    confirmSelection: 'Подтвердить выбор',
    answered: 'Отвечено',
  },
  'zh-Hans': {
    relatedChats: '相关会话',
    conversationNumber: number => `会话 ${number}`,
    defaultConversation: '默认',
    conversationOpenFailed: '无法打开此会话。',
    agent: '智能体',
    agentControls: '智能体控制',
    selector: { open: '展开', close: '关闭', clear: '清除' },
    selectAgent: '智能体',
    selectModel: '模型',
    noOptions: '没有可用选项',
    loadingOptions: '正在加载选项…',
    controlsUnavailable: '智能体控制暂时不可用。',
    agentSwitchFailed: '无法切换智能体。',
    modelUpdateFailed: '无法更新模型。',
    configErrorTitle: '需要配置智能体',
    configErrorMessage: code => `请检查 AI 提供方设置后重试。错误代码：${code}`,
    configure: '打开 AI 设置',
    hostUnavailable: 'MemeLoop 宿主服务尚未就绪。请先在桌面应用中完成配置，再使用此 Wiki 视图。',
    settingsUnavailable: '无法打开设置。请启动桌面宿主后重试。',
    placeholder: '输入消息，或拖入条目作为附件…',
    loading: '正在加载对话…',
    empty: '开始一段对话',
    genericError: '无法加载对话。',
    operationError: '无法完成此操作。',
    composerInput: '消息',
    send: '发送消息',
    cancel: '停止生成',
    addFile: '添加文件',
    removeFile: file => `移除 ${file}`,
    removeTiddler: (wiki, title) => `移除 ${wiki}：${title}`,
    timelineNavigation: '对话时间轴',
    compacted: count => `已压缩 ${count} 条消息`,
    backToLatest: '回到最新消息',
    continueConversation: '继续生成',
    actions: '操作与附件',
    search: '搜索操作和条目',
    editTitle: '编辑标题',
    seek: '在对话中定位',
    close: '关闭时间轴',
    newMessages: count => `${count} 条新消息 — 跳到最新`,
    retry: '重试',
    deleteTurn: '删除此轮',
    copy: '复制',
    copyAll: '复制全部',
    user: '用户',
    attachment: '附件',
    attachmentLoadFailed: '无法加载附件预览。',
    noDetails: '没有可用详情。',
    loadDetails: '加载详情',
    reloadDetails: '重新加载详情',
    hideDetails: '隐藏详情',
    showDetails: '显示详情',
    detailTruncated: '这里只显示有界的详情片段。请导出对话以获取完整内容。',
    detailLoadFailed: '无法加载详情。',
    exportFullMessage: '导出完整消息',
    reasoning: '推理过程',
    thinking: '正在思考…',
    showReasoning: '展开推理过程',
    hideReasoning: '收起推理过程',
    loadMoreReasoning: '加载更多推理过程',
    reasoningLoadFailed: '无法加载推理过程。',
    error: '错误',
    toolResult: '工具结果',
    toolCall: tool => `工具调用：${tool}`,
    truncated: count => `消息过长，已缩短显示（原 ${count} 个字符）。请导出对话或加载详情来查看完整内容。`,
    answerPlaceholder: '输入回答…',
    submit: '提交',
    confirmSelection: '确认选择',
    answered: '已回答',
  },
  'zh-Hant': {
    relatedChats: '相關對話',
    conversationNumber: number => `對話 ${number}`,
    defaultConversation: '預設',
    conversationOpenFailed: '無法開啟此對話。',
    agent: '智慧體',
    agentControls: '智慧體控制',
    selector: { open: '展開', close: '關閉', clear: '清除' },
    selectAgent: '智慧體',
    selectModel: '模型',
    noOptions: '沒有可用選項',
    loadingOptions: '正在載入選項…',
    controlsUnavailable: '智慧體控制暫時無法使用。',
    agentSwitchFailed: '無法切換智慧體。',
    modelUpdateFailed: '無法更新模型。',
    configErrorTitle: '需要設定智慧體',
    configErrorMessage: code => `請檢查 AI 提供方設定後重試。錯誤代碼：${code}`,
    configure: '開啟 AI 設定',
    hostUnavailable: 'MemeLoop 宿主服務尚未就緒。請先在桌面應用程式完成設定，再使用此 Wiki 檢視。',
    settingsUnavailable: '無法開啟設定。請啟動桌面宿主後重試。',
    placeholder: '輸入訊息，或拖入條目作為附件…',
    loading: '正在載入對話…',
    empty: '開始一段對話',
    genericError: '無法載入對話。',
    operationError: '無法完成此操作。',
    composerInput: '訊息',
    send: '傳送訊息',
    cancel: '停止產生',
    addFile: '加入檔案',
    removeFile: file => `移除 ${file}`,
    removeTiddler: (wiki, title) => `移除 ${wiki}：${title}`,
    timelineNavigation: '對話時間軸',
    compacted: count => `已壓縮 ${count} 則訊息`,
    backToLatest: '回到最新訊息',
    continueConversation: '繼續生成',
    actions: '操作與附件',
    search: '搜尋操作與條目',
    editTitle: '編輯標題',
    seek: '在對話中定位',
    close: '關閉時間軸',
    newMessages: count => `${count} 則新訊息 — 跳到最新`,
    retry: '重試',
    deleteTurn: '刪除此輪',
    copy: '複製',
    copyAll: '全部複製',
    user: '使用者',
    attachment: '附件',
    attachmentLoadFailed: '無法載入附件預覽。',
    noDetails: '沒有可用詳情。',
    loadDetails: '載入詳情',
    reloadDetails: '重新載入詳情',
    hideDetails: '隱藏詳情',
    showDetails: '顯示詳情',
    detailTruncated: '這裡只顯示有界的詳情片段。請匯出對話以取得完整內容。',
    detailLoadFailed: '無法載入詳情。',
    exportFullMessage: '匯出完整訊息',
    reasoning: '推理過程',
    thinking: '正在思考…',
    showReasoning: '展開推理過程',
    hideReasoning: '收起推理過程',
    loadMoreReasoning: '載入更多推理過程',
    reasoningLoadFailed: '無法載入推理過程。',
    error: '錯誤',
    toolResult: '工具結果',
    toolCall: tool => `工具呼叫：${tool}`,
    truncated: count => `訊息過長，已縮短顯示（原 ${count} 個字元）。請匯出對話或載入詳情來查看完整內容。`,
    answerPlaceholder: '輸入回答…',
    submit: '提交',
    confirmSelection: '確認選擇',
    answered: '已回答',
  },
};

export function resolveWikiAgentLocale(language: string): SupportedLocale {
  const normalized = language.toLowerCase();
  if (normalized.includes('zh-hant') || normalized.includes('zh-tw') || normalized.includes('zh-hk')) return 'zh-Hant';
  if (normalized.includes('zh')) return 'zh-Hans';
  if (normalized.includes('ja')) return 'ja';
  if (normalized.includes('fr')) return 'fr';
  if (normalized.includes('ru')) return 'ru';
  return 'en';
}

export function getWikiAgentLabels(language: string): WikiAgentLabels {
  return labelsByLocale[resolveWikiAgentLocale(language)];
}

/** The shared rail already supplies a one-based message index. */
export function formatTimelineMessage(
  index: number,
  total: number,
  role: ConversationTimelineMessageRole,
  locale: SupportedLocale,
): string {
  const roleLabel = labelsByLocale[locale][role === 'user' ? 'user' : 'agent'];
  if (locale === 'zh-Hans') return `第 ${index} / ${total} 条消息 · ${roleLabel}`;
  if (locale === 'zh-Hant') return `第 ${index} / ${total} 則訊息 · ${roleLabel}`;
  if (locale === 'ja') return `${total} 件中 ${index} 番目のメッセージ · ${roleLabel}`;
  if (locale === 'fr') return `Message ${index} sur ${total} · ${roleLabel}`;
  if (locale === 'ru') return `Сообщение ${index} из ${total} · ${roleLabel}`;
  return `${roleLabel} message ${index} of ${total}`;
}

export const supportedWikiAgentLocales = Object.keys(labelsByLocale) as SupportedLocale[];
