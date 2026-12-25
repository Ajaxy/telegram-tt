import { memo, useEffect, useMemo } from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiChat, ApiChatFullInfo, ApiMyBoost, ApiPeer } from '../../../api/types';
import type { TabState } from '../../../global/types';

import { getChatTitle, isChatAdmin, isChatChannel } from '../../../global/helpers';
import { getPeerTitle } from '../../../global/helpers/peers';
import {
  selectChat, selectChatFullInfo, selectIsCurrentUserPremium, selectPeer,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { copyTextToClipboard } from '../../../util/clipboard';
import { formatShortDuration } from '../../../util/dates/duration';
import { getServerTime } from '../../../util/serverTime';
import { getBoostProgressInfo } from '../../common/helpers/boostInfo';
import renderText from '../../common/helpers/renderText';

import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Avatar from '../../common/Avatar';
import Icon from '../../common/icons/Icon';
import LinkField from '../../common/LinkField';
import PremiumProgress from '../../common/PremiumProgress';
import Button from '../../ui/Button';
import ConfirmDialog from '../../ui/ConfirmDialog';
import Loading from '../../ui/Loading';
import BoostLevelList from './BoostLevelList';
import BoostReassignModal from './BoostReassignModal';
import Modal, {
  ModalCloseButton,
  ModalFooterActions,
  ModalHeader,
  ModalTitle,
} from '@gili/modal/Modal';

import styles from './BoostModal.module.scss';

type LoadedParams = {
  boost?: ApiMyBoost;
  leftText: string;
  rightText?: string;
  value: string;
  progress: number;
  descriptionText: string;
  currentLevel: number;
  isBoosted?: boolean;
  isMaxLevel?: boolean;
  shareUrl?: string;
};

type BoostInfo = ({
  isStatusLoaded: false;
  title: string;
} & Undefined<LoadedParams>) | ({
  isStatusLoaded: true;
  title: string;
} & LoadedParams);

export type OwnProps = {
  modal: TabState['boostModal'];
};

type StateProps = {
  chat?: ApiChat;
  chatFullInfo?: ApiChatFullInfo;
  prevBoostedChat?: ApiChat;
  booster?: ApiPeer;
  isCurrentUserPremium?: boolean;
  autoTranslationLevelMin: number;
};

const BoostModal = ({
  modal,
  chat,
  chatFullInfo,
  prevBoostedChat,
  booster,
  isCurrentUserPremium,
  autoTranslationLevelMin,
}: OwnProps & StateProps) => {
  const {
    applyBoost,
    closeBoostModal,
    requestConfetti,
    openPremiumModal,
    loadFullChat,
    showNotification,
  } = getActions();

  const [isReplaceModalOpen, openReplaceModal, closeReplaceModal] = useFlag();
  const [isReassignModalOpen, openReassignModal, closeReassignModal] = useFlag();
  const [isWaitDialogOpen, openWaitDialog, closeWaitDialog] = useFlag();
  const [isPremiumDialogOpen, openPremiumDialog, closePremiumDialog] = useFlag();

  const isChannel = chat && isChatChannel(chat);

  const isOpen = Boolean(modal);

  const lang = useLang();

  useEffect(() => {
    if (chat && !chatFullInfo) {
      loadFullChat({ chatId: chat.id });
    }
  }, [chat, chatFullInfo]);

  const chatTitle = useMemo(() => {
    if (!chat) {
      return undefined;
    }

    return getChatTitle(lang, chat);
  }, [chat, lang]);

  const boostedChatTitle = useMemo(() => {
    if (!prevBoostedChat) {
      return undefined;
    }

    return getChatTitle(lang, prevBoostedChat);
  }, [prevBoostedChat, lang]);

  const {
    isStatusLoaded,
    isBoosted,
    boost,
    title,
    leftText,
    rightText,
    value,
    progress,
    descriptionText,
    currentLevel,
    isMaxLevel,
    shareUrl,
  }: BoostInfo = useMemo(() => {
    if (!modal?.boostStatus || !chat) {
      return {
        isStatusLoaded: false,
        title: lang('Loading'),
      };
    }

    const {
      hasMyBoost, level, boostUrl,
    } = modal.boostStatus;

    const firstBoost = modal?.myBoosts && getFirstAvailableBoost(modal.myBoosts, chat.id);

    const {
      boosts,
      currentLevel: displayedLevel,
      hasNextLevel,
      levelProgress,
      remainingBoosts,
      isMaxLevel: hasMaxLevel,
    } = getBoostProgressInfo(modal.boostStatus, true);

    const hasBoost = hasMyBoost;

    const left = lang('BoostsLevel', { level: displayedLevel });
    const right = hasNextLevel ? lang('BoostsLevel', { level: displayedLevel + 1 }) : undefined;

    const moreBoosts = lang('ChannelBoostMoreBoosts', { count: remainingBoosts }, { pluralValue: remainingBoosts });

    let modalTitle = isChannel ? lang('BoostChannel') : lang('BoostGroup');

    const boostsLeftToUnrestrict = (chatFullInfo?.boostsToUnrestrict || 0) - (chatFullInfo?.boostsApplied || 0);

    const isAutoTranslationLocked = modal.lockedFeature === 'autoTranslation' && level < autoTranslationLevelMin;
    const areStoriesLocked = modal.lockedFeature === 'stories';
    const isFeatureLocked = !hasMaxLevel && (isAutoTranslationLocked || areStoriesLocked);

    let description: string;
    if (modal.booster && booster) {
      const { boosts: count } = modal.booster;
      description = lang(
        'GroupBoostMemberBoosted', { user: getPeerTitle(lang, booster), count }, { pluralValue: count },
      );
      if (!hasMaxLevel) {
        const callToAction = hasBoost
          ? lang('ChannelBoostMoreBoostsNeededText', { chat: chatTitle, moreBoosts })
          : lang('GroupBoostForBadge', { chat: chatTitle });
        description = `${description}\n\n${callToAction}`;
      }
    } else if (hasMaxLevel) {
      description = lang('BoostsMaxLevelReached');
    } else if (isFeatureLocked) {
      if (isAutoTranslationLocked) {
        modalTitle = lang('AutomaticTranslation');
        description = lang('ChannelBoostAutoTranslateText', { level: autoTranslationLevelMin });
      } else if (!level) {
        modalTitle = lang('BoostEnableStories');
        description = lang(
          isChannel ? 'ChannelBoostEnableStoriesText' : 'GroupBoostEnableStoriesText', { moreBoosts },
        );
      } else {
        const stories = lang('BoostStoriesPerDay', { count: level + 1 }, { pluralValue: level + 1 });
        modalTitle = lang('BoostIncreaseStoryLimit');
        description = lang(
          isChannel ? 'ChannelBoostStoryLimitText' : 'GroupBoostStoryLimitText', { moreBoosts, stories },
        );
      }
      const shareText = lang(isChannel ? 'ChannelBoostPremiumUsersCanBoost' : 'GroupBoostPremiumUsersCanBoost');
      description = `${description} ${shareText}`;
    } else if (boostsLeftToUnrestrict > 0 && !isChatAdmin(chat)) {
      const boostTimes = lang(
        'GroupBoostBoostToUnrestrictTimes',
        { count: boostsLeftToUnrestrict },
        { pluralValue: boostsLeftToUnrestrict },
      );
      description = lang('GroupBoostBoostToUnrestrict', { boostTimes, chat: chatTitle });
    } else {
      description = lang('ChannelBoostMoreBoostsNeededText', { chat: chatTitle, moreBoosts });
    }

    return {
      isStatusLoaded: true,
      title: modalTitle,
      leftText: left,
      rightText: right,
      value: boosts.toString(),
      progress: levelProgress,
      descriptionText: description,
      currentLevel: displayedLevel,
      boost: firstBoost,
      isBoosted: hasBoost,
      isMaxLevel: hasMaxLevel,
      shareUrl: isFeatureLocked || modal.isOwner ? boostUrl : undefined,
    };
  }, [chat, chatTitle, modal, lang, chatFullInfo, isChannel, booster, autoTranslationLevelMin]);

  const isFeaturesOnly = modal?.isFeaturesOnly;
  const isApplyingBoost = modal?.isApplyingBoost;
  const areAllBoostsUsedHere = Boolean(modal?.myBoosts?.length) && !boost;
  const isBoostDisabled = !modal?.myBoosts?.length && isCurrentUserPremium;
  const isReplacingBoost = boost?.chatId && boost.chatId !== modal?.chatId;

  const reassignableBoosts = useMemo(() => (
    modal?.myBoosts?.filter((myBoost) => myBoost.chatId && myBoost.chatId !== modal.chatId) || []
  ), [modal]);
  // Without a free slot, several boosts in other chats are picked from a list instead of replacing the oldest one
  const shouldPickReassignedBoosts = isReplacingBoost && reassignableBoosts.length > 1;

  const handleApplyBoost = useLastCallback(() => {
    closeReplaceModal();
    applyBoost({ chatId: chat!.id, slots: [boost!.slot], onSuccess: () => requestConfetti({}) });
  });

  const handleProceedPremium = useLastCallback(() => {
    openPremiumModal();
    closePremiumDialog();
    closeBoostModal();
  });

  const handleButtonClick = useLastCallback(() => {
    if (isApplyingBoost) return;

    if (areAllBoostsUsedHere) {
      closeBoostModal();
      return;
    }

    if (!boost) {
      openPremiumDialog();
      return;
    }

    if (shouldPickReassignedBoosts) {
      openReassignModal();
      return;
    }

    if (boost.cooldownUntil) {
      openWaitDialog();
      return;
    }

    if (isReplacingBoost) {
      openReplaceModal();
      return;
    }

    handleApplyBoost();
  });

  const handleReassignBoosts = useLastCallback((slots: number[]) => {
    const chatIds = new Set(reassignableBoosts.filter(({ slot }) => slots.includes(slot)).map(({ chatId }) => chatId!));
    const channelsCount = [...chatIds].filter((id) => {
      const sourceChat = selectChat(getGlobal(), id);
      return sourceChat && isChatChannel(sourceChat);
    }).length;
    const groupsCount = chatIds.size - channelsCount;
    const chatsKey = !groupsCount ? 'BoostReassignDoneChannels'
      : !channelsCount ? 'BoostReassignDoneGroups' : 'BoostReassignDoneGroupsAndChannels';

    closeReassignModal();
    applyBoost({
      chatId: chat!.id,
      slots,
      onSuccess: () => {
        requestConfetti({});
        showNotification({
          message: {
            key: 'BoostReassignDone',
            variables: {
              boosts: {
                key: 'BoostReassignDoneBoosts',
                variables: { count: slots.length },
                options: { pluralValue: slots.length },
              },
              chats: { key: chatsKey, variables: { count: chatIds.size }, options: { pluralValue: chatIds.size } },
            },
          },
        });
      },
    });
  });

  const handleCopyClick = useLastCallback(() => {
    const isCopied = copyTextToClipboard(shareUrl!);
    showNotification({ message: { key: isCopied ? 'LinkCopied' : 'LinkCopyFailed' } });
  });

  function renderContent() {
    if (isFeaturesOnly) {
      return (
        <div className={styles.content}>
          <div className={styles.featuresIcon}>
            <Icon name="boost" />
          </div>
          <div className={styles.description}>
            {renderText(
              lang(isChannel ? 'ChannelBoostAdditionalFeaturesText' : 'GroupBoostAdditionalFeaturesText'),
              ['simple_markdown'],
            )}
          </div>
          <BoostLevelList isGroup={!isChannel} />
        </div>
      );
    }

    if (!isStatusLoaded) {
      return <Loading className={styles.loading} />;
    }

    return (
      <div className={styles.content}>
        <PremiumProgress
          leftText={leftText}
          rightText={rightText}
          progress={progress}
          floatingBadgeText={value}
          floatingBadgeIcon="boost"
        />
        {isBoosted && (
          <div className={buildClassName(styles.description, styles.bold)}>
            {lang('ChannelBoostYouBoostedChannelText', { chat: chatTitle })}
          </div>
        )}
        <div className={styles.description}>
          {renderText(descriptionText, ['simple_markdown', 'emoji', 'br'])}
        </div>
        {shareUrl && <LinkField noTitle link={shareUrl} />}
        <BoostLevelList currentLevel={currentLevel} isGroup={!isChannel} />
      </div>
    );
  }

  function renderFooter() {
    if (isFeaturesOnly || !isStatusLoaded || isMaxLevel) return undefined;

    return (
      <ModalFooterActions className={styles.footer}>
        {renderBoostButton()}
        {shareUrl && (
          <Button className={styles.footerButton} iconName="copy" onClick={handleCopyClick}>
            {lang('Copy')}
          </Button>
        )}
      </ModalFooterActions>
    );
  }

  function renderBoostButton() {
    if (areAllBoostsUsedHere) {
      return !shareUrl && (
        <Button className={styles.footerButton} onClick={handleButtonClick}>{lang('OK')}</Button>
      );
    }

    return (
      <Button
        className={styles.footerButton}
        iconName="boost"
        disabled={isBoostDisabled}
        isLoading={isApplyingBoost}
        onClick={handleButtonClick}
      >
        {shareUrl ? lang('BoostOwnerBoost') : lang(isChannel ? 'ChannelBoostBoostChannel' : 'GroupBoostBoostGroup')}
      </Button>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      width="slim"
      header={(
        <ModalHeader>
          <ModalCloseButton />
          <ModalTitle>{isFeaturesOnly ? lang('BoostAdditionalFeatures') : title}</ModalTitle>
        </ModalHeader>
      )}
      stickyFooter={renderFooter()}
      onClose={closeBoostModal}
    >
      {renderContent()}
      {isReplacingBoost && boostedChatTitle && (
        <Modal
          isOpen={isReplaceModalOpen}
          width="slim"
          ariaLabel={lang('Replace')}
          stickyFooter={(
            <ModalFooterActions className={styles.replaceFooter}>
              <Button isText size="smaller" color="primary" fluid onClick={closeReplaceModal}>
                {lang('Cancel')}
              </Button>
              <Button isText size="smaller" color="primary" fluid onClick={handleApplyBoost}>
                {lang('Replace')}
              </Button>
            </ModalFooterActions>
          )}
          onClose={closeReplaceModal}
        >
          <div className={styles.avatarContainer}>
            <div className={styles.boostedWrapper}>
              <Avatar peer={prevBoostedChat} size="large" />
              <Icon name="boostcircle" className={styles.boostedMark} />
            </div>
            <Icon name="next" className={styles.arrow} />
            <Avatar peer={chat} size="large" />
          </div>
          <div className={styles.replaceText}>
            {renderText(
              lang(
                'ChannelBoostReplaceBoost',
                { currentChat: boostedChatTitle, chat: chatTitle },
              ), ['simple_markdown', 'emoji'],
            )}
          </div>
        </Modal>
      )}
      {shouldPickReassignedBoosts && chat && (
        <BoostReassignModal
          isOpen={isReassignModalOpen}
          chat={chat}
          boosts={reassignableBoosts}
          onClose={closeReassignModal}
          onReassign={handleReassignBoosts}
        />
      )}
      {Boolean(boost?.cooldownUntil) && (
        <ConfirmDialog
          isOpen={isWaitDialogOpen}
          isOnlyConfirm
          confirmLabel={lang('OK')}
          title={lang('ChannelBoostErrorBoostTooOftenTitle')}
          onClose={closeWaitDialog}
          confirmHandler={closeWaitDialog}
        >
          {renderText(
            lang(
              'ChannelBoostErrorBoostTooOftenText',
              { time: formatShortDuration(lang, boost.cooldownUntil - getServerTime()) },
            ),
            ['simple_markdown', 'emoji'],
          )}
        </ConfirmDialog>
      )}
      {!isCurrentUserPremium && (
        <ConfirmDialog
          isOpen={isPremiumDialogOpen}
          confirmLabel={lang('Yes')}
          title={lang('PremiumNeeded')}
          onClose={closePremiumDialog}
          confirmHandler={handleProceedPremium}
        >
          {renderText(lang('PremiumNeededForBoosting'), ['simple_markdown', 'emoji'])}
        </ConfirmDialog>
      )}
    </Modal>
  );
};

function getFirstAvailableBoost(myBoosts: ApiMyBoost[], chatId?: string) {
  return myBoosts.find((boost) => !boost.chatId)
    || myBoosts.filter((b) => chatId && b.chatId !== chatId)
      .sort((a, b) => a.date - b.date)[0];
}

export default memo(withGlobal<OwnProps>(
  (global, { modal }): Complete<StateProps> => {
    const chat = modal && selectChat(global, modal?.chatId);
    const chatFullInfo = chat && selectChatFullInfo(global, chat.id);
    const firstBoost = modal?.myBoosts && getFirstAvailableBoost(modal.myBoosts, modal.chatId);
    const boostedChat = firstBoost?.chatId ? selectChat(global, firstBoost?.chatId) : undefined;

    return {
      chat,
      chatFullInfo,
      prevBoostedChat: boostedChat,
      booster: modal?.booster && selectPeer(global, modal.booster.peerId),
      isCurrentUserPremium: selectIsCurrentUserPremium(global),
      autoTranslationLevelMin: global.appConfig.channelAutoTranslationLevelMin,
    };
  },
)(BoostModal));
