export type P2pVideoSource = 'none' | 'camera' | 'screen';

type FacingMode = 'user' | 'environment';

// Match tgcalls `InstanceV2CompatImpl` and `ScreencastSendParameters`
const AUDIO_MAX_BITRATE = 32 * 1024;
const CAMERA_MAX_BITRATE = 1200 * 1024;
const SCREEN_MAX_BITRATE = 2000000;
const SCREEN_MAX_FRAMERATE = 60;
const PREFERRED_VIDEO_CODECS = ['video/h264', 'video/vp8'];
// Native clients built before their WebRTC M159 update drop the parameter sets of every H.265 key frame
// that a browser sends and keep asking for a new one, so H.265 is never sent
const UNSENT_VIDEO_CODEC = 'video/h265';
// Firefox lists H.264 even when its OpenH264 encoder is not installed, and then sends no frames at all
const FIREFOX_PREFERRED_VIDEO_CODECS = ['video/vp8', 'video/h264'];

export class MediaController {
  private audioTransceiver?: RTCRtpTransceiver;

  private videoTransceiver?: RTCRtpTransceiver;

  private audioTrack?: MediaStreamTrack;

  private videoTrack?: MediaStreamTrack;

  private videoStream?: MediaStream;

  private isMuted = false;

  private videoSource: P2pVideoSource = 'none';

  private facingMode: FacingMode = 'user';

  private videoRequestId = 0;

  private isDestroyed = false;

  constructor(
    private connection: RTCPeerConnection,
    private onVideoEnded: NoneToVoidFunction,
    private onAudioEnded: NoneToVoidFunction,
  ) {}

  destroy() {
    this.isDestroyed = true;
    this.audioTrack?.stop();
    this.stopVideoTrack();
  }

  getIsMuted() {
    return this.isMuted || !this.audioTrack;
  }

  getVideoSource() {
    return this.videoSource;
  }

  getVideoStream() {
    return this.videoStream;
  }

  hasVideoRequest() {
    return this.videoRequestId > 0;
  }

  hasUnassociatedTransceiver() {
    const { audioTransceiver, videoTransceiver } = this;
    return Boolean(
      (audioTransceiver && !audioTransceiver.mid)
      || (videoTransceiver && !videoTransceiver.mid && videoTransceiver.direction !== 'inactive'),
    );
  }

  async startAudio() {
    const track = await this.captureMicrophone();
    if (this.isDestroyed) {
      track?.stop();
      return;
    }

    this.audioTrack = track;
    track?.addEventListener('ended', this.handleAudioEnded);
    this.audioTransceiver = this.connection.addTransceiver(track ?? 'audio', { direction: 'sendonly' });
  }

  // Returns `true` when the microphone became available only now and has to be offered.
  // The first capture is left to `startAudio`: a second one made meanwhile would stay open.
  async setMuted(isMuted: boolean) {
    this.isMuted = isMuted;

    let hasNewTrack = false;
    if (!isMuted && !this.audioTrack && this.audioTransceiver) {
      const track = await this.captureMicrophone();
      if (this.isDestroyed || !track || this.audioTrack) {
        track?.stop();
        return false;
      }

      this.audioTrack = track;
      track.addEventListener('ended', this.handleAudioEnded);
      await this.audioTransceiver?.sender.replaceTrack(track);
      if (this.isDestroyed) return false;
      hasNewTrack = true;
    }

    this.reapplySendParameters();
    return hasNewTrack;
  }

  // Returns `true` when the change needs a new offer
  async setVideoSource(source: P2pVideoSource) {
    const requestId = ++this.videoRequestId;
    if (source === this.videoSource) return false;

    if (source === 'none') {
      this.videoSource = 'none';
      this.stopVideoTrack();
      // eslint-disable-next-line no-null/no-null
      await this.videoTransceiver?.sender.replaceTrack(null);
      if (this.isDestroyed) return false;
      if (this.videoTransceiver) this.videoTransceiver.direction = 'inactive';
      this.reapplySendParameters();
      return true;
    }

    const track = await this.captureVideo(source, this.facingMode);
    if (this.isDestroyed || requestId !== this.videoRequestId) {
      track.stop();
      return false;
    }

    const wasSending = this.videoSource !== 'none';
    this.setVideoTrack(track);
    this.videoSource = source;

    if (this.videoTransceiver) {
      await this.videoTransceiver.sender.replaceTrack(track);
      if (this.isDestroyed) return false;
      this.videoTransceiver.direction = 'sendonly';
    } else {
      this.videoTransceiver = this.connection.addTransceiver(track, { direction: 'sendonly' });
      preferVideoCodecs(this.videoTransceiver);
    }
    this.reapplySendParameters();
    return !wasSending;
  }

  async switchCamera() {
    if (this.videoSource !== 'camera') return;

    const requestId = ++this.videoRequestId;
    const facingMode = this.facingMode === 'user' ? 'environment' : 'user';
    const track = await this.captureVideo('camera', facingMode);
    if (this.isDestroyed || requestId !== this.videoRequestId) {
      track.stop();
      return;
    }

    this.facingMode = facingMode;
    this.setVideoTrack(track);
    await this.videoTransceiver?.sender.replaceTrack(track);
  }

  // A rollback resets sender encodings, and `track.enabled` alone keeps sending packets of silence
  reapplySendParameters() {
    if (this.audioTrack) {
      this.audioTrack.enabled = !this.isMuted;
    }
    applyEncoding(this.audioTransceiver, { active: !this.getIsMuted(), maxBitrate: AUDIO_MAX_BITRATE });

    const isScreen = this.videoSource === 'screen';
    applyEncoding(this.videoTransceiver, {
      active: this.videoSource !== 'none',
      maxBitrate: isScreen ? SCREEN_MAX_BITRATE : CAMERA_MAX_BITRATE,
      maxFramerate: isScreen ? SCREEN_MAX_FRAMERATE : undefined,
    });
  }

  private handleAudioEnded = () => {
    if (this.isDestroyed) return;

    this.audioTrack = undefined;
    this.onAudioEnded();
  };

  private handleVideoEnded = () => {
    if (!this.isDestroyed) this.onVideoEnded();
  };

  private setVideoTrack(track: MediaStreamTrack) {
    this.stopVideoTrack();
    this.videoTrack = track;
    this.videoStream = new MediaStream([track]);
    track.addEventListener('ended', this.handleVideoEnded);
  }

  private stopVideoTrack() {
    this.videoTrack?.removeEventListener('ended', this.handleVideoEnded);
    this.videoTrack?.stop();
    this.videoTrack = undefined;
    this.videoStream = undefined;
  }

  private async captureMicrophone() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      return stream.getAudioTracks()[0];
    } catch {
      return undefined;
    }
  }

  private async captureVideo(source: Exclude<P2pVideoSource, 'none'>, facingMode: FacingMode) {
    const stream = source === 'screen'
      ? await navigator.mediaDevices.getDisplayMedia({ video: true })
      : await navigator.mediaDevices.getUserMedia({ video: { facingMode } });

    stream.getAudioTracks().forEach((track) => track.stop());
    return stream.getVideoTracks()[0];
  }
}

// Safari stops decoding the H.265 stream of a native client after its first frames
export function getIsVideoCodecReceivable(name: string) {
  const { userAgent } = navigator;
  const isWebKit = userAgent.includes('AppleWebKit') && !/Chrom(e|ium)\//.test(userAgent);
  return !isWebKit || name.toUpperCase() !== 'H265';
}

function applyEncoding(transceiver: RTCRtpTransceiver | undefined, encoding: RTCRtpEncodingParameters) {
  if (!transceiver) return;

  // Chromium and WebKit accept only the parameters returned by the latest `getParameters`
  const parameters = transceiver.sender.getParameters();
  if (!parameters.encodings?.length) return;

  Object.assign(parameters.encodings[0], encoding);
  transceiver.sender.setParameters(parameters).catch(() => undefined);
}

function preferVideoCodecs(transceiver: RTCRtpTransceiver) {
  const receivable = RTCRtpReceiver.getCapabilities?.('video')?.codecs;
  const sendable = RTCRtpSender.getCapabilities?.('video')?.codecs;
  if (!receivable || !sendable || !('setCodecPreferences' in transceiver)) return;

  const preferred = navigator.userAgent.includes('Firefox') ? FIREFOX_PREFERRED_VIDEO_CODECS : PREFERRED_VIDEO_CODECS;
  const getRank = ({ mimeType }: { mimeType: string }) => {
    const rank = preferred.indexOf(mimeType.toLowerCase());
    return rank === -1 ? preferred.length : rank;
  };
  const isSendable = (codec: { mimeType: string; sdpFmtpLine?: string }) => {
    return sendable.some(({ mimeType, sdpFmtpLine }) => {
      return mimeType === codec.mimeType && sdpFmtpLine === codec.sdpFmtpLine;
    });
  };

  const codecs = receivable.filter((codec) => codec.mimeType.toLowerCase() !== UNSENT_VIDEO_CODEC && isSendable(codec));
  // `sort` is stable, so codecs of one rank and the helper formats behind them keep the browser order
  transceiver.setCodecPreferences([...codecs].sort((a, b) => getRank(a) - getRank(b)));
}
