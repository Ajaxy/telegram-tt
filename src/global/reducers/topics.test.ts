import { describe, expect, it, vi } from 'vitest';

import type { GlobalState } from '../types';

import { deleteBotTopicsByMessageIds } from './topics';

vi.mock('./threads', () => ({}));
vi.mock('../selectors', () => ({
  selectChat: (global: GlobalState, chatId: string) => global.chats.byId[chatId],
  selectTopicsInfo: (global: GlobalState, chatId: string) => global.chats.topicsInfoById[chatId],
  selectTopic: (global: GlobalState, chatId: string, id: number) => global.chats.topicsInfoById[chatId]?.topicsById[id],
}));

function buildState() {
  const topics = { topicsById: { 1: { id: 1 }, 42: { id: 42 }, 43: { id: 43 } }, listedTopicIds: [1, 42, 43] };

  return {
    chats: {
      byId: { 123: { isBotForum: true }, '-100123': { isForum: true } },
      topicsInfoById: { 123: topics, '-100123': topics },
    },
  } as unknown as GlobalState;
}

describe('deleteBotTopicsByMessageIds', () => {
  it('removes a private topic without a cached root message and keeps the channel topic with the same ID', () => {
    const global = buildState();
    const updated = deleteBotTopicsByMessageIds(global, [42, 42]);

    expect(updated.chats.topicsInfoById['123'].listedTopicIds).toEqual([1, 43]);
    expect(updated.chats.topicsInfoById['123'].topicsById[42]).toBeUndefined();
    expect(updated.chats.topicsInfoById['-100123']).toBe(global.chats.topicsInfoById['-100123']);
    expect(deleteBotTopicsByMessageIds(updated, [42])).toBe(updated);
  });

  it('ignores General and ordinary messages', () => {
    const global = buildState();
    expect(deleteBotTopicsByMessageIds(global, [1, 44])).toBe(global);
  });
});
