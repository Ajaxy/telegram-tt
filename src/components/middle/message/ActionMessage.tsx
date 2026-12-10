import {
  memo, useEffect, useMemo, useRef,
  useUnmountCleanup,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type {
  ApiAvailableReaction,
  ApiKeyboardButton,
  ApiMessage,
  ApiPeer,
  ApiUser,
  KeyboardButtonGiftOffer,
  KeyboardButtonGiftOnchainOffer,
  KeyboardButtonNoForwardsRequest,
} from '../../../api/types';
import type { ApiMessageAction } from '../../../api/types/messageActions';
import type {
  FocusDirection,
  ScrollTargetPosition,
  ThreadId,
} from '../../../types';
import type { Signal } from '../../../util/signals';
import { MAIN_THREAD_ID } from '../../../api/types';
import { MediaViewerOrigin } from '../../../types';

import { MESSAGE_APPEARANCE_DELAY, SERVICE_NOTIFICATIONS_USER_ID } from '../../../config';
import { getMessageHtmlId, getUserFullName } from '../../../global/helpers';
import { getPeerTitle } from '../../../global/helpers/peers';
import { getMessageReplyInfo } from '../../../global/helpers/replies';
import { formatWalletProviderName } from '../../../global/helpers/wallet';
import {
  selectActionMessageBg,
  selectChat,
  selectChatMessage,
  selectIsCurrentUserFrozen,
  selectIsCurrentUserPremium,
  selectIsInSelectMode,
  selectIsMessageFocused,
  selectSender,
  selectShouldLoopStickers,
  selectTabState,
  selectUser,
} from '../../../global/selectors';
import { selectThreadReadState } from '../../../global/selectors/threads';
import { IS_TAURI } from '../../../util/browser/globalEnvironment';
import { IS_ANDROID, IS_FLUID_BACKGROUND_SUPPORTED } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { getMessageKey, getMtpEphemeralMessageId, isLocalMessageId } from '../../../util/keys/messageKey';
import { getServerTime } from '../../../util/serverTime';
import { isElementInViewport } from '../../../util/visibility/isElementInViewport';
import { getStarGiftOnchainOfferStatus } from '../../common/helpers/gifts';
import { preventMessageInputBlur } from '../helpers/preventMessageInputBlur';

import useAppLayout from '../../../hooks/useAppLayout';
import useContextMenuHandlers from '../../../hooks/useContextMenuHandlers';
import useEnsureMessage from '../../../hooks/useEnsureMessage';
import useFlag from '../../../hooks/useFlag';
import useForceUpdate from '../../../hooks/useForceUpdate';
import { type ObserveFn, useOnIntersect } from '../../../hooks/useIntersectionObserver';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransition from '../../../hooks/useShowTransition';
import useFluidBackgroundFilter from './hooks/useFluidBackgroundFilter';
import useFocusMessageListElement from './hooks/useFocusMessageListElement';

import ConfirmDialog from '../../ui/ConfirmDialog';
import ActionMessageText from './ActionMessageText';
import ChannelPhoto from './actions/ChannelPhoto';
import Gift from './actions/Gift';
import GiveawayPrize from './actions/GiveawayPrize';
import GramTransfer from './actions/GramTransfer';
import NoForwardsRequest from './actions/NoForwardsRequest';
import StarGift from './actions/StarGift';
import StarGiftOnchainOffer from './actions/StarGiftOnchainOffer';
import StarGiftPurchaseOffer from './actions/StarGiftPurchaseOffer';
import StarGiftUnique from './actions/StarGiftUnique';
import SuggestedBirthday from './actions/SuggestedBirthday';
import SuggestedPhoto from './actions/SuggestedPhoto';
import SuggestedPostApproval from './actions/SuggestedPostApproval';
import SuggestedPostBalanceTooLow from './actions/SuggestedPostBalanceTooLow';
import SuggestedPostRejected from './actions/SuggestedPostRejected';
import WalletTonConnectRequest from './actions/WalletTonConnectRequest';
import WallpaperPreview from './actions/WallpaperPreview';
import ContextMenuContainer from './ContextMenuContainer';
import InlineButtons from './InlineButtons';
import Reactions from './reactions/Reactions';
import SimilarChannels from './SimilarChannels';

import styles from './ActionMessage.module.scss';

type OwnProps = {
  message: ApiMessage;
  threadId: ThreadId;
  appearanceOrder: number;
  isJustAdded?: boolean;
  isLastInList?: boolean;
  memoFirstUnreadIdRef?: { current: number | undefined };
  getIsMessageListReady?: Signal<boolean>;
  observeIntersectionForBottom?: ObserveFn;
  observeIntersectionForLoading?: ObserveFn;
  observeIntersectionForPlaying?: ObserveFn;
  onMessageUnmount?: (messageId: number) => void;
};

type StateProps = {
  actionMessageBg: string;
  sender?: ApiPeer;
  currentUserId?: string;
  isInsideTopic?: boolean;
  isFocused?: boolean;
  focusDirection?: FocusDirection;
  noFocusHighlight?: boolean;
  replyMessage?: ApiMessage;
  isCurrentUserPremium?: boolean;
  isInSelectMode?: boolean;
  hasUnreadReaction?: boolean;
  hasUnreadPollVote?: boolean;
  availableReactions?: ApiAvailableReaction[];
  hasActiveReactions?: boolean;
  isResizingContainer?: boolean;
  scrollTargetPosition?: ScrollTargetPosition;
  isAccountFrozen?: boolean;
  noForwardsRequestExpirePeriod: number;
  transferPeer?: ApiUser;
  isTransferLoading?: boolean;
  shouldLoopStickers?: boolean;
  onchainOfferBusyOperation?: 'acceptOffer' | 'cancelOffer' | 'declineOffer';
};

const SINGLE_LINE_ACTIONS = new Set<ApiMessageAction['type']>([
  'pinMessage',
  'chatEditPhoto',
  'chatDeletePhoto',
  'unsupported',
]);
const HIDDEN_TEXT_ACTIONS = new Set<ApiMessageAction['type']>(['giftCode', 'prizeStars',
  'suggestProfilePhoto', 'suggestBirthday', 'suggestedPostApproval', 'starGiftPurchaseOffer', 'noForwardsRequest']);
const WITH_LINK_BREAKS_ACTIONS = new Set<ApiMessageAction['type']>([
  'todoCompletions',
  'todoAppendTasks',
  'pollAppendAnswer',
  'pollDeleteAnswer',
]);

const ActionMessage = ({
  message,
  threadId,
  actionMessageBg,
  sender,
  currentUserId,
  appearanceOrder,
  isJustAdded,
  isLastInList,
  memoFirstUnreadIdRef,
  getIsMessageListReady,
  isInsideTopic,
  isFocused,
  focusDirection,
  noFocusHighlight,
  replyMessage,
  isCurrentUserPremium,
  isInSelectMode,
  hasUnreadReaction,
  hasUnreadPollVote,
  availableReactions,
  hasActiveReactions,
  isResizingContainer,
  scrollTargetPosition,
  isAccountFrozen,
  noForwardsRequestExpirePeriod,
  transferPeer,
  isTransferLoading,
  shouldLoopStickers,
  onchainOfferBusyOperation,
  observeIntersectionForBottom,
  observeIntersectionForLoading,
  observeIntersectionForPlaying,
  onMessageUnmount,
}: OwnProps & StateProps) => {
  const {
    requestConfetti,
    openMediaViewer,
    getReceipt,
    checkGiftCode,
    openPrizeStarsTransactionFromGiveaway,
    openPremiumModal,
    openStarsTransactionFromGift,
    openGiftInfoModalFromMessage,
    openWalletTransaction,
    toggleChannelRecommendations,
    animateUnreadReaction,
    markMentionsRead,
    markPollVotesRead,
    focusMessage,
    openGiftOfferAcceptModal,
    declineStarGiftOffer,
    openGiftWalletOperationModal,
    showNotification,
    toggleNoForwards,
  } = getActions();

  const ref = useRef<HTMLDivElement>();
  const forceUpdate = useForceUpdate();

  const { id, chatId } = message;
  const action = message.content.action!;
  const isLocal = isLocalMessageId(id);

  const messageReplyInfo = getMessageReplyInfo(message);
  const { replyToMsgId, replyToPeerId } = messageReplyInfo || {};

  const onchainOffer = action.type === 'starGiftOnchainOffer' ? action : undefined;
  const isOnchainOfferResolution = Boolean(onchainOffer && replyToMsgId);
  const onchainOfferCard = isOnchainOfferResolution ? undefined : onchainOffer;

  const isTextHidden = HIDDEN_TEXT_ACTIONS.has(action.type)
    || Boolean(onchainOfferCard)
    || (action.type === 'setChatWallpaper' && !action.isSame
      && Boolean(action.wallpaper?.document && !action.wallpaper.isPattern));
  const isSingleLine = SINGLE_LINE_ACTIONS.has(action.type);
  const withLinkBreaks = WITH_LINK_BREAKS_ACTIONS.has(action.type);
  const isFluidMultiline = IS_FLUID_BACKGROUND_SUPPORTED && !isSingleLine;
  const isClickableText = action.type === 'suggestedPostSuccess';
  const isNarrowMessage = action.type === 'starGiftPurchaseOfferDeclined' || isOnchainOfferResolution;

  const withServiceReactions = Boolean(message.areReactionsPossible && message?.reactions?.results?.length);

  const hasGiftOfferExpired = action.type === 'starGiftPurchaseOffer' && action.expiresAt <= getServerTime();
  const shouldRenderGiftOfferButtons = action.type === 'starGiftPurchaseOffer'
    && !message.isOutgoing && !action.isAccepted && !action.isDeclined && !hasGiftOfferExpired;

  const hasNoForwardsRequestExpired = action.type === 'noForwardsRequest'
    && (message.date + noForwardsRequestExpirePeriod) <= getServerTime();
  const shouldRenderNoForwardsButtons = action.type === 'noForwardsRequest'
    && !message.isOutgoing && !action.isExpired && !hasNoForwardsRequestExpired;

  // Both sides get their cards from the service chat, so the `buyer` flag, not the direction, gives the role
  const onchainOfferStatus = onchainOfferCard && getStarGiftOnchainOfferStatus(onchainOfferCard, getServerTime());
  const canReviewOnchainOffer = Boolean(onchainOfferCard && !onchainOfferCard.isBuyer
    && onchainOfferStatus === 'active');
  // After the term, the buyer can still withdraw, and the fine may be zero
  const canWithdrawOnchainOffer = Boolean(onchainOfferCard?.isBuyer
    && (onchainOfferStatus === 'active' || onchainOfferStatus === 'awaitingRefund'));
  const shouldRenderOnchainOfferButtons = canReviewOnchainOffer || canWithdrawOnchainOffer;

  const shouldRenderInlineButtons = shouldRenderGiftOfferButtons || shouldRenderNoForwardsButtons
    || shouldRenderOnchainOfferButtons;

  const shouldSkipRender = isInsideTopic && action.type === 'topicCreate';

  const lang = useLang();
  const transferPeerName = getUserFullName(lang, transferPeer);
  const { isTouchScreen } = useAppLayout();

  const giftOfferInlineButtons: KeyboardButtonGiftOffer[][] = useMemo(() => [
    [
      {
        action: { type: 'giftOffer', buttonType: 'reject' },
        text: lang('GiftOfferReject'),
      },
      {
        action: { type: 'giftOffer', buttonType: 'accept' },
        text: lang('GiftOfferAccept'),
      },
    ],
  ], [lang]);

  const noForwardsInlineButtons: KeyboardButtonNoForwardsRequest[][] = useMemo(() => [
    [
      {
        action: { type: 'noForwardsRequest', buttonType: 'reject' },
        text: lang('NoForwardsRequestReject'),
      },
      {
        action: { type: 'noForwardsRequest', buttonType: 'accept' },
        text: lang('NoForwardsRequestAccept'),
      },
    ],
  ], [lang]);

  // As in the Android app, the owner declines from the review or the context menu, so the card has one button
  const onchainOfferInlineButtons: KeyboardButtonGiftOnchainOffer[][] = useMemo(() => [[{
    action: { type: 'giftOnchainOffer', buttonType: canReviewOnchainOffer ? 'review' : 'withdraw' },
    text: lang(onchainOfferBusyOperation ? 'Loading'
      : canReviewOnchainOffer ? 'GiftOnchainOfferReview' : 'GiftOnchainOfferWithdraw'),
  }]], [lang, canReviewOnchainOffer, onchainOfferBusyOperation]);

  const [isRejectOfferDialogOpen, openRejectOfferDialog, closeRejectOfferDialog] = useFlag(false);

  const openOnchainOfferOperation = useLastCallback((operation: 'acceptOffer' | 'cancelOffer') => {
    // As in the Android app, only a sent acceptance is reported; otherwise the busy card ignores the tap
    if (onchainOfferBusyOperation) {
      if (onchainOfferBusyOperation === 'acceptOffer') {
        showNotification({ message: { key: 'GiftOnchainOfferAcceptPending' } });
      }
      return;
    }

    const { gift, amount, feeBps } = onchainOfferCard!;
    // The card carries the fee of this offer; the gift inside it may not
    openGiftWalletOperationModal({
      gift: { ...gift, feeBps }, operation, price: amount, offerChatId: chatId, offerMessageId: id,
    });
  });

  const handleInlineButtonClick = useLastCallback((button: ApiKeyboardButton) => {
    if (button.action.type === 'giftOffer') {
      if (button.action.buttonType === 'accept') {
        if (action.type === 'starGiftPurchaseOffer') {
          openGiftOfferAcceptModal({
            peerId: chatId,
            messageId: id,
            gift: action.gift,
            price: action.price,
          });
        }
      } else if (button.action.buttonType === 'reject') {
        openRejectOfferDialog();
      }
    } else if (button.action.type === 'giftOnchainOffer') {
      openOnchainOfferOperation(button.action.buttonType === 'review' ? 'acceptOffer' : 'cancelOffer');
    } else if (button.action.type === 'noForwardsRequest') {
      if (action.type === 'noForwardsRequest') {
        const isAccept = button.action.buttonType === 'accept';
        toggleNoForwards({
          userId: chatId,
          isEnabled: isAccept ? action.newValue : action.prevValue,
          requestMsgId: id,
        });
      }
    }
  });

  const handleRejectOfferConfirm = useLastCallback(() => {
    closeRejectOfferDialog();
    declineStarGiftOffer({ messageId: id });
  });

  const handleRejectOfferClose = useLastCallback(() => {
    closeRejectOfferDialog();
  });

  useOnIntersect(ref, !shouldSkipRender ? observeIntersectionForBottom : undefined);

  useEnsureMessage(
    replyToPeerId || chatId,
    replyToMsgId,
    replyMessage,
    id,
  );
  useFocusMessageListElement({
    elementRef: ref,
    isFocused,
    focusDirection,
    noFocusHighlight,
    isResizingContainer,
    isJustAdded,
    scrollTargetPosition,
  });

  const {
    isContextMenuOpen, contextMenuAnchor,
    handleBeforeContextMenu, handleContextMenu,
    handleContextMenuClose, handleContextMenuHide,
  } = useContextMenuHandlers(
    ref,
    (isTouchScreen && isInSelectMode) || isAccountFrozen,
    !IS_TAURI,
    IS_ANDROID,
    getIsMessageListReady,
  );
  const isContextMenuShown = contextMenuAnchor !== undefined;
  // Menu animations delay visibility updates, so chips mount their animated emoji before a reaction is picked there
  const withAnimatedReactions = hasActiveReactions || isContextMenuOpen;

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
    preventMessageInputBlur(e);
    handleBeforeContextMenu(e);
  };

  const noAppearanceAnimation = appearanceOrder <= 0;
  const [isShown, markShown] = useFlag(noAppearanceAnimation);
  useEffect(() => {
    if (noAppearanceAnimation) {
      return;
    }

    // Message appearance animation works only if this timeout is not cleared
    setTimeout(markShown, appearanceOrder * MESSAGE_APPEARANCE_DELAY);
  }, [appearanceOrder, noAppearanceAnimation]);

  const { ref: refWithTransition } = useShowTransition({
    isOpen: isShown,
    noOpenTransition: noAppearanceAnimation,
    noCloseTransition: true,
    className: false,
    ref,
  });

  useUnmountCleanup(() => {
    onMessageUnmount?.(id);
  });

  useEffect(() => {
    const bottomMarker = ref.current;
    if (!bottomMarker || !isElementInViewport(bottomMarker)) return;

    if (hasUnreadReaction) {
      animateUnreadReaction({ chatId, messageIds: [id] });
    }

    if (hasUnreadPollVote) {
      markPollVotesRead({ chatId, messageIds: [id] });
    }

    if (message.hasUnreadMention) {
      markMentionsRead({ chatId, messageIds: [id] });
    }
  }, [
    hasUnreadReaction,
    hasUnreadPollVote,
    chatId,
    id,
    animateUnreadReaction,
    markPollVotesRead,
    message.hasUnreadMention,
  ]);

  useEffect(() => {
    if (action.type !== 'giftPremium') return;
    if ((memoFirstUnreadIdRef?.current && id >= memoFirstUnreadIdRef.current) || isLocal) {
      requestConfetti({});
    }
  }, [action.type, id, isLocal, memoFirstUnreadIdRef]);

  const fluidBackgroundStyle = useFluidBackgroundFilter(isFluidMultiline ? actionMessageBg : undefined);

  const handleKeyDown = useLastCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    }
  });

  const handleClick = useLastCallback(() => {
    switch (action.type) {
      case 'paymentSent':
      case 'paymentRefunded': {
        getReceipt({
          chatId: message.chatId,
          messageId: message.id,
        });
        break;
      }

      case 'chatEditPhoto': {
        openMediaViewer({
          chatId: message.chatId,
          messageId: message.id,
          threadId,
          origin: MediaViewerOrigin.ChannelAvatar,
        });
        break;
      }

      case 'giftCode': {
        checkGiftCode({ slug: action.slug, message: { chatId: message.chatId, messageId: message.id } });
        break;
      }

      case 'prizeStars': {
        openPrizeStarsTransactionFromGiveaway({
          chatId: message.chatId,
          messageId: message.id,
        });
        break;
      }

      case 'giftPremium': {
        openPremiumModal({
          isGift: true,
          fromUserId: sender?.id,
          toUserId: sender && sender.id === currentUserId ? chatId : currentUserId,
          daysAmount: action.days,
        });
        break;
      }

      case 'giftTon':
      case 'giftStars': {
        openStarsTransactionFromGift({
          chatId: message.chatId,
          messageId: message.id,
        });
        break;
      }

      case 'gramTransfer': {
        if (!action.transactionId) break;

        openWalletTransaction({ transactionId: action.transactionId });
        break;
      }

      case 'starGift': {
        openGiftInfoModalFromMessage({
          chatId: message.chatId,
          messageId: message.id,
        });
        break;
      }

      case 'starGiftUnique': {
        if (action.gift.isBurned) {
          showNotification({ message: lang('ActionStarGiftUniqueBurnedError') });
          break;
        }
        openGiftInfoModalFromMessage({
          chatId: message.chatId,
          messageId: message.id,
        });
        break;
      }

      case 'starGiftPurchaseOffer': {
        if (shouldRenderGiftOfferButtons) {
          openGiftOfferAcceptModal({
            peerId: chatId,
            messageId: id,
            gift: action.gift,
            price: action.price,
          });
        }
        break;
      }

      case 'starGiftOnchainOffer': {
        if (replyToMsgId) {
          focusMessage({ chatId: message.chatId, threadId, messageId: replyToMsgId });
        } else if (canReviewOnchainOffer) {
          openOnchainOfferOperation('acceptOffer');
        }
        break;
      }

      case 'channelJoined': {
        toggleChannelRecommendations({ chatId });
        break;
      }

      case 'suggestedPostApproval': {
        const replyInfo = getMessageReplyInfo(message);
        if (replyInfo?.type === 'message' && replyInfo.replyToMsgId) {
          focusMessage({
            chatId: message.chatId,
            threadId,
            messageId: replyInfo.replyToMsgId,
          });
        }
        break;
      }

      case 'suggestedPostSuccess': {
        const replyInfo = getMessageReplyInfo(message);
        if (replyInfo?.type === 'message' && replyInfo.replyToMsgId) {
          focusMessage({
            chatId: message.chatId,
            threadId,
            messageId: replyInfo.replyToMsgId,
          });
        }
        break;
      }
    }
  });

  const fullContent = useMemo(() => {
    switch (action.type) {
      case 'setChatWallpaper': {
        if (action.isSame || !action.wallpaper?.document || action.wallpaper.isPattern) return undefined;
        return (
          <div className={buildClassName(styles.contentBox, 'action-message-box')}>
            <WallpaperPreview
              wallpaper={action.wallpaper}
              observeIntersection={observeIntersectionForLoading}
            />
            <div className={styles.suggestedText}>
              <ActionMessageText message={message} isInsideTopic={isInsideTopic} />
            </div>
          </div>
        );
      }

      case 'chatEditPhoto': {
        if (!action.photo) return undefined;
        return (
          <ChannelPhoto
            action={action}
            observeIntersection={observeIntersectionForLoading}
            onClick={handleClick}
          />
        );
      }

      case 'suggestProfilePhoto':
        return (
          <SuggestedPhoto
            message={message}
            action={action}
            observeIntersection={observeIntersectionForLoading}
          />
        );

      case 'suggestBirthday':
        return (
          <SuggestedBirthday
            message={message}
            action={action}
          />
        );

      case 'prizeStars':
      case 'giftCode':
        return (
          <GiveawayPrize
            action={action}
            sender={sender}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            onClick={handleClick}
          />
        );

      case 'giftPremium':
      case 'giftTon':
      case 'giftStars':
        return (
          <Gift
            action={action}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            onClick={handleClick}
          />
        );

      case 'walletTonConnectRequest': {
        // The server names a request by the wire id of its message, which an anchored one keeps in `ephemeralId`
        const ephemeralId = message.isEphemeral ? message.id : message.ephemeralId;

        return (
          <WalletTonConnectRequest
            action={action}
            messageId={ephemeralId === undefined ? message.id : getMtpEphemeralMessageId(ephemeralId)}
          />
        );
      }

      case 'gramTransfer': {
        // The service chat names an onramp provider as the wallet history does, and no other sender
        const peerName = message.chatId !== SERVICE_NOTIFICATIONS_USER_ID ? transferPeerName
          : action.onrampProviderName ? formatWalletProviderName(action.onrampProviderName)
            : lang('WalletUnknownUser');

        return (
          <GramTransfer
            action={action}
            localMessageId={message.previousLocalId ?? (isLocal ? message.id : undefined)}
            peerName={peerName}
            isOutgoing={message.isOutgoing}
            isSending={message.sendingState === 'messageSendingStatePending'}
            isFailed={message.sendingState === 'messageSendingStateFailed'}
            isLoading={isTransferLoading}
            shouldLoopStickers={shouldLoopStickers}
            onClick={handleClick}
          />
        );
      }

      case 'starGift':
        return (
          <StarGift
            action={action}
            message={message}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            onClick={handleClick}
          />
        );

      case 'starGiftUnique':
        return (
          <StarGiftUnique
            action={action}
            message={message}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            onClick={handleClick}
          />
        );

      case 'starGiftPurchaseOffer':
        return (
          <StarGiftPurchaseOffer
            action={action}
            message={message}
            hasButtons={shouldRenderGiftOfferButtons}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            onClick={shouldRenderGiftOfferButtons ? handleClick : undefined}
          />
        );

      case 'starGiftOnchainOffer':
        if (!onchainOfferCard) return undefined;
        return (
          <StarGiftOnchainOffer
            action={onchainOfferCard}
            hasButtons={shouldRenderOnchainOfferButtons}
            observeIntersectionForLoading={observeIntersectionForLoading}
            observeIntersectionForPlaying={observeIntersectionForPlaying}
            onClick={canReviewOnchainOffer ? handleClick : undefined}
            onExpire={forceUpdate}
          />
        );

      case 'channelJoined':
        return (
          <SimilarChannels
            chatId={message.chatId}
          />
        );

      case 'noForwardsRequest':
        return (
          <NoForwardsRequest
            message={message}
          />
        );

      case 'suggestedPostApproval':
        if (action.isBalanceTooLow) {
          return (
            <SuggestedPostBalanceTooLow
              message={message}
              action={action}
              onClick={handleClick}
            />
          );
        }
        return action.isRejected ? (
          <SuggestedPostRejected
            message={message}
            action={action}
            onClick={handleClick}
          />
        ) : (
          <SuggestedPostApproval
            message={message}
            action={action}
            onClick={handleClick}
          />
        );

      default:
        return undefined;
    }
  }, [
    action, message, observeIntersectionForLoading, sender, observeIntersectionForPlaying, shouldRenderGiftOfferButtons,
    transferPeerName, isTransferLoading, shouldLoopStickers, isLocal, lang, isInsideTopic,
    onchainOfferCard, canReviewOnchainOffer, shouldRenderOnchainOfferButtons, forceUpdate,
  ]);

  if ((isInsideTopic && action.type === 'topicCreate') || action.type === 'phoneCall') {
    return undefined;
  }

  return (
    <div
      ref={refWithTransition}
      id={getMessageHtmlId(id)}
      className={buildClassName(
        'ActionMessage',
        'message-list-item',
        styles.root,
        isSingleLine && styles.singleLine,
        withLinkBreaks && styles.withLinkBreaks,
        isFluidMultiline && styles.fluidMultiline,
        fullContent && styles.hasFullContent,
        isFocused && !noFocusHighlight && 'focused',
        isContextMenuShown && 'has-menu-open',
        isLastInList && 'last-in-list',
      )}
      data-message-id={message.id}
      data-is-pinned={message.isPinned || undefined}
      data-has-unread-mention={message.hasUnreadMention || undefined}
      data-has-unread-poll-vote={hasUnreadPollVote || undefined}
      data-has-unread-reaction={hasUnreadReaction || undefined}
      onMouseDown={handleMouseDown}
      onContextMenu={handleContextMenu}
    >
      {!isTextHidden && (
        <>
          {isFluidMultiline && (
            <div className={buildClassName(
              styles.inlineWrapper,
              isClickableText && styles.hoverable,
              isNarrowMessage && styles.narrowWrapper,
            )}
            >
              <span
                className={buildClassName(styles.fluidBackground, 'action-message-fluid')}
                style={fluidBackgroundStyle}
              >
                <ActionMessageText message={message} isInsideTopic={isInsideTopic} />
              </span>
            </div>
          )}
          <div className={buildClassName(
            styles.inlineWrapper,
            isClickableText && styles.hoverable,
            isNarrowMessage && styles.narrowWrapper,
          )}
          >
            <span
              className={buildClassName(styles.textContent, 'action-message-text')}
              role="button"
              tabIndex={0}
              onClick={handleClick}
              onKeyDown={handleKeyDown}
            >
              <ActionMessageText message={message} isInsideTopic={isInsideTopic} />
            </span>
          </div>
        </>
      )}
      {(fullContent || shouldRenderInlineButtons) && (
        <div className={styles.contentWrapper}>
          {fullContent}
          {shouldRenderGiftOfferButtons && (
            <InlineButtons
              className={styles.inlineButtons}
              inlineButtons={giftOfferInlineButtons}
              onClick={handleInlineButtonClick}
            />
          )}
          {shouldRenderOnchainOfferButtons && (
            <InlineButtons
              className={styles.inlineButtons}
              inlineButtons={onchainOfferInlineButtons}
              onClick={handleInlineButtonClick}
            />
          )}
          {shouldRenderNoForwardsButtons && (
            <InlineButtons
              className={styles.inlineButtons}
              inlineButtons={noForwardsInlineButtons}
              onClick={handleInlineButtonClick}
            />
          )}
        </div>
      )}
      {contextMenuAnchor && (
        <ContextMenuContainer
          isOpen={isContextMenuOpen}
          anchor={contextMenuAnchor}
          message={message}
          messageListType="thread"
          threadId={threadId}
          className={styles.contextContainer}
          onClose={handleContextMenuClose}
          onCloseAnimationEnd={handleContextMenuHide}
        />
      )}
      {withServiceReactions && (
        <Reactions
          isOutside
          message={message}
          threadId={threadId}
          availableReactions={availableReactions}
          withAnimatedEmoji={withAnimatedReactions}
          observeIntersection={observeIntersectionForPlaying}
          isCurrentUserPremium={isCurrentUserPremium}
          isAccountFrozen={isAccountFrozen}
        />
      )}
      <ConfirmDialog
        isOpen={isRejectOfferDialogOpen}
        title={lang('GiftOfferRejectTitle')}
        textParts={lang(
          'GiftOfferRejectText',
          { user: sender ? getPeerTitle(lang, sender) : lang('ActionFallbackSomeone') },
          { withNodes: true, withMarkdown: true },
        )}
        confirmLabel={lang('GiftOfferReject')}
        confirmIsDestructive
        confirmHandler={handleRejectOfferConfirm}
        onClose={handleRejectOfferClose}
      />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { message, threadId }): Complete<StateProps> => {
    const tabState = selectTabState(global);

    const chat = selectChat(global, message.chatId);

    const sender = selectSender(global, message);

    const isInsideTopic = chat?.isForum && threadId !== MAIN_THREAD_ID;

    const { replyToMsgId, replyToPeerId } = getMessageReplyInfo(message) || {};
    const replyMessage = replyToMsgId
      ? selectChatMessage(global, replyToPeerId || message.chatId, replyToMsgId) : undefined;

    const isFocused = threadId ? selectIsMessageFocused(global, message, threadId) : false;
    const {
      direction: focusDirection,
      noHighlight: noFocusHighlight,
      isResizingContainer, scrollTargetPosition,
    } = (isFocused && tabState.focusedMessage) || {};

    const isCurrentUserPremium = selectIsCurrentUserPremium(global);

    const readState = selectThreadReadState(global, message.chatId, threadId);
    const hasUnreadReaction = readState?.unreadReactions?.includes(message.id);
    const hasUnreadPollVote = readState?.unreadPollVotes?.includes(message.id);
    const isAccountFrozen = selectIsCurrentUserFrozen(global);

    const messageAction = message.content.action;
    const isTransfer = messageAction?.type === 'gramTransfer';

    // The service chat reports transfers from senders the server does not name
    const transferPeer = isTransfer && message.chatId !== SERVICE_NOTIFICATIONS_USER_ID
      ? selectUser(global, message.chatId)
      : undefined;
    const isTransferLoading = isTransfer && tabState.loadingWalletTransactionId === messageAction.transactionId;

    // Read only for a transfer card, so other service messages do not re-render on the setting
    const shouldLoopStickers = isTransfer ? selectShouldLoopStickers(global) : undefined;
    const onchainOfferBusyOperation = messageAction?.type === 'starGiftOnchainOffer'
      ? tabState.busyOnchainOfferMessages?.[message.id] : undefined;

    return {
      actionMessageBg: selectActionMessageBg(global, message.chatId),
      sender,
      currentUserId: global.currentUserId,
      isCurrentUserPremium,
      isFocused,
      focusDirection,
      noFocusHighlight,
      isInsideTopic,
      replyMessage,
      isInSelectMode: selectIsInSelectMode(global),
      hasUnreadReaction,
      hasUnreadPollVote,
      availableReactions: message.reactions ? global.reactions.availableReactions : undefined,
      hasActiveReactions: Boolean(tabState.activeReactions[getMessageKey(message)]?.length),
      isResizingContainer,
      scrollTargetPosition,
      isAccountFrozen,
      noForwardsRequestExpirePeriod: global.appConfig.noForwardsRequestExpirePeriod,
      transferPeer,
      isTransferLoading,
      shouldLoopStickers,
      onchainOfferBusyOperation,
    };
  },
)(ActionMessage));
