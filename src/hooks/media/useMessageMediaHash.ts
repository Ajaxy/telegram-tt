import { useCallback } from '../../lib/teact/teact';

import type { ApiWebPage, MediaContainer, SizeTarget } from '../../api/types';
import type { GlobalState } from '../../global/types';

import { getMessageMediaHash } from '../../global/helpers/messageMedia';
import { selectWebPage } from '../../global/selectors';
import useSelector from '../data/useSelector';

export default function useMessageMediaHash(message: MediaContainer | undefined, target: SizeTarget) {
  const webPageId = message?.content.webPage?.id;
  const selectMessageWebPage = useCallback((global: GlobalState) => selectWebPage(global, webPageId!), [webPageId]);
  const webPage = useSelector(webPageId ? selectMessageWebPage : selectNoWebPage);

  if (!message) return undefined;

  return getMessageMediaHash(message, { webPage }, target);
}

function selectNoWebPage(): ApiWebPage | undefined {
  return undefined;
}
