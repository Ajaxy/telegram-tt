// Both libraries take mono float PCM in [-1, 1] at this rate
export const SAMPLE_RATE = 16000;

const WORKLET_PROCESSOR_NAME = 'voice-capture-processor';
const WORKLET_BUFFER_SIZE = 2048;

// Mono 16 kHz samples of any audio the browser decodes. Voice messages arrive as WAV where Opus is not supported.
export async function decodeSpeechAudio(blob: Blob) {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buffer = await context.decodeAudioData(await blob.arrayBuffer());
  if (buffer.numberOfChannels === 1) return buffer.getChannelData(0);

  const pcm = new Float32Array(buffer.length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    buffer.getChannelData(channel).forEach((sample, i) => {
      pcm[i] += sample / buffer.numberOfChannels;
    });
  }
  return pcm;
}

// Each output sample averages the input samples of its interval, a box filter that is enough for speech
// (48 kHz → every 3 samples)
export function createResampler(inputRate: number) {
  const ratio = inputRate / SAMPLE_RATE;
  let tail = new Float32Array(0);
  let tailOffset = 0;
  let outputIndex = 0;

  return (chunk: Float32Array) => {
    const input = new Float32Array(tail.length + chunk.length);
    input.set(tail);
    input.set(chunk, tail.length);

    const output: number[] = [];
    for (;;) {
      const from = Math.floor(outputIndex * ratio) - tailOffset;
      const to = Math.max(from + 1, Math.floor((outputIndex + 1) * ratio) - tailOffset);
      if (to > input.length) break;

      let sum = 0;
      for (let i = from; i < to; i++) sum += input[i];
      output.push(sum / (to - from));
      outputIndex++;
    }

    const keepFrom = Math.floor(outputIndex * ratio) - tailOffset;
    tail = input.slice(keepFrom);
    tailOffset += keepFrom;
    return Float32Array.from(output);
  };
}

// 16 kHz samples of a live audio track. A disabled track gives silence. Resolves to a function that stops it.
export async function tapAudioTrack(track: MediaStreamTrack, onSamples: (pcm: Float32Array) => void) {
  // Firefox cannot connect a track to a context of another rate, so the context keeps its own and audio is resampled
  const context = new AudioContext();
  try {
    await context.audioWorklet.addModule(new URL('../voiceRecording/recorderWorklet.js?no-inline', import.meta.url));
    const source = context.createMediaStreamSource(new MediaStream([track]));
    const node = new AudioWorkletNode(context, WORKLET_PROCESSOR_NAME, {
      processorOptions: { bufferSize: WORKLET_BUFFER_SIZE },
    });
    const resample = createResampler(context.sampleRate);
    node.port.onmessage = (e: MessageEvent<Float32Array>) => onSamples(resample(e.data));
    source.connect(node);
    node.connect(context.destination);
    // Without a user gesture since load, a new context starts suspended. Not awaited: a context that cannot start yet
    // still has to be closable.
    void context.resume();
  } catch (err) {
    void context.close();
    throw err;
  }

  return () => {
    void context.close();
  };
}
