import type { ElementRef } from '../../lib/teact/teact';
import { useEffect, useState } from '../../lib/teact/teact';

import Portal from '../ui/Portal';

import styles from './RetroRailTooltip.module.scss';

type OwnProps = {
  containerRef: ElementRef<HTMLElement>;
};

type Tooltip = {
  title: string;
  subtitle?: string;
  top: number;
  left: number;
};

const OFFSET_PX = 6;

// The collapsed sidebar only shows avatars, so pointing at a chat (or a `data-rail-tooltip` key) names it next to the
// rail, like a classic tooltip (`.pen` › Telegram Retro — Desktop · Collapsed Sidebar › Rail Tooltip)
const RetroRailTooltip = ({ containerRef }: OwnProps) => {
  const [tooltip, setTooltip] = useState<Tooltip | undefined>();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const hide = () => setTooltip(undefined);

    const handleMouseOver = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('.Chat, [data-rail-tooltip]');
      if (!target || !container.contains(target)) {
        hide();
        return;
      }

      const { railTooltip } = target.dataset;
      const title = railTooltip ?? target.querySelector('.fullName')?.textContent ?? '';
      const subtitle = railTooltip
        ? undefined
        : target.querySelector('.last-message, .typing-status')?.textContent || undefined;
      const { top, height, right } = target.getBoundingClientRect();

      setTooltip({ title, subtitle, top: top + height / 2, left: right + OFFSET_PX });
    };

    container.addEventListener('mouseover', handleMouseOver);
    container.addEventListener('mouseleave', hide);
    container.addEventListener('wheel', hide, { passive: true });
    container.addEventListener('click', hide);

    return () => {
      container.removeEventListener('mouseover', handleMouseOver);
      container.removeEventListener('mouseleave', hide);
      container.removeEventListener('wheel', hide);
      container.removeEventListener('click', hide);
    };
  }, [containerRef]);

  if (!tooltip) return undefined;

  return (
    <Portal>
      <div className={styles.root} style={`top: ${tooltip.top}px; left: ${tooltip.left}px`} aria-hidden>
        <span className={styles.title}>{tooltip.title}</span>
        {tooltip.subtitle && <span className={styles.subtitle}>{tooltip.subtitle}</span>}
      </div>
    </Portal>
  );
};

export default RetroRailTooltip;
