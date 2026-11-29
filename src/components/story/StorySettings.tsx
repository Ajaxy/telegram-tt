import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type {
  ApiPrivacySettings, ApiStory, ApiUser, PrivacyVisibility,
} from '../../api/types';
import type { StoryPrivacyVisibility } from '../../types';

import { selectPeerStory, selectTabState } from '../../global/selectors';
import { areDeepEqual } from '../../util/areDeepEqual';
import buildClassName from '../../util/buildClassName';
import { getHours } from '../../util/dates/units';
import { getStoryPrivacySubtitle } from './helpers/privacySubtitle';

import useFlag from '../../hooks/useFlag';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useScrollableHint from '../../hooks/useScrollableHint';

import Island, { IslandDescription, IslandTitle } from '../gili/layout/Island';
import Switch from '../gili/primitives/Switch';
import Button from '../ui/Button';
import ListItem from '../ui/ListItem';
import Modal from '../ui/Modal';
import Transition from '../ui/Transition';
import AllowDenyList from './privacy/AllowDenyList';
import CloseFriends from './privacy/CloseFriends';
import StoryPrivacySection from './privacy/StoryPrivacySection';

import styles from './StorySettings.module.scss';

interface OwnProps {
  isOpen?: boolean;
  onClose?: NoneToVoidFunction;
}

interface StateProps {
  story?: ApiStory;
  visibility?: ApiPrivacySettings;
  contactListIds?: string[];
  usersById: Record<string, ApiUser>;
  currentUserId: string;
}

enum Screens {
  privacy,
  allowList,
  closeFriends,
  denyList,
}

function StorySettings({
  isOpen,
  story,
  visibility,
  contactListIds,
  usersById,
  currentUserId,
  onClose,
}: OwnProps & StateProps) {
  const { editStoryPrivacy, toggleStoryInProfile } = getActions();

  const lang = useLang();
  const screenRef = useRef<HTMLDivElement>();
  const [isOpenModal, openModal, closeModal] = useFlag(false);
  const [privacy, setPrivacy] = useState<ApiPrivacySettings | undefined>(visibility);
  const [isPinned, setIsPinned] = useState(story?.isInProfile);
  const [activeKey, setActiveKey] = useState<Screens>(Screens.privacy);
  const [editingBlockingCategory, setEditingBlockingCategory] = useState<PrivacyVisibility>('everybody');
  const isBackButton = activeKey !== Screens.privacy;
  useScrollableHint(screenRef, { isDisabled: !isOpenModal || isBackButton });

  const closeFriendIds = useMemo(() => {
    return (contactListIds || []).filter((userId) => usersById[userId]?.isCloseFriend);
  }, [contactListIds, usersById]);

  const lockedIds = useMemo(() => {
    if (activeKey === Screens.allowList
      && (!privacy?.allowUserIds?.length || privacy.allowUserIds[0] === currentUserId)
    ) {
      return [currentUserId];
    }

    return undefined;
  }, [activeKey, currentUserId, privacy?.allowUserIds]);

  const selectedBlockedIds = useMemo(() => {
    if (editingBlockingCategory !== privacy?.visibility) return [];
    return privacy?.blockUserIds || [];
  }, [editingBlockingCategory, privacy?.blockUserIds, privacy?.visibility]);

  const handleAllowUserIdsChange = useLastCallback((newIds: string[]) => {
    setPrivacy({
      ...privacy!,
      allowUserIds: newIds?.length ? newIds?.filter((id) => id !== currentUserId) : [currentUserId],
    });
  });

  const handleDenyUserIdsChange = useLastCallback((newIds: string[]) => {
    setPrivacy({
      ...privacy!,
      blockUserIds: newIds,
      visibility: editingBlockingCategory,
    });
  });

  useEffect(() => {
    if (isOpen) {
      setActiveKey(Screens.privacy);
      openModal();
    }
  }, [isOpen]);

  useEffect(() => {
    setPrivacy(visibility);
  }, [visibility]);

  const handleCloseButtonClick = useLastCallback(() => {
    if (activeKey === Screens.privacy) {
      closeModal();
      return;
    }

    setActiveKey(Screens.privacy);
  });

  const handleVisibilityChange = useLastCallback((newVisibility: PrivacyVisibility) => {
    setPrivacy({
      ...privacy!,
      visibility: newVisibility,
    });
  });

  const handleEditList = useLastCallback((option: StoryPrivacyVisibility) => {
    switch (option) {
      case 'closeFriends':
        setActiveKey(Screens.closeFriends);
        break;
      case 'nobody':
        setActiveKey(Screens.allowList);
        break;
      case 'everybody':
      case 'contacts':
        setActiveKey(Screens.denyList);
        setEditingBlockingCategory(option);
        break;
    }
  });

  const handleIsPinnedToggle = useLastCallback(() => {
    setIsPinned(!isPinned);
  });

  const handleSubmit = useLastCallback(() => {
    if (!areDeepEqual(privacy, visibility)) {
      editStoryPrivacy({
        peerId: story!.peerId,
        storyId: story!.id,
        privacy: privacy!,
      });
    }
    if (story!.isInProfile !== isPinned) {
      toggleStoryInProfile({ peerId: story!.peerId, storyId: story!.id, isInProfile: isPinned });
    }
    closeModal();
  });

  const getOptionSubtitle = useLastCallback((option: StoryPrivacyVisibility) => getStoryPrivacySubtitle(lang, option, {
    excludedIds: (privacy?.visibility === option && privacy.blockUserIds) || [],
    selectedIds: privacy?.allowUserIds || [],
    closeFriendIds,
    usersById,
  }));

  function renderHeaderContent() {
    switch (activeKey) {
      case Screens.privacy:
        return <h3 className={styles.headerTitle}>{lang('StoryPrivacyAlertEditTitle')}</h3>;
      case Screens.allowList:
        return <h3 className={styles.headerTitle}>{lang('StoryPrivacyAlertSelectContactsTitle')}</h3>;
      case Screens.closeFriends:
        return <h3 className={styles.headerTitle}>{lang('StoryPrivacyOptionCloseFriends')}</h3>;
      case Screens.denyList:
        return <h3 className={styles.headerTitle}>{lang('StoryPrivacyAlertExcludedContactsTitle')}</h3>;
    }
  }

  function renderContent(isActive: boolean) {
    switch (activeKey) {
      case Screens.privacy:
        return renderPrivacyList();
      case Screens.closeFriends:
        return (
          <div key="close-friends" className={buildClassName(styles.listScreen, styles.listScreenWithSave)}>
            <CloseFriends
              isActive={isActive}
              contactListIds={contactListIds}
              usersById={usersById}
              onClose={handleCloseButtonClick}
            />
          </div>
        );
      case Screens.denyList:
        return (
          <div key={`deny-list-${editingBlockingCategory}`} className={styles.listScreen}>
            <AllowDenyList
              id={`deny-${editingBlockingCategory}-list`}
              contactListIds={contactListIds}
              usersById={usersById}
              selectedIds={selectedBlockedIds}
              onSelect={handleDenyUserIdsChange}
            />
          </div>
        );
      case Screens.allowList:
        return (
          <div key="allow-list" className={styles.listScreen}>
            <AllowDenyList
              id="allow-list"
              contactListIds={contactListIds}
              lockedIds={lockedIds}
              usersById={usersById}
              selectedIds={privacy?.allowUserIds}
              onSelect={handleAllowUserIdsChange}
            />
          </div>
        );
    }
  }

  function renderPrivacyList() {
    const storyLifeTime = story ? getHours(story.expireDate - story.date) : 0;

    return (
      <div ref={screenRef} className={buildClassName(styles.screen, 'custom-scroll')}>
        <div className={styles.screenContent}>
          <IslandTitle>{lang('StoryPrivacyAlertSubtitleProfile')}</IslandTitle>
          <Island>
            <StoryPrivacySection
              visibility={privacy?.visibility}
              getSubtitle={getOptionSubtitle}
              onSelect={handleVisibilityChange}
              onEditList={handleEditList}
            />
          </Island>
          <Island>
            <ListItem ripple onClick={handleIsPinnedToggle}>
              <span>{lang('StoryKeep')}</span>
              <Switch checked={Boolean(isPinned)} />
            </ListItem>
          </Island>
          <IslandDescription>
            {lang('StoryKeepInfo', { count: storyLifeTime }, { pluralValue: storyLifeTime })}
          </IslandDescription>
          <div className={styles.submit}>
            <Button className={styles.submitButton} onClick={handleSubmit}>{lang('StoryPrivacyButtonSave')}</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Modal
      isOpen={isOpenModal}
      className={buildClassName(styles.modal, 'component-theme-dark')}
      onClose={closeModal}
      noBackdrop
      onCloseAnimationEnd={onClose}
    >
      <div className={styles.header}>
        <Button
          className={buildClassName(styles.closeButton, 'close-button')}
          round
          color="translucent"
          size="tiny"
          onClick={handleCloseButtonClick}
          ariaLabel={lang(isBackButton ? 'CommonBack' : 'CommonClose')}
        >
          <div className={buildClassName('animated-close-icon', isBackButton && 'state-back')} />
        </Button>
        <Transition name="slideFade" activeKey={activeKey}>
          {renderHeaderContent()}
        </Transition>
      </div>
      <Transition
        activeKey={activeKey}
        name="slideFade"
        slideClassName="ChatOrUserPicker_slide"
        className={styles.content}
      >
        {renderContent}
      </Transition>
    </Modal>
  );
}

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => {
  const {
    storyViewer: {
      storyId, peerId,
    },
  } = selectTabState(global);
  const story = (peerId && storyId)
    ? selectPeerStory(global, peerId, storyId)
    : undefined;

  return {
    story: story && 'content' in story ? story : undefined,
    visibility: story && 'visibility' in story ? story.visibility : undefined,
    contactListIds: global.contactList?.userIds,
    usersById: global.users.byId,
    currentUserId: global.currentUserId!,
  };
})(StorySettings));
