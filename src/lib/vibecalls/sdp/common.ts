export type SdpSection = {
  kind: string;
  lines: string[];
  mid?: string;
};

type SdpSummarySection = {
  kind: string;
  mid?: string;
  port: number;
  direction?: string;
  payloads: string[];
  ssrcs: number[];
};

export function parseSdpSections(sdp: string) {
  return sdp
    .split(/\r?\nm=/)
    .map((section, index) => index === 0 ? section : `m=${section}`)
    .map((section): SdpSection => {
      const lines = section.split(/\r?\n/).filter(Boolean);
      const kind = lines[0]?.match(/^m=([^\s]+)/)?.[1] || 'session';
      const mid = lines.find((line) => line.startsWith('a=mid:'))?.slice('a=mid:'.length);
      return { kind, lines, mid };
    });
}

export function findSdpLineValue(sections: SdpSection[], prefix: string, section?: SdpSection) {
  if (section) {
    const sectionLine = section.lines.find((line) => line.startsWith(prefix));
    if (sectionLine) {
      return sectionLine.slice(prefix.length);
    }

    for (const item of sections) {
      if (item.kind !== 'session') {
        continue;
      }

      const sessionLine = item.lines.find((line) => line.startsWith(prefix));
      if (sessionLine) {
        return sessionLine.slice(prefix.length);
      }
    }

    return undefined;
  }

  for (const item of sections) {
    const value = item.lines.find((line) => line.startsWith(prefix))?.slice(prefix.length);
    if (value) {
      return value;
    }
  }

  return undefined;
}

function getSdpDirection(section: SdpSection) {
  return section.lines.find((line) => {
    return line === 'a=sendrecv' || line === 'a=sendonly' || line === 'a=recvonly' || line === 'a=inactive';
  })?.slice(2);
}

function getSdpPort(section: SdpSection) {
  return Number(section.lines[0]?.split(' ')[1] || 0);
}

function parseSsrcs(section: SdpSection, shouldIncludeGroups = false) {
  const values = new Set<number>();

  section.lines.forEach((line) => {
    if (shouldIncludeGroups && line.startsWith('a=ssrc-group:')) {
      line.match(/\d+/g)?.forEach((value) => {
        values.add(Number(value));
      });
      return;
    }

    const match = line.match(/^a=ssrc:(\d+)/);
    if (!match?.[1]) {
      return;
    }

    values.add(Number(match[1]));
  });

  return Array.from(values);
}

export function summarizeSdp(sdp: string, shouldIncludeSsrcGroups = false) {
  return parseSdpSections(sdp).filter((section) => section.kind !== 'session').map((section): SdpSummarySection => {
    const mLine = section.lines[0] || '';
    const parts = mLine.split(' ');

    return {
      kind: section.kind,
      mid: section.mid,
      port: getSdpPort(section),
      direction: getSdpDirection(section),
      payloads: parts.slice(3),
      ssrcs: parseSsrcs(section, shouldIncludeSsrcGroups),
    };
  });
}
