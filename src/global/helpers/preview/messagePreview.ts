import type {
  ApiFormattedText,
  ApiMessage,
  ApiRichMessage,
  ApiWebPage,
  BoughtPaidMedia,
  MediaContainer,
  MediaContent,
  StatefulMediaContent,
} from '../../../api/types';
import type { RegularLangKey } from '../../../types/language';
import type { PreviewEntity, PreviewFormattedText } from '../../../types/preview';
import type { LangFn } from '../../../util/localization';
import { ApiMessageEntityTypes } from '../../../api/types';
import { PREVIEW_ICON_ENTITY_TYPE } from '../../../types/preview';

import { SERVICE_NOTIFICATIONS_USER_ID, VERIFICATION_CODES_USER_ID } from '../../../config';
import { formatFormattedDateText } from '../../../util/dates/formattedDate';
import sliceFormattedText from '../../../util/text/sliceFormattedText';
import { getDocumentHasPreview } from '../../../components/common/helpers/documentInfo';
import { getPageMediaBlockMedia } from '../../../components/iv/helpers/pageMedia';
import { getRichMessageMediaBlocks, getWebPagePhoto, getWebPageVideo } from '../messageMedia';
import { extractMessageText } from '../messages';
import { getRichMessagePreview } from './richMessagePreview';

type MessagePreviewKind = 'text' | 'rich' | 'photo' | 'video' | 'gif' | 'roundVideo' | 'selfDestructPhoto'
  | 'selfDestructVideo' | 'paidAlbum' | 'voice' | 'audio' | 'sticker' | 'document' | 'contact' | 'poll' | 'todo'
  | 'location' | 'liveLocation' | 'invoice' | 'game' | 'story' | 'giveaway' | 'giveawayResults' | 'dice' | 'widget'
  | 'unsupported';

export type PreviewMedia = {
  media: MediaContent;
  isRound?: boolean;
  hasPlay?: boolean;
  isSpoiler?: boolean;
};

export type MessagePreview = {
  text: PreviewFormattedText;
  media: PreviewMedia[];
  // The text is a media label instead of a caption
  isLabel?: boolean;
};

const MESSAGE_PREVIEW_LIMIT = 256;
const MAX_MEDIA_COUNT = 3;
const SPOILER_CHARS = ['⠺', '⠵', '⠞', '⠟'];
const LOGIN_CODE_CHAT_IDS = new Set([SERVICE_NOTIFICATIONS_USER_ID, VERIFICATION_CODES_USER_ID]);

const KEPT_ENTITY_TYPES = new Set<string>([
  ApiMessageEntityTypes.Spoiler,
  ApiMessageEntityTypes.CustomEmoji,
  ApiMessageEntityTypes.FormattedDate,
  ApiMessageEntityTypes.Italic,
  ApiMessageEntityTypes.Underline,
  PREVIEW_ICON_ENTITY_TYPE,
]);

const EMOJI_BY_KIND: Partial<Record<MessagePreviewKind, string>> = {
  photo: '🖼',
  selfDestructPhoto: '🖼',
  paidAlbum: '🖼',
  video: '📹',
  gif: '📹',
  roundVideo: '📹',
  selfDestructVideo: '📹',
  voice: '🎤',
  audio: '🎧',
  document: '📎',
  poll: '📊',
  todo: '📝',
};

const LABEL_KEY_BY_KIND = {
  photo: 'AttachPhoto',
  video: 'AttachVideo',
  gif: 'AttachGif',
  roundVideo: 'AttachVideoMessage',
  selfDestructPhoto: 'PreviewSelfDestructPhoto',
  selfDestructVideo: 'PreviewSelfDestructVideo',
  paidAlbum: 'Album',
  voice: 'AttachAudio',
  sticker: 'AttachSticker',
  contact: 'AttachContact',
  location: 'AttachLocation',
  liveLocation: 'AttachLiveLocation',
  story: 'AttachStory',
  giveaway: 'AttachGiveaway',
  giveawayResults: 'AttachGiveawayResults',
  widget: 'Widget',
  text: 'ActionUnsupported',
  rich: 'ActionUnsupported',
  unsupported: 'ActionUnsupported',
} satisfies Partial<Record<MessagePreviewKind, RegularLangKey>>;

const PINNED_LABEL_KEY_BY_KIND = {
  photo: 'ActionPinnedMediaPhoto',
  selfDestructPhoto: 'ActionPinnedMediaPhoto',
  video: 'ActionPinnedMediaVideo',
  selfDestructVideo: 'ActionPinnedMediaVideo',
  gif: 'ActionPinnedMediaGif',
  roundVideo: 'ActionPinnedMediaVideoMessage',
  paidAlbum: 'ActionPinnedMediaAlbum',
  voice: 'ActionPinnedMediaVoice',
  audio: 'ActionPinnedMediaAudio',
  sticker: 'ActionPinnedMediaSticker',
  document: 'ActionPinnedMediaFile',
  contact: 'ActionPinnedMediaContact',
  poll: 'ActionPinnedMediaPoll',
  location: 'ActionPinnedMediaLocation',
  liveLocation: 'ActionPinnedMediaLocation',
  story: 'ActionPinnedMediaStory',
  invoice: 'ActionPinnedMediaInvoice',
  giveaway: 'ActionPinnedMediaGiveaway',
  giveawayResults: 'ActionPinnedMediaGiveawayResults',
} satisfies Partial<Record<MessagePreviewKind, RegularLangKey>>;

const ALBUM_COUNT_KEY_BY_KIND = {
  photo: 'PreviewAlbumPhotos',
  video: 'PreviewAlbumVideos',
  document: 'PreviewAlbumFiles',
  audio: 'PreviewAlbumMusic',
} as const;

export function getMessagePreviewKind(message: MediaContainer): MessagePreviewKind {
  const {
    photo, video, paidMedia, voice, audio, sticker, document, contact, pollId, todo, location, invoice, game,
    storyData, giveaway, giveawayResults, dice, widget, richMessage, text, webPage, ttlSeconds,
  } = message.content;

  if (photo) return ttlSeconds ? 'selfDestructPhoto' : 'photo';
  if (video) {
    if (video.isRound) return 'roundVideo';
    if (ttlSeconds) return 'selfDestructVideo';
    return video.isGif ? 'gif' : 'video';
  }
  if (paidMedia) {
    const item = paidMedia.extendedMedia?.[0];
    if (!item) return 'unsupported';
    if (paidMedia.extendedMedia.length > 1) return 'paidAlbum';
    const isVideo = 'mediaType' in item ? Boolean(item.duration) : Boolean(item.video);
    return isVideo ? 'video' : 'photo';
  }
  if (voice) return 'voice';
  if (audio) return 'audio';
  if (sticker) return 'sticker';
  if (document) return 'document';
  if (contact) return 'contact';
  if (pollId) return 'poll';
  if (todo) return 'todo';
  if (location) return location.mediaType === 'geoLive' ? 'liveLocation' : 'location';
  if (invoice) return 'invoice';
  if (game) return 'game';
  if (storyData) return 'story';
  if (giveaway) return 'giveaway';
  if (giveawayResults) return 'giveawayResults';
  if (dice) return 'dice';
  if (widget) return 'widget';
  if (richMessage) return 'rich';
  if (text || webPage) return 'text';

  return 'unsupported';
}

export function getPinnedMediaLabel(lang: LangFn, message: ApiMessage) {
  const kind = getMessagePreviewKind(message);
  const { game, dice } = message.content;

  if (message.groupedId) return lang('ActionPinnedMediaAlbum');
  if (game) return lang('ActionPinnedMediaGame', { game: game.title });
  if (dice) return dice.emoticon;

  const key = PINNED_LABEL_KEY_BY_KIND[kind as keyof typeof PINNED_LABEL_KEY_BY_KIND];
  return key ? lang(key) : undefined;
}

export function buildMessagePreview(message: ApiMessage | MediaContainer, {
  lang,
  statefulContent,
  album,
  limit = MESSAGE_PREVIEW_LIMIT,
  thumbs,
  translatedText,
  translatedRichMessage,
}: {
  lang: LangFn;
  statefulContent?: StatefulMediaContent;
  // Sorted album items, including the message
  album?: ApiMessage[];
  limit?: number;
  // Shown thumbnails replace the emoji. Inline ones are static pictures.
  thumbs?: 'inline' | 'external';
  translatedText?: ApiFormattedText;
  translatedRichMessage?: ApiRichMessage;
}): MessagePreview {
  const kind = getMessagePreviewKind(message);
  const isAlbum = album && album.length > 1;

  const media = (isAlbum ? album.map((item) => getMessagePreviewMedia(item)) : [
    getMessagePreviewMedia(message, statefulContent),
  ]).filter((item): item is PreviewMedia => Boolean(item && (thumbs !== 'inline' || hasStaticPicture(item))))
    .slice(0, MAX_MEDIA_COUNT);

  // Translations skip the spoilers that hide login codes
  const canTranslate = !('chatId' in message) || !LOGIN_CODE_CHAT_IDS.has(message.chatId);
  const ownCaption = canTranslate && translatedRichMessage
    ? getRichMessagePreview(translatedRichMessage, { limit, lang })
    : (canTranslate && translatedText) || getCaption(message, kind, statefulContent, lang, limit);
  // A search hit keeps its own caption, which the album otherwise shares with one of its items
  const caption = isAlbum && !ownCaption?.text ? getAlbumCaption(album, lang, limit) : ownCaption;
  const content = caption?.text ? caption : getContentText(message, kind, statefulContent, lang, album);

  const emoji = !thumbs || !media.length ? getMessagePreviewEmoji(message) : undefined;

  return {
    text: sliceFormattedText(prependText(filterPreviewEntities(content), emoji ? `${emoji} ` : ''), limit),
    media,
    isLabel: !caption?.text && kind !== 'poll' && kind !== 'todo',
  };
}

export function getMessagePreviewMedia(
  message: MediaContainer, statefulContent?: StatefulMediaContent,
): PreviewMedia | undefined {
  const content = statefulContent?.story?.content || message.content;
  const {
    photo, video, document, paidMedia, richMessage, ttlSeconds,
  } = content;
  // Self-destructing media keeps its content hidden
  if (ttlSeconds) return undefined;

  if (photo) return { media: { photo }, isSpoiler: photo.isSpoiler };
  if (video) {
    return {
      media: { video }, isRound: video.isRound, hasPlay: true, isSpoiler: video.isSpoiler,
    };
  }

  const boughtMedia: BoughtPaidMedia | undefined = paidMedia?.isBought ? paidMedia.extendedMedia?.[0] : undefined;
  if (boughtMedia) return getMessagePreviewMedia({ content: boughtMedia });

  if (document && getDocumentHasPreview(document)) return { media: { document } };

  const webPagePhoto = getWebPagePhoto(statefulContent?.webPage);
  const webPageVideo = getWebPageVideo(statefulContent?.webPage);
  if (webPageVideo || webPagePhoto) {
    return getMessagePreviewMedia({ content: webPageVideo ? { video: webPageVideo } : { photo: webPagePhoto } });
  }

  if (richMessage) {
    const blocks = getRichMessageMediaBlocks(richMessage);
    const block = blocks.find((item) => item.type === 'video') || blocks.find((item) => item.type === 'photo');
    if (block?.type === 'video') return getMessagePreviewMedia({ content: { video: getPageMediaBlockMedia(block) } });
    if (block?.type === 'photo') return getMessagePreviewMedia({ content: { photo: getPageMediaBlockMedia(block) } });
  }

  return undefined;
}

export function previewToPlainText({ text: { text, entities } }: MessagePreview, lang: LangFn) {
  if (!entities?.length) return text;

  let result = '';
  let index = 0;
  entities.forEach((entity) => {
    const { length } = entity;
    let { offset } = entity;
    let end = offset + length;
    // A spoiler overlapping a replaced range still hides its tail
    if (entity.type === ApiMessageEntityTypes.Spoiler && offset < index && end > index) offset = index;
    if (offset < index) return;

    let replacement: string | undefined;
    if (entity.type === ApiMessageEntityTypes.Spoiler) {
      replacement = generateBrailleSpoiler(end - offset);
    } else if (entity.type === PREVIEW_ICON_ENTITY_TYPE) {
      replacement = entity.alt;
      // A decorative icon goes away with the space that separates it from its label
      if (!replacement && text[end] === ' ') end++;
    } else if (entity.type === ApiMessageEntityTypes.FormattedDate && entity.date) {
      const {
        type, offset: dateOffset, length: dateLength, date, ...formatOptions
      } = entity;
      replacement = formatFormattedDateText(lang, date, formatOptions);
    }

    // Unformatted dates keep their text, so the entities inside them still apply
    if (replacement === undefined) return;

    result += `${text.slice(index, offset)}${replacement}`;
    index = end;
  });

  return result + text.slice(index);
}

// A video can only show its picture when it has one besides the video itself
export function hasStaticPicture({ media: { video } }: PreviewMedia) {
  return !video || Boolean(video.thumbnail || video.previewPhotoSizes?.length || video.previewBlobUrl || video.cover);
}

function generateBrailleSpoiler(length: number) {
  return Array.from({ length }, () => SPOILER_CHARS[Math.floor(Math.random() * SPOILER_CHARS.length)]).join('');
}

function getCaption(
  message: ApiMessage | MediaContainer,
  kind: MessagePreviewKind,
  statefulContent: StatefulMediaContent | undefined,
  lang: LangFn,
  limit: number,
): PreviewFormattedText | undefined {
  if (kind === 'poll' || kind === 'todo') return undefined;

  const { richMessage, text } = message.content;
  if (richMessage) return getRichMessagePreview(richMessage, { limit, lang });
  if (kind === 'story') return statefulContent?.story?.content.text || text;

  return 'chatId' in message ? extractMessageText(message, true) : text;
}

// The first captioned item gives its caption to the album, as on iOS
function getAlbumCaption(album: ApiMessage[], lang: LangFn, limit: number) {
  for (const item of album) {
    const caption = getCaption(item, getMessagePreviewKind(item), undefined, lang, limit);
    if (caption?.text) return caption;
  }

  return undefined;
}

function getContentText(
  message: MediaContainer,
  kind: MessagePreviewKind,
  statefulContent: StatefulMediaContent | undefined,
  lang: LangFn,
  album?: ApiMessage[],
): ApiFormattedText {
  const {
    document, audio, invoice, game, dice, todo,
  } = message.content;

  if (album && album.length > 1) {
    const albumKind = getMessagePreviewKind(album[0]);
    const countKey = ALBUM_COUNT_KEY_BY_KIND[albumKind as keyof typeof ALBUM_COUNT_KEY_BY_KIND];
    if (countKey && album.every((item) => getMessagePreviewKind(item) === albumKind)) {
      return { text: lang(countKey, { count: album.length }, { pluralValue: album.length }) };
    }
  }

  switch (kind) {
    case 'document':
      return { text: document!.fileName };
    case 'audio':
      return { text: [audio!.performer, audio!.title].filter(Boolean).join(' – ') || lang('AttachMusic') };
    case 'poll':
      return statefulContent?.poll?.summary.question || { text: lang('Poll') };
    case 'todo':
      return todo!.todo.title;
    case 'invoice':
      return {
        text: invoice!.extendedMedia ? invoice!.title : lang('AttachInvoice', { description: invoice!.description }),
      };
    case 'game':
      return { text: `🎮 ${game!.title}` };
    case 'dice':
      return { text: dice!.emoticon };
    default:
      return {
        text: (kind === 'text' && message.content.webPage && getWebPageLabel(lang, statefulContent?.webPage))
          || lang(LABEL_KEY_BY_KIND[kind]),
      };
  }
}

export function getMessagePreviewEmoji(message: MediaContainer) {
  return message.content.sticker?.emoji || EMOJI_BY_KIND[getMessagePreviewKind(message)];
}

export function getMessagePreviewLabel(
  lang: LangFn, message: MediaContainer, statefulContent?: StatefulMediaContent,
) {
  return getContentText(message, getMessagePreviewKind(message), statefulContent, lang).text;
}

// A page that is not loaded yet is still a link preview
function getWebPageLabel(lang: LangFn, webPage?: ApiWebPage) {
  const { title, displayUrl } = webPage?.webpageType === 'full' ? webPage : {};
  return title || displayUrl || webPage?.url || lang('LinkPreview');
}

// A formatted date replaces its text, so it would reveal a spoiler inside it
export function filterPreviewEntities(formattedText: PreviewFormattedText): PreviewFormattedText {
  const { entities } = formattedText;
  const filteredEntities = entities?.filter((entity) => KEPT_ENTITY_TYPES.has(entity.type) && !(
    entity.type === ApiMessageEntityTypes.FormattedDate && entities.some((other) => (
      other.type === ApiMessageEntityTypes.Spoiler
      && other.offset < entity.offset + entity.length && entity.offset < other.offset + other.length
    ))
  ));
  if (!entities || filteredEntities!.length === entities.length) return formattedText;

  return { text: formattedText.text, entities: filteredEntities };
}

function prependText({ text, entities }: PreviewFormattedText, prefix: string): PreviewFormattedText {
  if (!prefix) return { text, entities };

  return {
    text: `${prefix}${text}`,
    entities: entities?.map((entity): PreviewEntity => ({ ...entity, offset: entity.offset + prefix.length })),
  };
}
