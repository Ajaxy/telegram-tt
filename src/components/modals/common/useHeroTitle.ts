import { useRef } from '@teact';
import { setExtraStyles, toggleExtraClass } from '@teact/teact-dom';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import { clamp } from '../../../util/math';
import { REM } from '../../common/helpers/mediaDimensions';

import useLastCallback from '../../../hooks/useLastCallback';

import styles from './HeroTitle.module.scss';

const HEADER_STRIP_FADE_DISTANCE = 1.5 * REM;

// Turns the large title of the scrolled content into the title of the modal header
export default function useHeroTitle() {
  const headerRef = useRef<HTMLDivElement>();

  const handleScroll = useLastCallback((e: React.UIEvent<HTMLDivElement>) => {
    const scroller = e.currentTarget;
    const { scrollTop } = scroller;
    const heroTitleElement = scroller.querySelector<HTMLElement>(`.${styles.heroTitle}`)!;
    const headerElement = headerRef.current!;
    const distance = getCenterY(heroTitleElement) - getCenterY(headerElement);
    const progress = clamp(scrollTop / (scrollTop + distance), 0, 1);
    const stripOpacity = clamp(-distance / HEADER_STRIP_FADE_DISTANCE, 0, 1);
    const isCollapsed = distance <= 0;

    requestMutation(() => {
      setExtraStyles(heroTitleElement, { '--hero-title-progress': String(progress) });
      setExtraStyles(headerElement, { '--header-strip-opacity': String(stripOpacity) });
      toggleExtraClass(heroTitleElement, styles.heroTitleHidden, isCollapsed);
      toggleExtraClass(headerElement, styles.headerCollapsed, isCollapsed);
    });
  });

  return { headerRef, handleScroll };
}

function getCenterY(element: HTMLElement) {
  const { top, height } = element.getBoundingClientRect();

  return top + height / 2;
}
