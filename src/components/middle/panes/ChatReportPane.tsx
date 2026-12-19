import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiPeer, ApiUser } from '../../../api/types';

import {
  getChatTitle, getUserFirstOrLastName, getUserFullName, isChatBasicGroup, isUserBot,
} from '../../../global/helpers';
import { isApiPeerChat, isApiPeerUser } from '../../../global/helpers/peers';
import {
  selectBotInviteOwner, selectIsUserBlocked, selectPeer, selectUser,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';

import useFlag from '../../../hooks/useFlag';
import useFrozenProps from '../../../hooks/useFrozenProps';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useHeaderPane, { type PaneState } from '../hooks/useHeaderPane';

import Button from '../../ui/Button';
import Checkbox from '../../ui/Checkbox';
import ConfirmDialog from '../../ui/ConfirmDialog';

import './ChatReportPane.scss';

type OwnProps = {
  chatId: string;
  className?: string;
  isAutoArchived?: boolean;
  isSpam?: boolean;
  canReportSpam?: boolean;
  canAddContact?: boolean;
  canBlockContact?: boolean;
  botInviterId?: string;
  onPaneStateChange?: (state: PaneState) => void;
};

type StateProps = {
  currentUserId?: string;
  peer?: ApiPeer;
  botInviter?: ApiUser;
  botInviteOwner?: ApiUser;
  isBlocked?: boolean;
};

const ChatReportPane = ({
  chatId,
  className,
  isAutoArchived,
  isSpam,
  canReportSpam,
  canAddContact,
  canBlockContact,
  botInviterId,
  peer,
  currentUserId,
  botInviter,
  botInviteOwner,
  isBlocked,
  onPaneStateChange,
}: OwnProps & StateProps) => {
  const {
    openAddContactDialog,
    blockUser,
    reportSpam,
    reportNotSpam,
    leaveChannel,
    deleteChatUser,
    deleteHistory,
    toggleChatArchived,
    hidePeerSettingsBar,
  } = getActions();

  const lang = useLang();
  const [isBlockUserModalOpen, openBlockUserModal, closeBlockUserModal] = useFlag();
  const [isReportModalOpen, openReportModal, closeReportModal] = useFlag();
  const [shouldReportSpam, setShouldReportSpam] = useState<boolean>(true);
  const [shouldDeleteChat, setShouldDeleteChat] = useState<boolean>(true);

  const hasAnyButton = canAddContact || canBlockContact || canReportSpam || isSpam;
  const hasBotInviteData = Boolean(botInviterId && peer && isApiPeerUser(peer) && isUserBot(peer));
  const isBotInvite = hasBotInviteData && Boolean(canReportSpam && botInviter);
  const isRendering = Boolean(hasAnyButton && peer && !(hasBotInviteData && isBlocked));

  const {
    chatId: renderingChatId,
    peer: renderingPeer,
    canAddContact: renderingCanAddContact,
    canBlockContact: renderingCanBlockContact,
    canReportSpam: renderingCanReportSpam,
    isAutoArchived: renderingIsAutoArchived,
    isSpam: renderingIsSpam,
    isBotInvite: renderingIsBotInvite,
    botInviter: renderingBotInviter,
    botInviteOwner: renderingBotInviteOwner,
  } = useFrozenProps({
    chatId,
    peer,
    canAddContact,
    canBlockContact,
    canReportSpam,
    isAutoArchived,
    isSpam,
    isBotInvite,
    botInviter,
    botInviteOwner,
  }, !isRendering);
  const chat = renderingPeer && isApiPeerChat(renderingPeer) ? renderingPeer : undefined;
  const user = renderingPeer && isApiPeerUser(renderingPeer) ? renderingPeer : undefined;
  const isBasicGroup = chat && isChatBasicGroup(chat);
  const hasText = renderingIsBotInvite || renderingIsSpam;

  const handleAddContact = useLastCallback(() => {
    openAddContactDialog({ userId: renderingChatId });
    if (renderingIsAutoArchived) {
      toggleChatArchived({ id: renderingChatId });
    }
  });

  const handleConfirmBlock = useLastCallback(() => {
    closeBlockUserModal();
    blockUser({ userId: renderingChatId });
    if (renderingCanReportSpam && shouldReportSpam && !renderingIsBotInvite) {
      reportSpam({ chatId: renderingChatId });
    }
    if (shouldDeleteChat) {
      deleteHistory({ chatId: renderingChatId, shouldDeleteForAll: false });
    }
  });

  const handleConfirmReport = useLastCallback(() => {
    closeReportModal();
    reportSpam({ chatId: renderingChatId });
  });

  const handleNotSpam = useLastCallback(() => {
    reportNotSpam({ chatId: renderingChatId });
  });

  const handleCloseReportPane = useLastCallback(() => {
    hidePeerSettingsBar({ peerId: renderingChatId });
  });

  const handleChatReportSpam = useLastCallback(() => {
    closeBlockUserModal();
    reportSpam({ chatId: renderingChatId });
    if (isBasicGroup) {
      deleteChatUser({ chatId: renderingChatId, userId: currentUserId! });
      deleteHistory({ chatId: renderingChatId, shouldDeleteForAll: false });
    } else {
      leaveChannel({ chatId: renderingChatId });
    }
  });

  useEffect(() => {
    closeBlockUserModal();
    closeReportModal();
    setShouldReportSpam(true);
    setShouldDeleteChat(true);
  }, [chatId, isRendering, closeBlockUserModal, closeReportModal]);

  const { ref, shouldRender } = useHeaderPane({
    isOpen: isRendering,
    withResizeObserver: true,
    measureKey: chatId,
    onStateChange: onPaneStateChange,
  });

  if (!shouldRender) return undefined;

  return (
    <div
      ref={ref}
      className={buildClassName('ChatReportPane', hasText && 'ChatReportPane--withText', className)}
      dir={lang.isRtl ? 'rtl' : undefined}
    >
      {renderingIsBotInvite && renderingBotInviter && (
        <>
          <div className="ChatReportPane--Text">
            {renderingBotInviteOwner ? lang('BotInvitePaneTextOwner', {
              user: getUserFullName(lang, renderingBotInviter),
              owner: getUserFullName(lang, renderingBotInviteOwner),
            }, { withNodes: true, withMarkdown: true }) : lang('BotInvitePaneText', {
              user: getUserFullName(lang, renderingBotInviter),
            }, { withNodes: true, withMarkdown: true })}
          </div>
          <Button
            color="danger"
            isText
            fluid
            size="tiny"
            className="ChatReportPane--Button"
            onClick={openBlockUserModal}
          >
            {lang('BotStop')}
          </Button>
          <Button
            color="danger"
            isText
            fluid
            size="tiny"
            className="ChatReportPane--Button"
            onClick={openReportModal}
          >
            {lang('BotInviteReportSpam')}
          </Button>
        </>
      )}
      {renderingIsSpam && !renderingIsBotInvite && (
        <>
          <div className="ChatReportPane--Text">{lang('AutoSpamInfo')}</div>
          <Button
            color="danger"
            isText
            fluid
            size="tiny"
            className="ChatReportPane--Button"
            onClick={openBlockUserModal}
          >
            {lang('NewContactBlock')}
          </Button>
          <Button
            isText
            fluid
            size="tiny"
            className="ChatReportPane--Button"
            onClick={handleNotSpam}
          >
            {lang('NotSpam')}
          </Button>
        </>
      )}
      {!hasText && renderingCanAddContact && (
        <Button
          isText
          fluid
          size="tiny"
          className="ChatReportPane--Button"
          onClick={handleAddContact}
        >
          {lang('NewContactAdd')}
        </Button>
      )}
      {!hasText && renderingCanBlockContact && (
        <Button
          color="danger"
          isText
          fluid
          size="tiny"
          className="ChatReportPane--Button"
          onClick={openBlockUserModal}
        >
          {lang('NewContactBlock')}
        </Button>
      )}
      {!hasText && renderingCanReportSpam && !renderingCanBlockContact && (
        <Button
          color="danger"
          isText
          fluid
          size="tiny"
          className="ChatReportPane--Button"
          onClick={openBlockUserModal}
        >
          {lang('ReportSpamAndLeave')}
        </Button>
      )}
      <Button
        round
        ripple
        size="smaller"
        color="translucent"
        onClick={handleCloseReportPane}
        ariaLabel={lang('Close')}
        iconName="close"
      />
      <ConfirmDialog
        isOpen={isBlockUserModalOpen}
        onClose={closeBlockUserModal}
        title={lang('BlockUserTitle', { user: user ? getUserFirstOrLastName(lang, user) : getChatTitle(lang, chat!) })}
        text={user
          ? lang('UserInfoBlockConfirmationTitle', { user: getUserFullName(lang, user) })
          : lang('ChatConfirmReportSpamChannel')}
        confirmIsDestructive
        confirmLabel={lang('Block')}
        confirmHandler={user ? handleConfirmBlock : handleChatReportSpam}
      >
        {user && (
          <Checkbox
            className="dialog-checkbox"
            label={lang('DeleteThisChat')}
            checked={shouldDeleteChat}
            onCheck={setShouldDeleteChat}
          />
        )}
        {user && renderingCanReportSpam && !renderingIsBotInvite && (
          <Checkbox
            className="ChatReportPane--Checkbox dialog-checkbox"
            label={lang('ReportPeerReport')}
            checked={shouldReportSpam}
            onCheck={setShouldReportSpam}
          />
        )}
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={isReportModalOpen}
        onClose={closeReportModal}
        textParts={renderingBotInviter && lang('BotInviteReportConfirm', {
          user: getUserFullName(lang, renderingBotInviter),
        }, { withNodes: true, withMarkdown: true })}
        confirmIsDestructive
        confirmLabel={lang('ReportPeerReport')}
        confirmHandler={handleConfirmReport}
      />
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId, botInviterId }): Complete<StateProps> => ({
    currentUserId: global.currentUserId,
    peer: selectPeer(global, chatId),
    botInviter: botInviterId ? selectUser(global, botInviterId) : undefined,
    botInviteOwner: selectBotInviteOwner(global, chatId),
    isBlocked: selectIsUserBlocked(global, chatId),
  }),
)(ChatReportPane));
