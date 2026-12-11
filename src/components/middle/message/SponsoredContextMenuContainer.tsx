import type { ElementRef, FC } from '../../../lib/teact/teact';
import { memo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { IAnchorPosition } from '../../../types';

import { copyTextToClipboard } from '../../../util/clipboard';

import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransition from '../../../hooks/useShowTransition';

import SponsoredContextMenu from './SponsoredContextMenu';

export type OwnProps = {
  isOpen: boolean;
  randomId: string;
  sponsorInfo?: string;
  additionalInfo?: string;
  canReport?: boolean;
  isNews?: boolean;
  copyText?: string;
  anchor: IAnchorPosition;
  triggerRef: ElementRef<HTMLElement>;
  shouldSkipAbout?: boolean;
  onItemClick?: NoneToVoidFunction;
  onClose: NoneToVoidFunction;
  onCloseAnimationEnd: NoneToVoidFunction;
};

const SponsoredMessageContextMenuContainer: FC<OwnProps> = ({
  isOpen,
  randomId,
  sponsorInfo,
  additionalInfo,
  canReport,
  isNews,
  copyText,
  anchor,
  triggerRef,
  shouldSkipAbout,
  onItemClick,
  onClose,
  onCloseAnimationEnd,
}) => {
  const {
    openAboutAdsModal,
    showDialog,
    showNotification,
    reportSponsored,
    hideSponsored,
  } = getActions();

  const { ref } = useShowTransition({
    isOpen,
    onCloseAnimationEnd,
  });

  const handleItemClick = useLastCallback(() => {
    onItemClick?.();
    onClose();
  });

  const handleAboutAdsOpen = useLastCallback(() => {
    openAboutAdsModal({
      randomId,
      isNews,
      additionalInfo,
      canReport,
      sponsorInfo,
    });
    handleItemClick();
  });

  const handleCopy = useLastCallback(() => {
    copyTextToClipboard(copyText!);
    showNotification({ message: { key: 'TextCopied' } });
    handleItemClick();
  });

  const handleSponsoredHide = useLastCallback(() => {
    hideSponsored();
    handleItemClick();
  });

  const handleSponsorInfo = useLastCallback(() => {
    showDialog({
      data: {
        type: 'message',
        text: {
          text: [sponsorInfo, additionalInfo].filter(Boolean).join('\n'),
        },
      },
    });
    handleItemClick();
  });

  const handleReportSponsoredMessage = useLastCallback(() => {
    reportSponsored({ randomId });
    handleItemClick();
  });

  if (!anchor) {
    return undefined;
  }

  return (
    <div ref={ref} className="ContextMenuContainer">
      <SponsoredContextMenu
        isOpen={isOpen}
        anchor={anchor}
        triggerRef={triggerRef}
        canReport={canReport}
        isNews={isNews}
        shouldSkipAbout={shouldSkipAbout}
        onClose={onClose}
        onCloseAnimationEnd={onClose}
        onAboutAdsClick={handleAboutAdsOpen}
        onSponsoredHide={isNews ? undefined : handleSponsoredHide}
        // Either field alone is still a disclosure, as on iOS and Desktop
        onSponsorInfo={sponsorInfo || additionalInfo ? handleSponsorInfo : undefined}
        onCopy={copyText ? handleCopy : undefined}
        onSponsoredReport={handleReportSponsoredMessage}
      />
    </div>
  );
};

export default memo(SponsoredMessageContextMenuContainer);
