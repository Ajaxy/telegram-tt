import { memo, useEffect, useMemo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiPrivacySettings } from '../../../api/types';
import type { GlobalState } from '../../../global/types';
import { SettingsScreens } from '../../../types';

import { ACCOUNT_TTL_OPTIONS } from '../../../config';
import {
  selectCanSetPasscode, selectIsCurrentUserFrozen,
  selectIsCurrentUserPremium,
} from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { formatCountdown } from '../../../util/dates/duration';
import { getClosestEntry } from '../../../util/getClosestEntry';

import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import StarIcon from '../../common/icons/StarIcon';
import Island, { IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Button from '../../ui/Button';
import Checkbox from '../../ui/Checkbox';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

type StateProps = {
  isCurrentUserPremium?: boolean;
  hasPassword?: boolean;
  hasPasscode?: boolean;
  canSetPasscode?: boolean;
  blockedCount: number;
  webAuthCount: number;
  isSensitiveEnabled?: boolean;
  canChangeSensitive?: boolean;
  canDisplayAutoarchiveSetting: boolean;
  shouldArchiveAndMuteNewNonContact?: boolean;
  shouldNewNonContactPeersRequirePremium?: boolean;
  shouldChargeForMessages: boolean;
  canDisplayChatInTitle?: boolean;
  isCurrentUserFrozen?: boolean;
  needAgeVideoVerification?: boolean;
  privacy: GlobalState['settings']['privacy'];
  accountDaysTtl?: number;
  defaultHistoryTtl?: number;
  passkeyCount?: number;
  arePasskeysAvailable?: boolean;
};

const DAYS_PER_MONTH = 30;

const SettingsPrivacy = ({
  isActive,
  isCurrentUserPremium,
  hasPassword,
  hasPasscode,
  blockedCount,
  webAuthCount,
  passkeyCount,
  arePasskeysAvailable,
  isSensitiveEnabled,
  canChangeSensitive,
  canDisplayAutoarchiveSetting,
  shouldArchiveAndMuteNewNonContact,
  shouldNewNonContactPeersRequirePremium,
  shouldChargeForMessages,
  canDisplayChatInTitle,
  canSetPasscode,
  needAgeVideoVerification,
  privacy,
  isCurrentUserFrozen,
  accountDaysTtl,
  defaultHistoryTtl,
  onReset,
}: OwnProps & StateProps) => {
  const {
    openDeleteAccountModal,
    loadPrivacySettings,
    loadBlockedUsers,
    updateContentSettings,
    loadDefaultHistoryTtl,
    loadGlobalPrivacySettings,
    updateGlobalPrivacySettings,
    loadWebAuthorizations,
    setSharedSettingOption,
    openSettingsScreen,
    loadAccountDaysTtl,
    openAgeVerificationModal,
    loadPasskeys,
    openPasskeyModal,
  } = getActions();

  useEffect(() => {
    if (!isCurrentUserFrozen) {
      loadBlockedUsers();
      loadPrivacySettings({});
      loadWebAuthorizations();
      loadPasskeys();
    }
  }, [isCurrentUserFrozen]);

  useEffect(() => {
    if (isActive && !isCurrentUserFrozen) {
      loadDefaultHistoryTtl();
      loadGlobalPrivacySettings();
      loadAccountDaysTtl();
    }
  }, [isActive, isCurrentUserFrozen]);

  const lang = useLang();
  const defaultHistoryTtlText = defaultHistoryTtl === undefined
    ? lang('Loading')
    : defaultHistoryTtl === 0
      ? lang('SettingsItemPrivacyOff')
      : formatCountdown(lang, defaultHistoryTtl);

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  const handleArchiveAndMuteChange = useLastCallback((isEnabled: boolean) => {
    updateGlobalPrivacySettings({
      shouldArchiveAndMuteNewNonContact: isEnabled,
    });
  });

  const handleChatInTitleChange = useLastCallback((isChecked: boolean) => {
    setSharedSettingOption({
      canDisplayChatInTitle: isChecked,
    });
  });

  const handleUpdateContentSettings = useLastCallback((isChecked: boolean) => {
    updateContentSettings({ isSensitiveEnabled: isChecked });
  });

  const handleAgeVerification = useLastCallback(() => {
    openAgeVerificationModal();
  });

  const handleOpenDeleteAccountModal = useLastCallback(() => {
    if (!accountDaysTtl) return;
    openDeleteAccountModal({ days: accountDaysTtl });
  });

  const handleOpenPasskeys = useLastCallback(() => {
    if (!arePasskeysAvailable || passkeyCount === undefined) return;
    if (passkeyCount === 0) {
      openPasskeyModal();
      return;
    }

    openSettingsScreen({ screen: SettingsScreens.Passkeys });
  });

  const handleOpenAutoDeleteMessages = useLastCallback(() => {
    if (defaultHistoryTtl === undefined) return;

    openSettingsScreen({ screen: SettingsScreens.AutoDeleteMessages });
  });

  const dayOption = useMemo(() => {
    if (!accountDaysTtl) return undefined;
    return getClosestEntry(ACCOUNT_TTL_OPTIONS, accountDaysTtl / DAYS_PER_MONTH).toString();
  }, [accountDaysTtl]);

  function getVisibilityValue(setting?: ApiPrivacySettings) {
    if (!setting) return lang('Loading');

    const { visibility, shouldAllowPremium, botsPrivacy } = setting;

    const isAllowBots = botsPrivacy === 'allow';
    const isVisibilityEverybody = visibility === 'everybody';
    const shouldShowBotsString = isAllowBots && !isVisibilityEverybody;

    const blockCount = setting.blockChatIds.length + setting.blockUserIds.length;
    const allowCount = setting.allowChatIds.length + setting.allowUserIds.length;
    const total = [];
    if (blockCount) total.push(`-${blockCount}`);
    if (allowCount && !isVisibilityEverybody) total.push(`+${allowCount}`);

    const botPrivacyString = shouldShowBotsString ? lang('PrivacyValueBots') : '';
    const totalString = lang.conjunction(total);

    const exceptionString = [botPrivacyString, totalString].filter(Boolean).join(' ');
    if (shouldShowBotsString && !isVisibilityEverybody) return exceptionString;

    if (shouldAllowPremium) {
      return lang(exceptionString ? 'ContactsAndPremium' : 'PrivacyPremium');
    }

    switch (visibility) {
      case 'everybody':
        return `${lang('P2PEverybody')} ${exceptionString}`;

      case 'contacts':
        return `${lang('P2PContacts')} ${exceptionString}`;

      case 'nobody':
        return `${lang('P2PNobody')} ${exceptionString}`;
    }

    return undefined;
  }

  return (
    <div className="settings-content custom-scroll">
      <Island>
        <Row
          before={<RowIcon name="block-filled" color="red" />}
          title={lang('BlockedUsers')}
          after={blockedCount || undefined}
          afterClassName="settings-item__current-value"
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyBlockedUsers })}
        />
        {canSetPasscode && (
          <Row
            before={<RowIcon name="lock-filled" color="blue" />}
            title={lang('Passcode')}
            subtitle={lang(hasPasscode ? 'SettingsItemPrivacyOn' : 'SettingsItemPrivacyOff')}
            subtitleDir="auto"
            dividerInset={RowDividerInset.IconCompact}
            onClick={() => openSettingsScreen({
              screen: hasPasscode ? SettingsScreens.PasscodeEnabled : SettingsScreens.PasscodeDisabled,
            })}
          />
        )}
        <Row
          before={<RowIcon name="2fa-filled" color="green" />}
          title={lang('TwoStepVerification')}
          subtitle={lang(hasPassword ? 'SettingsItemPrivacyOn' : 'SettingsItemPrivacyOff')}
          subtitleDir="auto"
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => openSettingsScreen({
            screen: hasPassword ? SettingsScreens.TwoFaEnabled : SettingsScreens.TwoFaDisabled,
          })}
        />
        {arePasskeysAvailable && (
          <Row
            before={<RowIcon name="key-filled" color="gray" />}
            title={lang('SettingsItemPrivacyPasskeys')}
            subtitle={lang(passkeyCount === undefined ? 'Loading'
              : passkeyCount > 0 ? 'SettingsItemPrivacyOn' : 'SettingsItemPrivacyOff')}
            subtitleDir="auto"
            dividerInset={RowDividerInset.IconCompact}
            onClick={handleOpenPasskeys}
          />
        )}
        {webAuthCount > 0 && (
          <Row
            before={<RowIcon name="web-filled" color="purple" />}
            title={lang('PrivacySettingsWebSessions')}
            after={webAuthCount}
            afterClassName="settings-item__current-value"
            dividerInset={RowDividerInset.IconCompact}
            onClick={() => openSettingsScreen({ screen: SettingsScreens.ActiveWebsites })}
          />
        )}
        {!isCurrentUserFrozen && (
          <Row
            before={<RowIcon name="timer-filled" color="orange" />}
            title={lang('AutoDeleteMessages')}
            subtitle={defaultHistoryTtlText}
            subtitleDir="auto"
            dividerInset={RowDividerInset.IconCompact}
            disabled={defaultHistoryTtl === undefined}
            onClick={handleOpenAutoDeleteMessages}
          />
        )}
      </Island>

      <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>{lang('PrivacyTitle')}</IslandTitle>
      <Island>
        <Row
          title={lang('PrivacyPhoneTitle')}
          subtitle={getVisibilityValue(privacy.phoneNumber)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyPhoneNumber })}
        />
        <Row
          title={lang('LastSeenTitle')}
          subtitle={getVisibilityValue(privacy.lastSeen)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyLastSeen })}
        />
        <Row
          title={lang('PrivacyProfilePhotoTitle')}
          subtitle={getVisibilityValue(privacy.profilePhoto)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyProfilePhoto })}
        />
        <Row
          title={lang('PrivacyBio')}
          subtitle={getVisibilityValue(privacy.bio)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyBio })}
        />
        <Row
          title={lang('PrivacyBirthday')}
          subtitle={getVisibilityValue(privacy.birthday)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyBirthday })}
        />
        <Row
          title={lang('PrivacyGifts')}
          subtitle={getVisibilityValue(privacy.gifts)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyGifts })}
        />
        <Row
          title={lang('PrivacyMusic')}
          subtitle={getVisibilityValue(privacy.savedMusic)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacySavedMusic })}
        />
        <Row
          title={lang('PrivacyForwardsTitle')}
          subtitle={getVisibilityValue(privacy.forwards)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyForwarding })}
        />
        <Row
          title={lang('WhoCanCallMe')}
          subtitle={getVisibilityValue(privacy.phoneCall)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyPhoneCall })}
        />
        <Row
          title={lang('PrivacyVoiceMessagesTitle')}
          subtitle={getVisibilityValue(privacy.voiceMessages)}
          subtitleDir="auto"
          after={isCurrentUserPremium && <StarIcon size="big" type="premium" />}
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyVoiceMessages })}
        />
        <Row
          title={lang('PrivacyMessagesTitle')}
          subtitle={shouldChargeForMessages ? lang('PrivacyPaidMessagesValue')
            : shouldNewNonContactPeersRequirePremium
              ? lang('PrivacyMessagesContactsAndPremium')
              : lang('P2PEverybody')}
          subtitleDir="auto"
          after={isCurrentUserPremium && <StarIcon size="big" type="premium" />}
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyMessages })}
        />
        <Row
          title={lang('WhoCanAddMe')}
          subtitle={getVisibilityValue(privacy.chatInvite)}
          subtitleDir="auto"
          dividerInset={RowDividerInset.Edge}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.PrivacyGroupChats })}
        />
      </Island>

      {canChangeSensitive && (
        <>
          <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>
            {lang('SettingsSensitiveTitle')}
          </IslandTitle>
          <Island>
            <Checkbox
              label={lang('SettingsSensitiveDisableFiltering')}
              subLabel={lang('SettingsSensitiveAbout')}
              checked={Boolean(isSensitiveEnabled)}
              disabled={!canChangeSensitive || (!isSensitiveEnabled && needAgeVideoVerification)}
              onCheck={handleUpdateContentSettings}
            />
            {!isSensitiveEnabled && needAgeVideoVerification && (
              <Button
                color="primary"
                noForcedUpperCase
                className="settings-unlock-button"
                onClick={handleAgeVerification}
              >
                <span className="settings-unlock-button-title">
                  {lang('ButtonAgeVerification')}
                </span>
              </Button>
            )}
          </Island>
        </>
      )}

      {canDisplayAutoarchiveSetting && (
        <>
          <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>
            {lang('NewChatsFromNonContacts')}
          </IslandTitle>
          <Island>
            <Checkbox
              label={lang('ArchiveAndMute')}
              subLabel={lang('ArchiveAndMuteInfo')}
              checked={Boolean(shouldArchiveAndMuteNewNonContact)}
              onCheck={handleArchiveAndMuteChange}
            />
          </Island>
        </>
      )}

      <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>
        {lang('SettingsWindowSystem')}
      </IslandTitle>
      <Island>
        <Checkbox
          label={lang('SettingsTitleChatName')}
          checked={Boolean(canDisplayChatInTitle)}
          onCheck={handleChatInTitleChange}
        />
      </Island>

      <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>
        {lang('DeleteMyAccount')}
      </IslandTitle>
      <Island>
        <Row
          title={lang('DeleteAccountIfAwayFor')}
          after={lang('Months', { count: dayOption }, { pluralValue: 1 })}
          afterClassName="settings-item__current-value"
          dividerInset={RowDividerInset.WideCompact}
          onClick={handleOpenDeleteAccountModal}
        />
      </Island>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const {
      settings: {
        byKey: {
          hasPassword, isSensitiveEnabled, canChangeSensitive, shouldArchiveAndMuteNewNonContact,
          shouldNewNonContactPeersRequirePremium, nonContactPeersPaidStars, defaultHistoryTtl,
        },
        privacy,
        accountDaysTtl,
        passkeys,
      },
      blocked,
      passcode: {
        hasPasscode,
      },
      appConfig,
    } = global;

    const { canDisplayChatInTitle } = selectSharedSettings(global);
    const shouldChargeForMessages = Boolean(nonContactPeersPaidStars);
    const isCurrentUserFrozen = selectIsCurrentUserFrozen(global);
    const isCurrentUserPremium = selectIsCurrentUserPremium(global);

    return {
      isCurrentUserPremium,
      hasPassword,
      hasPasscode: Boolean(hasPasscode),
      blockedCount: blocked.totalCount,
      webAuthCount: global.activeWebSessions.orderedHashes.length,
      isSensitiveEnabled,
      canDisplayAutoarchiveSetting: appConfig.canDisplayAutoarchiveSetting || isCurrentUserPremium,
      shouldArchiveAndMuteNewNonContact,
      canChangeSensitive,
      shouldNewNonContactPeersRequirePremium,
      shouldChargeForMessages,
      needAgeVideoVerification: Boolean(appConfig.needAgeVideoVerification),
      privacy,
      canDisplayChatInTitle,
      canSetPasscode: selectCanSetPasscode(global),
      isCurrentUserFrozen,
      accountDaysTtl,
      defaultHistoryTtl,
      passkeyCount: passkeys?.length,
      arePasskeysAvailable: appConfig.arePasskeysAvailable,
    };
  },
)(SettingsPrivacy));
