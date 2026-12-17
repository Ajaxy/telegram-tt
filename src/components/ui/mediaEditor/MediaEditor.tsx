import {
  memo, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from '@teact';
import { addExtraClass, removeExtraClass, setExtraStyles } from '@teact/teact-dom';
import { getActions, getGlobal } from '../../../global';

import type {
  ApiAudio, ApiAvatarUpload, ApiFormattedText, ApiMediaArea,
} from '../../../api/types';
import type { IAnchorPosition } from '../../../types';
import type {
  CropState, DrawAction, DrawSettings, EditorLayer, MediaEditDocument, MediaEditorStoryDraft, MediaEditorStoryResult,
  MediaEditState, MediaTrim, StoryWidget, TextSettings, VideoProcessingParams, VideoQualityLevel,
} from '../../../types/mediaEditor';
import type { CancellableCallback } from '../../../util/PostMessageConnector';
import type { LayerFrames } from './render/layers';
import type { Size } from './render/transform';
import type { ReactionWidget, ReactionWidgetMenuState } from './story/ReactionWidgetMenu';
import type {
  AvatarShape, EditorTabId, VideoProbe, VideoQualityControl,
} from './types';
import { ApiMediaFormat } from '../../../api/types';

import {
  AVATAR_VIDEO_MAX_DURATION,
  AVATAR_VIDEO_MAX_FRAME_RATE,
  MAX_EDITABLE_VIDEO_OUTPUT_SIZE,
  MAX_EDITABLE_VIDEO_PIXELS,
  MAX_EDITABLE_VIDEO_SOURCE_SIZE,
  MIN_TRIMMABLE_VIDEO_DURATION,
  STORY_DEFAULT_PERIOD,
  STORY_FRAME_HEIGHT,
  STORY_FRAME_WIDTH,
  STORY_MUSIC_MAX_DURATION,
  STORY_PHOTO_PASSTHROUGH_MAX_SIZE,
  STORY_PREVIEW_SIDE,
  STORY_SMALL_FRAME_HEIGHT,
  STORY_SMALL_FRAME_WIDTH,
  STORY_VIDEO_MAX_DURATION,
  STORY_VIDEO_MAX_FRAME_RATE,
  STORY_VIDEO_PASSTHROUGH_MAX_SIZE,
  SUPPORTED_VIDEO_CONTENT_TYPES,
  VIDEO_COVER_JPEG_QUALITY,
  VIDEO_COVER_MAX_SIDE,
  VIDEO_GIF_MAX_SOURCE_SIZE,
  VIDEO_THUMB_MAX_SIDE,
} from '../../../config';
import { requestForcedReflow, requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { getAudioMediaHash } from '../../../global/helpers';
import { selectCurrentLimit } from '../../../global/selectors/limits';
import { selectAnimationLevel } from '../../../global/selectors/sharedState';
import { selectCanAnimateInterface } from '../../../global/selectors/ui';
import { selectCurrentUserId } from '../../../global/selectors/users';
import { animateNumber, timingFunctions } from '../../../util/animation';
import { areDeepEqual } from '../../../util/areDeepEqual';
import { areRecordsShallowEqual } from '../../../util/areShallowEqual';
import { getEditStateCoverUrls } from '../../../util/attachments';
import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import captureEscKeyListener from '../../../util/captureEscKeyListener';
import { enterDarkModalScope } from '../../../util/darkModalScope';
import download from '../../../util/download';
import getPointerPosition from '../../../util/events/getPointerPosition';
import isTextInputTarget from '../../../util/events/isTextInputTarget';
import { blobToFile, fetchBlob } from '../../../util/files';
import forceReflow from '../../../util/forceReflow';
import generateUniqueId from '../../../util/generateUniqueId';
import { omit } from '../../../util/iteratees';
import { getIsKeyboardShortcut } from '../../../util/keyboardShortcuts';
import { cancelVideoProcessing, requestVideoProcessing } from '../../../util/launchVideoProcessingWorker';
import * as mediaLoader from '../../../util/mediaLoader';
import { resolveTransitionName } from '../../../util/resolveTransitionName';
import { formatFileSize, getUtf8Length } from '../../../util/text/textFormat';
import { exportEditedMedia } from '../../../util/videoProcessingQueue';
import { REM } from '../../common/helpers/mediaDimensions';
import {
  discardMediaEditorGhost,
  fadeOutMediaEditorGhost,
  getMediaViewerMedia,
  landGhostInMediaEditor,
  prepareMediaEditorGhost,
} from '../../mediaViewer/helpers/ghostAnimation';
import { buildRichMessageFromFormatted } from '../textInput/richText';
import { renderCoverImage } from './export/exportCover';
import { exportImage, getExtensionFromMimeType } from './export/exportImage';
import { renderVideoElementFrame } from './export/renderVideoElementFrame';
import { checkCanEncodeAac, checkCanEncodeVideo } from './export/videoCapabilities';
import {
  estimateVideoSize,
  getAudioBitrateEstimate,
  getAvailableLevels,
  getAvatarSize,
  getCropSize,
  getGifLevel,
  getMaxLevel,
  getOriginalLevel,
  getOutputFrameRate,
  getOutputSize,
  getPhotoGifProcessing,
  getVideoBitrate,
} from './export/videoQuality';
import { getCanRenderAdjustments } from './render/adjustments/adjustmentsProgram';
import { hasColorAdjustments } from './render/adjustments/values';
import {
  hasAnimatedStickers, hasMissingStickerFrames, loadLayerFrames,
} from './render/layerFrames';
import {
  closeLayerFrames, getIsLayerVisible, layoutText, TEXT_FONTS,
} from './render/layers';
import { getStoryBackground } from './render/storyBackground';
import { fitCropToMaxSide, getEffectiveDimensions } from './render/transform';
import { buildStoryMediaAreas, getIsViewerDrawnArea, transformRetainedAreas } from './story/mediaAreas';
import { checkStoryWidgetLimits, createWidgetLayer } from './story/storyWidgets';
import { getRotationZoom, getTotalRotation } from './crop';
import {
  applyCrop, applyTrim, buildRetainedAreasTransform, clampCoverTime, computeStoryFrameAfterTurn,
  createAvatarVideoDocument, createEditDocument, createStoryEditDocument, EMPTY_EDIT_DOCUMENT, getAttachedStickers,
  getVideoProcessingMode, hasPictureEdits, turnStoryFrameAroundMedia,
} from './editDocument';
import { getAvailableTabs } from './tabs';

import useSelector from '../../../hooks/data/useSelector';
import useAppLayout from '../../../hooks/useAppLayout';
import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useLayoutEffectWithPrevDeps from '../../../hooks/useLayoutEffectWithPrevDeps';
import useMedia from '../../../hooks/useMedia';
import { dispatchPriorityPlaybackEvent } from '../../../hooks/usePriorityPlaybackCheck';
import useResizeObserver from '../../../hooks/useResizeObserver';
import useShowTransition from '../../../hooks/useShowTransition';
import useWindow from '../../../hooks/useWindow';
import useRichEditor from '../../middle/composer/hooks/useRichEditor';
import { PREDEFINED_COLORS } from './hooks/useColorPicker';
import useCropper from './hooks/useCropper';
import useDisplaySize from './hooks/useDisplaySize';
import useDrawing, { DEFAULT_BRUSH_SIZE } from './hooks/useDrawing';
import useEditHistory from './hooks/useEditHistory';
import useEditorPreview from './hooks/useEditorPreview';
import useMediaSource, { getKnownMediaSize } from './hooks/useMediaSource';
import useStoryFraming from './hooks/useStoryFraming';
import useVideoPlayback from './hooks/useVideoPlayback';

import Icon from '../../common/icons/Icon';
import Button from '../Button';
import ConfirmDialog from '../ConfirmDialog';
import FloatingActionButton from '../FloatingActionButton';
import Portal from '../Portal';
import ShowTransition from '../ShowTransition';
import Spinner from '../Spinner';
import TabList from '../TabList';
import Transition from '../Transition';
import CropOverlay from './canvas/CropOverlay';
import LayersOverlay from './canvas/LayersOverlay';
import RotationSlider from './canvas/RotationSlider';
import ReactionWidgetMenu from './story/ReactionWidgetMenu';
import StoryCaptionBar from './story/StoryCaptionBar';
import StoryMusicTimeline from './story/StoryMusicTimeline';
import TrackVolumeMenu from './story/TrackVolumeMenu';
import VideoControls from './video/VideoControls';
import Modal, {
  ModalFooterActions, ModalHeader, ModalTitle,
} from '@gili/modal/Modal';

import styles from './MediaEditor.module.scss';

type MediaEditorSource = {
  blobUrl: string;
  mimeType: string;
  filename: string;
};

export type MediaEditorResult = {
  kind: 'photo';
  file: File;
  editState: MediaEditState;
  gifProcessing?: VideoProcessingParams;
} | {
  kind: 'video';
  editState: MediaEditState;
  processing?: VideoProcessingParams;
  qualityLevel?: VideoQualityLevel;
  outputSize: Size;
  outputDuration: number;
  previewBlob?: Blob;
  cover?: { blob: Blob; width: number; height: number };
  isGif?: boolean;
} | {
  kind: 'avatar';
  avatar: ApiAvatarUpload;
} | MediaEditorStoryResult;

type StoryEditorOptions = {
  peerId: string;
  period?: number;
  caption?: ApiFormattedText;
  isEditing?: boolean;
  retainedAreas?: ApiMediaArea[];
  isDraft?: boolean;
  initialWidget?: StoryWidget;
  music?: ApiAudio;
  draftMusic?: { audioId: string; trim: MediaTrim; blobUrl: string };
};

export type OwnProps = {
  isOpen: boolean;
  isInactive?: boolean;
  source?: MediaEditorSource;
  sourceSizeHint?: Size;
  hasOriginGhost?: boolean;
  initialVideoTime?: number;
  initialEditState?: MediaEditState;
  initialQualityLevel?: VideoQualityLevel;
  canSetCover?: boolean;
  canSendGifs?: boolean;
  isAsFile?: boolean;
  lockedAspectRatio?: number;
  avatarShape?: AvatarShape;
  isOwnAvatar?: boolean;
  initialCoverTime?: number;
  chatId?: string;
  story?: StoryEditorOptions;
  onClose: VoidFunction;
  onApply: (result: MediaEditorResult) => void;
  onSaveDraft?: (draft: MediaEditorStoryDraft) => Promise<boolean>;
  onDeleteDraft?: NoneToVoidFunction;
};

type VideoFrameRequest = {
  time: number;
  doc: MediaEditDocument;
  maxSide: number;
  quality: number;
  outputFrameRate?: number;
  layerFrames?: LayerFrames;
};

type RenderedFrame = {
  blob: Blob;
  width: number;
  height: number;
  time: number;
};

type CropTransition = 'enter' | 'leave';

type TransformAnimation = { kind: 'rotate' | 'flip' };

type StartTransforms = { canvas: string; layers: string };

type StoryTurn = { rotation: number; scale: number; cancel: NoneToVoidFunction };

type GhostPhase = 'flying' | 'landed' | 'revealing' | 'done';

const DEFAULT_FRAME_RATE = 30;
const DEFAULT_DRAW_COLOR = PREDEFINED_COLORS[1];
const THUMB_QUALITY = 0.8;
const CONTROLS_RESERVED_HEIGHT = 6.5 * REM;
const VIDEO_COVER_CONTROLS_RESERVED_HEIGHT = 7 * REM;
const AVATAR_VIDEO_CONTROLS_RESERVED_HEIGHT = 13.5 * REM;
const MUSIC_TIMELINE_HEIGHT = 3.5 * REM;
const CANVAS_BORDER_RADIUS = 0.25 * REM;
// The plate of a reposted post sits low on the frame, under the post media
const INITIAL_WIDGET_POSITION = 0.85;
const CANVAS_ANIMATION_FALLBACK = 1000;
const QUARTER_TURN_DEGREES = 90;
const GHOST_LANDING_MAX_WAIT = 1500;
const GHOST_HOLD_MAX_WAIT = 3000;
const LOADING_MAX_WAIT = 1000;
const MUTE_NOTIFICATION_ID = 'mediaEditorMute';
const DEFAULT_TEXT_SETTINGS: TextSettings = {
  font: 'roboto', style: 'plain', align: 'center', color: '#FFFFFF', size: 0.06,
};
const DEFAULT_DRAW_SETTINGS: DrawSettings = { tool: 'pen', color: DEFAULT_DRAW_COLOR, size: DEFAULT_BRUSH_SIZE };
const EMPTY_LAYERS: EditorLayer[] = [];
const STORY_VIDEO_OUTPUT_SIZE: Size = { width: STORY_SMALL_FRAME_WIDTH, height: STORY_SMALL_FRAME_HEIGHT };

function waitForCanvasAnimationEnd(
  canvas: HTMLCanvasElement, eventType: 'animationend' | 'transitionend', onEnd: NoneToVoidFunction,
) {
  const handleEnd = (e: Event) => {
    if (e.target === canvas) onEnd();
  };

  canvas.addEventListener(eventType, handleEnd);
  const timeout = window.setTimeout(onEnd, CANVAS_ANIMATION_FALLBACK);

  return () => {
    canvas.removeEventListener(eventType, handleEnd);
    clearTimeout(timeout);
  };
}

// A story video that is already an upright H.264 MP4 of a story size is only remuxed, the rest is reencoded to 720×1280
function getStoryVideoProcessingMode(doc: MediaEditDocument, size: Size, blob: Blob, probe?: VideoProbe) {
  const mode = getVideoProcessingMode(doc, size);
  if (mode === 'transcode' || (probe?.audioHandling === 'transcode' && !doc.isMuted)) return 'transcode';

  const isStorySize = getIsStoryFrameSize(size) && blob.size <= STORY_VIDEO_PASSTHROUGH_MAX_SIZE;
  const isUprightH264 = probe?.videoCodec === 'avc' && !probe.rotation;
  return isStorySize && isUprightH264 && blob.type === 'video/mp4' ? 'remux' : 'transcode';
}

function getIsStoryFrameSize({ width, height }: Size) {
  return (width === STORY_FRAME_WIDTH && height === STORY_FRAME_HEIGHT)
    || (width === STORY_SMALL_FRAME_WIDTH && height === STORY_SMALL_FRAME_HEIGHT);
}

// Like Telegram Desktop, a smaller source is published in the smaller story size
function getStoryPhotoSize({ width, height }: Size): Size {
  return Math.max(width, height) >= STORY_FRAME_HEIGHT
    ? { width: STORY_FRAME_WIDTH, height: STORY_FRAME_HEIGHT }
    : STORY_VIDEO_OUTPUT_SIZE;
}

const MediaEditor = ({
  isOpen,
  isInactive,
  source: editorSource,
  sourceSizeHint,
  hasOriginGhost,
  initialVideoTime,
  initialEditState,
  initialQualityLevel,
  canSetCover,
  canSendGifs,
  isAsFile,
  lockedAspectRatio,
  avatarShape,
  isOwnAvatar,
  initialCoverTime,
  chatId,
  story,
  onClose,
  onApply,
  onSaveDraft,
  onDeleteDraft,
}: OwnProps) => {
  const {
    closeMediaViewer, showNotification, loadRecentStickers, loadFeaturedStickers, loadEmojiStickerGroups,
    updateMediaEditorSettings,
  } = getActions();

  const lang = useLang();
  const renderingWindow = useWindow();
  const { isMobile } = useAppLayout();
  const captionEditor = useRichEditor();
  const animationLevel = useSelector(selectAnimationLevel);
  const canAnimateInterface = useSelector(selectCanAnimateInterface);
  const currentUserId = useSelector(selectCurrentUserId);

  const {
    ref: rootRef,
    shouldRender,
  } = useShowTransition({
    isOpen,
    withShouldRender: true,
  });

  const transitionRef = useRef<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>();
  const canvasAreaRef = useRef<HTMLDivElement>();
  const canvasContainerRef = useRef<HTMLDivElement>();
  const captionBarRef = useRef<HTMLDivElement>();
  const storyTextEditorRef = useRef<HTMLDivElement>();

  const isVideo = Boolean(editorSource && SUPPORTED_VIDEO_CONTENT_TYPES.has(editorSource.mimeType));
  const isAvatar = Boolean(avatarShape);
  const isStory = Boolean(story);
  const isMobileStory = isStory && isMobile;

  const [captionBarHeight, setCaptionBarHeight] = useState(0);
  const [storyPeriod, setStoryPeriod] = useState(story?.period ?? STORY_DEFAULT_PERIOD);
  const initialCaptionRef = useRef<ApiFormattedText>();
  useResizeObserver(captionBarRef, (entry) => {
    setCaptionBarHeight(entry.borderBoxSize[0].blockSize);
  }, !shouldRender || !isStory);
  const fixedAspectRatio = isAvatar ? 1 : isStory ? STORY_FRAME_WIDTH / STORY_FRAME_HEIGHT : lockedAspectRatio;
  const defaultTabId: EditorTabId = fixedAspectRatio && !isVideo && !isMobileStory ? 'crop' : 'adjust';
  const [activeTabId, setActiveTabId] = useState<EditorTabId>(defaultTabId);
  const [isMobileStoryToolOpen, setIsMobileStoryToolOpen] = useState(false);
  const mobileStoryToolStateRef = useRef<MediaEditState>();

  const [ghostPhase, setGhostPhase] = useState<GhostPhase | undefined>();
  const [isAboveMediaViewer, setIsAboveMediaViewer] = useState(false);
  const [cropTransition, setCropTransition] = useState<CropTransition | undefined>();
  const [transformAnimation, setTransformAnimation] = useState<TransformAnimation | undefined>();
  const isTransformAnimating = Boolean(transformAnimation);
  const getStartTransformsRef = useRef<(displaySize: Size) => StartTransforms>();
  const layersFrameRef = useRef<HTMLDivElement>();
  const storyTurnCropRef = useRef<CropState>();
  const pendingStoryTurnRef = useRef<{ rotation: number; cropperWidth: number }>();
  const storyTurnRef = useRef<StoryTurn>();
  const [drawSettings, setDrawSettings] = useState<DrawSettings>(DEFAULT_DRAW_SETTINGS);

  const editorSourceUrl = editorSource?.blobUrl;
  const { source, isError: isSourceError } = useMediaSource(
    isOpen ? editorSourceUrl : undefined, editorSource?.mimeType, initialVideoTime,
  );

  const sourceSize = useCurrentOrPrev(source?.size, true, isOpen);
  const layoutSourceSize = sourceSize
    ?? (editorSourceUrl ? getKnownMediaSize(editorSourceUrl) : undefined) ?? sourceSizeHint;
  const videoSource = source?.kind === 'video' ? source : undefined;
  const probe = videoSource?.probe;
  const duration = probe?.duration ?? videoSource?.frame.duration ?? 0;
  const frameRate = probe?.frameRate || DEFAULT_FRAME_RATE;

  const {
    doc,
    presentDoc,
    canUndo,
    canRedo,
    getDoc,
    preview,
    commit,
    undo,
    redo,
    reset,
    restore,
    getEditState,
  } = useEditHistory(EMPTY_EDIT_DOCUMENT);
  const { crop } = doc;

  const [canEncodeVideo, setCanEncodeVideo] = useState<boolean | undefined>();
  const encodedSize = layoutSourceSize && (isVideo || canSendGifs || isAvatar || isStory) ? (
    isAvatar ? getAvatarSize(layoutSourceSize)
      : isStory ? STORY_VIDEO_OUTPUT_SIZE
        : getOutputSize(layoutSourceSize, 'transcode', isVideo ? undefined : getGifLevel(layoutSourceSize))
  ) : undefined;
  const encodedWidth = encodedSize?.width;
  const encodedHeight = encodedSize?.height;
  useEffect(() => {
    setCanEncodeVideo(undefined);
    if (!encodedWidth || !encodedHeight) return undefined;

    let isCancelled = false;
    void checkCanEncodeVideo({ width: encodedWidth, height: encodedHeight }).then((canEncode) => {
      if (!isCancelled) setCanEncodeVideo(canEncode);
    });

    return () => {
      isCancelled = true;
    };
  }, [encodedWidth, encodedHeight]);

  const isVideoTooLarge = Boolean(videoSource && (
    videoSource.blob.size > MAX_EDITABLE_VIDEO_SOURCE_SIZE
    || videoSource.size.width * videoSource.size.height > MAX_EDITABLE_VIDEO_PIXELS
  ));
  const isAudioUnsupported = probe?.audioHandling === 'unsupported';
  const canProcessVideo = Boolean(
    probe?.canDecodeVideo && canEncodeVideo && !isVideoTooLarge && (!isAudioUnsupported || doc.isMuted),
  );
  const isVideoSupportPending = isVideo && !isSourceError
    && (!videoSource || videoSource.isProbing || canEncodeVideo === undefined);
  const shouldShowProcessingTools = canProcessVideo || isVideoSupportPending;
  const canConvertToGif = Boolean(isVideo && canSendGifs && probe && videoSource && (
    !getGifLevel(videoSource.size) || (probe.canDecodeVideo && canEncodeVideo && !isVideoTooLarge)
  ));
  const isTooLargeForGif = Boolean(videoSource && videoSource.blob.size > VIDEO_GIF_MAX_SOURCE_SIZE);
  const canSendAsGif = canConvertToGif && !isTooLargeForGif;
  const isGif = Boolean(canSendAsGif && doc.isGif);
  const canPhotoAnimate = Boolean(!isVideo && (canSendGifs || isAvatar || isStory) && canEncodeVideo !== false);

  const canAddStickers = Boolean(chatId || ((isAvatar || isStory) && currentUserId));
  const availableTabs = useMemo(() => getAvailableTabs({
    isVideo, canProcessVideo: shouldShowProcessingTools, canAddStickers,
  }), [isVideo, shouldShowProcessingTools, canAddStickers]);
  const activeTab = availableTabs.find((tab) => tab.id === activeTabId) || availableTabs[0];
  const activeTabIndex = availableTabs.indexOf(activeTab);
  const isCropMode = Boolean(activeTab.isCropMode) && !isStory;
  const isStoryFraming = isStory && Boolean(activeTab.isCropMode);
  const isCropView = isCropMode || cropTransition === 'leave';
  const isDrawMode = activeTab.id === 'draw';
  const canDraw = isDrawMode && !isCropView;
  const isAdjustMode = activeTab.id === 'adjust';
  const isTextMode = activeTab.id === 'text';
  const isLayerMode = isTextMode || activeTab.id === 'stickers';
  const isCoverAvailable = Boolean(isVideo && canSetCover && !isGif);
  // A video keeps its own timeline, and the music one goes above it
  const musicTimelineHeight = isVideo && story?.music ? MUSIC_TIMELINE_HEIGHT : 0;
  const reservedHeight = (isVideo && isAvatar ? AVATAR_VIDEO_CONTROLS_RESERVED_HEIGHT
    : isVideo && canSetCover ? VIDEO_COVER_CONTROLS_RESERVED_HEIGHT : CONTROLS_RESERVED_HEIGHT)
  + captionBarHeight + musicTimelineHeight;
  const canAnimate = animationLevel > 0 && canAnimateInterface;

  const tabs = useMemo(() => availableTabs.map((tab) => ({
    title: <Icon name={tab.icon} role="img" ariaLabel={lang(tab.labelKey)} />,
  })), [availableTabs, lang]);

  useEffect(() => (isOpen ? dispatchPriorityPlaybackEvent() : undefined), [isOpen]);
  useEffect(() => (isOpen ? enterDarkModalScope() : undefined), [isOpen]);

  useEffect(() => {
    if (!isOpen || !canAddStickers) return;

    loadRecentStickers();
    loadFeaturedStickers();
    loadEmojiStickerGroups();
  }, [isOpen, canAddStickers]);

  const [isShowingOriginal, setIsShowingOriginal] = useState(false);
  const [isDiscardDialogOpen, openDiscardDialog, closeDiscardDialog] = useFlag();
  const [isSavingDraft, markSavingDraft, unmarkSavingDraft] = useFlag();
  const initialDocRef = useRef<MediaEditDocument>();
  const hasAdjustments = hasColorAdjustments(doc);
  const previewDoc = useMemo(() => (
    isShowingOriginal ? { ...doc, adjustments: undefined, tint: undefined, curves: undefined } : doc
  ), [doc, isShowingOriginal]);

  const [textSettings, setTextSettings] = useState<TextSettings>(DEFAULT_TEXT_SETTINGS);
  const [selectedLayerId, setSelectedLayerId] = useState<string | undefined>();
  const [editingLayerId, setEditingLayerId] = useState<string | undefined>();
  const editingLayerIdRef = useRef<string>();
  const layers = doc.layers ?? EMPTY_LAYERS;
  const [reactionWidgetMenu, setReactionWidgetMenu] = useState<ReactionWidgetMenuState & { layerId: string }>();
  const reactionWidgetLayer = reactionWidgetMenu && layers.find(({ id }) => id === reactionWidgetMenu.layerId);
  const reactionWidget = reactionWidgetLayer?.widget?.type === 'reaction' ? reactionWidgetLayer.widget : undefined;
  useEffect(() => {
    if (reactionWidgetMenu && !reactionWidget) setReactionWidgetMenu(undefined);
  }, [reactionWidgetMenu, reactionWidget]);
  const selectedText = layers.find((layer) => layer.id === selectedLayerId)?.text;
  const panelTextSettings = useMemo(
    () => (selectedText ? omit(selectedText, ['value']) : textSettings),
    [selectedText, textSettings],
  );

  const [coverImageSource, setCoverImageSource] = useState<MediaEditorSource | undefined>();
  const [coverThumbUrl, setCoverThumbUrl] = useState<string | undefined>();
  const createdCoverUrlsRef = useRef<string[]>([]);
  const savedFileUrlsRef = useRef<string[]>([]);
  const sessionTokenRef = useRef(0);
  const isStoryApplyingRef = useRef(false);
  const [isExporting, setIsExporting] = useState(false);
  const exportCallbackRef = useRef<CancellableCallback>();

  const canMute = Boolean(probe && videoSource && !isAvatar);
  // Avatars and stories always re-encode video, so they can't take it as is
  const isVideoBlocked = (isAvatar || isStory) && isVideo && !canProcessVideo;
  const isAvatarVideoUnsupported = isAvatar && isVideoBlocked
    && !isVideoSupportPending && !isSourceError && !isVideoTooLarge;
  const isRestricted = Boolean(
    !isVideoBlocked && probe && !isVideoSupportPending && !canProcessVideo && !isVideoTooLarge && !isAudioUnsupported,
  );
  const storyRejectionKey = !isStory ? undefined
    : isSourceError ? 'StoryInvalidFile'
      : isVideo && videoSource && !isVideoSupportPending
        && (canEncodeVideo === false || !probe?.canDecodeVideo) ? 'StoryVideoUnsupported'
        : undefined;

  useEffect(() => {
    if (!storyRejectionKey) return;

    showNotification({ message: { key: storyRejectionKey } });
    onClose();
  }, [storyRejectionKey, onClose]);
  const restrictedNoteKey = !isRestricted ? undefined
    : isCoverAvailable && canMute ? 'VideoEditingUnsupportedCoverMute'
      : isCoverAvailable ? 'VideoEditingUnsupportedCover'
        : canMute ? 'VideoEditingUnsupportedMute' : undefined;

  const handleToggleMute = useLastCallback(() => {
    finishPendingEdits();
    const currentDoc = getDoc();
    if (!currentDoc.isMuted) {
      commit({ ...currentDoc, isMuted: true, isGif: undefined });
      showNotification({
        localId: MUTE_NOTIFICATION_ID,
        message: canConvertToGif && isTooLargeForGif
          ? { key: 'EditorMutedGifTooLarge', variables: { size: formatFileSize(lang, VIDEO_GIF_MAX_SOURCE_SIZE, 0) } }
          : { key: 'EditorMutedHint' },
      });
    } else if (canSendAsGif && !isGif) {
      commit({ ...currentDoc, isGif: true });
      showNotification({ localId: MUTE_NOTIFICATION_ID, message: { key: 'EditorGifHint' } });
    } else {
      commit({ ...currentDoc, isMuted: undefined, isGif: undefined });
      showNotification({ localId: MUTE_NOTIFICATION_ID, message: { key: 'EditorUnmutedHint' } });
    }
  });

  const hasGhost = Boolean(hasOriginGhost && isOpen) || (isAboveMediaViewer && !isStory);
  const isCanvasHiddenForGhost = (hasGhost && !ghostPhase) || ghostPhase === 'flying' || ghostPhase === 'landed';
  const isGhostShown = isCanvasHiddenForGhost || ghostPhase === 'revealing';
  const [isScrubbing, startScrubbing, stopScrubbing] = useFlag();

  const {
    isPlaying,
    isPausedByUser,
    getCurrentTime,
    toggle: togglePlayback,
    seek,
  } = useVideoPlayback({
    video: videoSource?.frame,
    duration,
    frameRate,
    trim: doc.trim,
    isActive: isOpen && !isInactive && !isGhostShown && !coverImageSource && !isScrubbing && !isDiscardDialogOpen,
    onToggleMute: canMute ? handleToggleMute : undefined,
  });

  useEffect(() => {
    if (videoSource) videoSource.frame.muted = Boolean(doc.isMuted);
  }, [videoSource, doc.isMuted]);

  const [qualityLevel, setQualityLevel] = useState<VideoQualityLevel | undefined>();
  const cropSize = useMemo(() => getCropSize(crop), [crop]);
  const drawnRetainedAreas = useMemo(() => story?.retainedAreas?.filter(getIsViewerDrawnArea), [story?.retainedAreas]);
  const drawnRetainedAreasTransform = useMemo(() => (drawnRetainedAreas?.length && sourceSize
    ? buildRetainedAreasTransform(crop, sourceSize)
    : undefined), [drawnRetainedAreas, sourceSize, crop]);
  const canChooseQuality = canProcessVideo && !isAsFile && !isAvatar && !isStory;
  const isProcessed = videoSource ? getVideoProcessingMode(doc, videoSource.size) !== 'none' : false;
  const qualityLevels = useMemo(() => (
    canChooseQuality ? getAvailableLevels(cropSize, isProcessed) : []
  ), [canChooseQuality, cropSize, isProcessed]);
  const userQualityLevel = qualityLevel && qualityLevels.includes(qualityLevel) ? qualityLevel : undefined;
  const effectiveQualityLevel = isGif ? getGifLevel(cropSize)
    : userQualityLevel ?? (canProcessVideo && isProcessed ? getMaxLevel(cropSize) : undefined);

  const shouldTranscodeAudio = probe?.audioHandling === 'transcode';
  const processingMode = !videoSource ? 'none'
    : isAvatar ? 'transcode'
      : isStory ? getStoryVideoProcessingMode(doc, videoSource.size, videoSource.blob, probe)
        : getVideoProcessingMode(doc, videoSource.size, effectiveQualityLevel, shouldTranscodeAudio);
  const outputSize = useMemo(() => (
    isAvatar ? getAvatarSize(cropSize)
      : isStory && processingMode === 'transcode' ? STORY_VIDEO_OUTPUT_SIZE
        : getOutputSize(cropSize, processingMode, effectiveQualityLevel)
  ), [isAvatar, isStory, cropSize, processingMode, effectiveQualityLevel]);
  const outputDuration = doc.trim ? doc.trim.end - doc.trim.start : duration;

  const storyMusic = source ? story?.music : undefined;
  const draftMusic = story?.draftMusic?.audioId === storyMusic?.id ? story?.draftMusic : undefined;
  const musicMediaHash = storyMusic && !draftMusic ? getAudioMediaHash(storyMusic, 'download') : undefined;
  const loadedMusicUrl = useMedia(musicMediaHash);
  const musicBlobUrl = draftMusic?.blobUrl ?? loadedMusicUrl;
  // Music can't outlast the video it plays over
  const maxMusicDuration = Math.min(STORY_MUSIC_MAX_DURATION, outputDuration || Infinity);
  const [musicFragment, setMusicFragment] = useState<{ id: string; trim: MediaTrim } | undefined>();
  const musicTrim = useMemo(() => {
    if (!storyMusic) return undefined;
    const { start, end } = musicFragment?.id === storyMusic.id
      ? musicFragment.trim : { start: 0, end: storyMusic.duration };
    return { start, end: Math.min(end, start + maxMusicDuration) };
  }, [storyMusic, musicFragment, maxMusicDuration]);

  const handleMusicTrimChange = useLastCallback((trim: MediaTrim) => {
    setMusicFragment({ id: storyMusic!.id, trim });
  });

  // The preview plays the tracks at the shares they get in the export
  const hasVideoSound = Boolean(videoSource) && !doc.isMuted && probe?.audioHandling !== 'none';
  const trackShare = storyMusic && hasVideoSound ? 1 / 2 : 1;

  useEffect(() => {
    if (videoSource) videoSource.frame.volume = (doc.volume ?? 1) * trackShare;
  }, [videoSource, doc.volume, trackShare]);

  const [volumeMenu, setVolumeMenu] = useState<{ isMusic?: true; anchor: IAnchorPosition }>();

  const handleVideoVolumeMenu = useLastCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setVolumeMenu({ anchor: { x: e.clientX, y: e.clientY } });
  });

  const handleMusicVolumeMenu = useLastCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setVolumeMenu({ isMusic: true, anchor: { x: e.clientX, y: e.clientY } });
  });

  const handleVolumeChange = useLastCallback((value: number) => {
    const currentDoc = getDoc();
    const volume = value === 1 ? undefined : value;
    if (volumeMenu?.isMusic) {
      preview({ ...currentDoc, musicVolume: volume });
      return;
    }

    // Zero volume is the mute of the video, and turning a muted video up brings its sound back like in Telegram for iOS
    preview(value
      ? { ...currentDoc, volume, isMuted: undefined, isGif: undefined }
      : { ...currentDoc, volume: undefined, isMuted: true, isGif: undefined });
  });

  const handleVolumeMenuClose = useLastCallback(() => {
    setVolumeMenu(undefined);
    commit(getDoc());
  });

  const fetchMusicBlob = useLastCallback(async () => {
    const url = musicBlobUrl ?? (musicMediaHash && await mediaLoader.fetch(musicMediaHash, ApiMediaFormat.BlobUrl));
    return url ? fetchBlob(url).catch(() => undefined) : undefined;
  });
  const outputFrameRate = isAvatar ? Math.min(frameRate, AVATAR_VIDEO_MAX_FRAME_RATE)
    : isStory ? Math.min(frameRate, STORY_VIDEO_MAX_FRAME_RATE)
      : getOutputFrameRate(frameRate, effectiveQualityLevel);
  const videoBitrate = probe ? getVideoBitrate(outputSize, outputFrameRate, probe.videoBitrate) : 0;
  const estimatedSize = probe && videoSource ? estimateVideoSize({
    mode: processingMode,
    sourceSize: videoSource.blob.size,
    duration,
    outputDuration,
    videoBitrate,
    audioBitrate: doc.isMuted ? 0 : getAudioBitrateEstimate(probe.audioBitrate, probe.audioHandling === 'transcode'),
    discardedAudioBitrate: doc.isMuted ? probe.audioBitrate || 0 : 0,
  }) : 0;
  const isResultTooLarge = processingMode !== 'none' && estimatedSize > MAX_EDITABLE_VIDEO_OUTPUT_SIZE;
  const isAudioLost = isAudioUnsupported && !doc.isMuted && processingMode !== 'none';
  const isSaveDisabled = isResultTooLarge || isAudioLost || isVideoBlocked || isVideoSupportPending;
  const isQualityChanged = !isVideoSupportPending && userQualityLevel !== initialQualityLevel;
  const isDirty = doc !== initialDocRef.current || isQualityChanged;

  const videoQuality = useMemo((): VideoQualityControl | undefined => (qualityLevels.length ? {
    levels: qualityLevels,
    level: effectiveQualityLevel,
    originalLevel: getOriginalLevel(cropSize, isProcessed),
    outputSize,
    estimatedSize,
    isGif,
    onChange: setQualityLevel,
  } : undefined), [
    qualityLevels, cropSize, isProcessed, effectiveQualityLevel, outputSize, estimatedSize, isGif,
  ]);

  // Before the media loads, the canvas is laid out from the expected size and edits, so the ghost can land
  const layoutCrop = crop.cropperWidth ? crop : initialEditState?.document.crop;
  const layoutQuarterTurns = layoutCrop?.quarterTurns ?? 0;
  const layoutFrameWidth = isStory ? layoutCrop?.cropperWidth || STORY_FRAME_WIDTH : 0;
  const layoutFrameHeight = isStory ? layoutCrop?.cropperHeight || STORY_FRAME_HEIGHT : 0;
  const effectiveDims = useMemo(() => {
    if (isStory) return { width: layoutFrameWidth, height: layoutFrameHeight };
    if (!layoutSourceSize) return { width: 0, height: 0 };
    return getEffectiveDimensions(layoutSourceSize.width, layoutSourceSize.height, layoutQuarterTurns);
  }, [isStory, layoutFrameWidth, layoutFrameHeight, layoutSourceSize, layoutQuarterTurns]);

  // Display size hook - must be called before useCropper and useEditorPreview
  const { displaySize, displayScale } = useDisplaySize({
    canvasAreaRef,
    imageWidth: effectiveDims.width,
    imageHeight: effectiveDims.height,
    reservedHeight: isMobileStory ? 0 : reservedHeight,
    canUpscale: isStory,
    isDisabled: !shouldRender,
  });

  const layerDisplaySize = useMemo(() => (layoutCrop ? {
    width: layoutCrop.cropperWidth * displayScale,
    height: layoutCrop.cropperHeight * displayScale,
  } : displaySize), [layoutCrop, displayScale, displaySize]);

  const isContentReady = Boolean(isSourceError)
    || ((!isVideoSupportPending || (isStory && Boolean(videoSource)))
      && displaySize.width > 0 && crop.cropperWidth > 0);
  const [isRevealed, setIsRevealed] = useState(false);
  const isLoading = !isContentReady && !isRevealed;
  useEffect(() => {
    if (!isOpen) {
      setIsRevealed(false);
      return undefined;
    }
    if (isContentReady) {
      setIsRevealed(true);
      return undefined;
    }

    const timeout = window.setTimeout(() => setIsRevealed(true), LOADING_MAX_WAIT);
    return () => clearTimeout(timeout);
  }, [isOpen, isContentReady]);

  // Get display coordinates for cropper
  const getDisplayCoordinates = useLastCallback((e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    const { x: clientX, y: clientY } = getPointerPosition(e);

    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  });

  const getCrop = useLastCallback(() => getDoc().crop);

  const handlePreviewCrop = useLastCallback((newCrop: CropState) => {
    preview(applyCrop(getDoc(), newCrop, sourceSize!));
  });

  const handleCommitCrop = useLastCallback((newCrop: CropState) => {
    commit(applyCrop(getDoc(), newCrop, sourceSize!));
  });

  const {
    handleCropperDragStart,
    handleCornerResizeStart,
    handleRotationChange,
    handleRotationChangeEnd,
    handleQuarterRotate,
    handleFlip,
  } = useCropper({
    sourceSize,
    displayScale,
    getDisplayCoordinates,
    lockedAspectRatio: fixedAspectRatio,
    getStoryFrame: isStory ? computeStoryFrameAfterTurn : undefined,
    getCrop,
    onPreview: handlePreviewCrop,
    onCommit: handleCommitCrop,
  });

  const getCanvasRect = useLastCallback(() => canvasRef.current?.getBoundingClientRect());
  const {
    handlePointerDown: handleFramingPointerDown,
    flushWheelZoom,
  } = useStoryFraming({
    isActive: isStoryFraming && shouldRender,
    containerRef: canvasContainerRef,
    sourceSize,
    getCanvasRect,
    getCrop,
    onPreview: handlePreviewCrop,
    onCommit: handleCommitCrop,
  });

  // Get canvas coordinates for drawing
  const getCanvasCoordinates = useLastCallback((e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    const { x: clientX, y: clientY } = getPointerPosition(e);
    const { cropperWidth, cropperHeight } = getCrop();

    const scaleX = cropperWidth / rect.width;
    const scaleY = cropperHeight / rect.height;

    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  });

  const inverseTransformPoint = useLastCallback((
    x: number, y: number,
    effCenterX: number, effCenterY: number,
    imgCenterX: number, imgCenterY: number,
    zoom: number,
  ) => {
    const rotation = getTotalRotation(crop);
    const { flipH } = crop;

    // Translate to effective center
    let tx = x - effCenterX;
    let ty = y - effCenterY;

    // Inverse rotation
    if (rotation !== 0) {
      const rad = (-rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const newX = tx * cos - ty * sin;
      const newY = tx * sin + ty * cos;
      tx = newX;
      ty = newY;
    }

    // Divide by zoom
    tx /= zoom;
    ty /= zoom;

    // Inverse flip
    if (flipH) tx = -tx;

    // Translate back to image center
    return { x: tx + imgCenterX, y: ty + imgCenterY };
  });

  const canvasToImageCoords = useLastCallback((canvasX: number, canvasY: number) => {
    const currentCrop = getCrop();
    const effectiveX = currentCrop.cropperX + canvasX;
    const effectiveY = currentCrop.cropperY + canvasY;

    if (!sourceSize || !isDrawMode) return { x: effectiveX, y: effectiveY };

    const { width: effW, height: effH } = getEffectiveDimensions(
      sourceSize.width, sourceSize.height, crop.quarterTurns,
    );
    const rotation = getTotalRotation(crop);
    const { flipH } = crop;
    const zoom = getRotationZoom(crop, sourceSize, Boolean(doc.background));

    if (rotation === 0 && !flipH && zoom === 1) {
      return { x: effectiveX, y: effectiveY };
    }

    return inverseTransformPoint(
      effectiveX, effectiveY,
      effW / 2, effH / 2,
      sourceSize.width / 2, sourceSize.height / 2,
      zoom,
    );
  });

  const handleDrawActionComplete = useLastCallback((action: DrawAction) => {
    const currentDoc = getDoc();
    commit({ ...currentDoc, paint: [...currentDoc.paint, action] });
  });

  const {
    currentDrawAction,
    handlePointerDown,
    resetDrawing,
  } = useDrawing({
    getCanvasCoordinates,
    canvasToImageCoords,
    settings: drawSettings,
    displayScale,
    onActionComplete: handleDrawActionComplete,
  });

  const canvasDisplaySize = isCropView ? displaySize : layerDisplaySize;
  // The preview shows the resolution of the selected quality, like the native editors
  const previewMaxPixelRatio = processingMode === 'transcode' && !isCropView && crop.cropperWidth
    && layerDisplaySize.width ? outputSize.width / layerDisplaySize.width : undefined;
  const { canvasSize, canvasCssSize, renderPreview } = useEditorPreview({
    canvasRef,
    frame: source?.frame,
    sourceSize,
    displaySize: canvasDisplaySize,
    doc: previewDoc,
    isCropMode: isCropView,
    currentAction: currentDrawAction,
    shouldRenderEveryFrame: isPlaying,
    maxPixelRatio: previewMaxPixelRatio,
    cropOverrideRef: storyTurnCropRef,
  });
  const hasCanvasFrame = Boolean(source) && crop.cropperWidth > 0 && canvasSize.width > 0;

  const handleScrubStart = useLastCallback(() => {
    finishPendingEdits();
    startScrubbing();
  });

  const handleTrimPreview = useLastCallback((trim: MediaTrim) => {
    preview(applyTrim(getDoc(), trim, duration, 1 / frameRate));
  });

  const handleTrimCommit = useLastCallback((trim: MediaTrim) => {
    commit(applyTrim(getDoc(), trim, duration, 1 / frameRate));
  });

  const handleCoverUseCurrentFrame = useLastCallback(() => {
    const currentDoc = getDoc();
    const { start, end } = currentDoc.trim ?? { start: 0, end: duration };
    const time = clampCoverTime(getCurrentTime(), start, end, 1 / frameRate);
    commit({ ...currentDoc, cover: { type: 'frame', time } });
  });

  const handleCoverClear = useLastCallback(() => {
    commit({ ...getDoc(), cover: undefined });
  });

  const handleAvatarCoverChange = useLastCallback((time: number) => {
    commit({ ...getDoc(), cover: { type: 'frame', time } });
  });

  const handleCoverFileChoose = useLastCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      showNotification({ message: { key: 'EditorCoverInvalidFile' } });
      return;
    }

    setCoverImageSource({ blobUrl: URL.createObjectURL(file), mimeType: file.type, filename: file.name });
  });

  const handleCoverDragOver = useLastCallback((e: React.DragEvent) => {
    e.preventDefault();
  });

  const handleCoverDrop = useLastCallback((e: React.DragEvent) => {
    const file = e.dataTransfer?.files[0];
    if (!file) return;

    e.preventDefault();
    handleCoverFileChoose(file);
  });

  const handleCoverImageClose = useLastCallback(() => {
    if (coverImageSource) URL.revokeObjectURL(coverImageSource.blobUrl);
    setCoverImageSource(undefined);
  });

  const handleCoverImageApply = useLastCallback((result: MediaEditorResult) => {
    if (result.kind !== 'photo') return;

    const blobUrl = URL.createObjectURL(result.file);
    createdCoverUrlsRef.current.push(blobUrl);
    commit({ ...getDoc(), cover: { type: 'image', blobUrl } });
  });

  // Covers that did not make it into the applied edit state are not owned by any attachment
  const revokeCreatedCoverUrls = useLastCallback((appliedEditState?: MediaEditState) => {
    const retainedUrls = new Set(appliedEditState ? getEditStateCoverUrls(appliedEditState) : []);
    createdCoverUrlsRef.current.forEach((url) => {
      if (!retainedUrls.has(url)) URL.revokeObjectURL(url);
    });
    createdCoverUrlsRef.current = [];
  });

  const renderVideoFrame = useLastCallback((request: VideoFrameRequest) => {
    if (!videoSource) return Promise.resolve(undefined);

    const params = { ...request, sourceSize: videoSource.size, mimeType: 'image/jpeg' };
    const frame = videoSource.probe?.canDecodeVideo
      ? requestVideoProcessing({ name: 'renderFrame', args: [videoSource.blob, params] }) as Promise<RenderedFrame>
      : renderVideoElementFrame(videoSource.frame.src, params);

    return frame.catch(() => undefined);
  });

  const { cover } = doc;
  const avatarCoverTime = cover?.type === 'frame' ? cover.time : undefined;
  const {
    cover: committedCover, crop: committedCrop, paint: committedPaint, layers: committedLayers,
    trim: committedTrim, adjustments, tint, curves,
  } = presentDoc;
  const coverThumbDoc = useMemo(() => ({
    crop: committedCrop,
    paint: committedPaint,
    layers: committedLayers,
    trim: committedTrim,
    adjustments,
    tint,
    curves,
  }), [committedCrop, committedPaint, committedLayers, committedTrim, adjustments, tint, curves]);
  const coverOutputFrameRate = isAvatar ? outputFrameRate : undefined;
  useEffect(() => {
    if (!committedCover || !videoSource) {
      setCoverThumbUrl(undefined);
      return undefined;
    }

    if (committedCover.type === 'image') {
      setCoverThumbUrl(committedCover.blobUrl);
      return undefined;
    }

    let thumbUrl: string | undefined;
    let isCancelled = false;
    void (async () => {
      const thumbSize = fitCropToMaxSide(coverThumbDoc.crop, VIDEO_THUMB_MAX_SIDE);
      const layerFrames = await loadLayerFrames(coverThumbDoc.layers, thumbSize, { shouldRenderText: true });
      const frame = isCancelled ? undefined : await renderVideoFrame({
        time: committedCover.time,
        doc: coverThumbDoc,
        maxSide: VIDEO_THUMB_MAX_SIDE,
        quality: THUMB_QUALITY,
        outputFrameRate: coverOutputFrameRate,
        layerFrames,
      });
      closeLayerFrames(layerFrames);
      if (isCancelled || !frame) return;
      thumbUrl = URL.createObjectURL(frame.blob);
      setCoverThumbUrl(thumbUrl);
    })();

    return () => {
      isCancelled = true;
      if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    };
  }, [committedCover, coverThumbDoc, coverOutputFrameRate, videoSource, renderVideoFrame]);

  const resetSession = useLastCallback(() => {
    revokeCreatedCoverUrls();
    reset(EMPTY_EDIT_DOCUMENT);
    initialDocRef.current = EMPTY_EDIT_DOCUMENT;
    resetDrawing();
    setActiveTabId(defaultTabId);
    setIsMobileStoryToolOpen(false);
    mobileStoryToolStateRef.current = undefined;
    setIsShowingOriginal(false);
    setSelectedLayerId(undefined);
    editingLayerIdRef.current = undefined;
    setEditingLayerId(undefined);
    setCropTransition(undefined);
    setTransformAnimation(undefined);
  });

  const restoreToolSettings = useLastCallback(() => {
    const { draw, text } = getGlobal().mediaEditorSettings ?? {};
    setDrawSettings(draw ?? DEFAULT_DRAW_SETTINGS);
    setTextSettings(text && TEXT_FONTS[text.font] ? text : DEFAULT_TEXT_SETTINGS);
  });

  useEffect(() => {
    if (shouldRender) {
      restoreToolSettings();
    } else {
      resetSession();
    }
  }, [shouldRender, resetSession, restoreToolSettings]);

  const handleDrawSettingsChange = useLastCallback((settings: DrawSettings, isPreview?: boolean) => {
    setDrawSettings(settings);
    if (!isPreview) updateMediaEditorSettings({ draw: settings });
  });

  // Reset state when editor opens
  useEffect(() => {
    if (isOpen && editorSourceUrl) {
      resetSession();
      savedFileUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      savedFileUrlsRef.current = [];
      setQualityLevel(initialQualityLevel);
      if (story) {
        captionEditor.setValue(story.caption && buildRichMessageFromFormatted(story.caption));
        initialCaptionRef.current = captionEditor.getAsFormatted();
        setStoryPeriod(story.period ?? STORY_DEFAULT_PERIOD);
        setMusicFragment(story.draftMusic && { id: story.draftMusic.audioId, trim: story.draftMusic.trim });
        // A control left focused under the editor would take the keys meant for it
        (renderingWindow.document.activeElement as HTMLElement | null)?.blur();
      }
      // Opened from the Media Viewer → morph its media into the canvas and fade in above it
      setIsAboveMediaViewer(!hasOriginGhost && Boolean(getMediaViewerMedia()));
    }
    // eslint-disable-next-line react-hooks-static-deps/exhaustive-deps
  }, [isOpen, editorSourceUrl]);

  useEffect(() => {
    sessionTokenRef.current++;
  }, [isOpen, editorSourceUrl]);

  useEffect(() => {
    if (!source) return;

    if (initialEditState) {
      restore(initialEditState);
    } else if (isStory) {
      const storyDoc = createStoryEditDocument(
        source.size, getStoryBackground(source.frame, source.size), source.kind === 'video' ? duration : undefined,
      );
      reset(story.initialWidget ? {
        ...storyDoc,
        layers: [{ ...createWidgetLayer(story.initialWidget), y: INITIAL_WIDGET_POSITION }],
      } : storyDoc);
    } else {
      reset(isAvatar && source.kind === 'video'
        ? createAvatarVideoDocument(source.size, duration, 1 / frameRate, initialCoverTime)
        : createEditDocument(source.size, fixedAspectRatio));
    }
    initialDocRef.current = getDoc();
    // eslint-disable-next-line react-hooks-static-deps/exhaustive-deps
  }, [source]);

  // While landing, promote the editor to the top layer (a manual popover) so it renders — and fades
  // in — above the still-open Media Viewer modal.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !isAboveMediaViewer) return undefined;

    root.popover = 'manual';
    if (!root.matches(':popover-open')) {
      root.showPopover();
    }

    return () => {
      if (root.matches(':popover-open')) {
        root.hidePopover();
      }
      root.removeAttribute('popover');
    };
  }, [isAboveMediaViewer, rootRef]);

  useLayoutEffect(() => {
    if (!isOpen) return undefined;

    return () => {
      discardMediaEditorGhost();
      setGhostPhase(undefined);
    };
  }, [isOpen]);

  const handleGhostLand = useLastCallback(() => {
    setGhostPhase('landed');
    if (!isAboveMediaViewer) return;

    // Only once the ghost has landed is the editor guaranteed to be opaque above the viewer
    setIsAboveMediaViewer(false);
    closeMediaViewer({ shouldLandInMediaEditor: true });
  });

  const { width: canvasCssWidth, height: canvasCssHeight } = canvasCssSize;

  // A ghost from the attachment flies as soon as the canvas is laid out, the one from the viewer waits for the content
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!hasGhost || ghostPhase || !canvas || !canvasCssWidth) return;
    if (isAboveMediaViewer && !isContentReady) return;

    setGhostPhase('flying');
    requestMeasure(() => {
      if (isAboveMediaViewer) {
        const media = getMediaViewerMedia();
        if (!media || !prepareMediaEditorGhost(media, true)) {
          handleGhostLand();
          return;
        }
      }

      landGhostInMediaEditor(canvas, handleGhostLand);
    });
  }, [hasGhost, ghostPhase, isAboveMediaViewer, isContentReady, canvasCssWidth, handleGhostLand]);

  useLayoutEffectWithPrevDeps(([prevCanvasCssWidth, prevCanvasCssHeight]) => {
    const canvas = canvasRef.current;
    if ((ghostPhase !== 'flying' && ghostPhase !== 'landed') || !canvas) return;
    if (canvasCssWidth === prevCanvasCssWidth && canvasCssHeight === prevCanvasCssHeight) return;

    setGhostPhase('flying');
    requestMeasure(() => landGhostInMediaEditor(canvas, handleGhostLand));
  }, [canvasCssWidth, canvasCssHeight, ghostPhase, handleGhostLand]);

  // The ghost holds the place until the canvas has its first frame, then fades out above the opaque canvas
  useEffect(() => {
    if (ghostPhase !== 'landed') return undefined;
    if (hasCanvasFrame || isSourceError) {
      setGhostPhase('revealing');
      return undefined;
    }

    const timeout = window.setTimeout(() => setGhostPhase('revealing'), GHOST_HOLD_MAX_WAIT);
    return () => clearTimeout(timeout);
  }, [ghostPhase, hasCanvasFrame, isSourceError]);

  useLayoutEffect(() => {
    if (ghostPhase === 'revealing') {
      fadeOutMediaEditorGhost(() => setGhostPhase('done'));
    }
  }, [ghostPhase]);

  // Reveal the canvas and drop the backdrop viewer even if the ghost never starts (e.g. image failed)
  useEffect(() => {
    if (!isAboveMediaViewer || ghostPhase) return undefined;

    const timeout = window.setTimeout(() => {
      setIsAboveMediaViewer(false);
      closeMediaViewer({ shouldLandInMediaEditor: true });
    }, GHOST_LANDING_MAX_WAIT);
    return () => clearTimeout(timeout);
  }, [isAboveMediaViewer, ghostPhase]);

  const cancelExport = useLastCallback(() => {
    if (!exportCallbackRef.current) return;

    cancelVideoProcessing(exportCallbackRef.current);
    finishExport();
  });

  useEffect(() => (isOpen ? cancelExport : undefined), [isOpen, cancelExport]);

  const getHasChanges = useLastCallback(() => {
    if (!isStory) return isDirty;

    const { music, draftMusic: initialMusic } = story;
    const isMusicChanged = music?.id !== initialMusic?.audioId
      || (musicFragment?.id === music?.id && !areDeepEqual(musicFragment?.trim, initialMusic?.trim));

    return isDirty || isMusicChanged || !areDeepEqual(captionEditor.getAsFormatted(), initialCaptionRef.current)
      || storyPeriod !== (story.period ?? STORY_DEFAULT_PERIOD);
  });

  const handleCloseRequest = useLastCallback(() => {
    if (isExporting) {
      cancelExport();
    } else if (onSaveDraft || getHasChanges()) {
      openDiscardDialog();
    } else {
      onClose();
    }
  });

  const discardDialogHeader = useMemo(() => (
    <ModalHeader>
      <ModalTitle>{lang('StoryDiscardTitle')}</ModalTitle>
    </ModalHeader>
  ), [lang]);

  const handleDiscardDialogClose = useLastCallback(() => {
    if (!isSavingDraft) closeDiscardDialog();
  });

  const handleDiscard = useLastCallback(() => {
    if (isSavingDraft) return;

    closeDiscardDialog();
    if (story?.isDraft) onDeleteDraft?.();
    onClose();
  });

  const handleSaveDraft = useLastCallback(async () => {
    if (isSavingDraft) return;

    markSavingDraft();
    finishPendingEdits();
    const { document } = getEditState();
    try {
      const isSaved = await onSaveDraft!({
        editState: { document, undoStack: [], redoStack: [] },
        caption: captionEditor.getAsFormatted(),
        period: storyPeriod,
        previewBlob: await renderStoryPreview(document),
        music: storyMusic && {
          audio: storyMusic,
          trim: musicTrim!,
          blob: await fetchMusicBlob(),
        },
      });
      if (isSaved) {
        closeDiscardDialog();
        onClose();
      }
    } finally {
      unmarkSavingDraft();
    }
  });

  // Esc key handler via captureEscKeyListener (participates in shared handler stack)
  useEffect(() => {
    if (!isOpen) return undefined;

    return captureEscKeyListener(handleCloseRequest, renderingWindow.document);
  }, [isOpen, handleCloseRequest, renderingWindow]);

  const handleUndo = useLastCallback(() => {
    finishPendingEdits();
    undo();
  });

  const handleRedo = useLastCallback(() => {
    finishPendingEdits();
    redo();
  });

  function finishPendingEdits() {
    if (editingLayerIdRef.current) (renderingWindow.document.activeElement as HTMLElement | null)?.blur();
    flushWheelZoom();
  }

  // Keyboard shortcuts (undo/redo)
  useEffect(() => {
    if (!isOpen || isInactive || coverImageSource || isDiscardDialogOpen || isExporting) return undefined;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTextInputTarget(e.target)) return;

      if (getIsKeyboardShortcut(e, 'mediaEditorUndo')) {
        e.preventDefault();
        handleUndo();
      } else if (getIsKeyboardShortcut(e, 'mediaEditorRedo')) {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedLayerId && !editingLayerId) {
        e.preventDefault();
        const currentLayers = getDoc().layers ?? EMPTY_LAYERS;
        if (currentLayers.some((layer) => layer.id === selectedLayerId)) {
          handleLayersCommit(currentLayers.filter((layer) => layer.id !== selectedLayerId));
        }
        setSelectedLayerId(undefined);
      }
    };

    renderingWindow.document.addEventListener('keydown', handleKeyDown);
    return () => renderingWindow.document.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen, isInactive, coverImageSource, isDiscardDialogOpen, isExporting, selectedLayerId, editingLayerId, getDoc,
    renderingWindow,
  ]);

  const handleQuarterRotateAnimated = useLastCallback(() => {
    if (canAnimate && sourceSize && isStory) {
      const turn = storyTurnRef.current;
      pendingStoryTurnRef.current = {
        rotation: QUARTER_TURN_DEGREES + crop.rotation + (turn?.rotation ?? 0),
        cropperWidth: crop.cropperWidth / (turn?.scale ?? 1),
      };
    } else if (canAnimate && sourceSize) {
      const startWidth = displaySize.width * getRotationZoom(crop, sourceSize, Boolean(doc.background));
      const startRotation = QUARTER_TURN_DEGREES + crop.rotation;
      const canvasTransform = getInFlightTransform(canvasRef.current);
      const layersTransform = getInFlightTransform(layersFrameRef.current);

      getStartTransformsRef.current = (newDisplaySize) => {
        const turn = `rotate(${startRotation}deg) scale(${startWidth / newDisplaySize.height})`;
        return { canvas: `${canvasTransform} ${turn}`, layers: `${layersTransform} ${turn}` };
      };
      setTransformAnimation({ kind: 'rotate' });
    }

    handleQuarterRotate();
  });

  const handleFlipAnimated = useLastCallback(() => {
    if (canAnimate && sourceSize) {
      const canvasTransform = getInFlightTransform(canvasRef.current);
      const layersTransform = getInFlightTransform(layersFrameRef.current);

      getStartTransformsRef.current = () => ({ canvas: `${canvasTransform} scaleX(-1)`, layers: layersTransform });
      setTransformAnimation({ kind: 'flip' });
    }

    handleFlip();
  });

  function getInFlightTransform(element?: HTMLElement) {
    if (!isTransformAnimating || !element) return '';

    const { transform } = getComputedStyle(element);
    return transform === 'none' ? '' : transform;
  }

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const layersFrame = layersFrameRef.current;
    const getStartTransforms = getStartTransformsRef.current;
    if (!canvas || !getStartTransforms) return;

    getStartTransformsRef.current = undefined;
    const startTransforms = getStartTransforms(displaySize);
    setExtraStyles(canvas, { transition: 'none', transform: startTransforms.canvas });
    if (layersFrame) setExtraStyles(layersFrame, { transition: 'none', transform: startTransforms.layers });
    requestForcedReflow(() => {
      forceReflow(canvas);

      return () => {
        setExtraStyles(canvas, { transition: '', transform: '' });
        if (layersFrame) setExtraStyles(layersFrame, { transition: '', transform: '' });
      };
    });
  }, [crop, displaySize]);

  const resetStoryTurn = useLastCallback(() => {
    storyTurnCropRef.current = undefined;
    renderPreview();
    if (canvasContainerRef.current) {
      setExtraStyles(canvasContainerRef.current, { clipPath: '' });
      removeExtraClass(canvasContainerRef.current, styles.storyTurning);
    }
    if (layersFrameRef.current) setExtraStyles(layersFrameRef.current, { transformOrigin: '', transform: '' });
  });

  const startStoryTurn = useLastCallback((startRotation: number, startScale: number) => {
    const canvas = canvasRef.current;
    const container = canvasContainerRef.current;
    if (!canvas || !container || !sourceSize) return;

    const turnCrop = crop;
    const turnSourceSize = sourceSize;
    const { width: effW, height: effH } = getEffectiveDimensions(
      turnSourceSize.width, turnSourceSize.height, turnCrop.quarterTurns,
    );
    const originX = ((effW / 2 - turnCrop.cropperX) / turnCrop.cropperWidth - 0.5) * canvasCssSize.width;
    const originY = ((effH / 2 - turnCrop.cropperY) / turnCrop.cropperHeight - 0.5) * canvasCssSize.height;

    const turn: StoryTurn = { rotation: startRotation, scale: startScale, cancel: finishTurn };

    function applyTurn() {
      storyTurnCropRef.current = turnStoryFrameAroundMedia(turnCrop, turnSourceSize, turn.rotation, turn.scale);
      renderPreview();
      if (layersFrameRef.current) {
        setExtraStyles(layersFrameRef.current, {
          transformOrigin: `calc(50% + ${originX}px) calc(50% + ${originY}px)`,
          transform: `rotate(${turn.rotation}deg) scale(${turn.scale})`,
        });
      }
    }

    function finishTurn() {
      if (storyTurnRef.current !== turn) return;

      storyTurnRef.current = undefined;
      requestMutation(() => {
        if (!storyTurnRef.current) resetStoryTurn();
      });
    }

    storyTurnRef.current = turn;
    setExtraStyles(container, {
      clipPath: `inset(calc(50% - ${canvasCssSize.height / 2}px) calc(50% - ${canvasCssSize.width / 2}px) `
        + `round ${CANVAS_BORDER_RADIUS}px)`,
    });
    addExtraClass(container, styles.storyTurning);
    applyTurn();

    requestMeasure(() => {
      if (storyTurnRef.current !== turn) return;

      turn.cancel = animateNumber({
        from: 1,
        to: 0,
        duration: parseFloat(getComputedStyle(canvas).getPropertyValue('--slide-transition')),
        timing: timingFunctions.easeOutQuart,
        onUpdate: (progress) => {
          turn.rotation = startRotation * progress;
          turn.scale = 1 + (startScale - 1) * progress;
          requestMutation(() => {
            if (storyTurnRef.current === turn) applyTurn();
          });
        },
        onEnd: finishTurn,
      });
    });
  });

  useLayoutEffect(() => {
    const pendingTurn = pendingStoryTurnRef.current;
    pendingStoryTurnRef.current = undefined;
    storyTurnRef.current?.cancel();
    if (pendingTurn) startStoryTurn(pendingTurn.rotation, crop.cropperWidth / pendingTurn.cropperWidth);
  }, [crop]);

  useEffect(() => () => storyTurnRef.current?.cancel(), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!transformAnimation || !canvas) return undefined;

    return waitForCanvasAnimationEnd(canvas, 'transitionend', () => setTransformAnimation(undefined));
  }, [transformAnimation]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!cropTransition || !canvas) return undefined;

    return waitForCanvasAnimationEnd(
      canvas, cropTransition === 'enter' ? 'animationend' : 'transitionend', () => setCropTransition(undefined),
    );
  }, [cropTransition]);

  const handleSave = useLastCallback(async () => {
    if (exportCallbackRef.current) {
      cancelExport();
      return;
    }

    finishPendingEdits();
    if (!source || !editorSource || isSaveDisabled) return;

    if (isAvatar) {
      await (videoSource ? saveAvatarVideo() : saveAvatarPhoto());
      return;
    }

    if (isStory) {
      if (isStoryApplyingRef.current) return;

      isStoryApplyingRef.current = true;
      await saveStory().finally(() => {
        isStoryApplyingRef.current = false;
      });
      return;
    }

    const sessionToken = sessionTokenRef.current;

    if (source.kind === 'video') {
      const { document: savedDoc, ...stacks } = getEditState();
      const editState = { ...stacks, document: { ...savedDoc, isGif: isGif || undefined } };
      const { trim } = editState.document;
      const processing: VideoProcessingParams | undefined = processingMode === 'none' ? undefined : {
        mode: processingMode,
        sourceSize: source.size,
        outputSize,
        bitrate: videoBitrate,
        frameRate: outputFrameRate,
      };

      const savedLayerFrames = await loadLayerFrames(
        editState.document.layers,
        fitCropToMaxSide(editState.document.crop, VIDEO_COVER_MAX_SIDE),
        { shouldRenderText: true },
      );
      if (hasMissingStickerFrames(editState.document.layers, savedLayerFrames)) {
        closeLayerFrames(savedLayerFrames);
        showNotification({ message: { key: 'EditorStickersLoadFailed' } });
        return;
      }
      const previewFrame = await renderVideoFrame({
        time: trim?.start ?? 0,
        doc: editState.document,
        maxSide: VIDEO_COVER_MAX_SIDE,
        quality: VIDEO_COVER_JPEG_QUALITY,
        layerFrames: savedLayerFrames,
      });
      const coverFrame = await renderCover(editState.document, savedLayerFrames);
      if (sessionToken !== sessionTokenRef.current) {
        closeLayerFrames(savedLayerFrames);
        return;
      }

      onApply({
        kind: 'video',
        editState,
        processing,
        qualityLevel: userQualityLevel,
        outputSize,
        outputDuration,
        previewBlob: previewFrame?.blob,
        cover: coverFrame,
        isGif,
      });
      revokeCreatedCoverUrls(editState);
      closeLayerFrames(savedLayerFrames);
      onClose();
      return;
    }

    const mimeTypeToUse = editorSource.mimeType || 'image/jpeg';
    const editState = getEditState();
    const photoDoc = editState.document;
    const photoCropSize = getCropSize(photoDoc.crop);
    const photoLayerFrames = await loadLayerFrames(photoDoc.layers, photoCropSize, { isFirstFrameOnly: true });
    if (hasMissingStickerFrames(photoDoc.layers, photoLayerFrames)) {
      closeLayerFrames(photoLayerFrames);
      showNotification({ message: { key: 'EditorStickersLoadFailed' } });
      return;
    }
    const blob = await exportImage(source.frame, source.size, photoDoc, mimeTypeToUse, photoLayerFrames);
    closeLayerFrames(photoLayerFrames);
    if (!blob || sessionToken !== sessionTokenRef.current) return;

    const resultFilename = editorSource.filename || `image.${getExtensionFromMimeType(mimeTypeToUse)}`;
    const visibleLayers = photoDoc.layers?.filter((layer) => getIsLayerVisible(layer, photoCropSize));
    const isGifResult = Boolean(canSendGifs && canEncodeVideo && hasAnimatedStickers(visibleLayers));
    onApply({
      kind: 'photo',
      file: blobToFile(blob, resultFilename),
      editState,
      gifProcessing: isGifResult ? getPhotoGifProcessing(source.size, photoCropSize) : undefined,
    });
    onClose();
  });

  const saveAvatarPhoto = useLastCallback(async () => {
    const sessionToken = sessionTokenRef.current;
    const progressCallback = startExport();
    const avatarDoc = getEditState().document;
    const avatarCropSize = getCropSize(avatarDoc.crop);
    const size = getAvatarSize(avatarCropSize);
    const layerFrames = await loadLayerFrames(avatarDoc.layers, size, { isFirstFrameOnly: true });
    if (progressCallback.isCanceled) {
      closeLayerFrames(layerFrames);
      return;
    }
    if (hasMissingStickerFrames(avatarDoc.layers, layerFrames)) {
      closeLayerFrames(layerFrames);
      finishExport();
      showNotification({ message: { key: 'EditorStickersLoadFailed' } });
      return;
    }
    const blob = await exportImage(source!.frame, source!.size, avatarDoc, 'image/jpeg', layerFrames, size);
    closeLayerFrames(layerFrames);
    if (progressCallback.isCanceled || sessionToken !== sessionTokenRef.current) return;
    if (!blob) {
      finishExport();
      return;
    }

    const file = blobToFile(blob, 'avatar.jpg');
    const visibleLayers = avatarDoc.layers?.filter((layer) => getIsLayerVisible(layer, avatarCropSize));
    if (!canEncodeVideo || !hasAnimatedStickers(visibleLayers)) {
      finishExport();
      onApply({ kind: 'avatar', avatar: { file } });
      onClose();
      return;
    }

    const processing: VideoProcessingParams = {
      mode: 'transcode',
      sourceSize: source!.size,
      outputSize: size,
      bitrate: getVideoBitrate(size, AVATAR_VIDEO_MAX_FRAME_RATE, Infinity),
      frameRate: AVATAR_VIDEO_MAX_FRAME_RATE,
    };
    const sourceBlob = await fetchBlob(editorSourceUrl!);
    if (progressCallback.isCanceled || sessionToken !== sessionTokenRef.current) return;
    const video = await exportEditedMedia(sourceBlob, avatarDoc, processing, progressCallback, true)
      .catch(() => undefined);
    if (progressCallback.isCanceled || sessionToken !== sessionTokenRef.current) return;

    finishExport();
    if (!video) {
      showNotification({ message: { key: 'VideoProcessingFailed' } });
      return;
    }

    onApply({ kind: 'avatar', avatar: { file, video: blobToFile(video.blob, 'avatar.mp4') } });
    onClose();
  });

  const saveAvatarVideo = useLastCallback(async () => {
    const sessionToken = sessionTokenRef.current;
    const avatarDoc = getEditState().document;
    const { trim, cover: avatarCover } = avatarDoc;
    const coverTime = avatarCover?.type === 'frame' ? avatarCover.time : trim?.start ?? 0;
    const processing: VideoProcessingParams = {
      mode: 'transcode',
      sourceSize: videoSource!.size,
      outputSize,
      bitrate: videoBitrate,
      frameRate: outputFrameRate,
    };
    const progressCallback = startExport();

    const coverLayerFrames = await loadLayerFrames(avatarDoc.layers, outputSize, { shouldRenderText: true });
    if (progressCallback.isCanceled) {
      closeLayerFrames(coverLayerFrames);
      return;
    }
    if (hasMissingStickerFrames(avatarDoc.layers, coverLayerFrames)) {
      closeLayerFrames(coverLayerFrames);
      finishExport();
      showNotification({ message: { key: 'EditorStickersLoadFailed' } });
      return;
    }

    const [coverFrame, video] = await Promise.all([
      renderVideoFrame({
        time: coverTime,
        doc: avatarDoc,
        maxSide: outputSize.width,
        quality: VIDEO_COVER_JPEG_QUALITY,
        outputFrameRate,
        layerFrames: coverLayerFrames,
      }),
      exportEditedMedia(videoSource!.blob, avatarDoc, processing, progressCallback).catch(() => undefined),
    ]);
    closeLayerFrames(coverLayerFrames);
    if (progressCallback.isCanceled || sessionToken !== sessionTokenRef.current) return;

    finishExport();
    if (!coverFrame || !video) {
      showNotification({ message: { key: 'VideoProcessingFailed' } });
      return;
    }

    onApply({
      kind: 'avatar',
      avatar: {
        file: blobToFile(coverFrame.blob, 'avatar.jpg'),
        video: blobToFile(video.blob, 'avatar.mp4'),
        videoStartTs: coverFrame.time,
      },
    });
    onClose();
  });

  const renderStoryPreview = useLastCallback(async (storyDoc: MediaEditDocument, layerFrames?: LayerFrames) => {
    const previewSize = fitCropToMaxSide(storyDoc.crop, STORY_PREVIEW_SIDE);

    if (videoSource) {
      const previewLayerFrames = layerFrames
        ?? await loadLayerFrames(storyDoc.layers, previewSize, { shouldRenderText: true });
      const previewFrame = await renderVideoFrame({
        time: storyDoc.trim?.start ?? 0,
        doc: storyDoc,
        maxSide: STORY_PREVIEW_SIDE,
        quality: VIDEO_COVER_JPEG_QUALITY,
        layerFrames: previewLayerFrames,
      });
      if (!layerFrames) closeLayerFrames(previewLayerFrames);
      return previewFrame?.blob;
    }

    const previewLayerFrames = await loadLayerFrames(storyDoc.layers, previewSize, { isFirstFrameOnly: true });
    const previewBlob = await exportImage(
      source!.frame, source!.size, storyDoc, 'image/jpeg', previewLayerFrames, previewSize,
    );
    closeLayerFrames(previewLayerFrames);
    return previewBlob;
  });

  const prepareStoryProcessing = useLastCallback(async (
    storyDoc: MediaEditDocument,
  ): Promise<Pick<MediaEditorStoryResult, 'processing' | 'isSilent'> | undefined> => {
    const isSoundReencoded = Boolean(videoSource) && !storyDoc.isMuted && storyDoc.volume !== undefined
      && probe?.audioHandling !== 'none';
    if ((storyMusic || isSoundReencoded) && !await checkCanEncodeAac()) {
      showNotification({ message: { key: storyMusic ? 'StoryMusicUnsupported' : 'StoryVolumeUnsupported' } });
      return undefined;
    }

    const musicBlob = storyMusic ? await fetchMusicBlob() : undefined;
    if (storyMusic && !musicBlob) {
      showNotification({ message: { key: 'StoryMusicLoadFailed' } });
      return undefined;
    }

    const audio = musicBlob ? { blob: musicBlob, ...musicTrim! } : undefined;

    if (videoSource) {
      return {
        processing: {
          mode: processingMode === 'none' ? 'remux' : processingMode,
          sourceSize: videoSource.size,
          outputSize,
          bitrate: videoBitrate,
          frameRate: outputFrameRate,
          audio,
        },
        isSilent: !audio && (storyDoc.isMuted || probe?.audioHandling === 'none'),
      };
    }

    const visibleLayers = storyDoc.layers?.filter((layer) => getIsLayerVisible(layer, getCropSize(storyDoc.crop)));
    if (!audio && !hasAnimatedStickers(visibleLayers)) return {};

    if (!canEncodeVideo) {
      showNotification({ message: { key: 'StoryVideoUnsupported' } });
      return undefined;
    }

    return {
      processing: {
        mode: 'transcode',
        sourceSize: source!.size,
        outputSize: STORY_VIDEO_OUTPUT_SIZE,
        bitrate: getVideoBitrate(STORY_VIDEO_OUTPUT_SIZE, STORY_VIDEO_MAX_FRAME_RATE, Infinity),
        frameRate: STORY_VIDEO_MAX_FRAME_RATE,
        audio,
      },
      isSilent: !audio,
    };
  });

  const handleSaveToFile = useLastCallback(async () => {
    finishPendingEdits();
    if (!source || !editorSource) return;

    const sessionToken = sessionTokenRef.current;
    const storyDoc = getEditState().document;
    const storyProcessing = await prepareStoryProcessing(storyDoc);
    if (!storyProcessing || sessionToken !== sessionTokenRef.current) return;

    const { processing } = storyProcessing;
    if (
      processing?.mode === 'remux' && !processing.audio && !storyDoc.trim && !storyDoc.isMuted
      && storyDoc.volume === undefined
    ) {
      saveStoryFile(videoSource!.blob, 'story.mp4');
      return;
    }

    if (processing) {
      const progressCallback = startExport();
      showNotification({ message: { key: 'StoryPreparingVideo' } });
      const sourceBlob = videoSource ? videoSource.blob : await fetchBlob(editorSourceUrl!);
      const video = await exportEditedMedia(sourceBlob, storyDoc, processing, progressCallback, !videoSource)
        .catch(() => undefined);
      if (progressCallback.isCanceled || sessionToken !== sessionTokenRef.current) return;

      finishExport();
      saveStoryFile(video?.blob, 'story.mp4');
      return;
    }

    const photoSize = getStoryPhotoSize(source.size);
    const layerFrames = await loadLayerFrames(storyDoc.layers, photoSize, { isFirstFrameOnly: true });
    if (hasMissingStickerFrames(storyDoc.layers, layerFrames)) {
      closeLayerFrames(layerFrames);
      showNotification({ message: { key: 'EditorStickersLoadFailed' } });
      return;
    }

    const photo = await exportImage(source.frame, source.size, storyDoc, 'image/jpeg', layerFrames, photoSize);
    closeLayerFrames(layerFrames);
    if (sessionToken !== sessionTokenRef.current) return;

    saveStoryFile(photo, 'story.jpg');
  });

  function saveStoryFile(blob: Blob | undefined, filename: string) {
    if (!blob) {
      showNotification({ message: { key: 'StorySaveFileFailed' } });
      return;
    }

    const url = URL.createObjectURL(blob);
    savedFileUrlsRef.current.push(url);
    download(url, filename);
    showNotification({ message: { key: 'StorySaveFileDone' } });
  }

  const saveStory = useLastCallback(async () => {
    const caption = captionEditor.getAsFormatted();
    const extraLength = caption
      ? getUtf8Length(caption.text) - selectCurrentLimit(getGlobal(), 'storyCaptionLength') : 0;
    if (extraLength > 0) {
      showNotification({
        message: {
          key: 'ErrorMessageTooLong',
          variables: { count: extraLength },
          options: { pluralValue: extraLength },
        },
      });
      return;
    }

    const sessionToken = sessionTokenRef.current;
    const editState = getEditState();
    const storyDoc = editState.document;
    const mediaAreas = buildStoryMediaAreas(storyDoc);
    const retainedAreasTransform = story?.retainedAreas?.length && isDirty
      ? buildRetainedAreasTransform(storyDoc.crop, source!.size)
      : undefined;
    const retainedAreas = retainedAreasTransform
      && transformRetainedAreas(story!.retainedAreas!, retainedAreasTransform);
    if (!checkStoryWidgetLimits([...(mediaAreas ?? []), ...(retainedAreas ?? [])])) return;

    const storyProcessing = await prepareStoryProcessing(storyDoc);
    if (!storyProcessing) return;

    const { processing, isSilent } = storyProcessing;
    const common = {
      kind: 'story' as const,
      editState,
      attachedStickers: getAttachedStickers(storyDoc),
      caption,
      period: storyPeriod,
      isMediaChanged: isDirty,
      mediaAreas,
      retainedAreasTransform,
      processing,
      isSilent,
    };

    if (videoSource) {
      // The video is exported later in the background, so the stickers it needs are checked now
      const previewLayerFrames = await loadLayerFrames(
        storyDoc.layers, fitCropToMaxSide(storyDoc.crop, STORY_PREVIEW_SIDE), { shouldRenderText: true },
      );
      if (hasMissingStickerFrames(storyDoc.layers, previewLayerFrames)) {
        closeLayerFrames(previewLayerFrames);
        showNotification({ message: { key: 'EditorStickersLoadFailed' } });
        return;
      }

      const previewBlob = await renderStoryPreview(storyDoc, previewLayerFrames);
      closeLayerFrames(previewLayerFrames);
      if (sessionToken !== sessionTokenRef.current) return;

      onApply({
        ...common,
        outputSize,
        outputDuration,
        previewBlob,
      });
      return;
    }

    const photoSize = getStoryPhotoSize(source!.size);
    const layerFrames = await loadLayerFrames(storyDoc.layers, photoSize, { isFirstFrameOnly: true });
    if (hasMissingStickerFrames(storyDoc.layers, layerFrames)) {
      closeLayerFrames(layerFrames);
      showNotification({ message: { key: 'EditorStickersLoadFailed' } });
      return;
    }

    // An unedited JPEG of a story size is published as is, like in Telegram Desktop
    const canPassthrough = !hasPictureEdits(storyDoc, source!.size) && editorSource!.mimeType === 'image/jpeg'
      && getIsStoryFrameSize(source!.size);
    const originalBlob = canPassthrough ? await fetchBlob(editorSource!.blobUrl) : undefined;
    const [photo, previewBlob] = await Promise.all([
      originalBlob && originalBlob.size <= STORY_PHOTO_PASSTHROUGH_MAX_SIZE
        ? originalBlob
        : exportImage(source!.frame, source!.size, storyDoc, 'image/jpeg', layerFrames, photoSize),
      renderStoryPreview(storyDoc),
    ]);
    closeLayerFrames(layerFrames);
    if (!photo || sessionToken !== sessionTokenRef.current) return;

    onApply({
      ...common,
      photo,
      outputSize: photoSize,
      previewBlob,
    });
  });

  function startExport() {
    const progressCallback: CancellableCallback = () => undefined;
    exportCallbackRef.current = progressCallback;
    setIsExporting(true);
    return progressCallback;
  }

  function finishExport() {
    exportCallbackRef.current = undefined;
    setIsExporting(false);
  }

  const renderCover = useLastCallback(async (document: MediaEditDocument, coverLayerFrames: LayerFrames) => {
    const { cover: coverSource } = document;
    if (!coverSource || !isCoverAvailable) return undefined;

    if (coverSource.type === 'image') {
      return renderCoverImage(
        coverSource.blobUrl, outputSize.width / outputSize.height, VIDEO_COVER_MAX_SIDE, VIDEO_COVER_JPEG_QUALITY,
      ).catch(() => undefined);
    }

    return renderVideoFrame({
      time: coverSource.time,
      doc: document,
      maxSide: VIDEO_COVER_MAX_SIDE,
      quality: VIDEO_COVER_JPEG_QUALITY,
      layerFrames: coverLayerFrames,
    });
  });

  const handleLayersPreview = useLastCallback((newLayers: EditorLayer[]) => {
    preview({ ...getDoc(), layers: newLayers });
  });

  const handleLayersCommit = useLastCallback((newLayers: EditorLayer[]) => {
    commit({ ...getDoc(), layers: newLayers.length ? newLayers : undefined });
  });

  const handleReactionWidgetPick = useLastCallback((layerId: string, anchor: IAnchorPosition) => {
    setReactionWidgetMenu({ layerId, anchor, isPicker: true });
  });

  const handleReactionWidgetMenu = useLastCallback((layerId: string, anchor: IAnchorPosition) => {
    setReactionWidgetMenu({ layerId, anchor });
  });

  const handleReactionPickerOpen = useLastCallback(() => {
    setReactionWidgetMenu({ ...reactionWidgetMenu!, isPicker: true });
  });

  const handleReactionWidgetMenuClose = useLastCallback(() => {
    setReactionWidgetMenu(undefined);
  });

  const handleReactionWidgetChange = useLastCallback((widget: ReactionWidget) => {
    const { layerId } = reactionWidgetMenu!;
    handleLayersCommit(layers.map((layer) => (layer.id === layerId ? { ...layer, widget } : layer)));
    setReactionWidgetMenu(undefined);
  });

  const handleLayerSelect = useLastCallback((id?: string) => {
    setSelectedLayerId(id);
    const text = id ? getDoc().layers?.find((layer) => layer.id === id)?.text : undefined;
    if (text) setTextSettings(omit(text, ['value']));
  });

  const handleLayerAdd = useLastCallback((layer: EditorLayer) => {
    handleLayersCommit([...getDoc().layers ?? EMPTY_LAYERS, layer]);
    handleLayerSelect(layer.id);
  });

  const handleLayerEditStart = useLastCallback((id: string) => {
    handleLayerSelect(id);
    editingLayerIdRef.current = id;
    setEditingLayerId(id);
  });

  const handleTextLayerCreate = useLastCallback((x: number, y: number) => {
    const id = generateUniqueId();
    const currentDoc = getDoc();
    preview({
      ...currentDoc,
      layers: [...currentDoc.layers ?? EMPTY_LAYERS, {
        id, type: 'text', x, y, scale: 1, rotation: 0, text: { ...textSettings, value: '' },
      }],
    });
    handleLayerEditStart(id);
  });

  const handleLayerEditEnd = useLastCallback((id: string, value: string) => {
    editingLayerIdRef.current = undefined;
    setEditingLayerId(undefined);
    const committedLayer = getEditState().document.layers?.find((layer) => layer.id === id);
    const currentLayers = getDoc().layers ?? EMPTY_LAYERS;

    if (!value.trim()) {
      setSelectedLayerId(undefined);
      if (committedLayer) {
        handleLayersCommit(currentLayers.filter((layer) => layer.id !== id));
      } else {
        preview(getEditState().document);
      }
      return;
    }

    const editedLayer = currentLayers.find((layer) => layer.id === id);
    if (!editedLayer) return;

    const text = { ...editedLayer.text!, value };
    if (committedLayer && areRecordsShallowEqual(committedLayer.text!, text)) {
      preview(getEditState().document);
      return;
    }

    handleLayersCommit(currentLayers.map((layer) => (layer === editedLayer ? { ...layer, text } : layer)));
  });

  const handleTextSettingsChange = useLastCallback((settings: TextSettings, isPreview?: boolean) => {
    setTextSettings(settings);
    if (!isPreview) updateMediaEditorSettings({ text: settings });
    const currentLayers = getDoc().layers ?? EMPTY_LAYERS;
    const selectedLayer = currentLayers.find((layer) => layer.id === selectedLayerId);
    if (selectedLayer?.type !== 'text') return;

    const text = { ...settings, value: selectedLayer.text!.value };
    let x = selectedLayer.x;
    if (isMobileStory && settings.align !== selectedLayer.text!.align && cropSize.width > 0) {
      const value = storyTextEditorRef.current?.innerText ?? text.value;
      const width = Math.min(0.9, layoutText({ ...selectedLayer, text }, cropSize, value).width / cropSize.width);
      const inset = 0.05;
      x = settings.align === 'left' ? inset + width / 2
        : settings.align === 'right' ? 1 - inset - width / 2 : 0.5;
    }
    const newLayers = currentLayers.map((layer) => (layer === selectedLayer ? { ...layer, text, x } : layer));
    if (isPreview || selectedLayer.id === editingLayerIdRef.current) {
      handleLayersPreview(newLayers);
      return;
    }

    const committedDoc = getEditState().document;
    const committedText = committedDoc.layers?.find((layer) => layer.id === selectedLayer.id)?.text;
    if (committedText && areRecordsShallowEqual(committedText, text)) {
      preview(committedDoc);
      return;
    }

    handleLayersCommit(newLayers);
  });

  const handleShowOriginal = useLastCallback(() => {
    setIsShowingOriginal(true);
  });

  const handleHideOriginal = useLastCallback(() => {
    setIsShowingOriginal(false);
  });

  const handleTabSwitch = useLastCallback((index: number) => {
    const tab = availableTabs[index];
    if (!tab || index === activeTabIndex) return;

    flushWheelZoom();

    if (canAnimate && !isStory && Boolean(tab.isCropMode) !== isCropMode) {
      if (!tab.isCropMode) {
        setCropTransition('leave');
      } else {
        // An unfinished leave runs back from where it is instead of restarting
        setCropTransition(cropTransition === 'leave' ? undefined : 'enter');
      }
    }
    setActiveTabId(tab.id);
    if (tab.id !== 'text' && tab.id !== 'stickers') setSelectedLayerId(undefined);
  });

  const handleMobileStoryTab = useLastCallback((index: number) => {
    if (isMobileStoryToolOpen && isTextMode && availableTabs[index].id !== 'text') {
      finishMobileStoryTextEdit();
    }
    if (!isMobileStoryToolOpen || index !== activeTabIndex) {
      mobileStoryToolStateRef.current = getEditState();
      if (availableTabs[index].id === 'text') {
        handleTextLayerCreate(0.5, 0.5);
      }
    }
    handleTabSwitch(index);
    setIsMobileStoryToolOpen(true);
  });

  const handleMobileStoryToolClose = useLastCallback(() => {
    if (isTextMode) finishMobileStoryTextEdit();
    mobileStoryToolStateRef.current = undefined;
    setIsMobileStoryToolOpen(false);
    setActiveTabId('adjust');
    setSelectedLayerId(undefined);
  });

  const handleMobileStoryToolCancel = useLastCallback(() => {
    if (isTextMode) finishMobileStoryTextEdit();
    if (mobileStoryToolStateRef.current) restore(mobileStoryToolStateRef.current);
    handleMobileStoryToolClose();
  });

  function finishMobileStoryTextEdit() {
    const id = editingLayerIdRef.current;
    if (!id) return;
    const value = storyTextEditorRef.current?.textContent || '';
    storyTextEditorRef.current?.blur();
    if (editingLayerIdRef.current === id) handleLayerEditEnd(id, value);
  }

  const canvasStyle = useMemo(() => {
    if (displaySize.width === 0) return 'display: none';

    return buildStyle(`width: ${canvasCssWidth}px`, `height: ${canvasCssHeight}px`);
  }, [displaySize, canvasCssWidth, canvasCssHeight]);

  const cropOffsetStyle = isCropView ? buildStyle(
    `--crop-offset-x: ${displaySize.width / 2 - (crop.cropperX + crop.cropperWidth / 2) * displayScale}px`,
    `--crop-offset-y: ${displaySize.height / 2 - (crop.cropperY + crop.cropperHeight / 2) * displayScale}px`,
  ) : undefined;

  if (!shouldRender) return undefined;

  const { Panel } = activeTab;

  function renderMusicTimeline() {
    return (
      <StoryMusicTimeline
        key={storyMusic!.id}
        blobUrl={musicBlobUrl}
        duration={storyMusic!.duration}
        trim={musicTrim!}
        maxDuration={maxMusicDuration}
        isHidden={isStoryFraming}
        isInactive={!shouldRender || isInactive || isExporting}
        getVideoTime={videoSource ? getCurrentTime : undefined}
        videoStart={doc.trim?.start}
        isVideoPlaying={isPlaying}
        volume={(doc.musicVolume ?? 1) * trackShare}
        onTrimChange={handleMusicTrimChange}
        onContextMenu={handleMusicVolumeMenu}
      />
    );
  }

  function renderPanel(isActive: boolean) {
    return (
      <Panel
        isActive={isActive}
        doc={doc}
        sourceSize={sourceSize}
        drawSettings={drawSettings}
        videoQuality={videoQuality}
        isVideo={isVideo}
        canAdjustColors={(!isVideo || shouldShowProcessingTools) && getCanRenderAdjustments()}
        isAspectRatioLocked={Boolean(fixedAspectRatio)}
        isAvatar={isAvatar}
        isStory={isStory}
        chatId={chatId}
        sessionKey={editorSourceUrl}
        textSettings={panelTextSettings}
        textEditorRef={isMobileStory ? storyTextEditorRef : undefined}
        getDoc={getDoc}
        onTextSettingsChange={handleTextSettingsChange}
        onPreview={preview}
        onCommit={commit}
        onDrawSettingsChange={handleDrawSettingsChange}
        onLayerAdd={handleLayerAdd}
      />
    );
  }

  return (
    <Portal>
      <div
        ref={rootRef}
        className={buildClassName(
          styles.root,
          'component-theme-dark',
          hasOriginGhost && isOpen && styles.withGhost,
          isAboveMediaViewer && styles.landingGhost,
          isLoading && styles.loading,
          isMobileStory && styles.mobileStory,
          isMobileStory && isMobileStoryToolOpen && styles.mobileStoryToolOpen,
          isMobileStory && isMobileStoryToolOpen && isStoryFraming && styles.mobileStoryFraming,
          isMobileStory && isMobileStoryToolOpen && isTextMode && styles.mobileStoryText,
        )}
      >
        <div
          ref={canvasAreaRef}
          className={buildClassName(
            styles.canvasArea,
            canAnimate && isCropView && styles.canvasAnimated,
            cropTransition === 'enter' && styles.cropEntering,
            cropTransition === 'leave' && styles.cropCollapsed,
            isTransformAnimating && styles.cropGeometryAnimated,
            isStory && styles.withCaptionBar,
          )}
          style={isStory ? buildStyle(
            `--caption-bar-height: ${captionBarHeight}px`, `--music-timeline-height: ${musicTimelineHeight}px`,
          ) : undefined}
          onDragOver={isCoverAvailable && isAdjustMode ? handleCoverDragOver : undefined}
          onDrop={isCoverAvailable && isAdjustMode ? handleCoverDrop : undefined}
        >
          <div
            className={buildClassName(
              styles.canvasContainer,
              isCanvasHiddenForGhost && styles.hiddenForGhost,
              isStoryFraming && styles.framing,
            )}
            style={cropOffsetStyle}
            inert={isExporting}
            ref={canvasContainerRef}
            onMouseDown={isStoryFraming ? handleFramingPointerDown : undefined}
            onTouchStart={isStoryFraming ? handleFramingPointerDown : undefined}
          >
            <canvas
              ref={canvasRef}
              className={buildClassName(styles.canvas, canDraw && styles.drawMode)}
              width={canvasSize.width || undefined}
              height={canvasSize.height || undefined}
              style={canvasStyle}
              onMouseDown={canDraw ? handlePointerDown : undefined}
              onTouchStart={canDraw ? handlePointerDown : undefined}
              onClick={videoSource && isAdjustMode ? togglePlayback : undefined}
            />
            {displaySize.width > 0 && (layers.length > 0 || isLayerMode || Boolean(drawnRetainedAreasTransform)) && (
              <div
                ref={layersFrameRef}
                className={buildClassName(styles.layersFrame, transformAnimation?.kind === 'flip' && styles.flipping)}
              >
                <LayersOverlay
                  layers={layers}
                  retainedAreas={drawnRetainedAreas}
                  retainedAreasTransform={drawnRetainedAreasTransform}
                  frameSize={cropSize}
                  displaySize={layerDisplaySize}
                  selectedId={selectedLayerId}
                  editingId={editingLayerId}
                  textEditorRef={isMobileStory ? storyTextEditorRef : undefined}
                  isInteractive={isLayerMode && !isCropView}
                  isCropView={isCropView}
                  shouldAnimateStickers={isVideo || canPhotoAnimate}
                  onSelect={handleLayerSelect}
                  onEmptyClick={isTextMode ? handleTextLayerCreate : undefined}
                  onLayersPreview={handleLayersPreview}
                  onLayersCommit={handleLayersCommit}
                  onEditStart={handleLayerEditStart}
                  onEditEnd={handleLayerEditEnd}
                  onReactionWidgetPick={isStory ? handleReactionWidgetPick : undefined}
                  onReactionWidgetMenu={isStory ? handleReactionWidgetMenu : undefined}
                />
              </div>
            )}
            {avatarShape && !isCropView && displaySize.width > 0 && (
              <div
                className={buildClassName(
                  styles.avatarMask,
                  styles.canvasAvatarMask,
                  avatarShape === 'roundedSquare' && styles.roundedSquare,
                )}
                style={`width: ${canvasCssWidth}px; height: ${canvasCssHeight}px`}
              />
            )}
            {isCropView && displaySize.width > 0 && (
              <CropOverlay
                cropState={crop}
                avatarShape={avatarShape}
                displaySize={displaySize}
                scale={displayScale}
                onCropperDragStart={handleCropperDragStart}
                onCornerResizeStart={handleCornerResizeStart}
              />
            )}
          </div>

          <div
            className={buildClassName(styles.canvasControls, !isCropMode && !isStoryFraming && styles.hidden)}
            aria-hidden={!isCropMode && !isStoryFraming}
            inert={(!isCropMode && !isStoryFraming) || isExporting}
          >
            <Button
              round
              color="translucent"
              size="smaller"
              onClick={handleQuarterRotateAnimated}
              iconName="rotate"
            />

            <RotationSlider
              value={crop.rotation}
              onChange={handleRotationChange}
              onChangeEnd={handleRotationChangeEnd}
            />

            <Button
              round
              color="translucent"
              size="smaller"
              onClick={handleFlipAnimated}
              iconName="flip"
            />
          </div>

          {isMobileStory && videoSource && !isMobileStoryToolOpen && (
            <div className={styles.mobileStoryPlayback}>
              <Button
                round
                color="translucent"
                size="smaller"
                className={styles.mobileStoryHeaderButton}
                iconName={isPausedByUser ? 'play' : 'pause'}
                ariaLabel={lang(isPausedByUser ? 'AccActionPlay' : 'AccActionPause')}
                disabled={isExporting}
                onClick={togglePlayback}
              />
              {canMute && (
                <Button
                  round
                  color="translucent"
                  size="smaller"
                  className={styles.mobileStoryHeaderButton}
                  iconName={doc.isMuted ? 'muted' : 'speaker'}
                  ariaLabel={lang(!doc.isMuted
                    ? 'AccActionMute' : canSendAsGif && !isGif ? 'EditorSendAsGif' : 'AccActionUnmute')}
                  disabled={isExporting}
                  onClick={handleToggleMute}
                />
              )}
            </div>
          )}
          {storyMusic && !videoSource && renderMusicTimeline()}
          {videoSource && (
            <VideoControls
              blob={videoSource.blob}
              blobUrl={videoSource.frame.src}
              aspectRatio={videoSource.size.width / videoSource.size.height}
              duration={duration}
              frameRate={frameRate}
              canDecodeVideo={Boolean(probe?.canDecodeVideo)}
              isHidden={isCropMode || isStoryFraming}
              hidePlayButton={isMobileStory}
              isDisabled={isExporting}
              trim={doc.trim}
              isPlaying={!isPausedByUser}
              canTrim={canProcessVideo && duration >= MIN_TRIMMABLE_VIDEO_DURATION}
              maxTrimDuration={isAvatar ? AVATAR_VIDEO_MAX_DURATION : isStory ? STORY_VIDEO_MAX_DURATION : undefined}
              canMute={!isMobileStory && canMute}
              isMuted={doc.isMuted}
              isGif={isGif}
              canSendAsGif={canSendAsGif}
              canSetCover={canSetCover}
              cover={doc.cover}
              coverThumbUrl={coverThumbUrl}
              getCurrentTime={getCurrentTime}
              onTogglePlay={togglePlayback}
              onSeek={seek}
              onScrubStart={handleScrubStart}
              onScrubEnd={stopScrubbing}
              onTrimPreview={handleTrimPreview}
              onTrimCommit={handleTrimCommit}
              onTimelineContextMenu={isStory ? handleVideoVolumeMenu : undefined}
              onToggleMute={handleToggleMute}
              onCoverFileChoose={handleCoverFileChoose}
              onCoverUseCurrentFrame={handleCoverUseCurrentFrame}
              onCoverClear={handleCoverClear}
              avatarCoverTime={isAvatar ? avatarCoverTime : undefined}
              hint={isAvatar ? lang(isOwnAvatar ? 'AvatarChooseFrame' : 'AvatarChooseFrameOther') : undefined}
              onAvatarCoverChange={handleAvatarCoverChange}
            >
              {storyMusic && renderMusicTimeline()}
            </VideoControls>
          )}

          {isStory && (
            <div className={styles.captionRow} dir={lang.isRtl ? 'rtl' : undefined}>
              <StoryCaptionBar
                ref={captionBarRef}
                className={styles.captionBar}
                richEditor={captionEditor}
                peerId={story.peerId}
                isActive={isOpen}
                isDisabled={isExporting}
                period={story.isEditing ? undefined : storyPeriod}
                onPeriodChange={setStoryPeriod}
                onSubmit={handleSave}
              />
            </div>
          )}

          {isVideo && !source && !isSourceError && !isGhostShown && (
            <div className={styles.editorStatus}>
              <Spinner color="white" />
            </div>
          )}
          {isVideo && isSourceError && (
            <div className={styles.editorStatus}>{lang('VideoEditorLoadFailed')}</div>
          )}

          {isStory && (
            <ReactionWidgetMenu
              widget={reactionWidget}
              menu={reactionWidget && reactionWidgetMenu}
              onChange={handleReactionWidgetChange}
              onPickerOpen={handleReactionPickerOpen}
              onClose={handleReactionWidgetMenuClose}
            />
          )}
          {isStory && (
            <TrackVolumeMenu
              anchor={volumeMenu?.anchor}
              volume={(volumeMenu?.isMusic ? doc.musicVolume : doc.isMuted ? 0 : doc.volume) ?? 1}
              onChange={handleVolumeChange}
              onClose={handleVolumeMenuClose}
            />
          )}

          {!isMobileStory && (
            <FloatingActionButton
              isShown={isDirty || Boolean(fixedAspectRatio)}
              iconName={isStory && !story.isEditing ? 'arrow-right' : 'check'}
              className={styles.saveButton}
              disabled={isSaveDisabled}
              isLoading={isExporting}
              onClick={handleSave}
              ariaLabel={lang(isStory && !story.isEditing ? 'Next' : 'Save')}
            />
          )}
        </div>

        <div className={styles.editPanel}>
          <div className={styles.panelHeader}>
            <Button round color="translucent" size="smaller" onClick={handleCloseRequest}>
              <Icon name="close" />
            </Button>
            <div className={styles.headerTitle}>
              {lang(isStory ? (story.isEditing ? 'StoryEdit' : 'StoryNewTitle')
                : isAvatar ? 'ChatSetPhotoOrVideo' : lockedAspectRatio ? 'EditorSetCover' : 'EditMedia')}
            </div>
            <div className={styles.headerActions} inert={isExporting}>
              <ShowTransition isOpen={hasAdjustments && isAdjustMode} isCustom className={styles.scaleFade}>
                <Button
                  round
                  color="translucent"
                  size="smaller"
                  iconName="eye-outline"
                  ariaLabel={lang('EditorShowOriginal')}
                  onMouseDown={handleShowOriginal}
                  onMouseUp={handleHideOriginal}
                  onMouseLeave={handleHideOriginal}
                />
              </ShowTransition>
              {isStory && (
                <Button
                  round
                  color="translucent"
                  size="smaller"
                  className={isMobileStory ? styles.mobileStoryHeaderButton : undefined}
                  onClick={handleSaveToFile}
                  disabled={isExporting || !source}
                  ariaLabel={lang('StorySaveFile')}
                  iconName="download"
                />
              )}
              <Button
                round
                color="translucent"
                size="smaller"
                className={isMobileStory ? styles.mobileStoryHeaderButton : undefined}
                onClick={handleUndo}
                disabled={!canUndo}
                iconName="undo"
              />
              <Button
                round
                color="translucent"
                size="smaller"
                className={isMobileStory ? styles.mobileStoryHeaderButton : undefined}
                onClick={handleRedo}
                disabled={!canRedo}
                iconName="redo"
              />
            </div>
          </div>

          {(isVideoTooLarge || isResultTooLarge) && (
            <div className={styles.panelNote}>{lang('VideoTooLargeToEdit')}</div>
          )}
          {isAudioUnsupported && !isAvatar && <div className={styles.panelNote}>{lang('VideoAudioUnsupported')}</div>}
          {isAvatarVideoUnsupported && <div className={styles.panelNote}>{lang('AvatarVideoUnsupported')}</div>}
          {restrictedNoteKey && <div className={styles.panelNote}>{lang(restrictedNoteKey)}</div>}

          <div className={styles.panelTabs} inert={isExporting}>
            {isMobileStory ? (
              isMobileStoryToolOpen && (
                <div key={activeTab.id} className={styles.panelContent}>
                  {renderPanel(true)}
                </div>
              )
            ) : (
              <Transition
                ref={transitionRef}
                name={resolveTransitionName('slideOptimized', animationLevel, undefined, lang.isRtl)}
                activeKey={activeTabIndex}
                shouldRestoreHeight
                className={buildClassName(styles.panelContent, 'custom-scroll')}
              >
                {renderPanel}
              </Transition>
            )}
            <TabList
              tabs={tabs}
              activeTab={activeTabIndex}
              stretched
              withFadeMask
              fadeMaskClassName={styles.modeTabsFade}
              onSwitchTab={handleTabSwitch}
              className={styles.modeTabs}
              tabClassName={styles.modeTab}
            />
          </div>
        </div>

        {isMobileStory && (
          <div className={styles.mobileStoryBar} inert={isExporting}>
            <Button
              round
              color="translucent"
              size="smaller"
              iconName={isMobileStoryToolOpen ? 'close' : 'arrow-left'}
              ariaLabel={lang(isMobileStoryToolOpen ? 'Close' : 'Back')}
              onClick={isMobileStoryToolOpen ? handleMobileStoryToolCancel : handleCloseRequest}
            />
            <div className={styles.mobileStoryTools}>
              {availableTabs.map((tab, index) => (
                <button
                  type="button"
                  key={tab.id}
                  data-tool={tab.id}
                  className={buildClassName(
                    styles.mobileStoryTool,
                    isMobileStoryToolOpen && activeTab.id === tab.id && styles.mobileStoryToolActive,
                  )}
                  aria-label={lang(tab.labelKey)}
                  aria-pressed={isMobileStoryToolOpen && activeTab.id === tab.id}
                  onClick={() => handleMobileStoryTab(index)}
                >
                  <Icon name={tab.icon} />
                </button>
              ))}
            </div>
            {isMobileStoryToolOpen ? (
              <Button
                round
                color="primary"
                size="smaller"
                iconName="check"
                ariaLabel={lang('Done')}
                onClick={handleMobileStoryToolClose}
              />
            ) : (
              <Button
                round
                color="primary"
                size="smaller"
                iconName={story.isEditing ? 'check' : 'arrow-right'}
                ariaLabel={lang(story.isEditing ? 'Save' : 'Next')}
                disabled={isSaveDisabled}
                isLoading={isExporting}
                onClick={handleSave}
              />
            )}
          </div>
        )}

        {onSaveDraft ? (
          <Modal
            isOpen={isDiscardDialogOpen}
            header={discardDialogHeader}
            dialogClassName="component-theme-dark"
            width="slim"
            height="auto"
            ariaLabel={lang('StoryDiscardTitle')}
            onClose={handleDiscardDialogClose}
          >
            <p>{lang('StoryDiscardDescription')}</p>
            <ModalFooterActions isVertical className={styles.discardActions}>
              <Button
                pill
                fluid
                noForcedUpperCase
                color="translucent"
                className={styles.discardActionDanger}
                disabled={isSavingDraft}
                onClick={handleDiscard}
              >
                {lang(story?.isDraft ? 'StoryDeleteDraft' : 'Discard')}
              </Button>
              <Button
                pill
                fluid
                noForcedUpperCase
                color="translucent"
                disabled={!source}
                isLoading={isSavingDraft}
                onClick={handleSaveDraft}
              >
                {lang(story?.isDraft ? 'StoryKeepDraft' : 'StorySaveDraft')}
              </Button>
              <Button
                pill
                fluid
                noForcedUpperCase
                color="translucent"
                disabled={isSavingDraft}
                onClick={handleDiscardDialogClose}
              >
                {lang('Cancel')}
              </Button>
            </ModalFooterActions>
          </Modal>
        ) : (
          <ConfirmDialog
            isOpen={isDiscardDialogOpen}
            className="component-theme-dark"
            title={lang(isStory ? 'StoryDiscardTitle' : 'DiscardChanges')}
            text={lang(isStory ? 'StoryDiscardDescription' : 'PhotoEditorDiscardAlert')}
            confirmLabel={lang('Discard')}
            confirmIsDestructive
            confirmHandler={handleDiscard}
            onClose={closeDiscardDialog}
          />
        )}
        {isCoverAvailable && (
          <MediaEditor
            isOpen={Boolean(coverImageSource)}
            source={coverImageSource}
            lockedAspectRatio={outputSize.width / outputSize.height}
            onClose={handleCoverImageClose}
            onApply={handleCoverImageApply}
          />
        )}
      </div>
    </Portal>
  );
};

export default memo(MediaEditor);
