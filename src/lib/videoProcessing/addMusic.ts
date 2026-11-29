import type { Input } from 'mediabunny';
import {
  AudioSample, AudioSampleSource, BufferTarget, Conversion, EncodedPacketSink, EncodedVideoPacketSource,
  Mp4OutputFormat, Output, WavOutputFormat,
} from 'mediabunny';

import type { MediaTrim } from '../../types/mediaEditor';
import type { CancellableCallback } from '../../util/PostMessageConnector';

import { AAC_BITRATE_PER_CHANNEL, AAC_SAMPLE_RATE } from './exportVideo';
import { createAudioInput, createInput } from './input';

type AddMusicParams = MediaTrim & {
  musicFile: Blob;
  volume?: number;
};

const CHANNELS = 2;
const AAC_SAMPLE_RATES = new Set([44_100, 48_000]);
// About −1 dBFS: an AAC encoder overshoots a full-scale signal, and the decoded sound clips
const MAX_PEAK = 0.89;
const SAMPLE_SIZE = Float32Array.BYTES_PER_ELEMENT;
const RIFF_HEADER_SIZE = 12;
const CHUNK_HEADER_SIZE = 8;
const DATA_CHUNK_ID = 0x64617461; // "data"

// Mixes a fragment of a music file into an exported video, over the sound the video already has
export async function addMusic(
  file: Blob, {
    musicFile, start, end, volume = 1,
  }: AddMusicParams, onProgress: CancellableCallback,
) {
  const videoInput = createInput(file);
  const musicInput = createAudioInput(musicFile);
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });

  try {
    const videoTrack = (await videoInput.getPrimaryVideoTrack())!;
    const duration = await videoInput.computeDuration();
    // The music keeps its own sample rate, so only the sound of the video is resampled
    const musicSampleRate = (await musicInput.getPrimaryAudioTrack())?.sampleRate;
    const sampleRate = musicSampleRate && AAC_SAMPLE_RATES.has(musicSampleRate) ? musicSampleRate : AAC_SAMPLE_RATE;
    const [music, sound] = await Promise.all([
      decodeSamples(musicInput, sampleRate, { start, end: Math.min(end, start + duration) }),
      decodeSamples(videoInput, sampleRate),
    ]);
    if (!music) throw new Error('unsupportedAudio');
    if (onProgress.isCanceled) return undefined;

    // Like in Telegram for Android, the sources share the volume equally
    const share = sound ? 1 / 2 : 1;
    const mixed = new Float32Array(Math.max(music.length, sound?.length ?? 0));
    let peak = 0;
    for (let i = 0; i < mixed.length; i++) {
      mixed[i] = ((music[i] ?? 0) * volume + (sound?.[i] ?? 0)) * share;
      peak = Math.max(peak, Math.abs(mixed[i]));
    }
    if (peak > MAX_PEAK) {
      const gain = MAX_PEAK / peak;
      for (let i = 0; i < mixed.length; i++) {
        mixed[i] *= gain;
      }
    }

    const videoSource = new EncodedVideoPacketSource((await videoTrack.getCodec())!);
    output.addVideoTrack(videoSource, { rotation: await videoTrack.getRotation() });
    const audioSource = new AudioSampleSource({ codec: 'aac', bitrate: AAC_BITRATE_PER_CHANNEL * CHANNELS });
    output.addAudioTrack(audioSource);
    await output.start();

    const decoderConfig = (await videoTrack.getDecoderConfig())!;
    const copyVideo = async () => {
      for await (const packet of new EncodedPacketSink(videoTrack).packets()) {
        if (onProgress.isCanceled) break;
        await videoSource.add(packet, { decoderConfig });
      }
      videoSource.close();
    };
    const addAudio = async () => {
      const chunkSize = sampleRate * CHANNELS;
      for (let offset = 0; offset < mixed.length && !onProgress.isCanceled; offset += chunkSize) {
        const sample = new AudioSample({
          // Mediabunny encodes the whole buffer under a view, so each chunk gets a buffer of its own
          data: mixed.slice(offset, offset + chunkSize),
          format: 'f32',
          numberOfChannels: CHANNELS,
          sampleRate,
          timestamp: offset / chunkSize,
        });
        await audioSource.add(sample);
        sample.close();
      }
      audioSource.close();
    };
    // The muxer holds a track back until the other one catches up, so both are fed at once
    await Promise.all([copyVideo(), addAudio()]);
    if (onProgress.isCanceled) return undefined;
    await output.finalize();

    return { blob: new Blob([output.target.buffer!], { type: 'video/mp4' }) };
  } finally {
    videoInput.dispose();
    musicInput.dispose();
    if (output.state !== 'finalized') void output.cancel();
  }
}

// Mediabunny resamples and remixes on conversion, so both sources come out in one sample layout
async function decodeSamples(input: Input, sampleRate: number, trim?: MediaTrim) {
  const output = new Output({ format: new WavOutputFormat(), target: new BufferTarget() });
  const conversion = await Conversion.init({
    input,
    output,
    trim,
    video: { discard: true },
    audio: { codec: 'pcm-f32', sampleRate, numberOfChannels: CHANNELS },
    // Tags of a music file can be invalid, and copying them would fail the whole conversion
    tags: {},
    showWarnings: false,
  });
  if (!conversion.isValid) return undefined;

  await conversion.execute();
  const buffer = output.target.buffer!;
  const view = new DataView(buffer);
  let offset = RIFF_HEADER_SIZE;
  while (view.getUint32(offset) !== DATA_CHUNK_ID) {
    offset += CHUNK_HEADER_SIZE + view.getUint32(offset + 4, true);
  }
  const dataOffset = offset + CHUNK_HEADER_SIZE;
  const length = Math.floor((buffer.byteLength - dataOffset) / SAMPLE_SIZE);

  return new Float32Array(buffer.slice(dataOffset, dataOffset + length * SAMPLE_SIZE));
}
