import MoreVert from '@mui/icons-material/MoreVert';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import { Box, IconButton, Popover } from '@mui/material';
import { type ReactNode, useState } from 'react';
import { resolveWikiAgentLocale } from './labels';

const labels = {
  en: ['Conversation menu', 'Conversation settings'],
  fr: ['Menu de la conversation', 'Paramètres de la conversation'],
  ja: ['会話メニュー', '会話設定'],
  ru: ['Меню чата', 'Настройки чата'],
  'zh-Hans': ['会话菜单', '会话设置'],
  'zh-Hant': ['對話選單', '對話設定'],
};

function SlotPanel({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement>();
  return (
    <>
      <IconButton
        title={label}
        aria-label={label}
        aria-haspopup='dialog'
        aria-expanded={!!anchor}
        size='small'
        onClick={event => {
          setAnchor(event.currentTarget);
        }}
      >
        {icon}
      </IconButton>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        onClose={() => {
          setAnchor(undefined);
        }}
      >
        <Box role='dialog' aria-label={label} sx={{ p: 1.5, maxWidth: '85vw' }}>{children}</Box>
      </Popover>
    </>
  );
}

export function WikiSlotMenus({ menu, settings, language }: { menu: ReactNode; settings: ReactNode; language: string }) {
  const [menuLabel, settingsLabel] = labels[resolveWikiAgentLocale(language)];
  return (
    <>
      {menu && <SlotPanel label={menuLabel} icon={<MoreVert fontSize='small' />}>{menu}</SlotPanel>}
      {settings && <SlotPanel label={settingsLabel} icon={<SettingsOutlined fontSize='small' />}>{settings}</SlotPanel>}
    </>
  );
}
