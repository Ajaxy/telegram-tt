import type {
  ApiAudio, ApiFormattedText, ApiInputStoryMediaArea, ApiMediaAreaTransform, ApiReaction, ApiSticker,
} from '../api/types';

export type MediaEditorAspectRatio =
  'free' | 'original' | 'square' | '3:2' | '2:3' | '4:3' | '3:4' | '5:4' | '4:5' | '7:5' | '5:7' | '16:9' | '9:16';

export interface CropState {
  cropperX: number;
  cropperY: number;
  cropperWidth: number;
  cropperHeight: number;
  aspectRatio: MediaEditorAspectRatio;
  rotation: number;
  quarterTurns: number;
  flipH: boolean;
}

export type DrawTool = 'pen' | 'arrow' | 'brush' | 'neon' | 'eraser';

export interface DrawAction {
  type: 'draw';
  tool: DrawTool;
  points: Array<{ x: number; y: number }>;
  color: string;
  brushSize: number;
  completedAt?: number;
  isShiftPressed?: boolean;
}

export type MediaTrim = {
  start: number;
  end: number;
};

export type VideoCoverSource = {
  type: 'frame';
  time: number;
} | {
  type: 'image';
  blobUrl: string;
};

export type AdjustmentKey = 'enhance' | 'exposure' | 'contrast' | 'saturation' | 'warmth' | 'fade'
  | 'highlights' | 'shadows' | 'vignette' | 'grain' | 'sharpen';

export type Adjustments = Partial<Record<AdjustmentKey, number>>;

export type TintState = {
  shadowsColor?: string;
  highlightsColor?: string;
};

export type CurveChannel = 'all' | 'red' | 'green' | 'blue';
export type CurveLevels = [number, number, number, number, number];
export type CurvesState = Partial<Record<CurveChannel, CurveLevels>>;

export type TextLayerFont = 'roboto' | 'suez' | 'fugaz' | 'courier' | 'chewy' | 'sedan' | 'bubbles' | 'playwrite';
export type TextLayerStyle = 'plain' | 'filled' | 'semi';
export type TextLayerAlign = 'left' | 'center' | 'right';

export type TextLayerContent = {
  value: string;
  font: TextLayerFont;
  style: TextLayerStyle;
  align: TextLayerAlign;
  color: string;
  size: number;
};

export type TextSettings = Omit<TextLayerContent, 'value'>;

export type DrawSettings = {
  tool: DrawTool;
  color: string;
  size: number;
};

export type MediaEditorSettings = {
  draw?: DrawSettings;
  text?: TextSettings;
};

export type StoryWidget = {
  type: 'link';
  url: string;
  name?: string;
} | {
  type: 'reaction';
  reaction: ApiReaction;
  isDark?: boolean;
  isFlipped?: boolean;
} | {
  type: 'weather';
  emoji: string;
  temperatureC: number;
} | {
  type: 'channelPost';
  chatId: string;
  accessHash?: string;
  messageId: number;
  title: string;
};

export type PhotoLayerContent = {
  dataUrl: string;
  aspectRatio: number;
};

export type EditorLayer = {
  id: string;
  type: 'text' | 'sticker' | 'widget' | 'photo';
  x: number;
  y: number;
  scale: number;
  rotation: number;
  text?: TextLayerContent;
  sticker?: ApiSticker;
  widget?: StoryWidget;
  photo?: PhotoLayerContent;
};

export type MediaEditorBackground = {
  top: string;
  bottom: string;
};

export type MediaEditDocument = {
  crop: CropState;
  paint: DrawAction[];
  layers?: EditorLayer[];
  adjustments?: Adjustments;
  tint?: TintState;
  curves?: CurvesState;
  trim?: MediaTrim;
  cover?: VideoCoverSource;
  isMuted?: true;
  // Story track volumes from 0 to 1, absent at full volume
  volume?: number;
  musicVolume?: number;
  isGif?: true;
  background?: MediaEditorBackground;
};

export type MediaEditState = {
  document: MediaEditDocument;
  undoStack: MediaEditDocument[];
  redoStack: MediaEditDocument[];
};

export type VideoQualityLevel = 240 | 360 | 480 | 600 | 720 | 1080;

export type VideoProcessingParams = {
  mode: 'remux' | 'transcode';
  sourceSize: { width: number; height: number };
  outputSize: { width: number; height: number };
  bitrate: number;
  frameRate?: number;
  audio?: MediaTrim & { blob: Blob };
};

export type MediaEditorStoryResult = {
  kind: 'story';
  editState: MediaEditState;
  photo?: Blob;
  processing?: VideoProcessingParams;
  outputSize: { width: number; height: number };
  outputDuration?: number;
  previewBlob?: Blob;
  attachedStickers?: ApiSticker[];
  isSilent?: boolean;
  caption?: ApiFormattedText;
  period: number;
  isMediaChanged?: boolean;
  mediaAreas?: ApiInputStoryMediaArea[];
  retainedAreasTransform?: ApiMediaAreaTransform;
};

export type MediaEditorStoryDraft = {
  editState: MediaEditState;
  caption?: ApiFormattedText;
  period: number;
  previewBlob?: Blob;
  music?: { audio: ApiAudio; trim: MediaTrim; blob?: Blob };
};
