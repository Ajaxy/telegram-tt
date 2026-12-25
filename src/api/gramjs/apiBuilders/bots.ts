import { Api as GramJs } from '../../../lib/gramjs';

import type {
  ApiAttachBot,
  ApiAttachBotIcon,
  ApiAttachMenuPeerType,
  ApiBotApp,
  ApiBotAppSettings,
  ApiBotCommand,
  ApiBotInfo,
  ApiBotInlineMediaResult,
  ApiBotInlineResult,
  ApiBotInlineSwitchPm,
  ApiBotInlineSwitchWebview,
  ApiBotMenuButton,
  ApiInlineQueryPeerType,
  ApiInlineResultType,
  ApiJoinChatBotResult,
  ApiKeyboardButton,
  ApiKeyboardButtonStyle,
  ApiMessagesBotApp,
  ApiReplyKeyboard,
  MediaContainer,
  MediaContent,
} from '../../types';

import int2hex from '../../../util/int2hex';
import { pick } from '../../../util/iteratees';
import { toJSNumber } from '../../../util/numbers';
import { addDocumentToLocalDb } from '../helpers/localDb';
import { buildApiInlineButtonAction, buildApiReplyButtonAction } from './buttons';
import { buildApiMessageEntity, buildApiPhoto } from './common';
import {
  buildApiDocument,
  buildApiRichMessage,
  buildApiWebDocument,
  buildApiWidget,
  buildAudioFromDocument,
  buildMessageMediaContent,
  buildVideoFromDocument,
} from './messageContent';
import { buildSvgPath } from './pathBytesToSvg';
import { buildApiPeerId } from './peers';
import { buildStickerFromDocument } from './symbols';

export function buildReplyButtons(
  replyMarkup: GramJs.TypeReplyMarkup | undefined,
): ApiReplyKeyboard | undefined {
  if (replyMarkup instanceof GramJs.ReplyKeyboardForceReply) {
    return {
      shouldForceReply: true,
      keyboardPlaceholder: replyMarkup.placeholder,
      isKeyboardSelective: replyMarkup.selective,
    };
  }

  if (!(replyMarkup instanceof GramJs.ReplyKeyboardMarkup || replyMarkup instanceof GramJs.ReplyInlineMarkup)) {
    return undefined;
  }

  const markup = replyMarkup.rows.map(({ buttons }) => {
    return buttons.map((button) => buildReplyButton(button));
  });

  const hasButtons = markup.some((row) => row.length);
  if (!hasButtons && !replyMarkup.forceReply) return undefined;

  return {
    [replyMarkup instanceof GramJs.ReplyKeyboardMarkup ? 'keyboardButtons' : 'inlineButtons']:
      hasButtons ? markup : undefined,
    shouldForceReply: replyMarkup.forceReply,
    keyboardPlaceholder: replyMarkup instanceof GramJs.ReplyKeyboardMarkup ? replyMarkup.placeholder : undefined,
    isKeyboardSingleUse: replyMarkup instanceof GramJs.ReplyKeyboardMarkup ? replyMarkup.singleUse : undefined,
    isKeyboardSelective: replyMarkup instanceof GramJs.ReplyKeyboardMarkup ? replyMarkup.selective : undefined,
    isKeyboardFullHeight: replyMarkup instanceof GramJs.ReplyKeyboardMarkup && !replyMarkup.resize ? true : undefined,
  };
}

function buildReplyButton(
  button: GramJs.KeyboardButton | GramJs.KeyboardInlineButton,
): ApiKeyboardButton {
  return {
    text: button.text,
    style: button.style && buildApiKeyboardButtonStyle(button.style),
    action: button instanceof GramJs.KeyboardInlineButton
      ? buildApiInlineButtonAction(button.type) : buildApiReplyButtonAction(button.type),
  };
}

export function buildApiKeyboardButtonStyle(
  style: GramJs.TypeKeyboardButtonStyle,
): ApiKeyboardButtonStyle | undefined {
  const { bgPrimary, bgDanger, bgSuccess, icon } = style;

  return {
    type: bgPrimary ? 'primary' : bgDanger ? 'destructive' : bgSuccess ? 'success' : undefined,
    iconId: icon?.toString(),
  };
}

function buildBotInlineMessage(
  result: GramJs.TypeBotInlineResult,
): MediaContainer & { replyMarkup?: ApiReplyKeyboard } {
  const { sendMessage } = result;
  let content: MediaContent = {};

  if (sendMessage instanceof GramJs.BotInlineMessageText) {
    content.text = {
      text: sendMessage.message,
      entities: sendMessage.entities?.map(buildApiMessageEntity),
    };
  } else if (sendMessage instanceof GramJs.BotInlineMessageMediaAuto) {
    const media = buildInlineResultMedia(result);
    // Without its media the caption alone would misrepresent the message, so the content stays empty (unsupported)
    if (media) {
      content = {
        ...media,
        text: sendMessage.message ? {
          text: sendMessage.message,
          entities: sendMessage.entities?.map(buildApiMessageEntity),
        } : undefined,
      };
    }
  } else if (sendMessage instanceof GramJs.BotInlineMessageMediaWebPage) {
    if (sendMessage.message) {
      content.text = {
        text: sendMessage.message,
        entities: sendMessage.entities?.map(buildApiMessageEntity),
      };
    }
  } else if (sendMessage instanceof GramJs.BotInlineMessageMediaGeo) {
    const { geo, period, heading } = sendMessage;
    content = {
      ...buildMessageMediaContent(period
        ? new GramJs.MessageMediaGeoLive({ geo, period, heading })
        : new GramJs.MessageMediaGeo({ geo })),
    };
  } else if (sendMessage instanceof GramJs.BotInlineMessageMediaVenue) {
    content = {
      ...buildMessageMediaContent(new GramJs.MessageMediaVenue(
        pick(sendMessage, ['geo', 'title', 'address', 'provider', 'venueId', 'venueType']),
      )),
    };
  } else if (sendMessage instanceof GramJs.BotInlineMessageMediaContact) {
    content.contact = {
      mediaType: 'contact',
      phoneNumber: sendMessage.phoneNumber,
      firstName: sendMessage.firstName,
      lastName: sendMessage.lastName,
      userId: '0',
    };
  } else if (sendMessage instanceof GramJs.BotInlineMessageMediaInvoice) {
    content.invoice = {
      mediaType: 'invoice',
      isTest: sendMessage.test,
      title: sendMessage.title,
      description: sendMessage.description,
      photo: buildApiWebDocument(sendMessage.photo),
      currency: sendMessage.currency,
      amount: toJSNumber(sendMessage.totalAmount),
    };
  } else if (sendMessage instanceof GramJs.BotInlineMessageRichMessage) {
    content.richMessage = buildApiRichMessage(sendMessage.richMessage);
  } else if (sendMessage instanceof GramJs.BotInlineMessageWidget) {
    content.widget = buildApiWidget(sendMessage);
    if (sendMessage.message) {
      content.text = {
        text: sendMessage.message,
        entities: sendMessage.entities?.map(buildApiMessageEntity),
      };
    }
  }

  return {
    content,
    replyMarkup: buildReplyButtons(sendMessage.replyMarkup) || undefined,
  };
}

function buildInlineResultMedia(result: GramJs.TypeBotInlineResult): MediaContent | undefined {
  const { type, title, description } = result;
  const { photo, document } = result instanceof GramJs.BotInlineMediaResult ? result : {};

  // `type` is set by the bot, while a real game always has a photo
  if (type === 'game' && photo instanceof GramJs.Photo) {
    return {
      game: {
        mediaType: 'game',
        id: '0',
        accessHash: '0',
        shortName: '',
        title: title || '',
        description: description || '',
        photo: buildApiPhoto(photo),
        document: document && buildApiDocument(document),
      },
    };
  }

  if (document instanceof GramJs.Document) {
    return buildMessageMediaContent(new GramJs.MessageMediaDocument({ document }));
  }
  if (photo) return buildMessageMediaContent(new GramJs.MessageMediaPhoto({ photo }));

  const webDocument = result instanceof GramJs.BotInlineResult ? buildApiWebDocument(result.content) : undefined;
  if (!webDocument) return undefined;

  if (type !== 'file' && webDocument.mimeType.startsWith('image/')) {
    return {
      photo: {
        mediaType: 'photo',
        id: webDocument.url,
        date: 0,
        sizes: webDocument.dimensions ? [{ type: 'x', ...webDocument.dimensions }] : [],
        webDocument,
      },
    };
  }

  // Shortcut: other web documents are shown as files, draw them by type once their players can load web documents
  return {
    document: {
      mediaType: 'document',
      fileName: title || webDocument.url,
      size: webDocument.size,
      mimeType: webDocument.mimeType,
    },
  };
}

export function buildApiBotInlineResult(result: GramJs.BotInlineResult, queryId: string): ApiBotInlineResult {
  const {
    id, type, title, description, url, thumb, content,
  } = result;

  return {
    id,
    queryId,
    type: type as ApiInlineResultType,
    sendMessage: buildBotInlineMessage(result),
    title,
    description,
    url,
    content: buildApiWebDocument(content),
    webThumbnail: buildApiWebDocument(thumb),
  };
}

export function buildApiBotInlineMediaResult(
  result: GramJs.BotInlineMediaResult, queryId: string,
): ApiBotInlineMediaResult {
  const {
    id, type, title, description, photo, document,
  } = result;

  return {
    id,
    queryId,
    type: type as ApiInlineResultType,
    title,
    description,
    ...(type === 'sticker' && document instanceof GramJs.Document && { sticker: buildStickerFromDocument(document) }),
    ...(photo instanceof GramJs.Photo && { photo: buildApiPhoto(photo) }),
    ...(type === 'gif' && document instanceof GramJs.Document && { gif: buildVideoFromDocument(document) }),
    ...(type === 'file' && document instanceof GramJs.Document && { document: buildApiDocument(document) }),
    ...(type === 'audio' && document instanceof GramJs.Document && { audio: buildAudioFromDocument(document) }),
    ...(type === 'video' && document instanceof GramJs.Document && { video: buildVideoFromDocument(document) }),
    sendMessage: buildBotInlineMessage(result),
  };
}

export function buildBotSwitchPm(switchPm?: GramJs.InlineBotSwitchPM) {
  return switchPm ? pick(switchPm, ['text', 'startParam']) as ApiBotInlineSwitchPm : undefined;
}

export function buildBotSwitchWebview(switchWebview?: GramJs.InlineBotWebView) {
  return switchWebview ? pick(switchWebview, ['text', 'url']) as ApiBotInlineSwitchWebview : undefined;
}

export function buildApiAttachBot(bot: GramJs.AttachMenuBot): ApiAttachBot {
  return {
    id: bot.botId.toString(),
    shouldRequestWriteAccess: bot.requestWriteAccess,
    shortName: bot.shortName,
    isForAttachMenu: bot.showInAttachMenu!,
    isForSideMenu: bot.showInSideMenu,
    attachMenuPeerTypes: bot.peerTypes && buildApiAttachMenuPeerType(bot.peerTypes),
    icons: bot.icons.map(buildApiAttachMenuIcon).filter(Boolean),
    isInactive: bot.inactive,
    isDisclaimerNeeded: bot.sideMenuDisclaimerNeeded,
  };
}

function buildApiAttachMenuPeerType(peerTypes: GramJs.TypeAttachMenuPeerType[]): ApiAttachMenuPeerType[] {
  return peerTypes.flatMap((peerType) => {
    if (peerType instanceof GramJs.AttachMenuPeerTypeBotPM) return ['bots'];
    if (peerType instanceof GramJs.AttachMenuPeerTypePM) return ['users'];
    if (peerType instanceof GramJs.AttachMenuPeerTypeChat) return ['chats', 'groups'];
    if (peerType instanceof GramJs.AttachMenuPeerTypeBroadcast) return ['channels'];
    if (peerType instanceof GramJs.AttachMenuPeerTypeSameBotPM) return ['self'];
    return [];
  });
}

function buildApiAttachMenuIcon(icon: GramJs.AttachMenuBotIcon): ApiAttachBotIcon | undefined {
  if (!(icon.icon instanceof GramJs.Document)) return undefined;

  const document = buildApiDocument(icon.icon);

  if (!document) return undefined;

  addDocumentToLocalDb(icon.icon);

  return {
    name: icon.name,
    document,
  };
}

export function buildApiBotInfo(botInfo: GramJs.BotInfo, chatId: string): ApiBotInfo {
  const {
    description, descriptionPhoto, descriptionDocument, userId, commands, menuButton, privacyPolicyUrl,
    hasPreviewMedias, appSettings,
  } = botInfo;

  const botId = userId && buildApiPeerId(userId, 'user');
  const photo = descriptionPhoto instanceof GramJs.Photo ? buildApiPhoto(descriptionPhoto) : undefined;
  const gif = descriptionDocument instanceof GramJs.Document ? buildVideoFromDocument(descriptionDocument) : undefined;

  const commandsArray = commands?.map((command) => buildApiBotCommand(botId || chatId, command));

  return {
    botId: botId || chatId,
    description,
    gif,
    photo,
    menuButton: buildApiBotMenuButton(menuButton),
    privacyPolicyUrl,
    commands: commandsArray?.length ? commandsArray : undefined,
    hasPreviewMedia: hasPreviewMedias,
    appSettings: appSettings && buildBotAppSettings(appSettings),
  };
}

export function buildBotAppSettings(settings: GramJs.BotAppSettings): ApiBotAppSettings {
  const placeholderPath = settings.placeholderPath && buildSvgPath(settings.placeholderPath);
  return {
    backgroundColor: settings.backgroundColor ? int2hex(settings.backgroundColor) : undefined,
    backgroundDarkColor: settings.backgroundDarkColor ? int2hex(settings.backgroundDarkColor) : undefined,
    headerColor: settings.headerColor ? int2hex(settings.headerColor) : undefined,
    headerDarkColor: settings.headerDarkColor ? int2hex(settings.headerDarkColor) : undefined,
    placeholderPath,
  };
}

export function buildApiBotCommand(botId: string, command: GramJs.BotCommand): ApiBotCommand {
  return {
    botId,
    command: command.command,
    description: command.description,
    isEphemeral: command.ephemeral,
  };
}

export function buildApiBotMenuButton(menuButton?: GramJs.TypeBotMenuButton): ApiBotMenuButton {
  if (menuButton instanceof GramJs.BotMenuButton) {
    return {
      type: 'webApp',
      text: menuButton.text,
      url: menuButton.url,
    };
  }

  return {
    type: 'commands',
  };
}

export function buildApiJoinChatBotResult(result: GramJs.TypeJoinChatBotResult): ApiJoinChatBotResult {
  if (result instanceof GramJs.JoinChatBotResultApproved) {
    return { type: 'approved' };
  }
  if (result instanceof GramJs.JoinChatBotResultDeclined) {
    return { type: 'declined' };
  }
  if (result instanceof GramJs.JoinChatBotResultWebView) {
    return { type: 'webView', url: result.url };
  }
  if (result instanceof GramJs.JoinChatBotResultQueued) {
    return { type: 'queued' };
  }

  return undefined!; // Never reached
}

export function buildApiBotApp(app: GramJs.TypeBotApp): ApiBotApp | undefined {
  if (app instanceof GramJs.BotAppNotModified) return undefined;

  const {
    id, accessHash, title, description, shortName, photo, document,
  } = app;

  const apiPhoto = photo instanceof GramJs.Photo ? buildApiPhoto(photo) : undefined;
  const apiDocument = document instanceof GramJs.Document ? buildApiDocument(document) : undefined;

  return {
    id: id.toString(),
    accessHash: accessHash.toString(),
    title,
    description,
    shortName,
    photo: apiPhoto,
    document: apiDocument,
  };
}

export function buildApiMessagesBotApp(botApp: GramJs.messages.BotApp): ApiMessagesBotApp | undefined {
  const { app, inactive, requestWriteAccess } = botApp;
  const baseApp = buildApiBotApp(app);
  if (!baseApp) return undefined;

  return {
    ...baseApp,
    isInactive: inactive,
    shouldRequestWriteAccess: requestWriteAccess,
  };
}

export function buildApiInlineQueryPeerType(
  peerType: GramJs.TypeInlineQueryPeerType,
): ApiInlineQueryPeerType {
  if (peerType instanceof GramJs.InlineQueryPeerTypeBotPM) return 'bots';
  if (peerType instanceof GramJs.InlineQueryPeerTypePM) return 'users';
  if (peerType instanceof GramJs.InlineQueryPeerTypeChat) return 'chats';
  if (peerType instanceof GramJs.InlineQueryPeerTypeMegagroup) return 'supergroups';
  if (peerType instanceof GramJs.InlineQueryPeerTypeBroadcast) return 'channels';
  if (peerType instanceof GramJs.InlineQueryPeerTypeSameBotPM) return 'self';
  return undefined!; // Never reached
}
