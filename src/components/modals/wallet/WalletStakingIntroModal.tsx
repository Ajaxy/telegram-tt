import { memo, useMemo } from '../../../lib/teact/teact';

import type { TableAboutData } from '../common/TableAboutModal';

import { formatStakingRate, STAKING_ROUND_HOURS } from './helpers/staking';

import useLang from '../../../hooks/useLang';

import Button from '../../ui/Button';
import ParticlesHeader from '../common/ParticlesHeader';
import TableAboutModal from '../common/TableAboutModal';

import styles from './WalletStakingIntroModal.module.scss';

type OwnProps = {
  isOpen: boolean;
  // A share per year
  rate: number;
  // Explains staking from its form rather than offers to start
  isInfo?: boolean;
  onStake: NoneToVoidFunction;
  onClose: NoneToVoidFunction;
};

const WalletStakingIntroModal = ({
  isOpen, rate, isInfo, onStake, onClose,
}: OwnProps) => {
  const lang = useLang();

  const listItemData = useMemo(() => [
    ['gram-outline', lang('WalletStakingIntroEarn'), lang('WalletStakingIntroEarnText', {
      percent: formatStakingRate(rate), count: STAKING_ROUND_HOURS,
    }, { pluralValue: STAKING_ROUND_HOURS })],
    ['withdrawal', lang('WalletStakingIntroWithdraw'), lang('WalletStakingIntroWithdrawText')],
  ] satisfies TableAboutData, [lang, rate]);

  const header = useMemo(() => (
    <ParticlesHeader
      model="diamond-3d"
      color="blue"
      title={lang('WalletStakingIntroTitle')}
      description={undefined}
      className={styles.header}
    />
  ), [lang]);

  const footer = useMemo(() => (
    <Button iconName={isInfo ? 'understood' : undefined} onClick={isInfo ? onClose : onStake}>
      {lang(isInfo ? 'ButtonUnderstood' : 'WalletStakingIntroButton')}
    </Button>
  ), [lang, isInfo, onClose, onStake]);

  return (
    <TableAboutModal
      isOpen={isOpen}
      listItemData={listItemData}
      header={header}
      footer={footer}
      isNativeDialog
      onClose={onClose}
    />
  );
};

export default memo(WalletStakingIntroModal);
