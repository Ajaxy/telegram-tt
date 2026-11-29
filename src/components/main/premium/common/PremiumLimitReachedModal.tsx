import { memo, useCallback, useEffect } from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type { ApiLimitTypeWithModal } from '../../../../api/types';
import type { IconName } from '../../../../types/icons';
import type { LangKey, PluralLangKeyWithVariables } from '../../../../types/language';
import type { LangFn } from '../../../../util/localization';

import { MAX_UPLOAD_FILEPART_SIZE } from '../../../../config';
import { selectIsCurrentUserPremium, selectIsPremiumPurchaseBlocked } from '../../../../global/selectors';
import { selectPremiumLimit } from '../../../../global/selectors/limits';
import buildClassName from '../../../../util/buildClassName';
import { formatFileSize } from '../../../../util/text/textFormat';
import { DEFAULT_LIMITS } from '../../../../limits';
import renderText from '../../../common/helpers/renderText';

import useFlag from '../../../../hooks/useFlag';
import useLang from '../../../../hooks/useLang';

import Button from '../../../ui/Button';
import Modal from '../../../ui/Modal';
import PremiumLimitsCompare from './PremiumLimitsCompare';

import styles from './PremiumLimitReachedModal.module.scss';

type StoryLimitType = 'storiesExpiring' | 'storiesWeekly' | 'storiesMonthly';
type RegularLimitType = Exclude<ApiLimitTypeWithModal, StoryLimitType>;

const LIMIT_DESCRIPTION = {
  dialogFiltersChats: 'LimitReachedChatInFolders',
  uploadMaxFileparts: 'LimitReachedFileSize',
  dialogFilters: 'LimitReachedFolders',
  dialogFolderPinned: 'LimitReachedPinDialogs',
  channelsPublic: 'LimitReachedPublicLinks',
  channels: 'LimitReachedCommunities',
  chatlistInvites: 'LimitReachedFolderLinks',
  chatlistJoined: 'LimitReachedSharedFolders',
  savedDialogsPinned: 'LimitReachedPinSavedDialogs',
} as const satisfies Record<RegularLimitType, LangKey>;

const LIMIT_DESCRIPTION_BLOCKED = {
  dialogFiltersChats: 'LimitReachedChatInFoldersLocked',
  uploadMaxFileparts: 'LimitReachedFileSizeLocked',
  dialogFilters: 'LimitReachedFoldersLocked',
  dialogFolderPinned: 'LimitReachedPinDialogsLocked',
  channelsPublic: 'LimitReachedPublicLinksLocked',
  channels: 'LimitReachedCommunitiesLocked',
  chatlistInvites: 'LimitReachedFolderLinksLocked',
  chatlistJoined: 'LimitReachedSharedFoldersLocked',
  savedDialogsPinned: 'LimitReachedPinDialogsLocked',
} as const satisfies Record<RegularLimitType, LangKey>;

const LIMIT_DESCRIPTION_PREMIUM = {
  dialogFiltersChats: 'LimitReachedChatInFoldersPremium',
  uploadMaxFileparts: 'LimitReachedFileSizePremium',
  dialogFilters: 'LimitReachedFoldersPremium',
  dialogFolderPinned: 'LimitReachedPinDialogsPremium',
  channelsPublic: 'LimitReachedPublicLinksPremium',
  channels: 'LimitReachedCommunitiesPremium',
  chatlistInvites: 'LimitReachedFolderLinksPremium',
  chatlistJoined: 'LimitReachedSharedFoldersPremium',
  savedDialogsPinned: 'LimitReachedPinDialogsPremium',
} as const satisfies Record<RegularLimitType, LangKey>;

const STORY_LIMIT_DESCRIPTION = {
  storiesExpiring: 'LimitReachedStoriesExpiring',
  storiesWeekly: 'LimitReachedStoriesWeekly',
  storiesMonthly: 'LimitReachedStoriesMonthly',
} as const satisfies Record<StoryLimitType, PluralLangKeyWithVariables>;

const STORY_LIMIT_DESCRIPTION_FINAL = {
  storiesExpiring: 'LimitReachedStoriesExpiringFinal',
  storiesWeekly: 'LimitReachedStoriesWeeklyFinal',
  storiesMonthly: 'LimitReachedStoriesMonthlyFinal',
} as const satisfies Record<StoryLimitType, PluralLangKeyWithVariables>;

const LIMIT_ICON: Record<ApiLimitTypeWithModal, IconName> = {
  dialogFiltersChats: 'chat-badge',
  uploadMaxFileparts: 'file-badge',
  dialogFilters: 'folder-filled',
  dialogFolderPinned: 'pin-filled',
  channelsPublic: 'link-badge',
  channels: 'chats-badge',
  chatlistInvites: 'link-badge',
  chatlistJoined: 'folder-filled',
  savedDialogsPinned: 'pin-filled',
  storiesExpiring: 'play-story',
  storiesWeekly: 'play-story',
  storiesMonthly: 'play-story',
};

const LIMIT_VALUE_FORMATTER: Partial<Record<ApiLimitTypeWithModal, (...args: any[]) => string>> = {
  uploadMaxFileparts: (lang: LangFn, value: number) => {
    // The real size is not exactly 4gb, so we need to round it
    if (value === 8000) return lang('MediaSizeGB', { size: 4 }, { pluralValue: 4 });
    if (value === 4000) return lang('MediaSizeGB', { size: 2 }, { pluralValue: 2 });
    return formatFileSize(lang, value * MAX_UPLOAD_FILEPART_SIZE);
  },
};

function getLimiterDescription({
  lang,
  limitType,
  isPremium,
  canBuyPremium,
  defaultValue,
  premiumValue,
  valueFormatter,
}: {
  lang: LangFn;
  limitType?: ApiLimitTypeWithModal;
  isPremium?: boolean;
  canBuyPremium?: boolean;
  defaultValue?: number;
  premiumValue?: number;
  valueFormatter?: (...args: any[]) => string;
}) {
  if (!limitType) {
    return undefined;
  }

  if (isStoryLimitType(limitType)) {
    const count = (isPremium ? premiumValue : defaultValue)!;
    const key = isPremium || !canBuyPremium
      ? STORY_LIMIT_DESCRIPTION_FINAL[limitType]
      : STORY_LIMIT_DESCRIPTION[limitType];

    return lang(key, { count }, { pluralValue: count });
  }

  const defaultValueFormatted = valueFormatter ? valueFormatter(lang, defaultValue) : defaultValue;
  const premiumValueFormatted = valueFormatter ? valueFormatter(lang, premiumValue) : premiumValue;

  if (isPremium) {
    return limitType === 'channelsPublic'
      ? lang(LIMIT_DESCRIPTION_PREMIUM[limitType])
      : lang(LIMIT_DESCRIPTION_PREMIUM[limitType], { limit: premiumValueFormatted });
  }

  if (canBuyPremium) {
    return limitType === 'channelsPublic'
      ? lang(LIMIT_DESCRIPTION[limitType], { limit2: premiumValueFormatted })
      : lang(LIMIT_DESCRIPTION[limitType], { limit: defaultValueFormatted, limit2: premiumValueFormatted });
  }

  return limitType === 'channelsPublic'
    ? lang(LIMIT_DESCRIPTION_BLOCKED[limitType])
    : lang(LIMIT_DESCRIPTION_BLOCKED[limitType], { limit: defaultValueFormatted });
}

function isStoryLimitType(limitType: ApiLimitTypeWithModal): limitType is StoryLimitType {
  return limitType in STORY_LIMIT_DESCRIPTION;
}

export type OwnProps = {
  limit?: ApiLimitTypeWithModal;
};

type StateProps = {
  defaultValue?: number;
  premiumValue?: number;
  isPremium?: boolean;
  canBuyPremium?: boolean;
};

const PremiumLimitReachedModal = ({
  defaultValue,
  premiumValue,
  limit,
  isPremium,
  canBuyPremium,
}: OwnProps & StateProps) => {
  const { closeLimitReachedModal, openPremiumModal } = getActions();
  const lang = useLang();

  const [isClosing, startClosing, stopClosing] = useFlag();

  const handleClick = useCallback(() => {
    openPremiumModal();
    startClosing();
  }, [openPremiumModal, startClosing]);

  useEffect(() => {
    if (!limit && isClosing) stopClosing();
  }, [isClosing, limit, stopClosing]);

  const title = lang('LimitReached');
  const valueFormatter = limit && LIMIT_VALUE_FORMATTER[limit];
  const description = getLimiterDescription({
    lang,
    limitType: limit,
    isPremium,
    canBuyPremium,
    defaultValue,
    premiumValue,
    valueFormatter,
  });
  const icon = limit && LIMIT_ICON[limit];
  const canUpgrade = canBuyPremium && !isPremium;

  return (
    <Modal
      onClose={startClosing}
      onCloseAnimationEnd={closeLimitReachedModal}
      isOpen={Boolean(limit) && !isClosing}
      title={title}
      className={styles.root}
    >
      {!canUpgrade && (
        <div className={styles.limitBadge}>
          <i className={buildClassName(styles.limitIcon, icon, 'icon')} />
          <div className={styles.limitValue}>
            {valueFormatter?.(
              lang, isPremium ? premiumValue : defaultValue,
            ) || (isPremium ? premiumValue : defaultValue)}
          </div>
        </div>
      )}

      {canUpgrade && (
        <PremiumLimitsCompare
          className={styles.limitCompare}
          leftValue={valueFormatter?.(lang, defaultValue) || defaultValue?.toString()}
          rightValue={valueFormatter?.(lang, premiumValue) || premiumValue?.toString()}
          floatingBadgeIcon={icon}
        />
      )}

      <div>
        {renderText(description || '', ['simple_markdown', 'br'])}
      </div>

      <div className={styles.dialogButtons}>
        <Button
          className="confirm-dialog-button"
          isText
          onClick={startClosing}
          color="primary"
        >
          {lang(canUpgrade ? 'Cancel' : 'OK')}
        </Button>
        {canUpgrade
          && (
            <Button
              className="confirm-dialog-button"
              isText
              onClick={handleClick}
              color="primary"
              iconName="double-badge"
              iconClassName={styles.x2}
              iconAlignment="end"
            >
              {lang('IncreaseLimit')}
            </Button>
          )}
      </div>
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { limit }): Complete<StateProps> => {
    const { limits } = global.appConfig;
    const isPremium = selectIsCurrentUserPremium(global);

    return {
      defaultValue: limit ? limits?.[limit]?.[0] ?? DEFAULT_LIMITS[limit][0] : undefined,
      premiumValue: limit ? selectPremiumLimit(global, limit) : undefined,
      canBuyPremium: !selectIsPremiumPurchaseBlocked(global),
      isPremium,
    };
  },
)(PremiumLimitReachedModal));
