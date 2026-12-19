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
  const [workspace, none, device, local, parameters, reasoningEffort, temperature, maxOutputTokens, defaultValue, save, ...modes] = copy[locale];
  return {
    locale, workspace, none, device, local, parameters, reasoningEffort, temperature, maxOutputTokens, defaultValue, save, workflow, defaultWorkflow, chooseWorkflow,
    mode(mode: WorkflowSendMode, workflowId?: string) {
      const index = ['supplement', 'queue', 'interrupt', 'compactFirst'].indexOf(mode.id);
      if (index === -1 || (workflowId ? workflowId !== 'builtin:agent-tool-loop/default' : mode.label !== copy.en[10 + index])) return mode;
      return { ...mode, label: modes[index] };
    },
  };
}
