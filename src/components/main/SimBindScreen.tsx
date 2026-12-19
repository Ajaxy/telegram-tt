import { memo, useMemo } from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type { ApiCountryCode, ApiUser } from '../../api/types';
import type { TabState } from '../../global/types';

import { selectTabState, selectUser } from '../../global/selectors';
import { selectPremiumLimit } from '../../global/selectors/limits';
import { IS_MULTIACCOUNT_SUPPORTED } from '../../util/browser/globalEnvironment';
import { formatPhoneNumberWithCode } from '../../util/phoneNumber';
import { LOCAL_TGS_PREVIEW_URLS, LOCAL_TGS_URLS } from '../common/helpers/animatedAssets';

import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useBackgroundMode from '../../hooks/window/useBackgroundMode';

import AnimatedIconWithPreview from '../common/AnimatedIconWithPreview';
import Wallpaper from '../common/Wallpaper';
import AccountMenuItems from '../left/main/AccountMenuItems';
import SettingsConfirmationModal from '../modals/settingsConfirmation/SettingsConfirmationModal.async';
import Button from '../ui/Button';
import DropdownMenu from '../ui/DropdownMenu';

import styles from './SimBindScreen.module.scss';

type StateProps = {
  currentUser?: ApiUser;
  phoneCodeList: ApiCountryCode[];
  accountsTotalLimit: number;
  settingsConfirmation: TabState['settingsConfirmation'];
};

const ICON_SIZE = 160;

const SimBindScreen = ({
  currentUser,
  phoneCodeList,
  accountsTotalLimit,
  settingsConfirmation,
}: StateProps) => {
  const { loadSimBindState, openSettingsConfirmation } = getActions();

  const lang = useLang();

  // The unfreeze update can be missed while offline, and the spec allows checking on resume
  useBackgroundMode(undefined, loadSimBindState);

  const handleLogOut = useLastCallback(() => {
    openSettingsConfirmation({ confirmation: 'logOut' });
  });

  const handleSwitchAccount = useLastCallback((url: string) => {
    window.location.replace(url);
  });

  const SwitchAccountButton = useMemo(() => {
    return ({ onTrigger }: { onTrigger: () => void }) => (
      <Button isText onClick={onTrigger}>
        {lang('SimBindSwitchAccount')}
      </Button>
    );
  }, [lang]);

  const phone = currentUser?.phoneNumber && formatPhoneNumberWithCode(phoneCodeList, currentUser.phoneNumber);

  return (
    <Wallpaper className={styles.container} isStatic>
      <div className={styles.wrapper} dir={lang.isRtl ? 'rtl' : undefined}>
        <AnimatedIconWithPreview
          tgsUrl={LOCAL_TGS_URLS.Lock}
          previewUrl={LOCAL_TGS_PREVIEW_URLS.Lock}
          size={ICON_SIZE}
          className={styles.icon}
        />
        <h2 className={styles.title}>{lang('SimBindTitle')}</h2>
        <p className={styles.text}>
          {lang('SimBindText', { phone: phone || lang('Phone') }, { withNodes: true, withMarkdown: true })}
        </p>
        {IS_MULTIACCOUNT_SUPPORTED && currentUser && (
          <DropdownMenu trigger={SwitchAccountButton} className="main-menu" positionX="center" withPortal>
            <AccountMenuItems
              currentUser={currentUser}
              totalLimit={accountsTotalLimit}
              onSwitchAccount={handleSwitchAccount}
            />
          </DropdownMenu>
        )}
        <Button color="danger" isText onClick={handleLogOut}>
          {lang('AccountSettingsLogout')}
        </Button>
      </div>
      {settingsConfirmation && <SettingsConfirmationModal modal={settingsConfirmation} isOpen />}
    </Wallpaper>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => ({
    currentUser: global.currentUserId ? selectUser(global, global.currentUserId) : undefined,
    phoneCodeList: global.countryList.phoneCodes,
    accountsTotalLimit: selectPremiumLimit(global, 'moreAccounts'),
    settingsConfirmation: selectTabState(global).settingsConfirmation,
  }),
)(SimBindScreen));
