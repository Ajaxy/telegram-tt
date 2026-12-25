import type { Editor } from '@tiptap/core';
import type { ElementRef } from '../../../lib/teact/teact';
import {
  memo, useEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiFormattedText, ApiSticker } from '../../../api/types';
import type { RichEditorTooltipsConfig } from '../../common/tooltips/types';
import { ApiMessageEntityTypes } from '../../../api/types';

import { BASE_EMOJI_KEYWORD_LANG } from '../../../config';
import { getPhase, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { selectIsCurrentUserPremium } from '../../../global/selectors';
import { selectLanguageCode } from '../../../global/selectors/settings';
import { IS_TOUCH_ENV } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { Bundles, loadBundle } from '../../../util/moduleLoader';
import isSameFormattedText from '../../../util/text/isSameFormattedText';
import setEditorContentWithoutHistory from '../../../util/tiptap/setEditorContentWithoutHistory';
import { insertEditorContent } from '../../middle/composer/helpers/richEditorComposer';
import {
  buildRichMessageFromFormatted,
  buildRichMessageFromTiptapJson,
  buildTiptapJsonFromRichMessage,
  getRichInputAsFormatted,
} from '../../ui/textInput/richText';

import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useMouseInside from '../../../hooks/useMouseInside';
import useUniqueId from '../../../hooks/useUniqueId';

import AnimatedCounter from '../../common/AnimatedCounter';
import EmojiPicker from '../../middle/composer/EmojiPicker';
import Menu from '../../ui/Menu';
import ResponsiveHoverButton from '../../ui/ResponsiveHoverButton';

import styles from './FormattedTextInput.module.scss';
import textInputStyles from './TextInput.module.scss';

// Shared constants keep the editor from being recreated, which happens whenever `allowedFormats` changes
export const CUSTOM_EMOJI_FORMATS: readonly ApiMessageEntityTypes[] = [ApiMessageEntityTypes.CustomEmoji];
export const BASIC_TEXT_FORMATS: readonly ApiMessageEntityTypes[] = [
  ApiMessageEntityTypes.Bold,
  ApiMessageEntityTypes.Italic,
  ApiMessageEntityTypes.Underline,
  ApiMessageEntityTypes.Strike,
  ApiMessageEntityTypes.Spoiler,
  ApiMessageEntityTypes.CustomEmoji,
];

type OwnProps = {
  ref?: ElementRef<HTMLDivElement>;
  id?: string;
  className?: string;
  value?: ApiFormattedText;
  allowedFormats: readonly ApiMessageEntityTypes[];
  label?: string;
  placeholder?: string;
  error?: string;
  // Drops the frame and floating label, for callers that style the field themselves
  isMultiline?: boolean;
  maxLength?: number;
  // Counts `maxLength` in Unicode code points instead of UTF-16 units, as the server does for some fields
  isCodePointLength?: boolean;
  maxLengthIndicator?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  withEmojiPicker?: boolean;
  onChange: (value: ApiFormattedText) => void;
  onSubmit?: NoneToVoidFunction;
};

type StateProps = {
  recentEmojis: string[];
  baseEmojiKeywords?: Record<string, string[]>;
  emojiKeywords?: Record<string, string[]>;
  isCurrentUserPremium: boolean;
  shouldSuggestCustomEmoji?: boolean;
};

const getTrue = () => true;

const FormattedTextInput = ({
  ref,
  id,
  className,
  value,
  allowedFormats,
  label,
  placeholder,
  error,
  isMultiline,
  maxLength,
  isCodePointLength,
  maxLengthIndicator,
  disabled,
  autoFocus,
  withEmojiPicker,
  recentEmojis,
  baseEmojiKeywords,
  emojiKeywords,
  isCurrentUserPremium,
  shouldSuggestCustomEmoji,
  onChange,
  onSubmit,
}: OwnProps & StateProps) => {
  const { addRecentEmoji, addRecentCustomEmoji, loadEmojiSearchGroups } = getActions();
  const lang = useLang();
  const pickerId = useUniqueId();
  const localRef = useRef<HTMLDivElement>();
  const inputRef = ref || localRef;
  const lastValueRef = useRef(value);
  const emojiButtonRef = useRef<HTMLDivElement>();
  const emojiMenuRef = useRef<HTMLDivElement>();
  const [editor, setEditor] = useState<Editor>();
  const [isEmpty, setIsEmpty] = useState(!value?.text);
  const [isEmojiOpen, openEmoji, closeEmoji] = useFlag();
  const [hasEmojiOpened, markEmojiOpened] = useFlag();
  const [isEmojiKeyboardOpened, setIsEmojiKeyboardOpened] = useState(false);
  // With a mouse the picker opens on hover and closes once the pointer leaves, as in the composer.
  // Opened from the keyboard, it stays until dismissed
  const isEmojiHoverMenu = !IS_TOUCH_ENV && !isEmojiKeyboardOpened;
  const [handleEmojiMouseEnter, handleEmojiMouseLeave] = useMouseInside(
    isEmojiOpen, closeEmoji, undefined, !isEmojiHoverMenu,
  );

  const getPlaceholder = useLastCallback(() => placeholder || '');
  const getMaxLength = useLastCallback(() => maxLength);
  const getShouldSuggestCustomEmoji = useLastCallback(() => Boolean(shouldSuggestCustomEmoji));
  const getTooltipContext = useLastCallback(() => ({
    chatId: '',
    recentEmojiIds: recentEmojis,
    baseEmojiKeywords,
    emojiKeywords,
    isCurrentUserPremium,
  }));

  const handleUpdate = useLastCallback((updatedEditor: Editor) => {
    setIsEmpty(updatedEditor.isEmpty);
    const richMessage = buildRichMessageFromTiptapJson(updatedEditor.getJSON());
    // Entities Telegram would reject are normalized away rather than leaving the parent with a stale value
    const formatted = getRichInputAsFormatted(richMessage)
      || getRichInputAsFormatted(richMessage, { isApproximate: true });
    if (!formatted) return;

    lastValueRef.current = formatted;
    onChange(formatted);
  });

  const handleSubmit = useLastCallback(() => onSubmit?.());

  useEffect(() => {
    const element = inputRef.current!;
    let isDestroyed = false;
    let createdEditor: Editor | undefined;

    const canFormat = allowedFormats.some((format) => format !== ApiMessageEntityTypes.CustomEmoji);
    const canUseCustomEmoji = allowedFormats.includes(ApiMessageEntityTypes.CustomEmoji);
    const tooltips: RichEditorTooltipsConfig = {
      emoji: { isEnabled: getTrue, addRecentEmoji, addRecentCustomEmoji },
      customEmoji: canUseCustomEmoji ? { isEnabled: getShouldSuggestCustomEmoji, addRecentCustomEmoji } : undefined,
      formatter: canFormat ? { isEnabled: getTrue, capabilities: 'basic' } : undefined,
      getContext: getTooltipContext,
    };

    void loadBundle(Bundles.Editor).then(({ createFormattedTextEditor }) => {
      if (isDestroyed) return;

      lastValueRef.current = value;
      createdEditor = createFormattedTextEditor({
        element,
        content: buildEditorContent(value, allowedFormats),
        allowedFormats,
        isMultiline,
        placeholderClassName: styles.placeholder,
        tooltips,
        getPlaceholder,
        getMaxLength,
        isCodePointLength,
        onUpdate: handleUpdate,
        onSubmit: handleSubmit,
      });
      setEditor(createdEditor);
      if (autoFocus) createdEditor.commands.focus('end');
    });

    return () => {
      isDestroyed = true;
      setEditor(undefined);
      if (!createdEditor) return;

      const prevEditor = createdEditor;
      // Same as in `useRichEditor`: an unmount cleanup runs mid-render, where `destroy` would force a layout
      if (getPhase() === 'mutate') {
        requestMutation(() => prevEditor.destroy());
      } else {
        prevEditor.destroy();
      }
    };
    // The editor reads the latest `value` when created, and the effect below syncs later changes
    // eslint-disable-next-line react-hooks-static-deps/exhaustive-deps
  }, [allowedFormats, isCodePointLength, isMultiline]);

  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor || isSameFormattedText(value, lastValueRef.current)) return;

    setEditorContentWithoutHistory(editor, buildEditorContent(value, allowedFormats));
    lastValueRef.current = value;
    setIsEmpty(editor.isEmpty);
  }, [allowedFormats, editor, value]);

  const handleEmojiButtonActivate = useLastCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    // While open, touch devices show a keyboard on the button, which takes the user back to typing
    if (IS_TOUCH_ENV && isEmojiOpen) {
      closeEmoji();
      editor?.commands.focus();
      return;
    }

    // A click from Enter or Space has no click count
    if (!isEmojiOpen) setIsEmojiKeyboardOpened(e.type === 'click' && e.detail === 0);

    loadEmojiSearchGroups();
    markEmojiOpened();
    openEmoji();
  });

  // The menu opens below the button, or above it when there is no room, from the middle of the button
  const getEmojiMenuAnchor = useLastCallback(() => {
    const rect = emojiButtonRef.current!.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top };
  });
  const getEmojiMenuLayout = useLastCallback(() => ({
    withPortal: true,
    topShiftY: emojiButtonRef.current!.offsetHeight,
  }));
  const getEmojiButton = useLastCallback(() => emojiButtonRef.current);
  const getEmojiMenuRoot = useLastCallback(() => document.body);
  const getEmojiMenu = useLastCallback(() => emojiMenuRef.current);

  const handleEmojiSelect = useLastCallback((emoji: string) => {
    if (disabled) return;
    insertEditorContent(editor, { type: 'text', text: emoji });
  });

  const handleCustomEmojiSelect = useLastCallback((emoji: ApiSticker) => {
    if (disabled) return;
    insertEditorContent(editor, { type: 'customEmoji', emoji });
  });

  const labelText = error || label;

  return (
    <div
      className={buildClassName(
        styles.root,
        textInputStyles.root,
        !isEmpty && textInputStyles.floated,
        error && textInputStyles.error,
        disabled && textInputStyles.disabled,
        withEmojiPicker && styles.withEmojiPicker,
        className,
      )}
      dir={lang.isRtl ? 'rtl' : undefined}
      data-stricterdom-ignore
      data-text-field
      data-with-label={labelText ? true : undefined}
      data-with-counter={maxLengthIndicator ? true : undefined}
    >
      {withEmojiPicker && (
        <div ref={emojiButtonRef} className={styles.emojiAnchor}>
          <ResponsiveHoverButton
            className={styles.emojiButton}
            round
            size="smaller"
            color="translucent"
            iconName={IS_TOUCH_ENV && isEmojiOpen ? 'keyboard' : 'smile'}
            disabled={disabled}
            ariaLabel={lang(isEmojiOpen ? 'SettingsKeyboard' : 'Emoji')}
            onActivate={handleEmojiButtonActivate}
            onMouseEnter={handleEmojiMouseEnter}
            onMouseLeave={isEmojiOpen && isEmojiHoverMenu ? handleEmojiMouseLeave : undefined}
          />
          <Menu
            ref={emojiMenuRef}
            isOpen={isEmojiOpen}
            className={buildClassName(styles.emojiPicker, 'with-menu-transitions')}
            bubbleClassName={styles.emojiMenu}
            anchor={getEmojiMenuAnchor}
            getTriggerElement={getEmojiButton}
            getRootElement={getEmojiMenuRoot}
            getMenuElement={getEmojiMenu}
            getLayout={getEmojiMenuLayout}
            withPortal
            noCompact
            // With a mouse a click outside reaches its target, such as an emoji suggestion, instead of closing the picker
            nested={isEmojiHoverMenu}
            noCloseOnBackdrop={isEmojiHoverMenu}
            backdropExcludedSelector={`.${styles.emojiButton}`}
            onMouseEnter={isEmojiHoverMenu ? handleEmojiMouseEnter : undefined}
            onMouseLeave={isEmojiHoverMenu ? handleEmojiMouseLeave : undefined}
            onClose={closeEmoji}
          >
            {hasEmojiOpened && (
              <EmojiPicker
                idPrefix={pickerId}
                isHidden={!isEmojiOpen}
                loadAndPlay={isEmojiOpen}
                onEmojiSelect={handleEmojiSelect}
                onCustomEmojiSelect={handleCustomEmojiSelect}
              />
            )}
          </Menu>
        </div>
      )}
      {/* The editor owns this element's content and classes, so its class list stays static */}
      <div
        ref={inputRef}
        id={id}
        className={buildClassName(styles.input, textInputStyles.field)}
        role="textbox"
        aria-multiline={isMultiline}
        aria-label={label || placeholder}
        aria-invalid={Boolean(error) || undefined}
        aria-disabled={!editor || disabled}
        dir="auto"
        data-plain-shortcuts
      />
      {labelText && <label htmlFor={id} className={textInputStyles.label}>{labelText}</label>}
      {maxLengthIndicator && (
        <div className={textInputStyles.counter}>
          <AnimatedCounter text={maxLengthIndicator} />
        </div>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const language = selectLanguageCode(global);

    return {
      recentEmojis: global.recentEmojis,
      baseEmojiKeywords: global.emojiKeywords[BASE_EMOJI_KEYWORD_LANG]?.keywords,
      emojiKeywords: language !== BASE_EMOJI_KEYWORD_LANG ? global.emojiKeywords[language]?.keywords : undefined,
      isCurrentUserPremium: selectIsCurrentUserPremium(global),
      shouldSuggestCustomEmoji: global.settings.byKey.shouldSuggestCustomEmoji,
    };
  },
)(FormattedTextInput));

// The reduced schema rejects the whole document over one mark it lacks, so entities it cannot show are dropped
function buildEditorContent(value: ApiFormattedText | undefined, allowedFormats: readonly ApiMessageEntityTypes[]) {
  const entities = value?.entities?.filter((entity) => (allowedFormats as readonly string[]).includes(entity.type));
  const supportedValue = value && { text: value.text, entities };

  return buildTiptapJsonFromRichMessage(buildRichMessageFromFormatted(supportedValue));
}
