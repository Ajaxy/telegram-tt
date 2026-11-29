import { requestMeasure } from '../lib/fasterdom/fasterdom';
import { IS_TOUCH_ENV, MouseButton } from '../util/browser/windowEnvironment';
import useFlag from './useFlag';
import useLastCallback from './useLastCallback';

type ListItemInteractionOptions<T extends HTMLElement, TArg> = {
  isDisabled?: boolean;
  isInactive?: boolean;
  isStatic?: boolean;
  hasRipple?: boolean;
  href?: string;
  clickArg?: TArg;
  hasContextMenu?: boolean;
  hasKeyboardActivation?: boolean;
  onClick?: (e: React.MouseEvent<T>, arg?: TArg) => void;
  onBeforeContextMenu?: (e: React.MouseEvent<T>) => void;
  onOpenContextMenu?: (e: React.MouseEvent<T>) => void;
  onContextMenu?: (e: React.MouseEvent<T>) => void;
};

type ListItemInteractionResult<T extends HTMLElement> = {
  isTouched: boolean;
  role: 'button' | undefined;
  tabIndex: 0 | undefined;
  ariaDisabled: true | undefined;
  handleClick: React.MouseEventHandler<T>;
  handleMouseDown: React.MouseEventHandler<T>;
  handleKeyDown: React.KeyboardEventHandler<T> | undefined;
  handleKeyUp: React.KeyboardEventHandler<T> | undefined;
  handleContextMenu: React.MouseEventHandler<T> | undefined;
};

export default function useListItemInteraction<T extends HTMLElement, TArg = unknown>({
  isDisabled,
  isInactive,
  isStatic,
  hasRipple,
  href,
  clickArg,
  hasContextMenu,
  hasKeyboardActivation,
  onClick,
  onBeforeContextMenu,
  onOpenContextMenu,
  onContextMenu,
}: ListItemInteractionOptions<T, TArg>): ListItemInteractionResult<T> {
  const [isTouched, markIsTouched, unmarkIsTouched] = useFlag();

  const handleClick = useLastCallback((e: React.MouseEvent<T>) => {
    if (isDisabled) {
      return;
    }

    if (href) {
      // Allow default behavior for opening links in new tab
      const hasModifierKey = e.ctrlKey || e.metaKey || e.shiftKey;
      if ((hasModifierKey && e.button === MouseButton.Main) || e.button === MouseButton.Auxiliary) {
        return;
      }

      if (onClick) e.preventDefault();
    }

    if (!onClick) return;

    onClick(e, clickArg);

    if (IS_TOUCH_ENV && !hasRipple) {
      markIsTouched();
      requestMeasure(unmarkIsTouched);
    }
  });

  const handleClickEvent = useLastCallback((e: React.MouseEvent<T>) => {
    // A click without a pointer on the row itself comes from the key handlers below
    if (hasKeyboardActivation && e.detail === 0 && e.target === e.currentTarget) {
      handleClick(e);
      return;
    }

    const hasModifierKey = e.ctrlKey || e.metaKey || e.shiftKey;
    if (!hasModifierKey && e.button === MouseButton.Main) {
      if (href && !onClick) return; // Allow default behavior for opening links
      e.preventDefault();
    }
  });

  const handleMouseDown = useLastCallback((e: React.MouseEvent<T>) => {
    if (isInactive || IS_TOUCH_ENV) {
      return;
    }
    if (hasContextMenu && (e.button === MouseButton.Secondary || !onClick)) {
      onBeforeContextMenu?.(e);
    }
    if (e.button === MouseButton.Main) {
      if (!onClick) {
        onOpenContextMenu?.(e);
      } else {
        handleClick(e);
      }
    }
  });

  const handleKeyDown = useLastCallback((e: React.KeyboardEvent<T>) => {
    // A key pressed on a nested control must act on that control, not on the row
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;

    e.preventDefault();
    if (e.key === 'Enter' && !e.repeat) e.currentTarget.click();
  });

  const handleKeyUp = useLastCallback((e: React.KeyboardEvent<T>) => {
    if (e.target !== e.currentTarget || e.key !== ' ') return;

    e.currentTarget.click();
  });

  const hasKeyHandlers = hasKeyboardActivation && Boolean(onClick) && !isDisabled && !isInactive;

  return {
    isTouched,
    role: !isStatic && !href ? 'button' : undefined,
    tabIndex: !isStatic ? 0 : undefined,
    ariaDisabled: isDisabled || undefined,
    handleClick: (!isInactive && IS_TOUCH_ENV) ? handleClick : handleClickEvent,
    handleMouseDown,
    handleKeyDown: hasKeyHandlers ? handleKeyDown : undefined,
    handleKeyUp: hasKeyHandlers ? handleKeyUp : undefined,
    handleContextMenu: onContextMenu || ((!isInactive && hasContextMenu) ? onOpenContextMenu : undefined),
  };
}
