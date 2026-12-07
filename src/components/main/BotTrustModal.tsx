import {
  memo, useCallback, useEffect, useMemo, useState,
} from '../../lib/teact/teact';
import { getActions } from '../../global';

import type { ApiUser } from '../../api/types';

import { getUserFullName } from '../../global/helpers';
import renderText from '../common/helpers/renderText';

import useLang from '../../hooks/useLang';

import Checkbox from '../ui/Checkbox';
import ConfirmDialog from '../ui/ConfirmDialog';

export type OwnProps = {
  bot?: ApiUser;
  type?: 'game' | 'webApp' | 'botApp';
  shouldRequestWriteAccess?: boolean;
};

const BotTrustModal = ({ bot, type, shouldRequestWriteAccess }: OwnProps) => {
  const { cancelBotTrustRequest, markBotTrusted } = getActions();

  const [isWriteAllowed, setIsWriteAllowed] = useState(false);

  const lang = useLang();

  useEffect(() => {
    if (bot) setIsWriteAllowed(false);
  }, [bot]);

  const handleBotTrustAccept = useCallback(() => {
    markBotTrusted({ botId: bot!.id, isWriteAllowed: Boolean(shouldRequestWriteAccess) && isWriteAllowed });
  }, [markBotTrusted, isWriteAllowed, bot, shouldRequestWriteAccess]);

  const handleBotTrustDecline = useCallback(() => {
    cancelBotTrustRequest();
  }, []);

  const title = type === 'game' ? lang('Telegram') : lang('BotOpenPageTitle');
  const text = useMemo(() => (
    lang(type === 'game' ? 'BotPermissionGameAlert' : 'BotOpenPageMessage', { bot: getUserFullName(lang, bot) })
  ), [bot, type, lang]);

  return (
    <ConfirmDialog
      isOpen={Boolean(bot)}
      onClose={handleBotTrustDecline}
      title={title}
      confirmHandler={handleBotTrustAccept}
    >
      {renderText(text, ['simple_markdown'])}
      {shouldRequestWriteAccess && (
        <Checkbox
          className="dialog-checkbox"
          checked={isWriteAllowed}
          label={renderText(
            lang('WebAppAddToAttachmentAllowMessages', { user: bot?.firstName }),
            ['simple_markdown'],
          )}
          onCheck={setIsWriteAllowed}
        />
      )}
    </ConfirmDialog>
  );
};

export default memo(BotTrustModal);
