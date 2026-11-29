import type { TeactNode } from '../../../lib/teact/teact';
import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type {
  ApiChat, ApiFormattedText, ApiStoryAlbum, ApiStoryPostingCheck, ApiUser,
} from '../../../api/types';
import type {
  StoryPostSettings, StoryPrivacyChoice, StoryPrivacyVisibility, StoryPublishSettings,
} from '../../../types';
import { ApiMessageEntityTypes } from '../../../api/types';

import { STORY_DEFAULT_PERIOD } from '../../../config';
import { isChatChannel } from '../../../global/helpers';
import { isApiPeerChat } from '../../../global/helpers/peers';
import { getStoryPostingBlocker, getStoryPostingCheck } from '../../../global/helpers/stories';
import { selectIsCurrentUserPremium } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { getHours } from '../../../util/dates/units';
import stopEvent from '../../../util/stopEvent';
import { showStoryPostingRefusal } from '../../../util/storyPosting';
import { getHiddenStoryMentions } from '../helpers/hiddenMentions';
import { getStoryPrivacySubtitle } from '../helpers/privacySubtitle';

import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useScrollableHint from '../../../hooks/useScrollableHint';

import Avatar from '../../common/Avatar';
import FullNameTitle from '../../common/FullNameTitle';
import Icon from '../../common/icons/Icon';
import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Switch from '../../gili/primitives/Switch';
import Button from '../../ui/Button';
import ConfirmDialog from '../../ui/ConfirmDialog';
import InputText from '../../ui/InputText';
import ListItem from '../../ui/ListItem';
import Modal from '../../ui/Modal';
import Transition from '../../ui/Transition';
import AllowDenyList from '../privacy/AllowDenyList';
import CloseFriends from '../privacy/CloseFriends';
import StoryPrivacySection from '../privacy/StoryPrivacySection';
import StoryPostAsList, { getPeerSubtitle } from './StoryPostAsList';

import settingsStyles from '../StorySettings.module.scss';
import styles from './StoryPublishModal.module.scss';

type OwnProps = {
  isOpen: boolean;
  peerId: string;
  period?: number;
  caption?: ApiFormattedText;
  onClose: NoneToVoidFunction;
  onPost: (settings: StoryPublishSettings) => void;
};

type StateProps = {
  contactListIds?: string[];
  storiesBlockedIds?: string[];
  storyPostSettings?: StoryPostSettings;
  chatsToPostIds?: string[];
  postingCheckByPeerId?: Record<string, { check: ApiStoryPostingCheck; date: number }>;
  albumsByPeerId: Record<string, ApiStoryAlbum[]>;
  usersById: Record<string, ApiUser>;
  chatsById: Record<string, ApiChat>;
  currentUserId: string;
  isFormattingLocked?: boolean;
};

enum Screens {
  Privacy,
  SelectedList,
  ExcludedList,
  CloseFriendsList,
  HiddenFromList,
  PostAsList,
  AlbumList,
}

const FORMATTING_ENTITY_TYPES = new Set<string>([
  ApiMessageEntityTypes.Bold,
  ApiMessageEntityTypes.Italic,
  ApiMessageEntityTypes.Underline,
  ApiMessageEntityTypes.Strike,
  ApiMessageEntityTypes.Code,
  ApiMessageEntityTypes.Pre,
  ApiMessageEntityTypes.Spoiler,
  ApiMessageEntityTypes.TextUrl,
  ApiMessageEntityTypes.Blockquote,
]);

const DEFAULT_PRIVACY: StoryPrivacyChoice = {
  visibility: 'everybody',
  excludedEveryoneIds: [],
  excludedContactIds: [],
  selectedIds: [],
};

const StoryPublishModal = ({
  isOpen,
  peerId,
  period = STORY_DEFAULT_PERIOD,
  caption,
  contactListIds,
  storiesBlockedIds,
  storyPostSettings,
  chatsToPostIds,
  postingCheckByPeerId,
  albumsByPeerId,
  usersById,
  chatsById,
  currentUserId,
  isFormattingLocked,
  onClose,
  onPost,
}: OwnProps & StateProps) => {
  const {
    saveStoriesBlocklist, checkCanPostStory, showNotification,
    loadStoryAlbums, createStoryAlbum,
  } = getActions();

  const lang = useLang();
  const screenRef = useRef<HTMLDivElement>();
  const [privacy, setPrivacy] = useState<StoryPrivacyChoice>(
    () => (storyPostSettings ? getKnownPrivacy(storyPostSettings.privacy, usersById) : DEFAULT_PRIVACY),
  );
  const [isPinned, setIsPinned] = useState(storyPostSettings?.isPinned ?? true);
  const [isNoForwards, setIsNoForwards] = useState(storyPostSettings?.isNoForwards ?? false);
  const [isSubmitted, markSubmitted, unmarkSubmitted] = useFlag();
  const [activeScreen, setActiveScreen] = useState(Screens.Privacy);
  const [excludedVisibility, setExcludedVisibility] = useState<'everybody' | 'contacts'>('everybody');
  const [hiddenFromIds, setHiddenFromIds] = useState<string[]>([]);
  const [hiddenMentions, setHiddenMentions] = useState<string[] | undefined>();
  const [postAsId, setPostAsId] = useState(peerId);
  const [postAsCandidateId, setPostAsCandidateId] = useState<string | undefined>();
  const [albumIds, setAlbumIds] = useState<number[]>([]);
  const [newAlbumTitle, setNewAlbumTitle] = useState<string | undefined>();
  const [isAlbumCreating, markAlbumCreating, unmarkAlbumCreating] = useFlag();
  const isBackButton = activeScreen !== Screens.Privacy;
  useScrollableHint(screenRef, { isDisabled: !isOpen || isBackButton });
  const isSelf = postAsId === currentUserId;
  const postAsPeer = usersById[postAsId] || chatsById[postAsId];
  const isChannel = isApiPeerChat(postAsPeer) && isChatChannel(postAsPeer);

  const postAsPeerIds = useMemo(() => (
    chatsToPostIds?.length ? [currentUserId, ...chatsToPostIds] : undefined
  ), [chatsToPostIds, currentUserId]);

  useEffect(() => {
    if (!isOpen) return;

    unmarkSubmitted();
    setActiveScreen(Screens.Privacy);
  }, [isOpen, unmarkSubmitted]);

  // A channel or group becomes the author only after the server allows posting there
  useEffect(() => {
    if (!postAsCandidateId) return;

    const check = getStoryPostingCheck(getGlobal(), postAsCandidateId);
    if (!check) return;

    setPostAsCandidateId(undefined);
    if (check.type === 'allowed') {
      setPostAsId(postAsCandidateId);
      setAlbumIds([]);
    } else {
      showStoryPostingRefusal(check, postAsCandidateId);
    }
  }, [postAsCandidateId, postingCheckByPeerId]);

  const closeFriendIds = useMemo(() => (
    (contactListIds || []).filter((userId) => usersById[userId]?.isCloseFriend)
  ), [contactListIds, usersById]);

  const excludedIds = excludedVisibility === 'everybody' ? privacy.excludedEveryoneIds : privacy.excludedContactIds;
  const hours = getHours(period);

  const getSubtitle = useLastCallback((option: StoryPrivacyVisibility) => getStoryPrivacySubtitle(lang, option, {
    excludedIds: option === 'contacts' ? privacy.excludedContactIds : privacy.excludedEveryoneIds,
    selectedIds: privacy.selectedIds,
    closeFriendIds,
    usersById,
  }));

  const handleEditList = useLastCallback((visibility: StoryPrivacyVisibility) => {
    setPrivacy((current) => ({ ...current, visibility }));

    switch (visibility) {
      case 'everybody':
      case 'contacts':
        setExcludedVisibility(visibility);
        setActiveScreen(Screens.ExcludedList);
        break;
      case 'closeFriends':
        setActiveScreen(Screens.CloseFriendsList);
        break;
      case 'nobody':
        setActiveScreen(Screens.SelectedList);
        break;
    }
  });

  const handleVisibilitySelect = useLastCallback((visibility: StoryPrivacyVisibility) => {
    if ((visibility === 'nobody' && !privacy.selectedIds.length)
      || (visibility === 'closeFriends' && !closeFriendIds.length)) {
      handleEditList(visibility);
      return;
    }

    setPrivacy((current) => ({ ...current, visibility }));
  });

  const handleSelectedIdsChange = useLastCallback((ids: string[]) => {
    setPrivacy((current) => ({ ...current, selectedIds: ids.filter((id) => id !== currentUserId) }));
  });

  const handleExcludedIdsChange = useLastCallback((ids: string[]) => {
    setPrivacy((current) => (excludedVisibility === 'everybody'
      ? { ...current, excludedEveryoneIds: ids }
      : { ...current, excludedContactIds: ids }));
  });

  const handleEditHiddenFrom = useLastCallback(() => {
    setHiddenFromIds(storiesBlockedIds!);
    setActiveScreen(Screens.HiddenFromList);
  });

  const handleHiddenFromKeyDown = useLastCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;

    stopEvent(e);
    handleEditHiddenFrom();
  });

  const handleBack = useLastCallback(() => {
    const isHiddenFromChanged = activeScreen === Screens.HiddenFromList && (
      hiddenFromIds.length !== storiesBlockedIds!.length
      || hiddenFromIds.some((id) => !storiesBlockedIds!.includes(id))
    );
    if (isHiddenFromChanged) saveStoriesBlocklist({ userIds: hiddenFromIds });

    setActiveScreen(Screens.Privacy);
  });

  const handlePostAsSelect = useLastCallback((id: string) => {
    setActiveScreen(Screens.Privacy);
    setPostAsCandidateId(undefined);
    if (id === postAsId) return;

    const blocker = getStoryPostingBlocker(getGlobal(), id);
    if (blocker) {
      showStoryPostingRefusal(blocker, id);
      return;
    }

    setPostAsCandidateId(id);
    checkCanPostStory({ peerId: id });
  });

  const handleCloseButtonClick = useLastCallback(() => {
    if (isBackButton) {
      handleBack();
      return;
    }

    onClose();
  });

  const handlePinnedToggle = useLastCallback(() => setIsPinned((current) => !current));
  const handleScreenshotsToggle = useLastCallback(() => setIsNoForwards((current) => !current));

  const albums = albumsByPeerId[postAsId];

  useEffect(() => {
    if (isOpen && !albumsByPeerId[postAsId]) loadStoryAlbums({ peerId: postAsId });
  }, [isOpen, postAsId, albumsByPeerId]);

  const handleAlbumToggle = useLastCallback((albumId: number) => {
    setAlbumIds((current) => (current.includes(albumId)
      ? current.filter((id) => id !== albumId)
      : [...current, albumId]));
  });

  const handleAlbumCreated = useLastCallback((albumPeerId: string, albumId: number) => {
    unmarkAlbumCreating();
    setNewAlbumTitle(undefined);
    if (albumPeerId === postAsId) setAlbumIds((ids) => [...ids, albumId]);
  });

  const handleNewAlbumCreate = useLastCallback(() => {
    const albumPeerId = postAsId;
    markAlbumCreating();
    createStoryAlbum({
      peerId: albumPeerId,
      title: newAlbumTitle!.trim(),
      onSuccess: (albumId) => handleAlbumCreated(albumPeerId, albumId),
      onError: unmarkAlbumCreating,
    });
  });

  const handleNewAlbumTitleChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setNewAlbumTitle(e.target.value);
  });

  const closeNewAlbumDialog = useLastCallback(() => setNewAlbumTitle(undefined));

  const submit = useLastCallback(() => {
    setHiddenMentions(undefined);
    markSubmitted();
    onPost({
      peerId: postAsId,
      privacy,
      isPinned,
      isNoForwards,
      period,
      albumIds: isPinned && albumIds.length ? albumIds : undefined,
    });
  });

  const handlePost = useLastCallback(() => {
    if (isSubmitted || postAsCandidateId || isAlbumCreating) return;

    if (isFormattingLocked && caption?.entities?.some(({ type }) => FORMATTING_ENTITY_TYPES.has(type))) {
      showNotification({ message: { key: 'StoryEntitiesPremium' } });
      return;
    }

    const mentions = isSelf ? getHiddenMentions() : undefined;
    if (mentions?.length) {
      setHiddenMentions(mentions);
      return;
    }

    submit();
  });

  const closeMentionsWarning = useLastCallback(() => setHiddenMentions(undefined));

  function getHiddenMentions() {
    const allowedIds = getAllowedIds();
    return allowedIds
      ? getHiddenStoryMentions(caption, [...allowedIds, currentUserId], usersById)
      : getHiddenStoryMentions(caption, privacy.excludedEveryoneIds, usersById, true);
  }

  function getAllowedIds() {
    switch (privacy.visibility) {
      case 'contacts':
        return (contactListIds || []).filter((id) => !privacy.excludedContactIds.includes(id));
      case 'closeFriends':
        return closeFriendIds;
      case 'nobody':
        return privacy.selectedIds;
      default:
        return undefined;
    }
  }

  const handleKeyDown = useLastCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (activeScreen !== Screens.Privacy || e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    // Enter on a link-like control is meant for that control, not for posting
    if ((e.target as HTMLElement).closest('[role="button"]')) return;

    e.preventDefault();
    handlePost();
  });

  function renderHeaderTitle() {
    switch (activeScreen) {
      case Screens.Privacy:
        return lang('StoryNewTitle');
      case Screens.SelectedList:
        return lang('StoryPrivacyAlertSelectContactsTitle');
      case Screens.ExcludedList:
        return lang('StoryPrivacyAlertExcludedContactsTitle');
      case Screens.CloseFriendsList:
        return lang('StoryPrivacyOptionCloseFriends');
      case Screens.HiddenFromList:
        return lang('StoryBlocklistTitle');
      case Screens.PostAsList:
        return lang('StoryPostAs');
      case Screens.AlbumList:
        return lang('Album');
    }
  }

  function renderContent(isActive: boolean) {
    switch (activeScreen) {
      case Screens.Privacy:
        return renderPrivacyScreen();
      case Screens.SelectedList:
        return renderListScreen(
          'selected-list',
          <AllowDenyList
            id="story-selected-list"
            contactListIds={contactListIds}
            usersById={usersById}
            selectedIds={privacy.selectedIds}
            onSelect={handleSelectedIdsChange}
          />,
        );
      case Screens.ExcludedList:
        return renderListScreen(
          `excluded-list-${excludedVisibility}`,
          <AllowDenyList
            id={`story-excluded-${excludedVisibility}-list`}
            contactListIds={contactListIds}
            usersById={usersById}
            selectedIds={excludedIds}
            onSelect={handleExcludedIdsChange}
          />,
        );
      case Screens.CloseFriendsList:
        return (
          <div
            key="close-friends"
            className={buildClassName(settingsStyles.listScreen, settingsStyles.listScreenWithSave)}
          >
            <CloseFriends
              isActive={isActive}
              contactListIds={contactListIds}
              usersById={usersById}
              onClose={handleBack}
            />
          </div>
        );
      case Screens.HiddenFromList:
        return renderListScreen(
          'hidden-from-list',
          <AllowDenyList
            id="story-hidden-from-list"
            contactListIds={contactListIds}
            usersById={usersById}
            selectedIds={hiddenFromIds}
            onSelect={setHiddenFromIds}
          />,
        );
      case Screens.PostAsList:
        return (
          <div key="post-as-list" className={buildClassName(settingsStyles.screen, 'custom-scroll')}>
            <Island className={styles.screenIsland}>
              <StoryPostAsList
                peerIds={postAsPeerIds!}
                selectedId={postAsId}
                onSelect={handlePostAsSelect}
              />
            </Island>
          </div>
        );
      case Screens.AlbumList:
        return (
          <div key="album-list" className={buildClassName(settingsStyles.screen, 'custom-scroll')}>
            <div className={settingsStyles.screenContent}>
              <Island className={styles.screenIsland}>
                <ListItem icon="add" onClick={() => setNewAlbumTitle('')}>{lang('StoryNewAlbum')}</ListItem>
                {albums?.map(({ albumId, title }) => (
                  <ListItem
                    key={albumId}
                    rightElement={albumIds.includes(albumId)
                      ? <Icon name="check" className={styles.albumCheck} />
                      : undefined}
                    onClick={() => handleAlbumToggle(albumId)}
                  >
                    <span className={styles.albumLabel}>{title}</span>
                  </ListItem>
                ))}
              </Island>
              {renderSaveButton()}
            </div>
          </div>
        );
    }
  }

  function renderListScreen(key: string, list: TeactNode) {
    return (
      <div key={key} className={buildClassName(settingsStyles.listScreen, settingsStyles.listScreenWithSave)}>
        <div className={settingsStyles.listScreenList}>{list}</div>
        {renderSaveButton()}
      </div>
    );
  }

  function renderSaveButton() {
    return (
      <div className={settingsStyles.submit}>
        <Button className={settingsStyles.submitButton} onClick={handleBack}>{lang('Save')}</Button>
      </div>
    );
  }

  function getAlbumsValue() {
    if (!albumIds.length) return lang('StoryAlbumsAll');
    if (albumIds.length === 1) return albums?.find(({ albumId }) => albumId === albumIds[0])?.title;

    return lang('StoryAlbumsCount', { count: albumIds.length }, { pluralValue: albumIds.length });
  }

  function renderPrivacyScreen() {
    const keepKey = isSelf ? 'StoryKeep' : isChannel ? 'StoryKeepChannel' : 'StoryKeepGroup';
    const keepInfoKey = isSelf ? 'StoryKeepInfo' : isChannel ? 'StoryKeepChannelInfo' : 'StoryKeepGroupInfo';

    return (
      <div
        ref={screenRef}
        className={buildClassName(settingsStyles.screen, 'custom-scroll')}
        onKeyDown={handleKeyDown}
      >
        <div className={settingsStyles.screenContent}>
          {postAsPeerIds && postAsPeer && (
            <>
              <IslandTitle>{lang('StoryPostAs')}</IslandTitle>
              <Island>
                <ListItem className={styles.postAs} onClick={() => setActiveScreen(Screens.PostAsList)}>
                  <Avatar peer={postAsPeer} size="small" className={styles.postAsAvatar} />
                  <div className={styles.postAsInfo}>
                    <FullNameTitle peer={postAsPeer} noFake />
                    <span className={styles.postAsSubtitle}>{getPeerSubtitle(lang, postAsPeer)}</span>
                  </div>
                  <Icon name="next" className={styles.postAsChevron} />
                </ListItem>
              </Island>
            </>
          )}
          {isSelf && (
            <>
              <IslandTitle>{lang('StoryPrivacyHeader')}</IslandTitle>
              <Island>
                <StoryPrivacySection
                  visibility={privacy.visibility}
                  getSubtitle={getSubtitle}
                  onSelect={handleVisibilitySelect}
                  onEditList={handleEditList}
                />
              </Island>
              {storiesBlockedIds && renderHiddenFrom(storiesBlockedIds.length)}
            </>
          )}
          <Island>
            <ListItem ripple onClick={handleScreenshotsToggle}>
              <span>{lang('StoryAllowScreenshots')}</span>
              <Switch checked={!isNoForwards} />
            </ListItem>
            <ListItem ripple onClick={handlePinnedToggle}>
              <span>{lang(keepKey)}</span>
              <Switch checked={isPinned} />
            </ListItem>
            {isPinned && (
              <ListItem onClick={() => setActiveScreen(Screens.AlbumList)}>
                <span className={styles.albumLabel}>{lang('Album')}</span>
                <span className={styles.albumValue}>{getAlbumsValue()}</span>
              </ListItem>
            )}
          </Island>
          <IslandDescription>{lang(keepInfoKey, { count: hours }, { pluralValue: hours })}</IslandDescription>
          <div className={settingsStyles.submit}>
            <Button
              className={settingsStyles.submitButton}
              disabled={isSubmitted || Boolean(postAsCandidateId) || isAlbumCreating}
              onClick={handlePost}
            >
              {lang('StoryPost')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  function renderHiddenFrom(count: number) {
    const link = (
      <span
        className={styles.hiddenFromLink}
        role="button"
        tabIndex={0}
        onClick={handleEditHiddenFrom}
        onKeyDown={handleHiddenFromKeyDown}
      >
        {count
          ? lang('StoryPrivacyOptionPeople', { count: lang.number(count) }, { pluralValue: count })
          : lang('StoryBlocklistEmptyLink')}
      </span>
    );

    return (
      <IslandDescription>
        {lang(count ? 'StoryBlocklistCount' : 'StoryBlocklistEmpty', { link }, { withNodes: true })}
      </IslandDescription>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      className={buildClassName(settingsStyles.modal, styles.modal, 'component-theme-dark')}
      onClose={handleCloseButtonClick}
    >
      <div className={settingsStyles.header}>
        <Button
          className={settingsStyles.closeButton}
          round
          color="translucent"
          size="tiny"
          onClick={handleCloseButtonClick}
          ariaLabel={lang(isBackButton ? 'CommonBack' : 'CommonClose')}
        >
          <div className={buildClassName('animated-close-icon', isBackButton && 'state-back')} />
        </Button>
        <Transition name="slideFade" activeKey={activeScreen}>
          <h3 className={settingsStyles.headerTitle}>{renderHeaderTitle()}</h3>
        </Transition>
      </div>
      <Transition
        activeKey={activeScreen}
        name="slideFade"
        slideClassName="ChatOrUserPicker_slide"
        className={settingsStyles.content}
      >
        {renderContent}
      </Transition>
      <ConfirmDialog
        isOpen={newAlbumTitle !== undefined}
        className="component-theme-dark"
        title={lang('StoryNewAlbumTitle')}
        confirmLabel={lang('StoryNewAlbumCreate')}
        isConfirmDisabled={!newAlbumTitle?.trim()}
        isConfirmLoading={isAlbumCreating}
        confirmHandler={handleNewAlbumCreate}
        onClose={closeNewAlbumDialog}
      >
        <p>{lang('StoryNewAlbumText')}</p>
        <InputText
          value={newAlbumTitle}
          placeholder={lang('StoryNewAlbumPlaceholder')}
          autoFocus
          onChange={handleNewAlbumTitleChange}
        />
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={Boolean(hiddenMentions)}
        className="component-theme-dark"
        title={lang('StoryMentionHiddenTitle')}
        text={hiddenMentions && lang('StoryMentionHiddenText', { users: lang.conjunction(hiddenMentions) })}
        confirmLabel={lang('StoryMentionHiddenProceed')}
        areButtonsInColumn
        confirmHandler={submit}
        onClose={closeMentionsWarning}
      />
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => ({
  contactListIds: global.contactList?.userIds,
  storiesBlockedIds: global.stories.blockedIds,
  storyPostSettings: global.settings.storyPostSettings,
  chatsToPostIds: global.stories.chatsToPostIds,
  postingCheckByPeerId: global.stories.postingCheckByPeerId,
  albumsByPeerId: global.stories.albumsByPeerId,
  usersById: global.users.byId,
  chatsById: global.chats.byId,
  currentUserId: global.currentUserId!,
  isFormattingLocked: global.appConfig.storiesEntities === 'premium' && !selectIsCurrentUserPremium(global),
}))(StoryPublishModal));

// Remembered people may be gone from the account by now
function getKnownPrivacy(privacy: StoryPrivacyChoice, usersById: Record<string, ApiUser>): StoryPrivacyChoice {
  const filterKnown = (ids: string[]) => ids.filter((id) => usersById[id]);

  return {
    visibility: privacy.visibility,
    excludedEveryoneIds: filterKnown(privacy.excludedEveryoneIds),
    excludedContactIds: filterKnown(privacy.excludedContactIds),
    selectedIds: filterKnown(privacy.selectedIds),
  };
}
