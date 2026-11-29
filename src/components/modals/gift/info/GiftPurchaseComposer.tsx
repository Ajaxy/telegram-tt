import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { memo, useEffect, useMemo, useRef } from '../../../../lib/teact/teact';
import { getActions } from '../../../../global';

import type { ApiPeer, ApiStarGiftUnique, ApiSticker } from '../../../../api/types';
import type { RichEditorTooltipsConfig } from '../../../common/tooltips/types';
import type { RichEditor } from '../../../middle/composer/richEditorTypes';
import { MAIN_THREAD_ID } from '../../../../api/types';

import { requestMutation } from '../../../../lib/fasterdom/fasterdom';
import { getPeerTitle } from '../../../../global/helpers/peers';
import buildClassName from '../../../../util/buildClassName';
import { getUtf8Length } from '../../../../util/text/textFormat';
import { getGiftAttributes, getStickerFromGift } from '../../../common/helpers/gifts';
import { renderTextWithEntities } from '../../../common/helpers/renderTextWithEntities';
import { getRichInputAsFormatted } from '../../../ui/textInput/richText';

import useDerivedState from '../../../../hooks/useDerivedState';
import useFlag from '../../../../hooks/useFlag';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import useUniqueId from '../../../../hooks/useUniqueId';

import AnimatedCounter from '../../../common/AnimatedCounter';
import GiftCaption from '../../../common/gift/GiftCaption';
import GiftRibbon from '../../../common/gift/GiftRibbon';
import RadialPatternBackground from '../../../common/profile/RadialPatternBackground';
import StickerView from '../../../common/StickerView';
import Wallpaper from '../../../common/Wallpaper';
import EmojiPicker from '../../../middle/composer/EmojiPicker';
import MessageInput from '../../../middle/composer/MessageInput.async';
import Button from '../../../ui/Button';
import Checkbox from '../../../ui/Checkbox';
import Menu from '../../../ui/Menu';
import Modal from '../../../ui/Modal';

import styles from './GiftPurchaseComposer.module.scss';

type OwnProps = {
  gift: ApiStarGiftUnique;
  sender: ApiPeer;
  recipient: ApiPeer;
  isOpen: boolean;
  richEditor: RichEditor;
  shouldHideName: boolean;
  maxLength?: number;
  hasPaidMessages?: boolean;
  onHideNameChange: (shouldHideName: boolean) => void;
  onConfirm: NoneToVoidFunction;
  onClose: NoneToVoidFunction;
};

const STICKER_SIZE = 120;
const PATTERN_SIZE = 14;
const LENGTH_INDICATOR_THRESHOLD = 15;
const INPUT_ID = 'gift-purchase-input-text';
const IME_PROCESS_KEY_CODE = 229;
const SINGLE_LINE_PLUGIN_KEY = new PluginKey('giftPurchaseSingleLine');
const RE_LINE_BREAKS = /\r\n?|\n/g;

const GiftPurchaseComposer = ({
  gift, sender, recipient, isOpen, richEditor, shouldHideName, maxLength, hasPaidMessages,
  onHideNameChange, onConfirm, onClose,
}: OwnProps) => {
  const { loadEmojiSearchGroups } = getActions();
  const lang = useLang();
  const stickerRef = useRef<HTMLDivElement>();
  const wallpaperRef = useRef<HTMLDivElement>();
  const inputId = useUniqueId();
  const editor = richEditor.editor;
  useEffect(() => {
    if (!editor) return undefined;

    editor.registerPlugin(new Plugin({
      key: SINGLE_LINE_PLUGIN_KEY,
      appendTransaction: (transactions, _oldState, state) => (
        transactions.some((transaction) => transaction.docChanged) ? removeMessageLineBreaks(state) : undefined
      ),
    }));

    return () => editor.unregisterPlugin(SINGLE_LINE_PLUGIN_KEY);
  }, [editor]);
  const [isEmojiOpen, openEmoji, closeEmoji] = useFlag();
  const [hasEmojiOpened, markEmojiOpened] = useFlag();
  const attributes = useMemo(() => getGiftAttributes(gift), [gift]);
  const backdrop = attributes?.backdrop;
  const backgroundColors = useMemo(() => (
    backdrop ? [backdrop.centerColor, backdrop.edgeColor] : undefined
  ), [backdrop]);
  const sticker = getStickerFromGift(gift);
  const richValue = useDerivedState(richEditor.getCurrentValue);
  const message = useMemo(() => getRichInputAsFormatted(richValue), [richValue]);
  // Gift captions count Unicode code points; HTML `maxLength` counts UTF-16 units
  const remainingLength = maxLength !== undefined && message ? maxLength - getUtf8Length(message.text) : undefined;
  const canConfirm = Boolean(hasPaidMessages || (message && (remainingLength === undefined || remainingLength >= 0)));
  const canShowLengthIndicator = !hasPaidMessages
    && remainingLength !== undefined && remainingLength <= LENGTH_INDICATOR_THRESHOLD;
  const getTooltipContext = useLastCallback(() => ({ chatId: recipient.id }));
  const getTooltipBoundary = useLastCallback(() => wallpaperRef.current);
  const getIsFormatterEnabled = useLastCallback(() => isOpen && !hasPaidMessages);
  const tooltips = useMemo<RichEditorTooltipsConfig>(() => ({
    formatter: { isEnabled: getIsFormatterEnabled, capabilities: 'basic' },
    getContext: getTooltipContext,
    getTooltipBoundary,
  }), [getIsFormatterEnabled, getTooltipBoundary, getTooltipContext]);

  const handleClose = useLastCallback(() => {
    closeEmoji();
    onClose();
  });
  const handleConfirm = useLastCallback(() => {
    if (!canConfirm) {
      richEditor.focus();
      return;
    }
    closeEmoji();
    onConfirm();
  });
  const handleFocusInput = useLastCallback(() => {
    requestMutation(richEditor.focus);
  });
  const handleEmojiOpen = useLastCallback(() => {
    loadEmojiSearchGroups();
    markEmojiOpened();
    openEmoji();
  });
  const handleEmojiSelect = useLastCallback((emoji: string) => {
    richEditor.insertContent({ type: 'text', text: emoji });
  });
  const handleCustomEmojiSelect = useLastCallback((emoji: ApiSticker) => {
    richEditor.insertContent({ type: 'customEmoji', emoji });
  });
  const handlePublicChange = useLastCallback((isPublic: boolean) => onHideNameChange(!isPublic));
  const handleInputKeyDown = useLastCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter') return;
    // Safari can finish composition before dispatching the confirming `Enter`
    if (e.isComposing || e.keyCode === IME_PROCESS_KEY_CODE) {
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    handleConfirm();
  });

  return (
    <Modal
      isOpen={isOpen}
      title={lang('GiftMessagePreviewInChat')}
      className={styles.modal}
      headerClassName={styles.header}
      contentClassName={styles.content}
      hasAbsoluteCloseButton
      absoluteCloseButtonColor="translucent-white"
      isSlim
      isNativeDialog
      onClose={handleClose}
    >
      <Wallpaper
        containerRef={wallpaperRef}
        className={styles.wallpaper}
        chatId={recipient.id}
        isStatic
      >
        <div className={buildClassName(styles.preview, 'custom-scroll')}>
          <div className={styles.previewLabel}>{lang('GiftMessagePreviewInChat')}</div>
          <article className={styles.card}>
            <RadialPatternBackground
              className={styles.background}
              backgroundColors={backgroundColors}
              patternIcon={attributes?.pattern?.sticker}
              patternSize={PATTERN_SIZE}
              clearBottomSector
            />
            <GiftRibbon color={backdrop?.patternColor ?? 'blue'} text={lang('ActionStarGiftUniqueRibbon')} />
            <div className={styles.sticker} ref={stickerRef}>
              {sticker && <StickerView containerRef={stickerRef} sticker={sticker} size={STICKER_SIZE} />}
            </div>
            <h3 className={styles.title}>
              {lang('ActionStarGiftFrom', { peer: getPeerTitle(lang, sender) })}
            </h3>
            <div className={styles.number}>{lang('GiftUnique', { title: gift.title, number: gift.number })}</div>
            {!hasPaidMessages && (
              <button
                type="button"
                className={styles.caption}
                aria-label={message?.text || lang('GiftMessageHint')}
                onClick={handleFocusInput}
              >
                <GiftCaption
                  peer={shouldHideName ? undefined : sender}
                  bubbleClassName={buildClassName(styles.bubble, 'custom-scroll')}
                >
                  <span inert>
                    {message?.text ? renderTextWithEntities(message) : lang('GiftMessageHint')}
                  </span>
                </GiftCaption>
              </button>
            )}
            <Button
              className={styles.cardSend}
              color="translucent-white"
              size="tiny"
              pill
              inline
              withSparkleEffect
              noForcedUpperCase
              disabled={!canConfirm}
              onClick={handleConfirm}
            >
              {lang('GiftMessageSendNow')}
            </Button>
          </article>
        </div>
        <div className={styles.footer}>
          <div title={lang('GiftMessagePublicHint')}>
            <Checkbox
              className={styles.publicToggle}
              label={lang('GiftMessageMakeMessagePublic')}
              checked={!shouldHideName}
              isRound
              onCheck={handlePublicChange}
            />
          </div>
          {!hasPaidMessages && (
            <div className={styles.inputRow}>
              <div className={styles.emojiAnchor}>
                <Button
                  round
                  color="translucent"
                  iconName="smile"
                  ariaLabel={lang('Emoji')}
                  onClick={handleEmojiOpen}
                />
                <Menu
                  isOpen={isOpen && isEmojiOpen}
                  className={buildClassName(styles.emojiMenu, 'with-menu-transitions')}
                  positionY="bottom"
                  positionX={lang.isRtl ? 'right' : 'left'}
                  noCompact
                  onClose={closeEmoji}
                >
                  {hasEmojiOpened && (
                    <EmojiPicker
                      idPrefix={inputId}
                      isHidden={!isEmojiOpen}
                      loadAndPlay={isOpen && isEmojiOpen}
                      onEmojiSelect={handleEmojiSelect}
                      onCustomEmojiSelect={handleCustomEmojiSelect}
                    />
                  )}
                </Menu>
              </div>
              <div className={styles.input} onKeyDownCapture={handleInputKeyDown}>
                <MessageInput
                  id={INPUT_ID}
                  editableInputId={inputId}
                  chatId={recipient.id}
                  threadId={MAIN_THREAD_ID}
                  richEditor={richEditor}
                  tooltips={tooltips}
                  isActive={isOpen}
                  isInvalid={!canConfirm}
                  isAttachmentModalInput
                  placeholder={lang('GiftMessageAddHint')}
                  canAutoFocus={false}
                  noFocusInterception
                  onSend={handleConfirm}
                />
                {canShowLengthIndicator && (
                  <span className={buildClassName(styles.counter, remainingLength < 0 && 'color-danger')}>
                    <AnimatedCounter text={lang.number(remainingLength)} />
                  </span>
                )}
              </div>
              <Button
                round
                iconName="send"
                ariaLabel={lang('Continue')}
                disabled={!canConfirm}
                onClick={handleConfirm}
              />
            </div>
          )}
        </div>
      </Wallpaper>
    </Modal>
  );
};

export default memo(GiftPurchaseComposer);

function removeMessageLineBreaks(state: EditorState) {
  const { doc, schema, selection } = state;
  let hasLineBreaks = /[\r\n]/.test(doc.textBetween(0, doc.content.size, '\n'));
  doc.descendants((node) => {
    if (node.type.name === 'hardBreak') hasLineBreaks = true;
    return !hasLineBreaks;
  });
  if (!hasLineBreaks) return undefined;

  const paragraph = schema.nodes.paragraph.create(undefined, buildSingleLineNodes(doc, doc.content.size));
  const transaction = state.tr.replaceWith(0, doc.content.size, paragraph);
  // The caret keeps its place among the rebuilt nodes before it
  const [anchor, head] = [selection.anchor, selection.head].map((position) => (
    buildSingleLineNodes(doc, position).reduce((offset, node) => offset + node.nodeSize, 1)
  ));

  return transaction.setSelection(TextSelection.create(transaction.doc, anchor, head));
}

// Line and paragraph breaks before `to` become spaces, so the words around them stay apart
function buildSingleLineNodes(doc: ProseMirrorNode, to: number) {
  const { schema } = doc.type;
  const nodes: ProseMirrorNode[] = [];

  doc.nodesBetween(0, to, (node, start) => {
    if (node.isTextblock && nodes.length) nodes.push(schema.text(' '));
    if (!node.isInline) return undefined;

    if (node.type.name === 'hardBreak') {
      nodes.push(schema.text(' '));
    } else if (node.isText) {
      const text = node.text!.slice(0, to - start).replace(RE_LINE_BREAKS, ' ');
      if (text) nodes.push(schema.text(text, node.marks));
    } else {
      nodes.push(node);
    }
    return false;
  });

  return nodes;
}
