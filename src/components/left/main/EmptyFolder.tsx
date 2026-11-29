import { memo, useCallback } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiChatFolder, ApiSticker } from '../../../api/types';
import type { FolderEditDispatch } from '../../../hooks/reducers/useFoldersReducer';
import { SettingsScreens } from '../../../types';

import { selectAnimatedEmoji, selectChatFolder } from '../../../global/selectors';

import useAppLayout from '../../../hooks/useAppLayout';
import useLang from '../../../hooks/useLang';

import AnimatedIconFromSticker from '../../common/AnimatedIconFromSticker';
import Button from '../../ui/Button';

import styles from './EmptyFolder.module.scss';

type OwnProps = {
  folderId?: number;
  folderType: 'all' | 'archived' | 'saved' | 'folder';
  isUnreadOnly?: boolean;
  foldersDispatch: FolderEditDispatch;
};

type StateProps = {
  chatFolder?: ApiChatFolder;
  animatedEmoji?: ApiSticker;
};

const ICON_SIZE = 96;

const EmptyFolder = ({
  chatFolder, animatedEmoji, isUnreadOnly, foldersDispatch,
}: OwnProps & StateProps) => {
  const { openSettingsScreen } = getActions();
  const lang = useLang();
  const { isMobile } = useAppLayout();

  const handleEditFolder = useCallback(() => {
    foldersDispatch({ type: 'editFolder', payload: chatFolder });
    openSettingsScreen({ screen: SettingsScreens.FoldersEditFolderFromChatList });
  }, [chatFolder, foldersDispatch]);

  const description = isUnreadOnly
    ? lang('FilterNoUnreadChatsText')
    : lang(chatFolder ? 'ChatListEmptyChatListFilterText' : 'ChatEmptyChat');

  return (
    <div className={styles.root}>
      <div className={styles.sticker}>
        {animatedEmoji && <AnimatedIconFromSticker sticker={animatedEmoji} size={ICON_SIZE} />}
      </div>
      <h3 className={styles.title} dir="auto">
        {lang(isUnreadOnly ? 'FilterNoUnreadChats' : 'FilterNoChatsToDisplay')}
      </h3>
      <p className={styles.description} dir="auto">{description}</p>
      {chatFolder && !isUnreadOnly && (
        <Button
          ripple={!isMobile}
          fluid
          pill
          iconName="settings"
          onClick={handleEditFolder}
          isRtl={lang.isRtl}
        >
          <div className={styles.buttonText}>
            {lang('ChatListEmptyChatListEditFilter')}
          </div>
        </Button>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>((global, { folderId, folderType }): Complete<StateProps> => {
  const chatFolder = folderId && folderType === 'folder' ? selectChatFolder(global, folderId) : undefined;

  return {
    chatFolder,
    animatedEmoji: selectAnimatedEmoji(global, '📂'),
  };
})(EmptyFolder));
