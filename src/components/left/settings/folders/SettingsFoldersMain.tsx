import {
  memo, useCallback, useEffect, useMemo, useState,
} from '../../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../../global';

import type { ApiChatFolder } from '../../../../api/types';
import type { FoldersPosition } from '../../../../types';

import {
  ALL_FOLDER_ID, FOLDERS_POSITION_LEFT, FOLDERS_POSITION_TOP, STICKER_SIZE_FOLDER_SETTINGS,
} from '../../../../config';
import { getFolderDescriptionText } from '../../../../global/helpers';
import { selectIsCurrentUserPremium } from '../../../../global/selectors';
import { selectCurrentLimit } from '../../../../global/selectors/limits';
import buildClassName from '../../../../util/buildClassName';
import { isBetween } from '../../../../util/math';
import { MEMO_EMPTY_ARRAY } from '../../../../util/memo';
import { throttle } from '../../../../util/schedulers';
import { LOCAL_TGS_URLS } from '../../../common/helpers/animatedAssets';
import { renderTextWithEntities } from '../../../common/helpers/renderTextWithEntities';

import { useFolderManagerForChatsCount } from '../../../../hooks/useFolderManager';
import useHistoryBack from '../../../../hooks/useHistoryBack';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';
import { getPeerColorClass } from '../../../../hooks/usePeerColor';
import usePreviousDeprecated from '../../../../hooks/usePreviousDeprecated';

import AnimatedIconWithPreview from '../../../common/AnimatedIconWithPreview';
import Icon from '../../../common/icons/Icon';
import Island, { IslandOutside, IslandTitle } from '../../../gili/layout/Island';
import Row, { RowDividerInset } from '../../../gili/layout/Row';
import Surface from '../../../gili/layout/Surface';
import ContextMenuRow from '../../../gili/templates/ContextMenuRow';
import Button from '../../../ui/Button';
import Checkbox from '../../../ui/Checkbox';
import Draggable from '../../../ui/Draggable';
import Loading from '../../../ui/Loading';
import RadioGroup from '../../../ui/RadioGroup';

import styles from './SettingsFolders.module.scss';

type OwnProps = {
  isActive?: boolean;
  isMobile?: boolean;
  onCreateFolder: () => void;
  onEditFolder: (folder: ApiChatFolder) => void;
  onReset: () => void;
};

type StateProps = {
  isSynced?: boolean;
  folderIds?: number[];
  foldersById: Record<number, ApiChatFolder>;
  recommendedChatFolders?: ApiChatFolder[];
  maxFolders: number;
  isPremium?: boolean;
  areTagsEnabled?: boolean;
  foldersPosition: FoldersPosition;
};

type SortState = {
  orderedFolderIds?: number[];
  dragOrderIds?: number[];
  draggedIndex?: number;
};

const FOLDER_HEIGHT_PX = 64;
const runThrottledForLoadRecommended = throttle((cb) => cb(), 60000, true);

const SettingsFoldersMain = ({
  isActive,
  isSynced,
  foldersById,
  isPremium,
  recommendedChatFolders,
  maxFolders,
  areTagsEnabled,
  foldersPosition,
  isMobile,
  onCreateFolder,
  onEditFolder,
  onReset,
  folderIds,
}: OwnProps & StateProps) => {
  const {
    loadChatFolders,
    loadRecommendedChatFolders,
    addChatFolder,
    openLimitReachedModal,
    openDeleteChatFolderModal,
    sortChatFolders,
    toggleDialogFilterTags,
    openPremiumModal,
    setSharedSettingOption,
  } = getActions();

  const [state, setState] = useState<SortState>({
    orderedFolderIds: folderIds,
    dragOrderIds: folderIds,
    draggedIndex: undefined,
  });

  const prevFolderIds = usePreviousDeprecated(folderIds);

  // Sync folders state after changing folders in other clients
  useEffect(() => {
    if (prevFolderIds !== folderIds) {
      setState({
        orderedFolderIds: folderIds,
        dragOrderIds: folderIds,
        draggedIndex: undefined,
      });
    }
  }, [prevFolderIds, folderIds, state.orderedFolderIds?.length]);

  useEffect(() => {
    if (isActive && isSynced && !folderIds) loadChatFolders();
  }, [isActive, isSynced, folderIds]);

  // Due to the parent Transition, this component never gets unmounted,
  // that's why we use throttled API call on every update.
  useEffect(() => {
    runThrottledForLoadRecommended(() => {
      loadRecommendedChatFolders();
    });
  }, [loadRecommendedChatFolders]);

  const handleCreateFolder = useCallback(() => {
    if (Object.keys(foldersById).length >= maxFolders - 1) {
      openLimitReachedModal({
        limit: 'dialogFilters',
      });

      return;
    }

    onCreateFolder();
  }, [foldersById, maxFolders, onCreateFolder, openLimitReachedModal]);

  const lang = useLang();

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  const chatsCountByFolderId = useFolderManagerForChatsCount();
  const userFolders = useMemo(() => {
    if (!folderIds) {
      return undefined;
    }

    if (folderIds.length <= 1) {
      return MEMO_EMPTY_ARRAY;
    }

    return folderIds.map((id) => {
      const folder = foldersById[id];

      if (id === ALL_FOLDER_ID) {
        return {
          id,
          title: {
            text: lang('FilterAllChats'),
            entities: [],
          },
        };
      }

      return {
        id: folder.id,
        title: folder.title,
        subtitle: getFolderDescriptionText(lang, folder, chatsCountByFolderId[folder.id]),
        isChatList: folder.isChatList,
        color: folder.color,
        noTitleAnimations: folder.noTitleAnimations,
      };
    });
  }, [folderIds, foldersById, lang, chatsCountByFolderId]);

  const handleCreateFolderFromRecommended = useCallback((folder: ApiChatFolder) => {
    if (Object.keys(foldersById).length >= maxFolders - 1) {
      openLimitReachedModal({
        limit: 'dialogFilters',
      });

      return;
    }

    addChatFolder({ folder });
  }, [foldersById, maxFolders, addChatFolder, openLimitReachedModal]);

  const handleToggleTags = useCallback(() => {
    if (!isPremium) {
      return;
    }

    toggleDialogFilterTags({ isEnabled: !areTagsEnabled });
  }, [areTagsEnabled, isPremium, toggleDialogFilterTags]);

  const handleDrag = useCallback((translation: { x: number; y: number }, id: string | number) => {
    const delta = Math.round(translation.y / FOLDER_HEIGHT_PX);
    const index = state.orderedFolderIds?.indexOf(id as number) || 0;
    const dragOrderIds = state.orderedFolderIds?.filter((folderId) => folderId !== id);

    if (!dragOrderIds || !isBetween(index + delta, 0, folderIds?.length || 0)) {
      return;
    }

    dragOrderIds.splice(index + delta + (isPremium ? 0 : 1), 0, id as number);
    setState((current) => ({
      ...current,
      draggedIndex: index,
      dragOrderIds,
    }));
  }, [folderIds?.length, isPremium, state.orderedFolderIds]);

  const handleDragEnd = useCallback(() => {
    setState((current) => {
      sortChatFolders({ folderIds: current.dragOrderIds! });

      return {
        ...current,
        orderedFolderIds: current.dragOrderIds,
        draggedIndex: undefined,
      };
    });
  }, [sortChatFolders]);

  const handleFoldersPositionChange = useLastCallback((value: string) => {
    setSharedSettingOption({ foldersPosition: value as FoldersPosition });
  });

  const canCreateNewFolder = useMemo(() => {
    return !isPremium || Object.keys(foldersById).length < maxFolders - 1;
  }, [foldersById, isPremium, maxFolders]);

  return (
    <Surface scrollable className="settings-content no-border">
      <IslandOutside className="settings-content-header">
        <AnimatedIconWithPreview
          size={STICKER_SIZE_FOLDER_SETTINGS}
          tgsUrl={LOCAL_TGS_URLS.FoldersAll}
          className="settings-content-icon"
        />

        <p className="settings-item-description mb-3" dir="auto">
          {lang('CreateNewFilterInfo')}
        </p>

        {canCreateNewFolder && (
          <Button
            className="settings-button with-icon"
            color="primary"
            pill
            fluid
            onClick={handleCreateFolder}
            isRtl={lang.isRtl}
            iconName="add"
          >
            {lang('CreateNewFilter')}
          </Button>
        )}
      </IslandOutside>

      <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>{lang('Filters')}</IslandTitle>
      <Island>
        <div className="settings-sortable-container" style={`height: ${(folderIds?.length || 0) * FOLDER_HEIGHT_PX}px`}>
          {userFolders?.length ? userFolders.map((folder, i) => {
            const isBlocked = i > maxFolders - 1;
            const isDragged = state.draggedIndex === i;
            const draggedTop = (state.orderedFolderIds?.indexOf(folder.id) ?? 0) * FOLDER_HEIGHT_PX;
            const top = (state.dragOrderIds?.indexOf(folder.id) ?? 0) * FOLDER_HEIGHT_PX;

            const shouldRenderColor = folder?.color !== undefined && folder.color !== -1 && areTagsEnabled;

            if (folder.id === ALL_FOLDER_ID) {
              return (
                <Draggable
                  key={folder.id}
                  id={folder.id}
                  onDrag={handleDrag}
                  onDragEnd={handleDragEnd}
                  style={`top: ${isDragged ? draggedTop : top}px;`}
                  knobStyle={`${lang.isRtl ? 'left' : 'right'}: 0.375rem;`}
                  isDisabled={!isPremium || !isActive}
                >
                  <Row
                    key={folder.id}
                    title={renderTextWithEntities({
                      text: folder.title.text,
                      entities: folder.title.entities,
                      noCustomEmojiPlayback: folder.noTitleAnimations,
                    })}
                    titleClassName={styles.sortableText}
                    subtitle={lang('FoldersAllChatsDesc')}
                    subtitleClassName={styles.sortableText}
                    dividerInset={RowDividerInset.Edge}
                    className="drag-item allow-selection"
                    isInactive
                    isStatic
                  />
                </Draggable>
              );
            }

            return (
              <Draggable
                key={folder.id}
                id={folder.id}
                onDrag={handleDrag}
                onDragEnd={handleDragEnd}
                style={`top: ${isDragged ? draggedTop : top}px;`}
                knobStyle={`${lang.isRtl ? 'left' : 'right'}: ${shouldRenderColor ? '4rem' : '2.5rem'};`}
                isDisabled={isBlocked || !isActive}
              >
                <ContextMenuRow
                  title={(
                    <>
                      {renderTextWithEntities({
                        text: folder.title.text,
                        entities: folder.title.entities,
                        noCustomEmojiPlayback: folder.noTitleAnimations,
                      })}
                      {isBlocked && <Icon name="lock-filled" className="settings-folders-blocked-icon" />}
                    </>
                  )}
                  titleClassName={styles.sortableText}
                  subtitle={(
                    <>
                      {folder.isChatList && <Icon name="link" className="mr-1" />}
                      {folder.subtitle}
                    </>
                  )}
                  subtitleClassName={styles.sortableText}
                  after={shouldRenderColor && (
                    <div className={buildClassName(
                      'settings-folders-color-circle',
                      folder.color !== undefined && folder.color !== -1 && getPeerColorClass(folder.color),
                    )}
                    />
                  )}
                  dividerInset={RowDividerInset.Edge}
                  className="drag-item"
                  contextActions={[
                    {
                      handler: () => {
                        openDeleteChatFolderModal({ folderId: folder.id });
                      },
                      destructive: true,
                      title: lang('Delete'),
                      icon: 'delete',
                    },
                  ]}
                  withMenuButton
                  menuButtonClassName={styles.sortableMenuButton}
                  onClick={() => {
                    if (isBlocked) {
                      openLimitReachedModal({
                        limit: 'dialogFilters',
                      });
                    } else {
                      onEditFolder(foldersById[folder.id]);
                    }
                  }}
                />
              </Draggable>
            );
          }) : userFolders && !userFolders.length ? (
            <p className="settings-item-description my-4" dir="auto">
              {lang('SettingsFoldersEmpty')}
            </p>
          ) : <Loading />}
        </div>
      </Island>

      {(recommendedChatFolders && Boolean(recommendedChatFolders.length)) && (
        <>
          <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>
            {lang('FilterRecommended')}
          </IslandTitle>
          <Island>
            {recommendedChatFolders.map((folder) => (
              <Row
                key={folder.id}
                title={renderTextWithEntities({
                  text: folder.title.text,
                  entities: folder.title.entities,
                  noCustomEmojiPlayback: folder.noTitleAnimations,
                })}
                subtitle={folder.description}
                after={(
                  <Button
                    className={buildClassName('px-3', styles.recommendedAdd)}
                    color="primary"
                    size="tiny"
                    pill
                    fluid
                    tabIndex={-1}
                    isRtl={lang.isRtl}
                  >
                    {lang('Add')}
                  </Button>
                )}
                dividerInset={RowDividerInset.WideCompact}
                onClick={() => handleCreateFolderFromRecommended(folder)}
              />
            ))}
          </Island>
        </>
      )}
      <Island>
        <div className="settings-item-relative">
          <Checkbox
            label={lang('ShowFolderTags')}
            subLabel={lang('ShowFolderTagsHint')}
            checked={isPremium && areTagsEnabled}
            onChange={handleToggleTags}
            onClickLabel={(event) => {
              if (!isPremium) {
                event.preventDefault();
                openPremiumModal();
              }
            }}
          />
          {!isPremium && <Icon name="lock-filled" className="settings-folders-lock-icon" />}
        </div>
      </Island>
      {!isMobile && (
        <>
          <IslandTitle dir={lang.isRtl ? 'rtl' : undefined}>{lang('TabsPosition')}</IslandTitle>
          <Island>
            <RadioGroup
              name="tabsPosition"
              options={[{
                label: lang('TabsPositionLeft'),
                value: FOLDERS_POSITION_LEFT,
              }, {
                label: lang('TabsPositionTop'),
                value: FOLDERS_POSITION_TOP,
              }]}
              selected={foldersPosition}
              onChange={handleFoldersPositionChange}
            />
          </Island>
        </>
      )}
    </Surface>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const {
      orderedIds: folderIds,
      byId: foldersById,
      recommended: recommendedChatFolders,
      areTagsEnabled,
    } = global.chatFolders;

    return {
      isSynced: global.isSynced,
      folderIds,
      foldersById,
      isPremium: selectIsCurrentUserPremium(global),
      recommendedChatFolders,
      maxFolders: selectCurrentLimit(global, 'dialogFilters'),
      areTagsEnabled,
      foldersPosition: global.sharedState.settings.foldersPosition,
    };
  },
)(SettingsFoldersMain));
