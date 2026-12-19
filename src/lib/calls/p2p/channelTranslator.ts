import type {
  SdpCodec, SdpExtension, SdpMedia, SdpSession,
} from '../sdp/sdpModel';
import type { InitialSetupMessage, P2pMediaContent, P2pPayloadType } from './messages';

import { unique } from '../../../util/iteratees';

type RemoteChannel = {
  content: P2pMediaContent;
  isOffered: boolean;
};

type SentSetup = {
  ufrag: string;
  pwd: string;
  fingerprint: string;
};

const RTP_PROTOCOL = 'UDP/TLS/RTP/SAVPF';
const SCTP_PROTOCOL = 'UDP/DTLS/SCTP';
const DATA_MID = 'd';
const REMOTE_MID_PREFIX = 'r';
const SCTP_PORT = 5000;
const SCTP_MAX_MESSAGE_SIZE = 262144;
const RENOMINATION_OPTION = 'renomination';
const REMOTE_ICE_OPTIONS = ['trickle'];
// A native peer opens a new channel each time it turns its camera or screen sharing on
const MAX_REMOTE_CHANNELS = 128;

// Mids are local to each side, so the extensions that carry them are never negotiated
const MID_SCOPED_EXTENSION_URIS = new Set([
  'urn:ietf:params:rtp-hdrext:sdes:mid',
  'urn:ietf:params:rtp-hdrext:sdes:rtp-stream-id',
  'urn:ietf:params:rtp-hdrext:sdes:repaired-rtp-stream-id',
]);

// Port of tgcalls `SignalingTranslator`
export class ChannelTranslator {
  private remoteSetup?: InitialSetupMessage;

  private lastSentSetup?: SentSetup;

  private remoteChannels = new Map<string, RemoteChannel>();

  private acceptedLocalContents = new Map<string, P2pMediaContent>();

  private stagedRemoteChannels?: Map<string, RemoteChannel>;

  private stagedAcceptedLocalContents?: Map<string, P2pMediaContent>;

  private abandonedExtensionUris = new Map<number, string>();

  private descriptionVersion = 0;

  constructor(
    private isOutgoing: boolean,
    private isCodecReceivable: (name: string) => boolean,
  ) {}

  setRemoteSetup(setup: InitialSetupMessage) {
    this.remoteSetup = setup;
  }

  // Chromium and WebKit keep the header extensions of a rolled-back offer registered for the whole call
  // and reject a description where one of those IDs means another extension (`RtpTransport` in libwebrtc).
  // Firefox numbers extensions in its own way, so its channels then go without the colliding ones.
  abandonLocalOffer(localOffer: SdpSession) {
    localOffer.media.forEach(({ extensions }) => {
      extensions.forEach(({ id, uri }) => this.abandonedExtensionUris.set(id, uri));
    });
  }

  takeInitialSetupIfChanged(local: SdpSession): InitialSetupMessage | undefined {
    const transport = local.media.find(({ isRejected, iceUfrag, icePwd }) => !isRejected && iceUfrag && icePwd);
    if (!transport?.fingerprint) return undefined;

    const { iceUfrag: ufrag, icePwd: pwd, fingerprint } = transport;
    const lastSent = this.lastSentSetup;
    if (lastSent && lastSent.ufrag === ufrag && lastSent.pwd === pwd && lastSent.fingerprint === fingerprint.value) {
      return undefined;
    }
    this.lastSentSetup = { ufrag: ufrag!, pwd: pwd!, fingerprint: fingerprint.value };

    return {
      '@type': 'InitialSetup',
      ufrag: ufrag!,
      pwd: pwd!,
      renomination: local.iceOptions.includes(RENOMINATION_OPTION),
      fingerprints: [{
        hash: fingerprint.hash,
        // The role is fixed for the whole call: a native caller applies `setup` from every message it gets
        setup: this.isOutgoing ? 'actpass' : 'passive',
        fingerprint: fingerprint.value,
      }],
    };
  }

  makeOfferContents(localOffer: SdpSession) {
    return localOffer.media
      .filter((media) => (
        isRtp(media) && !media.isRejected && !this.remoteChannels.has(media.mid)
        && isSending(media) && media.ssrcs.length
      ))
      .map((media) => buildContent(media, media.ssrcs[0].toString(), media.ssrcGroups.map(({ semantics, ssrcs }) => ({
        semantics, ssrcs: ssrcs.map(String),
      }))));
  }

  makeAnswerContents(localAnswer: SdpSession) {
    const contents: P2pMediaContent[] = [];
    localAnswer.media.forEach((media) => {
      const channel = this.remoteChannels.get(media.mid);
      if (!channel?.isOffered || media.isRejected || !isRtp(media) || !isReceiving(media)) return;

      contents.push(buildContent(media, channel.content.ssrc, channel.content.ssrcGroups));
    });
    return contents;
  }

  // The built description takes effect only with `commitRemoteDescription`: the browser may still refuse it
  commitRemoteDescription() {
    this.remoteChannels = this.stagedRemoteChannels ?? this.remoteChannels;
    this.acceptedLocalContents = this.stagedAcceptedLocalContents ?? this.acceptedLocalContents;
    this.discardRemoteDescription();
  }

  discardRemoteDescription() {
    this.stagedRemoteChannels = undefined;
    this.stagedAcceptedLocalContents = undefined;
  }

  // Returns nothing for an offer that changes the kind of a known channel or brings one channel too many:
  // a section never changes its kind, and every channel ever offered keeps its section until the call ends
  buildRemoteOffer(contents: P2pMediaContent[], currentLocal?: SdpSession) {
    const remoteChannels = new Map<string, RemoteChannel>();
    this.remoteChannels.forEach(({ content }, mid) => remoteChannels.set(mid, { content, isOffered: false }));
    for (const content of contents) {
      const mid = getRemoteMid(content.ssrc);
      const known = remoteChannels.get(mid);
      if (known && known.content.type !== content.type) return undefined;

      const usableContent = this.withReceivableCodecs(this.withUsableExtensions(content));
      remoteChannels.set(mid, { content: usableContent, isOffered: true });
    }
    if (remoteChannels.size > MAX_REMOTE_CHANNELS) return undefined;

    this.stagedRemoteChannels = remoteChannels;

    const media: SdpMedia[] = [];
    const presentMids = new Set<string>();
    let hasApplication = false;

    currentLocal?.media.forEach((localMedia) => {
      presentMids.add(localMedia.mid);

      const channel = remoteChannels.get(localMedia.mid);
      if (localMedia.isRejected) {
        media.push(buildRejected(localMedia));
      } else if (localMedia.kind === 'application') {
        media.push(buildApplication(localMedia.mid, localMedia));
        hasApplication = true;
      } else if (channel) {
        media.push(buildRemoteChannel(localMedia.mid, channel));
      } else {
        const accepted = isSending(localMedia) ? this.acceptedLocalContents.get(getFirstSsrc(localMedia)) : undefined;
        media.push(buildLocalChannelMirror(localMedia, accepted));
      }
    });

    contents.forEach(({ ssrc }) => {
      const mid = getRemoteMid(ssrc);
      if (presentMids.has(mid)) return;

      presentMids.add(mid);
      media.push(buildRemoteChannel(mid, remoteChannels.get(mid)!));
    });

    if (!hasApplication && !presentMids.has(DATA_MID)) {
      media.push(buildApplication(DATA_MID));
    }

    return this.finishDescription(media);
  }

  buildRemoteAnswer(contents: P2pMediaContent[], localOffer: SdpSession) {
    const acceptedBySsrc = new Map(contents.map((content) => [content.ssrc, this.withUsableExtensions(content)]));
    const acceptedLocalContents = new Map(this.acceptedLocalContents);
    this.stagedAcceptedLocalContents = acceptedLocalContents;

    const media = localOffer.media.map((localMedia) => {
      const channel = this.remoteChannels.get(localMedia.mid);
      if (localMedia.isRejected) return buildRejected(localMedia);
      if (localMedia.kind === 'application') return buildApplication(localMedia.mid, localMedia);
      if (channel) return withOfferedExtensions(buildRemoteChannel(localMedia.mid, channel), localMedia);

      const ssrc = getFirstSsrc(localMedia);
      const accepted = isSending(localMedia) ? acceptedBySsrc.get(ssrc) : undefined;
      if (accepted) {
        acceptedLocalContents.set(ssrc, accepted);
      } else {
        acceptedLocalContents.delete(ssrc);
      }
      return withOfferedExtensions(buildLocalChannelMirror(localMedia, accepted), localMedia);
    });

    return this.finishDescription(media);
  }

  // The peer sends with a codec of its own choice among those the answer keeps, so an unusable one is not answered
  private withReceivableCodecs(content: P2pMediaContent): P2pMediaContent {
    const droppedIds = new Set<number>();
    content.payloadTypes.forEach(({ id, name }) => {
      if (!this.isCodecReceivable(name)) droppedIds.add(id);
    });
    if (!droppedIds.size) return content;

    return {
      ...content,
      payloadTypes: content.payloadTypes.filter(({ id, parameters }) => {
        return !droppedIds.has(id) && !droppedIds.has(Number(parameters?.apt));
      }),
    };
  }

  private withUsableExtensions(content: P2pMediaContent): P2pMediaContent {
    return {
      ...content,
      rtpExtensions: filterExtensions(content.rtpExtensions).filter(({ id, uri }) => {
        const abandonedUri = this.abandonedExtensionUris.get(id);
        return !abandonedUri || abandonedUri === uri;
      }),
    };
  }

  private finishDescription(media: SdpMedia[]): SdpSession {
    const { ufrag, pwd, fingerprints: [fingerprint] } = this.remoteSetup!;

    return {
      version: ++this.descriptionVersion,
      iceOptions: REMOTE_ICE_OPTIONS,
      bundleMids: media.filter(({ isRejected }) => !isRejected).map(({ mid }) => mid),
      media: media.map((section) => (section.isRejected ? section : {
        ...section,
        iceUfrag: ufrag,
        icePwd: pwd,
        fingerprint: { hash: fingerprint.hash, value: fingerprint.fingerprint },
        // Pinned by role in every description, so the DTLS roles hold whichever side offers
        setup: this.isOutgoing ? 'passive' : 'active',
      })),
    };
  }
}

function buildContent(media: SdpMedia, ssrc: string, ssrcGroups: P2pMediaContent['ssrcGroups']): P2pMediaContent {
  return {
    type: media.kind === 'audio' ? 'audio' : 'video',
    ssrc,
    ssrcGroups: ssrcGroups?.length ? ssrcGroups : undefined,
    payloadTypes: media.codecs.map((codec): P2pPayloadType => ({
      id: codec.id,
      name: codec.name,
      clockrate: codec.clockRate,
      channels: codec.channels ?? 0,
      parameters: codec.parameters,
      feedbackTypes: codec.feedback,
    })),
    rtpExtensions: filterExtensions(media.extensions)
      .filter(({ direction }) => !direction || direction === 'sendrecv' || direction === media.direction)
      .map(({ id, uri }) => ({ id, uri })),
  };
}

function buildRemoteChannel(mid: string, { content, isOffered }: RemoteChannel): SdpMedia {
  const groups = content.ssrcGroups ?? [];
  const ssrcs = [content.ssrc, ...groups.flatMap((group) => group.ssrcs)].map(Number);

  return {
    kind: content.type,
    mid,
    protocol: RTP_PROTOCOL,
    isRejected: false,
    direction: isOffered ? 'sendonly' : 'inactive',
    codecs: buildCodecs(content),
    extensions: filterExtensions(content.rtpExtensions),
    ssrcs: isOffered ? unique(ssrcs) : [],
    ssrcGroups: isOffered ? groups.map(({ semantics, ssrcs: groupSsrcs }) => ({
      semantics, ssrcs: groupSsrcs.map(Number),
    })) : [],
  };
}

// The peer receives this stream and sends none here, so the section carries no ssrc
function buildLocalChannelMirror(localMedia: SdpMedia, accepted?: P2pMediaContent): SdpMedia {
  return {
    kind: localMedia.kind,
    mid: localMedia.mid,
    protocol: RTP_PROTOCOL,
    isRejected: false,
    direction: accepted ? 'recvonly' : 'inactive',
    codecs: accepted ? buildCodecs(accepted) : localMedia.codecs,
    extensions: filterExtensions(accepted ? accepted.rtpExtensions : localMedia.extensions),
    ssrcs: [],
    ssrcGroups: [],
  };
}

// Firefox rejects an answer that lists an extension its offer did not have
function withOfferedExtensions(media: SdpMedia, localOffer: SdpMedia): SdpMedia {
  const offeredUris = new Set(localOffer.extensions.map(({ uri }) => uri));
  return { ...media, extensions: media.extensions.filter(({ uri }) => offeredUris.has(uri)) };
}

function buildApplication(mid: string, localMedia?: SdpMedia): SdpMedia {
  return {
    kind: 'application',
    mid,
    protocol: SCTP_PROTOCOL,
    isRejected: false,
    direction: 'sendrecv',
    codecs: [],
    extensions: [],
    ssrcs: [],
    ssrcGroups: [],
    sctpPort: localMedia?.sctpPort ?? SCTP_PORT,
    maxMessageSize: localMedia?.maxMessageSize ?? SCTP_MAX_MESSAGE_SIZE,
  };
}

function buildRejected(localMedia: SdpMedia): SdpMedia {
  return {
    kind: localMedia.kind,
    mid: localMedia.mid,
    protocol: localMedia.protocol,
    isRejected: true,
    direction: 'inactive',
    codecs: localMedia.codecs,
    extensions: [],
    ssrcs: [],
    ssrcGroups: [],
  };
}

function buildCodecs({ type, payloadTypes }: P2pMediaContent) {
  return payloadTypes.map((payloadType): SdpCodec => ({
    id: payloadType.id,
    name: payloadType.name,
    clockRate: payloadType.clockrate,
    channels: type === 'audio' && payloadType.channels ? payloadType.channels : undefined,
    parameters: payloadType.parameters ?? {},
    feedback: payloadType.feedbackTypes ?? [],
  }));
}

function filterExtensions(extensions: SdpExtension[]) {
  return extensions.filter(({ uri }) => !MID_SCOPED_EXTENSION_URIS.has(uri));
}

function getRemoteMid(ssrc: string) {
  return `${REMOTE_MID_PREFIX}${ssrc}`;
}

function getFirstSsrc(media: SdpMedia) {
  return media.ssrcs.length ? media.ssrcs[0].toString() : '';
}

function isRtp(media: SdpMedia) {
  return media.kind === 'audio' || media.kind === 'video';
}

function isSending({ direction }: SdpMedia) {
  return direction === 'sendonly' || direction === 'sendrecv';
}

function isReceiving({ direction }: SdpMedia) {
  return direction === 'recvonly' || direction === 'sendrecv';
}
