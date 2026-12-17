import type { FC } from '@teact';
import { memo, useMemo } from '@teact';
import { getActions } from '../../../../global';

import { STORY_DEFAULT_PERIOD, STORY_PERIODS } from '../../../../config';
import { selectIsCurrentUserPremium } from '../../../../global/selectors';
import buildClassName from '../../../../util/buildClassName';
import { getHours } from '../../../../util/dates/units';

import useSelector from '../../../../hooks/data/useSelector';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import Button from '../../Button';
import DropdownMenu from '../../DropdownMenu';
import MenuItem from '../../MenuItem';
import MenuSeparator from '../../MenuSeparator';

import styles from './StoryPeriodButton.module.scss';

type OwnProps = {
  period: number;
  onChange: (period: number) => void;
};

const VIEWBOX_SIZE = 24;
const RING_RADIUS = 10.5;
const DASH_COUNT = 5;
const DASH_WEIGHT = 1;
const GAP_WEIGHT = 1.5;
// Solid left half and five dashes on the right, as in Telegram Desktop
const RING_PATH = buildRingPath();

const StoryPeriodButton = ({ period, onChange }: OwnProps) => {
  const { showNotification } = getActions();

  const lang = useLang();
  const isPremium = useSelector(selectIsCurrentUserPremium);
  const hours = getHours(period);

  const handleSelect = useLastCallback((value: number) => {
    if (isPremium || value === STORY_DEFAULT_PERIOD) {
      onChange(value);
      return;
    }

    const valueHours = getHours(value);
    showNotification({
      message: {
        key: 'StoryPeriodPremium',
        variables: { count: valueHours },
        options: { pluralValue: valueHours, withNodes: true, withMarkdown: true },
      },
      action: { action: 'openPremiumModal', payload: { initialSection: 'stories' } },
      actionText: { key: 'PremiumMore' },
    });
  });

  const trigger: FC<{ onTrigger: () => void; isOpen?: boolean }> = useMemo(() => {
    return ({ onTrigger, isOpen }) => (
      <Button
        className={buildClassName(styles.trigger, isOpen && 'active')}
        round
        color="translucent"
        size="smaller"
        ariaLabel={lang('StoryPeriodHint')}
        onClick={onTrigger}
      >
        <svg className={styles.ring} viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`} aria-hidden>
          <path d={RING_PATH} />
        </svg>
        <span className={styles.hours}>{hours}</span>
      </Button>
    );
  }, [hours, lang]);

  return (
    <DropdownMenu
      trigger={trigger}
      className="component-theme-dark"
      positionX="right"
      positionY="bottom"
      withPortal
    >
      <div className={styles.hint}>{lang('StoryPeriodHint')}</div>
      <MenuSeparator />
      {STORY_PERIODS.map((value) => (
        <MenuItem
          key={value}
          icon={value === period ? 'check' : 'placeholder'}
          onClick={() => handleSelect(value)}
        >
          {lang('Hours', { count: getHours(value) }, { pluralValue: getHours(value) })}
        </MenuItem>
      ))}
    </DropdownMenu>
  );
};

export default memo(StoryPeriodButton);

function buildRingPath() {
  const center = VIEWBOX_SIZE / 2;
  const total = DASH_COUNT * DASH_WEIGHT + (DASH_COUNT + 1) * GAP_WEIGHT;
  const dash = (DASH_WEIGHT / total) * Math.PI;
  const gap = (GAP_WEIGHT / total) * Math.PI;
  const getPoint = (angle: number) => (
    `${center + RING_RADIUS * Math.sin(angle)} ${center - RING_RADIUS * Math.cos(angle)}`
  );
  const getArc = (from: number, to: number, isClockwise: boolean) => (
    `M ${getPoint(from)} A ${RING_RADIUS} ${RING_RADIUS} 0 0 ${isClockwise ? 1 : 0} ${getPoint(to)}`
  );

  const dashes = Array.from({ length: DASH_COUNT }, (_, i) => {
    const start = gap + i * (dash + gap);
    return getArc(start, start + dash, true);
  });

  return [getArc(0, -Math.PI, false), ...dashes].join(' ');
}
