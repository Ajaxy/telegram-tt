import { memo, useMemo } from '../../../lib/teact/teact';
import { withGlobal } from '../../../global';

import type { ApiAppConfig, ApiPeerColors } from '../../../api/types';
import type { IconName } from '../../../types/icons';
import type { LangFn } from '../../../util/localization';

import { compact } from '../../../util/iteratees';

import useLang from '../../../hooks/useLang';

import Icon from '../../common/icons/Icon';
import Separator from '../../ui/Separator';

import styles from './BoostLevelList.module.scss';

type OwnProps = {
  currentLevel?: number;
  isGroup?: boolean;
};

type StateProps = {
  appConfig: ApiAppConfig;
  peerColors?: ApiPeerColors;
};

type Feature = [icon: IconName, title: string];

const LAST_LISTED_LEVEL = 10;
const WALLPAPERS_COUNT = 8;

const BoostLevelList = ({
  currentLevel,
  isGroup,
  appConfig,
  peerColors,
}: OwnProps & StateProps) => {
  const lang = useLang();

  const sections = useMemo(() => {
    const levels = getListedLevels(currentLevel, isGroup, appConfig);
    return levels.map((level) => ({
      level,
      features: isGroup
        ? getGroupFeatures(lang, level, appConfig, peerColors)
        : getChannelFeatures(lang, level, appConfig, peerColors),
    }));
  }, [lang, currentLevel, isGroup, appConfig, peerColors]);

  return (
    <div className={styles.root}>
      {sections.map(({ level, features }, index) => (
        <div key={level}>
          <Separator className={styles.header}>
            <span className={styles.badge}>
              {lang(index === 0 && currentLevel !== undefined ? 'BoostLevelUnlocks' : 'BoostsLevel', { level })}
            </span>
          </Separator>
          {features.map(([icon, title]) => (
            <div key={icon} className={styles.feature} dir={lang.isRtl ? 'rtl' : undefined}>
              <Icon name={icon} className={styles.icon} />
              {title}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

function getListedLevels(currentLevel = 0, isGroup: boolean | undefined, appConfig: ApiAppConfig) {
  const levels: number[] = [];
  for (let level = currentLevel + 1; level <= LAST_LISTED_LEVEL; level++) {
    levels.push(level);
  }

  const noAdsLevel = appConfig.channelRestrictAdsLevelMin;
  if (!isGroup && noAdsLevel > Math.max(currentLevel, LAST_LISTED_LEVEL)) {
    levels.push(noAdsLevel);
  }

  return levels;
}

function getGroupFeatures(
  lang: LangFn, level: number, appConfig: ApiAppConfig, peerColors?: ApiPeerColors,
): Feature[] {
  const profileColorsCount = getUnlockedColorsCount(peerColors?.profile, 'groupMinLevel', level);

  return compact<Feature>([
    level >= appConfig.groupCustomWallpaperLevelMin
    && ['feature-custom-wallpaper', lang('BoostFeatureCustomWallpaperGroup')],
    level >= appConfig.groupWallpaperLevelMin
    && ['feature-wallpaper', lang(
      'BoostFeatureWallpaperGroup', { count: WALLPAPERS_COUNT }, { pluralValue: WALLPAPERS_COUNT },
    )],
    level >= appConfig.groupEmojiStatusLevelMin && ['feature-emoji-status', lang('BoostFeatureEmojiStatuses')],
    level >= appConfig.groupTranscribeLevelMin && ['feature-transcription', lang('BoostFeatureTranscription')],
    level >= appConfig.groupProfileIconLevelMin && ['feature-cover-logo', lang('BoostFeatureProfileIconGroup')],
    level >= appConfig.groupEmojiStickersLevelMin && ['feature-emoji-pack', lang('BoostFeatureEmojiPack')],
    profileColorsCount > 0 && ['feature-cover-color', lang(
      'BoostFeatureProfileColorGroup', { count: profileColorsCount }, { pluralValue: profileColorsCount },
    )],
    ['feature-story', lang('BoostFeatureStoriesPerDay', { count: level }, { pluralValue: level })],
  ]);
}

function getChannelFeatures(
  lang: LangFn, level: number, appConfig: ApiAppConfig, peerColors?: ApiPeerColors,
): Feature[] {
  const linkColorsCount = getUnlockedColorsCount(peerColors?.general, 'channelMinLevel', level);
  // Higher levels only add styles that reuse the same name colors
  const nameColorsCount = getUnlockedColorsCount(peerColors?.general, 'channelMinLevel', 1);
  const profileColorsCount = getUnlockedColorsCount(peerColors?.profile, 'channelMinLevel', level);

  return compact<Feature>([
    level >= appConfig.channelRestrictAdsLevelMin && ['feature-no-ads', lang('BoostFeatureNoAds')],
    level >= appConfig.channelCustomWallpaperLevelMin
    && ['feature-custom-wallpaper', lang('BoostFeatureCustomWallpaper')],
    level >= appConfig.channelWallpaperLevelMin
    && ['feature-wallpaper', lang(
      'BoostFeatureWallpaper', { count: WALLPAPERS_COUNT }, { pluralValue: WALLPAPERS_COUNT },
    )],
    level >= appConfig.channelEmojiStatusLevelMin && ['feature-emoji-status', lang('BoostFeatureEmojiStatuses')],
    level >= appConfig.channelLinkIconLevelMin && ['feature-link-logo', lang('BoostFeatureLinkIcon')],
    linkColorsCount > 0 && ['feature-link-color', lang(
      'BoostFeatureLinkColor', { count: linkColorsCount }, { pluralValue: linkColorsCount },
    )],
    level >= appConfig.channelProfileIconLevelMin && ['feature-cover-logo', lang('BoostFeatureProfileIcon')],
    profileColorsCount > 0 && ['feature-cover-color', lang(
      'BoostFeatureProfileColor', { count: profileColorsCount }, { pluralValue: profileColorsCount },
    )],
    nameColorsCount > 0 && ['feature-name-color', lang(
      'BoostFeatureNameColor', { count: nameColorsCount }, { pluralValue: nameColorsCount },
    )],
    ['feature-reaction', lang('BoostFeatureReactions', { count: level }, { pluralValue: level })],
    ['feature-story', lang('BoostFeatureStoriesPerDay', { count: level }, { pluralValue: level })],
    level >= appConfig.channelAutoTranslationLevelMin && ['language', lang('BoostFeatureAutoTranslate')],
  ]);
}

function getUnlockedColorsCount(
  options: ApiPeerColors['general'] | ApiPeerColors['profile'] | undefined,
  levelKey: 'channelMinLevel' | 'groupMinLevel',
  level: number,
) {
  return Object.values(options || {}).filter((option) => {
    const minLevel = option[levelKey];
    return !option.isHidden && minLevel !== undefined && minLevel <= level;
  }).length;
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    return {
      appConfig: global.appConfig,
      peerColors: global.peerColors,
    };
  },
)(BoostLevelList));
