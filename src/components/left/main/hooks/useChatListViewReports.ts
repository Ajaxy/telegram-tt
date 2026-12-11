import type { ElementRef } from '../../../../lib/teact/teact';
import { useEffect, useRef } from '../../../../lib/teact/teact';
import { getActions, getGlobal } from '../../../../global';

import { MAIN_THREAD_ID } from '../../../../api/types';

import { CHAT_HEIGHT_PX } from '../../../../config';
import { isChatChannel } from '../../../../global/helpers';
import { selectChat, selectChatLastMessageId } from '../../../../global/selectors';
import { selectThreadReadState } from '../../../../global/selectors/threads';
import { getServerTime } from '../../../../util/serverTime';

import useLastCallback from '../../../../hooks/useLastCallback';

type Standstill = {
  rows: { chatId: string; messageId: number }[];
  key: string;
  startedAt: number;
  eventTime: number;
};

const MIN_STANDSTILL = 2000;
const SCROLL_END_DELAY = 150;

const reportedKeys = new Set<string>();

// shortcut: the rows are checked on scroll, list and tab changes only, a post arriving in a still row waits for them
export default function useChatListViewReports({
  containerRef, orderedIds, rowsOffset, isDisabled,
}: {
  containerRef: ElementRef<HTMLDivElement>;
  orderedIds?: string[];
  rowsOffset: number;
  isDisabled?: boolean;
}) {
  const { reportFeedListView } = getActions();
  const standstillRef = useRef<Standstill>();

  const endStandstill = useLastCallback(() => {
    const standstill = standstillRef.current;
    standstillRef.current = undefined;
    if (!standstill) return;

    const durationMs = Date.now() - standstill.startedAt;
    if (durationMs < MIN_STANDSTILL) return;

    standstill.rows.forEach(({ chatId, messageId }) => {
      const key = `${chatId}_${messageId}`;
      if (reportedKeys.has(key)) return;

      reportedKeys.add(key);
      reportFeedListView({
        chatId, messageId, durationMs, eventTime: standstill.eventTime,
      });
    });
  });

  const startStandstill = useLastCallback(() => {
    const container = containerRef.current;
    const rows = container && orderedIds && !isDisabled && !document.hidden
      ? getViewedRows(container, orderedIds, rowsOffset) : [];
    const key = rows.map(({ chatId, messageId }) => `${chatId}_${messageId}`).join();
    if (standstillRef.current?.key === key) return;

    endStandstill();
    if (rows.length) {
      standstillRef.current = {
        rows, key, startedAt: Date.now(), eventTime: getServerTime(),
      };
    }
  });

  useEffect(() => {
    startStandstill();
  }, [orderedIds, rowsOffset, isDisabled]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let timeout: number | undefined;
    const handleScroll = () => {
      endStandstill();
      window.clearTimeout(timeout);
      timeout = window.setTimeout(startStandstill, SCROLL_END_DELAY);
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('visibilitychange', startStandstill);

    return () => {
      window.clearTimeout(timeout);
      container.removeEventListener('scroll', handleScroll);
      document.removeEventListener('visibilitychange', startStandstill);
      endStandstill();
    };
  }, [containerRef]);
}

function getViewedRows(container: HTMLElement, orderedIds: string[], rowsOffset: number) {
  const global = getGlobal();
  const { scrollTop, clientHeight } = container;
  const first = Math.max(Math.ceil((scrollTop - rowsOffset) / CHAT_HEIGHT_PX), 0);
  const last = Math.floor((scrollTop + clientHeight - rowsOffset) / CHAT_HEIGHT_PX) - 1;

  return orderedIds.slice(first, last + 1).map((chatId) => {
    const chat = selectChat(global, chatId);
    const messageId = selectChatLastMessageId(global, chatId);
    const isUnread = Boolean(selectThreadReadState(global, chatId, MAIN_THREAD_ID)?.unreadCount);

    return chat && isChatChannel(chat) && messageId && isUnread ? { chatId, messageId } : undefined;
  }).filter(Boolean);
}
