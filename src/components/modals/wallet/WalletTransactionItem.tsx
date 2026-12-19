import {
  memo, useCallback, useLayoutEffect, useRef,
} from '../../../lib/teact/teact';

import type {
  ApiPeer, ApiWalletCollectible, ApiWalletTransaction, ApiWalletTransactionPeer,
} from '../../../api/types';
import type { GlobalState } from '../../../global/types';
import type { RegularLangKey } from '../../../types/language';
import type { LangFn } from '../../../util/localization';

import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { getPeerFullTitle } from '../../../global/helpers/peers';
import { formatWalletProviderName, getWalletGiftMoveKey, getWalletPeerId } from '../../../global/helpers/wallet';
import { selectPeer } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { formatDateTime, secondsToDate } from '../../../util/localization/dateFormat';
import { clamp, lerp } from '../../../util/math';
import { shortenAddress } from '../../../util/tonAddress';
import renderText from '../../common/helpers/renderText';
import {
  ease, getDampedWave, getSpring, sampleFrames, SETTLE_EASING,
} from './helpers/motion';
import { getWalletOnchainGiftActionKey, getWalletOnchainGiftActionText } from './helpers/onchainGiftActions';
import { LAND_SWELL_DURATION, ROW_ARRIVAL_DURATION, ROW_DIAMOND_SIZE } from './helpers/sendFlight';
import {
  getHasWalletTransactionAmount, getIsWalletTransactionIncoming, getWalletStakingActionKey,
} from './helpers/stakingActions';

import useSelector from '../../../hooks/data/useSelector';
import useIsServerTimeReached from '../../../hooks/schedulers/useIsServerTimeReached';
import useTimeout from '../../../hooks/schedulers/useTimeout';
import useClickable from '../../../hooks/useClickable';
import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useLayoutEffectWithPrevDeps from '../../../hooks/useLayoutEffectWithPrevDeps';
import useShowTransition from '../../../hooks/useShowTransition';

import Avatar from '../../common/Avatar';
import GramIcon from '../../common/icons/GramIcon';
import Icon from '../../common/icons/Icon';
import TextTimer from '../../ui/TextTimer';
import ExpandableTonAmount from './ExpandableTonAmount';
import WalletCollectibleImage from './WalletCollectibleImage';
import WalletPendingClock from './WalletPendingClock';
import WalletRowOverlay from './WalletRowOverlay';
import WalletSendRowDiamond from './WalletSendRowDiamond';
import WalletSpinningDiamond from './WalletSpinningDiamond';

import styles from './WalletTransactionItem.module.scss';

type OwnProps = {
  transaction: ApiWalletTransaction;
  // Unix seconds. While the withdrawal request awaits its payout, the close of the round that pays it out.
  payoutAt?: number;
  className?: string;
  noAnimation?: boolean;
  onClick: (transaction: ApiWalletTransaction) => void;
  // The row of a transfer that has just been sent opens up, and the list makes room for it
  onArrive: (row: HTMLElement) => void;
};

type PayoutTimeOwnProps = {
  until: number;
};

const AVATAR_SIZE = 42;
// A row shows more characters of an address than other places, as in the iOS app. In a row, a user can take a similar
// address for a known one.
const ADDRESS_EDGE_LENGTH = 6;
// The @walt bot reports itself as `wallet` or `walt`
const WALT_PROVIDER_NAMES = new Set(['walt', 'wallet']);
const APPEAR_DURATION = 560;
const IMPACT_DURATION = 1200;
const IMPACT_DEPTH = 5;
const IMPACT_FREQUENCY = 2.2;
const IMPACT_DECAY = 200;
const IMPACT_SHRINK = 0.004;
// `transform` composes with the `translate` and `scale` of the appearance and the impact. `.lifted` holds the last
// frame of the rise.
const LIFT_RISE = 0.125;
const LIFT_GROWTH = 0.035;
const LIFT_IN_DURATION = 900;
const LIFT_IN_DAMPING = 7;
const LIFT_IN_FREQUENCY = 14;
const LIFT_OUT_DURATION = 700;
const LIFT_OUT_DAMPING = 8;
const LIFT_OUT_FREQUENCY = 13;
const FINALE_DURATION = 450;
const FINALE_MOVE_DURATION = 300;
const FINALE_HOP_DURATION = 340;
const FINALE_HOP_HEIGHT = 11;
const FINALE_POP_DURATION = 260;
const FINALE_POP_SIZE = 0.3;
const FINALE_SHRINK_DELAY = 180;
const FINALE_SHRINK_DURATION = 160;
const FINALE_FADE_DELAY = 350;
const FINALE_FADE_DURATION = 100;
const FADE_OUT_DURATION = 200;
// A flight that has not landed by then, as when its diamond failed to load, leaves the row its own diamond
const LANDING_TIMEOUT = 1500;
// The icon pops out as the diamond shrinks into it
const ICON_POP_DELAY = 320;
const ICON_POP_DURATION = 450;
const ICON_POP_EASING = 'cubic-bezier(0.34, 1.9, 0.5, 1)';
const AMOUNT_RETURN_DURATION = 300;
const AMOUNT_RETURN_EASING = 'cubic-bezier(0.33, 1, 0.68, 1)';
const SHEEN_CYCLE = 2500;
const SHEEN_LEAD = -200;
const SHEEN_TIMING: KeyframeAnimationOptions = { duration: SHEEN_CYCLE, delay: SHEEN_LEAD, iterations: Infinity };
const SHEEN_BAND_TIMING: KeyframeAnimationOptions = { ...SHEEN_TIMING, pseudoElement: '::before' };
const SHEEN_FADE_FRAMES: Keyframe[] = [
  { opacity: 0 },
  { opacity: 1, offset: 0.3 },
  { opacity: 0, offset: 0.6 },
  { opacity: 0 },
];
// The bands move by `transform`, which the compositor animates. With `background-position` Safari restyles and repaints
// the page in every frame while the transfer is pending.
const SHEEN_PASS_FRAMES: Keyframe[] = [
  { transform: 'translateX(-60%)', easing: 'ease-in-out' },
  { transform: 'none', offset: 0.6 },
  { transform: 'none' },
];
const APPEAR_FRAMES: Keyframe[] = [
  { opacity: 0, scale: '0.86', translate: '0 -1.375rem' },
  { opacity: 1, offset: 0.35 },
  { opacity: 1, scale: '1', translate: '0 0' },
];
const FADE_OUT_FRAMES: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
// The arriving row stays above the rows that slide down under it, lifted ones included
const ARRIVING_FRAMES: Keyframe[] = [{ zIndex: 2 }, { zIndex: 2 }];
const ICON_POP_FRAMES: Keyframe[] = [{ opacity: 0, transform: 'scale(0.2)' }, { opacity: 1, transform: 'none' }];
// Starts from the size and the room for the diamond that `.amountValueLifted` sets
const AMOUNT_RETURN_FRAMES: Keyframe[] = [
  { transform: 'translate(-1.1875rem, 1.25rem) scale(1.3125)' },
  { transform: 'none' },
];
// The landing diamond pushes the row down, and it springs back
const IMPACT_FRAMES = sampleFrames(IMPACT_DURATION, (time) => {
  const depth = IMPACT_DEPTH * getDampedWave(time, IMPACT_FREQUENCY, IMPACT_DECAY);

  return { translate: `0 ${depth}px`, scale: String(1 - IMPACT_SHRINK * depth) };
});
const LIFT_IN_FRAMES = buildLiftFrames(LIFT_IN_DURATION, (time) => getSpring(time, LIFT_IN_DAMPING, LIFT_IN_FREQUENCY));
const LIFT_OUT_FRAMES = buildLiftFrames(
  LIFT_OUT_DURATION, (time) => 1 - getSpring(time, LIFT_OUT_DAMPING, LIFT_OUT_FREQUENCY),
);

const WalletTransactionItem = ({
  transaction, payoutAt, className, noAnimation, onClick, onArrive,
}: OwnProps) => {
  const {
    peer, amount, isPending, isFailed, timestamp, collectible,
  } = transaction;
  const isAwaitingPayout = payoutAt !== undefined;
  const isIncoming = getIsWalletTransactionIncoming(transaction);
  const hasAmount = getHasWalletTransactionAmount(transaction);
  // A sale moves Grams, while the gift itself stays with its owner or goes to the buyer
  const isCollectibleMove = Boolean(collectible) && peer.type !== 'onchainGift';

  const lang = useLang();

  const peerId = getWalletPeerId(peer);
  const counterpartySelector = useCallback((global: GlobalState) => {
    return peerId ? selectPeer(global, peerId) : undefined;
  }, [peerId]);
  const counterparty = useSelector(counterpartySelector);

  const ref = useRef<HTMLDivElement>();
  const plateRef = useRef<HTMLDivElement>();
  const diamondSlotRef = useRef<HTMLSpanElement>();
  const amountValueRef = useRef<HTMLSpanElement>();
  const gramIconRef = useRef<HTMLSpanElement>();
  const liftInRef = useRef<Animation>();
  const [isSendRow, markSendRow] = useFlag();
  const [isAwaitingLanding, markAwaitingLanding, unmarkAwaitingLanding] = useFlag();
  const [isLanding, markLanding, unmarkLanding] = useFlag();
  const [isBurstDone, markBurstDone] = useFlag();
  // The row of a transfer just queued may take the flying diamond and keeps it while pending. Other pending rows share
  // one spinning frame.
  const isQueued = transaction.id === transaction.localId;
  // A transfer confirmed mid-flight looks pending until the diamond has landed, while a failed one settles at once
  const isLifted = isPending || ((isAwaitingLanding || isLanding) && !isFailed);
  // The row the diamond has flown into keeps the mark while the chain confirms the transfer, and salutes then
  const isConfirmedSendRow = isSendRow && !isLifted && !isFailed;

  useTimeout(unmarkAwaitingLanding, isAwaitingLanding ? LANDING_TIMEOUT : undefined);
  useTimeout(unmarkLanding, isLanding ? LAND_SWELL_DURATION : undefined);

  // The lifted parts stay while the row settles back into the list
  const { shouldRender: isLiftShown } = useShowTransition({
    ref: plateRef,
    isOpen: isLifted,
    noCloseTransition: noAnimation,
    closeDuration: LIFT_OUT_DURATION,
    withShouldRender: true,
    className: false,
  });

  // A request to unstake can be confirmed as a withdrawal request without an amount, and its stars still fly out of
  // the place of the diamond
  const hasDiamondSlot = isLiftShown && ((hasAmount && !isCollectibleMove) || isConfirmedSendRow);

  const handleSendRowClaim = useLastCallback(() => {
    markSendRow();
    markAwaitingLanding();
  });

  // Runs in a layout effect, so the row and the rows below start before the paint of the frame
  const handleSendRowFlightStart = useLastCallback(() => {
    const root = ref.current!;

    onArrive(root);
    root.animate(ARRIVING_FRAMES, ROW_ARRIVAL_DURATION);
    root.animate(APPEAR_FRAMES, { duration: APPEAR_DURATION, easing: SETTLE_EASING });

    // A transfer can fail before its flight starts
    if (!isLifted) return;

    liftInRef.current = root.animate(LIFT_IN_FRAMES.row, LIFT_IN_DURATION);
    plateRef.current?.animate(LIFT_IN_FRAMES.plate, LIFT_IN_DURATION);
  });

  const handleSendRowLand = useLastCallback(() => {
    unmarkAwaitingLanding();
    markLanding();
    requestMutation(() => {
      ref.current?.animate(IMPACT_FRAMES, IMPACT_DURATION);
    });
  });

  useLayoutEffectWithPrevDeps(([prevIsLifted]) => {
    if (!prevIsLifted || isLifted || noAnimation) return;

    // The rise outlasts the settling, so it would lift the row again after a transfer that settles early
    liftInRef.current?.cancel();
    ref.current!.animate(LIFT_OUT_FRAMES.row, LIFT_OUT_DURATION);
    plateRef.current!.animate(LIFT_OUT_FRAMES.plate, { duration: LIFT_OUT_DURATION, fill: 'forwards' });
    amountValueRef.current?.animate(AMOUNT_RETURN_FRAMES, {
      duration: AMOUNT_RETURN_DURATION, easing: AMOUNT_RETURN_EASING,
    });
    gramIconRef.current?.animate(ICON_POP_FRAMES, {
      duration: ICON_POP_DURATION, delay: ICON_POP_DELAY, easing: ICON_POP_EASING, fill: 'backwards',
    });

    const slot = diamondSlotRef.current;
    if (!slot) return;

    if (isFailed) {
      slot.animate(FADE_OUT_FRAMES, { duration: FADE_OUT_DURATION, fill: 'forwards' });
      return;
    }

    requestMeasure(() => {
      const slotRect = slot.getBoundingClientRect();
      const icon = gramIconRef.current;
      const iconRect = icon?.getBoundingClientRect();
      const shiftX = iconRect ? iconRect.left + iconRect.width / 2 - slotRect.left - slotRect.width / 2 : 0;
      const shiftY = iconRect ? iconRect.top + iconRect.height / 2 - slotRect.top - slotRect.height / 2 : 0;
      const iconScale = icon ? icon.offsetHeight / ROW_DIAMOND_SIZE : 0;

      requestMutation(() => {
        slot.animate(buildFinaleFrames(shiftX, shiftY, iconScale), { duration: FINALE_DURATION, fill: 'forwards' });
      });
    });
  }, [isLifted, isFailed, noAnimation]);

  const onrampIcon = peer.type !== 'onramp' ? undefined : isWaltProvider(peer.providerName) ? 'walt' : 'card-alt';
  const title = getTitle(lang, peer, counterparty);
  // A market action without a price has only its title, as in the Android app. The gift does not move, so the
  // description of a collectible transfer does not fit.
  const description = peer.type === 'onchainGift' ? getWalletOnchainGiftActionText(lang, peer.action, amount)
    : peer.type === 'onramp' ? formatWalletProviderName(peer.providerName) : lang(getDescriptionKey(transaction));

  const handleClick = useLastCallback(() => {
    onClick(transaction);
  });
  const clickableProps = useClickable<HTMLDivElement>(handleClick);

  return (
    <div
      ref={ref}
      className={buildClassName(styles.root, isLifted && styles.lifted, className)}
      {...clickableProps}
    >
      {isLiftShown && <div ref={plateRef} className={styles.plate} />}
      <div className={styles.preview}>
        {counterparty ? (
          <Avatar peer={counterparty} size={AVATAR_SIZE} />
        ) : (
          <div className={buildClassName(styles.direction, isIncoming ? styles.directionIn : styles.directionOut)}>
            {onrampIcon ? (
              <Icon name={onrampIcon} className={styles.directionIcon} />
            ) : (
              <Icon
                name="arrow-up-circle-filled"
                className={buildClassName(styles.directionIcon, isIncoming && styles.directionIconDown)}
              />
            )}
          </div>
        )}
        {isLiftShown && (
          <div className={buildClassName(styles.pendingBadge, !isLifted && styles.pendingBadgeHidden)}>
            <WalletPendingClock />
          </div>
        )}
        {isAwaitingPayout && (
          <div className={styles.payoutBadge}>
            <Icon name="clock-filled" />
          </div>
        )}
      </div>
      <div className={styles.info}>
        <h3 className={styles.title}>{renderText(title)}</h3>
        {description && <p className={styles.description}>{renderText(description)}</p>}
        {collectible && (
          <div className={styles.collectible}>
            <WalletCollectibleImage collectible={collectible} className={styles.collectibleImage} />
            <div className={styles.collectibleInfo}>
              <span className={styles.collectibleName}>{collectible.name ?? lang('WalletCollectibleTitle')}</span>
              <span className={styles.collectibleKind}>{lang(getCollectibleTypeKey(collectible.type))}</span>
            </div>
          </div>
        )}
        <p className={styles.date}>
          {isLifted ? lang('WalletTransactionSending') : isAwaitingPayout ? (
            // As in the Android app, a request awaiting its payout tells when it comes instead of its date
            <PayoutTime until={payoutAt} />
          ) : formatDateTime(lang, secondsToDate(timestamp), { date: 'short', time: 'short' })}
        </p>
      </div>
      <span className={buildClassName(styles.after, isLifted && styles.afterLifted)}>
        {hasAmount && (
          <span className={buildClassName(styles.amount, isIncoming ? styles.positive : styles.negative)}>
            {isCollectibleMove ? (
              <>
                {lang(isIncoming ? 'WalletCollectibleItemIn' : 'WalletCollectibleItemOut')}
                <Icon name="gift" className={styles.collectibleIcon} />
              </>
            ) : (
              <>
                <span
                  ref={amountValueRef}
                  className={buildClassName(styles.amountValue, isLifted && styles.amountValueLifted)}
                >
                  {amount !== 0n && (isIncoming ? '+' : '−')}
                  <ExpandableTonAmount nanos={amount} />
                </span>
                <span
                  ref={gramIconRef}
                  className={buildClassName(styles.gramIconBox, isLifted && styles.gramIconBoxHidden)}
                >
                  <GramIcon className={styles.gramIcon} />
                </span>
              </>
            )}
          </span>
        )}
        {isFailed && <span className={styles.failedStatus}>{lang('WalletTransactionFailed')}</span>}
        {hasDiamondSlot && (
          <span ref={diamondSlotRef} className={styles.diamondSlot}>
            {isQueued || isSendRow ? (
              <WalletSendRowDiamond
                size={ROW_DIAMOND_SIZE}
                isQueued={isQueued}
                isAwaitingLanding={isAwaitingLanding}
                isDone={isConfirmedSendRow}
                isFailed={isFailed}
                onClaim={handleSendRowClaim}
                onFlightStart={handleSendRowFlightStart}
                onLand={handleSendRowLand}
              />
            ) : (
              <WalletSpinningDiamond size={ROW_DIAMOND_SIZE} />
            )}
          </span>
        )}
      </span>
      {isLifted && !noAnimation && <PendingSheen />}
      {isConfirmedSendRow && !noAnimation && !isBurstDone && (
        <WalletRowOverlay originRef={diamondSlotRef} className={styles.overlay} onEnd={markBurstDone} />
      )}
    </div>
  );
};

const PendingSheen = memo(() => {
  const ref = useRef<HTMLDivElement>();
  const fillRef = useRef<HTMLDivElement>();
  const ringRef = useRef<HTMLDivElement>();
  const glowRef = useRef<HTMLDivElement>();

  useLayoutEffect(() => {
    const animations = [
      ref.current!.animate(SHEEN_FADE_FRAMES, SHEEN_TIMING),
      ...[fillRef, ringRef, glowRef].map((bandRef) => bandRef.current!.animate(SHEEN_PASS_FRAMES, SHEEN_BAND_TIMING)),
    ];

    // Sheens keep the phase of the document timeline, so a run of pending rows shows one sheen. CSS animations would
    // start over whenever the list moves a row.
    animations.forEach((animation) => {
      animation.startTime = 0;
    });

    return () => {
      animations.forEach((animation) => animation.cancel());
    };
  }, []);

  return (
    <div ref={ref} className={styles.sheen}>
      <div ref={fillRef} className={styles.sheenFill} />
      <div ref={ringRef} className={styles.sheenRing} />
      <div ref={glowRef} className={styles.sheenGlow} />
    </div>
  );
});

// Only the row awaiting a payout keeps the timer, and its digits change without animation, as the list holds many rows
const PayoutTime = ({ until }: PayoutTimeOwnProps) => {
  const lang = useLang();
  const isRoundClosed = useIsServerTimeReached(until);

  if (isRoundClosed) return lang('WalletStakingReturningSoon');

  return lang('WalletStakingReturningIn', {
    time: <TextTimer endsAt={until} shouldShowZeroOnEnd noAnimation />,
  }, { withNodes: true });
};

function getTitle(lang: LangFn, peer: ApiWalletTransactionPeer, counterparty?: ApiPeer) {
  if (counterparty) return getPeerFullTitle(lang, counterparty);

  switch (peer.type) {
    case 'onramp':
      return lang(isWaltProvider(peer.providerName) ? 'WalletTransactionTopUpCrypto' : 'WalletTransactionTopUp');
    case 'telegramGift':
      return lang('Telegram');
    case 'onchainGift':
      return lang(getWalletOnchainGiftActionKey(peer.action));
    case 'staking':
      return lang('WalletStakingTitle');
    case 'unsupported':
      return lang('WalletTransactionUnsupportedPeer');
    default:
      return peer.domain || shortenAddress(peer.address, ADDRESS_EDGE_LENGTH);
  }
}

function getCollectibleTypeKey(type: ApiWalletCollectible['type']): RegularLangKey {
  switch (type) {
    case 'gift':
      return 'WalletCollectibleGift';
    case 'username':
      return 'WalletCollectibleUsername';
    case 'number':
      return 'WalletCollectibleNumber';
    default:
      return 'WalletCollectibleTitle';
  }
}

function isWaltProvider(providerName: string) {
  return WALT_PROVIDER_NAMES.has(providerName.toLowerCase());
}

function getDescriptionKey(transaction: ApiWalletTransaction): RegularLangKey {
  const { encryptedComment, isKeyChange, collectible, peer, isIncoming } = transaction;
  if (peer.type === 'staking') return getWalletStakingActionKey(peer.action);

  const giftMoveKey = getWalletGiftMoveKey(transaction);
  if (giftMoveKey) return giftMoveKey;

  if (encryptedComment) return 'WalletCommentEncrypted';

  if (isKeyChange) return 'WalletTransactionKeyChange';

  if (collectible) {
    return isIncoming ? 'WalletTransactionIncomingCollectible' : 'WalletTransactionOutgoingCollectible';
  }

  if (peer.type === 'user') {
    return isIncoming ? 'WalletTransactionIncoming' : 'WalletTransactionOutgoing';
  }

  return isIncoming ? 'WalletTransactionDeposit' : 'WalletTransactionWithdrawal';
}

function buildLiftFrames(duration: number, getLift: (time: number) => number) {
  return {
    row: sampleFrames(duration, (time) => {
      const lift = getLift(time);

      return { transform: `translateY(${-LIFT_RISE * lift}rem) scale(${1 + LIFT_GROWTH * lift})` };
    }),
    plate: sampleFrames(duration, (time) => ({ opacity: clamp(getLift(time), 0, 1) })),
  };
}

function buildFinaleFrames(shiftX: number, shiftY: number, iconScale: number) {
  return sampleFrames(FINALE_DURATION, (time) => {
    const move = ease(time / FINALE_MOVE_DURATION);
    const hop = time < FINALE_HOP_DURATION ? FINALE_HOP_HEIGHT * Math.sin((Math.PI * time) / FINALE_HOP_DURATION) : 0;
    const pop = 1 + FINALE_POP_SIZE * Math.sin(Math.PI * Math.min(time / FINALE_POP_DURATION, 1));
    const shrink = clamp((time - FINALE_SHRINK_DELAY) / FINALE_SHRINK_DURATION, 0, 1);

    return {
      translate: `${shiftX * move}px ${shiftY * move - hop}px`,
      scale: String(lerp(pop, iconScale, shrink)),
      opacity: 1 - clamp((time - FINALE_FADE_DELAY) / FINALE_FADE_DURATION, 0, 1),
    };
  });
}

export default memo(WalletTransactionItem);
