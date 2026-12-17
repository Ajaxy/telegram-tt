import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiUser } from '../../../api/types';
import type { CustomPeer } from '../../../types';

import { temporarilySuspendCacheUpdate } from '../../../global/cache';
import { getCurrentMaxAccountCount, getCurrentProdAccountCount, getUserFullName } from '../../../global/helpers';
import { selectPremiumLimit } from '../../../global/selectors/limits';
import { IS_MULTIACCOUNT_SUPPORTED } from '../../../util/browser/globalEnvironment';
import { IS_SAFARI } from '../../../util/browser/windowEnvironment';
import { getAccountSlotUrl } from '../../../util/multiaccount';

import useLang from '../../../hooks/useLang';
import useMultiaccountInfo from '../../../hooks/useMultiaccountInfo';

import Avatar from '../../common/Avatar';
import Island from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';

import styles from './SettingsMain.module.scss';

type OwnProps = {
  currentUser: ApiUser;
};

type StateProps = {
  accountsLimit: number;
};

const MobileSettingsAccounts = ({ currentUser, accountsLimit }: OwnProps & StateProps) => {
  const { showNotification, openChatWithInfo } = getActions();
  const lang = useLang();
  const accounts = useMultiaccountInfo(currentUser);
  const currentCount = getCurrentProdAccountCount();
  const shouldShowLimit = currentCount >= getCurrentMaxAccountCount();
  let freeSlot = 1;
  while (accounts[freeSlot]) freeSlot += 1;

  function navigate(url: string) {
    if (IS_SAFARI) temporarilySuspendCacheUpdate();
    window.location.assign(url);
  }

  function addAccount() {
    if (shouldShowLimit) {
      showNotification({
        title: lang('PremiumLimitAccountsTitle'),
        message: currentUser.isPremium ? lang('PremiumLimitAccounts') : lang('PremiumLimitAccountsNoPremium'),
      });
      return;
    }

    navigate(getAccountSlotUrl(freeSlot, true));
  }

  return (
    <Island>
      <Row
        before={<Avatar peer={currentUser} size={32} className={styles.accountAvatar} />}
        title={getUserFullName(lang, currentUser)}
        dividerInset={RowDividerInset.IconCompact}
        onClick={() => openChatWithInfo({ id: currentUser.id, shouldReplaceHistory: true, isOwnProfile: true })}
      />
      {Object.entries(accounts).filter(([, account]) => account.userId !== currentUser.id).map(([slot, account]) => {
        const peer: CustomPeer = {
          title: [account.firstName, account.lastName].filter(Boolean).join(' '),
          isCustomPeer: true,
          peerColorId: account.color,
          emojiStatusId: account.emojiStatusId,
          isPremium: account.isPremium,
        };
        return (
          <Row
            key={slot}
            before={<Avatar peer={peer} previewUrl={account.avatarUri} size={32} className={styles.accountAvatar} />}
            title={peer.title}
            dividerInset={RowDividerInset.IconCompact}
            onClick={() => navigate(getAccountSlotUrl(Number(slot)))}
          />
        );
      })}
      {IS_MULTIACCOUNT_SUPPORTED && (Object.keys(accounts).length === 0 || currentCount < accountsLimit) && (
        <Row
          before={<RowIcon name="add" className={styles.actionIcon} />}
          title={lang('MenuAddAccount')}
          titleClassName={styles.photoAction}
          dividerInset={RowDividerInset.IconCompact}
          onClick={addAccount}
        />
      )}
    </Island>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({ accountsLimit: selectPremiumLimit(global, 'moreAccounts') }),
)(MobileSettingsAccounts));
