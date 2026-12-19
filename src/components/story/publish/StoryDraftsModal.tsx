import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { SUPPORTED_VIDEO_CONTENT_TYPES } from '../../../config';
import { preloadImage } from '../../../util/files';
import { compact } from '../../../util/iteratees';
import { formatRecentTimestamp, secondsToDate } from '../../../util/localization/dateFormat';
import { deleteStoryDraft, getStoryDrafts, subscribeToStoryDraftsChanges } from '../../../util/storyDrafts';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import ListItem from '../../ui/ListItem';
import Modal from '../../ui/Modal';

import styles from './StoryDraftsModal.module.scss';

type OwnProps = {
  isOpen?: boolean;
};

type DraftItem = {
  id: string;
  date: number;
  isVideo: boolean;
  caption?: string;
  thumbnailUrl?: string;
};

const StoryDraftsModal = ({ isOpen }: OwnProps) => {
  const { closeStoryDrafts, openStoryDraft } = getActions();

  const lang = useLang();
  const [items, setItems] = useState<DraftItem[] | undefined>();

  useEffect(() => {
    if (!isOpen) return undefined;

    let isActive = true;
    let lastLoadId = 0;
    let thumbnailUrls: string[] = [];

    const load = async () => {
      const loadId = ++lastLoadId;
      const drafts = await getStoryDrafts().catch(() => undefined);
      if (!isActive) return;
      if (!drafts) {
        closeStoryDrafts();
        return;
      }

      const newItems = drafts.map(({
        id, date, mimeType, caption, thumbnail,
      }) => ({
        id,
        date,
        isVideo: SUPPORTED_VIDEO_CONTENT_TYPES.has(mimeType),
        caption: caption?.text,
        thumbnailUrl: thumbnail ? URL.createObjectURL(thumbnail) : undefined,
      }));
      const newThumbnailUrls = compact(newItems.map(({ thumbnailUrl }) => thumbnailUrl));
      // The window opens with its thumbnails loaded, so it appears in one go
      await Promise.all(newThumbnailUrls.map((url) => preloadImage(url).catch(() => undefined)));
      if (!isActive || loadId !== lastLoadId) {
        newThumbnailUrls.forEach((url) => URL.revokeObjectURL(url));
        return;
      }

      thumbnailUrls.forEach((url) => URL.revokeObjectURL(url));
      thumbnailUrls = newThumbnailUrls;
      setItems(newItems);
    };

    void load();
    const unsubscribe = subscribeToStoryDraftsChanges(load);

    return () => {
      isActive = false;
      unsubscribe();
      thumbnailUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [isOpen]);

  const handleCloseAnimationEnd = useLastCallback(() => {
    setItems(undefined);
  });

  const handleDelete = useLastCallback((e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setItems((current) => current?.filter((item) => item.id !== id));
    void deleteStoryDraft(id);
  });

  return (
    <Modal
      isOpen={isOpen && Boolean(items)}
      className={styles.modal}
      title={lang('StoryDrafts')}
      hasCloseButton
      onClose={closeStoryDrafts}
      onCloseAnimationEnd={handleCloseAnimationEnd}
    >
      {items && !items.length && <p className={styles.empty}>{lang('StoryDraftsEmpty')}</p>}
      {items?.map(({
        id, date, isVideo, caption, thumbnailUrl,
      }) => (
        <ListItem key={id} className={styles.item} onClick={() => openStoryDraft({ id })}>
          <div className={styles.thumbnail}>
            {thumbnailUrl && <img className={styles.thumbnailImage} src={thumbnailUrl} alt="" draggable={false} />}
          </div>
          <div className={styles.info}>
            <span className={styles.title}>{caption || lang(isVideo ? 'AttachVideo' : 'AttachPhoto')}</span>
            <span className={styles.date}>{formatRecentTimestamp(lang, secondsToDate(date))}</span>
          </div>
          <Button
            round
            color="translucent"
            size="smaller"
            ariaLabel={lang('StoryDeleteDraft')}
            isNestedControl
            onClick={(e) => handleDelete(e, id)}
          >
            <Icon name="delete" />
          </Button>
        </ListItem>
      ))}
    </Modal>
  );
};

export default memo(StoryDraftsModal);
