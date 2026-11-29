import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { StoryPublisherState, StoryPublishSettings } from '../../../types';
import type { MediaEditorStoryDraft, MediaEditorStoryResult } from '../../../types/mediaEditor';
import type { MediaEditorResult } from '../../ui/mediaEditor/MediaEditor';

import { selectIsCurrentUserPremium, selectTabState } from '../../../global/selectors';
import captureEscKeyListener from '../../../util/captureEscKeyListener';
import { enterDarkModalScope } from '../../../util/darkModalScope';
import { fetchBlob } from '../../../util/files';
import generateUniqueId from '../../../util/generateUniqueId';
import { deleteStoryDraft, saveStoryDraft } from '../../../util/storyDrafts';

import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useLastCallback from '../../../hooks/useLastCallback';
import useSyncEffect from '../../../hooks/useSyncEffect';

import MediaEditor from '../../ui/mediaEditor/MediaEditor.async';
import ShowTransition from '../../ui/ShowTransition';
import Spinner from '../../ui/Spinner';
import StoryPublishModal from './StoryPublishModal';

import styles from './StoryPublisher.module.scss';

type StateProps = {
  publisher?: StoryPublisherState;
  rememberedPeriod?: number;
  isPremium?: boolean;
  currentUserId?: string;
};

const StoryPublisher = ({
  publisher, rememberedPeriod, isPremium, currentUserId,
}: StateProps) => {
  const {
    setStoryPublisherStep, closeStoryPublisher, postStory, editStory, repostStory, showNotification,
    loadStoriesBlocklist, loadChatsToPostStories,
  } = getActions();

  const [result, setResult] = useState<MediaEditorStoryResult | undefined>();
  const renderingPublisher = useCurrentOrPrev(publisher);
  const step = publisher?.step;

  // The settings window stays mounted for its closing animation, so each publishing session gets a fresh one
  const sessionKeyRef = useRef(0);
  const isActive = Boolean(publisher);
  useSyncEffect(() => {
    if (isActive) sessionKeyRef.current++;
  }, [isActive]);

  // The loading spinner is not a dark layer: a refusal closes it and opens its modal in the same render
  const hasDarkLayer = isActive && step !== 'loading';
  useEffect(() => (hasDarkLayer ? enterDarkModalScope() : undefined), [hasDarkLayer]);

  const peerId = renderingPublisher?.peerId;

  // The lists of the settings window load with the session, so the window doesn't shift when it opens
  useEffect(() => {
    if (!isActive || peerId !== currentUserId) return;

    loadStoriesBlocklist();
    loadChatsToPostStories();
  }, [isActive, peerId, currentUserId]);

  const handleLoadingClose = useLastCallback(() => {
    closeStoryPublisher();
  });

  useEffect(() => (step === 'loading' ? captureEscKeyListener(handleLoadingClose) : undefined), [step]);

  const edit = renderingPublisher?.edit;
  const draft = renderingPublisher?.draft;
  const repost = renderingPublisher?.repost;
  const initialPeriod = isPremium ? draft?.period ?? rememberedPeriod : undefined;
  const editorStory = useMemo(() => (peerId ? {
    peerId,
    period: initialPeriod,
    caption: edit?.caption ?? draft?.caption ?? renderingPublisher?.caption,
    initialWidget: renderingPublisher?.widget,
    isEditing: Boolean(edit),
    retainedAreas: edit?.retainedAreas,
    isDraft: Boolean(draft),
    music: renderingPublisher?.music,
    draftMusic: draft?.music,
  } : undefined), [
    peerId, initialPeriod, edit, draft,
    renderingPublisher?.caption, renderingPublisher?.widget, renderingPublisher?.music,
  ]);

  const handleEditorClose = useLastCallback(() => {
    closeStoryPublisher();
  });

  const handleEditorApply = useLastCallback((editorResult: MediaEditorResult) => {
    if (editorResult.kind !== 'story') return;

    if (edit) {
      editStory({ result: editorResult });
      return;
    }

    setResult(editorResult);
    setStoryPublisherStep({ step: 'settings' });
  });

  const handleSaveDraft = useLastCallback(async (editorDraft: MediaEditorStoryDraft) => {
    const source = renderingPublisher!.source!;
    const { music } = editorDraft;
    const media = await fetchBlob(source.blobUrl).catch(() => undefined);
    const isSaved = Boolean(media) && (!music || Boolean(music.blob)) && await saveStoryDraft({
      id: draft?.id ?? generateUniqueId(),
      peerId: peerId!,
      media,
      mimeType: source.mimeType,
      filename: source.filename,
      editState: editorDraft.editState,
      caption: editorDraft.caption,
      period: editorDraft.period,
      thumbnail: editorDraft.previewBlob,
      music: music && { audio: music.audio, trim: music.trim, media: music.blob! },
    }).then(() => true, () => false);

    showNotification({ message: { key: isSaved ? 'StoryDraftSaved' : 'StoryDraftFailed' } });
    return isSaved;
  });

  const handleDeleteDraft = useLastCallback(() => {
    void deleteStoryDraft(draft!.id);
  });

  const handleSettingsClose = useLastCallback(() => {
    if (repost) {
      closeStoryPublisher();
      return;
    }

    setStoryPublisherStep({ step: 'editor' });
  });

  const handlePost = useLastCallback((settings: StoryPublishSettings) => {
    if (repost) {
      repostStory({ settings });
      return;
    }

    if (!result) return;

    postStory({ result, settings });
    setResult(undefined);
  });

  return (
    <>
      <ShowTransition isOpen={step === 'loading'} className={styles.loading} onClick={handleLoadingClose}>
        <Spinner color="white" />
      </ShowTransition>
      <MediaEditor
        isOpen={!repost && (step === 'editor' || step === 'settings')}
        isInactive={step === 'settings'}
        source={renderingPublisher?.source}
        initialEditState={edit?.editState ?? draft?.editState}
        story={editorStory}
        onClose={handleEditorClose}
        onApply={handleEditorApply}
        onSaveDraft={edit ? undefined : handleSaveDraft}
        onDeleteDraft={draft ? handleDeleteDraft : undefined}
      />
      {renderingPublisher && (
        <StoryPublishModal
          key={sessionKeyRef.current}
          isOpen={step === 'settings'}
          peerId={renderingPublisher.peerId}
          period={repost ? undefined : result?.period}
          caption={repost ? undefined : result?.caption}
          onClose={handleSettingsClose}
          onPost={handlePost}
        />
      )}
    </>
  );
};

export default memo(withGlobal((global): Complete<StateProps> => ({
  publisher: selectTabState(global).storyPublisher,
  rememberedPeriod: global.settings.storyPostSettings?.period,
  isPremium: selectIsCurrentUserPremium(global),
  currentUserId: global.currentUserId,
}))(StoryPublisher));
