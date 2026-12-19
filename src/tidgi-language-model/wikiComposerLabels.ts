import type { WorkflowSendMode } from 'memeloop';
import { resolveWikiAgentLocale } from './labels';

const copy = {
  en: ['Workspace', 'None', 'Device', 'This device', 'Model parameters', 'Reasoning effort', 'Temperature', 'Max output tokens', 'Model default', 'Save',
    'Supplement this turn', 'Queue for next turn', 'Interrupt and send', 'Compact before sending'],
  fr: ['Espace de travail', 'Aucun', 'Appareil', 'Cet appareil', 'Paramètres du modèle', 'Effort de raisonnement', 'Température', 'Jetons de sortie max.', 'Par défaut', 'Enregistrer',
    'Compléter ce tour', 'Envoyer au prochain tour', 'Interrompre et envoyer', 'Compacter avant l’envoi'],
  ja: ['ワークスペース', 'なし', 'デバイス', 'このデバイス', 'モデルパラメータ', '推論レベル', '温度', '最大出力トークン数', 'モデルの既定値', '保存',
    'このターンに追加', '次のターンに送信', '中断して送信', '圧縮してから送信'],
  ru: ['Рабочая область', 'Нет', 'Устройство', 'Это устройство', 'Параметры модели', 'Глубина рассуждения', 'Температура', 'Макс. токенов ответа', 'По умолчанию', 'Сохранить',
    'Дополнить текущий ход', 'В очередь на следующий ход', 'Прервать и отправить', 'Сжать перед отправкой'],
  'zh-Hans': ['工作区', '无', '设备', '本机', '模型参数', '推理强度', '温度', '最大输出令牌数', '模型默认值', '保存',
    '补充到本轮', '排队到下一轮', '中断并发送', '压缩后发送'],
  'zh-Hant': ['工作區', '無', '裝置', '本機', '模型參數', '推理強度', '溫度', '最大輸出權杖數', '模型預設值', '儲存',
    '補充到本輪', '排隊到下一輪', '中斷並傳送', '壓縮後傳送'],
};

export function composerCopy(language: string) {
  const locale = resolveWikiAgentLocale(language);
  const [workflow, defaultWorkflow, chooseWorkflow] = {
    en: ['Workflow', 'Default', 'Select a workflow'], fr: ['Flux de travail', 'Par défaut', 'Choisir un flux de travail'],
    ja: ['ワークフロー', '既定', 'ワークフローを選択'], ru: ['Рабочий процесс', 'По умолчанию', 'Выберите рабочий процесс'],
    'zh-Hans': ['工作流', '默认', '请选择工作流'], 'zh-Hant': ['工作流程', '預設', '請選擇工作流程'],
  }[locale];
  const providerAccess = {
    en: 'Wiki provider access', fr: 'Accès au fournisseur du wiki', ja: 'Wiki プロバイダーの認証',
    ru: 'Доступ к поставщику вики', 'zh-Hans': '管理 Wiki 提供商授权', 'zh-Hant': '管理 Wiki 提供商授權',
  }[locale];
  const [workflowSettings, localWorkflow] = {
    en: ['Workflow settings', 'The selected Wiki workflow resumes when you run on this device.'],
    fr: ['Paramètres du flux', 'Le flux du wiki reprend lors de l’exécution sur cet appareil.'],
    ja: ['ワークフロー設定', 'この端末で実行すると、選択した Wiki ワークフローに戻ります。'],
    ru: ['Настройки процесса', 'При выполнении на этом устройстве снова используется процесс вики.'],
    'zh-Hans': ['工作流设置', '切回本机执行后，将继续使用选中的 Wiki 工作流。'],
    'zh-Hant': ['工作流程設定', '切回本機執行後，將繼續使用選定的 Wiki 工作流程。'],
  }[locale];
  const [workflowChanged, workflowMissing, reviewWorkflow, restoreWorkflow] = {
    en: ['This workflow changed. Review and approve the new version or restore the original workflow before sending.', 'This workflow is unavailable. Restore the original workflow or select another one before sending.', 'Review new version', 'Restore original workflow'],
    fr: ['Ce flux a changé. Vérifiez et approuvez la nouvelle version ou rétablissez le flux initial avant l’envoi.', 'Ce flux est indisponible. Rétablissez le flux initial ou sélectionnez-en un autre avant l’envoi.', 'Vérifier la nouvelle version', 'Rétablir le flux initial'],
    ja: ['ワークフローが変更されました。送信前に新しいバージョンを確認して承認するか、元のワークフローに戻してください。', 'このワークフローは利用できません。送信前に元に戻すか、別のワークフローを選択してください。', '新版を確認', '元のワークフローに戻す'],
    ru: ['Процесс изменился. Перед отправкой проверьте и одобрите новую версию или восстановите исходный процесс.', 'Процесс недоступен. Перед отправкой восстановите исходный процесс или выберите другой.', 'Проверить новую версию', 'Восстановить исходный процесс'],
    'zh-Hans': ['工作流已更新。发送前请审核并重新授权新版本，或还原原工作流。', '当前工作流不可用。发送前请还原原工作流或选择其他工作流。', '审核新版本', '还原原工作流'],
    'zh-Hant': ['工作流程已更新。傳送前請檢閱並重新授權新版本，或還原原本的工作流程。', '目前的工作流程無法使用。傳送前請還原原本的工作流程或選擇其他工作流程。', '檢閱新版本', '還原原本的工作流程'],
  }[locale];
  const [workspace, none, device, local, parameters, reasoningEffort, temperature, maxOutputTokens, defaultValue, save, ...modes] = copy[locale];
  return {
    workflowSettings, localWorkflow, workflowChanged, workflowMissing, reviewWorkflow, restoreWorkflow,
    locale, workspace, none, device, local, parameters, reasoningEffort, temperature, maxOutputTokens, defaultValue, save, workflow, defaultWorkflow, chooseWorkflow, providerAccess,
    mode(mode: WorkflowSendMode, workflowId?: string) {
      const index = ['supplement', 'queue', 'interrupt', 'compactFirst'].indexOf(mode.id);
      if (index === -1 || (workflowId ? workflowId !== 'builtin:agent-tool-loop/default' : mode.label !== copy.en[10 + index])) return mode;
      return { ...mode, label: modes[index] };
    },
  };
}
