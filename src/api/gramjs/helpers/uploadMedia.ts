import { Api as GramJs } from '../../../lib/gramjs';

import type { ApiAttachment, ApiOnProgress, ApiPeer } from '../../types';

import {
  GIF_MIME_TYPE,
  LOTTIE_STICKER_MIME_TYPE,
  LOTTIE_STICKER_SIZE,
  SUPPORTED_PHOTO_CONTENT_TYPES,
  SUPPORTED_VIDEO_CONTENT_TYPES,
} from '../../../config';
import { fetchFile } from '../../../util/files';
import { compact } from '../../../util/iteratees';
import { interpolateArray } from '../../../util/waveform';
import { buildInputDocument, buildInputPeer, DEFAULT_PRIMITIVES } from '../gramjsBuilders';
import { invokeRequest, uploadFile } from '../methods/client';

const INPUT_WAVEFORM_LENGTH = 63;
const VIDEO_COVER_FILENAME = 'cover.jpg';

export async function uploadAttachment(peer: ApiPeer, attachment: ApiAttachment, onProgress: ApiOnProgress) {
  const {
    filename, blobUrl, mimeType, quick, voice, audio, previewBlobUrl, shouldSendAsFile, shouldSendAsSpoiler, ttlSeconds,
    isRoundVideo, videoCover, shouldSendAsGif, attachedStickers,
  } = attachment;

  const fetchAndUpload = async (url: string, progressCallback?: (progress: number) => void) => {
    const file = await fetchFile(url, filename);
    return uploadFile(file, progressCallback);
  };

  const isVideo = SUPPORTED_VIDEO_CONTENT_TYPES.has(mimeType);
  const shouldUploadThumb = audio || isVideo || shouldSendAsFile;
  const coverPromise = isVideo && !shouldSendAsFile && !shouldSendAsGif && videoCover
    ? uploadVideoCover(peer, videoCover.blobUrl) : undefined;

  const [[inputFile, thumb], inputCover] = await Promise.all([
    Promise.all(compact([
      fetchAndUpload(blobUrl, onProgress),
      shouldUploadThumb && previewBlobUrl && fetchAndUpload(previewBlobUrl),
    ])),
    coverPromise,
  ]);

  const inputStickers = !shouldSendAsFile && attachedStickers ? compact(attachedStickers.map(buildInputDocument)) : [];
  const stickers = inputStickers.length ? inputStickers : undefined;

  const attributes: GramJs.TypeDocumentAttribute[] = [new GramJs.DocumentAttributeFilename({ fileName: filename })];
  if (!shouldSendAsFile) {
    if (quick) {
      if (SUPPORTED_PHOTO_CONTENT_TYPES.has(mimeType) && mimeType !== GIF_MIME_TYPE) {
        return new GramJs.InputMediaUploadedPhoto({
          file: inputFile,
          spoiler: shouldSendAsSpoiler,
          stickers,
        });
      }

      if (isVideo) {
        const { width, height, duration } = quick;
        if (duration !== undefined) {
          attributes.push(new GramJs.DocumentAttributeVideo({
            duration,
            w: width,
            h: height,
            supportsStreaming: true,
            roundMessage: isRoundVideo || undefined,
          }));
        }

        if (shouldSendAsGif) {
          attributes.push(new GramJs.DocumentAttributeAnimated());
        }

        if (stickers) {
          attributes.push(new GramJs.DocumentAttributeHasStickers());
        }
      }
    }

    if (audio) {
      const { duration, title, performer } = audio;
      attributes.push(new GramJs.DocumentAttributeAudio({
        duration,
        title,
        performer,
      }));
    }

    if (voice) {
      const { duration, waveform } = voice;
      const inputWaveform = waveform.length === INPUT_WAVEFORM_LENGTH
        ? waveform
        : interpolateArray(waveform, INPUT_WAVEFORM_LENGTH).data;
      attributes.push(new GramJs.DocumentAttributeAudio({
        voice: true,
        duration,
        waveform: Uint8Array.from(inputWaveform),
      }));
    }

    if (mimeType === LOTTIE_STICKER_MIME_TYPE) {
      attributes.push(
        new GramJs.DocumentAttributeImageSize({ w: LOTTIE_STICKER_SIZE, h: LOTTIE_STICKER_SIZE }),
        new GramJs.DocumentAttributeSticker({
          alt: DEFAULT_PRIMITIVES.STRING,
          stickerset: new GramJs.InputStickerSetEmpty(),
        }),
      );
    }
  }

  return new GramJs.InputMediaUploadedDocument({
    file: inputFile,
    mimeType,
    attributes,
    thumb,
    forceFile: shouldSendAsFile,
    nosoundVideo: (isVideo && !shouldSendAsFile && !shouldSendAsGif && !isRoundVideo) || undefined,
    spoiler: shouldSendAsSpoiler,
    stickers,
    videoCover: inputCover,
    ttlSeconds,
  });
}

export async function uploadVideoCover(peer: ApiPeer, blobUrl: string) {
  const file = await fetchFile(blobUrl, VIDEO_COVER_FILENAME);
  const messageMedia = await invokeRequest(new GramJs.messages.UploadMedia({
    peer: buildInputPeer(peer.id, peer.accessHash),
    media: new GramJs.InputMediaUploadedPhoto({ file: await uploadFile(file) }),
  }), { shouldThrow: true });

  if (!(messageMedia instanceof GramJs.MessageMediaPhoto) || !(messageMedia.photo instanceof GramJs.Photo)) {
    throw new Error('Failed to upload video cover');
  }

  return buildInputPhotoFromPhoto(messageMedia.photo);
}

export function buildInputPhotoFromPhoto({ id, accessHash, fileReference }: GramJs.Photo) {
  return new GramJs.InputPhoto({ id, accessHash, fileReference });
}
