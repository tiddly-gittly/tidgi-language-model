import type { MemeLoopMessageLabels } from '@memeloop/react-ui/chat';
import type { resolveWikiAgentLocale } from './labels';

interface InteractionLabels {
  back: string;
  branchFailed: string;
  working: string;
  open: string;
  uploadAvatar: string;
  generateAvatar: string;
  prompt: (title: string) => string;
  messages: Partial<MemeLoopMessageLabels>;
}

export const interactionLabels: Record<ReturnType<typeof resolveWikiAgentLocale>, InteractionLabels> = {
  en: {
    branchFailed: 'Could not resume the branch. Retry to check the original request.',
    back: 'Back to previous conversation', working: 'Working…', open: 'Open', uploadAvatar: 'Upload avatar', generateAvatar: 'Generate avatar',
    prompt: title => `Generate an avatar for “${title}” and set it as this conversation’s avatar. Style: `,
    messages: {}, // Shared UI defaults are English.
  },
  'zh-Hans': {
    branchFailed: '无法恢复分支。重试将核对原请求。',
    back: '返回上一会话', working: '正在处理…', open: '打开', uploadAvatar: '上传头像', generateAvatar: '生成头像',
    prompt: title => `请为「${title}」生成头像，并设为本会话的头像。风格偏好：`,
    messages: {
      editing: {
        edit: '编辑消息', input: '消息内容', send: '发送到新分支', discard: '放弃修改', saveDraft: '保存草稿', reloadDraft: '重新加载草稿',
        conflict: '草稿已更改，请重新加载。', previousBranch: '上一分支', nextBranch: '下一分支',
      },
      workSteps: n => `${n} 个工作步骤`, toolSteps: n => `${n} 次工具调用`, toolInput: '工具输入', toolOutput: '工具输出',
      loadMoreDetails: '加载更多详情', viewParentCall: '查看上级调用', toolScript: '工具脚本',
      directToolCalls: n => `${n} 次直接调用`, loadedToolCalls: n => `已加载 ${n} 次调用`,
      toolHistoryWindow: '仅显示已加载的调用', toolHistoryFailed: '加载工具调用历史失败',
    },
  },
  'zh-Hant': {
    branchFailed: '無法恢復分支。重試將核對原請求。',
    back: '返回上一對話', working: '正在處理…', open: '開啟', uploadAvatar: '上傳頭像', generateAvatar: '產生頭像',
    prompt: title => `請為「${title}」產生頭像，並設為本對話的頭像。風格偏好：`,
    messages: {
      editing: {
        edit: '編輯訊息', input: '訊息內容', send: '傳送到新分支', discard: '放棄修改', saveDraft: '儲存草稿', reloadDraft: '重新載入草稿',
        conflict: '草稿已變更，請重新載入。', previousBranch: '上一分支', nextBranch: '下一分支',
      },
      workSteps: n => `${n} 個工作步驟`, toolSteps: n => `${n} 次工具呼叫`, toolInput: '工具輸入', toolOutput: '工具輸出',
      loadMoreDetails: '載入更多詳細資料', viewParentCall: '查看上層呼叫', toolScript: '工具指令碼',
      directToolCalls: n => `${n} 次直接呼叫`, loadedToolCalls: n => `已載入 ${n} 次呼叫`,
      toolHistoryWindow: '僅顯示已載入的呼叫', toolHistoryFailed: '載入工具呼叫歷程失敗',
    },
  },
  fr: {
    branchFailed: 'Reprise de la branche impossible. Réessayez pour vérifier la demande initiale.',
    back: 'Retour à la conversation précédente', working: 'En cours…', open: 'Ouvrir', uploadAvatar: 'Importer un avatar', generateAvatar: 'Générer un avatar',
    prompt: title => `Génère et applique un avatar à la conversation « ${title} ». Style : `,
    messages: {
      editing: {
        edit: 'Modifier le message', input: 'Message', send: 'Envoyer dans une branche', discard: 'Annuler', saveDraft: 'Enregistrer le brouillon',
        reloadDraft: 'Recharger le brouillon', conflict: 'Le brouillon a changé.', previousBranch: 'Branche précédente', nextBranch: 'Branche suivante',
      },
      workSteps: n => `Étapes : ${n}`, toolSteps: n => `Appels : ${n}`, toolInput: 'Entrée', toolOutput: 'Sortie', loadMoreDetails: 'Charger plus de détails',
      viewParentCall: 'Voir l’appel parent', toolScript: 'Script', directToolCalls: n => `Appels directs : ${n}`, loadedToolCalls: n => `Appels chargés : ${n}`,
      toolHistoryWindow: 'Appels chargés uniquement', toolHistoryFailed: 'Impossible de charger les appels',
    },
  },
  ja: {
    branchFailed: '分岐を再開できません。再試行で元のリクエストを確認します。',
    back: '前の会話に戻る', working: '処理中…', open: '開く', uploadAvatar: 'アバターをアップロード', generateAvatar: 'アバターを生成',
    prompt: title => `「${title}」のアバターを生成してこの会話に設定してください。スタイル：`,
    messages: {
      editing: {
        edit: 'メッセージを編集', input: 'メッセージ', send: '新しい分岐に送信', discard: '破棄', saveDraft: '下書きを保存', reloadDraft: '下書きを再読み込み',
        conflict: '下書きが変更されました。', previousBranch: '前の分岐', nextBranch: '次の分岐',
      },
      workSteps: n => `${n} ステップ`, toolSteps: n => `ツール呼び出し ${n} 件`, toolInput: 'ツール入力', toolOutput: 'ツール出力',
      loadMoreDetails: '詳細をさらに読み込む', viewParentCall: '親の呼び出しを表示', toolScript: 'ツールスクリプト',
      directToolCalls: n => `直接呼び出し ${n} 件`, loadedToolCalls: n => `${n} 件読み込み済み`,
      toolHistoryWindow: '読み込み済みの呼び出しのみ', toolHistoryFailed: '呼び出し履歴を読み込めません',
    },
  },
  ru: {
    branchFailed: 'Не удалось восстановить ветку. Повторите проверку исходного запроса.',
    back: 'К предыдущему чату', working: 'Выполняется…', open: 'Открыть', uploadAvatar: 'Загрузить аватар', generateAvatar: 'Создать аватар',
    prompt: title => `Создай аватар для чата «${title}» и установи его. Стиль: `,
    messages: {
      editing: {
        edit: 'Изменить сообщение', input: 'Сообщение', send: 'Отправить в новую ветку', discard: 'Отменить', saveDraft: 'Сохранить черновик',
        reloadDraft: 'Обновить черновик', conflict: 'Черновик изменился.', previousBranch: 'Предыдущая ветка', nextBranch: 'Следующая ветка',
      },
      workSteps: n => `Шагов: ${n}`, toolSteps: n => `Вызовов: ${n}`, toolInput: 'Ввод', toolOutput: 'Вывод', loadMoreDetails: 'Загрузить ещё',
      viewParentCall: 'Родительский вызов', toolScript: 'Сценарий', directToolCalls: n => `Прямых вызовов: ${n}`, loadedToolCalls: n => `Загружено: ${n}`,
      toolHistoryWindow: 'Только загруженные вызовы', toolHistoryFailed: 'Ошибка загрузки вызовов',
    },
  },
};
