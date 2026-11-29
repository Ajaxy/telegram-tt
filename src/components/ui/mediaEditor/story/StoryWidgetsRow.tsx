import {
  memo, useEffect, useMemo, useRef, useState,
} from '@teact';
import { getActions, getGlobal } from '../../../../global';

import type { GlobalState } from '../../../../global/types';
import type { EditorLayer, MediaEditDocument, StoryWidget } from '../../../../types/mediaEditor';
import type { Size } from '../render/transform';

import { SUPPORTED_PHOTO_CONTENT_TYPES } from '../../../../config';
import { isSameReaction } from '../../../../global/helpers';
import { selectIsCurrentUserPremium, selectTabState } from '../../../../global/selectors';
import { isValidProtocol } from '../../../../util/browser/url';
import { getGeolocationStatus } from '../../../../util/browser/windowEnvironment';
import { openSystemFilesDialog } from '../../../../util/systemFilesDialog';
import { callApi } from '../../../../api/gramjs';
import { REM } from '../../../common/helpers/mediaDimensions';
import { buildRetainedAreasTransform } from '../editDocument';
import { transformRetainedAreas } from './mediaAreas';
import {
  cacheWeather, countRetainedAreas, countWidgets, createPhotoLayer, createWidgetLayer, getCachedWeather,
  getStoryWidgetLimit, MARKDOWN_OPTIONS, showStoryWidgetLimitNotification,
} from './storyWidgets';

import useSelector from '../../../../hooks/data/useSelector';
import useInterval from '../../../../hooks/schedulers/useInterval';
import useLang from '../../../../hooks/useLang';
import useLastCallback from '../../../../hooks/useLastCallback';

import Icon from '../../../common/icons/Icon';
import Button from '../../Button';
import ConfirmDialog from '../../ConfirmDialog';
import InputText from '../../InputText';
import ReactionBubble from './ReactionBubble';

import styles from './StoryWidgetsRow.module.scss';

type OwnProps = {
  doc: MediaEditDocument;
  sourceSize?: Size;
  onLayerAdd: (layer: EditorLayer) => void;
};

const selectAvailableReactions = (global: GlobalState) => global.reactions.availableReactions;
const selectStoryMusic = (global: GlobalState) => selectTabState(global).storyPublisher?.music;
const selectRetainedAreas = (global: GlobalState) => selectTabState(global).storyPublisher?.edit?.retainedAreas;
// Music is mixed into the media, so it goes only with a new story
const selectCanAddStoryMusic = (global: GlobalState) => {
  const publisher = selectTabState(global).storyPublisher;
  return Boolean(publisher && !publisher.edit);
};

const DEFAULT_REACTION = { type: 'emoji', emoticon: '❤' } as const;
const REACTION_PREVIEW_SIZE = 2 * REM;
const PREVIEW_REACTIONS_COUNT = 8;
const PHOTO_CONTENT_TYPES = Array.from(SUPPORTED_PHOTO_CONTENT_TYPES).join(',');
const PREVIEW_REACTION_INTERVAL = 3000;
const URL_PROTOCOL_REGEX = /^[a-z][a-z\d+.-]*:\/\//i;
const LINK_PROTOCOLS = ['http', 'https', 'tg', 'ton'];

const StoryWidgetsRow = ({ doc, sourceSize, onLayerAdd }: OwnProps) => {
  const { showNotification, openMusicPicker, setStoryPublisherMusic } = getActions();

  const lang = useLang();
  const isPremium = useSelector(selectIsCurrentUserPremium);
  const availableReactions = useSelector(selectAvailableReactions);
  const music = useSelector(selectStoryMusic);
  const canAddMusic = useSelector(selectCanAddStoryMusic);
  const [linkUrl, setLinkUrl] = useState<string | undefined>();
  const [isWeatherLoading, setIsWeatherLoading] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);

  const previewReactions = useMemo(() => {
    const reactions = (availableReactions || [])
      .filter(({ isInactive, reaction }) => !isInactive && !isSameReaction(reaction, DEFAULT_REACTION))
      .slice(0, PREVIEW_REACTIONS_COUNT - 1)
      .map(({ reaction }) => reaction);
    return [DEFAULT_REACTION, ...reactions];
  }, [availableReactions]);

  useInterval(() => {
    setPreviewIndex((current) => current + 1);
  }, previewReactions.length > 1 ? PREVIEW_REACTION_INTERVAL : undefined, true);
  const isUnmountedRef = useRef(false);

  useEffect(() => () => {
    isUnmountedRef.current = true;
  }, []);

  const addWidget = useLastCallback((widget: StoryWidget) => {
    onLayerAdd(createWidgetLayer(widget));
  });

  function getRetainedAreas() {
    const areas = selectRetainedAreas(getGlobal());
    return areas && sourceSize
      ? transformRetainedAreas(areas, buildRetainedAreasTransform(doc.crop, sourceSize))
      : areas;
  }

  const handleLinkClick = useLastCallback(() => {
    if (!isPremium) {
      showNotification({
        message: { key: 'StoryLinkPremium', options: MARKDOWN_OPTIONS },
        action: { action: 'openPremiumModal', payload: { initialSection: 'stories' } },
        actionText: { key: 'PremiumMore' },
      });
      return;
    }

    const limit = getStoryWidgetLimit('link');
    if (countWidgets(doc.layers, 'link') + countRetainedAreas(getRetainedAreas(), 'url') >= limit) {
      showStoryWidgetLimitNotification('link', limit);
      return;
    }

    setLinkUrl('');
  });

  const linkWidgetUrl = linkUrl !== undefined ? buildLinkWidgetUrl(linkUrl) : undefined;

  const handleLinkConfirm = useLastCallback(() => {
    setLinkUrl(undefined);
    addWidget({ type: 'link', url: linkWidgetUrl! });
  });

  const handleReactionClick = useLastCallback(() => {
    const limit = getStoryWidgetLimit('reaction');
    const count = countWidgets(doc.layers, 'reaction') + countRetainedAreas(getRetainedAreas(), 'suggestedReaction');
    if (count >= limit) {
      showStoryWidgetLimitNotification('reaction', limit);
      return;
    }

    addWidget({ type: 'reaction', reaction: DEFAULT_REACTION });
  });

  const handleMusicClick = useLastCallback(() => {
    if (music) {
      setStoryPublisherMusic({ music: undefined });
      return;
    }

    openMusicPicker({ chatId: getGlobal().currentUserId!, messageListType: 'thread', isForStory: true });
  });

  const handlePhotoClick = useLastCallback(() => {
    openSystemFilesDialog(PHOTO_CONTENT_TYPES, async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      const layer = file && await createPhotoLayer(file);
      if (isUnmountedRef.current) return;

      if (!layer) {
        showNotification({ message: { key: 'StoryInvalidFile' } });
        return;
      }

      onLayerAdd(layer);
    }, true);
  });

  const handleWeatherClick = useLastCallback(async () => {
    if (isWeatherLoading || countWidgets(doc.layers, 'weather')) return;

    setIsWeatherLoading(true);
    const { accessGranted, geolocation } = await getGeolocationStatus();
    const { latitude, longitude } = geolocation ?? {};
    const weather = latitude !== undefined && longitude !== undefined ? (
      getCachedWeather(latitude, longitude) ?? await callApi('fetchStoryWeather', {
        botUsername: getGlobal().appConfig.weatherSearchUsername, latitude, longitude,
      })
    ) : undefined;
    // The editor may have moved on to another story meanwhile
    if (isUnmountedRef.current) return;

    setIsWeatherLoading(false);

    if (!accessGranted) {
      showNotification({ message: { key: 'PermissionNoLocationPosition' } });
      return;
    }

    if (!geolocation) {
      showNotification({ message: { key: 'ShareYouLocationUnable' } });
      return;
    }

    if (!weather) {
      showNotification({ message: { key: 'StoryWeatherFailed' } });
      return;
    }

    cacheWeather(latitude!, longitude!, weather);
    addWidget({ type: 'weather', emoji: weather.emoji, temperatureC: weather.temperatureC });
  });

  const handleLinkChange = useLastCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setLinkUrl(e.target.value);
  });

  const closeLinkDialog = useLastCallback(() => setLinkUrl(undefined));

  return (
    <div className={styles.root}>
      <Button className={styles.widget} size="smaller" color="translucent" pill fluid onClick={handleLinkClick}>
        <Icon name="link" />
        {lang('StoryWidgetLink')}
      </Button>
      {!countWidgets(doc.layers, 'weather') && (
        <Button
          className={styles.widget}
          size="smaller"
          color="translucent"
          pill
          fluid
          isLoading={isWeatherLoading}
          onClick={handleWeatherClick}
        >
          <Icon name="weather" />
          {lang('StoryWidgetWeather')}
        </Button>
      )}
      {canAddMusic && (
        <Button className={styles.widget} size="smaller" color="translucent" pill fluid onClick={handleMusicClick}>
          <Icon name="music-note" />
          <span className={styles.widgetLabel}>{music ? (music.title || music.fileName) : lang('AttachMusic')}</span>
          {music && <Icon name="close" className={styles.widgetRemove} />}
        </Button>
      )}
      <Button className={styles.widget} size="smaller" color="translucent" pill fluid onClick={handlePhotoClick}>
        <Icon name="camera" />
        {lang('AttachPhoto')}
      </Button>
      <Button
        className={styles.reaction}
        size="smaller"
        color="translucent"
        round
        ariaLabel={lang('StoryWidgetReaction')}
        onClick={handleReactionClick}
      >
        <ReactionBubble
          reaction={previewReactions[previewIndex % previewReactions.length]}
          containerId="story-widget-button"
          size={REACTION_PREVIEW_SIZE}
        />
      </Button>
      <ConfirmDialog
        isOpen={linkUrl !== undefined}
        className="component-theme-dark"
        title={lang('StoryWidgetLink')}
        confirmLabel={lang('Add')}
        isConfirmDisabled={!linkWidgetUrl}
        confirmHandler={handleLinkConfirm}
        onClose={closeLinkDialog}
      >
        <InputText
          value={linkUrl}
          placeholder={lang('StoryWidgetLinkPlaceholder')}
          inputMode="url"
          autoFocus
          onChange={handleLinkChange}
        />
      </ConfirmDialog>
    </div>
  );
};

function buildLinkWidgetUrl(value: string) {
  const trimmed = value.trim();
  const url = URL_PROTOCOL_REGEX.test(trimmed) ? trimmed : `https://${trimmed}`;
  return isValidProtocol(url, LINK_PROTOCOLS) ? url : undefined;
}

export default memo(StoryWidgetsRow);
