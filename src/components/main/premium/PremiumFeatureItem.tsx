import { memo } from '../../../lib/teact/teact';

import type { IconName } from '../../../types/icons';

import { buildColor, mixColors } from '../../../lib/color';
import { convertSrgbChannel } from '../../../util/colors.ts';
import renderText from '../../common/helpers/renderText';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Row, { RowDividerInset, RowIcon } from '@gili/layout/Row';

import styles from './PremiumFeatureItem.module.scss';

type OwnProps<T> = {
  title: string;
  text: string;
  index: number;
  count: number;
  section: T;
  onClick?: (section: T) => void;
} & ({
  icon: IconName;
  isFontIcon: true;
} | {
  icon: string;
  isFontIcon?: false;
});

const COLORS = [
  '#F2862D', '#EB7B4D', '#E46D72', '#DD6091', '#CC5FBA', '#B464E7',
  '#9873FF', '#768DFF', '#55A5FC', '#52B0C9', '#4FBC93', '#4CC663',
].map((color) => buildColor(color));

const PremiumFeatureItem = <T,>({
  icon,
  isFontIcon,
  title,
  text,
  index,
  count,
  section,
  onClick,
}: OwnProps<T>) => {
  const newIndex = (index / count) * COLORS.length;
  const colorA = COLORS[Math.floor(newIndex)];
  const colorB = COLORS[Math.ceil(newIndex)] ?? colorA;
  const [r, g, b] = mixColors(colorA, colorB, 0.5, { space: 'srgb' }).coords.map(convertSrgbChannel);

  const handleClick = useLastCallback(() => {
    onClick?.(section);
  });

  const iconStyle = `--item-color: rgb(${r},${g},${b})`;

  return (
    <Row
      before={(
        <RowIcon>
          {isFontIcon ? (
            <Icon name={icon} className={styles.fontIcon} style={iconStyle} />
          ) : (
            <img src={icon} className={styles.icon} alt="" style={iconStyle} draggable={false} />
          )}
        </RowIcon>
      )}
      title={renderText(title, ['br'])}
      subtitle={text}
      subtitleClassName={styles.description}
      dividerInset={RowDividerInset.IconRegular}
      isStatic={!onClick}
      onClick={handleClick}
    />
  );
};

export default memo(PremiumFeatureItem);
