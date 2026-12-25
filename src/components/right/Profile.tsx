import type { TeactNode } from '@teact';
import { memo, useEffect, useMemo, useRef, useState } from '@teact';
import { getActions, getGlobal, withGlobal } from '../../global';

import type {
  ApiBotPreviewMedia,
  ApiChat,
  ApiChatFullInfo,
  ApiChatMember,
  ApiMessage,
  ApiProfileTab,
  ApiSavedStarGift,
  ApiStarGiftCollection,
  ApiStoryAlbum,
  ApiTypeStory,
  ApiUser,
  ApiUserFullInfo,
  ApiUserStatus,
} from '../../api/types';
import type { ProfileCollectionKey } from '../../global/selectors/payments';
import type { TabState } from '../../global/types';
import type { AnimationLevel, ProfileState, ProfileTabType,
  SharedMediaType, ThemeKey, ThreadId } from '../../types';
import type { RegularLangKey } from '../../types/language';
import { MAIN_THREAD_ID } from '../../api/types';
import { LoadMoreDirection, MediaViewerOrigin, NewChatMembersProgress } from '../../types';

import {
  MEMBERS_SLICE, PROFILE_POLLS_SLICE, PROFILE_SENSITIVE_AREA, SHARED_MEDIA_SLICE, SLIDE_TRANSITION_DURATION,
} from '../../config';
import {
  getHasAdminRight,
  getIsDownloading,
  getIsSavedDialog,
  getMessageDocument,
  getMessageHtmlId,
  getRichMediaMessage,
  isChatBasicGroup,
  isChatChannel,
  isChatGroup,
  isUserBot,
  isUserRightBanned,
  parseSharedMediaKey,
  type SharedMediaKey,
} from '../../global/helpers';
import { getSavedGiftKey } from '../../global/helpers/stars';
import {
  selectActiveDownloads,
  selectCanBanUsers,
  selectCanEditRank,
  selectCanPostStories,
  selectCanUpdateMainTab,
  selectChat,
  selectChatFullInfo,
  selectChatMessages,
  selectCurrentSharedMediaSearch,
  selectIsChatRestricted,
  selectIsCurrentUserFrozen,
  selectIsCurrentUserPremium,
  selectIsRightColumnShown,
  selectMonoforumChannel,
  selectPeerStories,
  selectPerformanceSettingsValue,
  selectSimilarBotsIds,
  selectSimilarChannelIds,
  selectTabState,
  selectTheme,
  selectUser,
  selectUserCommonChats,
  selectUserFullInfo,
} from '../../global/selectors';
import { selectPremiumLimit } from '../../global/selectors/limits';
import { selectMessageDownloadableMedia } from '../../global/selectors/media';
import { selectActiveGiftsCollectionId } from '../../global/selectors/payments';
import { selectSharedSettings } from '../../global/selectors/sharedState';
import { selectActiveStoriesCollectionId } from '../../global/selectors/stories';
import {
  VTT_PROFILE_GIFTS,
  VTT_RIGHT_PROFILE_COLLAPSE,
  VTT_RIGHT_PROFILE_EXPAND,
} from '../../util/animations/viewTransitionTypes.ts';
import { areDeepEqual } from '../../util/areDeepEqual';
import { areRecordsShallowEqual } from '../../util/areShallowEqual';
import { IS_TOUCH_ENV } from '../../util/browser/windowEnvironment';
import buildClassName from '../../util/buildClassName';
import { captureEvents, SwipeDirection } from '../../util/captureEvents';
import { isUserId } from '../../util/entities/ids';
import { getGridCornerClassName } from '../../util/gridCorners';
import { buildCollectionByKey } from '../../util/iteratees.ts';
import { MEMO_EMPTY_ARRAY } from '../../util/memo';
import { resolveTransitionName } from '../../util/resolveTransitionName.ts';
import { openStoryMediaPicker } from '../../util/storyPosting';
import { LOCAL_TGS_URLS } from '../common/helpers/animatedAssets';
import renderText from '../common/helpers/renderText';
import { getSenderName } from '../left/search/helpers/getSenderName';

import { useViewTransition } from '../../hooks/animations/useViewTransition';
import { useVtn } from '../../hooks/animations/useVtn.ts';
import usePeerStoriesPolling from '../../hooks/polling/usePeerStoriesPolling';
import useTopOverscroll from '../../hooks/scroll/useTopOverscroll.tsx';
import useCurrentOrPrev from '../../hooks/useCurrentOrPrev';
import useEffectWithPrevDeps from '../../hooks/useEffectWithPrevDeps';
import useFlag from '../../hooks/useFlag';
import { useIntersectionObserver } from '../../hooks/useIntersectionObserver';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useMediaTransition from '../../hooks/useMediaTransition';
import useSyncEffect from '../../hooks/useSyncEffect';
import useSyncEffectWithPrevDeps from '../../hooks/useSyncEffectWithPrevDeps.ts';
import useStoryFileDrop from '../story/hooks/useStoryFileDrop';
import useAsyncRendering from './hooks/useAsyncRendering';
import useProfileState from './hooks/useProfileState';
import useProfileViewportIds from './hooks/useProfileViewportIds';
import useTransitionFixes from './hooks/useTransitionFixes';

import AnimatedIconWithPreview from '../common/AnimatedIconWithPreview';
import Audio from '../common/Audio';
import Avatar from '../common/Avatar';
import Document from '../common/Document';
import SavedGift from '../common/gift/SavedGift';
import GroupChatInfo from '../common/GroupChatInfo';
import Media from '../common/Media';
import NothingFound from '../common/NothingFound';
import PreviewMedia from '../common/PreviewMedia';
import PrivateChatInfo from '../common/PrivateChatInfo';
import ChatExtra from '../common/profile/ChatExtra';
import ProfileInfo from '../common/profile/ProfileInfo.tsx';
import ProfilePoll from '../common/ProfilePoll';
import WebLink from '../common/WebLink';
import Island from '../gili/layout/Island';
import Row, { RowDividerInset } from '../gili/layout/Row';
import Surface from '../gili/layout/Surface';
import ChatList from '../left/main/ChatList';
import MediaStory from '../story/MediaStory';
import Button from '../ui/Button';
import FloatingActionButton from '../ui/FloatingActionButton';
import InfiniteScroll from '../ui/InfiniteScroll';
import Link from '../ui/Link';
import ListItem, { type MenuItemContextAction } from '../ui/ListItem';
import Spinner from '../ui/Spinner';
import TabList, { type TabWithProperties } from '../ui/TabList';
import Transition from '../ui/Transition';
import StarGiftCollectionList from './gifts/StarGiftCollectionList';
import StoryAlbumList from './stories/StoryAlbumList';

import styles from './Profile.module.scss';

type OwnProps = {
  chatId: string;
  threadId?: ThreadId;
  profileState: ProfileState;
  isMobile?: boolean;
  isActive: boolean;
  onProfileStateChange: (state: ProfileState) => void;
  onProfileExpandedChange?: (isExpanded: boolean) => void;
};

type StateProps = {
  monoforumChannel?: ApiChat;
  linkedCommunity?: ApiChat;
  linkedCommunityChatsCount?: number;
  theme: ThemeKey;
  isChannel?: boolean;
  isBot?: boolean;
  currentUserId?: string;
  messagesById?: Record<number, ApiMessage>;
  foundIds?: number[];
  mediaSearchType?: SharedMediaType;
  hasCommonChatsTab?: boolean;
  hasStoriesTab?: boolean;
  hasMembersTab?: boolean;
  hasPreviewMediaTab?: boolean;
  hasGiftsTab?: boolean;
  areProfileTabsKnown?: boolean;
  gifts?: ApiSavedStarGift[];
  storyAlbums?: ApiStoryAlbum[];
  giftCollections?: ApiStarGiftCollection[];
  areMembersHidden?: boolean;
  canAddMembers?: boolean;
  canPostStories?: boolean;
  canDeleteMembers?: boolean;
  members?: ApiChatMember[];
  adminMembersById?: Record<string, ApiChatMember>;
  commonChatIds?: string[];
  storyIds?: number[];
  pinnedStoryIds?: number[];
  archiveStoryIds?: number[];
  storyByIds?: Record<number, ApiTypeStory>;
  selectedStoryAlbumId: ProfileCollectionKey;
  activeCollectionId: ProfileCollectionKey;
  giftsFilter?: any;
  chatsById?: Record<string, ApiChat>;
  usersById?: Record<string, ApiUser>;
  userStatusesById?: Record<string, ApiUserStatus>;
  isRightColumnShown: boolean;
  isRestricted?: boolean;
  activeDownloads: TabState['activeDownloads'];
  isChatProtected?: boolean;
  chatInfo: TabState['chatInfo'];
  animationLevel: AnimationLevel;
  shouldWarnAboutFiles?: boolean;
  similarChannels?: string[];
  similarBots?: string[];
  botPreviewMedia?: ApiBotPreviewMedia[];
  isCurrentUserPremium?: boolean;
  limitSimilarPeers: number;
  isTopicInfo?: boolean;
  isSavedDialog?: boolean;
  isSavedMessages?: boolean;
  isSynced?: boolean;
  hasAvatar?: boolean;
  peerFullInfo?: ApiUserFullInfo | ApiChatFullInfo;
  canUpdateMainTab?: boolean;
  canAutoPlayGifs?: boolean;
};

type LocalTabProps = {
  type: ProfileTabType;
  key: RegularLangKey;
};

type TabWithPropertiesAndType = TabWithProperties & {
  type: ProfileTabType;
};

const TABS: LocalTabProps[] = [
  { type: 'media', key: 'ProfileTabMedia' },
  { type: 'documents', key: 'ProfileTabFiles' },
  { type: 'links', key: 'ProfileTabLinks' },
  { type: 'audio', key: 'ProfileTabMusic' },
  { type: 'gif', key: 'ProfileTabGifs' },
];

const CONTENT_PANEL_SHOW_DELAY = 300;
const HIDDEN_RENDER_DELAY = 1000;
const INTERSECTION_THROTTLE = 500;
const NESTED_CONTENT_SELECTOR = (
  `.Transition > .Transition_slide-active > .Transition > .Transition_slide-active > .${styles.content}`
);

const VALID_CHANNEL_MAIN_TAB_TYPES = new Set<StringAutocomplete<ApiProfileTab>>([
  'stories', 'gifts', 'media', 'documents', 'audio', 'voice', 'links', 'gif',
]);
const VALID_USER_MAIN_TAB_TYPES = new Set<StringAutocomplete<ApiProfileTab>>([
  'stories', 'gifts',
]);
const SHARED_MEDIA_TYPES = new Set<StringAutocomplete<SharedMediaType>>([
  'media', 'documents', 'links', 'audio', 'voice', 'gif', 'polls',
]);
const NON_ISLAND_TABS = new Set<ProfileTabType>([
  'media', 'gif', 'stories', 'storiesArchive', 'previewMedia', 'gifts', 'polls',
]);
const MESSAGE_BASED_TABS = new Set<ProfileTabType>([
  'media', 'gif', 'documents', 'links', 'audio', 'voice', 'polls',
]);
const VIRTUALIZED_TABS = new Set<ProfileTabType>([
  'media', 'gif', 'documents', 'links', 'audio',
  'voice', 'polls', 'members', 'commonChats', 'stories', 'storiesArchive',
]);

const CONTENT_LIST_CLASS: Record<string, string> = {
  media: styles.mediaList,
  documents: styles.documentsList,
  links: styles.linksList,
  audio: styles.audioList,
  voice: styles.voiceList,
  polls: styles.pollsList,
  gif: styles.gifList,
  stories: styles.storiesList,
  storiesArchive: styles.storiesArchiveList,
  previewMedia: styles.previewMediaList,
  gifts: styles.giftsList,
  members: styles.membersList,
  commonChats: styles.commonChatsList,
  similarChannels: styles.similarChannelsList,
  similarBots: styles.similarBotsList,
};

type StablePick<K extends PropertyKey, T> = {
  source: Record<K, T>;
  picked: Record<K, T>;
};

const FOUND_MESSAGES = new WeakMap<readonly number[], StablePick<number, ApiMessage>>();
const MEMBER_USERS = new WeakMap<readonly ApiChatMember[], StablePick<string, ApiUser>>();
const MEMBER_STATUSES = new WeakMap<readonly ApiChatMember[], StablePick<string, ApiUserStatus>>();

const Profile = ({
  chatId,
  isActive,
  threadId,
  chatInfo,
  profileState,
  theme,
  monoforumChannel,
  linkedCommunity,
  linkedCommunityChatsCount,
  isChannel,
  isBot,
  currentUserId,
  messagesById,
  foundIds,
  storyIds,
  pinnedStoryIds,
  archiveStoryIds,
  storyByIds,
  selectedStoryAlbumId,
  activeCollectionId,
  giftsFilter,
  mediaSearchType,
  hasCommonChatsTab,
  hasStoriesTab,
  hasMembersTab,
  hasPreviewMediaTab,
  hasGiftsTab,
  areProfileTabsKnown,
  gifts,
  storyAlbums,
  giftCollections,
  botPreviewMedia,
  areMembersHidden,
  canAddMembers,
  canPostStories,
  canDeleteMembers,
  commonChatIds,
  members,
  adminMembersById,
  usersById,
  userStatusesById,
  chatsById,
  isRightColumnShown,
  isRestricted,
  activeDownloads,
  isChatProtected,
  animationLevel,
  shouldWarnAboutFiles,
  similarChannels,
  similarBots,
  isCurrentUserPremium,
  limitSimilarPeers,
  isTopicInfo,
  isSavedDialog,
  isSavedMessages,
  isSynced,
  hasAvatar,
  peerFullInfo,
  canUpdateMainTab,
  canAutoPlayGifs,
  onProfileStateChange,
  onProfileExpandedChange,
}: OwnProps & StateProps) => {
  const {
    setSharedMediaSearchType,
    loadMoreMembers,
    loadCommonChats,
    openChat,
    searchSharedMediaMessages,
    openMediaViewer,
    openAudioPlayer,
    focusMessage,
    setNewChatMembersDialogState,
    loadPeerProfileStories,
    loadStoriesArchive,
    openPremiumModal,
    loadChannelRecommendations,
    loadBotRecommendations,
    loadPreviewMedias,
    loadPeerSavedGifts,
    resetGiftProfileFilter,
    loadStarGiftCollections,
    loadStoryAlbums,
    resetSelectedStoryAlbum,
    changeProfileTab,
    setMainProfileTab,
    openEditRankModal,
    openDeleteMemberModal,
    loadFullCommunity,
    openCommunityPanel,
  } = getActions();

  const containerRef = useRef<HTMLDivElement>();
  const transitionRef = useRef<HTMLDivElement>();

  const shouldSkipTransitionRef = useRef(false);

  const lang = useLang();

  const [isGiftTransitionEnabled, enableGiftTransition, disableGiftTransition] = useFlag();

  const isClosed = !chatInfo.isOpen;
  const { profileTab, forceScrollProfileTab, isOwnProfile } = chatInfo;

  const profileId = isSavedDialog ? String(threadId) : chatId;
  const isGeneralSavedMessages = isSavedMessages && !isSavedDialog;
  const [isProfileExpanded, expandProfile, collapseProfile] = useFlag();

  useEffect(() => {
    onProfileExpandedChange?.(isProfileExpanded);
  }, [isProfileExpanded, onProfileExpandedChange]);

  const isUser = isUserId(chatId);
  const validMainTabTypes = isUser ? VALID_USER_MAIN_TAB_TYPES : VALID_CHANNEL_MAIN_TAB_TYPES;
  const mainTab = peerFullInfo?.mainTab;

  const tabs = useMemo(() => {
    const arr: LocalTabProps[] = [];
    if (isGeneralSavedMessages) {
      arr.push({ type: 'dialogs', key: 'ProfileTabSavedDialogs' });
    }

    if (hasStoriesTab) {
      arr.push({ type: 'stories', key: 'ProfileTabStories' });
    }

    if (hasGiftsTab && !isChannel) {
      arr.push({ type: 'gifts', key: 'ProfileTabGifts' });
    }

    if (hasStoriesTab && isOwnProfile) {
      arr.push({ type: 'storiesArchive', key: 'ProfileTabStoriesArchive' });
    }

    if (hasMembersTab && !isOwnProfile) {
      arr.push({ type: 'members', key: 'ProfileTabMembers' });
    }

    if (hasPreviewMediaTab && !isOwnProfile) {
      arr.push({ type: 'previewMedia', key: 'ProfileTabBotPreview' });
    }

    if (!isOwnProfile) {
      arr.push(...TABS);
    }

    // Channels show gifts after files
    if (hasGiftsTab && isChannel) {
      const filesTabIndex = arr.findIndex((tab) => tab.type === 'documents');
      arr.splice(filesTabIndex + 1, 0, { type: 'gifts', key: 'ProfileTabGifts' });
    }

    // Voice messages filter currently does not work in forum topics. Return it when it's fixed on the server side.
    if (!isTopicInfo && !isOwnProfile) {
      arr.push({ type: 'voice', key: 'ProfileTabVoice' });
    }

    if (!isOwnProfile) {
      arr.push({ type: 'polls', key: 'ProfileTabPolls' });
    }

    if (hasCommonChatsTab && !isOwnProfile) {
      arr.push({ type: 'commonChats', key: 'ProfileTabSharedGroups' });
    }

    if (isChannel && similarChannels?.length && !isOwnProfile) {
      arr.push({ type: 'similarChannels', key: 'ProfileTabSimilarChannels' });
    }

    if (isBot && similarBots?.length && !isOwnProfile) {
      arr.push({ type: 'similarBots', key: 'ProfileTabSimilarBots' });
    }

    // Fallback to prevent errors in edge cases
    // TODO: Handle no tabs case, skip shared media block
    if (!arr.length) {
      arr.push(TABS[0]);
    }

    if (mainTab) {
      const mainTabIndex = arr.findIndex((tab) => tab.type === mainTab);
      if (mainTabIndex !== -1) {
        const newFirstTab = arr[mainTabIndex];
        arr.splice(mainTabIndex, 1);
        arr.unshift(newFirstTab);
      }
    }

    return arr.map((tab) => {
      const contextActions: MenuItemContextAction[] | undefined = canUpdateMainTab && mainTab !== tab.type
        && validMainTabTypes.has(tab.type) ? [{
          title: lang('ProfileMenuSetMainTab'),
          icon: 'reorder-tabs',
          handler: () => {
            setMainProfileTab({ chatId, tab: tab.type as ApiProfileTab });
          },
        }] : undefined;

      return {
        type: tab.type,
        title: lang(tab.key),
        testId: `profile-tab-${tab.type}`,
        contextActions,
      } satisfies TabWithPropertiesAndType;
    });
  }, [
    isGeneralSavedMessages, hasStoriesTab, hasGiftsTab, hasMembersTab, hasPreviewMediaTab,
    isTopicInfo,
    hasCommonChatsTab, isChannel, isBot, similarChannels?.length, similarBots?.length, lang, isOwnProfile,
    mainTab, chatId, canUpdateMainTab, validMainTabTypes,
  ]);

  const [allowAutoScrollToTabs, startAutoScrollToTabsIfNeeded, stopAutoScrollToTabs] = useFlag(false);

  const setActiveTab = useLastCallback((type: ProfileTabType) => {
    if (isClosed) return;
    changeProfileTab({ profileTab: type });
    setSharedMediaSearchType({ mediaType: SHARED_MEDIA_TYPES.has(type) ? type as SharedMediaType : undefined });
  });

  const isSharedMediaReady = Boolean(profileTab || areProfileTabsKnown);
  const { ref: sharedMediaTabsRef } = useMediaTransition({ hasMediaData: isSharedMediaReady });
  const { ref: sharedMediaRef } = useMediaTransition({ hasMediaData: isSharedMediaReady });

  useEffect(() => {
    if (isClosed) return;
    if (profileTab) {
      if (forceScrollProfileTab) {
        changeProfileTab({ profileTab, shouldScrollTo: undefined });
      }
      return;
    }

    if (!areProfileTabsKnown) return;

    setActiveTab(tabs[0].type); // Set default tab
  }, [isClosed, profileTab, tabs, forceScrollProfileTab, areProfileTabsKnown]);

  const handleSwitchTab = useLastCallback((index: number) => {
    startAutoScrollToTabsIfNeeded();
    setActiveTab(tabs[index].type);
  });

  useEffect(() => {
    if (hasPreviewMediaTab && !botPreviewMedia) {
      loadPreviewMedias({ botId: chatId });
    }
  }, [chatId, botPreviewMedia, hasPreviewMediaTab]);

  useEffect(() => {
    if (isChannel && !similarChannels && isSynced) {
      loadChannelRecommendations({ chatId });
    }
  }, [chatId, isChannel, similarChannels, isSynced]);

  useEffect(() => {
    if (isBot && !similarBots && isSynced) {
      loadBotRecommendations({ userId: chatId });
    }
  }, [chatId, isBot, similarBots, isSynced]);

  useEffect(() => {
    if (isActive && linkedCommunity && linkedCommunityChatsCount === undefined) {
      loadFullCommunity({ communityId: linkedCommunity.id });
    }
  }, [isActive, linkedCommunity, linkedCommunityChatsCount]);

  const handleOpenLinkedCommunity = useLastCallback(() => {
    if (!linkedCommunity) return;
    openCommunityPanel({ communityId: linkedCommunity.id });
  });

  useEffect(() => {
    resetSelectedStoryAlbum();
  }, [chatId]);

  useSyncEffect(() => {
    enableGiftTransition();
  }, [giftsFilter]);

  useSyncEffect(() => {
    disableGiftTransition();
  }, [gifts]);

  useEffect(() => {
    if (hasGiftsTab && isSynced) {
      loadStarGiftCollections({ peerId: chatId });
      loadStoryAlbums({ peerId: chatId });
    }
  }, [chatId, hasGiftsTab, isSynced]);

  const [renderingGifts, setRenderingGifts] = useState(gifts);
  const { startViewTransition } = useViewTransition();
  const { createVtnStyle } = useVtn();

  const membersById = useMemo(() => {
    return members && buildCollectionByKey(members, 'userId');
  }, [members]);

  const giftIds = useMemo(() => renderingGifts?.map((gift) => getSavedGiftKey(gift)), [renderingGifts]);

  const activeTabIndex = useMemo(() => {
    const index = tabs.findIndex(({ type }) => type === profileTab);
    return index === -1 ? 0 : index;
  }, [profileTab, tabs]);

  // Reset skip transition flag from previous render
  if (shouldSkipTransitionRef.current) {
    shouldSkipTransitionRef.current = false;
  }

  useSyncEffectWithPrevDeps(([prevProfileTab, prevActiveTabIndex]) => {
    if (prevProfileTab === profileTab && prevActiveTabIndex !== activeTabIndex) {
      shouldSkipTransitionRef.current = true;
    }
  }, [profileTab, activeTabIndex]);

  const tabType = tabs[activeTabIndex].type;
  const handleLoadCommonChats = useLastCallback(() => {
    if (!isSynced) return;
    loadCommonChats({ userId: chatId });
  });
  const handleLoadPeerStories = useLastCallback(({ offsetId }: { offsetId: number }) => {
    loadPeerProfileStories({ peerId: chatId, offsetId });
  });
  const handleLoadStoriesArchive = useLastCallback(({ offsetId }: { offsetId: number }) => {
    loadStoriesArchive({ peerId: chatId, offsetId });
  });
  const handleLoadGifts = useLastCallback(() => {
    loadPeerSavedGifts({ peerId: chatId });
  });
  const handleLoadMoreMembers = useLastCallback(() => {
    if (!isSynced) return;
    loadMoreMembers({ chatId });
  });

  useEffectWithPrevDeps(([prevGifts]) => {
    if (areDeepEqual(gifts, prevGifts)) {
      return;
    }

    if (!gifts || !prevGifts || !isGiftTransitionEnabled) {
      setRenderingGifts(gifts);
      return;
    }

    const prevGiftIds = prevGifts.map((gift) => getSavedGiftKey(gift));
    const newGiftIds = gifts.map((gift) => getSavedGiftKey(gift));
    const hasOrderChanged = prevGiftIds.some((id, index) => id !== newGiftIds[index]);

    if (hasOrderChanged) {
      startViewTransition(VTT_PROFILE_GIFTS, () => {
        setRenderingGifts(gifts);
      });
    } else {
      setRenderingGifts(gifts);
    }
  }, [gifts, startViewTransition, isGiftTransitionEnabled]);

  const [scrollToTopKey, setScrollToTopKey] = useState(0);
  const handleScrollToTop = useLastCallback(() => {
    setScrollToTopKey(scrollToTopKey + 1);
  });

  const [resultType, viewportIds, getMore, noProfileInfo] = useProfileViewportIds({
    loadMoreMembers: handleLoadMoreMembers,
    searchMessages: searchSharedMediaMessages,
    loadStories: handleLoadPeerStories,
    loadStoriesArchive: handleLoadStoriesArchive,
    loadMoreGifts: handleLoadGifts,
    loadCommonChats: handleLoadCommonChats,
    tabType,
    mediaSearchType,
    groupChatMembers: members,
    commonChatIds,
    usersById,
    userStatusesById,
    chatsById,
    chatMessages: messagesById,
    foundIds,
    threadId,
    storyIds,
    giftIds,
    pinnedStoryIds,
    archiveStoryIds,
    similarChannels,
    similarBots,
    scrollToTopKey,
  });

  const shouldWrapInIsland = !NON_ISLAND_TABS.has(resultType);
  const isVirtualized = VIRTUALIZED_TABS.has(resultType);

  useEffect(() => {
    if (getMore && !viewportIds && isSynced) {
      getMore({ direction: LoadMoreDirection.Backwards });
    }
  }, [getMore, viewportIds, resultType, mediaSearchType, isSynced]);

  const shouldRenderProfileInfo = !noProfileInfo && !isSavedMessages;

  const isFirstTab = tabs[0].type === resultType;
  const activeKey = tabs.findIndex(({ type }) => type === resultType);

  const [isGiftCollectionsShowed, markGiftCollectionsShowed, unmarkGiftCollectionsShowed] = useFlag(false);
  const [isStoryAlbumsShowed, markStoryAlbumsShowed, unmarkStoryAlbums] = useFlag(false);

  const hasGiftsCollections = giftCollections && giftCollections.length > 0;
  const hasStoryAlbums = storyAlbums && storyAlbums.length > 0;
  const isGiftsResult = resultType === 'gifts';
  const isStoriesResult = resultType === 'stories';
  const shouldShowContentPanel = (isGiftsResult && hasGiftsCollections) || (isStoriesResult && hasStoryAlbums);

  useEffect(() => {
    const timers: number[] = [];
    if (hasGiftsCollections) {
      timers.push(window.setTimeout(markGiftCollectionsShowed, CONTENT_PANEL_SHOW_DELAY));
    } else {
      unmarkGiftCollectionsShowed();
    }

    if (hasStoryAlbums) {
      timers.push(window.setTimeout(markStoryAlbumsShowed, CONTENT_PANEL_SHOW_DELAY));
    } else {
      unmarkStoryAlbums();
    }

    return () => timers.forEach(clearTimeout);
  }, [hasGiftsCollections, hasStoryAlbums, markGiftCollectionsShowed, markStoryAlbumsShowed]);

  usePeerStoriesPolling(resultType === 'members' ? viewportIds as string[] : undefined);

  const handleStopAutoScrollToTabs = useLastCallback(() => {
    stopAutoScrollToTabs();
  });

  const handleExpandProfile = useLastCallback(() => {
    if (isProfileExpanded) return;
    startViewTransition(VTT_RIGHT_PROFILE_EXPAND, () => {
      expandProfile();
    });
  });

  const handleCollapseProfile = useLastCallback(() => {
    if (!isProfileExpanded) return;
    startViewTransition(VTT_RIGHT_PROFILE_COLLAPSE, () => {
      collapseProfile();
    });
  });

  const { handleScroll } = useProfileState({
    containerRef,
    tabType: resultType,
    profileState,
    hasProfileInfo: !isSavedMessages,
    forceScrollProfileTab,
    allowAutoScrollToTabs,
    onProfileStateChange,
    handleStopAutoScrollToTabs,
    onScrollToTop: handleScrollToTop,
  });

  useTransitionFixes(containerRef);

  const { observe: observeIntersectionForMedia } = useIntersectionObserver({
    rootRef: containerRef,
    throttleMs: INTERSECTION_THROTTLE,
  });

  const handleAddStoryClick = useLastCallback(() => {
    openStoryMediaPicker(chatId);
  });

  const canAddStory = canPostStories && isOwnProfile && resultType === 'stories';
  const {
    isDragOver: isStoryDragOver,
    handleDragOver: handleStoryDragOver,
    handleDragLeave: handleStoryDragLeave,
    handleDrop: handleStoryDrop,
  } = useStoryFileDrop(chatId);

  const handleNewMemberDialogOpen = useLastCallback(() => {
    setNewChatMembersDialogState({ newChatMembersProgress: NewChatMembersProgress.InProgress });
  });

  const handleSelectMedia = useLastCallback((messageId: number, messageChatId: string, mediaIndex?: number) => {
    openMediaViewer({
      chatId: profileId,
      threadId: MAIN_THREAD_ID,
      messageId,
      mediaIndex,
      origin: MediaViewerOrigin.SharedMedia,
    });
  });

  const handleSelectPreviewMedia = useLastCallback((index: number) => {
    openMediaViewer({
      standaloneMedia: botPreviewMedia?.flatMap((item) => item?.content.photo
        || item?.content.video).filter(Boolean),
      origin: MediaViewerOrigin.PreviewMedia,
      mediaIndex: index,
    });
  });

  const handlePlayAudio = useLastCallback((messageId: number, messageChatId: string, documentId?: string) => {
    openAudioPlayer({
      item: {
        type: 'message', chatId: messageChatId, threadId: threadId ?? MAIN_THREAD_ID, messageId, documentId,
      },
    });
  });

  const handleMemberClick = useLastCallback((id: string) => {
    openChat({ id });
  });

  const handleMessageFocus = useLastCallback((message: ApiMessage) => {
    focusMessage({ chatId: message.chatId, messageId: message.id });
  });

  const getMessageContextActions = useMemo(() => {
    const title = lang('FocusMessage');
    const actionsByMessage = new WeakMap<ApiMessage, MenuItemContextAction[]>();

    return (message: ApiMessage) => {
      let actions = actionsByMessage.get(message);
      if (!actions) {
        actions = [{
          title,
          icon: 'show-message',
          handler: () => {
            handleMessageFocus(message);
          },
        }];
        actionsByMessage.set(message, actions);
      }

      return actions;
    };
  }, [lang]);

  const handleResetGiftsFilter = useLastCallback(() => {
    resetGiftProfileFilter({ peerId: chatId });
  });

  useTopOverscroll({
    containerRef,
    onOverscroll: handleExpandProfile,
    onReset: handleCollapseProfile,
    isOverscrolled: isProfileExpanded,
    isDisabled: !hasAvatar || !shouldRenderProfileInfo,
  });

  useEffect(() => {
    if (!transitionRef.current || !IS_TOUCH_ENV) {
      return undefined;
    }

    return captureEvents(transitionRef.current, {
      selectorToPreventScroll: '.Profile',
      onSwipe: (e, direction) => {
        if (direction === SwipeDirection.Left) {
          const nextIndex = Math.min(activeTabIndex + 1, tabs.length - 1);
          setActiveTab(tabs[nextIndex].type);
          return true;
        } else if (direction === SwipeDirection.Right) {
          const nextIndex = Math.max(0, activeTabIndex - 1);
          setActiveTab(tabs[nextIndex].type);
          return true;
        }

        return false;
      },
    });
  }, [activeTabIndex, tabs]);

  let renderingDelay;
  // @optimization Used to unparallelize rendering of message list and profile media
  if (isFirstTab) {
    renderingDelay = !isRightColumnShown ? HIDDEN_RENDER_DELAY : 0;
    // @optimization Used to delay first render of secondary tabs while animating
  } else if ((!viewportIds && !botPreviewMedia) || (!gifts?.length && resultType === 'gifts')) {
    renderingDelay = SLIDE_TRANSITION_DURATION;
  }

  const canRenderContent = useAsyncRendering([chatId, threadId, resultType,
    activeTabIndex, activeCollectionId, selectedStoryAlbumId], renderingDelay);
  // Tab switches re-run the content delay, which must not restart the header video
  const canPlayProfileVideo = Boolean(useCurrentOrPrev(canRenderContent || undefined, true));

  function getMemberContextAction(memberId: string): MenuItemContextAction[] | undefined {
    const global = getGlobal();
    const member = adminMembersById?.[memberId] || membersById?.[memberId];
    const canEditRank = member && selectCanEditRank(global, {
      chatId,
      userId: memberId,
      isAdmin: member?.isAdmin,
      isOwner: member?.isOwner,
    });

    const actions: MenuItemContextAction[] = [];

    if (memberId !== currentUserId && canDeleteMembers) {
      actions.push({
        title: lang('ContextRemoveFromGroup'),
        icon: 'stop',
        handler: () => {
          openDeleteMemberModal({ chatId, peerId: memberId });
        },
      });
    }

    if (canEditRank) {
      actions.push({
        title: lang('MemberContextEditRank'),
        icon: 'tag',
        handler: () => {
          openEditRankModal({
            chatId,
            userId: memberId,
            isAdmin: member?.isAdmin,
            isOwner: member?.isOwner,
            rank: member?.rank,
          });
        },
      });
    }

    if (actions.length === 0) {
      return undefined;
    }

    return actions;
  }

  function renderNothingFoundGiftsWithFilter() {
    return (
      <div className={styles.nothingFoundGifts}>
        <AnimatedIconWithPreview
          size={160}
          tgsUrl={LOCAL_TGS_URLS.SearchingDuck}
          nonInteractive
          noLoop
        />
        <div className={styles.description}>
          {lang('GiftSearchEmpty')}
        </div>
        <Link
          className="date"
          onClick={handleResetGiftsFilter}
        >
          {lang('GiftSearchReset')}
        </Link>
      </div>
    );
  }

  const shouldWrapInInfiniteScroll = shouldWrapInIsland && resultType !== 'dialogs';
  const shouldUseTransitionForContent = resultType === 'stories' || resultType === 'gifts';

  function wrapInInfiniteScroll(content: TeactNode) {
    const listClass = CONTENT_LIST_CLASS[resultType];
    const itemSelector = shouldUseTransitionForContent
      ? `.${listClass} > .Transition_slide-active .${listClass} > .scroll-item`
      : `.${listClass} > .scroll-item`;

    return (
      <InfiniteScroll
        items={canRenderContent ? viewportIds : undefined}
        itemSelector={itemSelector}
        preloadBackwards={canRenderContent ? getPreloadSlice(resultType) : 0}
        sensitiveArea={PROFILE_SENSITIVE_AREA}
        scrollContainerClosest=".Profile"
        noScrollRestore={!isVirtualized}
        noScrollRestoreOnTop
        noFastList
        onLoadMore={getMore}
      >
        {content}
      </InfiniteScroll>
    );
  }

  function wrapInIsland(content: TeactNode, className?: string) {
    if (!shouldWrapInIsland) return content;

    const inner = shouldWrapInInfiniteScroll ? wrapInInfiniteScroll(content) : content;

    return (
      <div className={styles.sharedMediaIslandContainer}>
        <Island className={buildClassName(styles.sharedMediaIsland, 'custom-scroll', className)}>
          {inner}
        </Island>
      </div>
    );
  }

  function renderContent() {
    if (resultType === 'dialogs') {
      return wrapInIsland(
        <ChatList
          className={styles.savedDialogs}
          folderType="saved"
          isActive
          noAbsolutePositioning
          noVirtualization
          noScrollRestore
          noFastList
          scrollContainerClosest=".Profile"
        />,
        styles.savedDialogsIsland,
      );
    }

    const needsMessages = MESSAGE_BASED_TABS.has(resultType);
    const noContent = (!viewportIds && !botPreviewMedia) || !canRenderContent || (needsMessages && !messagesById);
    const noSpinner = isFirstTab && !canRenderContent;

    if (shouldWrapInIsland) {
      return renderSpinnerOrContent(noContent, noSpinner);
    }

    return (
      <div className={styles.sharedMediaIslandContainer}>
        {renderCategories()}
        {wrapInInfiniteScroll(renderSpinnerOrContent(noContent, noSpinner))}
      </div>
    );
  }

  function renderCategories() {
    if (resultType === 'gifts') {
      return (
        <div
          className={buildClassName(
            styles.contentCategoriesPanel,
            !shouldShowContentPanel && styles.hiddenPanel,
            isGiftCollectionsShowed && styles.noTransition,
          )}
        >
          <StarGiftCollectionList peerId={chatId} />
        </div>
      );
    }

    if (resultType === 'stories') {
      return (
        <div
          className={buildClassName(
            styles.contentCategoriesPanel,
            !shouldShowContentPanel && styles.hiddenPanel,
            isStoryAlbumsShowed && styles.noTransition,
          )}
        >
          <StoryAlbumList peerId={chatId} />
        </div>
      );
    }

    return undefined;
  }

  function getViewportMediaItems() {
    return (viewportIds as SharedMediaKey[]).flatMap((key) => {
      const { messageId, mediaIndex } = parseSharedMediaKey(key);
      const sourceMessage = messagesById?.[messageId];
      const message = sourceMessage && mediaIndex !== undefined
        ? getRichMediaMessage(sourceMessage, mediaIndex)
        : sourceMessage;

      return message ? [{ key, message, mediaIndex }] : [];
    });
  }

  function renderSpinnerOrContentBase(noContent: boolean, noSpinner: boolean) {
    if (noContent) {
      const forceRenderHiddenMembers = Boolean(resultType === 'members' && areMembersHidden);

      return (
        <div
          className={buildClassName(styles.content, styles.emptyList)}
        >
          {!noSpinner && !forceRenderHiddenMembers && <Spinner />}
          {forceRenderHiddenMembers && <NothingFound text={lang('ChatMemberListNoAccess')} />}
        </div>
      );
    }

    const isViewportIdsEmpty = viewportIds && !viewportIds?.length;

    if (isViewportIdsEmpty && resultType === 'gifts') {
      return renderNothingFoundGiftsWithFilter();
    }

    if (isViewportIdsEmpty) {
      let text: string;

      switch (resultType) {
        case 'members':
          text = areMembersHidden ? lang('ChatMemberListNoAccess') : lang('NoMembersFound');
          break;
        case 'commonChats':
          text = lang('NoGroupsInCommon');
          break;
        case 'documents':
          text = lang('MediaFileEmpty');
          break;
        case 'links':
          text = lang('MediaLinkEmpty');
          break;
        case 'audio':
          text = lang('MediaSongEmpty');
          break;
        case 'voice':
          text = lang('MediaAudioEmpty');
          break;
        case 'polls':
          text = lang('ProfilePollsEmpty');
          break;
        case 'stories':
          text = lang('StoryListSavedEmptyStateTitle');
          break;
        case 'storiesArchive':
          text = lang('StoryListArchivedEmptyStateTitle');
          break;
        case 'gif':
          text = lang('MediaGifEmpty');
          break;
        default:
          text = lang('SharedMediaEmptyTitle');
      }

      return (
        <div className={buildClassName(styles.content, styles.emptyList)}>
          <NothingFound text={text} />
        </div>
      );
    }

    if (!messagesById) {
      // A TypeScript assertion, should never be really reached
      return;
    }

    const noTransition = resultType === 'gifts' ? isGiftCollectionsShowed
      : resultType === 'stories' ? isStoryAlbumsShowed : false;
    const contentEl = (
      <div
        className={buildClassName(
          styles.content,
          CONTENT_LIST_CLASS[resultType],
          shouldShowContentPanel && styles.showContentPanel,
          noTransition && styles.noTransition,
        )}
        dir={lang.isRtl && (resultType === 'media' || resultType === 'gif') ? 'rtl' : undefined}
        teactFastList
      >
        {resultType === 'media' || resultType === 'gif' ? (
          getViewportMediaItems().map(({ key, message, mediaIndex }, i, items) => (
            <Media
              key={key}
              message={message}
              mediaIndex={mediaIndex}
              className={getGridCornerClassName(i, items.length)}
              isProtected={isChatProtected || message.isProtected}
              canAutoPlay={canAutoPlayGifs}
              observeIntersection={observeIntersectionForMedia}
              onClick={handleSelectMedia}
              contextActions={getMessageContextActions(message)}
            />
          ))
        ) : (resultType === 'stories' || resultType === 'storiesArchive') ? (
          (viewportIds as number[]).filter((id) => Boolean(storyByIds?.[id])).map((id, i, ids) => (
            <MediaStory
              teactOrderKey={i}
              key={`${resultType}_${id}`}
              className={getGridCornerClassName(i, ids.length)}
              story={storyByIds![id]}
              isArchive={resultType === 'storiesArchive'}
            />
          ))
        ) : resultType === 'documents' ? (
          getViewportMediaItems().map(({ key, message, mediaIndex }) => (
            <Document
              key={key}
              id={`shared-media${getMessageHtmlId(message.id, mediaIndex)}`}
              document={getMessageDocument(message)!}
              datetime={message.date}
              fileSize="small"
              className="scroll-item"
              noDownload={isChatProtected || message.isProtected}
              isDownloading={getIsDownloading(activeDownloads, getMessageDocument(message)!)}
              observeIntersection={observeIntersectionForMedia}
              onDateClick={handleMessageFocus}
              message={message}
              shouldWarnAboutFiles={shouldWarnAboutFiles}
              mediaIndex={mediaIndex}
              onMediaClick={handleSelectMedia}
              contextActions={getMessageContextActions(message)}
            />
          ))
        ) : resultType === 'links' ? (
          (viewportIds as number[]).filter((id) => Boolean(messagesById[id])).map((id) => (
            <WebLink
              key={id}
              message={messagesById[id]}
              isProtected={isChatProtected || messagesById[id].isProtected}
              observeIntersection={observeIntersectionForMedia}
              contextActions={getMessageContextActions(messagesById[id])}
              onMessageClick={handleMessageFocus}
            />
          ))
        ) : resultType === 'audio' ? (
          getViewportMediaItems().map(({ key, message, mediaIndex }) => (
            <Audio
              key={key}
              theme={theme}
              message={message}
              mediaIndex={mediaIndex}
              variant="sharedMedia"
              threadId={threadId}
              date={message.date}
              className="scroll-item"
              onPlay={handlePlayAudio}
              onDateClick={handleMessageFocus}
              contextActions={getMessageContextActions(message)}
              canDownload={!isChatProtected && !message.isProtected}
              isDownloading={getIsDownloading(activeDownloads, message.content.audio!)}
            />
          ))
        ) : resultType === 'voice' ? (
          (viewportIds as number[]).filter((id) => Boolean(messagesById[id])).map((id) => {
            const global = getGlobal();
            const message = messagesById[id];

            const media = selectMessageDownloadableMedia(global, message)!;
            return (
              <Audio
                key={id}
                theme={theme}
                message={message}
                senderTitle={getSenderName(lang, message, chatsById!, usersById!)}
                variant="sharedMedia"
                threadId={threadId}
                date={message.date}
                className="scroll-item"
                onPlay={handlePlayAudio}
                onDateClick={handleMessageFocus}
                contextActions={getMessageContextActions(message)}
                canDownload={!isChatProtected && !message.isProtected}
                isDownloading={getIsDownloading(activeDownloads, media)}
              />
            );
          })
        ) : resultType === 'polls' ? (
          (viewportIds as number[]).filter((id) => Boolean(messagesById[id])).map((id) => (
            <ProfilePoll
              key={id}
              message={messagesById[id]}
              theme={theme}
              observeIntersection={observeIntersectionForMedia}
              contextActions={getMessageContextActions(messagesById[id])}
              onDateClick={handleMessageFocus}
            />
          ))
        ) : resultType === 'members' ? (
          (viewportIds as string[]).map((id, i) => (
            <ListItem
              key={id}
              teactOrderKey={i}
              className="chat-item-clickable contact-list-item scroll-item small-icon"
              testId={`profile-member-${id}`}
              onClick={() => handleMemberClick(id)}
              onFileHoverOpen={() => handleMemberClick(id)}
              contextActions={getMemberContextAction(id)}
              withPortalForMenu
            >
              <PrivateChatInfo
                userId={id}
                chatMemberOriginId={chatId}
                chatMember={adminMembersById?.[id] || membersById?.[id]}
                forceShowSelf
                withStory
              />
            </ListItem>
          ))
        ) : resultType === 'commonChats' ? (
          (viewportIds as string[]).map((id, i) => (
            <ListItem
              key={id}
              teactOrderKey={i}
              className="chat-item-clickable scroll-item small-icon"

              onClick={() => openChat({ id })}
            >
              <GroupChatInfo chatId={id} />
            </ListItem>
          ))
        ) : resultType === 'previewMedia' ? (
          botPreviewMedia!.map((media, i, arr) => (
            <PreviewMedia
              key={media.date}
              media={media}
              className={getGridCornerClassName(i, arr.length)}
              isProtected={isChatProtected}
              observeIntersection={observeIntersectionForMedia}
              onClick={handleSelectPreviewMedia}
              index={i}
            />
          ))
        ) : resultType === 'similarChannels' ? (
          <div key={resultType}>
            {(viewportIds as string[]).map((channelId, i) => (
              <ListItem
                key={channelId}
                teactOrderKey={i}
                className={buildClassName(
                  'chat-item-clickable search-result',
                  !isCurrentUserPremium && i === similarChannels!.length - 1 && 'blured',
                )}

                onClick={() => openChat({ id: channelId })}
              >
                <GroupChatInfo avatarSize="large" chatId={channelId} withFullInfo />
              </ListItem>
            ))}
            {!isCurrentUserPremium && (
              <>
                <Button
                  className={styles.showMoreChannels}
                  onClick={() => openPremiumModal()}
                  iconName="unlock-filled"
                  iconAlignment="end"
                >
                  {lang('UnlockSimilar')}
                </Button>
                <div className={styles.moreSimilar}>
                  {renderText(lang('MoreSimilarText', { limit: limitSimilarPeers }), ['simple_markdown'])}
                </div>
              </>
            )}
          </div>
        ) : resultType === 'similarBots' ? (
          <div key={resultType}>
            {(viewportIds as string[]).map((userId, i) => (
              <ListItem
                key={userId}
                teactOrderKey={i}
                className={buildClassName(
                  'chat-item-clickable search-result',
                  !isCurrentUserPremium && i === similarBots!.length - 1 && 'blured',
                )}

                onClick={() => openChat({ id: userId })}
              >
                <PrivateChatInfo
                  userId={userId}
                  avatarSize="medium"
                />
              </ListItem>
            ))}
            {!isCurrentUserPremium && (
              <>
                <Button className={styles.showMoreBots} onClick={() => openPremiumModal()} iconName="unlock-filled">
                  {lang('UnlockMoreSimilarBots')}
                </Button>
                <div className={styles.moreSimilar}>
                  {renderText(lang('MoreSimilarBotsDescription', { count: limitSimilarPeers }, {
                    withNodes: true,
                    withMarkdown: true,
                    pluralValue: limitSimilarPeers,
                  }))}
                </div>
              </>
            )}
          </div>
        ) : resultType === 'gifts' ? (
          (renderingGifts?.map((gift) => {
            return (
              <SavedGift
                peerId={chatId}
                key={getSavedGiftKey(gift)}
                className={styles.savedGift}
                style={createVtnStyle(getSavedGiftKey(gift))}
                gift={gift}
                observeIntersection={observeIntersectionForMedia}
              />
            );
          }))
        ) : undefined}
      </div>
    );

    return wrapInIsland(contentEl);
  }

  const contentTransitionKey = (() => {
    if (resultType === 'stories') {
      return selectedStoryAlbumId === 'all' ? 0 : selectedStoryAlbumId;
    }
    if (resultType === 'gifts') {
      return activeCollectionId === 'all' ? 0 : activeCollectionId;
    }
    return 0;
  })();

  function renderProfileInfo(peerId: string, isReady: boolean) {
    const linkedCommunityStatus = linkedCommunityChatsCount !== undefined
      ? lang('CommunityWithChats', {
        count: linkedCommunityChatsCount,
      }, { pluralValue: linkedCommunityChatsCount })
      : undefined;

    return (
      <div className={buildClassName(styles.profileInfo, 'profile-info')}>
        <ProfileInfo
          isExpanded={isProfileExpanded}
          isActive={isActive}
          isOwnProfile={isOwnProfile}
          peerId={peerId}
          canPlayVideo={isReady}
          isForMonoforum={Boolean(monoforumChannel)}
          onExpand={handleExpandProfile}
        />
        {linkedCommunity && (
          <Island className={styles.linkedCommunityIsland}>
            <Row
              before={(
                <Avatar
                  className={styles.linkedCommunityAvatar}
                  peer={linkedCommunity}
                  size="medium"
                />
              )}
              title={renderText(linkedCommunity.title)}
              titleClassName={!linkedCommunityStatus ? styles.linkedCommunityTitleOnly : undefined}
              titleDir="auto"
              subtitle={linkedCommunityStatus}
              subtitleDir="auto"
              dividerInset={RowDividerInset.WideCompact}
              ripple
              onClick={handleOpenLinkedCommunity}
            />
          </Island>
        )}
        <ChatExtra
          chatOrUserId={profileId}
          isSavedDialog={isSavedDialog}
          isOwnProfile={isOwnProfile}
          className={styles.chatExtraBlock}
        />
      </div>
    );
  }

  function renderSpinnerOrContent(noContent: boolean, noSpinner: boolean) {
    const baseContent = renderSpinnerOrContentBase(noContent, noSpinner);

    const isSpinner = noContent && !noSpinner;

    if (shouldUseTransitionForContent) {
      return (
        <Transition
          className={CONTENT_LIST_CLASS[resultType]}
          activeKey={contentTransitionKey}
          name={resolveTransitionName('slideOptimized', animationLevel, undefined, lang.isRtl)}
          contentSelector={`.Transition > .Transition_slide-active > .${styles.content}`}
        >
          <Transition
            activeKey={isSpinner ? 0 : 1}
            name="fade"
            contentSelector={`.${styles.content}`}
          >
            {baseContent}
          </Transition>
        </Transition>
      );
    }

    return (
      <Transition
        activeKey={isSpinner ? 0 : 1}
        name="fade"
      >
        {baseContent}
      </Transition>
    );
  }

  return (
    <Surface
      ref={containerRef}
      scrollable
      noPadding
      className={buildClassName(styles.root, 'Profile', isGeneralSavedMessages && 'is-saved-messages')}
      onScroll={handleScroll}
      data-dropzone={isStoryDragOver || undefined}
      onDragOver={canAddStory ? handleStoryDragOver : undefined}
      onDragLeave={canAddStory ? handleStoryDragLeave : undefined}
      onDrop={canAddStory ? handleStoryDrop : undefined}
    >
      {!noProfileInfo && !isSavedMessages && (
        renderProfileInfo(
          monoforumChannel?.id || profileId,
          isRightColumnShown && canPlayProfileVideo,
        )
      )}
      {!isRestricted && (
        <>
          <div
            ref={sharedMediaTabsRef}
            className={buildClassName(styles.sharedMediaTabs, 'shared-media-tabs')}
          >
            <TabList
              activeTab={activeTabIndex}
              tabs={tabs}
              onSwitchTab={handleSwitchTab}
            />
          </div>
          <div
            ref={sharedMediaRef}
            className={styles.sharedMedia}
          >
            <Transition
              ref={transitionRef}
              name={shouldSkipTransitionRef.current ? 'none'
                : resolveTransitionName('slideOptimized', animationLevel, undefined, lang.isRtl)}
              activeKey={activeKey}
              renderCount={tabs.length}
              className="shared-media-transition"
              contentSelector={shouldUseTransitionForContent ? NESTED_CONTENT_SELECTOR : undefined}
            >
              {renderContent()}
            </Transition>
          </div>
        </>
      )}

      {canAddMembers && (
        <FloatingActionButton
          className={buildClassName(!isActive && styles.hidden)}
          style={createVtnStyle('profileFab')}
          isShown={canRenderContent}
          onClick={handleNewMemberDialogOpen}
          ariaLabel={lang('ChannelAddUsers')}
          iconName="add-user-filled"
        />
      )}
      {canPostStories && (
        <FloatingActionButton
          className={buildClassName(
            styles.addStory,
            isStoryDragOver && styles.addStoryDragOver,
            !isActive && styles.hidden,
          )}
          isShown={Boolean(canRenderContent && canAddStory)}
          onClick={handleAddStoryClick}
          ariaLabel={lang('StoryAdd')}
          iconName="add-story"
        />
      )}
    </Surface>
  );
};

function getPreloadSlice(resultType: ProfileTabType) {
  switch (resultType) {
    case 'members':
      return MEMBERS_SLICE;
    case 'polls':
      return PROFILE_POLLS_SLICE;
    default:
      return SHARED_MEDIA_SLICE;
  }
}

export default memo(withGlobal<OwnProps>(
  (global, {
    chatId, threadId, isMobile,
  }): Complete<StateProps> => {
    const user = selectUser(global, chatId);
    const chat = selectChat(global, chatId);
    const chatFullInfo = selectChatFullInfo(global, chatId);
    const userFullInfo = selectUserFullInfo(global, chatId);
    const chatMessages = selectChatMessages(global, chatId);

    const tabState = selectTabState(global);
    const { chatInfo, savedGifts } = tabState;
    const { isOwnProfile } = chatInfo;

    const { animationLevel, shouldWarnAboutFiles } = selectSharedSettings(global);

    const { currentType: mediaSearchType, resultsByType } = selectCurrentSharedMediaSearch(global) || {};
    const { foundIds } = (resultsByType && mediaSearchType && resultsByType[mediaSearchType]) || {};
    // `Profile` shows only the found messages, so other messages of the chat do not re-render it
    const messagesById = chatMessages && pickStable(FOUND_MESSAGES, foundIds || MEMO_EMPTY_ARRAY, getId, chatMessages);

    const isTopicInfo = Boolean(chat?.isForum && threadId && threadId !== MAIN_THREAD_ID);

    const { byId: usersById, statusesById: userStatusesById } = global.users;
    const { byId: chatsById } = global.chats;

    const isSavedMessages = chatId === global.currentUserId && !isOwnProfile;
    const isSavedDialog = !isOwnProfile ? getIsSavedDialog(chatId, threadId, global.currentUserId) : undefined;

    const isGroup = chat && isChatGroup(chat);
    const isChannel = chat && isChatChannel(chat);
    const isBot = user && isUserBot(user);
    const hasMembersTab = !isTopicInfo && !isSavedDialog && isGroup && !chat?.isMonoforum;
    const members = chatFullInfo?.members;
    const adminMembersById = chatFullInfo?.adminMembersById;
    const areMembersHidden = hasMembersTab && chat
      && (chat.isForbidden || (chatFullInfo && !chatFullInfo.canViewMembers));
    const canAddMembers = hasMembersTab && chat
      && (getHasAdminRight(chat, 'inviteUsers') || (!isChannel && !isUserRightBanned(chat, 'inviteUsers')));
    const canDeleteMembers = hasMembersTab && selectCanBanUsers(global, chatId);
    const activeDownloads = selectActiveDownloads(global);
    const { similarChannelIds } = selectSimilarChannelIds(global, chatId) || {};
    const { similarBotsIds } = selectSimilarBotsIds(global, chatId) || {};
    const isCurrentUserPremium = selectIsCurrentUserPremium(global);
    const isCurrentUserFrozen = selectIsCurrentUserFrozen(global);

    const peer = user || chat;
    const peerFullInfo = userFullInfo || chatFullInfo;

    const hasCommonChatsTab = user && !user.isSelf && !isSavedMessages
      && Boolean(userFullInfo?.commonChatsCount);
    const commonChats = selectUserCommonChats(global, chatId);

    // `Profile` shows the main tab while `profileTab` is unset or missing from its tabs
    const canShowVoiceMessages = mediaSearchType === 'voice' || chatInfo.profileTab === 'voice'
      || peerFullInfo?.mainTab === 'voice';

    const hasPreviewMediaTab = userFullInfo?.botInfo?.hasPreviewMedia;
    const botPreviewMedia = global.users.previewMediaByBotId[chatId];

    const hasStoriesTab = peer && (user?.isSelf || (!peer.areStoriesHidden && peerFullInfo?.hasPinnedStories))
      && !isSavedMessages;
    const peerStories = hasStoriesTab ? selectPeerStories(global, peer.id) : undefined;
    const selectedStoryAlbumId = selectActiveStoriesCollectionId(global);
    const profileStoryIds = peerStories?.profileIds.length || peerStories?.isFullyLoaded || isCurrentUserFrozen
      ? peerStories?.profileIds
      : undefined;
    const storyIds = selectedStoryAlbumId !== 'all'
      ? peerStories?.idsByAlbumId?.[selectedStoryAlbumId]?.ids
      : profileStoryIds;
    const pinnedStoryIds = peerStories?.pinnedIds;
    const storyByIds = peerStories?.byId;
    const archiveStoryIds = peerStories?.archiveIds;

    const hasGiftsTab = Boolean(peerFullInfo?.starGiftCount) && !isSavedMessages;
    const areProfileTabsKnown = isCurrentUserFrozen || (chat && isChatBasicGroup(chat))
      || peerFullInfo?.hasPinnedStories !== undefined;

    const activeCollectionId = selectActiveGiftsCollectionId(global, chatId);
    const peerGifts = savedGifts.collectionsByPeerId[chatId]?.[activeCollectionId];

    const storyAlbums = global.stories.albumsByPeerId?.[chatId];
    const giftCollections = global.starGiftCollections?.byPeerId?.[chatId];

    const monoforumChannel = selectMonoforumChannel(global, chatId);
    const linkedCommunityId = chat?.linkedCommunityId;
    const linkedCommunity = linkedCommunityId ? selectChat(global, linkedCommunityId) : undefined;
    const linkedCommunityChatsCount = linkedCommunityId
      ? selectChatFullInfo(global, linkedCommunityId)?.linkedPeers?.length
      : undefined;
    const isRestricted = chat && selectIsChatRestricted(global, chat.id);
    const hasAvatar = Boolean(peer?.avatarPhotoId);

    const canAutoPlayGifs = selectPerformanceSettingsValue(global, 'autoplayGifs');

    return {
      theme: selectTheme(global),
      isChannel,
      isBot,
      messagesById,
      foundIds,
      mediaSearchType,
      hasCommonChatsTab,
      hasStoriesTab,
      hasMembersTab,
      hasPreviewMediaTab,
      areMembersHidden,
      canAddMembers,
      canPostStories: chatId === global.currentUserId && selectCanPostStories(global, chatId),
      canDeleteMembers,
      currentUserId: global.currentUserId,
      isRightColumnShown: selectIsRightColumnShown(global, isMobile),
      isRestricted,
      activeDownloads,
      // Members are sorted by their users and statuses, so updates of other users do not re-render `Profile`
      usersById: canShowVoiceMessages ? usersById
        : hasMembersTab && members ? pickStable(MEMBER_USERS, members, getMemberUserId, usersById) : undefined,
      userStatusesById: hasMembersTab && members
        ? pickStable(MEMBER_STATUSES, members, getMemberUserId, userStatusesById) : undefined,
      chatsById: hasCommonChatsTab || canShowVoiceMessages ? chatsById : undefined,
      storyIds,
      hasGiftsTab,
      areProfileTabsKnown,
      gifts: peerGifts?.gifts,
      storyAlbums,
      giftCollections,
      pinnedStoryIds,
      archiveStoryIds,
      storyByIds,
      selectedStoryAlbumId,
      activeCollectionId,
      giftsFilter: savedGifts.filter,
      isChatProtected: chat?.isProtected,
      chatInfo,
      animationLevel,
      shouldWarnAboutFiles,
      similarChannels: similarChannelIds,
      similarBots: similarBotsIds,
      botPreviewMedia,
      isCurrentUserPremium,
      isTopicInfo,
      isSavedDialog,
      isSavedMessages,
      isSynced: global.isSynced,
      limitSimilarPeers: selectPremiumLimit(global, 'recommendedChannels'),
      members: hasMembersTab ? members : undefined,
      adminMembersById: hasMembersTab ? adminMembersById : undefined,
      commonChatIds: commonChats?.ids,
      monoforumChannel,
      linkedCommunity,
      linkedCommunityChatsCount,
      hasAvatar,
      peerFullInfo,
      canUpdateMainTab: selectCanUpdateMainTab(global, chatId),
      canAutoPlayGifs,
    };
  },
)(Profile));

// Keeps the previous record while the picked entries stay the same
function pickStable<I, K extends PropertyKey, T>(
  cache: WeakMap<readonly I[], StablePick<K, T>>, items: readonly I[], getKey: (item: I) => K, source: Record<K, T>,
) {
  const cached = cache.get(items);
  if (cached?.source === source) return cached.picked;

  const picked = {} as Record<K, T>;
  items.forEach((item) => {
    const key = getKey(item);
    if (source[key]) picked[key] = source[key];
  });

  const stablePicked = cached && areRecordsShallowEqual(cached.picked, picked) ? cached.picked : picked;
  cache.set(items, { source, picked: stablePicked });

  return stablePicked;
}

function getId(id: number) {
  return id;
}

function getMemberUserId(member: ApiChatMember) {
  return member.userId;
}
