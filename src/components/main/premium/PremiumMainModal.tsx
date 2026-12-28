import { memo, useEffect, useMemo, useRef, useState } from '@teact';
import { getActions, withGlobal } from '../../../global';

import type {
  ApiPremiumPromo,
  ApiPremiumSection,
  ApiPremiumSubscriptionOption,
  ApiStarGift,
  ApiSticker,
  ApiStickerSet,
  ApiUser,
} from '../../../api/types';
import type { GlobalState } from '../../../global/types';

import { PREMIUM_FEATURE_SECTIONS } from '../../../config';
import { requestMeasure } from '../../../lib/fasterdom/fasterdom';
import { getUserFullName } from '../../../global/helpers';
import {
  selectCustomEmoji,
  selectIsCurrentUserPremium,
  selectStickerSet,
  selectTabState,
  selectUser,
} from '../../../global/selectors';
import { selectPremiumLimit } from '../../../global/selectors/limits';
import buildClassName from '../../../util/buildClassName';
import { formatCountdownDays } from '../../../util/dates/duration';
import { formatCurrency } from '../../../util/formatCurrency';
import { getStickerFromGift } from '../../common/helpers/gifts';
import { REM } from '../../common/helpers/mediaDimensions';
import renderText from '../../common/helpers/renderText';
import { renderTextWithEntities } from '../../common/helpers/renderTextWithEntities';
import useHeroTitle from '../../modals/common/useHeroTitle';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useSyncEffect from '../../../hooks/useSyncEffect';

import CustomEmoji from '../../common/CustomEmoji';
import ParticlesHeader from '../../modals/common/ParticlesHeader.tsx';
import Button from '../../ui/Button';
import Transition from '../../ui/Transition';
import PremiumFeatureItem from './PremiumFeatureItem';
import PremiumFeatureModal, {
  PREMIUM_FEATURE_DESCRIPTIONS, PREMIUM_FEATURE_TITLES,
} from './PremiumFeatureModal';
import PremiumSubscriptionOption from './PremiumSubscriptionOption';
import Island, { IslandDescription } from '@gili/layout/Island';
import Modal, { ModalCloseButton, ModalHeader, ModalTitle } from '@gili/modal/Modal';

import heroStyles from '../../modals/common/HeroTitle.module.scss';
import styles from './PremiumMainModal.module.scss';

import PremiumAds from '../../../assets/premium/PremiumAds.svg';
import PremiumAi from '../../../assets/premium/PremiumAi.svg';
import PremiumBadge from '../../../assets/premium/PremiumBadge.svg';
import PremiumChats from '../../../assets/premium/PremiumChats.svg';
import PremiumEffects from '../../../assets/premium/PremiumEffects.svg';
import PremiumEmoji from '../../../assets/premium/PremiumEmoji.svg';
import PremiumFile from '../../../assets/premium/PremiumFile.svg';
import PremiumLastSeen from '../../../assets/premium/PremiumLastSeen.svg';
import PremiumLimits from '../../../assets/premium/PremiumLimits.svg';
import PremiumMessagePrivacy from '../../../assets/premium/PremiumMessagePrivacy.svg';
import PremiumNoforwards from '../../../assets/premium/PremiumNoForwardsPrivacy.svg';
import PremiumReactions from '../../../assets/premium/PremiumReactions.svg';
import PremiumRichFormatting from '../../../assets/premium/PremiumRichFormatting.svg';
import PremiumSpeed from '../../../assets/premium/PremiumSpeed.svg';
import PremiumStatus from '../../../assets/premium/PremiumStatus.svg';
import PremiumStickers from '../../../assets/premium/PremiumStickers.svg';
import PremiumTags from '../../../assets/premium/PremiumTags.svg';
import PremiumTodo from '../../../assets/premium/PremiumTodo.svg';
import PremiumTranslate from '../../../assets/premium/PremiumTranslate.svg';
import PremiumVideo from '../../../assets/premium/PremiumVideo.svg';
import PremiumVoice from '../../../assets/premium/PremiumVoice.svg';

const LIMIT_ACCOUNTS = 4;
const STATUS_EMOJI_SIZE = 8 * REM;

const PREMIUM_FEATURE_COLOR_ICONS: Record<ApiPremiumSection, string> = {
  stories: PremiumStatus,
  double_limits: PremiumLimits,
  infinite_reactions: PremiumReactions,
  premium_stickers: PremiumStickers,
  animated_emoji: PremiumEmoji,
  no_ads: PremiumAds,
  voice_to_text: PremiumVoice,
  profile_badge: PremiumBadge,
  faster_download: PremiumSpeed,
  more_upload: PremiumFile,
  advanced_chat_management: PremiumChats,
  animated_userpics: PremiumVideo,
  emoji_status: PremiumStatus,
  translations: PremiumTranslate,
  saved_tags: PremiumTags,
  last_seen: PremiumLastSeen,
  message_privacy: PremiumMessagePrivacy,
  effects: PremiumEffects,
  ai_compose: PremiumAi,
  rich_formatting: PremiumRichFormatting,
  todo: PremiumTodo,
  pm_noforwards: PremiumNoforwards,
};

export type OwnProps = {
  isOpen?: boolean;
};

type StateProps = {
  currentUserId?: string;
  promo?: ApiPremiumPromo;
  fromUser?: ApiUser;
  fromUserStatusEmoji?: ApiSticker;
  fromUserStatusSet?: ApiStickerSet;
  toUser?: ApiUser;
  initialSection?: ApiPremiumSection;
  isPremium?: boolean;
  isSuccess?: boolean;
  isGift?: boolean;
  daysAmount?: number;
  gift?: ApiStarGift;
  limitChannels: number;
  limitPins: number;
  limitLinks: number;
  limitFolders: number;
  limits?: NonNullable<GlobalState['appConfig']>['limits'];
  premiumSlug?: string;
  premiumBotUsername?: string;
  premiumPromoOrder?: ApiPremiumSection[];
};

const PremiumMainModal = ({
  isOpen,
  currentUserId,
  fromUser,
  fromUserStatusEmoji,
  fromUserStatusSet,
  promo,
  initialSection,
  isPremium,
  limitChannels,
  limitLinks,
  limitFolders,
  limitPins,
  limits,
  premiumSlug,
  premiumBotUsername,
  isSuccess,
  isGift,
  toUser,
  daysAmount,
  premiumPromoOrder,
  gift,
}: OwnProps & StateProps) => {
  const {
    closePremiumModal, openInvoice, requestConfetti, openChatByUsername, loadStickers, openStickerSet,
  } = getActions();

  const lang = useLang();
  const { headerRef, handleScroll } = useHeroTitle();
  const contentRef = useRef<HTMLDivElement>();
  const [currentSection, setCurrentSection] = useState<ApiPremiumSection | undefined>(initialSection);
  const [selectedSubscriptionOption, setSelectedSubscriptionOption] = useState<ApiPremiumSubscriptionOption>();

  useEffect(() => {
    if (!isOpen) {
      setCurrentSection(undefined);
    } else if (initialSection) {
      setCurrentSection(initialSection);
    }
  }, [isOpen, initialSection]);

  const handleOpenSection = useLastCallback((section: ApiPremiumSection) => {
    setCurrentSection(section);
  });

  const handleResetSection = useLastCallback(() => {
    setCurrentSection(undefined);
  });

  const handleClickWithStartParam = useLastCallback((startParam?: string) => {
    if (premiumSlug) {
      openInvoice({
        type: 'slug',
        slug: premiumSlug,
      });
    } else if (premiumBotUsername) {
      openChatByUsername({
        username: premiumBotUsername,
        startParam: startParam || 'promo',
        shouldStartBot: true,
      });
      closePremiumModal();
    }
  });

  const handleClick = useLastCallback(() => {
    if (selectedSubscriptionOption) {
      handleClickWithStartParam(String(selectedSubscriptionOption.months));
    } else {
      handleClickWithStartParam();
    }
  });

  const handleChangeSubscriptionOption = useLastCallback((months: number) => {
    const foundOption = promo?.options.find((option) => option.months === months);
    setSelectedSubscriptionOption(foundOption);
  });

  const showConfetti = useLastCallback(() => {
    const content = contentRef.current;
    if (!isOpen || !content) return;

    requestMeasure(() => {
      const {
        top, left, width, height,
      } = content.getBoundingClientRect();
      requestConfetti({
        top,
        left,
        width,
        height,
        withStars: true,
      });
    });
  });

  const handleAdopt = useLastCallback(() => {
    if (isSuccess) showConfetti();
  });

  useEffect(() => {
    if (isSuccess) {
      showConfetti();
    }
  }, [isSuccess, showConfetti]);

  useSyncEffect(([prevIsPremium]) => {
    if (prevIsPremium === isPremium) return;

    showConfetti();
  }, [isPremium, showConfetti]);

  const filteredSections = useMemo(() => {
    if (!premiumPromoOrder) return PREMIUM_FEATURE_SECTIONS;
    return premiumPromoOrder.filter((section) => PREMIUM_FEATURE_SECTIONS.includes(section));
  }, [premiumPromoOrder]);

  useEffect(() => {
    if (!fromUserStatusEmoji || fromUserStatusSet) return;
    loadStickers({
      stickerSetInfo: fromUserStatusEmoji.stickerSetInfo,
    });
  }, [loadStickers, fromUserStatusEmoji, fromUserStatusSet]);

  useEffect(() => {
    const [defaultOption] = promo?.options ?? [];
    setSelectedSubscriptionOption(defaultOption);
  }, [promo]);

  const handleOpenStatusSet = useLastCallback(() => {
    if (!fromUserStatusSet) return;

    openStickerSet({
      stickerSetInfo: fromUserStatusSet,
    });
  });

  const fullMonthlyAmount = useMemo(() => {
    const monthOption = promo?.options.find((option) => option.months === 1);
    if (!monthOption) {
      return undefined;
    }
    return Number(monthOption.amount);
  }, [promo]);

  const subscribeButtonText = useMemo(() => {
    if (!selectedSubscriptionOption) {
      return undefined;
    }
    const { amount, months, currency } = selectedSubscriptionOption;
    const perMonthPrice = Math.floor(amount / months);
    return formatCurrency(
      lang,
      perMonthPrice,
      currency,
    );
  }, [selectedSubscriptionOption, lang]);

  if (!promo || (fromUserStatusEmoji && !fromUserStatusSet)) return undefined;

  const hasSubscribeButton = Boolean(!isPremium && selectedSubscriptionOption);
  // Only this title turns into the one of the modal header
  const hasPlainTitle = !gift && !isGift && !fromUser && !isPremium;
  const heroTitleClassName = buildClassName(heroStyles.heroTitle, !hasPlainTitle && heroStyles.fadingHeroTitle);

  function getHeaderText() {
    if (gift) {
      return lang('PremiumGiftHeader');
    }

    if (isGift) {
      const formattedDuration = daysAmount ? formatCountdownDays(lang, daysAmount) : '';
      return renderText(
        fromUser?.id === currentUserId
          ? lang('DialogTitlePremiumGiftSentTo', { user: getUserFullName(lang, toUser), amount: formattedDuration })
          : lang('DialogTitlePremiumGiftReceivedFrom', {
            user: getUserFullName(lang, fromUser), amount: formattedDuration,
          }),
        ['simple_markdown', 'emoji'],
      );
    }

    if (fromUserStatusSet && fromUser) {
      const emoji = fromUserStatusSet.thumbCustomEmojiId ? (
        <CustomEmoji className={styles.stickerSetLinkIcon} documentId={fromUserStatusSet.thumbCustomEmojiId} />
      ) : undefined;
      const link = (
        <span className={styles.stickerSetLink} onClick={handleOpenStatusSet}>
          {emoji}
          {renderText(fromUserStatusSet.title)}
        </span>
      );
      return lang('PremiumEmojiStatusTitle', { user: getUserFullName(lang, fromUser), link }, { withNodes: true });
    }

    return renderText(
      fromUser
        ? lang('TelegramPremiumUserDialogTitle', { user: getUserFullName(lang, fromUser) })
        : lang(isPremium ? 'TelegramPremiumSubscribedTitle' : 'TelegramPremium'),
      ['simple_markdown', 'emoji'],
    );
  }

  function getHeaderDescription() {
    if (gift && gift.type !== 'starGiftUnique' && gift.perUserTotal) {
      return lang('DescriptionGiftPremiumRequired2', { count: gift.perUserTotal }, {
        pluralValue: gift.perUserTotal,
      });
    }

    if (isGift) {
      return fromUser?.id === currentUserId
        ? lang('TelegramPremiumUserGiftedPremiumOutboundDialogSubtitle', { user: getUserFullName(lang, toUser) })
        : lang('TelegramPremiumUserGiftedPremiumDialogSubtitle');
    }

    if (fromUserStatusSet) {
      return lang('TelegramPremiumUserStatusDialogSubtitle');
    }

    return fromUser
      ? lang('TelegramPremiumUserDialogSubtitle')
      : lang(isPremium ? 'TelegramPremiumSubscribedSubtitle' : 'TelegramPremiumSubtitle');
  }

  function renderHeader() {
    if (gift) {
      const giftSticker = getStickerFromGift(gift);
      return (
        <ParticlesHeader
          model="sticker"
          sticker={giftSticker}
          color="purple"
          title={getHeaderText()}
          description={renderText(getHeaderDescription(), ['simple_markdown', 'emoji'])}
          className={styles.particlesHeader}
          titleClassName={heroTitleClassName}
        />
      );
    }

    if (!fromUserStatusEmoji) {
      return (
        <ParticlesHeader
          model="star-3d"
          color="purple"
          title={getHeaderText()}
          description={renderText(getHeaderDescription(), ['simple_markdown', 'emoji'])}
          className={styles.particlesHeader}
          titleClassName={heroTitleClassName}
        />
      );
    }

    return (
      <>
        <CustomEmoji
          className={styles.statusEmoji}
          onClick={handleOpenStatusSet}
          documentId={fromUserStatusEmoji.id}
          isBig
          size={STATUS_EMOJI_SIZE}
        />
        <h2 className={buildClassName(styles.heroText, heroTitleClassName)}>
          {getHeaderText()}
        </h2>
        <div className={styles.description}>
          {renderText(getHeaderDescription(), ['simple_markdown', 'emoji'])}
        </div>
      </>
    );
  }

  function renderStatusText() {
    if (!promo || (isGift && fromUser?.id === currentUserId)) {
      return undefined;
    }

    return (
      <IslandDescription dir={lang.isRtl ? 'rtl' : undefined} data-testid="premium-status-text">
        {renderTextWithEntities({
          text: promo.statusText,
          entities: promo.statusEntities,
        })}
      </IslandDescription>
    );
  }

  function renderSubscriptionOptions() {
    return (
      <Island>
        {promo?.options.map((option) => (
          <PremiumSubscriptionOption
            key={option.amount}
            option={option}
            onChange={handleChangeSubscriptionOption}
            fullMonthlyAmount={fullMonthlyAmount}
            checked={selectedSubscriptionOption?.months === option.months}
          />
        ))}
      </Island>
    );
  }

  function renderMainScreen() {
    return (
      <>
        <div
          className={buildClassName(styles.main, 'custom-scroll')}
          onScroll={handleScroll}
          data-testid="premium-content"
        >
          <div className={buildClassName(styles.content, hasSubscribeButton && styles.withFooter)}>
            {renderHeader()}
            {!isPremium && !isGift && Boolean(promo?.options.length) && renderSubscriptionOptions()}
            <Island>
              {filteredSections.map((section, index) => (
                <PremiumFeatureItem
                  key={section}
                  title={lang(PREMIUM_FEATURE_TITLES[section])}
                  text={section === 'double_limits'
                    ? lang(PREMIUM_FEATURE_DESCRIPTIONS[section], {
                      limit1: limitChannels,
                      limit2: limitFolders,
                      limit3: limitPins,
                      limit4: limitLinks,
                      limit5: LIMIT_ACCOUNTS,
                    })
                    : lang(PREMIUM_FEATURE_DESCRIPTIONS[section])}
                  icon={PREMIUM_FEATURE_COLOR_ICONS[section]}
                  index={index}
                  count={filteredSections.length}
                  section={section}
                  onClick={handleOpenSection}
                />
              ))}
            </Island>
            <IslandDescription dir={lang.isRtl ? 'rtl' : undefined}>
              {renderText(lang('AboutPremiumDescription'), ['simple_markdown'])}
            </IslandDescription>
            <IslandDescription dir={lang.isRtl ? 'rtl' : undefined}>
              {renderText(lang('AboutPremiumDescription2'), ['simple_markdown'])}
            </IslandDescription>
            {renderStatusText()}
          </div>
        </div>
        <div className={styles.header}>
          <ModalHeader ref={headerRef} className={heroStyles.header} noMask>
            <ModalCloseButton />
            <ModalTitle>
              <span className={buildClassName(heroStyles.headerTitle, !hasPlainTitle && heroStyles.fadingHeaderTitle)}>
                {lang('TelegramPremium')}
              </span>
            </ModalTitle>
          </ModalHeader>
        </div>
        {hasSubscribeButton && (
          <div className={styles.footer}>
            <Button
              pill
              isShiny
              withPremiumGradient
              onClick={handleClick}
              testId="premium-subscribe"
            >
              {lang('SubscribeToPremium', { price: subscribeButtonText }, { withNodes: true })}
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <Modal
      isOpen={Boolean(isOpen)}
      width="slim"
      height="auto"
      ariaLabel={lang('TelegramPremium')}
      dialogClassName={styles.dialog}
      noContentInlinePadding
      noScrollable
      onClose={closePremiumModal}
      onAdopt={handleAdopt}
    >
      <Transition ref={contentRef} name="slide" activeKey={currentSection ? 1 : 0} className={styles.transition}>
        {!currentSection ? renderMainScreen() : (
          <PremiumFeatureModal
            initialSection={currentSection}
            onBack={handleResetSection}
            promo={promo}
            onClickSubscribe={handleClickWithStartParam}
            isPremium={isPremium}
            limits={limits}
            premiumPromoOrder={premiumPromoOrder}
            subscriptionOption={selectedSubscriptionOption}
          />
        )}
      </Transition>
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => {
  const {
    premiumModal,
  } = selectTabState(global);

  const fromUser = premiumModal?.fromUserId ? selectUser(global, premiumModal.fromUserId) : undefined;
  const fromUserStatusEmoji = fromUser?.emojiStatus ? selectCustomEmoji(global, fromUser.emojiStatus.documentId)
    : undefined;
  const fromUserStatusSet = fromUserStatusEmoji ? selectStickerSet(global, fromUserStatusEmoji.stickerSetInfo)
    : undefined;

  return {
    currentUserId: global.currentUserId,
    promo: premiumModal?.promo,
    isSuccess: premiumModal?.isSuccess,
    isGift: premiumModal?.isGift,
    daysAmount: premiumModal?.daysAmount,
    gift: premiumModal?.gift,
    fromUser,
    fromUserStatusEmoji,
    fromUserStatusSet,
    toUser: premiumModal?.toUserId ? selectUser(global, premiumModal.toUserId) : undefined,
    initialSection: premiumModal?.initialSection,
    isPremium: selectIsCurrentUserPremium(global),
    limitChannels: selectPremiumLimit(global, 'channels'),
    limitFolders: selectPremiumLimit(global, 'dialogFilters'),
    limitPins: selectPremiumLimit(global, 'dialogFolderPinned'),
    limitLinks: selectPremiumLimit(global, 'channelsPublic'),
    limits: global.appConfig.limits,
    premiumSlug: global.appConfig.premiumInvoiceSlug,
    premiumBotUsername: global.appConfig.premiumBotUsername,
    premiumPromoOrder: global.appConfig.premiumPromoOrder,
  };
})(PremiumMainModal));
