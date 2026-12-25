import { Api as GramJs } from '../../../lib/gramjs';

import type {
  ApiEmojiGroup, ApiEmojiInteraction, ApiSticker, ApiStickerSet, ApiStickerSetInfo, GramJsEmojiInteraction,
} from '../../types';

import {
  LOTTIE_STICKER_MIME_TYPE, LOTTIE_STICKER_SIZE, MAX_LOTTIE_STICKER_FILE_SIZE, VIDEO_STICKER_MIME_TYPE,
} from '../../../config';
import { compact } from '../../../util/iteratees';
import { toJSNumber } from '../../../util/numbers';
import { addDocumentToLocalDb } from '../helpers/localDb';
import localDb from '../localDb';
import { buildApiPhotoPreviewSizes, buildApiThumbnailFromCached, buildApiThumbnailFromPath } from './common';
import { pathBytesToSvg } from './pathBytesToSvg';

const PATH_THUMB_SIZE = 512;

export function buildStickerFromDocument(document: GramJs.TypeDocument,
  isNoPremium?: boolean, isPremium?: boolean, shouldAcceptLottieFile?: boolean): ApiSticker | undefined {
  if (document instanceof GramJs.DocumentEmpty) {
    return undefined;
  }

  addDocumentToLocalDb(document);

  const { mimeType, videoThumbs } = document;
  const stickerAttribute = document.attributes
    .find((attr: any): attr is GramJs.DocumentAttributeSticker => (
      attr instanceof GramJs.DocumentAttributeSticker
    ));
  const customEmojiAttribute = document.attributes
    .find((attr): attr is GramJs.DocumentAttributeCustomEmoji => attr instanceof GramJs.DocumentAttributeCustomEmoji);

  const isLottie = mimeType === LOTTIE_STICKER_MIME_TYPE;
  // Any file can claim this type, so require server thumbs, as Telegram Android does
  const isLottieFile = isLottie && Boolean(document.thumbs?.length)
    && toJSNumber(document.size) <= MAX_LOTTIE_STICKER_FILE_SIZE;

  if (!(stickerAttribute || customEmojiAttribute || (shouldAcceptLottieFile && isLottieFile))) {
    return undefined;
  }

  const isVideo = mimeType === VIDEO_STICKER_MIME_TYPE;
  const isCustomEmoji = Boolean(customEmojiAttribute);
  const shouldUseTextColor = isCustomEmoji && customEmojiAttribute.textColor;

  const imageSizeAttribute = document.attributes
    .find((attr: any): attr is GramJs.DocumentAttributeImageSize => (
      attr instanceof GramJs.DocumentAttributeImageSize
    ));

  const videoSizeAttribute = document.attributes
    .find((attr: any): attr is GramJs.DocumentAttributeVideo => (
      attr instanceof GramJs.DocumentAttributeVideo
    ));

  const sizeAttribute = imageSizeAttribute || videoSizeAttribute
    || (isLottie ? { w: LOTTIE_STICKER_SIZE, h: LOTTIE_STICKER_SIZE } : undefined);

  const stickerOrEmojiAttribute = stickerAttribute || customEmojiAttribute;
  const stickerSetInfo = buildApiStickerSetInfo(stickerOrEmojiAttribute?.stickerset);
  const emoji = stickerOrEmojiAttribute?.alt;
  const isFree = (customEmojiAttribute ? Boolean(customEmojiAttribute.free) : true) && !isPremium;

  const cachedThumb = document.thumbs && document.thumbs.find(
    (s): s is GramJs.PhotoCachedSize => s instanceof GramJs.PhotoCachedSize,
  );

  if (mimeType === VIDEO_STICKER_MIME_TYPE && !(self as any).isWebmSupported && !cachedThumb) {
    const staticThumb = document.thumbs && document.thumbs.find(
      (s): s is GramJs.PhotoSize => s instanceof GramJs.PhotoSize,
    );

    if (!staticThumb) {
      return undefined;
    }
  }

  const pathThumb = document.thumbs && document.thumbs.find(
    (s): s is GramJs.PhotoPathSize => s instanceof GramJs.PhotoPathSize,
  );

  const thumbnail = cachedThumb ? (
    buildApiThumbnailFromCached(cachedThumb)
  ) : pathThumb && sizeAttribute ? (
    buildApiThumbnailFromPath(pathThumb, sizeAttribute)
  ) : undefined;
  const previewPhotoSizes = document.thumbs && buildApiPhotoPreviewSizes(document.thumbs);

  const { w: width, h: height } = cachedThumb as GramJs.PhotoCachedSize || sizeAttribute || {};

  const hasEffect = !isNoPremium && videoThumbs && compact(videoThumbs
    ?.filter((thumb) => thumb instanceof GramJs.VideoSize))
    .some(({ type }) => type === 'f');

  return {
    mediaType: 'sticker',
    id: String(document.id),
    stickerSetInfo,
    emoji,
    isCustomEmoji,
    isLottie,
    isVideo,
    width,
    height,
    thumbnail,
    hasEffect,
    isFree,
    shouldUseTextColor,
    previewPhotoSizes,
  };
}

export function buildStickerSet(set: GramJs.StickerSet): ApiStickerSet {
  const {
    archived,
    installedDate,
    id,
    accessHash,
    title,
    thumbs,
    count,
    shortName,
    emojis,
    thumbDocumentId,
  } = set;

  const hasStaticThumb = thumbs?.some((thumb) => thumb.type === 's');
  const hasAnimatedThumb = thumbs?.some((thumb) => thumb.type === 'a');
  const hasVideoThumb = thumbs?.some((thumb) => thumb.type === 'v');
  const thumbCustomEmojiId = thumbDocumentId !== undefined ? String(thumbDocumentId) : undefined;

  const hasThumbnail = hasStaticThumb || hasAnimatedThumb || hasVideoThumb || Boolean(thumbCustomEmojiId);

  const pathThumb = thumbs?.find((thumb): thumb is GramJs.PhotoPathSize => thumb instanceof GramJs.PhotoPathSize);
  const thumbnail = pathThumb ? {
    dataUri: `data:image/svg+xml;utf8,${pathBytesToSvg(pathThumb.bytes, PATH_THUMB_SIZE, PATH_THUMB_SIZE)}`,
    width: PATH_THUMB_SIZE,
    height: PATH_THUMB_SIZE,
  } : undefined;

  return {
    isArchived: archived,
    isEmoji: emojis,
    installedDate,
    id: String(id),
    accessHash: String(accessHash),
    title,
    hasStaticThumb,
    hasAnimatedThumb,
    hasVideoThumb,
    hasThumbnail,
    thumbnail,
    thumbCustomEmojiId,
    count,
    shortName,
  };
}

function buildApiStickerSetInfo(inputSet?: GramJs.TypeInputStickerSet): ApiStickerSetInfo {
  if (inputSet instanceof GramJs.InputStickerSetID) {
    return {
      id: String(inputSet.id),
      accessHash: String(inputSet.accessHash),
    };
  }
  if (inputSet instanceof GramJs.InputStickerSetShortName) {
    return {
      shortName: inputSet.shortName,
    };
  }

  return {
    isMissing: true,
  };
}

export function buildStickerSetCovered(coveredStickerSet: GramJs.TypeStickerSetCovered): ApiStickerSet {
  const stickerSet = buildStickerSet(coveredStickerSet.set);

  if (coveredStickerSet instanceof GramJs.StickerSetNoCovered) {
    return stickerSet;
  }

  const stickerSetCovers = (coveredStickerSet instanceof GramJs.StickerSetCovered) ? [coveredStickerSet.cover]
    : (coveredStickerSet instanceof GramJs.StickerSetMultiCovered) ? coveredStickerSet.covers
      : coveredStickerSet.documents;

  const stickers = processStickerResult(stickerSetCovers);

  if (coveredStickerSet instanceof GramJs.StickerSetFullCovered) {
    return {
      ...stickerSet,
      stickers,
      packs: processStickerPackResult(coveredStickerSet.packs),
    };
  }

  return {
    ...stickerSet,
    covers: stickers,
  };
}

export function buildApiEmojiInteraction(json: GramJsEmojiInteraction): ApiEmojiInteraction {
  return {
    timestamps: json.a.map(({ t }) => t),
  };
}

export function processStickerPackResult(packs: GramJs.StickerPack[]) {
  return packs.reduce((acc, { emoticon, documents }) => {
    acc[emoticon] = documents.map((documentId) => {
      const document = localDb.documents[String(documentId)];
      if (!document) return undefined;
      return buildStickerFromDocument(document);
    }).filter(Boolean);
    return acc;
  }, {} as Record<string, ApiSticker[]>);
}

export function processStickerResult(stickers: GramJs.TypeDocument[]) {
  return stickers
    .map((document) => {
      if (document instanceof GramJs.Document) {
        return buildStickerFromDocument(document);
      }

      return undefined;
    })
    .filter(Boolean);
}

export function buildApiEmojiGroup(group: GramJs.TypeEmojiGroup): ApiEmojiGroup | undefined {
  if (group instanceof GramJs.EmojiGroupPremium || !group.emoticons?.length) {
    return undefined;
  }

  return {
    title: group.title,
    iconEmojiId: group.iconEmojiId.toString(),
    emoticons: group.emoticons,
  };
}
