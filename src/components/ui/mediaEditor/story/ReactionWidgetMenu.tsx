import {
  memo, useEffect, useMemo, useRef,
} from '@teact';

import type { ApiReactionWithPaid, ApiSticker } from '../../../../api/types';
import type { IAnchorPosition } from '../../../../types';
import type { StoryWidget } from '../../../../types/mediaEditor';

import { getReactionKey } from '../../../../global/helpers';
import { selectIsContextMenuTranslucent, selectIsCurrentUserPremium } from '../../../../global/selectors';
import { IS_TUCK_SUPPORTED } from '../../../../util/browser/windowEnvironment';
import { resolvePickedStoryReaction } from '../../../story/helpers/storyReactions';

import useSelector from '../../../../hooks/data/useSelector';
import useCurrentOrPrev from '../../../../hooks/useCurrentOrPrev';
import useFlag from '../../../../hooks/useFlag';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import useTuckFilter from '../../../../hooks/useTuckFilter';
import useWindow from '../../../../hooks/useWindow';

import CustomEmojiPicker from '../../../common/CustomEmojiPicker';
import Menu from '../../Menu';
import MenuItem from '../../MenuItem';

import styles from './ReactionWidgetMenu.module.scss';

export type ReactionWidget = Extract<StoryWidget, { type: 'reaction' }>;

export type ReactionWidgetMenuState = {
  anchor: IAnchorPosition;
  isPicker?: boolean;
};

type OwnProps = {
  widget?: ReactionWidget;
  menu?: ReactionWidgetMenuState;
  onChange: (widget: ReactionWidget) => void;
  onPickerOpen: NoneToVoidFunction;
  onClose: NoneToVoidFunction;
};

const TUCK_FILTER_ID = 'story-widget-reaction-tuck-filter';

const ReactionWidgetMenu = ({
  widget, menu, onChange, onPickerOpen, onClose,
}: OwnProps) => {
  const lang = useLang();
  const renderingWindow = useWindow();
  const actionsMenuRef = useRef<HTMLDivElement>();
  const pickerMenuRef = useRef<HTMLDivElement>();
  const pickerListStyle = useTuckFilter(TUCK_FILTER_ID);

  const isCurrentUserPremium = useSelector(selectIsCurrentUserPremium);
  const isTranslucent = useSelector(selectIsContextMenuTranslucent);

  const renderedWidget = useCurrentOrPrev(widget);
  const renderedMenu = useCurrentOrPrev(menu);
  const isPickerOpen = Boolean(menu?.isPicker);
  const [hasPickerOpened, markPickerOpened] = useFlag();

  useEffect(() => {
    if (isPickerOpen) markPickerOpened();
  }, [isPickerOpen, markPickerOpened]);

  const renderedReaction = renderedWidget?.reaction;
  const selectedReactionIds = useMemo(() => (
    renderedReaction ? [getReactionKey(renderedReaction)] : undefined
  ), [renderedReaction]);

  const getAnchor = useLastCallback(() => renderedMenu!.anchor);
  const getRootElement = useLastCallback(() => renderingWindow.document.body);
  const getActionsMenuElement = useLastCallback(() => actionsMenuRef.current);
  const getPickerMenuElement = useLastCallback(() => pickerMenuRef.current);
  const getLayout = useLastCallback(() => ({ withPortal: true }));

  const handleFlip = useLastCallback(() => {
    onChange({ ...widget!, isFlipped: !widget!.isFlipped || undefined });
  });

  const handleToggleDark = useLastCallback(() => {
    onChange({ ...widget!, isDark: !widget!.isDark || undefined });
  });

  const handleReactionSelect = useLastCallback((item: ApiReactionWithPaid | ApiSticker) => {
    if ('type' in item && item.type === 'paid') return;

    const pickedReaction = resolvePickedStoryReaction(item, isCurrentUserPremium);
    if (!pickedReaction) {
      onClose();
      return;
    }

    onChange({ ...widget!, reaction: pickedReaction.reaction });
  });

  return (
    <>
      {renderedWidget && renderedMenu && (
        <Menu
          ref={actionsMenuRef}
          isOpen={Boolean(menu && !menu.isPicker)}
          className="component-theme-dark"
          anchor={getAnchor}
          getTriggerElement={getRootElement}
          getRootElement={getRootElement}
          getMenuElement={getActionsMenuElement}
          getLayout={getLayout}
          withPortal
          onClose={onClose}
        >
          <MenuItem icon="heart-outline" onClick={onPickerOpen}>
            {lang('StoryWidgetChangeReaction')}
          </MenuItem>
          <MenuItem icon="flip" onClick={handleFlip}>
            {lang('StoryWidgetFlip')}
          </MenuItem>
          <MenuItem icon="darkmode" onClick={handleToggleDark}>
            {lang(renderedWidget.isDark ? 'StoryWidgetOpaque' : 'StoryWidgetSemiTransparent')}
          </MenuItem>
        </Menu>
      )}
      {(isPickerOpen || hasPickerOpened) && (
        <Menu
          ref={pickerMenuRef}
          isOpen={isPickerOpen}
          className="component-theme-dark"
          bubbleClassName={styles.pickerMenu}
          anchor={getAnchor}
          getTriggerElement={getRootElement}
          getRootElement={getRootElement}
          getMenuElement={getPickerMenuElement}
          getLayout={getLayout}
          withPortal
          noCompact
          backdropExcludedSelector=".Modal.confirm"
          onClose={onClose}
        >
          <CustomEmojiPicker
            idPrefix="story-widget-emoji-set-"
            isHidden={!isPickerOpen}
            loadAndPlay={isPickerOpen}
            isReactionPicker
            isTuckEnabled={IS_TUCK_SUPPORTED}
            className={IS_TUCK_SUPPORTED ? styles.extendedPicker : undefined}
            pickerListStyle={pickerListStyle}
            selectedReactionIds={selectedReactionIds}
            isTranslucent={isTranslucent}
            onCustomEmojiSelect={handleReactionSelect}
            onReactionSelect={handleReactionSelect}
          />
        </Menu>
      )}
    </>
  );
};

export default memo(ReactionWidgetMenu);
