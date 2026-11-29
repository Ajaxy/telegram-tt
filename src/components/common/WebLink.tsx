import type { TeactNode } from '../../lib/teact/teact';
import { memo, useMemo, useRef } from '../../lib/teact/teact';
import { withGlobal } from '../../global';

import type { ApiMessage, ApiWebPage } from '../../api/types';
import type { ObserveFn } from '../../hooks/useIntersectionObserver';
import type { MenuItemContextAction } from '../ui/ListItem';

import {
  getFirstLinkInMessage,
  getMessageTextWithFallback,
} from '../../global/helpers';
import { selectWebPageFromMessage } from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import { copyTextToClipboard } from '../../util/clipboard';
import { formatCompactTimestamp, secondsToDate } from '../../util/localization/dateFormat';
import trimText from '../../util/text/trimText';
import renderText from './helpers/renderText';

import useContextMenuHandlers from '../../hooks/useContextMenuHandlers';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';

import Link from '../ui/Link';
import Menu from '../ui/Menu';
import MenuItem from '../ui/MenuItem';
import MenuSeparator from '../ui/MenuSeparator';
import Media from './Media';
import MessagePreview from './MessagePreview';
import SafeLink from './SafeLink';

import './WebLink.scss';

const MAX_TEXT_LENGTH = 170; // symbols

type ApiWebPageWithFormatted =
  ApiWebPage
  & { formattedDescription?: TeactNode };

type OwnProps = {
  message: ApiMessage;
  senderTitle?: string;
  isProtected?: boolean;
  observeIntersection?: ObserveFn;
  contextActions?: MenuItemContextAction[];
  onMessageClick: (message: ApiMessage) => void;
};

type StateProps = {
  webPage?: ApiWebPage;
};

const WebLink = ({
  message, webPage, senderTitle, isProtected, observeIntersection, contextActions, onMessageClick,
}: OwnProps & StateProps) => {
  const ref = useRef<HTMLDivElement>();
  const menuRef = useRef<HTMLDivElement>();
  const lang = useLang();

  const handleMessageClick = useLastCallback(() => {
    onMessageClick(message);
  });

  const {
    isContextMenuOpen, contextMenuAnchor,
    handleBeforeContextMenu, handleContextMenu,
    handleContextMenuClose, handleContextMenuHide,
  } = useContextMenuHandlers(ref, !contextActions, true);

  const getTriggerElement = useLastCallback(() => ref.current);
  const getRootElement = useLastCallback(() => ref.current!.closest('.custom-scroll') || document.body);
  const getMenuElement = useLastCallback(() => menuRef.current);
  const getLayout = useLastCallback(() => ({ withPortal: true }));

  let linkData: ApiWebPageWithFormatted | undefined = webPage;

  if (!linkData) {
    const link = getFirstLinkInMessage(message);
    if (link) {
      const { url: linkUrl, domain } = link;

      linkData = {
        mediaType: 'webpage',
        webpageType: 'full',
        id: '',
        hash: 0,
        displayUrl: linkUrl,
        siteName: domain.replace(/^www./, ''),
        url: linkUrl.includes('://') ? linkUrl : linkUrl.includes('@') ? `mailto:${linkUrl}` : `http://${linkUrl}`,
        formattedDescription: getMessageTextWithFallback(lang, message)?.text !== linkUrl
          ? <MessagePreview message={message} limit={MAX_TEXT_LENGTH} />
          : undefined,
      } satisfies ApiWebPageWithFormatted;
    }
  }

  const fullLinkData = linkData?.webpageType === 'full' ? linkData : undefined;

  const { url } = linkData || {};

  const fallbackDescription = useMemo(() => {
    return getMessageTextWithFallback(lang, message)?.text !== url
      ? <MessagePreview message={message} limit={MAX_TEXT_LENGTH} />
      : undefined;
  }, [lang, message, url]);

  const {
    siteName,
    displayUrl,
    title,
    description,
    formattedDescription = fallbackDescription,
    photo,
    video,
  } = fullLinkData || {};

  const siteTitle = useMemo(() => {
    const text = title || siteName || displayUrl;
    if (text) return text;
    if (!url) return '';
    try {
      const parsedUrl = new URL(url);
      return parsedUrl.hostname;
    } catch (e) {
      return '';
    }
  }, [title, siteName, displayUrl, url]);

  const mergedContextActions = useMemo((): MenuItemContextAction[] | undefined => {
    if (!contextActions || !url) return undefined;

    return [
      {
        title: lang('CopyLink'),
        icon: 'copy',
        handler: () => copyTextToClipboard(url),
      },
      ...contextActions,
    ];
  }, [contextActions, lang, url]);

  if (!url) return undefined;

  const truncatedDescription = !senderTitle && description && trimText(description, MAX_TEXT_LENGTH);

  const className = buildClassName(
    'WebLink scroll-item',
    (!photo && !video) && 'without-media',
    contextMenuAnchor && 'has-menu-open',
  );

  const safeLinkContent = displayUrl || url.replace('mailto:', '');

  return (
    <div
      ref={ref}
      className={className}
      data-initial={siteTitle[0]}
      dir={lang.isRtl ? 'rtl' : undefined}
      onMouseDown={handleBeforeContextMenu}
      onContextMenu={contextActions ? handleContextMenu : undefined}
    >
      {photo && (
        <Media
          message={message}
          isProtected={isProtected}
          observeIntersection={observeIntersection}
          contextActions={mergedContextActions}
        />
      )}
      <div className="content">
        <Link isRtl={lang.isRtl} className="site-title" onClick={handleMessageClick}>
          {renderText(siteTitle)}
        </Link>
        {Boolean(truncatedDescription || formattedDescription) && (
          <Link isRtl={lang.isRtl} className="site-description shared-canvas-container" onClick={handleMessageClick}>
            {formattedDescription || (truncatedDescription && renderText(truncatedDescription))}
          </Link>
        )}
        <SafeLink
          url={url}
          className="site-name"
          text={safeLinkContent}
          isRtl={lang.isRtl}
        />
        {senderTitle && <div className="sender-name">{renderText(senderTitle)}</div>}
      </div>
      {senderTitle && (
        <div className="message-date">
          <Link
            className="date"
            onClick={handleMessageClick}
            isRtl={lang.isRtl}
          >
            {formatCompactTimestamp(lang, secondsToDate(message.date))}
          </Link>
        </div>
      )}
      {contextActions && contextMenuAnchor !== undefined && (
        <Menu
          ref={menuRef}
          isOpen={isContextMenuOpen}
          anchor={contextMenuAnchor}
          getTriggerElement={getTriggerElement}
          getRootElement={getRootElement}
          getMenuElement={getMenuElement}
          getLayout={getLayout}
          className="shared-media-context-menu"
          autoClose
          onClose={handleContextMenuClose}
          onCloseAnimationEnd={handleContextMenuHide}
          withPortal
        >
          {mergedContextActions!.map((action) => (
            ('isSeparator' in action) ? (
              <MenuSeparator key={action.key || 'separator'} />
            ) : (
              <MenuItem
                key={action.title}
                icon={action.icon}
                destructive={action.destructive}
                disabled={!action.handler}
                onClick={action.handler}
              >
                {action.title}
              </MenuItem>
            )
          ))}
        </Menu>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, {
    message,
  }): Complete<StateProps> => {
    const webPage = selectWebPageFromMessage(global, message);

    return {
      webPage,
    };
  },
)(WebLink));
