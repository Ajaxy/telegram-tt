import { memo, useRef } from '@teact';

import type { IAnchorPosition } from '../../../../types';

import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import useWindow from '../../../../hooks/useWindow';

import Menu from '../../Menu';
import RangeSlider from '../../RangeSlider';

import styles from './TrackVolumeMenu.module.scss';

type OwnProps = {
  anchor?: IAnchorPosition;
  volume: number;
  onChange: (volume: number) => void;
  onClose: NoneToVoidFunction;
};

const PERCENT = 100;

const TrackVolumeMenu = ({
  anchor, volume, onChange, onClose,
}: OwnProps) => {
  const lang = useLang();
  const renderingWindow = useWindow();
  const menuRef = useRef<HTMLDivElement>();
  const renderedAnchor = useCurrentOrPrev(anchor);

  const getAnchor = useLastCallback(() => renderedAnchor!);
  const getRootElement = useLastCallback(() => renderingWindow.document.body);
  const getMenuElement = useLastCallback(() => menuRef.current);
  const getLayout = useLastCallback(() => ({ withPortal: true }));

  const handleChange = useLastCallback((value: number) => {
    onChange(value / PERCENT);
  });

  const renderValue = useLastCallback((value: number) => `${value}%`);

  if (!renderedAnchor) return undefined;

  return (
    <Menu
      ref={menuRef}
      isOpen={Boolean(anchor)}
      className="component-theme-dark"
      bubbleClassName={styles.bubble}
      anchor={getAnchor}
      getTriggerElement={getRootElement}
      getRootElement={getRootElement}
      getMenuElement={getMenuElement}
      getLayout={getLayout}
      withPortal
      onClose={onClose}
    >
      <RangeSlider
        className={styles.slider}
        label={lang('AudioVolume')}
        value={Math.round(volume * PERCENT)}
        renderValue={renderValue}
        onChange={handleChange}
      />
    </Menu>
  );
};

export default memo(TrackVolumeMenu);
