import type { ApiSession } from '../../../../api/types';

export function getSessionAppInfo(session: ApiSession) {
  return `${session.appName} ${session.appVersion}, ${session.platform} ${session.systemVersion}`;
}

export function getSessionLocation(session: ApiSession) {
  return [session.region, session.country].filter(Boolean).join(', ');
}
