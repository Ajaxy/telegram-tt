import type { InlineBotSettings, ThreadId } from '../../../types';
import type { WebApp } from '../../../types/webapp';
import type { RequiredGlobalActions } from '../../index';
import type {
  ActionReturnType, GlobalState, TabArgs,
} from '../../types';
import {
  type ApiChat,
  type ApiInputMessageReplyInfo,
  type ApiPeer,
  type ApiUrlAuthResult,
  MAIN_THREAD_ID,
} from '../../../api/types';
import { ManagementProgress } from '../../../types';

import { BOT_FATHER_USERNAME, GENERAL_REFETCH_INTERVAL } from '../../../config';
import { copyTextToClipboard } from '../../../util/clipboard';
import { getUsernameFromDeepLink } from '../../../util/deepLinkParser';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { omit, pick } from '../../../util/iteratees.ts';
import { type AdvancedLangFnParameters, getTranslationFn } from '../../../util/localization';
import { formatStarsAsText } from '../../../util/localization/format';
import requestActionTimeout from '../../../util/requestActionTimeout';
import { debounce } from '../../../util/schedulers';
import { extractCurrentThemeParams } from '../../../util/themeStyle';
import { callApi } from '../../../api/gramjs';
import {
  getMainUsername,
  getUserFullName,
  getWebAppKey,
  isChatAdmin,
  isKeyboardButtonUnsupportedForEphemeral,
  isUserBot,
  isUserRightBanned,
  prepareMessageReplyInfo,
  resolveEphemeralCommand,
} from '../../helpers';
import { isButtonUnsupported } from '../../helpers/buttons';
import { getPeerFullTitle } from '../../helpers/peers';
import {
  addActionHandler, getActions, getGlobal, setGlobal,
} from '../../index';
import {
  removeBlockedUser,
  updateBotAppPermissions,
  updateManagementProgress,
  updateSharedSettings,
  updateUser,
  updateUserFullInfo,
} from '../../reducers';
import {
  activateBrowserTabIfOpen,
  addBrowserTabToOpenList,
  replaceInlineBotSettings,
  replaceInlineBotsIsLoading,
} from '../../reducers/bots';
import { updateTabState } from '../../reducers/tabs';
import {
  selectBot,
  selectChat,
  selectChatFullInfo,
  selectChatLastMessageId,
  selectChatMessage,
  selectChatMessageOrEphemeral,
  selectCurrentChat,
  selectEphemeralMessage,
  selectIsCurrentUserFrozen,
  selectIsCurrentUserPremium,
  selectIsTrustedBot,
  selectLanguageCode,
  selectMessageReplyInfo,
  selectPeer,
  selectSendAs,
  selectSender,
  selectTabState,
  selectUser,
  selectUserFullInfo,
  selectWebApp,
} from '../../selectors';
import { selectCurrentLimit, selectPremiumLimit } from '../../selectors/limits';
import { selectDraft, selectThreadIdFromMessage } from '../../selectors/threads.ts';
import { fetchChatByUsername } from './chats';
import {
  getPeerStarsForMessage, getStarsToPay, handlePaidMessageSendError, sendEphemeralMessages,
} from './messages';

import { getIsWebAppsFullscreenSupported } from '../../../hooks/useAppLayout';

const runDebouncedForSearch = debounce((cb) => cb(), 500, false);
let botFatherId: string | null;

function canUseInlineBots<T extends GlobalState>(global: T, chat: ApiChat) {
  return isChatAdmin(chat) || !isUserRightBanned(chat, 'sendInline', selectChatFullInfo(global, chat.id));
}

addActionHandler('clickSuggestedMessageButton', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageId, button, tabId = getCurrentTabId(),
  } = payload;

  const { buttonType } = button.action;
  const message = selectChatMessage(global, chatId, messageId);

  switch (buttonType) {
    case 'suggestChanges':
      if (!message) break;

      actions.initDraftFromSuggestedMessage({ chatId, messageId, tabId });
      break;
  }
});

addActionHandler('clickBotInlineButton', (global, actions, payload): ActionReturnType => {
  const {
    chatId, messageId, threadId, button, tabId = getCurrentTabId(),
  } = payload;
  if (isButtonUnsupported(button.action)) return;
  switch (button.action.type) {
    case 'url': {
      const { url } = button.action;
      actions.openUrl({
        url,
        tabId,
        linkContext: chatId && messageId !== undefined ? { type: 'message', chatId, messageId, threadId } : undefined,
      });
      return;
    }

    case 'copy': {
      copyTextToClipboard(button.action.copyText);
      actions.showNotification({ message: {
        key: 'ExactTextCopied',
        variables: {
          text: button.action.copyText,
        },
        options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
      }, tabId });
      return;
    }

    case 'userProfile': {
      const { userId } = button.action;
      actions.openChatWithInfo({ id: userId, tabId });
      return;
    }
  }
  if (!chatId || messageId === undefined) return;
  const chat = selectChat(global, chatId);
  const message = selectChatMessageOrEphemeral(global, chatId, messageId);
  if (!chat || !message) {
    return;
  }
  if (message.isEphemeral && isKeyboardButtonUnsupportedForEphemeral(button)) return;

  switch (button.action.type) {
    case 'command':
      actions.sendBotCommand({
        command: button.text,
        chatId: chat.id,
        threadId: threadId ?? selectThreadIdFromMessage(global, message),
        botId: message.ephemeralBotId || message.senderId,
        tabId,
      });
      break;

    case 'callback': {
      void answerCallbackButton(global, {
        chat,
        messageId: message.ephemeralId || message.id,
        botId: message.viaBotId || message.ephemeralBotId || message.senderId || chatId,
        threadId,
        data: button.action.data,
        isEphemeral: message.isEphemeral,
      }, tabId);
      break;
    }

    case 'requestPoll': {
      actions.openPollModal({
        chatId,
        threadId,
        messageListType: 'thread',
        isQuiz: button.action.isQuiz,
        tabId,
      });
      break;
    }

    case 'requestPeer': {
      const { buttonId, maxQuantity, peerType } = button.action;
      const botId = message.senderId || chatId;
      actions.openRequestPeerModal({
        botId,
        chatId,
        messageId: message.id,
        buttonId,
        maxQuantity,
        peerType,
        tabId,
      });
      break;
    }

    case 'requestPhone': {
      const user = global.currentUserId ? selectUser(global, global.currentUserId) : undefined;
      if (!user) {
        return;
      }
      actions.showDialog({
        data: {
          type: 'contact',
          contact: {
            mediaType: 'contact',
            phoneNumber: user.phoneNumber,
            firstName: user.firstName || '',
            lastName: user.lastName || '',
            userId: user.id,
          },
        },
        tabId,
      });
      break;
    }

    case 'buy': {
      const receiptMessageId = message.content.invoice?.receiptMessageId;
      if (receiptMessageId) {
        actions.getReceipt({ chatId, messageId: receiptMessageId, tabId });
        break;
      }
      actions.openInvoice({
        type: 'message',
        chatId: chat.id,
        messageId,
        tabId,
      });
      break;
    }

    case 'game': {
      void answerCallbackButton(global, {
        chat,
        messageId,
        botId: message.viaBotId || message.ephemeralBotId || message.senderId || chatId,
        threadId,
        isGame: true,
        isEphemeral: message.isEphemeral,
      }, tabId);
      break;
    }

    case 'switchBotInline': {
      const { query, isSamePeer } = button.action;
      actions.switchBotInline({
        query, isSamePeer, messageId, tabId,
      });
      break;
    }

    case 'simpleWebView': {
      const { url } = button.action;
      const botId = message.ephemeralBotId || selectSender(global, message)?.id;
      if (!botId) {
        return;
      }

      const theme = extractCurrentThemeParams();
      actions.requestSimpleWebView({
        url, botId, theme, buttonText: button.text, tabId,
      });
      break;
    }

    case 'webView': {
      const { url } = button.action;
      const sender = selectSender(global, message);
      const botId = message.ephemeralBotId || message.viaBotId || sender?.id;
      if (!botId) {
        return;
      }
      const theme = extractCurrentThemeParams();
      actions.requestWebView({
        url,
        botId,
        peerId: chat.id,
        threadId: threadId ?? selectThreadIdFromMessage(global, message),
        theme,
        buttonText: button.text,
        tabId,
      });
      break;
    }

    case 'urlAuth': {
      const { url } = button.action;
      actions.requestBotUrlAuth({
        chatId: chat.id,
        messageId,
        buttonId: button.action.buttonId,
        url,
        tabId,
      });
      break;
    }
  }
});

addActionHandler('sendBotCommand', (global, actions, payload): ActionReturnType => {
  const {
    command, chatId, threadId, botId, tabId = getCurrentTabId(),
  } = payload;
  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const draftReplyInfo = selectDraft(global, chat.id, threadId)?.replyInfo;
  const ephemeralCommand = draftReplyInfo?.type !== 'ephemeral'
    ? resolveEphemeralCommand(global, { chat, commandText: command, botId }) : undefined;
  if (ephemeralCommand === 'ambiguous') {
    actions.showNotification({ message: { key: 'EphemeralCommandAmbiguous' }, tabId });
    return;
  }

  actions.resetDraftReplyInfo({ chatId, threadId });
  actions.clearWebPagePreview({ chatId, threadId });

  const lastMessageId = selectChatLastMessageId(global, chat.id);
  if (ephemeralCommand) {
    const receiver = selectUser(global, ephemeralCommand.botId);
    if (receiver) {
      const replyInfo = draftReplyInfo
        ? selectMessageReplyInfo(global, chat.id, threadId, draftReplyInfo) : undefined;
      void sendEphemeralMessages(global, {
        chat,
        receiver,
        text: command,
        replyInfo,
        topMsgId: threadId !== MAIN_THREAD_ID ? Number(threadId) : undefined,
      });
    }
    return;
  }

  if (draftReplyInfo?.type === 'ephemeral') {
    const replyMessage = selectEphemeralMessage(global, chat.id, draftReplyInfo.replyToMsgId);
    const receiver = replyMessage?.ephemeralBotId
      ? selectUser(global, replyMessage.ephemeralBotId) : undefined;
    if (receiver) {
      void sendEphemeralMessages(global, {
        chat,
        receiver,
        text: command,
        replyInfo: draftReplyInfo,
        topMsgId: replyMessage?.ephemeralTopMsgId,
      });
    }
    return;
  }

  void sendBotCommand(
    chat, threadId, command, draftReplyInfo, selectSendAs(global, chat.id),
    lastMessageId,
  );
});

addActionHandler('restartBot', async (global, actions, payload): Promise<void> => {
  const { chatId, tabId = getCurrentTabId() } = payload;
  const { currentUserId } = global;
  const chat = selectCurrentChat(global, tabId);
  const bot = currentUserId && selectBot(global, chatId);
  if (!currentUserId || !chat || !bot) {
    return;
  }

  const lastMessageId = selectChatLastMessageId(global, chat.id);
  const { pendingBotStart } = selectTabState(global, tabId);
  const startParam = pendingBotStart?.botId === bot.id ? pendingBotStart.param : undefined;

  const result = await callApi('unblockUser', { user: bot });
  if (!result) {
    return;
  }

  global = getGlobal();
  global = removeBlockedUser(global, bot.id);
  global = updateTabState(global, { pendingBotStart: undefined }, tabId);
  setGlobal(global);
  if (startParam) {
    void callApi('startBot', { bot, startParam });
    return;
  }
  void sendBotCommand(chat, MAIN_THREAD_ID, '/start', undefined, selectSendAs(global, chatId), lastMessageId);
});

addActionHandler('queryInlineBot', async (global, actions, payload): Promise<void> => {
  const {
    chatId, username, query, offset,
    tabId = getCurrentTabId(),
  } = payload;

  const chat = selectChat(global, chatId);
  if (!chat || !canUseInlineBots(global, chat)) {
    return;
  }

  let inlineBotData = selectTabState(global, tabId).inlineBots.byUsername[username];
  if (inlineBotData === false) {
    return;
  }

  if (inlineBotData === undefined) {
    const { user: inlineBot } = await callApi('getChatByUsername', username) || {};
    global = getGlobal();
    if (!inlineBot || !isUserBot(inlineBot) || !inlineBot.botPlaceholder) {
      global = replaceInlineBotSettings(global, username, false, tabId);
      setGlobal(global);
      return;
    }

    inlineBotData = {
      id: inlineBot.id,
      query: '',
      offset: '',
      switchPm: undefined,
      canLoadMore: true,
      results: [],
      cacheTime: 0,
    };

    global = replaceInlineBotSettings(global, username, inlineBotData, tabId);
    setGlobal(global);
  }

  if (query === inlineBotData.query && !inlineBotData.canLoadMore) {
    return;
  }

  void runDebouncedForSearch(() => {
    searchInlineBot(global, {
      username,
      inlineBotData,
      chatId,
      query,
      offset,
    }, tabId);
  });
});

addActionHandler('switchBotInline', (global, actions, payload): ActionReturnType => {
  const {
    query, isSamePeer, messageId, filter, tabId = getCurrentTabId(),
  } = payload;
  let {
    botId,
  } = payload;
  const chat = selectCurrentChat(global, tabId);
  if (!chat) {
    return undefined;
  }

  if (!botId && messageId) {
    const message = selectChatMessageOrEphemeral(global, chat.id, messageId);
    if (!message) {
      return undefined;
    }
    const sender = selectSender(global, message);
    botId = message.ephemeralBotId || message.viaBotId || sender?.id;
  }

  if (!botId) {
    return undefined;
  }

  const botSender = selectUser(global, botId);
  if (!botSender) {
    return undefined;
  }

  actions.openChatWithDraft({
    text: {
      text: `@${getMainUsername(botSender)} ${query}`,
    },
    chatId: isSamePeer ? chat.id : undefined,
    filter,
    tabId,
  });
  return undefined;
});

addActionHandler('sendInlineBotApiResult', async (global, actions, payload): Promise<void> => {
  const {
    chat, id, queryId, replyInfo, sendAs, isSilent, scheduledAt, allowPaidStars, webAppKey,
    tabId = getCurrentTabId(),
  } = payload;

  const result = await callApi('sendInlineBotResult', {
    chat,
    resultId: id,
    queryId,
    replyInfo,
    sendAs,
    isSilent,
    scheduleDate: scheduledAt,
    allowPaidStars,
  });
  const isSent = Boolean(result?.isSent);

  reportPreparedMessageResult(actions, webAppKey, isSent, tabId);

  if (!isSent) {
    global = getGlobal();
    if (result?.error) handlePaidMessageSendError(global, actions, chat.id, result.error);
    return;
  }

  if (!allowPaidStars) return;

  actions.loadStarStatus();

  actions.showNotification({
    localId: queryId,
    title: { key: 'MessageSentPaidToastTitle', variables: { count: 1 }, options: { pluralValue: 1 } },
    message: {
      key: 'MessageSentPaidToastText', variables: { amount: formatStarsAsText(getTranslationFn(), allowPaidStars) },
    },

    icon: 'star',
    shouldUseCustomIcon: true,
    type: 'paidMessage',
    tabId,
  });
});

addActionHandler('sendInlineBotResult', async (global, actions, payload): Promise<void> => {
  const {
    id, queryId, isSilent, scheduledAt, threadId, chatId, confirmedStars, webAppKey,
    tabId = getCurrentTabId(),
  } = payload;
  if (!id) {
    return;
  }

  const chat = selectChat(global, chatId)!;
  const draftReplyInfo = selectDraft(global, chatId, threadId)?.replyInfo;
  const replyInfo = draftReplyInfo?.type !== 'ephemeral'
    ? selectMessageReplyInfo(global, chatId, threadId, draftReplyInfo)
    : undefined;
  if (draftReplyInfo?.type === 'ephemeral' || replyInfo?.type === 'ephemeral') {
    reportPreparedMessageResult(actions, webAppKey, false, tabId);
    return;
  }

  const peerStars = await getPeerStarsForMessage(global, chatId);
  if (peerStars && confirmedStars === undefined) {
    actions.requestPaidMessageConfirmation({
      chatId,
      messagePriceInStars: peerStars,
      messagesCount: 1,
      onConfirm: { action: 'sendInlineBotResult', payload: omit(payload, ['tabId', 'confirmedStars']) },
      tabId,
    });
    return;
  }

  const starsForOneMessage = getStarsToPay(peerStars, confirmedStars);

  actions.resetDraftReplyInfo({ chatId, threadId });
  actions.clearWebPagePreview({ chatId, threadId });

  const params = {
    chat,
    id,
    queryId,
    replyInfo,
    sendAs: selectSendAs(global, chatId),
    isSilent,
    scheduledAt,
    allowPaidStars: starsForOneMessage,
    webAppKey,
    tabId,
  };

  if (!scheduledAt) {
    actions.animateMessageSending({ chatId, threadId, tabId });
  }

  actions.sendInlineBotApiResult(params);
});

addActionHandler('resetInlineBot', (global, actions, payload): ActionReturnType => {
  const { username, force, tabId = getCurrentTabId() } = payload;

  let inlineBotData = selectTabState(global, tabId).inlineBots.byUsername[username];

  if (!inlineBotData) {
    return;
  }

  if (!force && Date.now() < inlineBotData.cacheTime) return;

  inlineBotData = {
    id: inlineBotData.id,
    query: '',
    offset: '',
    switchPm: undefined,
    canLoadMore: true,
    results: [],
    cacheTime: 0,
  };

  global = replaceInlineBotSettings(global, username, inlineBotData, tabId);
  setGlobal(global);
});

addActionHandler('resetAllInlineBots', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  const inlineBots = selectTabState(global, tabId).inlineBots.byUsername;

  Object.keys(inlineBots).forEach((username) => {
    actions.resetInlineBot({ username, tabId });
  });
});

addActionHandler('startBot', async (global, actions, payload): Promise<void> => {
  const {
    botId, chatId, param, tabId = getCurrentTabId(),
  } = payload;

  const bot = selectBot(global, botId);
  const chat = chatId ? selectChat(global, chatId) : undefined;
  if (!bot || (chatId && !chat)) {
    return;
  }

  let fullInfo = selectUserFullInfo(global, botId);
  if (!fullInfo) {
    const result = await callApi('fetchFullUser', { id: bot.id, accessHash: bot.accessHash });
    fullInfo = result?.fullInfo;
  }

  if (fullInfo?.isBlocked) {
    await callApi('unblockUser', { user: bot });
  }

  if (!chat) {
    global = getGlobal();
    global = updateTabState(global, { pendingBotStart: undefined }, tabId);
    setGlobal(global);
    await callApi('startBot', {
      bot,
      startParam: param,
    });
    return;
  }

  const missingUsers = await callApi('addBotToChat', chat, bot);
  if (!missingUsers || missingUsers.length) return;

  if (!param) return;

  await callApi('startBot', {
    bot,
    peer: chat,
    startParam: param,
  });
});

addActionHandler('sharePhoneWithBot', async (global, actions, payload): Promise<void> => {
  const { botId } = payload;
  const bot = selectUser(global, botId);
  if (!bot) {
    return;
  }

  let fullInfo = selectUserFullInfo(global, botId);
  if (!fullInfo) {
    const result = await callApi('fetchFullUser', { id: bot.id, accessHash: bot.accessHash });
    fullInfo = result?.fullInfo;
  }

  if (fullInfo?.isBlocked) {
    await callApi('unblockUser', { user: bot });
  }

  global = getGlobal();
  const chat = selectChat(global, botId);
  const currentUser = selectUser(global, global.currentUserId!)!;

  if (!chat) return;
  const lastMessageId = selectChatLastMessageId(global, chat.id);

  await callApi('sendMessage', {
    chat,
    contact: {
      mediaType: 'contact',
      firstName: currentUser.firstName || '',
      lastName: currentUser.lastName || '',
      phoneNumber: currentUser.phoneNumber || '',
      userId: currentUser.id,
    },
    lastMessageId,
  });
});

addActionHandler('requestSimpleWebView', async (global, actions, payload): Promise<void> => {
  const {
    url, botId, theme, buttonText, isFromSideMenu, isFromSwitchWebView, startParam,
    tabId = getCurrentTabId(),
  } = payload;

  if (checkIfOpenOrActivate(global, { botId, requestUrl: url }, tabId)) return;

  const bot = selectUser(global, botId);
  if (!bot) return;

  if (!selectIsTrustedBot(global, botId)) {
    global = updateTabState(global, {
      botTrustRequest: {
        botId,
        type: 'webApp',
        onConfirm: {
          action: 'requestSimpleWebView',
          payload,
        },
      },
    }, tabId);
    setGlobal(global);
    return;
  }

  const result = await callApi('requestSimpleWebView', {
    url,
    bot,
    theme,
    startParam,
    isFromSideMenu,
    isFromSwitchWebView,
  });
  if (!result) {
    return;
  }

  const { url: webViewUrl, isSameOrigin } = result;

  global = getGlobal();
  const newActiveApp: WebApp = {
    requestUrl: url,
    appName: bot.firstName,
    url: webViewUrl,
    botId,
    buttonText,
    isSameOrigin,
  };
  global = addBrowserTabToOpenList(global, { type: 'webApp', webApp: newActiveApp }, true, true, tabId);
  setGlobal(global);
});

addActionHandler('requestWebView', async (global, actions, payload): Promise<void> => {
  const {
    url, botId, peerId, threadId, theme, isSilent, buttonText, isFromBotMenu, startParam, isFullscreen,
    tabId = getCurrentTabId(),
  } = payload;

  if (checkIfOpenOrActivate(global, {
    botId, requestUrl: url, peerId, threadId, startParam,
  }, tabId)) return;

  const bot = selectUser(global, botId);
  if (!bot) return;
  const peer = selectPeer(global, peerId);
  if (!peer) return;

  if (!selectIsTrustedBot(global, botId)) {
    global = updateTabState(global, {
      botTrustRequest: {
        botId,
        type: 'webApp',
        onConfirm: {
          action: 'requestWebView',
          payload,
        },
      },
    }, tabId);
    setGlobal(global);
    return;
  }

  const draftReplyInfo = selectDraft(global, peerId, threadId)?.replyInfo;
  const replyInfo = draftReplyInfo?.type !== 'ephemeral'
    ? selectMessageReplyInfo(global, peerId, threadId, draftReplyInfo) : undefined;
  if (replyInfo?.type === 'ephemeral') return;

  const sendAs = selectSendAs(global, peerId);
  const result = await callApi('requestWebView', {
    url,
    bot,
    peer,
    theme,
    isSilent,
    replyInfo,
    isFromBotMenu,
    startParam,
    sendAs,
    isFullscreen,
  });
  if (!result) {
    return;
  }

  const {
    url: webViewUrl, queryId, isFullScreen, isSameOrigin,
  } = result;

  global = getGlobal();
  const newActiveApp: WebApp = {
    requestUrl: url,
    url: webViewUrl,
    appName: bot.firstName,
    botId,
    peerId,
    threadId,
    startParam,
    queryId,
    isSameOrigin,
    replyInfo,
    buttonText,
  };
  global = addBrowserTabToOpenList(global, { type: 'webApp', webApp: newActiveApp }, true, true, tabId);
  setGlobal(global);

  if (isFullScreen && getIsWebAppsFullscreenSupported()) {
    actions.changeBrowserModalState({ state: 'fullScreen', tabId });
  }
});

addActionHandler('openChatInviteWebView', (global, actions, payload): ActionReturnType => {
  const {
    botId, url, queryId, peerId, isFullscreen, isSameOrigin, isBroadcast,
    tabId = getCurrentTabId(),
  } = payload;

  if (checkIfOpenOrActivate(global, { botId, requestUrl: url, peerId }, tabId)) return;

  const bot = selectUser(global, botId);
  if (!bot) return;

  if (!selectIsTrustedBot(global, botId)) {
    global = updateTabState(global, {
      botTrustRequest: {
        botId,
        type: 'webApp',
        onConfirm: {
          action: 'openChatInviteWebView',
          payload,
        },
      },
    }, tabId);
    setGlobal(global);
    return;
  }

  const newActiveApp: WebApp = {
    url,
    requestUrl: url,
    appName: bot.firstName,
    botId,
    peerId,
    queryId,
    isSameOrigin,
    isJoinChat: true,
    isJoinChatBroadcast: isBroadcast,
    buttonText: '',
  };
  global = addBrowserTabToOpenList(global, { type: 'webApp', webApp: newActiveApp }, true, true, tabId);
  setGlobal(global);

  if (isFullscreen && getIsWebAppsFullscreenSupported()) {
    actions.changeBrowserModalState({ state: 'fullScreen', tabId });
  }
});

addActionHandler('requestAgeVerification', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};
  const { verifyAgeBotUsername } = global.appConfig;

  if (!verifyAgeBotUsername) {
    actions.showNotification({
      message: { key: 'MiniAppUnavailableError' },
      tabId,
    });
    return;
  }

  const chat = await fetchChatByUsername(global, verifyAgeBotUsername);
  global = getGlobal();
  const bot = chat && selectUser(global, chat.id);

  if (!bot?.hasMainMiniApp) {
    actions.showNotification({
      message: { key: 'MiniAppUnavailableError' },
      tabId,
    });
    return;
  }

  const theme = extractCurrentThemeParams();
  actions.requestMainWebView({
    botId: bot.id,
    peerId: bot.id,
    theme,
    shouldMarkBotTrusted: true,
    tabId,
  });

  actions.closeAgeVerificationModal({ tabId });
});

addActionHandler('requestMainWebView', async (global, actions, payload): Promise<void> => {
  const {
    botId, peerId, theme, startParam, mode, shouldMarkBotTrusted,
    tabId = getCurrentTabId(),
  } = payload;

  if (selectIsCurrentUserFrozen(global)) {
    actions.openFrozenAccountModal({ tabId });
    return;
  }

  if (checkIfOpenOrActivate(global, { botId, peerId, startParam }, tabId)) return;

  const bot = selectUser(global, botId);
  if (!bot) {
    actions.showNotification({
      message: { key: 'MiniAppUnavailableError' },
      tabId,
    });
    return;
  }

  const peer = selectPeer(global, peerId);
  if (!peer) return;

  if (!selectIsTrustedBot(global, botId)) {
    if (shouldMarkBotTrusted) {
      actions.markBotTrusted({ botId, isWriteAllowed: true, tabId });
    } else {
      global = updateTabState(global, {
        botTrustRequest: {
          botId,
          type: 'webApp',
          onConfirm: {
            action: 'requestMainWebView',
            payload,
          },
        },
      }, tabId);
      setGlobal(global);
      return;
    }
  }

  const result = await callApi('requestMainWebView', {
    bot,
    peer,
    theme,
    startParam,
    mode,
  });
  if (!result) {
    actions.showNotification({
      message: { key: 'MiniAppUnavailableError' },
      tabId,
    });
    return;
  }

  const {
    url: webViewUrl, queryId, isFullscreen, isSameOrigin,
  } = result;

  global = getGlobal();
  const newActiveApp: WebApp = {
    url: webViewUrl,
    appName: bot.firstName,
    botId,
    peerId,
    startParam,
    queryId,
    isSameOrigin,
    buttonText: '',
  };
  global = addBrowserTabToOpenList(global, { type: 'webApp', webApp: newActiveApp }, true, true, tabId);
  setGlobal(global);
  actions.bumpTopPeerRating({ category: 'botsApp', peerId: botId });

  if (isFullscreen && getIsWebAppsFullscreenSupported()) {
    actions.changeBrowserModalState({ state: 'fullScreen', tabId });
  }
});

addActionHandler('loadPreviewMedias', async (global, actions, payload): Promise<void> => {
  const {
    botId,
  } = payload;
  const bot = selectUser(global, botId);
  if (!bot) return;

  const medias = await callApi('fetchPreviewMedias', {
    bot,
  });

  global = getGlobal();
  if (medias) {
    global = {
      ...global,
      users: {
        ...global.users,
        previewMediaByBotId: {
          ...global.users.previewMediaByBotId,
          [botId]: medias,
        },
      },
    };

    setGlobal(global);
  }
});

addActionHandler('openBrowserCloseConfirmationModal', (global, actions, payload): ActionReturnType => {
  const {
    tabId = getCurrentTabId(),
  } = payload || {};

  return updateTabState(global, {
    isBrowserCloseConfirmationModalOpen: true,
  }, tabId);
});

addActionHandler('closeBrowserCloseConfirmationModal', (global, actions, payload): ActionReturnType => {
  const { shouldSkipInFuture, tabId = getCurrentTabId() } = payload || {};

  global = updateSharedSettings(global, {
    shouldSkipBrowserCloseConfirmation: Boolean(shouldSkipInFuture),
  });

  return updateTabState(global, {
    isBrowserCloseConfirmationModalOpen: undefined,
  }, tabId);
});

addActionHandler('requestAppWebView', async (global, actions, payload): Promise<void> => {
  const {
    botId, appName, startApp, mode, theme, isWriteAllowed, isFromConfirm, shouldSkipBotTrustRequest,
    tabId = getCurrentTabId(),
  } = payload;

  if (checkIfOpenOrActivate(global, {
    botId, appShortName: appName, peerId: selectCurrentChat(global, tabId)?.id || botId, startParam: startApp,
  }, tabId)) return;

  const bot = selectUser(global, botId);
  if (!bot) return;

  // Native clients require to install attach bots before using their named mini apps
  const isAttachBotInstalled = Boolean(global.attachMenu.bots[bot.id]);
  if (bot.isAttachBot && !isFromConfirm && !isAttachBotInstalled) {
    const result = await callApi('loadAttachBot', {
      bot,
    });
    if (result) {
      global = getGlobal();

      const attachBot = result.bot;
      const shouldAskForTos = attachBot.isDisclaimerNeeded || attachBot.isForAttachMenu || attachBot.isForSideMenu;

      if (shouldAskForTos) {
        global = updateTabState(global, {
          requestedAttachBotInstall: {
            bot: attachBot,
            onConfirm: {
              action: 'requestAppWebView',
              payload: {
                ...payload,
                isFromConfirm: true,
              },
            },
          },
        }, tabId);
        setGlobal(global);
        return;
      }
    }
  }

  const botApp = await callApi('fetchBotApp', {
    bot,
    appName,
  });
  global = getGlobal();

  if (!botApp) {
    actions.showNotification({ message: {
      key: 'UsernameAppNotFound',
      options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
    }, tabId });
    return;
  }

  const shouldRequestBotTrust = !shouldSkipBotTrustRequest && (botApp.isInactive || !selectIsTrustedBot(global, botId));

  if (shouldRequestBotTrust) {
    payload.shouldSkipBotTrustRequest = true;
    global = updateTabState(global, {
      botTrustRequest: {
        botId,
        shouldRequestWriteAccess: botApp.shouldRequestWriteAccess,
        type: 'botApp',
        onConfirm: {
          action: 'requestAppWebView',
          payload,
        },
      },
    }, tabId);
    setGlobal(global);
    return;
  }

  const peer = selectCurrentChat(global, tabId);

  const result = await callApi('requestAppWebView', {
    peer: peer || bot,
    app: botApp,
    startParam: startApp,
    mode,
    isWriteAllowed,
    theme,
  });

  if (!result) return;

  const { url, isFullscreen, isSameOrigin } = result;

  global = getGlobal();

  const peerId = (peer ? peer.id : bot.id);

  const newActiveApp: WebApp = {
    url,
    appName: appName && bot.firstName,
    appShortName: appName,
    startParam: startApp,
    peerId,
    botId,
    isSameOrigin,
    buttonText: '',
  };
  global = addBrowserTabToOpenList(global, { type: 'webApp', webApp: newActiveApp }, true, true, tabId);
  setGlobal(global);

  if (isFullscreen && getIsWebAppsFullscreenSupported()) {
    actions.changeBrowserModalState({ state: 'fullScreen', tabId });
  }
});

addActionHandler('prolongWebView', async (global, actions, payload): Promise<void> => {
  const {
    key, botId, peerId, isSilent, replyInfo, queryId, tabId = getCurrentTabId(),
  } = payload;

  const bot = selectUser(global, botId);
  if (!bot) return;
  const peer = selectChat(global, peerId);
  if (!peer) return;

  const sendAs = selectSendAs(global, peerId);

  const result = await callApi('prolongWebView', {
    bot,
    peer,
    isSilent,
    replyInfo,
    queryId,
    sendAs,
  });

  if (!result) {
    actions.closeBrowserTab({ key, skipClosingConfirmation: true, tabId });
  }
});

addActionHandler('sendWebViewData', (global, actions, payload): ActionReturnType => {
  const {
    bot, data, buttonText,
  } = payload;

  callApi('sendWebViewData', {
    bot,
    data,
    buttonText,
  });
});

addActionHandler('loadAttachBots', async (global): Promise<void> => {
  await loadAttachBots(global);

  requestActionTimeout({
    action: 'loadAttachBots',
    payload: undefined,
  }, GENERAL_REFETCH_INTERVAL);
});

addActionHandler('toggleAttachBot', async (global, actions, payload): Promise<void> => {
  const { botId, isWriteAllowed, isEnabled } = payload;

  const bot = selectUser(global, botId);

  if (!bot) return;

  await callApi('toggleAttachBot', { bot, isWriteAllowed, isEnabled });
});

export function isWepAppOpened<T extends GlobalState>(
  global: T, webApp: Partial<WebApp>, tabId: number,
) {
  const key = getWebAppKey(webApp);
  if (!key) return false;
  return Boolean(selectWebApp(global, key, tabId));
}

export function checkIfOpenOrActivate<T extends GlobalState>(
  global: T, webAppForCheck: Partial<WebApp>, tabId: number,
) {
  if (isWepAppOpened(global, webAppForCheck, tabId)) {
    const key = getWebAppKey(webAppForCheck);
    if (key) {
      global = activateBrowserTabIfOpen(global, key, tabId);
      setGlobal(global);
    }
    return true;
  }
  return false;
}

async function loadAttachBots<T extends GlobalState>(global: T, hash?: string) {
  const result = await callApi('loadAttachBots', { hash });
  if (!result) {
    return undefined;
  }

  global = getGlobal();
  global = {
    ...global,
    attachMenu: {
      hash: result.hash,
      bots: result.bots,
    },
  };
  setGlobal(global);

  return result;
}

addActionHandler('callAttachBot', (global, actions, payload): ActionReturnType => {
  const {
    bot, startParam, isFromConfirm, tabId = getCurrentTabId(),
  } = payload;
  const isFromSideMenu = 'isFromSideMenu' in payload && payload.isFromSideMenu;

  const isFromBotMenu = !bot;
  const shouldDisplayDisclaimer = (!isFromBotMenu && !global.attachMenu.bots[bot.id])
    || bot?.isInactive || bot?.isDisclaimerNeeded;

  if (!isFromConfirm && shouldDisplayDisclaimer) {
    return updateTabState(global, {
      requestedAttachBotInstall: {
        bot,
        onConfirm: {
          action: 'callAttachBot',
          payload: {
            ...payload,
            isFromConfirm: true,
          },
        },
      },
    }, tabId);
  }

  const theme = extractCurrentThemeParams();
  if (isFromSideMenu) {
    actions.requestSimpleWebView({
      botId: bot!.id,
      buttonText: '',
      isFromSideMenu: true,
      startParam,
      theme,
      tabId,
    });
  }

  if ('chatId' in payload) {
    const { chatId, threadId = MAIN_THREAD_ID, url } = payload;
    actions.openThread({ chatId, threadId, tabId });
    actions.requestWebView({
      url,
      peerId: chatId,
      threadId,
      botId: (isFromBotMenu ? chatId : bot.id),
      theme,
      buttonText: '',
      isFromBotMenu,
      startParam,
      tabId,
    });
  }

  return undefined;
});

addActionHandler('confirmAttachBotInstall', async (global, actions, payload): Promise<void> => {
  const { isWriteAllowed, tabId = getCurrentTabId() } = payload;
  const { requestedAttachBotInstall } = selectTabState(global, tabId);

  const { bot, onConfirm } = requestedAttachBotInstall!;

  global = updateTabState(global, {
    requestedAttachBotInstall: undefined,
  }, tabId);
  setGlobal(global);

  const botUser = selectUser(global, bot.id);
  if (!botUser) return;

  actions.markBotTrusted({ botId: bot.id, isWriteAllowed, tabId });
  await callApi('toggleAttachBot', { bot: botUser, isWriteAllowed, isEnabled: true });
  if (onConfirm) {
    const { action, payload: actionPayload } = onConfirm;
    // @ts-ignore
    actions[action](actionPayload);
  }
});

addActionHandler('requestBotUrlAuth', async (global, actions, payload): Promise<void> => {
  const {
    chatId, buttonId, messageId, url, tabId = getCurrentTabId(),
  } = payload;

  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const result = await callApi('requestBotUrlAuth', {
    chat,
    buttonId,
    messageId,
  });

  if (!result) return;
  // The button label may not match its URL, so it is confirmed like any hidden link, as in other clients
  if (result.type === 'default') {
    actions.openUrl({ url, tabId });
    return;
  }

  global = getGlobal();
  if (result.type !== 'request') {
    handleUrlAuthResult(global, { url, result }, tabId);
    return;
  }

  global = updateTabState(global, {
    urlAuth: {
      url,
      button: {
        buttonId,
        messageId,
        chatId: chat.id,
      },
    },
  }, tabId);
  setGlobal(global);
  handleUrlAuthResult(global, { url, result }, tabId);
});

addActionHandler('acceptBotUrlAuth', async (global, actions, payload): Promise<void> => {
  const {
    isWriteAllowed,
    wasPhoneShared,
    matchCode: providedMatchCode,
    tabId = getCurrentTabId(),
  } = payload;
  const tabState = selectTabState(global, tabId);
  if (!tabState.urlAuth?.button) return;
  const {
    button, url,
  } = tabState.urlAuth;
  const { chatId, messageId, buttonId } = button;

  const chat = selectChat(global, chatId);
  if (!chat) {
    return;
  }

  const result = await callApi('acceptBotUrlAuth', {
    chat,
    messageId,
    buttonId,
    isWriteAllowed,
    wasPhoneShared,
    matchCode: providedMatchCode || tabState.urlAuth.matchCode,
    walletSessionId: tabState.urlAuth.request?.walletRequest?.sessionId,
  });
  if (!result) return;
  global = getGlobal();
  handleUrlAuthResult(global, { url, result, wasPhoneShared }, tabId);
});

addActionHandler('requestLinkUrlAuth', async (global, actions, payload): Promise<void> => {
  const { url, tabId = getCurrentTabId() } = payload;

  const result = await callApi('requestLinkUrlAuth', { url });
  if (!result) return;
  global = getGlobal();
  if (result.type !== 'request') {
    handleUrlAuthResult(global, { url, result }, tabId);
    return;
  }

  global = updateTabState(global, {
    urlAuth: {
      url,
    },
  }, tabId);
  setGlobal(global);
  handleUrlAuthResult(global, { url, result }, tabId);
});

addActionHandler('acceptLinkUrlAuth', async (global, actions, payload): Promise<void> => {
  const {
    isWriteAllowed,
    wasPhoneShared,
    matchCode: providedMatchCode,
    tabId = getCurrentTabId(),
  } = payload;
  const tabState = selectTabState(global, tabId);
  if (!tabState.urlAuth?.url) return;
  const { url } = tabState.urlAuth;

  const result = await callApi('acceptLinkUrlAuth', {
    url,
    isWriteAllowed,
    wasPhoneShared,
    matchCode: providedMatchCode || tabState.urlAuth.matchCode,
    walletSessionId: tabState.urlAuth.request?.walletRequest?.sessionId,
  });
  if (!result) return;
  global = getGlobal();
  handleUrlAuthResult(global, { url, result, wasPhoneShared }, tabId);
});

addActionHandler('checkUrlAuthMatchCode', async (global, actions, payload): Promise<void> => {
  const { matchCode, tabId = getCurrentTabId() } = payload;
  const url = selectTabState(global, tabId).urlAuth?.url;
  if (!url) return;

  const { type } = await callApi('checkUrlAuthMatchCode', { url, matchCode });
  if (type === 'unmatched') {
    actions.closeUrlAuthModal({ tabId });
    return;
  }

  if (type === 'expired') {
    actions.closeUrlAuthModal({ tabId });
    actions.showNotification({ message: { key: 'ErrorUrlExpired' }, tabId });
    return;
  }

  global = getGlobal();
  const tabState = selectTabState(global, tabId);
  if (!tabState.urlAuth) return;

  global = updateTabState(global, {
    urlAuth: {
      ...tabState.urlAuth,
      matchCode,
    },
  }, tabId);
  setGlobal(global);

  if (tabState.urlAuth.request?.walletRequest) {
    actions.openWalletTonConnectOauth({ tabId });
  }
});

addActionHandler('declineUrlAuth', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload || {};
  const url = selectTabState(global, tabId).urlAuth?.url;
  if (!url) return;

  actions.closeUrlAuthModal({ tabId });

  await callApi('declineUrlAuth', { url });
});

addActionHandler('closeUrlAuthModal', (global, actions, payload): ActionReturnType => {
  const { tabId = getCurrentTabId() } = payload || {};
  return updateTabState(global, {
    urlAuth: undefined,
  }, tabId);
});

function handleUrlAuthResult<T extends GlobalState>(
  global: T,
  { url, result, wasPhoneShared }: {
    url: string;
    result: ApiUrlAuthResult;
    wasPhoneShared?: boolean;
  },
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const actions = getActions();
  if (result.type === 'expired') {
    actions.closeUrlAuthModal({ tabId });
    actions.showNotification({ message: { key: 'ErrorUrlExpired' }, tabId });
    return;
  }

  const tabState = selectTabState(global, tabId);

  if (result.type === 'request') {
    if (!tabState.urlAuth) return;
    global = getGlobal();
    const { type, bot, ...request } = result;
    global = updateTabState(global, {
      urlAuth: {
        ...tabState.urlAuth,
        matchCode: undefined,
        isWalletConnected: undefined,
        request: {
          ...request,
          botId: bot.id,
        },
      },
    }, tabId);
    setGlobal(global);

    // A login that asks for the wallet starts with the wallet's connection screen, after the emoji code if any
    const isMatchCodeFirst = Boolean(request.matchCodesFirst && request.matchCodes?.length);

    if (request.walletRequest && !isMatchCodeFirst) {
      actions.openWalletTonConnectOauth({ tabId });
    }
    return;
  }

  if (result.type === 'accepted' && !result.url) {
    const request = tabState.urlAuth?.request;
    const requestDisplayName = request?.isApp
      ? (request.verifiedAppName || getTranslationFn()('BotAuthUnverifiedApp'))
      : (request?.domain || url);
    const successMessage: AdvancedLangFnParameters = {
      key: !wasPhoneShared && request?.shouldRequestPhoneNumber ? 'BotAuthSuccessTextNoPhone' : 'BotAuthSuccessText',
      variables: {
        url: requestDisplayName,
      },
      options: {
        withMarkdown: true,
        withNodes: true,
      },
    };

    actions.showNotification({
      message: successMessage,
      title: {
        key: 'BotAuthSuccessTitle',
      },
      tabId,
    });
    actions.closeUrlAuthModal({ tabId });
    return;
  }

  const siteUrl = result.type === 'accepted' ? result.url : url;
  window.open(siteUrl, '_blank', 'noopener');
  actions.closeUrlAuthModal({ tabId });
}

async function searchInlineBot<T extends GlobalState>(global: T, {
  username,
  inlineBotData,
  chatId,
  query,
  offset,
}: {
  username: string;
  inlineBotData: InlineBotSettings;
  chatId: string;
  query: string;
  offset?: string;
}, ...[tabId = getCurrentTabId()]: TabArgs<T>) {
  global = getGlobal();
  const bot = selectUser(global, inlineBotData.id);
  const chat = selectChat(global, chatId);
  if (!bot || !chat) {
    return;
  }

  const shouldReplaceSettings = inlineBotData.query !== query;
  global = replaceInlineBotsIsLoading(global, true, tabId);
  global = replaceInlineBotSettings(global, username, {
    ...inlineBotData,
    query,
    ...(shouldReplaceSettings && { offset: undefined, results: [] }),
  }, tabId);
  setGlobal(global);

  const result = await callApi('fetchInlineBotResults', {
    bot,
    chat,
    query,
    offset: shouldReplaceSettings ? undefined : offset,
  });

  global = getGlobal();
  const currentInlineBotSettings = selectTabState(global, tabId).inlineBots.byUsername[username];
  global = replaceInlineBotsIsLoading(global, false, tabId);
  if (!result || !currentInlineBotSettings || query !== currentInlineBotSettings.query) {
    setGlobal(global);
    return;
  }

  const currentIds = new Set((currentInlineBotSettings.results || []).map((data) => data.id));
  const newResults = result.results.filter((data) => !currentIds.has(data.id));

  global = replaceInlineBotSettings(global, username, {
    ...currentInlineBotSettings,
    ...pick(result, ['help', 'switchPm', 'switchWebview']),
    cacheTime: Date.now() + result.cacheTime * 1000,
    ...(newResults.length && { isGallery: result.isGallery }),
    canLoadMore: result.results.length > 0 && Boolean(result.nextOffset),
    results: currentInlineBotSettings.offset === '' || currentInlineBotSettings.offset === result.nextOffset
      ? result.results
      : (currentInlineBotSettings.results || []).concat(newResults),
    offset: newResults.length ? result.nextOffset : '',
  }, tabId);

  setGlobal(global);
}

function reportPreparedMessageResult(
  actions: RequiredGlobalActions, webAppKey: string | undefined, isSent: boolean, tabId: number,
) {
  if (!webAppKey) return;

  actions.sendWebAppEvent({
    webAppKey,
    event: isSent
      ? { eventType: 'prepared_message_sent' }
      : { eventType: 'prepared_message_failed', eventData: { error: 'MESSAGE_SEND_FAILED' } },
    tabId,
  });
}

async function sendBotCommand(
  chat: ApiChat, threadId: ThreadId, command: string, replyInfo?: ApiInputMessageReplyInfo,
  sendAs?: ApiPeer, lastMessageId?: number,
) {
  await callApi('sendMessage', {
    chat,
    replyInfo: prepareMessageReplyInfo(threadId, replyInfo),
    text: command,
    sendAs,
    lastMessageId,
  });
}

async function answerCallbackButton<T extends GlobalState>(
  global: T,
  {
    chat, messageId, botId, threadId, data, isGame, isEphemeral,
  }: {
    chat: ApiChat;
    messageId: number;
    botId?: string;
    threadId?: ThreadId;
    data?: string;
    isGame?: true;
    isEphemeral?: true;
  },
  ...[tabId = getCurrentTabId()]: TabArgs<T>
) {
  const {
    showDialog, showNotification, openUrl, openGame,
  } = getActions();

  const result = isEphemeral
    ? await callApi('answerEphemeralCallbackButton', {
      chat,
      messageId,
      data,
    })
    : await callApi('answerCallbackButton', {
      chatId: chat.id,
      accessHash: chat.accessHash,
      messageId,
      data,
      isGame,
    });

  if (!result) {
    return;
  }
  const { message, alert: isError, url } = result;

  if (isError && message) {
    // Attribute the alert to the bot so it can't pose as a client error
    global = getGlobal();
    const lang = getTranslationFn();
    const bot = botId ? selectPeer(global, botId) : undefined;
    const title = (bot && getPeerFullTitle(lang, bot)) || lang('Bot');
    showDialog({
      data: { type: 'message', title, text: { text: message } },
      tabId,
    });
  } else if (message) {
    showNotification({ message, tabId });
  } else if (url) {
    if (isGame) {
      openGame({
        url, chatId: chat.id, messageId, tabId,
      });
    } else {
      openUrl({ url, tabId, linkContext: { type: 'message', chatId: chat.id, messageId, threadId } });
    }
  }
}

addActionHandler('setBotInfo', async (global, actions, payload): Promise<void> => {
  const {
    bot, name, description: about,
    tabId = getCurrentTabId(),
  } = payload;

  let { langCode } = payload;
  if (!langCode) langCode = selectLanguageCode(global);

  const { currentUserId } = global;
  if (!currentUserId || !bot) {
    return;
  }

  global = getGlobal();
  global = updateManagementProgress(global, ManagementProgress.InProgress, tabId);
  setGlobal(global);

  if (name || about) {
    const result = await callApi('setBotInfo', {
      bot, langCode, name, about,
    });

    if (result) {
      global = getGlobal();
      global = updateUser(
        global,
        bot.id,
        {
          firstName: name,
        },
      );
      global = updateUserFullInfo(global, bot.id, { bio: about });
      setGlobal(global);
    }
  }

  global = getGlobal();
  global = updateManagementProgress(global, ManagementProgress.Complete, tabId);
  setGlobal(global);
});

addActionHandler('toggleUserEmojiStatusPermission', async (global, actions, payload): Promise<void> => {
  const {
    botId, isEnabled, isBotAccessEmojiGranted,
  } = payload;

  const bot = selectBot(global, botId);

  if (!botId || !bot) {
    return;
  }

  const result = await callApi('toggleUserEmojiStatusPermission', {
    bot, isEnabled,
  });

  if (!result) return;

  global = getGlobal();
  global = updateUserFullInfo(global, botId, {
    isBotCanManageEmojiStatus: isEnabled,
    isBotAccessEmojiGranted,
  });
  setGlobal(global);
});

addActionHandler('toggleUserLocationPermission', (global, actions, payload): ActionReturnType => {
  const {
    botId, isAccessGranted,
  } = payload;

  const bot = selectUser(global, botId);
  if (!bot) return;

  global = getGlobal();
  global = updateBotAppPermissions(global, bot.id, { geolocation: isAccessGranted });
  setGlobal(global);
});

addActionHandler('toggleUserMediaPermission', (global, actions, payload): ActionReturnType => {
  const { botId, kind, isAccessGranted } = payload;

  return updateBotAppPermissions(global, botId, { [kind]: isAccessGranted });
});

addActionHandler('startBotFatherConversation', async (global, actions, payload): Promise<void> => {
  const {
    param,
    tabId = getCurrentTabId(),
  } = payload;

  if (!botFatherId) {
    const chat = await fetchChatByUsername(global, BOT_FATHER_USERNAME);
    if (!chat) {
      return;
    }
    botFatherId = chat.id;
  }

  if (param) {
    actions.startBot({ botId: botFatherId, param, tabId });
  }

  actions.openChat({ id: botFatherId, tabId });
});

addActionHandler('loadBotFreezeAppeal', async (global): Promise<void> => {
  const botUrl = global.appConfig.freezeAppealUrl;
  if (!botUrl) return;
  const botAppealUsername = botUrl ? getUsernameFromDeepLink(botUrl) : undefined;
  if (!botAppealUsername) return;
  const chat = await fetchChatByUsername(global, botAppealUsername);
  global = getGlobal();
  global = {
    ...global,
    botFreezeAppealId: chat?.id,
  };
  setGlobal(global);
});

addActionHandler('sendBotRequestedPeer', async (global, actions, payload): Promise<void> => {
  const {
    chatId, messageId, buttonId, requestedPeerIds,
  } = payload;

  const chat = selectChat(global, chatId);

  const requestedPeers = requestedPeerIds
    .map((peerId) => selectPeer(global, peerId))
    .filter(Boolean);
  if (!chat || requestedPeers.length !== requestedPeerIds.length) {
    return;
  }

  await callApi('sendBotRequestedPeer', {
    chat,
    messageId,
    buttonId,
    requestedPeers,
  });
});

addActionHandler('openBotCreationModal', async (global, actions, payload): Promise<void> => {
  const {
    managerUsername, suggestedName, suggestedUsername, tabId = getCurrentTabId(),
  } = payload;

  const { user: manager } = await callApi('getChatByUsername', managerUsername) || {};
  if (!manager) {
    actions.showNotification({ message: { key: 'NoUsernameFound' }, tabId });
    return;
  }

  if (!manager.canManageBots) {
    actions.showNotification({
      message: {
        key: 'CreateBotUnsupported',
        variables: { bot: `@${managerUsername}` },
        options: { withNodes: true, withMarkdown: true },
      },
      tabId,
    });
    return;
  }

  global = getGlobal();
  if (selectTabState(global, tabId).botCreationModal) return;

  global = updateUser(global, manager.id, manager);
  global = updateTabState(global, {
    botCreationModal: {
      managerId: manager.id,
      suggestedName,
      suggestedUsername,
    },
  }, tabId);
  setGlobal(global);
});

addActionHandler('createBot', async (global, actions, payload): Promise<void> => {
  const { name, username, tabId = getCurrentTabId() } = payload;

  const modal = selectTabState(global, tabId).botCreationModal;
  const manager = modal && selectUser(global, modal.managerId);
  if (!manager) return;

  const result = await callApi('createBot', {
    manager, name, username, isViaDeepLink: true,
  });
  if (!result) return;

  global = getGlobal();
  const isSameModal = selectTabState(global, tabId).botCreationModal === modal;

  if ('error' in result) {
    if (result.errorMessage === 'BOT_CREATE_LIMIT_EXCEEDED') {
      const limit = selectCurrentLimit(global, 'botsCreate');
      const isPremium = selectIsCurrentUserPremium(global);
      actions.showNotification({
        title: { key: 'CreateBotLimitTitle' },
        message: isPremium ? {
          key: 'CreateBotLimitText', variables: { count: limit }, options: { pluralValue: limit },
        } : {
          key: 'CreateBotLimitTextPremium',
          variables: { limit, premiumLimit: selectPremiumLimit(global, 'botsCreate') },
          options: { withNodes: true, withMarkdown: true },
        },
        action: isPremium ? undefined : { action: 'openPremiumModal', payload: { tabId } },
        actionText: isPremium ? undefined : { key: 'PremiumMore' },
        tabId,
      });
      return;
    }

    if (result.errorMessage === 'USERNAME_OCCUPIED' && isSameModal) {
      global = updateTabState(global, { botCreationModal: { ...modal, occupiedUsername: username } }, tabId);
      setGlobal(global);
      return;
    }

    actions.showNotification({ message: result.messageKey, tabId });
    return;
  }

  global = updateUser(global, result.id, result);
  setGlobal(global);

  if (isSameModal) actions.closeBotCreationModal({ tabId });
  actions.openChat({ id: result.id, tabId });

  const lang = getTranslationFn();
  actions.showNotification({
    title: { key: 'CreateBotCreatedTitle', variables: { name: getUserFullName(lang, result) } },
    message: {
      key: 'CreateBotCreatedText',
      variables: { bot: getUserFullName(lang, manager) },
      options: { withNodes: true, withMarkdown: true },
    },
    tabId,
  });
});

addActionHandler('openBotInviteModal', async (global, actions, payload): Promise<void> => {
  const { tabId = getCurrentTabId() } = payload;

  if (selectIsCurrentUserFrozen(global)) {
    actions.openFrozenAccountModal({ tabId });
    return;
  }

  const bot = 'botId' in payload
    ? selectUser(global, payload.botId)
    : (await callApi('getChatByUsername', payload.username))?.user;

  if (!bot || !isUserBot(bot)) {
    actions.showNotification({ message: { key: 'NoUsernameFound' }, tabId });
    return;
  }

  if (!bot.canEditBot) {
    actions.showNotification({
      message: {
        key: 'BotInviteNotOwner',
        variables: { bot: getUserFullName(getTranslationFn(), bot) },
        options: { withNodes: true, withMarkdown: true },
      },
      tabId,
    });
    return;
  }

  global = getGlobal();
  if (selectTabState(global, tabId).botInviteModal) return;

  global = updateUser(global, bot.id, bot);
  global = updateTabState(global, { botInviteModal: { botId: bot.id } }, tabId);
  setGlobal(global);
});

addActionHandler('inviteUsersToBot', async (global, actions, payload): Promise<void> => {
  const { userIds, tabId = getCurrentTabId() } = payload;

  const modal = selectTabState(global, tabId).botInviteModal;
  const bot = modal && selectUser(global, modal.botId);
  const users = userIds.map((id) => selectUser(global, id)).filter(Boolean);
  if (!bot || !users.length || users.length !== userIds.length) return;

  actions.closeBotInviteModal({ tabId });

  const result = await callApi('inviteUsersToBot', { bot, users });
  if (!result) return;

  if (!('isInvited' in result)) {
    actions.showNotification({ message: result.messageKey, tabId });
    return;
  }

  const lang = getTranslationFn();
  const botName = getUserFullName(lang, bot);
  const userName = getUserFullName(lang, users[0]);
  const isSingleUser = users.length === 1;

  if (result.isInvited) {
    actions.showNotification({
      message: isSingleUser ? {
        key: 'BotInviteDone',
        variables: { user: userName, bot: botName },
        options: { withNodes: true, withMarkdown: true },
      } : { key: 'BotInviteSentMany' },
      avatarPeerId: isSingleUser ? users[0].id : undefined,
      tabId,
    });
    return;
  }

  if (result.errorMessage === 'BOT_INVITE_ALREADY_STARTED') {
    actions.showNotification({
      message: isSingleUser ? {
        key: 'BotInviteAlreadyStarted',
        variables: { user: userName, bot: botName },
        options: { withNodes: true, withMarkdown: true },
      } : {
        key: 'BotInviteAlreadyStartedMany',
        variables: { bot: botName },
        options: { withNodes: true, withMarkdown: true },
      },
      tabId,
    });
    return;
  }

  actions.showNotification({
    message: {
      key: 'BotInviteFailed',
      variables: { bot: botName },
      options: { withNodes: true, withMarkdown: true },
    },
    tabId,
  });
});
