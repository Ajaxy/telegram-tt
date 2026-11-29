import { describe, expect, it } from 'vitest';

import type {
  ApiMessage, ApiPhoto, ApiVideo, ApiWebPageFull, MediaContent,
} from '../../../api/types';
import type { LangFn } from '../../../util/localization';
import { ApiMessageEntityTypes } from '../../../api/types';
import { PREVIEW_ICON_ENTITY_TYPE } from '../../../types/preview';

import { buildMessagePreview, getMessagePreviewKind, previewToPlainText } from './messagePreview';

const lang = ((key: string, variables?: Record<string, unknown>) => (
  variables ? `${key} ${Object.values(variables).join(' ')}` : key
)) as unknown as LangFn;

const PHOTO = { mediaType: 'photo', id: '1', sizes: [] } as unknown as ApiPhoto;
const VIDEO = { mediaType: 'video', id: '2', thumbnail: { dataUri: 'data:' } } as unknown as ApiVideo;

function buildMessage(content: MediaContent, id = 1, groupedId?: string): ApiMessage {
  return {
    id, chatId: '1', date: 0, isOutgoing: false, content, groupedId,
  };
}

describe('getMessagePreviewKind', () => {
  it('does not treat unrelated content as a photo', () => {
    expect(getMessagePreviewKind(buildMessage({ text: { text: 'Hi' } }))).toBe('text');
    expect(getMessagePreviewKind(buildMessage({}))).toBe('unsupported');
    expect(getMessagePreviewKind(buildMessage({ location: { mediaType: 'geo' } as MediaContent['location'] })))
      .toBe('location');
  });

  it('separates self-destructing and round media', () => {
    expect(getMessagePreviewKind(buildMessage({ photo: PHOTO, ttlSeconds: 10 }))).toBe('selfDestructPhoto');
    expect(getMessagePreviewKind(buildMessage({ video: { ...VIDEO, isRound: true } }))).toBe('roundVideo');
    expect(getMessagePreviewKind(buildMessage({ video: { ...VIDEO, isGif: true } }))).toBe('gif');
    expect(getMessagePreviewKind(buildMessage({ video: { ...VIDEO, isRound: true }, ttlSeconds: 10 })))
      .toBe('roundVideo');
  });

  it('treats paid media without items as unsupported', () => {
    const paidMedia = { mediaType: 'paidMedia', starsAmount: 1, extendedMedia: [] } as MediaContent['paidMedia'];

    expect(getMessagePreviewKind(buildMessage({ paidMedia }))).toBe('unsupported');
  });
});

describe('buildMessagePreview', () => {
  it('labels unsupported and self-destructing messages', () => {
    expect(buildMessagePreview(buildMessage({}), { lang }).text.text).toBe('ActionUnsupported');

    const selfDestructing = buildMessagePreview(buildMessage({ photo: PHOTO, ttlSeconds: 10 }), { lang });
    expect(selfDestructing.text.text).toBe('🖼 PreviewSelfDestructPhoto');
    expect(selfDestructing.media).toEqual([]);
    expect(selfDestructing.isLabel).toBe(true);
  });

  it('replaces the label with the caption and the emoji with a thumbnail', () => {
    const message = buildMessage({ photo: PHOTO, text: { text: 'Caption' } });

    expect(buildMessagePreview(message, { lang }).text.text).toBe('🖼 Caption');
    const withThumbs = buildMessagePreview(message, { lang, thumbs: 'inline' });
    expect(withThumbs.text.text).toBe('Caption');
    expect(withThumbs.isLabel).toBe(false);
    expect(withThumbs.media).toEqual([{ media: { photo: PHOTO }, isSpoiler: undefined }]);
  });

  it('keeps only preview entities', () => {
    const preview = buildMessagePreview(buildMessage({
      text: {
        text: 'Bold spoiler',
        entities: [
          { type: ApiMessageEntityTypes.Bold, offset: 0, length: 4 },
          { type: ApiMessageEntityTypes.Spoiler, offset: 5, length: 7 },
        ],
      },
    }), { lang });

    expect(preview.text.entities).toEqual([{ type: ApiMessageEntityTypes.Spoiler, offset: 5, length: 7 }]);
  });

  it('takes the single caption of an album', () => {
    const album = [
      buildMessage({ photo: PHOTO }, 1, 'g'),
      buildMessage({ photo: PHOTO, text: { text: 'Trip' } }, 2, 'g'),
      buildMessage({ video: VIDEO }, 3, 'g'),
    ];

    const preview = buildMessagePreview(album[2], { lang, album, thumbs: 'inline' });
    expect(preview.text.text).toBe('Trip');
    expect(preview.media).toHaveLength(3);
  });

  it('keeps the own caption of an album item and takes the first caption otherwise', () => {
    const album = [
      buildMessage({ photo: PHOTO, text: { text: 'First' } }, 1, 'g'),
      buildMessage({ photo: PHOTO, text: { text: 'Second' } }, 2, 'g'),
      buildMessage({ photo: PHOTO }, 3, 'g'),
    ];

    expect(buildMessagePreview(album[1], { lang, album, thumbs: 'inline' }).text.text).toBe('Second');
    expect(buildMessagePreview(album[2], { lang, album, thumbs: 'inline' }).text.text).toBe('First');
  });

  it('ignores translations of login codes', () => {
    const message = { ...buildMessage({ text: { text: 'Code 12345.' } }), chatId: '777000' };
    const preview = buildMessagePreview(message, { lang, translatedText: { text: 'Translated 12345.' } });

    expect(preview.text.text).toBe('Code 12345.');
    expect(preview.text.entities).toEqual([{ type: ApiMessageEntityTypes.Spoiler, offset: 5, length: 5 }]);
  });

  it('labels a message with only a web page by the page', () => {
    const webPage = {
      mediaType: 'webpage', webpageType: 'full', id: 'w', url: 'https://t.me', displayUrl: 't.me', title: 'Telegram',
    } as unknown as ApiWebPageFull;
    const message = buildMessage({ webPage: { id: 'w' } });

    expect(buildMessagePreview(message, { lang, statefulContent: { webPage } }).text.text).toBe('Telegram');
    expect(buildMessagePreview(message, { lang, statefulContent: { webPage: { ...webPage, title: undefined } } })
      .text.text).toBe('t.me');

    const pendingWebPage = { mediaType: 'webpage', webpageType: 'pending', id: 'w' } as const;
    const pendingWithUrl = { ...pendingWebPage, url: 'https://t.me' };
    expect(buildMessagePreview(message, { lang, statefulContent: { webPage: pendingWithUrl } }).text.text)
      .toBe('https://t.me');
    expect(buildMessagePreview(message, { lang, statefulContent: { webPage: pendingWebPage } }).text.text)
      .toBe('LinkPreview');
    expect(buildMessagePreview(message, { lang }).text.text).toBe('LinkPreview');
  });

  it('keeps the emoji when an inline video has no static picture', () => {
    const preview = buildMessagePreview(buildMessage({ video: { ...VIDEO, thumbnail: undefined } }), {
      lang, thumbs: 'inline',
    });

    expect(preview.media).toEqual([]);
    expect(preview.text.text).toBe('📹 AttachVideo');
  });

  it('counts a single-type album and labels a mixed one by the item', () => {
    const photos = [buildMessage({ photo: PHOTO }, 1, 'g'), buildMessage({ photo: PHOTO }, 2, 'g')];
    expect(buildMessagePreview(photos[1], { lang, album: photos, thumbs: 'inline' }).text.text)
      .toBe('PreviewAlbumPhotos 2');

    const mixed = [
      buildMessage({ photo: PHOTO }, 1, 'g'),
      buildMessage({ video: VIDEO }, 2, 'g'),
    ];
    expect(buildMessagePreview(mixed[1], { lang, album: mixed, thumbs: 'inline' }).text.text).toBe('AttachVideo');
  });
});

describe('previewToPlainText', () => {
  it('hides spoilers and replaces icons with their alternative text', () => {
    const text = previewToPlainText({
      text: {
        text: 'Code 12345 ￼',
        entities: [
          { type: ApiMessageEntityTypes.Spoiler, offset: 5, length: 5 },
          {
            type: PREVIEW_ICON_ENTITY_TYPE, offset: 11, length: 1, icon: 'formula', alt: '[formula]',
          },
        ],
      },
      media: [],
    }, lang);

    expect(text).toMatch(/^Code [⠺⠵⠞⠟]{5} \[formula\]$/);
  });

  it('keeps the text of a date without a format', () => {
    const text = previewToPlainText({
      text: {
        text: 'At noon',
        entities: [{
          type: ApiMessageEntityTypes.FormattedDate, offset: 3, length: 4, date: 1,
        }],
      },
      media: [],
    }, lang);

    expect(text).toBe('At noon');
  });

  it('hides a spoiler inside a date', () => {
    const preview = buildMessagePreview(buildMessage({
      text: {
        text: 'At noon',
        entities: [
          {
            type: ApiMessageEntityTypes.FormattedDate, offset: 3, length: 4, date: 1, shortTime: true,
          },
          { type: ApiMessageEntityTypes.Spoiler, offset: 3, length: 4 },
        ],
      },
    }), { lang });

    expect(preview.text.entities).toEqual([{ type: ApiMessageEntityTypes.Spoiler, offset: 3, length: 4 }]);
    expect(previewToPlainText(preview, lang)).toMatch(/^At [⠺⠵⠞⠟]{4}$/);
  });

  it('hides the tail of a spoiler that overlaps a previous one', () => {
    const text = previewToPlainText({
      text: {
        text: 'abcdefgh',
        entities: [
          { type: ApiMessageEntityTypes.Spoiler, offset: 0, length: 4 },
          { type: ApiMessageEntityTypes.Spoiler, offset: 2, length: 4 },
        ],
      },
      media: [],
    }, lang);

    expect(text).toMatch(/^[⠺⠵⠞⠟]{6}gh$/);
  });

  it('drops a decorative icon with its space', () => {
    const text = previewToPlainText({
      text: {
        text: '￼ Table',
        entities: [{
          type: PREVIEW_ICON_ENTITY_TYPE, offset: 0, length: 1, icon: 'table', alt: '',
        }],
      },
      media: [],
    }, lang);

    expect(text).toBe('Table');
  });
});
