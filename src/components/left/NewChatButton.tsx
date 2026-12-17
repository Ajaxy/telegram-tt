import {
  useCallback, useEffect, useMemo, useRef, useState,
} from '../../lib/teact/teact';
import { getActions, getGlobal } from '../../global';

import { selectCanPostOwnStories } from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import { openStoryMediaPicker } from '../../util/storyPosting';

import useSelector from '../../hooks/data/useSelector';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';

import Icon from '../common/icons/Icon';
import Button from '../ui/Button';
import Menu from '../ui/Menu';
import MenuItem from '../ui/MenuItem';

import './NewChatButton.scss';

type OwnProps = {
  isShown: boolean;
  isInHeader?: boolean;
  onNewPrivateChat: () => void;
  onNewChannel: () => void;
  onNewGroup: () => void;
  isAccountFrozen?: boolean;
};

const NewChatButton = ({
  isShown,
  isInHeader,
  onNewPrivateChat,
  onNewChannel,
  onNewGroup,
  isAccountFrozen,
}: OwnProps) => {
  const { openFrozenAccountModal, checkCanPostStory, openStoryDrafts } = getActions();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const buttonContainerRef = useRef<HTMLDivElement>();
  const menuRef = useRef<HTMLDivElement>();
  const canPostStories = useSelector(selectCanPostOwnStories);

  const shouldRender = isShown || isMenuOpen;

  useEffect(() => {
    if (!shouldRender) {
      setIsMenuOpen(false);
    }
  }, [shouldRender]);

  const lang = useLang();

  const fabClassName = buildClassName(
    'NewChatButton',
    isInHeader && 'in-header',
    shouldRender && 'revealed',
    isMenuOpen && 'menu-is-open',
  );

  const toggleIsMenuOpen = useCallback(() => {
    if (isAccountFrozen) {
      openFrozenAccountModal();
      return;
    }
    if (!isMenuOpen && canPostStories) checkCanPostStory({ peerId: getGlobal().currentUserId! });
    setIsMenuOpen(!isMenuOpen);
  }, [isMenuOpen, isAccountFrozen, canPostStories]);

  const handleClose = useCallback(() => {
    setIsMenuOpen(false);
  }, []);

  const getTriggerElement = useLastCallback(() => buttonContainerRef.current);
  const getRootElement = useLastCallback(() => buttonContainerRef.current?.ownerDocument.body);
  const getMenuElement = useLastCallback(() => menuRef.current);
  const getMenuLayout = useLastCallback(() => ({ withPortal: true }));
  const getMenuAnchor = useLastCallback(() => {
    const rect = buttonContainerRef.current?.getBoundingClientRect();
    return { x: rect?.left || 0, y: rect?.bottom || 0 };
  });

  const handleNewStory = useLastCallback(() => {
    openStoryMediaPicker(getGlobal().currentUserId!);
  });

  const handleStoryDrafts = useLastCallback(() => {
    openStoryDrafts();
  });

  const menuItems = useMemo(() => (
    <>
      <MenuItem icon="channel" onClick={onNewChannel}>{lang('NewChannel')}</MenuItem>
      <MenuItem icon="group" onClick={onNewGroup}>{lang('NewGroup')}</MenuItem>
      <MenuItem icon="user" onClick={onNewPrivateChat}>{lang('NewMessageTitle')}</MenuItem>
      {canPostStories && (
        <>
          <MenuItem icon="story-drafts" onClick={handleStoryDrafts}>{lang('StoryDraftsMenu')}</MenuItem>
          <MenuItem icon="add-story" onClick={handleNewStory}>{lang('StoryNewTitle')}</MenuItem>
        </>
      )}
    </>
  ), [lang, canPostStories, onNewChannel, onNewGroup, onNewPrivateChat]);

  return (
    <div ref={buttonContainerRef} className={fabClassName} dir={lang.isRtl ? 'rtl' : undefined}>
      <Button
        round
        color="primary"
        className={isMenuOpen ? 'active' : ''}
        onClick={toggleIsMenuOpen}
        ariaLabel={lang(isMenuOpen ? 'Close' : 'NewMessageTitle')}
        tabIndex={-1}
      >
        <Icon name="new-chat-filled" />
        <Icon name="close" />
      </Button>
      <Menu
        ref={menuRef}
        isOpen={isMenuOpen}
        {...(isInHeader ? {
          anchor: getMenuAnchor,
          getTriggerElement,
          getRootElement,
          getMenuElement,
          getLayout: getMenuLayout,
          positionY: 'top' as const,
        } : {
          positionX: lang.isRtl ? 'left' as const : 'right' as const,
          positionY: 'bottom' as const,
        })}
        withPortal={isInHeader}
        autoClose
        onClose={handleClose}
      >
        {menuItems}
      </Menu>
    </div>
  );
};

export default NewChatButton;
