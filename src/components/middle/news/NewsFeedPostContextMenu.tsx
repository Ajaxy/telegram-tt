import { memo, useRef } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { NewsFeedPageType } from '../../../global/types';
import type { IAnchorPosition } from '../../../types';

import { selectCanForwardMessages } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Menu from '../../ui/Menu';
import MenuItem from '../../ui/MenuItem';
import MenuSeparator from '../../ui/MenuSeparator';

import '../../middle/message/MessageContextMenu.scss';
import styles from './NewsFeedPostContextMenu.module.scss';

type OwnProps = {
  page: NewsFeedPageType;
  isOpen: boolean;
  anchor: IAnchorPosition;
  chatId: string;
  messageId: number;
  groupMessageIds?: number[];
  isTranslated?: boolean;
  isOriginalShown?: boolean;
  onToggleOriginal: NoneToVoidFunction;
  getTriggerElement: () => HTMLElement | undefined;
  onNotInterested?: (chatId: string, messageId: number, groupMessageIds?: number[]) => void;
  onHideChannel?: (chatId: string) => void;
  onClose: NoneToVoidFunction;
  onCloseAnimationEnd: NoneToVoidFunction;
};

type StateProps = {
  canForward: boolean;
};

const NewsFeedPostContextMenu = ({
  page,
  isOpen,
  anchor,
  chatId,
  messageId,
  groupMessageIds,
  isTranslated,
  isOriginalShown,
  canForward,
  getTriggerElement,
  onNotInterested,
  onHideChannel,
  onToggleOriginal,
  onClose,
  onCloseAnimationEnd,
}: OwnProps & StateProps) => {
  const {
    rateNewsFeedPost, focusMessage, openForwardMenu, copyMessageLink, reportNewsFeedEvent, toggleNewsChannelHidden,
  } = getActions();
  const lang = useLang();
  const menuRef = useRef<HTMLDivElement>();

  const getRootElement = useLastCallback(() => document.body);
  const getMenuElement = useLastCallback(() => menuRef.current);
  const getLayout = useLastCallback(() => ({ withPortal: true, shouldAvoidNegativePosition: true }));

  const handleRate = (isLike: boolean) => {
    if (!isLike && onNotInterested) {
      onNotInterested(chatId, messageId, groupMessageIds);
    } else {
      rateNewsFeedPost({
        chatId, messageId, isLike, groupMessageIds,
      });
    }
    onClose();
  };

  const handleQuickPreview = useLastCallback(() => {
    focusMessage({
      chatId, messageId, isQuickPreview: true, newsFeedPost: { page, messageId, groupMessageIds },
    });
    onClose();
  });

  const handleForward = useLastCallback(() => {
    openForwardMenu({ fromChatId: chatId, messageIds: groupMessageIds || [messageId] });
    onClose();
  });

  const handleToggleOriginal = useLastCallback(() => {
    onToggleOriginal();
    onClose();
  });

  const handleHideChannel = useLastCallback(() => {
    reportNewsFeedEvent({
      page, chatId, messageId, action: 'hide_channel',
    });
    if (onHideChannel) {
      onHideChannel(chatId);
    } else {
      toggleNewsChannelHidden({ chatId, isHidden: true });
    }
    onClose();
  });

  const handleCopyLink = useLastCallback(() => {
    copyMessageLink({ chatId, messageId, shouldIncludeGrouped: true });
    reportNewsFeedEvent({
      page, chatId, messageId, action: 'forward', kind: 'copy_link',
    });
    onClose();
  });

  return (
    <Menu
      ref={menuRef}
      isOpen={isOpen}
      anchor={anchor}
      getTriggerElement={getTriggerElement}
      getRootElement={getRootElement}
      getMenuElement={getMenuElement}
      getLayout={getLayout}
      className={buildClassName('MessageContextMenu', 'fluid', styles.root)}
      withPortal
      onClose={onClose}
      onCloseAnimationEnd={onCloseAnimationEnd}
    >
      {/* Channels the user added are not up for rating, as iOS offers none there */}
      {page !== 'added' && (
        <>
          <div className={styles.rate}>
            <button type="button" className={styles.rateButton} onClick={() => handleRate(true)}>
              <Icon name="thumb-up" className={styles.rateIcon} />
              {lang('NewsInteresting')}
            </button>
            <button type="button" className={styles.rateButton} onClick={() => handleRate(false)}>
              <Icon name="thumb-down" className={styles.rateIcon} />
              {lang('NewsNotInterested')}
            </button>
          </div>
          <MenuSeparator className={styles.separator} />
        </>
      )}
      <div className="MessageContextMenu_items">
        <MenuItem icon="eye-outline" onClick={handleQuickPreview}>{lang('QuickPreview')}</MenuItem>
        {isTranslated && (
          <MenuItem icon="language" onClick={handleToggleOriginal}>
            {lang(isOriginalShown ? 'AiMessageEditorTranslate' : 'ShowOriginalButton')}
          </MenuItem>
        )}
        {canForward && <MenuItem icon="forward" onClick={handleForward}>{lang('Forward')}</MenuItem>}
        <MenuItem icon="link" onClick={handleCopyLink}>{lang('CopyLink')}</MenuItem>
        {page !== 'added' && (
          <MenuItem icon="eye-crossed-outline" onClick={handleHideChannel}>{lang('NewsHideChannel')}</MenuItem>
        )}
      </div>
    </Menu>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId, messageId, groupMessageIds }): Complete<StateProps> => ({
    canForward: selectCanForwardMessages(global, chatId, groupMessageIds || [messageId]),
  }),
)(NewsFeedPostContextMenu));
