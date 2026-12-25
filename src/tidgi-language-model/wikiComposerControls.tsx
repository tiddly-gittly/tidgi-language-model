import { ComposerSelector, SelectorRings } from '@memeloop/react-ui/agent';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import DevicesOutlined from '@mui/icons-material/DevicesOutlined';
import FolderOpenOutlined from '@mui/icons-material/FolderOpenOutlined';
import PsychologyOutlined from '@mui/icons-material/PsychologyOutlined';
import SmartToyOutlined from '@mui/icons-material/SmartToyOutlined';
import { Box, createFilterOptions } from '@mui/material';
import type { ReactNode, SyntheticEvent } from 'react';
import { WIKI_AGENT_HOST_LIMITS } from './hostAdapter';
import type { WikiAgentLabels } from './labels';

export interface PickerOption {
  key: string;
  label: string;
  detail?: string;
  search?: string;
  disabled?: boolean;
}

export interface Picker {
  id: string;
  label: string;
  options: readonly PickerOption[];
  selected?: PickerOption;
  choose: (key: string) => void;
}

const filterOptions = createFilterOptions<PickerOption>({
  limit: WIKI_AGENT_HOST_LIMITS.modelOptions,
  stringify: option => [option.label, option.detail, option.search].join(' '),
});
const icons: Record<string, ReactNode> = {
  'model-selector-button': <SmartToyOutlined />,
  'conversation-workspace-select': <FolderOpenOutlined />,
  'conversation-workflow-select': <AccountTreeOutlined />,
  'conversation-reasoning-effort': <PsychologyOutlined />,
};

// Android WebView can scroll to the old caret again when MUI restores the selected label.
function showLabelStart({ target }: SyntheticEvent) {
  if (target instanceof HTMLInputElement && target.matches('[role="combobox"]:not(:focus)') && target.scrollLeft) {
    target.scrollLeft = 0;
  }
}

export function WikiComposerControls({ pickers, rings, disabled, labels, error }: {
  pickers: Picker[];
  rings: boolean;
  disabled: boolean;
  labels: WikiAgentLabels;
  error?: ReactNode;
}) {
  const controls = pickers.map(picker => (
    <ComposerSelector<PickerOption>
      key={picker.id}
      testId={picker.id}
      icon={icons[picker.id] ?? <DevicesOutlined />}
      label={picker.label}
      labels={{ ...labels.selector, noOptions: labels.noOptions, loading: labels.loadingOptions }}
      options={picker.options}
      value={picker.selected ?? null}
      disabled={disabled}
      disableClearable
      filterOptions={filterOptions}
      slotProps={rings ? undefined : {
        popper: { className: 'memeloop-tw-picker-options' },
      }}
      getOptionLabel={item => item.label}
      getOptionKey={item => item.key}
      describeOption={item => [item.label, item.detail].filter(Boolean).join(' · ')}
      getOptionDisabled={item => !!item.disabled}
      onChoose={item => { if (item) picker.choose(item.key); }}
    />
  ));
  return (
    <Box
      role='group'
      aria-label={labels.agentControls}
      className={rings ? undefined : 'memeloop-tw-pickers'}
      onBlurCapture={showLabelStart}
      onScrollCapture={showLabelStart}
      sx={{ display: 'flex', flexWrap: 'wrap', minWidth: 0, flex: 1, gap: 0.5 }}
    >
      {rings ? <SelectorRings labels={{ selectorRings: labels.agentControls, close: labels.selector.close }} disabled={disabled}>{controls}</SelectorRings> : controls}
      {error && <span role='alert' className='memeloop-tw-chat__control-error'>{error}</span>}
    </Box>
  );
}
