import { useEffect, useRef } from '@teact';
import { getActions } from '../../../../global';

import type { ThreadId } from '../../../../types';
import type { Signal } from '../../../../util/signals';
import {
  type ApiFormattedText,
  type ApiInputRichMessage,
  type ApiMessageEntityTextUrl,
  ApiMessageEntityTypes,
} from '../../../../api/types';

import { RE_LINK_TEMPLATE } from '../../../../config';
import { getRichInputAsFormatted } from '../../../ui/textInput/richText';

import { useDebouncedResolver } from '../../../../hooks/useAsyncResolvers';
import useDerivedSignal from '../../../../hooks/useDerivedSignal';
import useSyncEffect from '../../../../hooks/useSyncEffect';

const DEBOUNCE_MS = 300;
const RE_LINK = new RegExp(`${RE_LINK_TEMPLATE}\\S*`, 'i');
const RE_TRAILING_PUNCTUATION = /[.,!?;:]+$/;

export function getLinkPreviewUrl(formattedText: ApiFormattedText) {
  const linkEntity = formattedText.entities?.find((entity): entity is ApiMessageEntityTextUrl => (
    entity.type === ApiMessageEntityTypes.TextUrl
  ));

  return linkEntity?.url || formattedText.text.match(RE_LINK)?.[0].replace(RE_TRAILING_PUNCTUATION, '');
}

export default function useLoadLinkPreview({
  getRichMessage,
  chatId,
  threadId,
}: {
  chatId: string;
  threadId: ThreadId;
  getRichMessage: Signal<ApiInputRichMessage>;
}) {
  const {
    loadWebPagePreview,
    clearWebPagePreview,
    toggleMessageWebPage,
  } = getActions();

  const formattedTextWithLinkRef = useRef<ApiFormattedText>();

  const detectLinkDebounced = useDebouncedResolver(() => {
    const formattedText = getRichInputAsFormatted(getRichMessage()) || { text: '' };

    formattedTextWithLinkRef.current = formattedText;

    return getLinkPreviewUrl(formattedText);
  }, [getRichMessage], DEBOUNCE_MS, true);

  const getLink = useDerivedSignal(detectLinkDebounced, [detectLinkDebounced, getRichMessage], true);

  useEffect(() => {
    const link = getLink();
    const formattedText = formattedTextWithLinkRef.current;

    if (link) {
      loadWebPagePreview({ chatId, threadId, text: formattedText! });
    } else {
      clearWebPagePreview({ chatId, threadId });
      toggleMessageWebPage({ chatId, threadId });
    }
  }, [getLink, chatId, threadId]);

  useSyncEffect(() => {
    clearWebPagePreview({ chatId, threadId });
    toggleMessageWebPage({ chatId, threadId });
  }, [chatId, clearWebPagePreview, threadId, toggleMessageWebPage]);
}
