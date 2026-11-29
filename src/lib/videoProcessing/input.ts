import {
  BlobSource, FLAC, Input, MATROSKA, MP3, MP4, OGG, QTFF, WAVE, WEBM,
} from 'mediabunny';

const INPUT_FORMATS = [MP4, QTFF, WEBM, MATROSKA];
const AUDIO_INPUT_FORMATS = [MP3, MP4, QTFF, OGG, FLAC, WAVE];

export function createInput(file: Blob) {
  return new Input({ source: new BlobSource(file), formats: INPUT_FORMATS });
}

export function createAudioInput(file: Blob) {
  return new Input({ source: new BlobSource(file), formats: AUDIO_INPUT_FORMATS });
}

export async function getDecodableVideoTrack(input: Input) {
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) {
    throw new Error('decodeFailed');
  }

  return track;
}
