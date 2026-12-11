import { Api as GramJs } from '../../../lib/gramjs';
import { FloodWaitError, RPCError } from '../../../lib/gramjs/errors';
import { generateRandomBigInt } from '../../../lib/gramjs/Helpers';

import type {
  ApiBotApp,
  ApiBotPreviewMedia,
  ApiChat,
  ApiInputMessageReplyInfo,
  ApiPeer,
  ApiThemeParameters,
  ApiUrlAuthResult,
  ApiUser,
} from '../../types';
import type { InlineBotRepairInfo } from '../localDb';

import { WEB_APP_PLATFORM } from '../../../config';
import { buildCollectionByKey } from '../../../util/iteratees';
import { getMtpEphemeralMessageId } from '../../../util/keys/messageKey';
import {
  buildApiAttachBot,
  buildApiBotInlineMediaResult,
  buildApiBotInlineResult,
  buildApiMessagesBotApp,
  buildBotSwitchPm,
  buildBotSwitchWebview,
} from '../apiBuilders/bots';
import { omitVirtualClassFields } from '../apiBuilders/helpers';
import { buildMessageMediaContent } from '../apiBuilders/messageContent';
import { buildApiUrlAuthResult } from '../apiBuilders/misc';
import { buildApiUser } from '../apiBuilders/users';
import {
  buildInputBotApp,
  buildInputPeer,
  buildInputReplyTo,
  buildInputThemeParams,
  buildInputUser,
  DEFAULT_PRIMITIVES,
} from '../gramjsBuilders';
import {
  addDocumentToLocalDb,
  addInlineBotRepairInfo,
  addPhotoToLocalDb,
  addUserToLocalDb,
  addWebDocumentToLocalDb,
} from '../helpers/localDb';
import {
  buildApiError, checkErrorType, deserializeBytes, wrapError,
} from '../helpers/misc';
import { sendApiUpdate } from '../updates/apiUpdateEmitter';
import { dispatchErrorUpdate, invokeRequest } from './client';
import { returnTonConnectOauthSession, takeTonConnectOauthSession } from './tonConnect';

const BOT_USERNAME_ERRORS = new Set(['USERNAME_OCCUPIED', 'USERNAME_INVALID', 'USERNAME_SUFFIX_MISSING']);

export async function answerCallbackButton({
  chatId, accessHash, messageId, data, isGame,
}: {
  chatId: string; accessHash?: string; messageId: number; data?: string; isGame?: boolean;
}) {
  const result = await invokeRequest(new GramJs.messages.GetBotCallbackAnswer({
    peer: buildInputPeer(chatId, accessHash),
    msgId: messageId,
    data: data ? deserializeBytes(data) : undefined,
    game: isGame || undefined,
  }));

  return result ? omitVirtualClassFields(result) : undefined;
}

export async function answerEphemeralCallbackButton({
  chat, messageId, data,
}: {
  chat: ApiChat; messageId: number; data?: string;
}) {
  const result = await invokeRequest(new GramJs.ephemeral.GetCallbackAnswer({
    peer: buildInputPeer(chat.id, chat.accessHash),
    id: getMtpEphemeralMessageId(messageId),
    data: data ? deserializeBytes(data) : undefined,
  }));

  return result ? omitVirtualClassFields(result) : undefined;
}

export async function fetchInlineBotResults({
  bot, chat, query, offset = DEFAULT_PRIMITIVES.STRING,
}: {
  bot: ApiUser; chat: ApiChat; query: string; offset?: string;
}) {
  const result = await invokeRequest(new GramJs.messages.GetInlineBotResults({
    bot: buildInputUser(bot.id, bot.accessHash),
    peer: buildInputPeer(chat.id, chat.accessHash),
    query,
    offset,
  }));

  if (!result) {
    return undefined;
  }

  return {
    isGallery: Boolean(result.gallery),
    help: bot.botPlaceholder,
    nextOffset: getInlineBotResultsNextOffset(bot.usernames![0].username, result.nextOffset),
    switchPm: buildBotSwitchPm(result.switchPm),
    switchWebview: buildBotSwitchWebview(result.switchWebview),
    results: processInlineBotResult(String(result.queryId), result.results, {
      type: 'inlineBot',
      botId: bot.id,
      peerId: chat.id,
      query,
      offset,
    }),
    cacheTime: result.cacheTime,
  };
}

export async function sendInlineBotResult({
  chat, replyInfo, resultId, queryId, sendAs, isSilent, scheduleDate, allowPaidStars,
}: {
  chat: ApiChat;
  replyInfo?: ApiInputMessageReplyInfo;
  resultId: string;
  queryId: string;
  sendAs?: ApiPeer;
  isSilent?: boolean;
  scheduleDate?: number;
  allowPaidStars?: number;
}) {
  const randomId = generateRandomBigInt();
  const request = new GramJs.messages.SendInlineBotResult({
    clearDraft: true,
    randomId,
    queryId: BigInt(queryId),
    peer: buildInputPeer(chat.id, chat.accessHash),
    id: resultId,
    scheduleDate,
    replyTo: replyInfo && buildInputReplyTo(replyInfo),
    ...(isSilent && { silent: true }),
    ...(sendAs && { sendAs: buildInputPeer(sendAs.id, sendAs.accessHash) }),
    ...(allowPaidStars && { allowPaidStars: BigInt(allowPaidStars) }),
  });

  try {
    await invokeRequest(request, { shouldThrow: true });
    return { isSent: true };
  } catch (err) {
    dispatchErrorUpdate(err as Error, request);
    return { isSent: false, error: buildApiError(err as Error).message };
  }
}

export async function startBot({
  bot, peer = bot, startParam,
}: {
  bot: ApiUser;
  peer?: ApiPeer;
  startParam?: string;
}) {
  const randomId = generateRandomBigInt();

  return invokeRequest(new GramJs.messages.StartBot({
    bot: buildInputUser(bot.id, bot.accessHash),
    peer: buildInputPeer(peer.id, peer.accessHash),
    randomId,
    startParam: startParam ?? DEFAULT_PRIMITIVES.STRING,
  }), {
    shouldReturnTrue: true,
  });
}

export function sendBotRequestedPeer({
  chat, messageId, buttonId, requestedPeers,
}: {
  chat: ApiChat;
  messageId: number;
  buttonId: number;
  requestedPeers: ApiPeer[];
}) {
  return invokeRequest(new GramJs.messages.SendBotRequestedPeer({
    peer: buildInputPeer(chat.id, chat.accessHash),
    msgId: messageId,
    buttonId,
    requestedPeers: requestedPeers.map((requestedPeer) => (
      buildInputPeer(requestedPeer.id, requestedPeer.accessHash)
    )),
  }), {
    shouldReturnTrue: true,
  });
}

export async function requestWebView({
  isSilent,
  peer,
  bot,
  url,
  startParam,
  replyInfo,
  theme,
  sendAs,
  isFromBotMenu,
  isFullscreen,
}: {
  isSilent?: boolean;
  peer: ApiPeer;
  bot: ApiUser;
  url?: string;
  startParam?: string;
  replyInfo?: ApiInputMessageReplyInfo;
  theme?: ApiThemeParameters;
  sendAs?: ApiPeer;
  isFromBotMenu?: boolean;
  isFullscreen?: boolean;
}) {
  const result = await invokeRequest(new GramJs.messages.RequestWebView({
    silent: isSilent || undefined,
    peer: buildInputPeer(peer.id, peer.accessHash),
    bot: buildInputUser(bot.id, bot.accessHash),
    url,
    startParam,
    themeParams: theme ? buildInputThemeParams(theme) : undefined,
    fromBotMenu: isFromBotMenu || undefined,
    platform: WEB_APP_PLATFORM,
    replyTo: replyInfo && buildInputReplyTo(replyInfo),
    fullscreen: isFullscreen ? true : undefined,
    ...(sendAs && { sendAs: buildInputPeer(sendAs.id, sendAs.accessHash) }),
  }));

  if (result instanceof GramJs.WebViewResultUrl) {
    return {
      url: result.url,
      queryId: result.queryId?.toString(),
      isFullScreen: Boolean(result.fullscreen),
      isSameOrigin: result.sameOrigin,
    };
  }

  return undefined;
}

export async function requestMainWebView({
  peer,
  bot,
  startParam,
  mode,
  theme,
}: {
  peer: ApiPeer;
  bot: ApiUser;
  startParam?: string;
  mode?: string;
  theme?: ApiThemeParameters;
}) {
  const result = await invokeRequest(new GramJs.messages.RequestMainWebView({
    peer: buildInputPeer(peer.id, peer.accessHash),
    bot: buildInputUser(bot.id, bot.accessHash),
    startParam,
    fullscreen: mode === 'fullscreen' || undefined,
    themeParams: theme ? buildInputThemeParams(theme) : undefined,
    platform: WEB_APP_PLATFORM,
  }));

  if (!(result instanceof GramJs.WebViewResultUrl)) {
    return undefined;
  }

  return {
    url: result.url,
    queryId: result.queryId?.toString(),
    isFullscreen: Boolean(result.fullscreen),
    isSameOrigin: result.sameOrigin,
  };
}

export async function requestSimpleWebView({
  bot,
  url,
  theme,
  startParam,
  isFromSwitchWebView,
  isFromSideMenu,
}: {
  bot: ApiUser;
  url?: string;
  theme?: ApiThemeParameters;
  startParam?: string;
  isFromSwitchWebView?: boolean;
  isFromSideMenu?: boolean;
}) {
  const result = await invokeRequest(new GramJs.messages.RequestSimpleWebView({
    url,
    bot: buildInputUser(bot.id, bot.accessHash),
    themeParams: theme ? buildInputThemeParams(theme) : undefined,
    platform: WEB_APP_PLATFORM,
    startParam,
    fromSwitchWebview: isFromSwitchWebView || undefined,
    fromSideMenu: isFromSideMenu || undefined,
  }));

  if (!(result instanceof GramJs.WebViewResultUrl)) {
    return undefined;
  }

  return {
    url: result.url,
    isSameOrigin: result.sameOrigin,
  };
}

export async function fetchBotApp({
  bot,
  appName,
}: {
  bot: ApiUser;
  appName: string;
}) {
  const result = await invokeRequest(new GramJs.messages.GetBotApp({
    app: new GramJs.InputBotAppShortName({
      botId: buildInputUser(bot.id, bot.accessHash),
      shortName: appName,
    }),
    hash: DEFAULT_PRIMITIVES.BIGINT,
  }));

  if (!result || result instanceof GramJs.BotAppNotModified) {
    return undefined;
  }

  return buildApiMessagesBotApp(result);
}

export async function requestAppWebView({
  peer,
  app,
  startParam,
  mode,
  theme,
  isWriteAllowed,
}: {
  peer: ApiPeer;
  app: ApiBotApp;
  startParam?: string;
  mode?: string;
  theme?: ApiThemeParameters;
  isWriteAllowed?: boolean;
}) {
  const result = await invokeRequest(new GramJs.messages.RequestAppWebView({
    peer: buildInputPeer(peer.id, peer.accessHash),
    app: buildInputBotApp(app),
    startParam,
    themeParams: theme ? buildInputThemeParams(theme) : undefined,
    platform: WEB_APP_PLATFORM,
    writeAllowed: isWriteAllowed || undefined,
    fullscreen: mode === 'fullscreen' || undefined,
  }));

  if (!(result instanceof GramJs.WebViewResultUrl)) {
    return undefined;
  }

  return {
    url: result.url,
    isFullscreen: Boolean(result.fullscreen),
    isSameOrigin: result.sameOrigin,
  };
}

export function prolongWebView({
  isSilent,
  peer,
  bot,
  queryId,
  replyInfo,
  sendAs,
}: {
  isSilent?: boolean;
  peer: ApiPeer;
  bot: ApiUser;
  queryId: string;
  replyInfo?: ApiInputMessageReplyInfo;
  sendAs?: ApiPeer;
}) {
  return invokeRequest(new GramJs.messages.ProlongWebView({
    silent: isSilent || undefined,
    peer: buildInputPeer(peer.id, peer.accessHash),
    bot: buildInputUser(bot.id, bot.accessHash),
    queryId: BigInt(queryId),
    replyTo: replyInfo && buildInputReplyTo(replyInfo),
    ...(sendAs && { sendAs: buildInputPeer(sendAs.id, sendAs.accessHash) }),
  }));
}

export async function sendWebViewData({
  bot, buttonText, data,
}: {
  bot: ApiUser;
  buttonText: string;
  data: string;
}) {
  const randomId = generateRandomBigInt();
  await invokeRequest(new GramJs.messages.SendWebViewData({
    bot: buildInputUser(bot.id, bot.accessHash),
    buttonText,
    data,
    randomId,
  }));
}

export async function loadAttachBots({
  hash,
}: {
  hash?: string;
}) {
  const result = await invokeRequest(new GramJs.messages.GetAttachMenuBots({
    hash: hash ? BigInt(hash) : DEFAULT_PRIMITIVES.BIGINT,
  }));

  if (result instanceof GramJs.AttachMenuBots) {
    return {
      hash: result.hash.toString(),
      bots: buildCollectionByKey(result.bots.map(buildApiAttachBot), 'id'),
    };
  }
  return undefined;
}

export async function loadAttachBot({
  bot,
}: {
  bot: ApiUser;
}) {
  const result = await invokeRequest(new GramJs.messages.GetAttachMenuBot({
    bot: buildInputUser(bot.id, bot.accessHash),
  }));

  if (result instanceof GramJs.AttachMenuBotsBot) {
    return {
      bot: buildApiAttachBot(result.bot),
    };
  }
  return undefined;
}

export function toggleAttachBot({
  bot,
  isWriteAllowed,
  isEnabled,
}: {
  bot: ApiUser;
  isWriteAllowed?: boolean;
  isEnabled: boolean;
}) {
  return invokeRequest(new GramJs.messages.ToggleBotInAttachMenu({
    bot: buildInputUser(bot.id, bot.accessHash),
    writeAllowed: isWriteAllowed || undefined,
    enabled: isEnabled,
  }));
}

export async function requestBotUrlAuth({
  chat, buttonId, messageId,
}: {
  chat: ApiChat;
  buttonId: number;
  messageId: number;
}) {
  return invokeUrlAuthRequest(new GramJs.messages.RequestUrlAuth({
    peer: buildInputPeer(chat.id, chat.accessHash),
    buttonId,
    msgId: messageId,
  }));
}

export async function acceptBotUrlAuth({
  chat,
  messageId,
  buttonId,
  isWriteAllowed,
  wasPhoneShared,
  matchCode,
  walletSessionId,
}: {
  chat: ApiChat;
  messageId: number;
  buttonId: number;
  isWriteAllowed?: boolean;
  wasPhoneShared?: boolean;
  matchCode?: string;
  walletSessionId?: string;
}) {
  return acceptUrlAuth(walletSessionId, (tonconnectSession) => new GramJs.messages.AcceptUrlAuth({
    peer: buildInputPeer(chat.id, chat.accessHash),
    msgId: messageId,
    buttonId,
    writeAllowed: isWriteAllowed || undefined,
    sharePhoneNumber: wasPhoneShared || undefined,
    matchCode: matchCode || undefined,
    tonconnectSession,
  }));
}

export async function requestLinkUrlAuth({ url }: { url: string }) {
  return invokeUrlAuthRequest(new GramJs.messages.RequestUrlAuth({
    url,
  }));
}

export async function acceptLinkUrlAuth({
  url, isWriteAllowed, wasPhoneShared, matchCode, walletSessionId,
}: {
  url: string;
  isWriteAllowed?: boolean;
  wasPhoneShared?: boolean;
  matchCode?: string;
  walletSessionId?: string;
}) {
  return acceptUrlAuth(walletSessionId, (tonconnectSession) => new GramJs.messages.AcceptUrlAuth({
    url,
    writeAllowed: isWriteAllowed || undefined,
    sharePhoneNumber: wasPhoneShared || undefined,
    matchCode: matchCode || undefined,
    tonconnectSession,
  }));
}

// Without the prepared connection the login is not sent: the site would get the login but not the wallet
async function acceptUrlAuth(
  walletSessionId: string | undefined,
  buildRequest: (tonconnectSession?: GramJs.InputTonConnectOauthSession) => GramJs.messages.AcceptUrlAuth,
): Promise<ApiUrlAuthResult | undefined> {
  let tonconnectSession = walletSessionId ? takeTonConnectOauthSession(walletSessionId) : undefined;

  if (walletSessionId && !tonconnectSession) {
    return { type: 'expired' };
  }

  try {
    return await invokeUrlAuthRequest(buildRequest(tonconnectSession));
  } catch (err) {
    // An error from the server means the request was processed and the prepared session is spent. A network error
    // leaves the request unsent or unanswered, so the session goes back and Login can be pressed again.
    if (tonconnectSession && !(err instanceof RPCError)) {
      returnTonConnectOauthSession(walletSessionId!, tonconnectSession);
      tonconnectSession = undefined;
    }

    throw err;
  } finally {
    tonconnectSession?.challengeAnswer.fill(0);
  }
}

export async function checkUrlAuthMatchCode({ url, matchCode }: { url: string; matchCode: string }) {
  try {
    const result = await invokeRequest(new GramJs.messages.CheckUrlAuthMatchCode({
      url,
      matchCode,
    }), {
      shouldThrow: true,
    });
    if (!result) return { type: 'unmatched' };

    return { type: 'matched' };
  } catch (err) {
    if (err instanceof RPCError && err.errorMessage === 'URL_EXPIRED') {
      return { type: 'expired' };
    }
    throw err;
  }
}

export async function declineUrlAuth({ url }: { url: string }) {
  return invokeRequest(new GramJs.messages.DeclineUrlAuth({ url }), {
    shouldReturnTrue: true,
  });
}

export function fetchBotCanSendMessage({ bot }: { bot: ApiUser }) {
  return invokeRequest(new GramJs.bots.CanSendMessage({
    bot: buildInputUser(bot.id, bot.accessHash),
  }));
}

export function allowBotSendMessages({ bot }: { bot: ApiUser }) {
  return invokeRequest(new GramJs.bots.AllowSendMessage({
    bot: buildInputUser(bot.id, bot.accessHash),
  }), {
    shouldReturnTrue: true,
  });
}

export async function invokeWebViewCustomMethod({
  bot,
  customMethod,
  parameters,
}: {
  bot: ApiUser;
  customMethod: string;
  parameters: string;
}): Promise<{
  result: object;
} | {
  error: string;
}> {
  try {
    const result = await invokeRequest(new GramJs.bots.InvokeWebViewCustomMethod({
      bot: buildInputUser(bot.id, bot.accessHash),
      params: new GramJs.DataJSON({
        data: parameters,
      }),
      customMethod,
    }), {
      shouldThrow: true,
    });

    return {
      result: JSON.parse(result!.data),
    };
  } catch (e) {
    const error = e as Error;
    return {
      error: error.message,
    };
  }
}

export async function fetchPreviewMedias({ bot }: { bot: ApiUser }) {
  const result = await invokeRequest(new GramJs.bots.GetPreviewMedias({
    bot: buildInputUser(bot.id, bot.accessHash),
  }));

  if (!result) return undefined;

  const previews: ApiBotPreviewMedia[] = result.map((preview) => {
    return {
      content: buildMessageMediaContent(preview.media)!,
      date: preview.date,
    };
  });
  return previews;
}

export function checkBotDownloadFileParams({
  bot,
  fileName,
  url,
}: {
  bot: ApiUser;
  fileName: string;
  url: string;
}) {
  return invokeRequest(new GramJs.bots.CheckDownloadFileParams({
    bot: buildInputUser(bot.id, bot.accessHash),
    fileName,
    url,
  }), {
    shouldReturnTrue: true,
  });
}

export function toggleUserEmojiStatusPermission({ bot, isEnabled }: { bot: ApiUser; isEnabled: boolean }) {
  return invokeRequest(new GramJs.bots.ToggleUserEmojiStatusPermission({
    bot: buildInputUser(bot.id, bot.accessHash),
    enabled: isEnabled,
  }), {
    shouldReturnTrue: true,
  });
}

function processInlineBotResult(
  queryId: string, results: GramJs.TypeBotInlineResult[], repairInfo: InlineBotRepairInfo,
) {
  return results.map((result) => {
    if (result instanceof GramJs.BotInlineMediaResult) {
      if (result.document instanceof GramJs.Document) {
        addDocumentToLocalDb(addInlineBotRepairInfo(result.document, repairInfo));
      }

      if (result.photo instanceof GramJs.Photo) {
        addPhotoToLocalDb(result.photo);
      }

      return buildApiBotInlineMediaResult(result, queryId);
    }

    if (result.thumb) {
      addWebDocumentToLocalDb(result.thumb);
    }

    return buildApiBotInlineResult(result, queryId);
  });
}

function getInlineBotResultsNextOffset(username: string, nextOffset?: string) {
  return username === 'gif' && nextOffset === '0' ? '' : nextOffset;
}

export function setBotInfo({
  bot,
  langCode,
  name,
  about,
  description,
}: {
  bot: ApiUser;
  langCode: string;
  name?: string;
  about?: string;
  description?: string;
}) {
  return invokeRequest(new GramJs.bots.SetBotInfo({
    bot: buildInputUser(bot.id, bot.accessHash),
    langCode,
    name,
    about,
    description,
  }), {
    shouldReturnTrue: true,
  });
}

export async function fetchPopularAppBots({
  offset = DEFAULT_PRIMITIVES.STRING, limit,
}: {
  offset?: string;
  limit?: number;
}) {
  const result = await invokeRequest(new GramJs.bots.GetPopularAppBots({
    offset,
    limit: limit ?? DEFAULT_PRIMITIVES.INT,
  }));

  if (!result) {
    return undefined;
  }

  const users = result.users.map(buildApiUser).filter(Boolean);
  const peerIds = users.map(({ id }) => id);

  return {
    peerIds,
    nextOffset: result.nextOffset,
  };
}

export async function fetchBotsRecommendations({ user }: { user: ApiChat }) {
  if (!user) return undefined;
  const inputUser = buildInputUser(user.id, user.accessHash);
  const result = await invokeRequest(new GramJs.bots.GetBotRecommendations({
    bot: inputUser,
  }));
  if (!result) {
    return undefined;
  }

  const similarBots = result?.users.map(buildApiUser).filter(Boolean);

  return {
    similarBots,
    count: result instanceof GramJs.users.UsersSlice ? result.count : similarBots.length,
  };
}

export async function checkBotUsername({ username }: { username: string }) {
  try {
    const result = await invokeRequest(new GramJs.bots.CheckUsername({ username }), {
      shouldThrow: true,
    });

    return { result, error: undefined };
  } catch (err: unknown) {
    if (err instanceof RPCError && BOT_USERNAME_ERRORS.has(err.errorMessage)) {
      return { result: false, error: err.errorMessage };
    }

    throw err;
  }
}

export async function createBot({
  manager, name, username, isViaDeepLink,
}: {
  manager: ApiUser;
  name: string;
  username: string;
  isViaDeepLink?: true;
}) {
  try {
    const result = await invokeRequest(new GramJs.bots.CreateBot({
      managerId: buildInputUser(manager.id, manager.accessHash),
      name,
      username,
      viaDeeplink: isViaDeepLink,
    }), {
      shouldThrow: true,
    });

    if (!(result instanceof GramJs.User)) return undefined;

    addUserToLocalDb(result);

    return buildApiUser(result);
  } catch (err) {
    if (!checkErrorType(err)) return undefined;
    return wrapError(err);
  }
}

export async function inviteUsersToBot({
  bot, users,
}: {
  bot: ApiUser;
  users: ApiUser[];
}) {
  try {
    const result = await invokeRequest(new GramJs.messages.InviteUsersToBot({
      bot: buildInputUser(bot.id, bot.accessHash),
      users: users.map((user) => buildInputUser(user.id, user.accessHash)),
    }), {
      shouldThrow: true,
    });
    if (result === undefined) return undefined;

    return { isInvited: result };
  } catch (err) {
    if (err instanceof RPCError && !(err instanceof FloodWaitError)) {
      return { isInvited: false, errorMessage: err.errorMessage };
    }
    if (!checkErrorType(err)) return undefined;
    return wrapError(err);
  }
}

async function invokeUrlAuthRequest(
  request: GramJs.messages.RequestUrlAuth | GramJs.messages.AcceptUrlAuth,
): Promise<ApiUrlAuthResult | undefined> {
  try {
    const result = await invokeRequest(request, { shouldThrow: true });
    if (!result) return undefined;

    const authResult = buildApiUrlAuthResult(result);
    if (authResult?.type === 'request') {
      sendApiUpdate({
        '@type': 'updateUser',
        id: authResult.bot.id,
        user: authResult.bot,
      });
    }
    return authResult;
  } catch (err) {
    if (err instanceof RPCError && err.errorMessage === 'URL_EXPIRED') {
      return { type: 'expired' };
    }
    throw err;
  }
}

export type BotWidgetQueryAnswer = { result?: string; error?: 'TIMEOUT' | 'RATE_LIMITED' | 'FAILED' };

// Without `messageId`, a query of the bot's profile widget (widget-sandbox sdk-v1 §2.19)
export function fetchBotWidgetQueryAnswer({
  chat, messageId, data, withWallet,
}: {
  chat: ApiChat;
  messageId?: number;
  data: string;
  // The server attaches the wallet card of the user's profile, creating the wallet if there is none
  withWallet?: boolean;
}): Promise<BotWidgetQueryAnswer> {
  return invokeBotWidgetQuery({
    chat, messageId, data, queryType: new GramJs.WidgetQueryTypeData({ withWallet: withWallet || undefined }),
  });
}

// The client's own deadline, as in tdesktop: a flood wait GramJS sleeps out would otherwise hold the widget for minutes
const WIDGET_QUERY_TIMEOUT = 30000;

export async function invokeBotWidgetQuery({
  chat, messageId, data, queryType,
}: {
  chat: ApiChat;
  messageId?: number;
  data: string;
  queryType: GramJs.TypeWidgetQueryType;
}): Promise<BotWidgetQueryAnswer> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const bytes = new TextEncoder().encode(data);

  try {
    const answer = await Promise.race([
      invokeRequest(messageId === undefined
        ? new GramJs.bots.GetProfileWidgetQueryAnswer({
          bot: buildInputUser(chat.id, chat.accessHash),
          queryType,
          data: bytes,
        })
        : new GramJs.messages.GetBotWidgetQueryAnswer({
          peer: buildInputPeer(chat.id, chat.accessHash),
          msgId: messageId,
          queryType,
          data: bytes,
        }), {
        shouldThrow: true,
      }),
      new Promise<'timeout'>((resolve) => {
        timeout = setTimeout(() => resolve('timeout'), WIDGET_QUERY_TIMEOUT);
      }),
    ]);
    if (answer === 'timeout') return { error: 'TIMEOUT' };

    return { result: answer?.result };
  } catch (err) {
    if (err instanceof FloodWaitError) return { error: 'RATE_LIMITED' };
    if (err instanceof RPCError && err.errorMessage === 'WIDGET_RESPONSE_TIMEOUT') return { error: 'TIMEOUT' };
    return { error: 'FAILED' };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchWidgetPublicData({ chat, messageId, hash }: {
  chat: ApiChat;
  messageId: number;
  hash?: string;
}) {
  const result = await invokeRequest(new GramJs.messages.GetWidgetPublicData({
    peer: buildInputPeer(chat.id, chat.accessHash),
    msgId: messageId,
    hash: BigInt(hash || 0),
  }));

  return result && buildWidgetPublicData(result);
}

export async function fetchBotProfileWidgetPublicData({ bot, hash }: {
  bot: ApiUser;
  hash?: string;
}) {
  const result = await invokeRequest(new GramJs.bots.GetProfileWidgetPublicData({
    bot: buildInputUser(bot.id, bot.accessHash),
    hash: BigInt(hash || 0),
  }));

  return result && buildWidgetPublicData(result);
}

function buildWidgetPublicData(result: GramJs.messages.TypeWidgetPublicData) {
  return {
    period: result.period,
    data: result instanceof GramJs.messages.WidgetPublicData ? result.data : undefined,
    hash: result instanceof GramJs.messages.WidgetPublicData ? result.hash.toString() : undefined,
  };
}
