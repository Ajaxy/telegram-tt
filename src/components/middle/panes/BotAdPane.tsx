import { memo, useEffect } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiSponsoredMessage } from '../../../api/types';
import type { MessageListType } from '../../../types';

import { selectBot, selectSponsoredMessage } from '../../../global/selectors';
import { renderTextWithEntities } from '../../common/helpers/renderTextWithEntities';

import useContextMenuHandlers from '../../../hooks/useContextMenuHandlers';
import useFrozenProps from '../../../hooks/useFrozenProps';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useHeaderPane, { type PaneState } from '../hooks/useHeaderPane';

import Avatar from '../../common/Avatar';
import BadgeButton from '../../common/BadgeButton';
import PeerColorWrapper from '../../common/PeerColorWrapper';
import SponsoredMessageContextMenuContainer from '../message/SponsoredContextMenuContainer';

import styles from './BotAdPane.module.scss';

type OwnProps = {
  chatId: string;
  messageListType: MessageListType;
  onPaneStateChange?: (state: PaneState) => void;
};

type StateProps = {
  isBot?: boolean;
  sponsoredMessage?: ApiSponsoredMessage;
};

const BotAdPane = ({
  chatId,
  isBot,
  messageListType,
  sponsoredMessage,
  onPaneStateChange,
}: OwnProps & StateProps) => {
  const {
    viewSponsored,
    openUrl,
    clickSponsored,
    openAboutAdsModal,
  } = getActions();

  const lang = useLang();

  const isOpen = Boolean(isBot && sponsoredMessage && messageListType === 'thread');

  const { sponsoredMessage: renderingSponsoredMessage } = useFrozenProps({ sponsoredMessage }, !isOpen);

  const { ref, shouldRender } = useHeaderPane({
    isOpen,
    withResizeObserver: true,
    measureKey: chatId,
    onStateChange: onPaneStateChange,
  });

  const {
    isContextMenuOpen, contextMenuAnchor,
    handleBeforeContextMenu, handleContextMenu,
    handleContextMenuClose, handleContextMenuHide,
  } = useContextMenuHandlers(ref, !shouldRender, true);

  const handleClick = useLastCallback(() => {
    if (!renderingSponsoredMessage) return;

    clickSponsored({ randomId: renderingSponsoredMessage.randomId });
    openUrl({ url: renderingSponsoredMessage.url, shouldSkipModal: true });
  });

  const handleAboutClick = useLastCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!renderingSponsoredMessage) return;
    const {
      randomId, additionalInfo, canReport, sponsorInfo,
    } = renderingSponsoredMessage;
    e.stopPropagation();
    openAboutAdsModal({
      randomId,
      additionalInfo,
      canReport,
      sponsorInfo,
    });
  });

  useEffect(() => {
    if (shouldRender && renderingSponsoredMessage) {
      viewSponsored({ randomId: renderingSponsoredMessage.randomId });
    }
  }, [shouldRender, renderingSponsoredMessage]);

  if (!shouldRender || !renderingSponsoredMessage) {
    return undefined;
  }

  const {
    randomId, canReport, additionalInfo, sponsorInfo,
  } = renderingSponsoredMessage;

  const {
    peerColor,
    content,
    photo,
    title,
  } = renderingSponsoredMessage;

  return (
    <>
      <div
        ref={ref}
        className={styles.root}
        onClick={handleClick}
        onMouseDown={handleBeforeContextMenu}
        onContextMenu={handleContextMenu}
      >
        <PeerColorWrapper
          peerColor={peerColor}
          noBar
          className={styles.content}
        >
          {photo && (
            <Avatar
              size="medium"
              photo={photo}
              className={styles.avatar}
            />
          )}
          <div className={styles.contentInner}>
            <span className={styles.info}>
              {lang('SponsoredMessageAd')}
              <BadgeButton className={styles.aboutAd} isNestedControl onClick={handleAboutClick}>
                {lang('SponsoredMessageAdWhatIsThis')}
              </BadgeButton>
            </span>
            <div className={styles.title}>{title}</div>
            {content.text && (
              <div className={styles.text}>
                {renderTextWithEntities({
                  text: content.text.text,
                  entities: content.text.entities,
                })}
              </div>
            )}
          </div>
        </PeerColorWrapper>
      </div>
      {contextMenuAnchor && (
        <SponsoredMessageContextMenuContainer
          isOpen={isContextMenuOpen}
          anchor={contextMenuAnchor}
          triggerRef={ref}
          randomId={randomId}
          additionalInfo={additionalInfo}
          canReport={canReport}
          sponsorInfo={sponsorInfo}
          onClose={handleContextMenuClose}
          onCloseAnimationEnd={handleContextMenuHide}
        />
      )}
    </>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId }): Complete<StateProps> => {
    const bot = selectBot(global, chatId);
    const sponsoredMessage = selectSponsoredMessage(global, chatId);
    return {
      isBot: Boolean(bot),
      sponsoredMessage,
    };
  },
)(BotAdPane));
