import type { TeactNode } from '../../../lib/teact/teact';
import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAttachBot, ApiUser } from '../../../api/types';
import type { GlobalState } from '../../../global/types';
import { type AnimationLevel, LeftColumnContent, SettingsScreens, type ThemeKey } from '../../../types';

import {
  ANIMATION_LEVEL_MAX, ANIMATION_LEVEL_MED, ANIMATION_LEVEL_MIN, BETA_CHANGELOG_URL, FEEDBACK_URL,
  IS_BETA, IS_TEST, PRODUCTION_HOSTNAME,
} from '../../../config';
import {
  INITIAL_PERFORMANCE_STATE_MAX, INITIAL_PERFORMANCE_STATE_MED, INITIAL_PERFORMANCE_STATE_MIN,
} from '../../../global/initialState';
import { selectIsNewsFeedAvailable, selectTabState, selectTheme, selectUser } from '../../../global/selectors';
import { selectSharedSettings } from '../../../global/selectors/sharedState';
import { IS_TAURI } from '../../../util/browser/globalEnvironment';
import { getPromptInstall } from '../../../util/installPrompt';
import { switchPermanentWebVersion } from '../../../util/permanentWebVersion';
import { getSystemTheme } from '../../../util/systemTheme';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Island from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Switcher from '../../ui/Switcher';
import Toggle from '../../ui/Toggle';
import MobileSettingsAccounts from './MobileSettingsAccounts';
import SettingsRow from './SettingsRow';

import styles from './SettingsMain.module.scss';

type OwnProps = {
  sessionCount: number;
  children: TeactNode;
};

type StateProps = {
  currentUser?: ApiUser;
  attachBots: Record<string, ApiAttachBot>;
  theme: ThemeKey;
  canInstall: boolean;
  isNewsAvailable: boolean;
  hasPasscode?: boolean;
  animationLevel: AnimationLevel;
} & Pick<GlobalState, 'archiveSettings'>;

const MobileSettingsMenu = ({
  currentUser,
  sessionCount,
  children,
  attachBots,
  theme,
  canInstall,
  isNewsAvailable,
  hasPasscode,
  animationLevel,
  archiveSettings,
}: OwnProps & StateProps) => {
  const {
    openChat, openChatWithInfo, openLeftColumnContent, openSettingsScreen,
    callAttachBot, openChatByUsername, openUrl, setSharedSettingOption, updatePerformanceSettings,
  } = getActions();
  const lang = useLang();
  const animationLevelValue = animationLevel === ANIMATION_LEVEL_MAX ? 'max'
    : animationLevel === ANIMATION_LEVEL_MIN ? 'min' : 'mid';

  const handleTheme = useLastCallback(() => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setSharedSettingOption({ theme: nextTheme, shouldUseSystemTheme: nextTheme === getSystemTheme() });
  });

  const handleSwitchVersion = useLastCallback(() => {
    if (hasPasscode) {
      openSettingsScreen({ screen: SettingsScreens.PasscodeTurnOff });
      return;
    }

    switchPermanentWebVersion('K');
  });

  const handleAnimations = useLastCallback(() => {
    const nextLevel = animationLevel === ANIMATION_LEVEL_MAX ? ANIMATION_LEVEL_MIN
      : animationLevel === ANIMATION_LEVEL_MIN ? ANIMATION_LEVEL_MED : ANIMATION_LEVEL_MAX;
    const performanceSettings = nextLevel === ANIMATION_LEVEL_MAX ? INITIAL_PERFORMANCE_STATE_MAX
      : nextLevel === ANIMATION_LEVEL_MIN ? INITIAL_PERFORMANCE_STATE_MIN : INITIAL_PERFORMANCE_STATE_MED;
    setSharedSettingOption({ animationLevel: nextLevel, wasAnimationLevelSetManually: true });
    updatePerformanceSettings(performanceSettings);
  });

  return (
    <>
      {currentUser && <MobileSettingsAccounts currentUser={currentUser} />}
      {currentUser && (
        <Island>
          <SettingsRow
            before={<RowIcon className={styles.iconRed} name="account-filled" color="blue" />}
            title={lang('MenuMyProfile')}
            dividerInset={RowDividerInset.IconCompact}
            onClick={() => openChatWithInfo({ id: currentUser.id, shouldReplaceHistory: true, isOwnProfile: true })}
          />
        </Island>
      )}
      <Island>
        {currentUser && (
          <SettingsRow
            before={<RowIcon className={styles.iconBlue} name="saved-messages" color="blue" />}
            title={lang('MenuSavedMessages')}
            dividerInset={RowDividerInset.IconCompact}
            onClick={() => openChat({ id: currentUser.id, shouldReplaceHistory: true })}
          />
        )}
        <SettingsRow
          before={<RowIcon className={styles.iconGreen} name="phone" color="green" />}
          title={lang('Calls')}
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.Calls })}
        />
        <SettingsRow
          before={<RowIcon className={styles.iconPurple} name="group" color="purple" />}
          title={lang('MenuContacts')}
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.Contacts })}
        />
        {isNewsAvailable && (
          <SettingsRow
            before={<RowIcon name="news" color="blue" />}
            title={lang('NewsTitle')}
            dividerInset={RowDividerInset.IconCompact}
            onClick={() => openLeftColumnContent({ contentKey: LeftColumnContent.News })}
          />
        )}
        <SettingsRow
          before={<RowIcon className={styles.iconOrange} name="devices-filled" color="orange" />}
          title={lang('SessionsTitle')}
          after={sessionCount > 0 ? sessionCount : undefined}
          afterClassName="settings-item__current-value"
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.ActiveSessions })}
          testId="settings-sessions"
        />
        <SettingsRow
          before={<RowIcon className={styles.iconFolder} name="folder-filled" color="blue" />}
          title={lang('Filters')}
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.Folders })}
          testId="settings-folders"
        />
        {archiveSettings.isHidden && (
          <Row
            before={<RowIcon name="archive" color="gray" />}
            title={lang('MenuArchivedChats')}
            dividerInset={RowDividerInset.IconCompact}
            onClick={() => openLeftColumnContent({ contentKey: LeftColumnContent.Archived })}
          />
        )}
      </Island>
      {children}
      {Object.values(attachBots).some((bot) => bot.isForSideMenu) && (
        <Island>
          {Object.values(attachBots).filter((bot) => bot.isForSideMenu).map((bot) => (
            <Row
              key={bot.id}
              before={<RowIcon name="bots" color="blue" />}
              title={bot.shortName}
              dividerInset={RowDividerInset.IconCompact}
              onClick={() => callAttachBot({ bot, isFromSideMenu: true })}
            />
          ))}
        </Island>
      )}
      <Island>
        <Row
          before={<RowIcon name="darkmode" color="gray" />}
          title={lang('MenuNightMode')}
          after={(
            <Switcher
              label={lang(theme === 'dark' ? 'AriaMenuDisableNightMode' : 'AriaMenuEnableNightMode')}
              checked={theme === 'dark'}
              inactive
            />
          )}
          dividerInset={RowDividerInset.IconCompact}
          onClick={handleTheme}
        />
        <Row
          before={<RowIcon name="animations" color="purple" />}
          title={lang('MenuUIFeaturesSwitch')}
          after={<Toggle value={animationLevelValue} />}
          dividerInset={RowDividerInset.IconCompact}
          onClick={handleAnimations}
        />
        <Row
          before={<RowIcon name="help" color="blue" />}
          title={lang('MenuTelegramFeatures')}
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => openChatByUsername({ username: lang('TelegramFeaturesUsername') })}
        />
        <Row
          before={<RowIcon name="bug" color="red" />}
          title={lang('MenuReportBug')}
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => openUrl({ url: FEEDBACK_URL })}
        />
        {IS_BETA && (
          <Row
            before={<RowIcon name="permissions" color="blue" />}
            title={lang('MenuBetaChangelog')}
            dividerInset={RowDividerInset.IconCompact}
            onClick={() => openUrl({ url: BETA_CHANGELOG_URL })}
          />
        )}
        {!IS_TAURI && (window.location.hostname === PRODUCTION_HOSTNAME || IS_TEST) && (
          <Row
            before={<RowIcon name="web" color="blue" />}
            title={lang('MenuSwitchToK')}
            dividerInset={RowDividerInset.IconCompact}
            onClick={handleSwitchVersion}
          />
        )}
        {canInstall && (
          <Row
            before={<RowIcon name="install" color="blue" />}
            title={lang('MenuInstallApp')}
            dividerInset={RowDividerInset.IconCompact}
            onClick={getPromptInstall()}
          />
        )}
      </Island>
    </>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const { currentUserId, archiveSettings } = global;
    return {
      currentUser: currentUserId ? selectUser(global, currentUserId) : undefined,
      attachBots: global.attachMenu.bots,
      theme: selectTheme(global),
      canInstall: Boolean(selectTabState(global).canInstall),
      isNewsAvailable: selectIsNewsFeedAvailable(global),
      hasPasscode: global.passcode.hasPasscode,
      animationLevel: selectSharedSettings(global).animationLevel,
      archiveSettings,
    };
  },
)(MobileSettingsMenu));
