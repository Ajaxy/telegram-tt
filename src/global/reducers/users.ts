import type {
  ApiBotProfileWidget,
  ApiInputSavedStarGift,
  ApiMissingInvitedUser,
  ApiSavedStarGift,
  ApiStarGiftCollection,
  ApiUser,
  ApiUserCommonChats,
  ApiUserFullInfo,
  ApiUserSavedMusic,
  ApiUserStatus,
} from '../../api/types';
import type { BotAppPermissions } from '../../types';
import type { GlobalState, TabArgs } from '../types';

import { areDeepEqual } from '../../util/areDeepEqual';
import { getCurrentTabId } from '../../util/establishMultitabRole';
import { mapValues, omitUndefined, pick, unique } from '../../util/iteratees';
import { MEMO_EMPTY_ARRAY } from '../../util/memo';
import { areInputSavedGiftsEqual } from '../helpers/payments';
import { getSavedGiftKey } from '../helpers/stars';
import { selectActiveGiftsCollectionId, selectTabState } from '../selectors';
import { updateTabState } from './tabs';

export function replaceUsers<T extends GlobalState>(global: T, newById: Record<string, ApiUser>): T {
  return {
    ...global,
    users: {
      ...global.users,
      byId: newById,
    },
  };
}

function updateContactList<T extends GlobalState>(global: T, updatedUsers: ApiUser[]): T {
  const { userIds: contactUserIds } = global.contactList || {};

  if (!contactUserIds) return global;

  const addedContactUserIds: string[] = [];
  const removedContactUserIds = new Set<string>();

  updatedUsers.forEach(({ id, isContact }) => {
    if (isContact) {
      addedContactUserIds.push(id);
    } else {
      removedContactUserIds.add(id);
    }
  });

  if (!addedContactUserIds.length && !removedContactUserIds.size) return global;

  const updatedContactUserIds = unique([
    ...addedContactUserIds,
    ...contactUserIds,
  ]).filter((id) => !removedContactUserIds.has(id));

  if (areDeepEqual(contactUserIds, updatedContactUserIds)) return global;

  return {
    ...global,
    contactList: {
      userIds: updatedContactUserIds,
    },
  };
}

export function updateUser<T extends GlobalState>(global: T, userId: string, userUpdate: Partial<ApiUser>): T {
  const { byId } = global.users;

  const updatedUser = getUpdatedUser(global, userId, userUpdate);
  if (!updatedUser) {
    return global;
  }

  if ('isContact' in userUpdate) {
    global = updateContactList(global, [updatedUser]);
  }

  if (updatedUser === byId[userId]) {
    return global;
  }

  return replaceUsers(global, {
    ...byId,
    [userId]: updatedUser,
  });
}

export function updateUsers<T extends GlobalState>(global: T, newById: Record<string, ApiUser>): T {
  return applyUsers(global, newById, Object.keys(newById));
}

// @optimization Allows to avoid redundant updates which cause a lot of renders
export function addUsers<T extends GlobalState>(global: T, newById: Record<string, ApiUser>): T {
  const { byId } = global.users;

  const ids = Object.keys(newById).filter((id) => {
    const existingUser = byId[id];
    const newUser = newById[id];

    return !existingUser || existingUser.isMin || (!newUser.isMin && existingUser.accessHash !== newUser.accessHash);
  });

  return applyUsers(global, newById, ids);
}

// Contacts are synced with every user in `ids`, including the unchanged ones
function applyUsers<T extends GlobalState>(global: T, newById: Record<string, ApiUser>, ids: string[]): T {
  const { byId } = global.users;
  const incomingUsers: ApiUser[] = [];
  const updatedById: Record<string, ApiUser> = {};

  ids.forEach((id) => {
    const updatedUser = getUpdatedUser(global, id, newById[id]);
    if (!updatedUser) return;

    incomingUsers.push(updatedUser);
    if (updatedUser !== byId[id]) {
      updatedById[id] = updatedUser;
    }
  });

  if (Object.keys(updatedById).length) {
    global = replaceUsers(global, {
      ...byId,
      ...updatedById,
    });
  }

  return updateContactList(global, incomingUsers);
}

// @optimization Don't spread/unspread global for each element, do it in a batch
function getUpdatedUser(global: GlobalState, userId: string, userUpdate: Partial<ApiUser>) {
  const { byId } = global.users;
  const user = byId[userId];

  if (userUpdate.isMin && user && !user.isMin) {
    return undefined; // Do not apply updates from min constructor
  }

  const changedKeys = (Object.keys(userUpdate) as (keyof ApiUser)[])
    .filter((key) => !areDeepEqual(user?.[key], userUpdate[key]));
  if (user && !changedKeys.length) {
    return user;
  }

  const updatedUser: ApiUser = {
    ...user,
    ...pick(userUpdate, changedKeys),
  };

  if (!updatedUser.id || !updatedUser.type) {
    return undefined;
  }

  return omitUndefined(updatedUser);
}

export function deleteContact<T extends GlobalState>(global: T, userId: string): T {
  const { byId } = global.users;
  const { userIds } = global.contactList || {};

  global = {
    ...global,
    contactList: {
      userIds: userIds ? userIds.filter((id) => id !== userId) : MEMO_EMPTY_ARRAY,
    },
  };

  global = replaceUsers(global, {
    ...byId,
    [userId]: {
      ...byId[userId],
      isContact: undefined,
    },
  });

  global = {
    ...global,
    stories: {
      ...global.stories,
      orderedPeerIds: {
        active: global.stories.orderedPeerIds.active.filter((id) => id !== userId),
        archived: global.stories.orderedPeerIds.archived.filter((id) => id !== userId),
      },
    },
  };

  return updateUserFullInfo(global, userId, {
    settings: undefined,
  });
}

export function updateUserBlockedState<T extends GlobalState>(global: T, userId: string, isBlocked: boolean): T {
  const { fullInfoById } = global.users;
  const fullInfo = fullInfoById[userId];
  if (!fullInfo) {
    return global;
  }

  return updateUserFullInfo(global, userId, { isBlocked });
}

export function replaceUserStatuses<T extends GlobalState>(global: T, newById: Record<string, ApiUserStatus>): T {
  return {
    ...global,
    users: {
      ...global.users,
      statusesById: newById,
    },
  };
}

export function updateUserFullInfo<T extends GlobalState>(
  global: T, userId: string, fullInfo: Partial<ApiUserFullInfo>,
): T {
  const userFullInfo = global.users.fullInfoById[userId];
  const updatedFullInfo = {
    ...userFullInfo,
    ...fullInfo,
  };

  if (areDeepEqual(userFullInfo, updatedFullInfo)) {
    return global;
  }

  return {
    ...global,
    users: {
      ...global.users,
      fullInfoById: {
        ...global.users.fullInfoById,
        [userId]: updatedFullInfo,
      },
    },
  };
}

export function updateBotProfileWidget<T extends GlobalState>(
  global: T, botId: string, update: Partial<ApiBotProfileWidget>,
): T {
  const widget = global.users.fullInfoById[botId]?.botProfileWidget;
  if (!widget) return global;

  return updateUserFullInfo(global, botId, { botProfileWidget: { ...widget, ...update } });
}

export function updateUserCommonChats<T extends GlobalState>(
  global: T, userId: string, commonChats: ApiUserCommonChats,
): T {
  return {
    ...global,
    users: {
      ...global.users,
      commonChatsById: {
        ...global.users.commonChatsById,
        [userId]: commonChats,
      },
    },
  };
}

export function updateUserSavedMusic<T extends GlobalState>(
  global: T, userId: string, savedMusic: ApiUserSavedMusic,
): T {
  return {
    ...global,
    users: {
      ...global.users,
      savedMusicByPeerId: {
        ...global.users.savedMusicByPeerId,
        [userId]: savedMusic,
      },
    },
  };
}

// @optimization Allows to avoid redundant updates which cause a lot of renders
export function addUserStatuses<T extends GlobalState>(global: T, newById: Record<string, ApiUserStatus>): T {
  const { statusesById } = global.users;

  const changedIds = Object.keys(newById).filter((id) => !areDeepEqual(statusesById[id], newById[id]));
  if (!changedIds.length) {
    return global;
  }

  return replaceUserStatuses(global, {
    ...statusesById,
    ...pick(newById, changedIds),
  });
}

export function closeNewContactDialog<T extends GlobalState>(
  global: T,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  return updateTabState(global, {
    newContact: undefined,
  }, tabId);
}

export function updateMissingInvitedUsers<T extends GlobalState>(
  global: T,
  chatId: string,
  missingUsers: ApiMissingInvitedUser[],
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  if (!missingUsers.length) {
    return updateTabState(global, {
      inviteViaLinkModal: undefined,
    }, tabId);
  }

  return updateTabState(global, {
    inviteViaLinkModal: {
      missingUsers,
      chatId,
    },
  }, tabId);
}

export function updateBotAppPermissions<T extends GlobalState>(
  global: T,
  botId: string,
  permissions: BotAppPermissions,
): T {
  const { botAppPermissionsById } = global.users;

  return {
    ...global,
    users: {
      ...global.users,
      botAppPermissionsById: {
        ...botAppPermissionsById,
        [botId]: {
          ...botAppPermissionsById[botId],
          ...permissions,
        },
      },
    },
  };
}

export function replacePeerSavedGifts<T extends GlobalState>(
  global: T,
  peerId: string,
  gifts: ApiSavedStarGift[],
  nextOffset?: string,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  const tabState = selectTabState(global, tabId);

  // Some non-unique gifts can be entirely identical and break `key`
  const keyCounts = new Map<string, number>();
  gifts.forEach((gift) => {
    const id = getSavedGiftKey(gift, true);
    const count = keyCounts.get(id) || 0;
    if (count > 0) {
      gift.localTag = count;
    }
    keyCounts.set(id, count + 1);
  });

  const activeCollectionId = selectActiveGiftsCollectionId(global, peerId, tabId);

  return updateTabState(global, {
    savedGifts: {
      ...tabState.savedGifts,
      collectionsByPeerId: {
        ...tabState.savedGifts.collectionsByPeerId,
        [peerId]: {
          ...tabState.savedGifts.collectionsByPeerId[peerId],
          [activeCollectionId]: {
            gifts,
            nextOffset,
          },
        },
      },
    },
  }, tabId);
}

export function removePeerSavedGift<T extends GlobalState>(
  global: T,
  peerId: string,
  inputGift: ApiInputSavedStarGift,
  ...[tabId = getCurrentTabId()]: TabArgs<T>
): T {
  const tabState = selectTabState(global, tabId);
  const collections = tabState.savedGifts.collectionsByPeerId[peerId];
  if (!collections) return global;

  // `mapValues` widens numeric collection ids to string keys
  const updatedCollections = mapValues(collections, ({ gifts, nextOffset }) => ({
    gifts: gifts.filter((gift) => !gift.inputGift || !areInputSavedGiftsEqual(gift.inputGift, inputGift)),
    nextOffset,
  })) as typeof collections;

  return updateTabState(global, {
    savedGifts: {
      ...tabState.savedGifts,
      collectionsByPeerId: {
        ...tabState.savedGifts.collectionsByPeerId,
        [peerId]: updatedCollections,
      },
    },
  }, tabId);
}

export function updatePeerStarGiftCollections<T extends GlobalState>(
  global: T,
  peerId: string,
  collections: ApiStarGiftCollection[],
): T {
  return {
    ...global,
    starGiftCollections: {
      ...global.starGiftCollections,
      byPeerId: {
        ...global.starGiftCollections?.byPeerId,
        [peerId]: collections,
      },
    },
  };
}
