import type {
  ApiUser, ApiUserCommonChats,
  ApiUserFullInfo, ApiUserSavedMusic, ApiUserStatus,
} from '../../api/types';
import type { BotAppPermissions } from '../../types';
import type { GlobalState } from '../types';

import { IS_WIDGET_SUPPORTED } from '../../util/browser/windowEnvironment';
import { isDeletedUser, isUserBot } from '../helpers';

export function selectUser<T extends GlobalState>(global: T, userId: string): ApiUser | undefined {
  return global.users.byId[userId];
}

export function selectUserStatus<T extends GlobalState>(global: T, userId: string): ApiUserStatus | undefined {
  return global.users.statusesById[userId];
}

export function selectUserFullInfo<T extends GlobalState>(global: T, userId: string): ApiUserFullInfo | undefined {
  return global.users.fullInfoById[userId];
}

// The bot's widget shown over its profile (widget-sandbox sdk-v1 §2.19), where the app can run it
export function selectBotProfileWidget<T extends GlobalState>(global: T, userId: string) {
  const widget = selectUserFullInfo(global, userId)?.botProfileWidget;
  return IS_WIDGET_SUPPORTED && widget?.html && !global.appConfig.areWidgetsDisabled ? widget : undefined;
}

export function selectUserCommonChats<T extends GlobalState>(
  global: T, userId: string,
): ApiUserCommonChats | undefined {
  return global.users.commonChatsById[userId];
}

export function selectUserSavedMusic<T extends GlobalState>(
  global: T, userId: string,
): ApiUserSavedMusic | undefined {
  return global.users.savedMusicByPeerId[userId];
}

export function selectIsUserBlocked<T extends GlobalState>(global: T, userId: string) {
  return selectUserFullInfo(global, userId)?.isBlocked;
}

export function selectBotInviter<T extends GlobalState>(global: T, botId: string) {
  const inviterId = selectUserFullInfo(global, botId)?.settings?.botInviterId;
  const inviter = inviterId ? selectUser(global, inviterId) : undefined;
  return inviter && !isDeletedUser(inviter) ? inviter : undefined;
}

export function selectBotInviteOwner<T extends GlobalState>(global: T, botId: string) {
  const { botInviterId, botOwnerId } = selectUserFullInfo(global, botId)?.settings || {};
  if (!botOwnerId || botOwnerId === botInviterId) return undefined;

  const owner = selectUser(global, botOwnerId);
  return owner && !isDeletedUser(owner) ? owner : undefined;
}

export function selectIsUserChatProtected<T extends GlobalState>(global: T, userId: string) {
  const fullInfo = selectUserFullInfo(global, userId);
  if (!fullInfo) return undefined;

  return Boolean(fullInfo.noForwardsMyEnabled || fullInfo.noForwardsPeerEnabled);
}

export function selectCurrentUserId<T extends GlobalState>(global: T) {
  return global.currentUserId;
}

export function selectIsCurrentUserPremium<T extends GlobalState>(global: T) {
  if (!global.currentUserId) return false;

  return Boolean(global.users.byId[global.currentUserId].isPremium);
}

export function selectAreAdsEnabled<T extends GlobalState>(global: T) {
  return !selectIsCurrentUserPremium(global)
    || Boolean(selectUserFullInfo(global, global.currentUserId!)?.areAdsEnabled);
}

export function selectIsCurrentUserFrozen<T extends GlobalState>(global: T) {
  return Boolean(global.appConfig.freezeUntilDate);
}

export function selectIsPremiumPurchaseBlocked<T extends GlobalState>(global: T) {
  return global.appConfig.isPremiumPurchaseBlocked ?? true;
}

export function selectIsGiveawayGiftsPurchaseAvailable<T extends GlobalState>(global: T) {
  return global.appConfig.isGiveawayGiftsPurchaseAvailable ?? true;
}

/**
 * Slow, not to be used in `withGlobal`
 */
export function selectUserByPhoneNumber<T extends GlobalState>(global: T, phoneNumber: string) {
  const phoneNumberCleaned = phoneNumber.replace(/[^0-9]/g, '');

  return Object.values(global.users.byId).find((user) => user?.phoneNumber === phoneNumberCleaned);
}

export function selectBot<T extends GlobalState>(global: T, userId: string): ApiUser | undefined {
  const user = selectUser(global, userId);
  if (!user || !isUserBot(user)) {
    return undefined;
  }

  return user;
}

export function selectBotAppPermissions<T extends GlobalState>(
  global: T, userId: string,
): BotAppPermissions | undefined {
  return global.users.botAppPermissionsById[userId];
}
