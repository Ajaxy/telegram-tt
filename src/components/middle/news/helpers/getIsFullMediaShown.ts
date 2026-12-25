export function getIsFullMediaShown(media: Element) {
  const fullMedia = media.querySelector('.full-media');
  if (fullMedia instanceof HTMLVideoElement) return fullMedia.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
  if (fullMedia instanceof HTMLImageElement) return fullMedia.complete;
  return Boolean(fullMedia);
}
