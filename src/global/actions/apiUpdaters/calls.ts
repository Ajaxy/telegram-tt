import type { ActionReturnType } from '../../types';

import { ARE_CALLS_SUPPORTED } from '../../../util/browser/windowEnvironment';
import { getCurrentTabId } from '../../../util/establishMultitabRole';
import { omit } from '../../../util/iteratees';
import { notifyAboutCall } from '../../../util/notifications';
import { getIsPhoneCallEnded, markPhoneCallEnded } from '../../../util/phoneCallEnded';
import { onTickEnd } from '../../../util/schedulers';
import { getServerTime } from '../../../util/serverTime';
import { callApi } from '../../../api/gramjs';
import { getPhoneCallDeadline } from '../../helpers/calls';
import { addActionHandler, getGlobal } from '../../index';
import { updateChat, updateChatFullInfo } from '../../reducers';
import { removeGroupCall, updateGroupCall, updateGroupCallParticipant } from '../../reducers/calls';
import { updateTabState } from '../../reducers/tabs';
import { selectChat } from '../../selectors';
import {
  selectActivePhoneCall, selectGroupCall, selectIsInOtherPhoneCall, selectPhoneCallUser,
} from '../../selectors/calls';
import { initializeSounds } from '../ui/calls';

addActionHandler('apiUpdate', (global, actions, update): ActionReturnType => {
  switch (update['@type']) {
    case 'updateGroupCall': {
      if (update.call.connectionState === 'discarded') {
        if (global.groupCalls.activeGroupCallId === update.call.id) {
          if ('leaveGroupCall' in actions) actions.leaveGroupCall({ shouldRemove: true, tabId: getCurrentTabId() });
          return undefined;
        } else {
          return removeGroupCall(global, update.call.id);
        }
      }

      const groupCall = selectGroupCall(global, update.call.id);
      const chatId = groupCall?.chatId;
      if (chatId) {
        global = updateChat(global, chatId, {
          isCallNotEmpty: (groupCall.participantsCount > 0 || Boolean(groupCall.participants?.length)),
        });
      }

      return updateGroupCall(
        global,
        update.call.id,
        omit(update.call, ['connectionState']),
        undefined,
        update.call.participantsCount,
      );
    }
    case 'updateGroupCallChatId': {
      const chat = selectChat(global, update.chatId);
      if (chat) {
        global = updateChatFullInfo(global, update.chatId, {
          groupCallId: update.call.id,
        });
      }
      return global;
    }
    case 'updateGroupCallParticipants': {
      const { groupCallId, participants, nextOffset } = update;
      const { currentUserId } = global;

      // `vibecalls` should disconnect if the participant is us but from another device
      global = getGlobal();
      participants.forEach((participant) => {
        if (participant.id) {
          global = updateGroupCallParticipant(
            global, groupCallId, participant.id, participant, Boolean(nextOffset) || currentUserId === participant.id,
          );
        }
      });
      if (nextOffset) {
        global = updateGroupCall(global, groupCallId, {
          nextOffset,
        });
      }

      const groupCall = selectGroupCall(global, groupCallId);
      const chatId = groupCall?.chatId;
      if (chatId) {
        global = updateChat(global, chatId, {
          isCallNotEmpty: (groupCall.participantsCount > 0 || Boolean(groupCall.participants?.length)),
        });
      }
      return global;
    }
    // A ringing call inherited with the master role has no deadline in this tab until its API is ready
    case 'updateApiReady':
    case 'updateServerTimeOffset':
      actions.checkPhoneCallTimeout();
      return undefined;
    case 'updatePhoneCall': {
      if (!ARE_CALLS_SUPPORTED) return undefined;

      const { call } = update;

      if (call.state === 'discarded') {
        markPhoneCallEnded(call.id);
      } else if (getIsPhoneCallEnded(call.id)) {
        return undefined;
      }

      const { currentUserId } = global;
      const phoneCall = selectActivePhoneCall(global);

      // Another call (P2P or group) is already active: auto-discard the new incoming call as busy
      const isInOtherPhoneCall = selectIsInOtherPhoneCall(global, call);
      const isInGroupCall = Boolean(global.groupCalls.activeGroupCallId) && !phoneCall;
      if (isInOtherPhoneCall || isInGroupCall) {
        if (call.state !== 'discarded' && call.adminId !== currentUserId) {
          markPhoneCallEnded(call.id);
          callApi('discardCall', { call, reason: 'busy', duration: 0 });
        }
        return undefined;
      }

      if (phoneCall) {
        actions.checkPhoneCallTimeout();
        if (call.state === 'discarded') {
          actions.playGroupCallSound({ sound: 'end' });

          return {
            ...global,
            phoneCall: {
              ...phoneCall,
              ...call,
            },
          };
        }

        return undefined;
      }

      const isOutgoing = call?.adminId === currentUserId;

      if (!isOutgoing && call.state === 'requested') {
        if (getPhoneCallDeadline(call, false, global.config)! <= getServerTime()) {
          markPhoneCallEnded(call.id);
          return undefined;
        }

        // The caller gives up after `callReceiveTimeoutMs` unless it learns that the call has reached a device
        callApi('receivedCall', { call });
        actions.checkPhoneCallTimeout();
        onTickEnd(() => {
          global = getGlobal();
          const user = selectPhoneCallUser(global);
          if (!user) return;
          notifyAboutCall({
            call,
            user,
          });
        });

        initializeSounds();
        global = {
          ...global,
          phoneCall: call,
        };

        return updateTabState(global, {
          isCallPanelVisible: false,
        }, getCurrentTabId());
      }
    }
  }

  return undefined;
});
