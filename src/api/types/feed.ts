import type { ApiChat, ApiPeer } from './chats';
import type { ApiMessage } from './messages';

export interface ApiFeedPosition {
  date: number;
  chatId: string;
  messageId: number;
}

export type ApiFeedItemMessages = {
  type: 'messages';
  messages: ApiMessage[];
};

export type ApiFeedItemInterestCategories = {
  type: 'interestCategories';
};

export type ApiFeedItem = ApiFeedItemMessages | ApiFeedItemInterestCategories;

export type ApiFeedRecommendation = {
  id?: string;
  rank: number;
};

export type ApiFeedRecommendationRole = 'preview' | 'opened' | 'neighbour' | 'card' | 'cut' | 'whole';

export type ApiFeedAttribution = {
  recommendation?: ApiFeedRecommendation;
  role: ApiFeedRecommendationRole;
};

export type ApiFeedSurface = 'channel' | 'discussion' | 'feed' | 'added' | 'channel_rec' | 'search' | 'chat' | 'bot'
  | 'group' | 'saved' | 'chat_list';

export type ApiFeedEventAction = 'forward' | 'open_link' | 'open_media' | 'open_iv' | 'open_channel' | 'open_post'
  | 'list_view' | 'hide_channel';

export type ApiFeedEventVia = {
  peer: ApiPeer;
  messageId: number;
};

export type ApiFeedEvent = {
  chat: ApiChat;
  messageId: number;
  action: ApiFeedEventAction;
  kind?: string;
  surface: ApiFeedSurface;
  attribution?: ApiFeedAttribution;
  durationMs?: number;
  eventTime: number;
  via?: ApiFeedEventVia;
};

export interface ApiInterestCategory {
  id: number;
  title: string;
  emoji?: string;
  emojiDocumentId?: string;
}

export interface ApiFeedSettings {
  // Archived channels are in Added unless excluded
  shouldExcludeArchive?: boolean;
  isAddedOpen?: boolean;
  isExpandedView?: boolean;
  // Empty means every channel
  filterIds: number[];
  forYouTranslateToLang?: string;
  forYouDoNotTranslateLangs?: string[];
}

export interface ApiFeedSourcesSettings {
  shouldExcludeArchive: boolean;
  // Omitted to keep the saved folders
  filterIds?: number[];
}
