import type { ApiLanguage } from '../../api/types';
import type {
  AnimationLevel, FoldersPosition, IThemeSettings, PerformanceType, Point, Size, ThemeKey, TimeFormat,
} from '../../types';
import type { KeyboardShortcutId } from '../../util/keyboardShortcuts/registry';
import type { SpeechEngine } from '../../util/speech/types';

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
  shouldRequireWidgetClick?: boolean;
  shouldWarnAboutFiles?: boolean;
  shouldSkipBrowserCloseConfirmation: boolean;
  shouldKeepLockScreenBackground: boolean;
  // Undefined picks the first supported engine, never a remote one
  speechEngine?: SpeechEngine;
  // Base languages to recognize on-device speech in. Undefined or empty means Auto-Detect.
  speechLanguages?: string[];
  // The model code picked for a base language with several, `uz` → `uz-Cyrl`
  speechVariants?: Record<string, string>;
  isLiveVoiceTextDisabled?: boolean;
  // Premium only: without it, voice messages are always transcribed on the device
  isVoiceTranscriptionLocal?: boolean;
  // On-device transcriptions of voice messages come in paragraphs unless this is set
  isSpeechParagraphsDisabled?: boolean;
  lastSpeechLanguage?: string;
  isNewsFeedExpanded?: boolean;
  isNewsFeedTranslationAsked?: boolean;
  lastCelebratedYear?: number;
  areHolidayEffectsDisabled?: boolean;
  shouldForceSnow?: boolean;
}
