import type { ApiLanguage } from '../../api/types';
import type {
  AnimationLevel, FoldersPosition, IThemeSettings, PerformanceType, Point, Size, ThemeKey, TimeFormat,
} from '../../types';
import type { KeyboardShortcutId } from '../../util/keyboardShortcuts/registry';

export interface SharedState {
  cacheVersion: number;
  settings: SharedSettings;
  isInitial?: true;
}

export interface SharedSettings {
  shouldUseSystemTheme: boolean;
  theme: ThemeKey;
  themes: Partial<Record<ThemeKey, IThemeSettings>>;
  language: string;
  languages?: ApiLanguage[];
  customLanguages?: ApiLanguage[];
  performance: PerformanceType;
  messageTextSize: number;
  instantViewFontSizeAdjust: number;
  animationLevel: AnimationLevel;
  foldersPosition: FoldersPosition;
  // Set once the user picks an animation level or a performance option, so that migrations of the defaults keep it
  wasAnimationLevelSetManually?: boolean;
  messageSendKeyCombo: 'enter' | 'ctrl-enter';
  keyboardShortcuts: Partial<Record<KeyboardShortcutId, string | false>>;
  shouldReplaceTextShortcuts: boolean;
  browserCachedPosition?: Point;
  browserCachedSize?: Size;
  timeFormat: TimeFormat;
  wasTimeFormatSetManually: boolean;
  isConnectionStatusMinimized: boolean;
  canDisplayChatInTitle: boolean;
  shouldForceHttpTransport?: boolean;
  shouldAllowHttpTransport?: boolean;
  shouldCollectDebugLogs?: boolean;
  shouldDebugExportedSenders?: boolean;
  shouldWarnAboutFiles?: boolean;
  shouldSkipBrowserCloseConfirmation: boolean;
  shouldKeepLockScreenBackground: boolean;
  isNewsFeedExpanded?: boolean;
}
