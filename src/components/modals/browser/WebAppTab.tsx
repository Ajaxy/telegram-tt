import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiAttachBot, ApiBotAppSettings, ApiUser } from '../../../api/types';
import type { TabState } from '../../../global/types';
import type { BotAppPermissions, ThemeKey } from '../../../types';
import type { BrowserModalStateType } from '../../../types/browser';
import type { RegularLangKey } from '../../../types/language';
import type {
  PopupOptions,
  WebApp,
  WebAppInboundEvent,
  WebAppOutboundEvent,
} from '../../../types/webapp';
import type { ThemePalette } from '../../../util/theme';

import { VERIFY_AGE_MIN_DEFAULT } from '../../../config';
import { getLuminance, mixColors } from '../../../lib/color';
import { requestMeasure } from '../../../lib/fasterdom/fasterdom';
import { convertToApiChatType, getUserFullName } from '../../../global/helpers';
import { getWebAppKey } from '../../../global/helpers/bots';
import {
  selectBotAppPermissions,
  selectChatThemePalette,
  selectIsWebAppDialogOpen,
  selectTabState,
  selectTheme,
  selectUser,
  selectUserFullInfo,
} from '../../../global/selectors';
import { buildTelegramLinkFromPath, WEB_APP_SANDBOX_ATTRIBUTES } from '../../../util/browser/iframe';
import { getGeolocationStatus, IS_GEOLOCATION_SUPPORTED } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle.ts';
import { buildColorFromHex, buildHexFromColor } from '../../../util/colors';
import download from '../../../util/download';
import { isLiteralObject } from '../../../util/iteratees';
import { raiseModalDialogs } from '../../../util/modalDialogs';
import { getOpenModalCount } from '../../../util/openModals';
import { extractCurrentThemeParams, FALLBACK_THEME_PARAMS, validateHexColor } from '../../../util/themeStyle';
import { callApi } from '../../../api/gramjs';
import { REM } from '../../common/helpers/mediaDimensions';
import renderText from '../../common/helpers/renderText';

import { getIsWebAppsFullscreenSupported } from '../../../hooks/useAppLayout';
import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useEffectWithPrevDeps from '../../../hooks/useEffectWithPrevDeps';
import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useSyncEffect from '../../../hooks/useSyncEffect';
import useFullscreen, { checkIfFullscreen, safeExitFullscreen } from '../../../hooks/window/useFullscreen';
import useFrameFocusGuard, { checkIfModalBelowFrame } from './hooks/useFrameFocusGuard';
import usePopupLimit from './hooks/usePopupLimit';
import useWebAppFrame from './hooks/useWebAppFrame';
import useWebAppMediaAccess from './hooks/useWebAppMediaAccess';

import CustomEmoji from '../../common/CustomEmoji';
import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import ConfirmDialog from '../../ui/ConfirmDialog';
import Modal from '../../ui/Modal';
import Spinner from '../../ui/Spinner';
import Transition from '../../ui/Transition';

import styles from './WebAppTab.module.scss';

type WebAppButton = {
  isVisible: boolean;
  isActive: boolean;
  text: string;
  color: string;
  textColor: string;
  isProgressVisible: boolean;
  iconCustomEmojiId?: string;
  hasShineEffect?: boolean;
  position?: 'left' | 'right' | 'top' | 'bottom';
};

export type OwnProps = {
  modal?: TabState['browser'];
  webApp?: WebApp;
  isActive?: boolean;
  isTransforming?: boolean;
  isMultiTabSupported?: boolean;
  modalHeight: number;
  registerSendEventCallback: (callback: (event: WebAppOutboundEvent) => void) => void;
  registerReloadFrameCallback: (callback: (url: string) => void) => void;
  onContextMenuButtonClick: (e: React.MouseEvent) => void;
};

type StateProps = {
  bot?: ApiUser;
  currentUser?: ApiUser;
  botAppSettings?: ApiBotAppSettings;
  attachBot?: ApiAttachBot;
  theme?: ThemeKey;
  themePalette: ThemePalette;
  modalState?: BrowserModalStateType;
  botAppPermissions?: BotAppPermissions;
  isMediaAccessModalOpen?: boolean;
  verifyAgeMin?: number;
  verifyAgeBotUsername?: string;
};

const MAIN_BUTTON_ANIMATION_TIME = 250;
const ANIMATION_WAIT = 400;
const COLLAPSING_WAIT = 350;
const POPUP_LIMIT = 3;
const POPUP_LIMIT_TIMESPAN = 3000;
const POPUP_TITLE_MAX_LENGTH = 64;
const POPUP_MESSAGE_MAX_LENGTH = 256;
const POPUP_BUTTON_TEXT_MAX_LENGTH = 64;
const POPUP_MAX_BUTTONS = 3;
const POPUP_BUTTON_TYPES = ['ok', 'close', 'cancel', 'default', 'destructive'];
const APP_NAME_DISPLAY_DURATION = 3800;
const PLACEHOLDER_LUMINANCE_THRESHOLD = 0.705;
const PLACEHOLDER_TINT_WEIGHT = 0.05;
const DEFAULT_BUTTON_TEXT: Record<string, RegularLangKey> = {
  ok: 'OK',
  cancel: 'Cancel',
  close: 'Close',
};

const NBSP = '\u00A0';

const WebAppTab = ({
  modal,
  webApp,
  bot,
  theme,
  themePalette,
  isActive,
  isTransforming,
  modalState,
  isMultiTabSupported,
  botAppPermissions,
  isMediaAccessModalOpen,
  botAppSettings,
  modalHeight,
  verifyAgeMin = VERIFY_AGE_MIN_DEFAULT,
  verifyAgeBotUsername,
  registerSendEventCallback,
  registerReloadFrameCallback,
  onContextMenuButtonClick,
}: OwnProps & StateProps) => {
  const {
    closeBrowserTab,
    sendWebViewData,
    toggleAttachBot,
    openTelegramLink,
    switchBotInline,
    sharePhoneWithBot,
    updateWebApp,
    openChatWithInfo,
    showNotification,
    openEmojiStatusAccessModal,
    openLocationAccessModal,
    changeBrowserModalState,
    shareStoryFromWebApp,
    closeBrowserModal,
    openPreparedInlineMessageModal,
    updateContentSettings,
  } = getActions();
  const [mainButton, setMainButton] = useState<WebAppButton>();
  const [secondaryButton, setSecondaryButton] = useState<WebAppButton>();

  const [isLoaded, markLoaded, markUnloaded] = useFlag(false);

  const [popupParameters, setPopupParameters] = useState<PopupOptions>();

  const renderingPopupParameters = useCurrentOrPrev(popupParameters);

  const [isRequestingPhone, setIsRequestingPhone] = useState(false);
  const [isRequestingWriteAccess, setIsRequestingWriteAccess] = useState(false);
  const [clipboardRequestId, setClipboardRequestId] = useState<string>();
  const [requestedFileDownload, setRequestedFileDownload] = useState<{ url: string; fileName: string }>();
  const [bottomBarColorFromEvent, setBottomBarColorFromEvent] = useState<string>();
  const { tryOpenPopup: tryOpenLimitedPopup, handlePopupClosed } = usePopupLimit(POPUP_LIMIT, POPUP_LIMIT_TIMESPAN);

  const containerRef = useRef<HTMLDivElement>();

  const headerButtonRef = useRef<HTMLDivElement>();

  const headerButtonCaptionRef = useRef<HTMLDivElement>();

  const isFullscreenOwnerRef = useRef(false);
  const isFullscreen = modalState === 'fullScreen';
  const isMinimizedState = modalState === 'minimized';
  const isInForeground = isActive && !isMinimizedState;

  const tryOpenPopup = useLastCallback((isExclusive?: boolean) => (
    Boolean(isInForeground) && !selectIsWebAppDialogOpen(getGlobal()) && tryOpenLimitedPopup(isExclusive)
  ));

  const exitFullScreenCallback = useLastCallback(() => {
    setTimeout(() => {
      changeBrowserModalState({ state: 'maximized' });
    }, COLLAPSING_WAIT);
  });

  const frameRef = useRef<HTMLIFrameElement>();
  const fullscreenElementRef = useRef<HTMLElement>();

  useEffect(() => {
    fullscreenElementRef.current = document.querySelector('#portals') as HTMLElement;
  }, []);

  // Only native dialogs can be shown above a frame in fullscreen
  const exitFrameFullscreenIfCovering = useLastCallback(() => {
    requestMeasure(() => {
      const frame = frameRef.current;
      if (!frame || document.fullscreenElement !== frame) return;

      const modals = Array.from(document.querySelectorAll('.Modal:not(dialog)'));
      if (modals.some((element) => !element.contains(frame) && !checkIfModalBelowFrame(element, frame))) {
        safeExitFullscreen();
      }
    });
  });

  useEffect(() => getOpenModalCount.subscribe(exitFrameFullscreenIfCovering), [exitFrameFullscreenIfCovering]);

  const enterFullscreenCallback = useLastCallback(() => {
    const { fullscreenElement } = document;
    // The app can also put its own frame in fullscreen, without asking the client
    if (fullscreenElement === frameRef.current || (isActive && fullscreenElement === fullscreenElementRef.current)) {
      raiseModalDialogs();
      exitFrameFullscreenIfCovering();
    }
  });

  const [, setFullscreen, exitFullscreen] = useFullscreen(
    fullscreenElementRef, exitFullScreenCallback, enterFullscreenCallback,
  );

  const { appName, backgroundColor } = webApp || {};
  const {
    url, buttonText, isBackButtonVisible,
  } = webApp || {};

  const {
    placeholderPath,
  } = botAppSettings || {};

  const isCloseModalOpen = Boolean(webApp?.isCloseModalOpen);
  const isRemoveModalOpen = Boolean(webApp?.isRemoveModalOpen);

  const webAppKey = webApp && getWebAppKey(webApp);

  const isAvailable = IS_GEOLOCATION_SUPPORTED;
  const isAccessRequested = botAppPermissions?.geolocation !== undefined;
  const isAccessGranted = Boolean(botAppPermissions?.geolocation);

  const updateCurrentWebApp = useLastCallback((updatedPartialWebApp: Partial<WebApp>) => {
    if (!webAppKey) return;
    updateWebApp({ key: webAppKey, update: updatedPartialWebApp });
  });

  const closeCurrentWebApp = useLastCallback(() => {
    if (!webAppKey) return;
    closeBrowserTab({ key: webAppKey });
  });

  const handleFocusGrabLimit = useLastCallback(() => {
    if (!webAppKey) return;
    closeBrowserTab({ key: webAppKey, skipClosingConfirmation: true });
  });

  useFrameFocusGuard(frameRef, Boolean(isInForeground), handleFocusGrabLimit);

  const [themeParams, setThemeParams] = useState(FALLBACK_THEME_PARAMS);

  useEffect(() => {
    requestMeasure(() => {
      setThemeParams(extractCurrentThemeParams());
    });
  }, []);

  const themeBackgroundColor = themeParams.bg_color;
  const [backgroundColorFromEvent, setBackgroundColorFromEvent] = useState<string>();
  const backgroundColorFromSettings = theme === 'light' ? botAppSettings?.backgroundColor
    : botAppSettings?.backgroundDarkColor;

  useEffect(() => {
    const color = backgroundColorFromEvent || backgroundColorFromSettings || themeBackgroundColor;

    updateCurrentWebApp({ backgroundColor: color });
  }, [themeBackgroundColor, backgroundColorFromEvent, backgroundColorFromSettings]);

  const themeHeaderColor = themeParams.bg_color;
  const [headerColorFromEvent, setHeaderColorFromEvent] = useState<string>();
  const headerColorFromSettings = theme === 'light' ? botAppSettings?.headerColor
    : botAppSettings?.headerDarkColor;

  useEffect(() => {
    const color = headerColorFromEvent || headerColorFromSettings || themeHeaderColor;

    updateCurrentWebApp({ headerColor: color });
  }, [themeHeaderColor, headerColorFromEvent, headerColorFromSettings]);

  const lang = useLang();
  const isOpen = modal?.isModalOpen || false;
  const isSimple = Boolean(buttonText);

  const {
    reloadFrame, forceReloadFrame, sendEvent, sendFullScreenChanged, sendViewport, sendSafeArea, sendTheme,
  } = useWebAppFrame(
    frameRef, isOpen, isFullscreen, isSimple, handleEvent, webApp, markLoaded, isInForeground, tryOpenPopup,
  );

  const {
    allowAttribute, isReloadRequired: isMediaReloadRequired, handleMediaAccessEvent, markPermissionsApplied,
  } = useWebAppMediaAccess(
    sendEvent, forceReloadFrame, webApp, bot, botAppPermissions, isMediaAccessModalOpen, tryOpenPopup,
  );

  const handleReloadFrame = useLastCallback((frameUrl: string) => {
    markPermissionsApplied();
    reloadFrame(frameUrl);
  });

  const handleMediaReloadClick = useLastCallback(() => {
    handleReloadFrame(url!);
  });

  // Any permission change replaces the object, so the panel shows again
  const [mediaReloadDismissedFor, setMediaReloadDismissedFor] = useState<BotAppPermissions>();
  const isMediaReloadPanelVisible = isMediaReloadRequired && mediaReloadDismissedFor !== botAppPermissions;

  const handleMediaReloadDismiss = useLastCallback(() => {
    setMediaReloadDismissedFor(botAppPermissions);
  });

  useEffect(() => {
    if (isActive) registerSendEventCallback(sendEvent);
  }, [sendEvent, registerSendEventCallback, isActive]);

  useEffect(() => {
    if (isActive) registerReloadFrameCallback(handleReloadFrame);
  }, [handleReloadFrame, registerReloadFrameCallback, isActive]);

  function hasBottomButtonContent(text: string | undefined, iconCustomEmojiId?: string) {
    return Boolean(text?.trim().length || iconCustomEmojiId);
  }

  function getValidHexColor(color: string | undefined) {
    return color && validateHexColor(color) ? color : undefined;
  }

  const isMainButtonVisible = isLoaded && mainButton?.isVisible && hasBottomButtonContent(
    mainButton.text,
    mainButton.iconCustomEmojiId,
  );
  const isSecondaryButtonVisible = isLoaded && secondaryButton?.isVisible && hasBottomButtonContent(
    secondaryButton.text,
    secondaryButton.iconCustomEmojiId,
  );

  const handleHideCloseModal = useLastCallback(() => {
    updateCurrentWebApp({ isCloseModalOpen: false });
  });
  const handleConfirmCloseModal = useLastCallback(() => {
    updateCurrentWebApp({ shouldConfirmClosing: false, isCloseModalOpen: false });
    setTimeout(() => {
      closeCurrentWebApp();
    }, ANIMATION_WAIT);
  });

  const handleHideRemoveModal = useLastCallback(() => {
    updateCurrentWebApp({ isRemoveModalOpen: false });
  });

  const handleMainButtonClick = useLastCallback(() => {
    sendEvent({
      eventType: 'main_button_pressed',
    });
  });

  const handleSecondaryButtonClick = useLastCallback(() => {
    sendEvent({
      eventType: 'secondary_button_pressed',
    });
  });

  const handleAppPopupClose = useLastCallback((buttonId?: string) => {
    setPopupParameters(undefined);
    handlePopupClosed();
    sendEvent({
      eventType: 'popup_closed',
      eventData: {
        button_id: buttonId,
      },
    });
  });

  const sendLocationUnavailable = useLastCallback(() => {
    sendEvent({
      eventType: 'location_requested',
      eventData: {
        available: false,
      },
    });
  });

  const sendLocation = useLastCallback((geolocation: GeolocationCoordinates) => {
    sendEvent({
      eventType: 'location_requested',
      eventData: {
        available: true,
        latitude: geolocation.latitude,
        longitude: geolocation.longitude,
        altitude: geolocation.altitude,
        course: geolocation.heading,
        speed: geolocation.speed,
        horizontal_accuracy: geolocation.accuracy,
        vertical_accuracy: geolocation.altitudeAccuracy,
        // eslint-disable-next-line no-null/no-null
        course_accuracy: null,
        // eslint-disable-next-line no-null/no-null
        speed_accuracy: null,
      },
    });
  });

  const handleAppPopupModalClose = useLastCallback(() => {
    handleAppPopupClose();
  });

  const sendThemeCallback = useLastCallback(() => {
    setThemeParams(extractCurrentThemeParams());
    sendTheme();
  });

  // Read the final colors after the theme transition
  useEffect(() => {
    const timeout = setTimeout(() => {
      requestMeasure(sendThemeCallback);
    }, ANIMATION_WAIT);
    return () => clearTimeout(timeout);
  }, [themePalette, sendThemeCallback]);

  const setFullscreenCallback = useLastCallback(() => {
    if (!checkIfFullscreen() && isActive) {
      setFullscreen?.();
      isFullscreenOwnerRef.current = true;
    }
  });

  const exitIfFullscreenCallback = useLastCallback(() => {
    const isBrowserFullscreen = checkIfFullscreen();
    if (!isBrowserFullscreen) {
      isFullscreenOwnerRef.current = false;
      return;
    }

    if (!isActive && !isFullscreenOwnerRef.current) return;

    exitFullscreen?.();
    isFullscreenOwnerRef.current = false;
  });

  const sendFullScreenChangedCallback = useLastCallback(
    (value: boolean) => {
      if (isActive) sendFullScreenChanged(value);
    },
  );

  useEffect(() => {
    if (isFullscreen) {
      setFullscreenCallback();
      sendFullScreenChangedCallback(true);
    } else {
      exitIfFullscreenCallback();
      sendFullScreenChangedCallback(false);
    }
  }, [isFullscreen]);

  const visibilityChangedCallBack = useLastCallback((visibility: boolean) => {
    sendEvent({
      eventType: 'visibility_changed',
      eventData: {
        is_visible: visibility,
      },
    });
  });

  useEffect(() => {
    if (isLoaded) {
      visibilityChangedCallBack(Boolean(isActive));
    }
  }, [isActive, isLoaded]);

  useEffectWithPrevDeps(([prevModalState]) => {
    if (modalState === 'minimized') {
      visibilityChangedCallBack(false);
    }
    if (modalState && prevModalState === 'minimized') {
      visibilityChangedCallBack(true);
    }
  }, [modalState]);

  const handleRemoveAttachBot = useLastCallback(() => {
    toggleAttachBot({
      botId: bot!.id,
      isEnabled: false,
    });
    closeCurrentWebApp();
  });

  const handleRejectPhone = useLastCallback(() => {
    setIsRequestingPhone(false);
    handlePopupClosed();
    sendEvent({
      eventType: 'phone_requested',
      eventData: {
        status: 'cancelled',
      },
    });
  });

  const handleAcceptPhone = useLastCallback(() => {
    sharePhoneWithBot({ botId: bot!.id });
    setIsRequestingPhone(false);
    handlePopupClosed();
    sendEvent({
      eventType: 'phone_requested',
      eventData: {
        status: 'sent',
      },
    });
  });

  const handleRejectFileDownload = useLastCallback(() => {
    setRequestedFileDownload(undefined);
    handlePopupClosed();
    sendEvent({
      eventType: 'file_download_requested',
      eventData: {
        status: 'cancelled',
      },
    });
  });

  const handleRejectWriteAccess = useLastCallback(() => {
    sendEvent({
      eventType: 'write_access_requested',
      eventData: {
        status: 'cancelled',
      },
    });
    setIsRequestingWriteAccess(false);
    handlePopupClosed();
  });

  const handleAcceptWriteAccess = useLastCallback(async () => {
    if (!bot) return;
    const result = await callApi('allowBotSendMessages', { bot });
    if (!result) {
      handleRejectWriteAccess();
      return;
    }

    sendEvent({
      eventType: 'write_access_requested',
      eventData: {
        status: 'allowed',
      },
    });
    setIsRequestingWriteAccess(false);
    handlePopupClosed();
  });

  async function handleRequestWriteAccess(currentBot: ApiUser) {
    // A rejected call must not keep holding the popup gate
    const canWrite = await callApi('fetchBotCanSendMessage', {
      bot: currentBot,
    }).catch(() => undefined);

    if (canWrite) {
      handlePopupClosed();
      sendEvent({
        eventType: 'write_access_requested',
        eventData: {
          status: 'allowed',
        },
      });
      return;
    }
    setIsRequestingWriteAccess(true);
  }

  const handleRejectClipboardText = useLastCallback(() => {
    if (!clipboardRequestId) return;
    setClipboardRequestId(undefined);
    handlePopupClosed();
    sendEvent({
      eventType: 'clipboard_text_received',
      eventData: {
        req_id: clipboardRequestId,
        // eslint-disable-next-line no-null/no-null
        data: null,
      },
    });
  });

  const handleConfirmClipboardText = useLastCallback(() => {
    const reqId = clipboardRequestId;
    if (!reqId) return;

    setClipboardRequestId(undefined);
    handlePopupClosed();
    window.navigator.clipboard.readText().then((clipboardText) => {
      sendEvent({
        eventType: 'clipboard_text_received',
        eventData: {
          req_id: reqId,
          data: clipboardText,
        },
      });
    }).catch(() => {
      sendEvent({
        eventType: 'clipboard_text_received',
        eventData: {
          req_id: reqId,
          // eslint-disable-next-line no-null/no-null
          data: null,
        },
      });
    });
  });

  async function handleCheckDownloadFile(fileUrl: string, fileName: string) {
    const canDownload = await callApi('checkBotDownloadFileParams', {
      bot: bot!,
      url: fileUrl,
      fileName,
    }).catch(() => undefined);

    if (!canDownload) {
      handleRejectFileDownload();
      return;
    }

    setRequestedFileDownload({ url: fileUrl, fileName });
  }

  const handleDownloadFile = useLastCallback(() => {
    if (!requestedFileDownload) return;
    setRequestedFileDownload(undefined);
    handlePopupClosed();

    download(requestedFileDownload.url, requestedFileDownload.fileName);
    sendEvent({
      eventType: 'file_download_requested',
      eventData: {
        status: 'downloading',
      },
    });
  });

  async function handleInvokeCustomMethod(requestId: string, method: string, parameters: string) {
    const result = await callApi('invokeWebViewCustomMethod', {
      bot: bot!,
      customMethod: method,
      parameters,
    });

    sendEvent({
      eventType: 'custom_method_invoked',
      eventData: {
        req_id: requestId,
        ...result,
      },
    });
  }

  useEffect(() => {
    if (!isOpen) {
      setPopupParameters(undefined);
      setIsRequestingPhone(false);
      setIsRequestingWriteAccess(false);
      setMainButton(undefined);
      setSecondaryButton(undefined);
      setRequestedFileDownload(undefined);
      setClipboardRequestId(undefined);
      handlePopupClosed();
      updateCurrentWebApp({
        isSettingsButtonVisible: false,
        shouldConfirmClosing: false,
        isBackButtonVisible: false,
        isCloseModalOpen: false,
        isRemoveModalOpen: false,
      });
      markUnloaded();
    }
  }, [isOpen, handlePopupClosed]);

  const handleOpenChat = useLastCallback(() => {
    openChatWithInfo({ id: bot!.id });
  });

  function handleEvent(event: WebAppInboundEvent) {
    const { eventType, eventData } = event;

    handleMediaAccessEvent(event);

    if (eventType === 'web_app_request_fullscreen') {
      if (!isInForeground) return;

      if (getIsWebAppsFullscreenSupported()) {
        changeBrowserModalState({ state: 'fullScreen' });
      } else {
        sendEvent({
          eventType: 'fullscreen_failed',
          eventData: {
            error: 'UNSUPPORTED',
          },
        });
      }
    }

    if (eventType === 'web_app_exit_fullscreen') {
      if (isActive && isFullscreen) handleCollapseClick();
    }

    if (eventType === 'web_app_open_tg_link') {
      // A background tab must not navigate the client
      if (!isInForeground || !tryOpenPopup(false)) return;
      changeBrowserModalState({ state: 'minimized' });

      const linkUrl = buildTelegramLinkFromPath(eventData.path_full);
      openTelegramLink({ url: linkUrl, shouldIgnoreCache: eventData.force_request });
    }

    if (eventType === 'web_app_share_to_story') {
      if (!isActive) return;

      changeBrowserModalState({ state: 'minimized' });
      shareStoryFromWebApp({
        mediaUrl: eventData.media_url, text: eventData.text, widgetLink: eventData.widget_link,
      });
    }

    if (eventType === 'web_app_setup_back_button') {
      updateCurrentWebApp({ isBackButtonVisible: eventData.is_visible });
    }

    if (eventType === 'web_app_setup_settings_button') {
      updateCurrentWebApp({ isSettingsButtonVisible: eventData.is_visible });
    }

    if (eventType === 'web_app_set_background_color') {
      const validColor = getValidHexColor(eventData.color);
      if (validColor) setBackgroundColorFromEvent(validColor);
    }

    if (eventType === 'web_app_set_header_color') {
      const validColor = getValidHexColor(eventData.color);
      const key = eventData.color_key;
      const fallback = key === 'bg_color' || key === 'secondary_bg_color' ? themeParams[key] : undefined;
      const color = validColor || fallback;
      if (color) setHeaderColorFromEvent(color);
    }

    if (eventType === 'web_app_set_bottom_bar_color') {
      const color = getValidHexColor(eventData.color);
      if (color) setBottomBarColorFromEvent(color);
    }

    if (eventType === 'web_app_data_send') {
      closeCurrentWebApp();
      sendWebViewData({
        bot: bot!,
        buttonText: buttonText!,
        data: eventData.data,
      });
    }

    if (eventType === 'web_app_setup_main_button') {
      if (!eventData || (eventData.text !== undefined && typeof eventData.text !== 'string')) return;

      setMainButton((prevButton) => {
        const color = getValidHexColor(eventData.color) || prevButton?.color
          || themeParams.button_color;
        const textColor = getValidHexColor(eventData.text_color) || prevButton?.textColor
          || themeParams.button_text_color;

        return {
          isVisible: eventData.is_visible && hasBottomButtonContent(eventData.text, eventData.icon_custom_emoji_id),
          isActive: eventData.is_active,
          text: eventData.text,
          color,
          textColor,
          isProgressVisible: eventData.is_progress_visible,
          iconCustomEmojiId: eventData.icon_custom_emoji_id,
          hasShineEffect: eventData.has_shine_effect,
        };
      });
    }

    if (eventType === 'web_app_setup_secondary_button') {
      if (!eventData || (eventData.text !== undefined && typeof eventData.text !== 'string')) return;

      setSecondaryButton((prevButton) => {
        const color = getValidHexColor(eventData.color) || prevButton?.color
          || themeParams.button_color;
        const textColor = getValidHexColor(eventData.text_color) || prevButton?.textColor
          || themeParams.button_text_color;

        return {
          isVisible: eventData.is_visible && hasBottomButtonContent(eventData.text, eventData.icon_custom_emoji_id),
          isActive: eventData.is_active,
          text: eventData.text,
          color,
          textColor,
          isProgressVisible: eventData.is_progress_visible,
          iconCustomEmojiId: eventData.icon_custom_emoji_id,
          hasShineEffect: eventData.has_shine_effect,
          position: eventData.position,
        };
      });
    }

    if (eventType === 'web_app_setup_closing_behavior') {
      updateCurrentWebApp({ shouldConfirmClosing: eventData.need_confirmation });
    }

    if (eventType === 'web_app_open_popup') {
      if (!validatePopupParameters(eventData)) return;

      if (!tryOpenPopup()) {
        // An open popup is still awaited; any other refusal is answered, so the SDK can open popups again
        if (!popupParameters) sendEvent({ eventType: 'popup_closed', eventData: {} });
        return;
      }

      setPopupParameters(eventData);
    }

    if (eventType === 'web_app_switch_inline_query') {
      if (!isInForeground) return;
      const filter = eventData.chat_types?.map(convertToApiChatType).filter(Boolean);
      const isSamePeer = !filter?.length;

      switchBotInline({
        botId: bot!.id,
        query: eventData.query,
        filter,
        isSamePeer,
      });

      closeCurrentWebApp();
    }

    if (eventType === 'web_app_request_phone') {
      if (tryOpenPopup()) {
        setIsRequestingPhone(true);
      } else {
        sendEvent({ eventType: 'phone_requested', eventData: { status: 'cancelled' } });
      }
    }

    if (eventType === 'web_app_request_write_access') {
      if (bot && tryOpenPopup()) {
        handleRequestWriteAccess(bot);
      } else {
        sendEvent({ eventType: 'write_access_requested', eventData: { status: 'cancelled' } });
      }
    }

    if (eventType === 'web_app_invoke_custom_method') {
      const { method, params, req_id: requestId } = eventData;
      handleInvokeCustomMethod(requestId, method, JSON.stringify(params));
    }

    if (eventType === 'web_app_request_file_download') {
      if (tryOpenPopup()) {
        handleCheckDownloadFile(eventData.url, eventData.file_name);
      } else {
        sendEvent({ eventType: 'file_download_requested', eventData: { status: 'cancelled' } });
      }
    }

    if (eventType === 'web_app_send_prepared_message') {
      if (!bot || !webAppKey) return;
      if (!tryOpenPopup(false)) {
        sendEvent({ eventType: 'prepared_message_failed', eventData: { error: 'USER_DECLINED' } });
        return;
      }
      const { id } = eventData;
      openPreparedInlineMessageModal({ botId: bot.id, messageId: id, webAppKey });
    }

    if (eventType === 'web_app_request_emoji_status_access') {
      if (!bot) return;
      if (!tryOpenPopup(false)) {
        sendEvent({ eventType: 'emoji_status_access_requested', eventData: { status: 'cancelled' } });
        return;
      }
      openEmojiStatusAccessModal({ bot, webAppKey });
    }

    if (eventType === 'web_app_check_location') {
      const handleGeolocationCheck = () => {
        if (!isAvailable) {
          sendEvent({
            eventType: 'location_checked',
            eventData: {
              available: false,
            },
          });
          return;
        }

        sendEvent({
          eventType: 'location_checked',
          eventData: {
            available: true,
            access_requested: isAccessRequested,
            access_granted: isAccessGranted,
          },
        });
      };

      handleGeolocationCheck();
    }

    if (eventType === 'web_app_request_location') {
      const handleRequestLocation = async () => {
        if (!isAvailable) {
          sendLocationUnavailable();
          showNotification(
            { message: {
              key: 'PermissionNoLocationPosition',
              options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
            } },
          );
          return;
        }

        if (!isAccessRequested) {
          if (bot && webAppKey && tryOpenPopup(false)) {
            openLocationAccessModal({ bot, webAppKey });
          } else {
            sendLocationUnavailable();
          }
          return;
        }

        if (!isAccessGranted) {
          sendLocationUnavailable();
          return;
        }

        const geolocationData = await getGeolocationStatus();
        const { accessRequested, accessGranted, geolocation } = geolocationData;

        if (!accessGranted || !accessRequested || !geolocation) {
          sendLocationUnavailable();
          showNotification(
            { message: {
              key: accessGranted ? 'ShareYouLocationUnable' : 'PermissionNoLocationPosition',
              options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
            } },
          );
          return;
        }

        sendLocation(geolocation);
      };

      handleRequestLocation();
    }

    if (eventType === 'web_app_open_location_settings' || eventType === 'web_app_open_media_access_settings') {
      handleOpenChat();
    }

    if (eventType === 'web_app_read_text_from_clipboard') {
      // An empty ID would hold the gate with no dialog to release it
      if (!eventData.req_id) return;
      if (tryOpenPopup()) {
        setClipboardRequestId(eventData.req_id);
      } else {
        // eslint-disable-next-line no-null/no-null
        sendEvent({ eventType: 'clipboard_text_received', eventData: { req_id: eventData.req_id, data: null } });
      }
    }

    if (eventType === 'web_app_verify_age') {
      if (!bot?.usernames?.some((username) => username.username === verifyAgeBotUsername)) return;

      const { passed } = eventData;
      const minAge = verifyAgeMin;
      const ageFromParam = eventData.age || 0;

      if (passed && ageFromParam >= minAge) {
        showNotification({
          message: {
            key: 'TitleAgeCheckSuccess',
          },
        });
        updateContentSettings({ isSensitiveEnabled: true });
      } else {
        showNotification({
          message: {
            key: 'TitleAgeCheckFailed',
          },
        });
      }
    }
  }

  const renderingMainButton = useCurrentOrPrev(isMainButtonVisible ? mainButton : undefined, true);
  const renderingSecondaryButton = useCurrentOrPrev(isSecondaryButtonVisible ? secondaryButton : undefined, true);

  const [shouldDecreaseWebFrameSize, setShouldDecreaseWebFrameSize] = useState(false);
  const [shouldHideMainButton, setShouldHideMainButton] = useState(true);
  const [shouldHideSecondaryButton, setShouldHideSecondaryButton] = useState(true);
  const [shouldShowMainButton, setShouldShowMainButton] = useState(false);
  const [shouldShowSecondaryButton, setShouldShowSecondaryButton] = useState(false);

  const [shouldShowAppNameInFullscreen, setShouldShowAppNameInFullscreen] = useState(false);

  const [backButtonTextWidth, setBackButtonTextWidth] = useState(0);

  // Notify view that height changed
  useSyncEffect(() => {
    setTimeout(() => {
      sendViewport();
      sendSafeArea();
    }, isTransforming ? 0 : ANIMATION_WAIT);
  }, [shouldShowSecondaryButton, shouldHideSecondaryButton,
    shouldShowMainButton, shouldShowMainButton,
    renderingSecondaryButton?.position, sendViewport, isTransforming, modalHeight,
    sendSafeArea]);

  const isVerticalLayout = renderingSecondaryButton?.position === 'top'
    || renderingSecondaryButton?.position === 'bottom';
  const isHorizontalLayout = !isVerticalLayout;

  const rowsCount = (isVerticalLayout && shouldShowMainButton && shouldShowSecondaryButton) ? 2
    : shouldShowMainButton || shouldShowSecondaryButton ? 1 : 0;

  const hideDirection = (isHorizontalLayout
    && (!shouldHideMainButton && !shouldHideSecondaryButton)) ? 'horizontal' : 'vertical';

  const mainButtonChangeTimeoutRef = useRef<number>();
  const mainButtonFastTimeoutRef = useRef<number>();
  const secondaryButtonChangeTimeoutRef = useRef<number>();
  const secondaryButtonFastTimeoutRef = useRef<number>();
  const appNameDisplayTimeoutRef = useRef<number>();

  useEffect(() => {
    if (isFullscreen && isOpen && Boolean(appName)) {
      setShouldShowAppNameInFullscreen(true);

      if (appNameDisplayTimeoutRef.current) {
        clearTimeout(appNameDisplayTimeoutRef.current);
      }

      appNameDisplayTimeoutRef.current = window.setTimeout(() => {
        setShouldShowAppNameInFullscreen(false);
        appNameDisplayTimeoutRef.current = undefined;
      }, APP_NAME_DISPLAY_DURATION);
    } else {
      setShouldShowAppNameInFullscreen(false);

      if (appNameDisplayTimeoutRef.current) {
        clearTimeout(appNameDisplayTimeoutRef.current);
        appNameDisplayTimeoutRef.current = undefined;
      }
    }

    return () => {
      if (appNameDisplayTimeoutRef.current) {
        clearTimeout(appNameDisplayTimeoutRef.current);
      }
    };
  }, [isFullscreen, isOpen, appName]);

  useEffect(() => {
    if (mainButtonChangeTimeoutRef.current) clearTimeout(mainButtonChangeTimeoutRef.current);
    if (mainButtonFastTimeoutRef.current) clearTimeout(mainButtonFastTimeoutRef.current);

    if (isMainButtonVisible) {
      mainButtonFastTimeoutRef.current = window.setTimeout(() => {
        setShouldShowMainButton(true);
      }, 35);
      setShouldHideMainButton(false);
      mainButtonChangeTimeoutRef.current = window.setTimeout(() => {
        setShouldDecreaseWebFrameSize(true);
      }, MAIN_BUTTON_ANIMATION_TIME);
    }

    if (!isMainButtonVisible) {
      setShouldShowMainButton(false);
      mainButtonChangeTimeoutRef.current = window.setTimeout(() => {
        setShouldHideMainButton(true);
      }, MAIN_BUTTON_ANIMATION_TIME);
    }
  }, [isMainButtonVisible]);

  useEffect(() => {
    if (secondaryButtonChangeTimeoutRef.current) clearTimeout(secondaryButtonChangeTimeoutRef.current);
    if (secondaryButtonFastTimeoutRef.current) clearTimeout(secondaryButtonFastTimeoutRef.current);

    if (isSecondaryButtonVisible) {
      secondaryButtonFastTimeoutRef.current = window.setTimeout(() => {
        setShouldShowSecondaryButton(true);
      }, 35);
      setShouldHideSecondaryButton(false);
      secondaryButtonChangeTimeoutRef.current = window.setTimeout(() => {
        setShouldDecreaseWebFrameSize(true);
      }, MAIN_BUTTON_ANIMATION_TIME);
    }

    if (!isSecondaryButtonVisible) {
      setShouldShowSecondaryButton(false);
      secondaryButtonChangeTimeoutRef.current = window.setTimeout(() => {
        setShouldHideSecondaryButton(true);
      }, MAIN_BUTTON_ANIMATION_TIME);
    }
  }, [isSecondaryButtonVisible]);

  useEffect(() => {
    if (!shouldShowSecondaryButton && !shouldShowMainButton) {
      setShouldDecreaseWebFrameSize(false);
    }
  }, [setShouldDecreaseWebFrameSize, shouldShowSecondaryButton, shouldShowMainButton]);

  const frameStyle = buildStyle(
    `background-color: ${backgroundColor || 'var(--color-background)'}`,
    isTransforming && 'pointer-events: none;',
  );

  const handleBackClick = useLastCallback(() => {
    if (isBackButtonVisible) {
      sendEvent({
        eventType: 'back_button_pressed',
      });
    } else {
      exitIfFullscreenCallback();
      sendFullScreenChanged(false);
      changeBrowserModalState({ state: 'maximized' });
      closeBrowserModal();
    }
  });

  const handleCollapseClick = useLastCallback(() => {
    if (checkIfFullscreen()) {
      exitIfFullscreenCallback();
    } else {
      // Pseudo-fullscreen: no browser fullscreen to exit, so its exit callback never fires
      changeBrowserModalState({ state: 'maximized' });
    }
  });

  const handleShowContextMenu = useLastCallback((e: React.MouseEvent) => {
    onContextMenuButtonClick(e);
  });

  const backIconClass = buildClassName(
    styles.closeIcon,
    isBackButtonVisible && styles.stateBack,
  );
  const backButtonCaption = shouldShowAppNameInFullscreen ? appName
    : lang(isBackButtonVisible ? 'Back' : 'Close');

  const hasHeaderElement = headerButtonCaptionRef?.current;

  useEffect(() => {
    const width = headerButtonCaptionRef?.current?.clientWidth || 0;
    setBackButtonTextWidth(width);
  }, [backButtonCaption, hasHeaderElement]);

  function getBackButtonActiveKey() {
    if (shouldShowAppNameInFullscreen) return 0;
    return isBackButtonVisible ? 1 : 2;
  }

  function renderFullscreenBackButtonCaption() {
    return (
      <span
        className={styles.buttonCaptionContainer}
        style={
          `width: ${backButtonTextWidth}px;`
        }
      >
        <Transition
          activeKey={getBackButtonActiveKey()}
          name="slideFade"
        >
          <div
            ref={headerButtonCaptionRef}
            className={styles.backButtonCaption}
          >
            {backButtonCaption}
          </div>
        </Transition>
      </span>
    );
  }

  function renderFullscreenHeaderPanel() {
    return (
      <div className={styles.headerPanel}>
        <div ref={headerButtonRef} className={styles.headerButton} onClick={handleBackClick}>
          <div className={styles.backIconContainer}>
            <div className={backIconClass} />
          </div>
          {renderFullscreenBackButtonCaption()}
        </div>
        <div className={styles.headerSplitButton}>
          <div
            className={buildClassName(
              styles.headerButton,
              styles.left,
            )}
            tabIndex={0}
            role="button"
            aria-label={lang('WebAppCollapse')}
            onClick={handleCollapseClick}
          >
            <Icon
              name="down"
              className={styles.icon}
            />
          </div>
          <div
            className={buildClassName(
              styles.headerButton,
              styles.right,
            )}
            tabIndex={0}
            role="button"
            aria-haspopup="menu"
            aria-label={lang('AriaMoreButton')}
            onClick={handleShowContextMenu}
          >
            <Icon
              name="more"
              className={buildClassName(
                styles.icon,
                styles.moreIcon,
              )}
            />
          </div>
        </div>
      </div>
    );
  }

  function renderPlaceholder() {
    const placeholderBackgroundColor = backgroundColorFromEvent || backgroundColorFromSettings;
    let color = 'var(--color-web-app-placeholder)';
    if (placeholderBackgroundColor) {
      const background = buildColorFromHex(placeholderBackgroundColor);
      const isLight = getLuminance(background) > PLACEHOLDER_LUMINANCE_THRESHOLD;
      color = buildHexFromColor(mixColors(
        background,
        buildColorFromHex(isLight ? '#000000' : '#ffffff'),
        PLACEHOLDER_TINT_WEIGHT,
        { space: 'srgb' },
      ));
    }

    if (!placeholderPath) {
      return renderDefaultPlaceholder(color);
    }
    return (
      <svg
        className={buildClassName(styles.loadingPlaceholder, isLoaded && styles.hide)}
        viewBox="0 0 512 512"
        style={`color: ${color}`}
      >
        <path className={styles.placeholderPath} d={placeholderPath} />
      </svg>
    );
  }

  function renderDefaultPlaceholder(color: string) {
    const className = buildClassName(styles.loadingPlaceholder, styles.defaultPlaceholderGrid, isLoaded && styles.hide);
    return (
      <div className={className} style={`color: ${color}`}>
        <div className={styles.placeholderSquare} />
        <div className={styles.placeholderSquare} />
        <div className={styles.placeholderSquare} />
        <div className={styles.placeholderSquare} />
      </div>
    );
  }

  function renderBottomButtonContent(text: string | undefined, iconCustomEmojiId?: string) {
    const hasText = Boolean(text?.trim().length);
    if (!hasText && !iconCustomEmojiId) return undefined;

    const textContent = hasText ? renderText(text, ['emoji']) : undefined;
    if (!iconCustomEmojiId) {
      return textContent;
    }

    return (
      <>
        <CustomEmoji
          className={buildClassName(styles.buttonEmoji, hasText && styles.buttonEmojiWithLabel)}
          documentId={iconCustomEmojiId}
          size={1.25 * REM}
          forceAlways
        />
        {hasText && (
          <span className={styles.buttonLabel}>
            {textContent}
          </span>
        )}
      </>
    );
  }

  return (
    <div
      ref={containerRef}
      className={buildClassName(
        styles.root,
        !isActive && styles.hidden,
        isMultiTabSupported && styles.multiTab,
      )}
    >
      {isFullscreen && getIsWebAppsFullscreenSupported() && renderFullscreenHeaderPanel()}
      {!isMinimizedState && renderPlaceholder()}
      {isMediaReloadPanelVisible && !isMinimizedState && (
        <div className={buildClassName(styles.mediaReloadPanel, isFullscreen && styles.mediaReloadPanelFullscreen)}>
          <Button
            round
            size="tiny"
            color="translucent"
            ariaLabel={lang('Close')}
            onClick={handleMediaReloadDismiss}
          >
            <Icon name="close" />
          </Button>
          <span className={styles.mediaReloadText}>{lang('WebAppMediaReloadText')}</span>
          <Button size="tiny" fluid onClick={handleMediaReloadClick}>
            {lang('WebAppMediaReloadButton')}
          </Button>
        </div>
      )}
      <iframe
        className={buildClassName(
          styles.frame,
          shouldDecreaseWebFrameSize && styles.withButton,
          !isLoaded && styles.hide,
        )}
        style={frameStyle}
        src={url}
        title={lang('AriaMiniApp', { bot: bot?.firstName })}
        sandbox={WEB_APP_SANDBOX_ATTRIBUTES}
        allow={allowAttribute}
        allowFullScreen
        inert={!isInForeground}
        ref={frameRef}
      />
      {!isMinimizedState && (
        <div
          style={`background-color: ${bottomBarColorFromEvent || themeParams.secondary_bg_color};`}
          className={buildClassName(
            styles.buttonsContainer,
            renderingSecondaryButton?.position === 'left' && styles.leftToRight,
            renderingSecondaryButton?.position === 'right' && styles.rightToLeft,
            renderingSecondaryButton?.position === 'top' && styles.topToBottom,
            renderingSecondaryButton?.position === 'bottom' && styles.bottomToTop,
            hideDirection === 'horizontal' && styles.hideHorizontal,
            rowsCount === 1 && styles.oneRow,
            rowsCount === 2 && styles.twoRows,
          )}
        >
          <Button
            className={buildClassName(
              styles.secondaryButton,
              shouldShowSecondaryButton && !shouldHideSecondaryButton && styles.visible,
              shouldHideSecondaryButton && styles.hidden,
            )}
            fluid
            style={buildStyle(
              `background-color: ${renderingSecondaryButton?.color}`,
              `color: ${renderingSecondaryButton?.textColor}`,
            )}
            disabled={!renderingSecondaryButton?.isActive && !renderingSecondaryButton?.isProgressVisible}
            nonInteractive={renderingSecondaryButton?.isProgressVisible}
            isShiny={renderingSecondaryButton?.hasShineEffect && !renderingSecondaryButton?.isProgressVisible}
            onClick={handleSecondaryButtonClick}
          >
            {!renderingSecondaryButton?.isProgressVisible && renderBottomButtonContent(
              renderingSecondaryButton?.text,
              renderingSecondaryButton?.iconCustomEmojiId,
            )}
            {renderingSecondaryButton?.isProgressVisible
              && <Spinner className={styles.mainButtonSpinner} color="blue" />}
          </Button>
          <Button
            className={buildClassName(
              styles.mainButton,
              shouldShowMainButton && !shouldHideMainButton && styles.visible,
              shouldHideMainButton && styles.hidden,
            )}
            fluid
            style={`background-color: ${renderingMainButton?.color}; color: ${renderingMainButton?.textColor}`}
            disabled={!renderingMainButton?.isActive && !renderingMainButton?.isProgressVisible}
            nonInteractive={renderingMainButton?.isProgressVisible}
            isShiny={renderingMainButton?.hasShineEffect && !renderingMainButton?.isProgressVisible}
            onClick={handleMainButtonClick}
          >
            {!renderingMainButton?.isProgressVisible && renderBottomButtonContent(
              renderingMainButton?.text,
              renderingMainButton?.iconCustomEmojiId,
            )}
            {renderingMainButton?.isProgressVisible && <Spinner className={styles.mainButtonSpinner} color="white" />}
          </Button>
        </div>
      )}
      <Modal
        isOpen={Boolean(popupParameters)}
        title={renderingPopupParameters?.title || NBSP}
        className={
          buildClassName(styles.webAppPopup, !renderingPopupParameters?.title?.trim().length && styles.withoutTitle)
        }
        hasCloseButton
        onClose={handleAppPopupModalClose}
      >
        {renderingPopupParameters?.message}
        <div className="dialog-buttons mt-2">
          {renderingPopupParameters?.buttons.map((button) => (
            <Button
              key={button.id || button.type}
              className="confirm-dialog-button"
              color={button.type === 'destructive' ? 'danger' : 'primary'}
              isText
              onClick={() => handleAppPopupClose(button.id)}
            >
              {button.text || lang(DEFAULT_BUTTON_TEXT[button.type])}
            </Button>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={isRequestingPhone}
        onClose={handleRejectPhone}
        title={lang('ShareYouPhoneNumberTitle')}
        textParts={lang(
          'BotSharePhoneDescription',
          { bot: getUserFullName(lang, bot) },
          { withNodes: true, withMarkdown: true, renderTextFilters: ['br'] },
        )}
        confirmHandler={handleAcceptPhone}
        confirmLabel={lang('ContactShare')}
      />
      <ConfirmDialog
        isOpen={isRequestingWriteAccess}
        onClose={handleRejectWriteAccess}
        title={lang('BotAllowWriteTitle')}
        textParts={lang(
          'BotAllowWriteDescription',
          { bot: getUserFullName(lang, bot) },
          { withNodes: true, withMarkdown: true },
        )}
        confirmHandler={handleAcceptWriteAccess}
        confirmLabel={lang('BotAllowWriteConfirm')}
      />
      <ConfirmDialog
        isOpen={Boolean(requestedFileDownload)}
        title={lang('BotDownloadFileTitle')}
        textParts={lang('BotDownloadFileDescription', {
          bot: bot?.firstName,
          filename: requestedFileDownload?.fileName,
        }, {
          withNodes: true,
          withMarkdown: true,
        })}
        confirmLabel={lang('BotDownloadFileButton')}
        onClose={handleRejectFileDownload}
        confirmHandler={handleDownloadFile}
      />

      <ConfirmDialog
        isOpen={isCloseModalOpen}
        onClose={handleHideCloseModal}
        title={lang('BotCloseWarningTitle')}
        text={lang('BotCloseWarning')}
        confirmHandler={handleConfirmCloseModal}
        confirmIsDestructive
        confirmLabel={lang('BotCloseWarningSure')}
      />
      <ConfirmDialog
        isOpen={isRemoveModalOpen}
        onClose={handleHideRemoveModal}
        title={lang('BotRemoveFromMenuTitle')}
        textParts={renderText(lang('BotRemoveFromMenu', { user: bot?.firstName }), ['simple_markdown'])}
        confirmHandler={handleRemoveAttachBot}
        confirmIsDestructive
      />
      <ConfirmDialog
        isOpen={Boolean(clipboardRequestId)}
        title={lang('BotReadTextFromClipboardTitle')}
        text={lang('BotReadTextFromClipboardDescription', { bot: getUserFullName(lang, bot) })}
        confirmLabel={lang('BotReadTextFromClipboardConfirm')}
        onClose={handleRejectClipboardText}
        confirmHandler={handleConfirmClipboardText}
      />
    </div>
  );
};

function validatePopupParameters(value: unknown): value is PopupOptions {
  if (!isLiteralObject(value)) return false;

  const { title, message, buttons } = value;
  if (title !== undefined && (typeof title !== 'string' || title.length > POPUP_TITLE_MAX_LENGTH)) return false;
  if (typeof message !== 'string' || !message.trim().length || message.length > POPUP_MESSAGE_MAX_LENGTH) return false;
  if (!Array.isArray(buttons) || !buttons.length || buttons.length > POPUP_MAX_BUTTONS) return false;

  const buttonIds = new Set<string>();
  return buttons.every((button) => {
    if (!isLiteralObject(button)) return false;

    const { id, type, text } = button;
    if (typeof id !== 'string' || buttonIds.has(id)) return false;
    if (typeof type !== 'string' || !POPUP_BUTTON_TYPES.includes(type)) return false;
    if (text !== undefined && (typeof text !== 'string' || text.length > POPUP_BUTTON_TEXT_MAX_LENGTH)) return false;
    if ((type === 'default' || type === 'destructive')
      && (typeof text !== 'string' || !text.trim().length)) return false;

    buttonIds.add(id);
    return true;
  });
}

export default memo(withGlobal<OwnProps>(
  (global, { modal, webApp }): Complete<StateProps> => {
    const { botId } = webApp || {};
    const modalState = modal?.modalState;
    const { verifyAgeMin, verifyAgeBotUsername } = global.appConfig;

    const attachBot = botId ? global.attachMenu.bots[botId] : undefined;
    const bot = botId ? selectUser(global, botId) : undefined;
    const userFullInfo = botId ? selectUserFullInfo(global, botId) : undefined;
    const botAppSettings = userFullInfo?.botInfo?.appSettings;
    const currentUser = global.currentUserId ? selectUser(global, global.currentUserId) : undefined;
    const theme = selectTheme(global);
    const tabState = selectTabState(global);
    const botAppPermissions = botId ? selectBotAppPermissions(global, botId) : undefined;
    const isMediaAccessModalOpen = Boolean(webApp) && tabState.mediaAccessModal?.webAppKey === getWebAppKey(webApp);

    return {
      attachBot,
      bot,
      currentUser,
      theme,
      themePalette: selectChatThemePalette(global),
      modalState,
      botAppPermissions,
      isMediaAccessModalOpen,
      botAppSettings,
      verifyAgeMin,
      verifyAgeBotUsername,
    };
  },
)(WebAppTab));
