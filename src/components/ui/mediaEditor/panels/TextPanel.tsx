import { memo, useRef, useState } from '@teact';
import { getActions } from '../../../../global';

import type { ApiSticker } from '../../../../api/types';
import type { IconName } from '../../../../types/icons';
import type { TextLayerAlign, TextLayerFont, TextLayerStyle } from '../../../../types/mediaEditor';
import type { EditorPanelProps } from '../types';

import buildClassName from '../../../../util/buildClassName';
import stopEvent from '../../../../util/stopEvent';
import { TEXT_FONTS } from '../render/layers';

import useAppLayout from '../../../../hooks/useAppLayout';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import { PREDEFINED_COLORS } from '../hooks/useColorPicker';

import Icon from '../../../common/icons/Icon';
import EmojiPicker from '../../../middle/composer/EmojiPicker';
import ListItem from '../../ListItem';
import { TextFilledSvg, TextPlainSvg, TextSemiSvg } from '../canvas/TextStyleSvgs';
import ColorPicker from './ColorPicker';
import Island, { IslandDescription, IslandTitle } from '@gili/layout/Island';
import Slider from '@gili/primitives/Slider';
import SliderField from '@gili/templates/SliderField';

import styles from '../MediaEditor.module.scss';

type FontOption = {
  id: TextLayerFont;
  name: string;
};

type StyleOption = {
  id: TextLayerStyle;
  labelKey: 'EditorTextPlain' | 'EditorTextFilled' | 'EditorTextSemi';
  Icon: typeof TextPlainSvg;
};

const FONTS: FontOption[] = [
  { id: 'roboto', name: 'Roboto' },
  { id: 'suez', name: 'Suez One' },
  { id: 'fugaz', name: 'Fugaz One' },
  { id: 'courier', name: 'Courier Prime' },
  { id: 'chewy', name: 'Chewy' },
  { id: 'sedan', name: 'Sedan' },
  { id: 'bubbles', name: 'Rubik Bubbles' },
  { id: 'playwrite', name: 'Playwrite' },
];
const STYLES: StyleOption[] = [
  { id: 'plain', labelKey: 'EditorTextPlain', Icon: TextPlainSvg },
  { id: 'filled', labelKey: 'EditorTextFilled', Icon: TextFilledSvg },
  { id: 'semi', labelKey: 'EditorTextSemi', Icon: TextSemiSvg },
];
const ALIGNS: { id: TextLayerAlign; icon: IconName; labelKey: 'EditorTextAlignLeft' | 'EditorTextAlignCenter'
  | 'EditorTextAlignRight'; }[] = [
  { id: 'left', icon: 'table-align-left', labelKey: 'EditorTextAlignLeft' },
  { id: 'center', icon: 'table-align-center', labelKey: 'EditorTextAlignCenter' },
  { id: 'right', icon: 'table-align-right', labelKey: 'EditorTextAlignRight' },
];
const SIZE_SCALE = 400;
const MIN_SIZE = 8;
const MAX_SIZE = 60;

function TextPanel({
  textSettings,
  textEditorRef,
  isActive,
  isStory,
  onTextSettingsChange,
}: EditorPanelProps) {
  const lang = useLang();
  const { isMobile } = useAppLayout();

  const handleColorChange = useLastCallback((color: string, isPreview?: boolean) => {
    onTextSettingsChange({ ...textSettings, color }, isPreview);
  });

  const handleSizeChange = useLastCallback((value: number) => {
    onTextSettingsChange({ ...textSettings, size: value / SIZE_SCALE }, true);
  });

  const handleSizeChangeEnd = useLastCallback((value: number) => {
    onTextSettingsChange({ ...textSettings, size: value / SIZE_SCALE });
  });

  const size = Math.round(textSettings.size * SIZE_SCALE);

  if (isStory && isMobile) {
    return (
      <MobileStoryTextControls
        textSettings={textSettings}
        textEditorRef={textEditorRef}
        isActive={isActive}
        size={size}
        onTextSettingsChange={onTextSettingsChange}
        onColorChange={handleColorChange}
        onSizeChange={handleSizeChange}
        onSizeChangeEnd={handleSizeChangeEnd}
      />
    );
  }

  return (
    <div className={styles.adjustPanel}>
      <IslandDescription>{lang('EditorTextHint')}</IslandDescription>
      <ColorPicker
        colors={PREDEFINED_COLORS}
        initialColor={textSettings.color}
        isActive={isActive}
        onChange={handleColorChange}
      />

      <Island className={styles.toggleRow}>
        <div className={styles.toggleGroup}>
          {ALIGNS.map(({ id, icon, labelKey }) => (
            <button
              type="button"
              key={id}
              className={buildClassName(styles.toggleButton, textSettings.align === id && styles.active)}
              aria-label={lang(labelKey)}
              aria-pressed={textSettings.align === id}
              onMouseDown={stopEvent}
              onClick={() => onTextSettingsChange({ ...textSettings, align: id })}
            >
              <Icon name={icon} />
            </button>
          ))}
        </div>
        <div className={styles.toggleGroup}>
          {STYLES.map(({ id, labelKey, Icon: StyleIcon }) => (
            <button
              type="button"
              key={id}
              className={buildClassName(styles.toggleButton, textSettings.style === id && styles.active)}
              aria-label={lang(labelKey)}
              aria-pressed={textSettings.style === id}
              onMouseDown={stopEvent}
              onClick={() => onTextSettingsChange({ ...textSettings, style: id })}
            >
              <StyleIcon />
            </button>
          ))}
        </div>
      </Island>

      <Island>
        <SliderField label={lang('Size')} value={size} style={`--ui-accent-color: ${textSettings.color}`}>
          <Slider
            min={MIN_SIZE}
            max={MAX_SIZE}
            value={size}
            aria-label={lang('Size')}
            onChange={handleSizeChange}
            onChangeEnd={handleSizeChangeEnd}
          />
        </SliderField>
      </Island>

      <IslandTitle>{lang('EditorFont')}</IslandTitle>
      <Island>
        {FONTS.map(({ id, name }) => {
          const { family, weight } = TEXT_FONTS[id];

          return (
            <ListItem
              key={id}
              focus={textSettings.font === id}
              onClick={() => onTextSettingsChange({ ...textSettings, font: id })}
            >
              <span style={`font-family: ${family}; font-weight: ${weight}`}>{name}</span>
            </ListItem>
          );
        })}
      </Island>
    </div>
  );
}

type MobileControlsProps = Pick<EditorPanelProps, 'textSettings' | 'textEditorRef' | 'isActive'
  | 'onTextSettingsChange'> & {
    size: number;
    onColorChange: (color: string, isPreview?: boolean) => void;
    onSizeChange: (value: number) => void;
    onSizeChangeEnd: (value: number) => void;
  };

function MobileStoryTextControls({
  textSettings, textEditorRef, isActive, size, onTextSettingsChange, onColorChange, onSizeChange, onSizeChangeEnd,
}: MobileControlsProps) {
  const { addRecentEmoji, addRecentCustomEmoji, loadEmojiSearchGroups } = getActions();
  const lang = useLang();
  const [popup, setPopup] = useState<'color' | 'font' | 'emoji'>();
  const selectionRef = useRef<Range>();

  function togglePopup(next: 'color' | 'font' | 'emoji') {
    const editor = textEditorRef?.current;
    const selection = editor?.ownerDocument.getSelection();
    if (editor && selection?.rangeCount && editor.contains(selection.anchorNode)) {
      selectionRef.current = selection.getRangeAt(0).cloneRange();
    }
    if (next === 'emoji' && popup !== 'emoji') loadEmojiSearchGroups();
    setPopup(popup === next ? undefined : next);
  }

  function insertEmoji(emoji: string) {
    const editor = textEditorRef?.current;
    if (!editor) return;

    const document = editor.ownerDocument;
    const selection = document.getSelection();
    if (!selection) return;
    const range = selectionRef.current && editor.contains(selectionRef.current.commonAncestorContainer)
      ? selectionRef.current : document.createRange();
    if (range !== selectionRef.current) {
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    editor.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    range.deleteContents();
    const node = document.createTextNode(emoji);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    selectionRef.current = range.cloneRange();
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function handleEmojiSelect(emoji: string, name: string) {
    insertEmoji(emoji);
    addRecentEmoji({ emoji: name });
  }

  function handleCustomEmojiSelect(emoji: ApiSticker) {
    if (!emoji.emoji) return;
    insertEmoji(emoji.emoji);
    addRecentCustomEmoji({ documentId: emoji.id });
  }

  const nextStyle = STYLES[(STYLES.findIndex(({ id }) => id === textSettings.style) + 1) % STYLES.length];
  const nextAlign = ALIGNS[(ALIGNS.findIndex(({ id }) => id === textSettings.align) + 1) % ALIGNS.length];
  const alignIcon = ALIGNS.find(({ id }) => id === textSettings.align)!.icon;
  const font = FONTS.find(({ id }) => id === textSettings.font)!;

  return (
    <div className={styles.mobileTextControls} data-story-text-controls>
      <div className={styles.mobileTextSize}>
        <svg viewBox="0 0 24 240" preserveAspectRatio="none" aria-hidden>
          <path d="M1 12 Q1 1 12 1 Q23 1 23 12 L14 236 Q14 240 12 240 Q10 240 10 236 Z" />
        </svg>
        <input
          type="range"
          min={MIN_SIZE}
          max={MAX_SIZE}
          value={size}
          aria-label={lang('Size')}
          onChange={(e) => onSizeChange(Number(e.currentTarget.value))}
          onPointerUp={(e) => onSizeChangeEnd(Number(e.currentTarget.value))}
          onPointerCancel={(e) => onSizeChangeEnd(Number(e.currentTarget.value))}
          onKeyUp={(e) => onSizeChangeEnd(Number(e.currentTarget.value))}
        />
      </div>
      {popup && (
        <div
          className={buildClassName(styles.mobileTextPopup, popup === 'emoji' && styles.mobileTextEmoji)}
          onMouseDown={(e) => {
            if (!(e.target as HTMLElement).closest('input, textarea')) e.preventDefault();
          }}
        >
          {popup === 'color' && (
            <ColorPicker
              colors={PREDEFINED_COLORS}
              initialColor={textSettings.color}
              isActive={isActive}
              onChange={onColorChange}
            />
          )}
          {popup === 'font' && FONTS.map(({ id, name }) => (
            <button
              type="button"
              key={id}
              className={buildClassName(styles.mobileTextFont, id === textSettings.font && styles.active)}
              style={`font-family: ${TEXT_FONTS[id].family}`}
              onClick={() => {
                onTextSettingsChange({ ...textSettings, font: id });
                setPopup(undefined);
              }}
            >
              {name}
            </button>
          ))}
          {popup === 'emoji' && (
            <EmojiPicker
              idPrefix="story-text"
              isHidden={!isActive}
              loadAndPlay={isActive}
              onEmojiSelect={handleEmojiSelect}
              onCustomEmojiSelect={handleCustomEmojiSelect}
            />
          )}
        </div>
      )}
      <div className={styles.mobileTextBar}>
        <button
          type="button"
          className={styles.mobileTextColor}
          aria-label={lang('CustomColor')}
          aria-expanded={popup === 'color'}
          onMouseDown={stopEvent}
          onClick={() => togglePopup('color')}
        >
          <span style={`background: ${textSettings.color}`} />
        </button>
        <div className={styles.mobileTextToolbar}>
          <button
            type="button"
            className={styles.mobileTextStyle}
            aria-label={lang(nextStyle.labelKey)}
            onMouseDown={stopEvent}
            onClick={() => onTextSettingsChange({ ...textSettings, style: nextStyle.id })}
          >
            <span data-style={textSettings.style}>
              <TextPlainSvg />
            </span>
          </button>
          <button
            type="button"
            aria-label={lang(nextAlign.labelKey)}
            onMouseDown={stopEvent}
            onClick={() => onTextSettingsChange({ ...textSettings, align: nextAlign.id })}
          >
            <Icon name={alignIcon} />
          </button>
          <button
            type="button"
            aria-label={lang('Emoji')}
            aria-expanded={popup === 'emoji'}
            onMouseDown={stopEvent}
            onClick={() => togglePopup('emoji')}
          >
            <Icon name="smile" />
          </button>
        </div>
        <button
          type="button"
          className={styles.mobileTextFontButton}
          aria-label={lang('EditorFont')}
          aria-expanded={popup === 'font'}
          onMouseDown={stopEvent}
          onClick={() => togglePopup('font')}
        >
          {font.name}
          {' '}
          <Icon name="expand" />
        </button>
      </div>
    </div>
  );
}

export default memo(TextPanel);
