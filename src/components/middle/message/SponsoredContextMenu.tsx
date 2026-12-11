import type { ElementRef } from '../../../lib/teact/teact';
import {
  memo, useRef,
} from '../../../lib/teact/teact';

import type { IAnchorPosition } from '../../../types';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Menu from '../../ui/Menu';
import MenuItem from '../../ui/MenuItem';
import MenuSeparator from '../../ui/MenuSeparator';

import './MessageContextMenu.scss';

type OwnProps = {
  isOpen: boolean;
  anchor: IAnchorPosition;
  canReport?: boolean;
  isNews?: boolean;
  triggerRef: ElementRef<HTMLElement>;
  shouldSkipAbout?: boolean;
  onClose: NoneToVoidFunction;
  onCloseAnimationEnd?: NoneToVoidFunction;
  onAboutAdsClick: NoneToVoidFunction;
  onSponsoredHide?: NoneToVoidFunction;
  onSponsorInfo?: NoneToVoidFunction;
  onCopy?: NoneToVoidFunction;
  onSponsoredReport?: NoneToVoidFunction;
};

const SponsoredContextMenu = ({
  isOpen,
  canReport,
  isNews,
  anchor,
  triggerRef,
  shouldSkipAbout,
  onClose,
  onCloseAnimationEnd,
  onAboutAdsClick,
  onSponsoredHide,
  onSponsorInfo,
  onCopy,
  onSponsoredReport,
}: OwnProps) => {
  const menuRef = useRef<HTMLDivElement>();
  const lang = useLang();

  const getTriggerElement = useLastCallback(() => triggerRef.current);
  const getLayout = useLastCallback(() => ({ withPortal: true }));
  const getMenuElement = useLastCallback(() => menuRef.current);
  const getRootElement = useLastCallback(() => document.body);

  const isSeparatorNeeded = onSponsorInfo || !shouldSkipAbout || canReport;

  return (
    <Menu
      ref={menuRef}
      isOpen={isOpen}
      anchor={anchor}
      withPortal
      className="with-menu-transitions"
      getLayout={getLayout}
      getTriggerElement={getTriggerElement}
      getMenuElement={getMenuElement}
      getRootElement={getRootElement}
      onClose={onClose}
      onCloseAnimationEnd={onCloseAnimationEnd}
    >
      {onSponsorInfo && (
        <MenuItem icon="channel" onClick={onSponsorInfo}>{lang('SponsoredMessageSponsor')}</MenuItem>
      )}
      {onCopy && <MenuItem icon="copy" onClick={onCopy}>{lang('Copy')}</MenuItem>}
      {!shouldSkipAbout && (
        <MenuItem icon="info" onClick={onAboutAdsClick}>
          {lang(canReport || isNews ? 'AboutRevenueSharingAds' : 'SponsoredMessageInfo')}
        </MenuItem>
      )}
      {canReport && onSponsoredReport && (
        <MenuItem icon="hand-stop" onClick={onSponsoredReport}>
          {lang('ReportAd')}
        </MenuItem>
      )}
      {onSponsoredHide && (
        <>
          {isSeparatorNeeded && <MenuSeparator />}
          <MenuItem icon="close-circle" onClick={onSponsoredHide}>
            {lang('HideAd')}
          </MenuItem>
        </>
      )}
    </Menu>
  );
};

export default memo(SponsoredContextMenu);
