import { memo, useMemo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiStarsAmount, ApiTonAmount } from '../../../api/types';

import { formatStarsAmount } from '../../../global/helpers/payments';
import buildClassName from '../../../util/buildClassName';
import { formatStarsAsIcon, formatTonAsIcon, formatTonNumber } from '../../../util/localization/format';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Island from '../../gili/layout/Island';
import DropdownMenu from '../../ui/DropdownMenu';
import MenuItem from '../../ui/MenuItem';

import styles from './GiftResaleBalance.module.scss';

type OwnProps = {
  className?: string;
};

type StateProps = {
  starBalance?: ApiStarsAmount;
  earningsBalance?: ApiTonAmount;
};

const GiftResaleBalance = ({
  className, starBalance, earningsBalance,
}: OwnProps & StateProps) => {
  const { openStarsBalanceModal } = getActions();
  const lang = useLang();

  const starsText = starBalance && formatStarsAmount(lang, starBalance);
  const gramText = earningsBalance && formatTonNumber(lang, earningsBalance.amount, true);

  const handleStarsClick = useLastCallback(() => {
    openStarsBalanceModal({});
  });

  const handleGramsClick = useLastCallback(() => {
    openStarsBalanceModal({ currency: 'TON' });
  });

  const BalanceButton = useMemo(() => {
    return ({ onTrigger }: { onTrigger: NoneToVoidFunction }) => (
      <Island className={styles.pill} onClick={onTrigger}>
        <div className={styles.amount}>
          {formatStarsAsIcon(lang, starsText!, { className: styles.icon })}
        </div>
        {gramText && (
          <div className={styles.amount}>
            {formatTonAsIcon(lang, gramText, { className: buildClassName(styles.icon, styles.gramIcon) })}
          </div>
        )}
      </Island>
    );
  }, [lang, starsText, gramText]);

  if (!starBalance) return undefined;

  return (
    <DropdownMenu
      className={buildClassName(styles.root, className)}
      trigger={BalanceButton}
      positionX="right"
    >
      <MenuItem icon="star-outline" onClick={handleStarsClick}>
        {lang('MenuStars')}
      </MenuItem>
      <MenuItem icon="gram-outline" onClick={handleGramsClick}>
        {lang('GiftMarketMyMoney')}
      </MenuItem>
    </DropdownMenu>
  );
};

export default memo(withGlobal<OwnProps>((global): Complete<StateProps> => {
  return {
    starBalance: global.stars?.balance,
    earningsBalance: global.ton?.balance,
  };
})(GiftResaleBalance));
