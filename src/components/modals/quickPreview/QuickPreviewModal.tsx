import { memo, useEffect } from '@teact';
import { getActions, withGlobal } from '../../../global';

import type { TabState } from '../../../global/types';
import { MAIN_THREAD_ID } from '../../../api/types';

import { selectChatWallpaperSettings } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import captureEscKeyListener from '../../../util/captureEscKeyListener';

import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Wallpaper from '../../common/Wallpaper';
import MessageList from '../../middle/MessageList';
import RetroButton from '../../retro/RetroButton';
import RetroIcon from '../../retro/RetroIcon';
import Modal from '../../ui/Modal';
import QuickPreviewModalHeader from './QuickPreviewModalHeader';

import styles from './QuickPreviewModal.module.scss';

export type OwnProps = {
  modal: TabState['quickPreview'];
};

type StateProps = {
  // Only used to tell `MessageList` whether the default background is active
  customBackground?: string;
  backgroundColor?: string;
};

const QuickPreviewModal = ({
  modal,
  customBackground,
  backgroundColor,
}: OwnProps & StateProps) => {
  const { closeQuickPreview, openChat, openThread } = getActions();
  const lang = useLang();

  const chatId = modal?.chatId;
  const threadId = modal?.threadId;
  const isOpen = Boolean(chatId);

  const handleClose = useLastCallback(() => {
    closeQuickPreview();
  });

  const handleContentClick = useLastCallback(() => {
    if (chatId) {
      if (threadId) {
        openThread({ chatId, threadId, shouldReplaceHistory: true });
      } else {
        openChat({ id: chatId, shouldReplaceHistory: true });
      }
      closeQuickPreview();
    }
  });

  useEffect(() => isOpen ? captureEscKeyListener(handleClose) : undefined, [isOpen, handleClose]);

  useHistoryBack({
    isActive: isOpen,
    onBack: handleClose,
  });

  const { chatId: renderingChatId, threadId: renderingThreadId } = useCurrentOrPrev(modal, true) || {};

  if (!renderingChatId) {
    return undefined;
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      header={<QuickPreviewModalHeader chatId={renderingChatId} threadId={renderingThreadId} onClose={handleClose} />}
      className={buildClassName('QuickPreviewModal', styles.root)}
      contentClassName={styles.content}
    >
      <Wallpaper className={styles.column} isStatic onClick={handleContentClick}>
        <div className={styles.messagesLayout}>
          <MessageList
            chatId={renderingChatId}
            threadId={renderingThreadId || MAIN_THREAD_ID}
            type="thread"
            canPost={false}
            hasFooter={false}
            isReady
            withDefaultBg={Boolean(!customBackground && !backgroundColor)}
            isQuickPreview
          />
        </div>
      </Wallpaper>
      <div className={styles.footer}>
        <span className={styles.hint}>
          <RetroIcon name="eye" size={13} className={styles.hintIcon} />
          {lang('QuickPreviewHint')}
        </span>
        <kbd className={styles.kbd}>Esc</kbd>
        <span className={styles.closeHint}>{lang('Close')}</span>
        <span className={styles.separator} />
        <RetroButton variant="primary" size="small" icon="message-square" onClick={handleContentClick}>
          {lang('SavedOpenChat')}
        </RetroButton>
      </div>
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => {
  const { background: customBackground, backgroundColor } = selectChatWallpaperSettings(global) || {};

  return {
    customBackground,
    backgroundColor,
  };
})(QuickPreviewModal));
