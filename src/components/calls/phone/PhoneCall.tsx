import '../../../global/actions/calls';

import {
  memo, useCallback, useEffect, useMemo, useRef,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiPhoneCall, ApiUser } from '../../../api/types';

import { IS_SCREENSHARE_SUPPORTED } from '../../../lib/vibecalls';
import { selectTabState } from '../../../global/selectors';
import { selectPhoneCallUser } from '../../../global/selectors/calls';
import {
  IS_ANDROID,
  IS_IOS,
  IS_REQUEST_FULLSCREEN_SUPPORTED,
} from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { formatMediaDuration } from '../../../util/dates/duration';
import {
  getPhoneCallLocalMedia, getPhoneCallStreams, setPhoneCallMuted, setPhoneCallVideoSource, switchPhoneCallCamera,
} from '../../../util/phoneCallEngine';
import { getServerTime } from '../../../util/serverTime';
import { LOCAL_TGS_URLS } from '../../common/helpers/animatedAssets';
import renderText from '../../common/helpers/renderText';

import useInterval from '../../../hooks/schedulers/useInterval';
import useAppLayout from '../../../hooks/useAppLayout';
import useFlag from '../../../hooks/useFlag';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useLang from '../../../hooks/useLang';

import AnimatedIcon from '../../common/AnimatedIcon';
import Avatar from '../../common/Avatar';
import Button from '../../ui/Button';
import Modal from '../../ui/Modal';
import PhoneCallButton from './PhoneCallButton';

import styles from './PhoneCall.module.scss';

type StateProps = {
  user?: ApiUser;
  phoneCall?: ApiPhoneCall;
  isOutgoing: boolean;
  isCallPanelVisible?: boolean;
};

const PhoneCall = ({
  user,
  isOutgoing,
  phoneCall,
  isCallPanelVisible,
}: StateProps) => {
  const {
    hangUp, requestMasterAndAcceptCall, playGroupCallSound, toggleGroupCallPanel, showNotification,
  } = getActions();
  const lang = useLang();
  const containerRef = useRef<HTMLDivElement>();

  const [isFullscreen, openFullscreen, closeFullscreen] = useFlag();
  const { isMobile } = useAppLayout();

  const isOpen = Boolean(phoneCall && phoneCall.state !== 'discarded' && !isCallPanelVisible);

  const exitFullscreenIfNeeded = useCallback(() => {
    if (document.fullscreenElement === containerRef.current) {
      void document.exitFullscreen().catch(() => undefined).then(closeFullscreen);
    } else {
      closeFullscreen();
    }
  }, [closeFullscreen]);

  const handleToggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;

    if (isFullscreen) {
      exitFullscreenIfNeeded();
    } else {
      void containerRef.current.requestFullscreen().then(openFullscreen).catch(() => undefined);
    }
  }, [exitFullscreenIfNeeded, isFullscreen, openFullscreen]);

  useEffect(() => {
    if (!IS_REQUEST_FULLSCREEN_SUPPORTED) return undefined;

    const handleFullscreenChange = () => {
      if (document.fullscreenElement === containerRef.current) {
        openFullscreen();
      } else {
        closeFullscreen();
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [closeFullscreen, openFullscreen]);

  useEffect(() => {
    if (isOpen || !isFullscreen) return;

    exitFullscreenIfNeeded();
  }, [exitFullscreenIfNeeded, isFullscreen, isOpen]);

  const handleClose = useCallback(() => {
    toggleGroupCallPanel();
    if (isFullscreen) {
      exitFullscreenIfNeeded();
    }
  }, [exitFullscreenIfNeeded, isFullscreen, toggleGroupCallPanel]);

  const isDiscarded = phoneCall?.state === 'discarded';
  const isBusy = phoneCall?.reason === 'busy';

  const isIncomingRequested = phoneCall?.state === 'requested' && !isOutgoing;
  const isOutgoingRequested = (phoneCall?.state === 'requested' || phoneCall?.state === 'waiting') && isOutgoing;
  const isActive = phoneCall?.state === 'active';
  const isConnected = phoneCall?.isConnected;
  const isReconnecting = phoneCall?.isReconnecting;

  const handleHangUp = useCallback(() => {
    hangUp();
  }, [hangUp]);

  useEffect(() => {
    if (isIncomingRequested) {
      playGroupCallSound({ sound: 'incoming' });
    } else if (isBusy) {
      playGroupCallSound({ sound: 'busy' });
    } else if (isDiscarded) {
      playGroupCallSound({ sound: 'end' });
    } else if (isOutgoingRequested) {
      playGroupCallSound({ sound: 'ringing' });
    } else if (isConnected) {
      playGroupCallSound({ sound: 'connect' });
    }
  }, [isBusy, isDiscarded, isIncomingRequested, isOutgoingRequested, isConnected, playGroupCallSound]);

  const callId = phoneCall?.id;

  const forceUpdate = useForceUpdate();

  useInterval(forceUpdate, isConnected ? 1000 : undefined);

  const callStatus = useMemo(() => {
    const state = phoneCall?.state;
    if (isBusy) return 'busy';
    if (state === 'requesting') {
      return lang('CallStatusRequesting');
    } else if (state === 'requested') {
      return isOutgoing ? lang('CallStatusRinging') : lang('CallStatusIncoming');
    } else if (state === 'waiting') {
      return lang('CallStatusWaiting');
    } else if (state === 'active' && isConnected) {
      return undefined;
    } else if (state === 'active' && isReconnecting) {
      return lang('CallStatusReconnecting');
    } else if (state === 'active') {
      return lang('CallStatusConnecting');
    } else {
      return lang('CallStatusExchanging');
    }
  }, [isBusy, isConnected, isOutgoing, isReconnecting, lang, phoneCall?.state]);

  const hasVideo = phoneCall?.videoState === 'active';
  const hasPresentation = phoneCall?.screencastState === 'active';

  const streams = getPhoneCallStreams();
  // The shared state only signals a change here: another tab can write an older value back into it
  const localMedia = getPhoneCallLocalMedia();
  const hasOwnAudio = Boolean(localMedia && !localMedia.isMuted);
  const hasOwnPresentation = localMedia?.videoSource === 'screen';
  const hasOwnVideo = localMedia?.videoSource === 'camera';

  const [isHidingPresentation, startHidingPresentation, stopHidingPresentation] = useFlag();
  const [isHidingVideo, startHidingVideo, stopHidingVideo] = useFlag();

  const handleTogglePresentation = useCallback(() => {
    if (hasOwnPresentation) {
      startHidingPresentation();
    }
    if (hasOwnVideo) {
      startHidingVideo();
    }
    setTimeout(async () => {
      await setPhoneCallVideoSource(hasOwnPresentation ? 'none' : 'screen');
      stopHidingPresentation();
      stopHidingVideo();
    }, 250);
  }, [
    hasOwnPresentation, hasOwnVideo, startHidingPresentation, startHidingVideo, stopHidingPresentation, stopHidingVideo,
  ]);

  const handleToggleVideo = useCallback(() => {
    if (hasOwnVideo) {
      startHidingVideo();
    }
    if (hasOwnPresentation) {
      startHidingPresentation();
    }
    setTimeout(async () => {
      const isSwitched = await setPhoneCallVideoSource(hasOwnVideo ? 'none' : 'camera');
      stopHidingPresentation();
      stopHidingVideo();
      if (!isSwitched) {
        showNotification({
          message: {
            key: 'CallCameraAccessNeeded',
            options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
          },
        });
      }
    }, 250);
  }, [
    hasOwnPresentation, hasOwnVideo, showNotification, startHidingPresentation, startHidingVideo,
    stopHidingPresentation, stopHidingVideo,
  ]);

  const handleToggleAudio = useCallback(() => {
    void setPhoneCallMuted(hasOwnAudio);
  }, [hasOwnAudio]);

  const [isEmojiOpen, openEmoji, closeEmoji] = useFlag();

  const [isFlipping, startFlipping, stopFlipping] = useFlag();

  const handleFlipCamera = useCallback(() => {
    startFlipping();
    void switchPhoneCallCamera();
    setTimeout(stopFlipping, 250);
  }, [startFlipping, stopFlipping]);

  const timeElapsed = phoneCall?.connectedDate && (getServerTime() - phoneCall.connectedDate);

  // A new call can take the place of the ended one before this effect is cleaned up, so the call is closed by its id
  useEffect(() => {
    if (phoneCall?.state === 'discarded') {
      const timeout = setTimeout(() => hangUp({ callId }), 250);
      return () => {
        clearTimeout(timeout);
      };
    }
    return undefined;
  }, [callId, phoneCall?.reason, phoneCall?.state]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      className={buildClassName(
        styles.root,
        isMobile && styles.singleColumn,
      )}
      dialogClassName={buildClassName(isFullscreen && styles.fullscreenDialog)}
      dialogRef={containerRef}
    >
      <Avatar
        peer={user}
        size="jumbo"
        className={hasVideo || hasPresentation ? styles.blurred : ''}
      />
      {(hasVideo || hasPresentation) && streams?.remoteVideo
        && <video className={styles.mainVideo} muted autoPlay playsInline srcObject={streams.remoteVideo} />}
      <video
        className={buildClassName(
          styles.secondVideo,
          !isHidingPresentation && hasOwnPresentation && styles.visible,
          hasOwnPresentation && isFullscreen && styles.fullscreen,
        )}
        muted
        autoPlay
        playsInline
        srcObject={hasOwnPresentation ? streams?.ownVideo : undefined}
      />
      <video
        className={buildClassName(
          styles.secondVideo,
          !isHidingVideo && hasOwnVideo && styles.visible,
          hasOwnVideo && isFullscreen && styles.fullscreen,
        )}
        muted
        autoPlay
        playsInline
        srcObject={hasOwnVideo ? streams?.ownVideo : undefined}
      />
      <div className={styles.header}>
        {IS_REQUEST_FULLSCREEN_SUPPORTED && (
          <Button
            round
            size="smaller"
            color="translucent"
            iconName={isFullscreen ? 'smallscreen' : 'fullscreen'}
            onClick={handleToggleFullscreen}
            ariaLabel={lang(isFullscreen ? 'AccExitFullscreen' : 'AccSwitchToFullscreen')}
          />
        )}

        <Button
          round
          size="smaller"
          color="translucent"
          ariaLabel={lang('Close')}
          iconName="close"
          onClick={handleClose}
          className={styles.closeButton}
        />
      </div>
      <div
        className={buildClassName(styles.emojisBackdrop, isEmojiOpen && styles.open)}
        onClick={!isEmojiOpen ? openEmoji : closeEmoji}
      >
        <div className={buildClassName(styles.emojis, isEmojiOpen && styles.open)}>
          {phoneCall?.isConnected && phoneCall?.emojis && renderText(phoneCall.emojis, ['emoji'])}
        </div>
        <div className={buildClassName(styles.emojiTooltip, isEmojiOpen && styles.open)}>
          {lang('CallEmojiKeyTooltip', { user: user?.firstName })}
        </div>
      </div>
      <div className={styles.userInfo}>
        <h1>{user?.firstName}</h1>
        <span className={styles.status}>{callStatus || formatMediaDuration(timeElapsed || 0)}</span>
      </div>
      <div className={styles.buttons}>
        <PhoneCallButton
          onClick={handleToggleAudio}
          icon="microphone"
          isDisabled={!isActive}
          isActive={hasOwnAudio}
          label={lang(hasOwnAudio ? 'CallMuteAudio' : 'CallUnmuteAudio')}
        />
        <PhoneCallButton
          onClick={handleToggleVideo}
          icon="video"
          isDisabled={!isActive}
          isActive={hasOwnVideo}
          label={lang(hasOwnVideo ? 'CallStopVideo' : 'CallStartVideo')}
        />
        {hasOwnVideo && (IS_ANDROID || IS_IOS) && (
          <PhoneCallButton
            onClick={handleFlipCamera}
            customIcon={(
              <AnimatedIcon
                tgsUrl={LOCAL_TGS_URLS.CameraFlip}
                playSegment={!isFlipping ? [0, 1] : [0, 10]}
                size={32}
              />
            )}
            isDisabled={!isActive}
            label={lang('VoipFlip')}
          />
        )}
        {IS_SCREENSHARE_SUPPORTED && (
          <PhoneCallButton
            onClick={handleTogglePresentation}
            icon="share-screen"
            isDisabled={!isActive}
            isActive={hasOwnPresentation}
            label={lang('CallScreencast')}
          />
        )}
        {isIncomingRequested && (
          <PhoneCallButton
            onClick={requestMasterAndAcceptCall}
            icon="phone-discard"
            isDisabled={isDiscarded}
            label={lang('CallAccept')}
            className={styles.accept}
            iconClassName={styles.acceptIcon}
          />
        )}
        <PhoneCallButton
          onClick={handleHangUp}
          icon="phone-discard"
          isDisabled={isDiscarded}
          label={lang(isIncomingRequested ? 'CallDecline' : 'CallEndCall')}
          className={styles.leave}
        />
      </div>
    </Modal>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    const { phoneCall, currentUserId } = global;
    const { isCallPanelVisible, isMasterTab } = selectTabState(global);
    const user = selectPhoneCallUser(global);

    return {
      isCallPanelVisible: Boolean(isCallPanelVisible),
      user,
      isOutgoing: phoneCall?.adminId === currentUserId,
      phoneCall: isMasterTab ? phoneCall : undefined,
    };
  },
)(PhoneCall));
