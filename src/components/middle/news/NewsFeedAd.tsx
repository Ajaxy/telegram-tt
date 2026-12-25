import type { ElementRef } from '../../../lib/teact/teact';
import { memo, useRef } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiSponsoredMessage } from '../../../api/types';
import type { NewsFeedAdAnchor } from '../../../global/types';
import type { ObserveFn } from '../../../hooks/useIntersectionObserver';
import type { ThemeKey } from '../../../types';

import { getMessageContent } from '../../../global/helpers';
import { selectCanAutoPlayMedia, selectTheme } from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import renderText from '../../common/helpers/renderText';
import { renderTextWithEntities } from '../../common/helpers/renderTextWithEntities';

import useClickable from '../../../hooks/useClickable';
import useContextMenuHandlers from '../../../hooks/useContextMenuHandlers';
import { useFastClick } from '../../../hooks/useFastClick';
import { useIntersectionObserver, useOnIntersect } from '../../../hooks/useIntersectionObserver';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useEntranceAnimation from './hooks/useEntranceAnimation';

import Avatar from '../../common/Avatar';
import BadgeButton from '../../common/BadgeButton';
import Icon from '../../common/icons/Icon';
import Photo from '../../middle/message/Photo';
import SponsoredContextMenuContainer from '../../middle/message/SponsoredContextMenuContainer.async';
import Video from '../../middle/message/Video';
import {
  AVATAR_SIZE, buildVtnNames, EXPANDED_AVATAR_SIZE, INTERACTIVE_SELECTOR,
} from './NewsFeedPost';
import NewsFeedPostThumb from './NewsFeedPostThumb';

import styles from './NewsFeedPost.module.scss';

type OwnProps = {
  page: 'forYou' | 'added';
  ad: ApiSponsoredMessage;
  anchor: NewsFeedAdAnchor;
  isActive: boolean;
  isSeen?: boolean;
  containerRef: ElementRef<HTMLDivElement>;
  appearIndex?: number;
  withFadeIn?: boolean;
  observeIntersectionForMedia?: ObserveFn;
  isPeek?: boolean;
};

type StateProps = {
  isExpanded?: boolean;
  theme: ThemeKey;
  canAutoLoadMedia?: boolean;
  canAutoPlayMedia?: boolean;
};

const SEEN_THRESHOLD = 0.5;

const NewsFeedAd = ({
  page,
  ad,
  anchor,
  isActive,
  isSeen,
  containerRef,
  appearIndex,
  withFadeIn,
  observeIntersectionForMedia,
  isPeek,
  isExpanded,
  theme,
  canAutoLoadMedia,
  canAutoPlayMedia,
}: OwnProps & StateProps) => {
  const { markNewsFeedAdSeen, clickSponsored, openUrl } = getActions();
  const lang = useLang();
  const ref = useRef<HTMLDivElement>();
  const mediaRef = useRef<HTMLDivElement>();
  const entrance = useEntranceAnimation({ appearIndex, withFadeIn });

  const shouldObserveSeen = isActive && !isSeen;
  const { observe: observeSeen } = useIntersectionObserver({
    rootRef: containerRef,
    threshold: SEEN_THRESHOLD,
    isDisabled: !shouldObserveSeen,
  });
  useOnIntersect(ref, shouldObserveSeen ? observeSeen : undefined, ({ intersectionRatio }) => {
    if (intersectionRatio >= SEEN_THRESHOLD) markNewsFeedAdSeen({ page, randomId: ad.randomId, anchor });
  });

  const {
    isContextMenuOpen, contextMenuAnchor,
    handleBeforeContextMenu, handleContextMenu,
    handleContextMenuClose, handleContextMenuHide,
  } = useContextMenuHandlers(ref);

  const {
    handleClick: handleBadgeClick,
    handleMouseDown: handleBadgeMouseDown,
  } = useFastClick((e: React.MouseEvent) => {
    e.stopPropagation();
    handleContextMenu(e);
  });

  const handleClick = useLastCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (isContextMenuOpen || window.getSelection()?.toString()) return;

    const target = e.target as HTMLElement;
    const interactive = target.closest(INTERACTIVE_SELECTOR);
    if (interactive && interactive !== e.currentTarget) return;

    clickSponsored({ randomId: ad.randomId, isMedia: mediaRef.current?.contains(target) || undefined });
    openUrl({ url: ad.url, shouldSkipModal: true });
  });

  const clickableProps = useClickable(handleClick);

  const { photo, video, text } = getMessageContent(ad);
  // Chrome lowercases names in group animations, which `composeDisplayModeTransition` reads, so the mixed-case id is hex
  const vtnId = Array.from(ad.randomId, (char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  const hasMedia = Boolean(photo || video);

  function renderHeader() {
    return (
      <div className={buildClassName(styles.header, isExpanded && styles.headerExpanded)}>
        {!isExpanded && (
          <Avatar className={styles.avatar} photo={ad.photo} text={ad.title} size={AVATAR_SIZE} />
        )}
        <span className={styles.title} dir="auto">{renderText(ad.title)}</span>
        <BadgeButton
          className={styles.adBadge}
          isNestedControl
          onMouseDown={handleBadgeMouseDown}
          onClick={handleBadgeClick}
        >
          {lang('SponsoredMessageAd')}
          <Icon name="more" className="in-text-icon" />
        </BadgeButton>
      </div>
    );
  }

  function renderMedia() {
    if (photo) {
      return (
        <Photo
          photo={photo}
          theme={theme}
          canAutoLoad={canAutoLoadMedia}
          observeIntersection={observeIntersectionForMedia}
        />
      );
    }

    if (video) {
      return (
        <Video
          video={video}
          canAutoLoad={canAutoLoadMedia}
          canAutoPlay={canAutoPlayMedia}
          observeIntersectionForLoading={observeIntersectionForMedia}
          observeIntersectionForPlaying={observeIntersectionForMedia}
        />
      );
    }

    return undefined;
  }

  return (
    <div
      ref={ref}
      className={buildClassName(
        styles.post,
        isExpanded ? styles.postExpanded : styles.postCompact,
        isExpanded && styles.adExpanded,
        isPeek && styles.postPeek,
        entrance.className,
      )}
      style={!isPeek ? buildStyle(entrance.style, buildVtnNames(`ad-${vtnId}`)) : undefined}
      data-feed-ad-id={!isPeek ? ad.randomId : undefined}
      aria-label={[lang('SponsoredMessageAd'), ad.title, text?.text].filter(Boolean).join(', ')}
      {...clickableProps}
      onMouseDown={handleBeforeContextMenu}
      onContextMenu={handleContextMenu}
      onAnimationEnd={entrance.handleAnimationEnd}
    >
      {isExpanded && (
        <Avatar className={styles.avatar} photo={ad.photo} text={ad.title} size={EXPANDED_AVATAR_SIZE} />
      )}
      <div className={styles.content}>
        {renderHeader()}
        {text && (
          <div className={buildClassName(styles.text, isExpanded && styles.adTextExpanded)} dir="auto">
            {renderTextWithEntities({
              text: isExpanded ? text.text : text.text.replace(/\n/g, ' '),
              entities: text.entities,
              asPreview: !isExpanded,
              observeIntersectionForLoading: observeIntersectionForMedia,
              observeIntersectionForPlaying: observeIntersectionForMedia,
            })}
          </div>
        )}
        {isExpanded && hasMedia && (
          <div ref={mediaRef} className={styles.adMedia}>{renderMedia()}</div>
        )}
      </div>
      {!isExpanded && hasMedia && (
        <div ref={mediaRef} className={styles.thumbs}>
          <NewsFeedPostThumb media={ad} observeIntersection={observeIntersectionForMedia} />
        </div>
      )}
      {contextMenuAnchor && (
        <div className={styles.adMenu}>
          <SponsoredContextMenuContainer
            isOpen={isContextMenuOpen}
            anchor={contextMenuAnchor}
            triggerRef={ref}
            randomId={ad.randomId}
            canReport={ad.canReport}
            sponsorInfo={ad.sponsorInfo}
            additionalInfo={ad.additionalInfo}
            copyText={text?.text || undefined}
            isNews
            onClose={handleContextMenuClose}
            onCloseAnimationEnd={handleContextMenuHide}
          />
        </div>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { ad, isPeek }): Complete<StateProps> => ({
    isExpanded: isPeek || selectSharedSettings(global).isNewsFeedExpanded,
    theme: selectTheme(global),
    // An ad has no chat to take download settings from, and native clients always load its media
    canAutoLoadMedia: true,
    canAutoPlayMedia: selectCanAutoPlayMedia(global, ad),
  }),
)(NewsFeedAd));
