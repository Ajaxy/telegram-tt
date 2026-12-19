type SdpDirection = 'sendrecv' | 'sendonly' | 'recvonly' | 'inactive';

type SdpFingerprint = {
  hash: string;
  value: string;
};

type SdpFeedback = {
  type: string;
  subtype: string;
};

export type SdpCodec = {
  id: number;
  name: string;
  clockRate: number;
  channels?: number;
  parameters: Record<string, string>;
  feedback: SdpFeedback[];
};

export type SdpExtension = {
  id: number;
  uri: string;
  // Set when the extension is used in one direction only, like `a=extmap:2/recvonly` in Firefox
  direction?: SdpDirection;
};

type SdpSsrcGroup = {
  semantics: string;
  ssrcs: number[];
};

export type SdpMedia = {
  kind: 'audio' | 'video' | 'application';
  mid: string;
  protocol: string;
  isRejected: boolean;
  direction: SdpDirection;
  iceUfrag?: string;
  icePwd?: string;
  fingerprint?: SdpFingerprint;
  setup?: string;
  codecs: SdpCodec[];
  extensions: SdpExtension[];
  ssrcs: number[];
  ssrcGroups: SdpSsrcGroup[];
  sctpPort?: number;
  maxMessageSize?: number;
};

export type SdpSession = {
  version: number;
  iceOptions: string[];
  bundleMids: string[];
  media: SdpMedia[];
};

const LINE_BREAK = '\r\n';
const ACTIVE_PORT = 9;
const REJECTED_PORT = 0;
const DATA_CHANNEL_FORMAT = 'webrtc-datachannel';
const DIRECTIONS: SdpDirection[] = ['sendrecv', 'sendonly', 'recvonly', 'inactive'];
const MEDIA_KINDS: SdpMedia['kind'][] = ['audio', 'video', 'application'];
// The parameter of codecs like `telephone-event`, which is a bare value without a name
const BARE_PARAMETER_KEY = '';

export function parseSdp(sdp: string): SdpSession {
  const lines = sdp.split(/\r?\n/).filter(Boolean);
  const firstMediaIndex = lines.findIndex((line) => line.startsWith('m='));
  const sessionLines = firstMediaIndex === -1 ? lines : lines.slice(0, firstMediaIndex);
  const sessionAttributes = readAttributes(sessionLines);

  const mediaSections: string[][] = [];
  lines.slice(sessionLines.length).forEach((line) => {
    if (line.startsWith('m=')) {
      mediaSections.push([]);
    }
    mediaSections.at(-1)!.push(line);
  });

  const origin = sessionLines.find((line) => line.startsWith('o='))?.split(' ');
  const group = sessionAttributes.find(([name, value]) => name === 'group' && value.startsWith('BUNDLE'))?.[1];

  return {
    version: Number(origin?.[2]) || 0,
    iceOptions: readIceOptions([...sessionAttributes, ...readAttributes(mediaSections[0] ?? [])]),
    bundleMids: group ? group.split(' ').slice(1) : [],
    media: mediaSections.map((section) => parseMedia(section, sessionAttributes)),
  };
}

export function serializeSdp(session: SdpSession) {
  const lines = [
    'v=0',
    `o=- 0 ${session.version} IN IP4 0.0.0.0`,
    's=-',
    't=0 0',
  ];
  if (session.bundleMids.length) {
    lines.push(`a=group:BUNDLE ${session.bundleMids.join(' ')}`);
  }
  if (session.iceOptions.length) {
    lines.push(`a=ice-options:${session.iceOptions.join(' ')}`);
  }
  session.media.forEach((media) => lines.push(...serializeMedia(media)));

  if (lines.some((line) => /[\r\n]/.test(line))) {
    throw new Error('SDP line contains a line break');
  }

  return `${lines.join(LINE_BREAK)}${LINE_BREAK}`;
}

function parseMedia(lines: string[], sessionAttributes: [string, string][]): SdpMedia {
  const [kind, port, protocol, ...formats] = lines[0].slice(2).split(' ');
  const attributes = readAttributes(lines);
  const find = (name: string) => attributes.find(([attribute]) => attribute === name)?.[1];
  const findWithSession = (name: string) => {
    return find(name) ?? sessionAttributes.find(([attribute]) => attribute === name)?.[1];
  };
  const fingerprint = findWithSession('fingerprint')?.split(' ');

  const ssrcs: number[] = [];
  attributes.forEach(([name, value]) => {
    const ssrc = name === 'ssrc' ? Number(value.split(' ')[0]) : undefined;
    if (ssrc && !ssrcs.includes(ssrc)) {
      ssrcs.push(ssrc);
    }
  });

  return {
    kind: MEDIA_KINDS.find((item) => item === kind)!,
    mid: find('mid') ?? '',
    protocol,
    isRejected: Number(port) === REJECTED_PORT && !attributes.some(([name]) => name === 'bundle-only'),
    direction: DIRECTIONS.find((item) => attributes.some(([name]) => name === item)) ?? 'sendrecv',
    iceUfrag: findWithSession('ice-ufrag'),
    icePwd: findWithSession('ice-pwd'),
    fingerprint: fingerprint ? { hash: fingerprint[0], value: fingerprint[1] } : undefined,
    setup: findWithSession('setup'),
    codecs: kind === 'application' ? [] : parseCodecs(formats, attributes),
    extensions: attributes.filter(([name]) => name === 'extmap').map(([, value]): SdpExtension => {
      const [id, uri] = value.split(' ');
      const [, direction] = id.split('/');
      return {
        id: parseInt(id, 10),
        uri,
        direction: DIRECTIONS.find((item) => item === direction),
      };
    }),
    ssrcs,
    ssrcGroups: attributes.filter(([name]) => name === 'ssrc-group').map(([, value]) => {
      const [semantics, ...ids] = value.split(' ');
      return { semantics, ssrcs: ids.map(Number) };
    }),
    sctpPort: readNumber(find('sctp-port')),
    maxMessageSize: readNumber(find('max-message-size')),
  };
}

function parseCodecs(formats: string[], attributes: [string, string][]) {
  const codecs: SdpCodec[] = [];
  formats.forEach((format) => {
    const id = Number(format);
    const prefix = `${format} `;
    const rtpmap = attributes.find(([name, value]) => name === 'rtpmap' && value.startsWith(prefix))?.[1];
    if (!rtpmap) return;

    const [name, clockRate, channels] = rtpmap.slice(prefix.length).split('/');
    const fmtp = attributes.find(([attribute, value]) => attribute === 'fmtp' && value.startsWith(prefix))?.[1];

    codecs.push({
      id,
      name,
      clockRate: Number(clockRate),
      channels: readNumber(channels),
      parameters: fmtp ? parseParameters(fmtp.slice(prefix.length)) : {},
      feedback: attributes
        .filter(([attribute, value]) => attribute === 'rtcp-fb' && value.startsWith(prefix))
        .map(([, value]) => {
          const [type, ...subtype] = value.slice(prefix.length).split(' ');
          return { type, subtype: subtype.join(' ') };
        }),
    });
  });
  return codecs;
}

function parseParameters(value: string) {
  const parameters: Record<string, string> = {};
  value.split(';').forEach((item) => {
    const trimmed = item.trim();
    if (!trimmed) return;

    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex === -1) {
      parameters[BARE_PARAMETER_KEY] = trimmed;
    } else {
      parameters[trimmed.slice(0, separatorIndex)] = trimmed.slice(separatorIndex + 1);
    }
  });
  return parameters;
}

function serializeMedia(media: SdpMedia) {
  const formats = media.kind === 'application'
    ? DATA_CHANNEL_FORMAT
    : media.codecs.map(({ id }) => id).join(' ') || '0';
  const lines = [
    `m=${media.kind} ${media.isRejected ? REJECTED_PORT : ACTIVE_PORT} ${media.protocol} ${formats}`,
    'c=IN IP4 0.0.0.0',
  ];

  if (!media.isRejected) {
    if (media.iceUfrag) lines.push(`a=ice-ufrag:${media.iceUfrag}`);
    if (media.icePwd) lines.push(`a=ice-pwd:${media.icePwd}`);
    if (media.fingerprint) lines.push(`a=fingerprint:${media.fingerprint.hash} ${media.fingerprint.value}`);
    if (media.setup) lines.push(`a=setup:${media.setup}`);
  }
  lines.push(`a=mid:${media.mid}`);

  if (media.kind === 'application') {
    if (media.sctpPort !== undefined) lines.push(`a=sctp-port:${media.sctpPort}`);
    if (media.maxMessageSize !== undefined) lines.push(`a=max-message-size:${media.maxMessageSize}`);
    return lines;
  }

  media.extensions.forEach(({ id, uri, direction }) => {
    lines.push(`a=extmap:${id}${direction ? `/${direction}` : ''} ${uri}`);
  });
  lines.push(`a=${media.direction}`, 'a=rtcp-mux');

  media.codecs.forEach((codec) => {
    const channels = codec.channels ? `/${codec.channels}` : '';
    lines.push(`a=rtpmap:${codec.id} ${codec.name}/${codec.clockRate}${channels}`);
    codec.feedback.forEach(({ type, subtype }) => {
      lines.push(`a=rtcp-fb:${codec.id} ${type}${subtype ? ` ${subtype}` : ''}`);
    });

    const parameters = Object.entries(codec.parameters)
      .map(([key, value]) => (key === BARE_PARAMETER_KEY ? value : `${key}=${value}`));
    if (parameters.length) {
      lines.push(`a=fmtp:${codec.id} ${parameters.join(';')}`);
    }
  });

  media.ssrcGroups.forEach(({ semantics, ssrcs }) => lines.push(`a=ssrc-group:${semantics} ${ssrcs.join(' ')}`));
  if (media.ssrcs.length) {
    lines.push(`a=msid:${media.mid} ${media.mid}`);
  }
  media.ssrcs.forEach((ssrc) => lines.push(`a=ssrc:${ssrc} cname:${media.mid}`));

  return lines;
}

function readAttributes(lines: string[]) {
  return lines.filter((line) => line.startsWith('a=')).map((line): [string, string] => {
    const separatorIndex = line.indexOf(':');
    if (separatorIndex === -1) return [line.slice(2), ''];

    return [line.slice(2, separatorIndex), line.slice(separatorIndex + 1)];
  });
}

function readIceOptions(attributes: [string, string][]) {
  return attributes.find(([name]) => name === 'ice-options')?.[1].split(' ').filter(Boolean) ?? [];
}

function readNumber(value?: string) {
  return value === undefined ? undefined : Number(value);
}
