import type { ElementRef } from '@teact';
import { memo, useEffect, useRef } from '@teact';
import { getActions } from '../../../../global';

import type { ApiSticker } from '../../../../api/types';
import type { RichEditor } from '../../../middle/composer/richEditorTypes';
import { MAIN_THREAD_ID } from '../../../../api/types';

import { EDITABLE_STORY_CAPTION_INPUT_ID } from '../../../../config';
import { selectCurrentLimit } from '../../../../global/selectors/limits';
import buildClassName from '../../../../util/buildClassName';

import useSelector from '../../../../hooks/data/useSelector';
import useAppLayout from '../../../../hooks/useAppLayout';
import useFlag from '../../../../hooks/useFlag';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import EmojiPicker from '../../../middle/composer/EmojiPicker';
import MessageInput from '../../../middle/composer/MessageInput';
import Button from '../../Button';
import Menu from '../../Menu';
import StoryPeriodButton from './StoryPeriodButton';

import styles from './StoryCaptionBar.module.scss';

type OwnProps = {
  ref?: ElementRef<HTMLDivElement>;
  className?: string;
  richEditor: RichEditor;
  peerId: string;
  isActive: boolean;
  isDisabled?: boolean;
  period?: number;
  onPeriodChange: (period: number) => void;
  onSubmit: NoneToVoidFunction;
};

const STORY_CAPTION_INPUT_ID = 'story-caption-input-text';

const selectCaptionLimit = (global: Parameters<typeof selectCurrentLimit>[0]) => (
  selectCurrentLimit(global, 'storyCaptionLength')
);

const StoryCaptionBar = ({
  ref,
  className,
  richEditor,
  peerId,
  isActive,
  isDisabled,
  period,
  onPeriodChange,
  onSubmit,
}: OwnProps) => {
  const { addRecentEmoji, addRecentCustomEmoji, loadEmojiSearchGroups } = getActions();

  const lang = useLang();
  const { isMobile } = useAppLayout();
  const captionLimit = useSelector(selectCaptionLimit);
  const [isEmojiMenuOpen, openEmojiMenu, closeEmojiMenu] = useFlag();
  const [hasEmojiMenuOpened, markEmojiMenuOpened] = useFlag();

  const pendingEmojiNamesRef = useRef<string[]>([]);
  const pendingCustomEmojiIdsRef = useRef<string[]>([]);

  const handleEmojiMenuOpen = useLastCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    if (isMobile) {
      e.currentTarget.ownerDocument.getElementById(EDITABLE_STORY_CAPTION_INPUT_ID)?.blur();
    }

    loadEmojiSearchGroups();
    markEmojiMenuOpened();
    openEmojiMenu();
  });

  const handleEmojiMenuClose = useLastCallback(() => {
    pendingEmojiNamesRef.current.forEach((name) => addRecentEmoji({ emoji: name }));
    pendingCustomEmojiIdsRef.current.forEach((documentId) => addRecentCustomEmoji({ documentId }));
    pendingEmojiNamesRef.current = [];
    pendingCustomEmojiIdsRef.current = [];

    closeEmojiMenu();
  });

  useEffect(() => {
    if (!isActive) handleEmojiMenuClose();
  }, [isActive, handleEmojiMenuClose]);

  const handleEmojiSelect = useLastCallback((emoji: string, name: string) => {
    pendingEmojiNamesRef.current.push(name);
    richEditor.insertContent({ type: 'text', text: emoji });
  });

  const handleCustomEmojiSelect = useLastCallback((sticker: ApiSticker) => {
    pendingCustomEmojiIdsRef.current.push(sticker.id);
    richEditor.insertContent({ type: 'customEmoji', emoji: sticker });
  });

  return (
    <div ref={ref} className={buildClassName(styles.root, className)} inert={isDisabled}>
      <div>
        <Button
          round
          color="translucent"
          size="smaller"
          className={buildClassName(isEmojiMenuOpen && 'activated')}
          iconName="smile"
          ariaLabel={lang('Emoji')}
          onClick={handleEmojiMenuOpen}
        />
        <Menu
          isOpen={isEmojiMenuOpen}
          positionX={lang.isRtl ? 'right' : 'left'}
          positionY="bottom"
          noCompact
          className={buildClassName(styles.emojiMenu, 'with-menu-transitions')}
          onClose={handleEmojiMenuClose}
        >
          {hasEmojiMenuOpened && (
            <EmojiPicker
              idPrefix="story-caption"
              isHidden={!isEmojiMenuOpen}
              loadAndPlay={isEmojiMenuOpen}
              onEmojiSelect={handleEmojiSelect}
              onCustomEmojiSelect={handleCustomEmojiSelect}
            />
          )}
        </Menu>
      </div>
      <MessageInput
        id={STORY_CAPTION_INPUT_ID}
        chatId={peerId}
        threadId={MAIN_THREAD_ID}
        richEditor={richEditor}
        editableInputId={EDITABLE_STORY_CAPTION_INPUT_ID}
        isAttachmentModalInput
        isActive={isActive}
        placeholder={lang('AttachmentCaptionPlaceholder')}
        canAutoFocus={false}
        maxLength={captionLimit}
        shouldSuppressFocus={isMobile && isEmojiMenuOpen}
        onSuppressedFocus={handleEmojiMenuClose}
        onSend={onSubmit}
      />
      {period !== undefined && <StoryPeriodButton period={period} onChange={onPeriodChange} />}
    </div>
  );
};

export default memo(StoryCaptionBar);
