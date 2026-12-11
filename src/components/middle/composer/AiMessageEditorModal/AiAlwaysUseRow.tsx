import { memo } from '../../../../lib/teact/teact';

import buildClassName from '../../../../util/buildClassName';

import useFlag from '../../../../hooks/useFlag';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import Island, { IslandDescription } from '../../../gili/layout/Island';
import SwitchField from '../../../gili/templates/SwitchField';

import styles from './AiAlwaysUseRow.module.scss';

type OwnProps = {
  isActive: boolean;
  styleTitle?: string;
  onToggle: NoneToVoidFunction;
};

const AiAlwaysUseRow = ({ isActive, styleTitle, onToggle }: OwnProps) => {
  const lang = useLang();

  const [isRejected, markRejected, unmarkRejected] = useFlag();

  const handleChange = useLastCallback(() => {
    if (!isActive && !styleTitle) {
      markRejected();
      return;
    }

    onToggle();
  });

  return (
    <div className={buildClassName(styles.root, 'ai-editor-always-use')}>
      <Island className={buildClassName(isRejected && styles.rejected)} onAnimationEnd={unmarkRejected}>
        <SwitchField
          label={lang('AiAlwaysUseTitle')}
          description={styleTitle ? lang('AiAlwaysUseSummary', { value: styleTitle }) : undefined}
          checked={isActive}
          teactExperimentControlled
          onChange={handleChange}
        />
      </Island>
      <IslandDescription>{lang('AiAlwaysUseFooter')}</IslandDescription>
    </div>
  );
};

export default memo(AiAlwaysUseRow);
