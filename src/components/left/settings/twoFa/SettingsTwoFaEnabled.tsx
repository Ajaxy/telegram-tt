import { memo } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import { SettingsScreens } from '../../../../types';

import { LOCAL_TGS_PREVIEW_URLS, LOCAL_TGS_URLS } from '../../../common/helpers/animatedAssets';
import renderText from '../../../common/helpers/renderText';

import useHistoryBack from '../../../../hooks/useHistoryBack';
import useLang from '../../../../hooks/useLang';

import AnimatedIconWithPreview from '../../../common/AnimatedIconWithPreview';
import Island from '../../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../../gili/layout/Row';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

const SettingsTwoFaEnabled = ({
  isActive, onReset,
}: OwnProps) => {
  const { openSettingsScreen } = getActions();
  const lang = useLang();

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  return (
    <div className="settings-content two-fa custom-scroll">
      <div className="settings-content-header no-border">
        <AnimatedIconWithPreview
          tgsUrl={LOCAL_TGS_URLS.Lock}
          previewUrl={LOCAL_TGS_PREVIEW_URLS.Lock}
          size={160}
          className="settings-content-icon"
        />

        <p className="settings-item-description mb-3" dir="auto">
          {renderText(lang('EnabledPasswordText'), ['br'])}
        </p>
      </div>

      <Island>
        <Row
          before={<RowIcon name="edit" />}
          title={lang('ChangePassword')}
          dividerInset={RowDividerInset.IconRegular}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.TwoFaChangePasswordCurrent })}
        />
        <Row
          before={<RowIcon name="lock-crossed" />}
          title={lang('TurnPasswordOff')}
          dividerInset={RowDividerInset.IconRegular}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.TwoFaTurnOff })}
        />
        <Row
          before={<RowIcon name="email" />}
          title={lang('SetRecoveryEmail')}
          dividerInset={RowDividerInset.IconRegular}
          onClick={() => openSettingsScreen({ screen: SettingsScreens.TwoFaRecoveryEmailCurrentPassword })}
        />
      </Island>
    </div>
  );
};

export default memo(SettingsTwoFaEnabled);
