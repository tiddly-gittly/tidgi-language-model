import type { PromptExecutionInspectorLabels } from '@memeloop/react-ui/agent/prompts';
import type { PromptEditorLabels } from '@memeloop/react-ui/web';
import { getWikiAgentLabels, resolveWikiAgentLocale } from './labels';
import { composerCopy } from './wikiComposerLabels';

type Locale = ReturnType<typeof resolveWikiAgentLocale>;
type PromptCopy = {
  edit: string;
  preview: string;
  description: string;
  bind: string;
  bindDescription: string;
  cancel: string;
  close: string;
  savePreview: string;
  tree: string;
  flat: string;
  request: string;
  back: string;
  earlier: string;
  later: string;
  empty: string;
  tags: string;
  tagsHint: string;
  sections: string;
  item: string;
  expand: string;
  collapse: string;
  invalid: string;
  conflict: string;
  sources: [string, string, string, string, string, string];
};

const translations: Record<Locale, PromptCopy> = {
  en: {
    edit: 'Edit prompts', preview: 'Preview prompts', description: 'Includes your draft. Nothing is sent.',
    bind: 'Link to tiddlers', bindDescription: 'Open this chat from a tiddler.', cancel: 'Cancel', close: 'Close',
    savePreview: 'Save and preview', tree: 'Tree', flat: 'Flat', request: 'Model request', back: 'Back', earlier: 'Previous', later: 'Next',
    empty: 'No messages', tags: 'Tags', tagsHint: 'Press Enter to add a tag.', sections: 'Configuration sections', item: 'Item',
    expand: 'Expand', collapse: 'Collapse', invalid: 'Check the configuration values.', conflict: 'Settings changed. Reopen the editor before saving.',
    sources: ['System', 'Prompt', 'Compaction summary', 'Conversation', 'Draft', 'Tool'],
  },
  fr: {
    edit: 'Modifier les instructions', preview: 'Aperçu des instructions', description: 'Brouillon inclus, sans envoi.',
    bind: 'Lier à des fiches', bindDescription: 'Ouvrir cette discussion depuis une fiche.', cancel: 'Annuler', close: 'Fermer',
    savePreview: 'Enregistrer et voir', tree: 'Arbre', flat: 'Liste', request: 'Requête du modèle', back: 'Retour', earlier: 'Précédent', later: 'Suivant',
    empty: 'Aucun message', tags: 'Étiquettes', tagsHint: 'Appuyez sur Entrée pour ajouter une étiquette.', sections: 'Sections de configuration', item: 'Élément',
    expand: 'Développer', collapse: 'Réduire', invalid: 'Vérifiez les valeurs de configuration.', conflict: 'Paramètres modifiés. Rouvrez l’éditeur avant d’enregistrer.',
    sources: ['Système', 'Instruction', 'Résumé condensé', 'Conversation', 'Brouillon', 'Outil'],
  },
  ja: {
    edit: 'プロンプトを編集', preview: 'プロンプトのプレビュー', description: '送信せずに下書きも確認します。',
    bind: 'ティドラーにリンク', bindDescription: 'ティドラーからこの会話を開けます。', cancel: 'キャンセル', close: '閉じる',
    savePreview: '保存してプレビュー', tree: 'ツリー', flat: '一覧', request: 'モデルへのリクエスト', back: '戻る', earlier: '前へ', later: '次へ',
    empty: 'メッセージなし', tags: 'タグ', tagsHint: 'Enter キーでタグを追加します。', sections: '設定項目', item: '項目',
    expand: '展開', collapse: '折りたたむ', invalid: '設定値を確認してください。', conflict: '設定が変更されました。保存する前にエディターを開き直してください。',
    sources: ['システム', 'プロンプト', '圧縮された要約', '会話', '下書き', 'ツール'],
  },
  ru: {
    edit: 'Изменить инструкции', preview: 'Просмотр инструкций', description: 'С черновиком, без отправки.',
    bind: 'Связать с записями', bindDescription: 'Открывайте этот чат из записи.', cancel: 'Отмена', close: 'Закрыть',
    savePreview: 'Сохранить и просмотреть', tree: 'Дерево', flat: 'Список', request: 'Запрос к модели', back: 'Назад', earlier: 'Предыдущая', later: 'Следующая',
    empty: 'Нет сообщений', tags: 'Метки', tagsHint: 'Нажмите Enter, чтобы добавить метку.', sections: 'Разделы настроек', item: 'Элемент',
    expand: 'Развернуть', collapse: 'Свернуть', invalid: 'Проверьте значения настроек.', conflict: 'Настройки изменились. Откройте редактор заново перед сохранением.',
    sources: ['Система', 'Инструкция', 'Сжатая сводка', 'Беседа', 'Черновик', 'Инструмент'],
  },
  'zh-Hans': {
    edit: '编辑提示词', preview: '预览提示词', description: '包含当前草稿，不发送消息。',
    bind: '绑定条目', bindDescription: '从条目打开此会话。', cancel: '取消', close: '关闭',
    savePreview: '保存并预览', tree: '树形', flat: '平铺', request: '模型请求', back: '返回', earlier: '上一页', later: '下一页',
    empty: '暂无消息', tags: '标签', tagsHint: '按回车键添加标签。', sections: '配置分区', item: '项目',
    expand: '展开', collapse: '折叠', invalid: '请检查配置值。', conflict: '配置已更改，请重新打开编辑器后再保存。',
    sources: ['系统', '提示词', '压缩摘要', '会话', '草稿', '工具'],
  },
  'zh-Hant': {
    edit: '編輯提示詞', preview: '預覽提示詞', description: '包含目前草稿，不傳送訊息。',
    bind: '綁定條目', bindDescription: '從條目開啟此對話。', cancel: '取消', close: '關閉',
    savePreview: '儲存並預覽', tree: '樹狀', flat: '平鋪', request: '模型請求', back: '返回', earlier: '上一頁', later: '下一頁',
    empty: '暫無訊息', tags: '標籤', tagsHint: '按 Enter 鍵新增標籤。', sections: '設定區段', item: '項目',
    expand: '展開', collapse: '摺疊', invalid: '請檢查設定值。', conflict: '設定已變更，請重新開啟編輯器後再儲存。',
    sources: ['系統', '提示詞', '壓縮摘要', '對話', '草稿', '工具'],
  },
};

export function wikiPromptLabels(language: string) {
  const locale = resolveWikiAgentLocale(language);
  const labels = getWikiAgentLabels(locale);
  const copy = translations[locale];
  const { none, save } = composerCopy(locale);
  const [system, prompt, summary, conversation, draft, tool] = copy.sources;
  const inspector: PromptExecutionInspectorLabels = {
    tree: copy.tree, flat: copy.flat, request: copy.request, back: copy.back, earlier: copy.earlier, later: copy.later,
    loading: labels.loading, error: labels.operationError, empty: copy.empty, editSource: copy.edit,
    source: source => ({ system, prompt, 'context-compaction-summary': summary, 'conversation-message': conversation, 'preview-input': draft, tool })[source],
    role: role => ({ system, user: labels.user, assistant: labels.agent, tool }[role] ?? role),
  };
  const editor: PromptEditorLabels = {
    tagsPlaceholder: copy.tags, tagsHelperText: copy.tagsHint, noneOption: none, configurationSections: copy.sections,
    arrayItem: (title, index) => `${title || copy.item} ${index + 1}`, expandArrayItem: copy.expand, collapseArrayItem: copy.collapse,
  };
  return { ...copy, inspector, editor, save, labels, locale };
}
