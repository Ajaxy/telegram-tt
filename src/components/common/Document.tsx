import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../lib/teact/teact';
import { getActions, getGlobal } from '../../global';

import type { ApiDocument, ApiMessage, MediaContent } from '../../api/types';
import type { ObserveFn } from '../../hooks/useIntersectionObserver';
import type { MenuItemContextAction } from '../ui/ListItem';

import {
  getDocumentMediaHash,
  getMediaFormat,
  getMediaTransferState,
  isDocumentVideo,
} from '../../global/helpers';
import { isIpRevealingMedia } from '../../util/media/ipRevealingMedia';
import { getDocumentExtension, getDocumentHasPreview } from './helpers/documentInfo';
import { preloadDocumentMedia } from './helpers/preloadDocumentMedia';

import useFlag from '../../hooks/useFlag';
import { useIsIntersecting } from '../../hooks/useIntersectionObserver';
import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';
import useMediaWithLoadProgress from '../../hooks/useMediaWithLoadProgress';

import Checkbox from '../ui/Checkbox';
import ConfirmDialog from '../ui/ConfirmDialog';
import File from './File';
import SensitiveContentConfirmModal from './SensitiveContentConfirmModal';

type OwnProps = {
  document: ApiDocument;
  observeIntersection?: ObserveFn;
  fileSize?: 'small' | 'medium' | 'large';
  isSelected?: boolean;
  isSelectable?: boolean;
  canAutoLoad?: boolean;
  uploadProgress?: number;
  datetime?: number;
  className?: string;
  sender?: string;
  autoLoadFileMaxSizeMb?: number;
  isDownloading?: boolean;
  noDownload?: boolean;
  shouldWarnAboutFiles?: boolean;
  isMediaNsfw?: boolean;
  id?: string;
  mediaIndex?: number;
  onCancelUpload?: NoneToVoidFunction;
  contextActions?: MenuItemContextAction[];
} & ({
  message: ApiMessage;
  onDateClick: (arg: ApiMessage) => void;
  onMediaClick?: (messageId: number, chatId: string, mediaIndex?: number) => void;
} | {
  message?: ApiMessage;
  onDateClick?: never;
  onMediaClick?: NoneToVoidFunction;
});

const BYTES_PER_MB = 1024 * 1024;

const Document = ({
  document,
  observeIntersection,
  fileSize,
  canAutoLoad,
  autoLoadFileMaxSizeMb,
  uploadProgress,
  datetime,
  className,
  sender,
  isSelected,
  isSelectable,
  shouldWarnAboutFiles,
  isMediaNsfw,
  isDownloading,
  noDownload,
  message,
  id,
  mediaIndex,
  onCancelUpload,
  onMediaClick,
  onDateClick,
  contextActions,
}: OwnProps) => {
  const {
    cancelMediaDownload, downloadMedia, setSharedSettingOption, updateContentSettings, openAgeVerificationModal,
  } = getActions();

  const ref = useRef<HTMLDivElement>();

  const lang = useLang();
  const [isFileIpDialogOpen, openFileIpDialog, closeFileIpDialog] = useFlag();
  const [shouldRenderFileIpDialog, markRenderFileIpDialog, unmarkRenderFileIpDialog] = useFlag();
  const [shouldNotWarnAboutFiles, setShouldNotWarnAboutFiles] = useState(false);
  const [isNsfwRevealed, revealNsfw] = useFlag();
  const [isNsfwModalOpen, openNsfwModal, closeNsfwModal] = useFlag();
  const [shouldRenderNsfwModal, markRenderNsfwModal, unmarkRenderNsfwModal] = useFlag();
  const [shouldAlwaysShowNsfw, setShouldAlwaysShowNsfw] = useState(false);
  const isNsfwHidden = isMediaNsfw && !isNsfwRevealed;

  const { fileName, size, mimeType } = document;
  const extension = getDocumentExtension(document) || '';

  const isIntersecting = useIsIntersecting(ref, observeIntersection);
  const [wasIntersected, markIntersected] = useFlag();
  useEffect(() => {
    if (isIntersecting) {
      markIntersected();
    }
  }, [isIntersecting, markIntersected]);

  // Auto-loading does not use global download manager because requires additional click to save files locally
  const [isLoadAllowed, setIsLoadAllowed] = useState(
    canAutoLoad && (!autoLoadFileMaxSizeMb || size <= autoLoadFileMaxSizeMb * BYTES_PER_MB),
  );

  const shouldDownload = Boolean(isDownloading || (isLoadAllowed && wasIntersected && document.id));

  const documentHash = getDocumentMediaHash(document, 'download');
  const { loadProgress: downloadProgress, mediaData } = useMediaWithLoadProgress(
    documentHash, !shouldDownload, getMediaFormat(document, 'download'),
  );
  const isLoaded = Boolean(mediaData);

  const {
    isUploading, isTransferring, transferProgress,
  } = getMediaTransferState(
    uploadProgress || downloadProgress,
    shouldDownload && !isLoaded,
    uploadProgress !== undefined,
  );

  const hasPreview = getDocumentHasPreview(document);
  const previewMedia = useMemo<MediaContent | undefined>(
    () => (hasPreview ? { document } : undefined),
    [document, hasPreview],
  );

  const shouldForceDownload = document.innerMediaType === 'photo' && document.mediaSize
    && !document.mediaSize.fromDocumentAttribute && !document.mediaSize.fromPreload;

  const withMediaViewer = onMediaClick && document.innerMediaType && !shouldForceDownload;
  const actionLabel = isDownloading || isTransferring
    ? lang('ContextCancelDownload')
    : withMediaViewer ? lang('Open') : undefined;

  useEffect(() => {
    const fileEl = ref.current;
    if (!withMediaViewer || !fileEl || !message) return;

    const onHover = () => {
      preloadDocumentMedia(message);
    };

    fileEl.addEventListener('mouseenter', onHover);

    return () => {
      fileEl.removeEventListener('mouseenter', onHover);
    };
  }, [withMediaViewer, message]);

  const handleDownload = useLastCallback(() => {
    if (noDownload) return;
    downloadMedia({ media: document, originMessage: message });
  });

  const handleClick = useLastCallback(() => {
    if (isUploading) {
      if (onCancelUpload) {
        onCancelUpload();
      }
      return;
    }

    if (isDownloading) {
      cancelMediaDownload({ media: document });
      return;
    }

    if (isTransferring) {
      setIsLoadAllowed(false);
      return;
    }

    // As with a sensitive photo, the first click only asks to reveal it
    if (isNsfwHidden) {
      if (getGlobal().appConfig.needAgeVideoVerification) {
        openAgeVerificationModal();
        return;
      }
      markRenderNsfwModal();
      openNsfwModal();
      return;
    }

    if (withMediaViewer) {
      if (message) {
        onMediaClick?.(message.id, message.chatId, mediaIndex);
      } else if (onMediaClick) {
        (onMediaClick as NoneToVoidFunction)();
      }
      return;
    }

    if (isIpRevealingMedia({ mimeType, extension }) && shouldWarnAboutFiles) {
      markRenderFileIpDialog();
      openFileIpDialog();
      return;
    }

    handleDownload();
  });

  const handleNsfwConfirm = useLastCallback(() => {
    closeNsfwModal();
    revealNsfw();

    if (shouldAlwaysShowNsfw) {
      updateContentSettings({ isSensitiveEnabled: true });
    }
  });

  const handleFileIpConfirm = useLastCallback(() => {
    setSharedSettingOption({ shouldWarnAboutFiles: !shouldNotWarnAboutFiles });
    closeFileIpDialog();
    handleDownload();
  });

  const handleDateClick = useLastCallback(() => {
    onDateClick?.(message);
  });

  return (
    <File
      ref={ref}
      id={id}
      name={fileName}
      extension={extension}
      size={size}
      timestamp={datetime}
      previewMedia={previewMedia}
      isPreviewSpoiler={isNsfwHidden}
      observeIntersection={observeIntersection}
      previewSize={fileSize}
      isTransferring={isTransferring}
      isUploading={isUploading}
      transferProgress={transferProgress}
      className={className}
      sender={sender}
      isSelectable={isSelectable}
      isSelected={isSelected}
      actionIcon={withMediaViewer ? (isDocumentVideo(document) ? 'play' : 'eye') : 'download'}
      actionLabel={actionLabel}
      contextActions={contextActions}
      onClick={!noDownload || withMediaViewer || (isUploading && onCancelUpload) ? handleClick : undefined}
      onDateClick={onDateClick ? handleDateClick : undefined}
    >
      {shouldRenderNsfwModal && (
        <SensitiveContentConfirmModal
          isOpen={isNsfwModalOpen}
          shouldAlwaysShow={shouldAlwaysShowNsfw}
          onClose={closeNsfwModal}
          onCloseAnimationEnd={unmarkRenderNsfwModal}
          onAlwaysShowChanged={setShouldAlwaysShowNsfw}
          confirmHandler={handleNsfwConfirm}
        />
      )}
      {shouldRenderFileIpDialog && (
        <ConfirmDialog
          isOpen={isFileIpDialogOpen}
          onClose={closeFileIpDialog}
          onCloseAnimationEnd={unmarkRenderFileIpDialog}
          confirmHandler={handleFileIpConfirm}
        >
          {lang('LaunchSvgWarning')}
          <Checkbox
            className="dialog-checkbox"
            checked={shouldNotWarnAboutFiles}
            label={lang('LaunchExeDontAsk')}
            onCheck={setShouldNotWarnAboutFiles}
          />
        </ConfirmDialog>
      )}
    </File>
  );
};

export default memo(Document);
