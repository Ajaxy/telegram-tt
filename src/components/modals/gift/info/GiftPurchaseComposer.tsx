import { memo, useMemo, useRef } from '../../../../lib/teact/teact';

import type { ApiFormattedText, ApiPeer, ApiStarGiftUnique } from '../../../../api/types';

import { getPeerTitle } from '../../../../global/helpers/peers';
import buildClassName from '../../../../util/buildClassName';
import buildStyle from '../../../../util/buildStyle';
import { formatTonAsIcon } from '../../../../util/localization/format';
import { getGiftAttributes, getStickerFromGift } from '../../../common/helpers/gifts';
import { renderTextWithEntities } from '../../../common/helpers/renderTextWithEntities';

import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import GiftCaption from '../../../common/gift/GiftCaption';
import GiftRibbon from '../../../common/gift/GiftRibbon';
import RadialPatternBackground from '../../../common/profile/RadialPatternBackground';
import Sparkles from '../../../common/Sparkles';
import StickerView from '../../../common/StickerView';
import Wallpaper from '../../../common/Wallpaper';
import Button from '../../../ui/Button';
import Modal from '../../../ui/Modal';
import Island, { IslandDescription } from '@gili/layout/Island';
import FormattedTextInput, { BASIC_TEXT_FORMATS } from '@gili/primitives/FormattedTextInput';
import SwitchField from '@gili/templates/SwitchField';

import styles from './GiftPurchaseComposer.module.scss';

type OwnProps = {
  gift: ApiStarGiftUnique;
  sender: ApiPeer;
  recipient: ApiPeer;
  isOpen: boolean;
  message?: ApiFormattedText;
  shouldHideName: boolean;
  maxLength?: number;
  // Nanotons
  price?: bigint;
  hasPaidMessages?: boolean;
  onMessageChange: (message: ApiFormattedText) => void;
  onHideNameChange: (shouldHideName: boolean) => void;
  onConfirm: NoneToVoidFunction;
  onClose: NoneToVoidFunction;
};

const STICKER_SIZE = 120;
const PATTERN_SIZE = 14;

const GiftPurchaseComposer = ({
  gift, sender, recipient, isOpen, message, shouldHideName, maxLength, price, hasPaidMessages,
  onMessageChange, onHideNameChange, onConfirm, onClose,
}: OwnProps) => {
  const lang = useLang();
  const stickerRef = useRef<HTMLDivElement>();
  const attributes = useMemo(() => getGiftAttributes(gift), [gift]);
  const backdrop = attributes?.backdrop;
  const backgroundColors = useMemo(() => (
    backdrop ? [backdrop.centerColor, backdrop.edgeColor] : undefined
  ), [backdrop]);
  const sticker = getStickerFromGift(gift);
  const viewButtonColor = backdrop && `${backdrop.patternColor.slice(0, 7)}55`;

  const handlePublicChange = useLastCallback((isPublic: boolean) => onHideNameChange(!isPublic));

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
      onClose={onClose}
    >
      <div className={buildClassName(styles.root, 'custom-scroll')}>
        {/* The preview shows the message as the recipient sees it, so nothing in it is interactive */}
        <Wallpaper className={styles.preview} chatId={recipient.id} inert isStatic>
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
              <div className={styles.caption}>
                <GiftCaption peer={shouldHideName ? undefined : sender} bubbleClassName={styles.bubble}>
                  {message?.text ? renderTextWithEntities(message) : lang('GiftMessageHint')}
                </GiftCaption>
              </div>
            )}
            {/* Matches the button of the sent gift message */}
            <div
              className={styles.viewButton}
              style={buildStyle(viewButtonColor && `background-color: ${viewButtonColor}`)}
            >
              <Sparkles preset="button" />
              {lang('ActionViewButton')}
            </div>
          </article>
        </Wallpaper>

        <div className={styles.options}>
          {!hasPaidMessages && (
            <Island>
              <FormattedTextInput
                label={lang('GiftMessagePlaceholder')}
                value={message}
                allowedFormats={BASIC_TEXT_FORMATS}
                maxLength={maxLength}
                isCodePointLength
                isMultiline
                withEmojiPicker
                onChange={onMessageChange}
              />
            </Island>
          )}
          <Island>
            <SwitchField
              label={lang('GiftMessageMakeMessagePublic')}
              checked={!shouldHideName}
              onChange={handlePublicChange}
            />
          </Island>
          <IslandDescription>{lang('GiftMessagePublicHint')}</IslandDescription>
        </div>

        <div className={styles.footer}>
          <Button size="smaller" noForcedUpperCase onClick={onConfirm}>
            {price !== undefined
              ? lang('GiftSend', { amount: formatTonAsIcon(lang, price, { isMono: true }) }, { withNodes: true })
              : lang('Continue')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default memo(GiftPurchaseComposer);
