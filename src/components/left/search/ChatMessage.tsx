import { memo, useRef } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type {
  ApiMessage,
  ApiPeer,
  ApiTopic,
} from '../../../api/types';
import type { ThreadId } from '../../../types';

import { getMessageSenderName, isApiPeerUser } from '../../../global/helpers/peers';
import { isMessageInForumTopic } from '../../../global/helpers/replies';
import {
  selectChat,
  selectPeer,
  selectSender,
  selectTopic,
} from '../../../global/selectors';
import { selectThreadIdFromMessage } from '../../../global/selectors/threads';
import { formatCompactTimestamp, secondsToDate } from '../../../util/localization/dateFormat';
import { REM } from '../../common/helpers/mediaDimensions';
import renderText from '../../common/helpers/renderText';

import useAppLayout from '../../../hooks/useAppLayout';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useSelectWithEnter from '../../../hooks/useSelectWithEnter';
import useTextHighlight from '../../../hooks/useTextHighlight';

import Avatar from '../../common/Avatar';
import FullNameTitle from '../../common/FullNameTitle';
import MessagePreview from '../../common/MessagePreview';
import TopicIcon from '../../common/TopicIcon';
import Link from '../../ui/Link';
import ListItem from '../../ui/ListItem';

import './ChatMessage.scss';

type OwnProps = {
  searchQuery?: string;
  message: ApiMessage;
  chatId: string;
  withTopic?: boolean;
};

type StateProps = {
  peer?: ApiPeer;
  sender?: ApiPeer;
  topic?: ApiTopic;
  threadId?: ThreadId;
};

const TOPIC_ICON_SIZE = 2.5 * REM;

const ChatMessage = ({
  message,
  searchQuery,
  chatId,
  peer,
  sender,
  topic,
  threadId,
}: OwnProps & StateProps) => {
  const { focusMessage } = getActions();

  const { isMobile } = useAppLayout();

  const handleClick = useLastCallback(() => {
    focusMessage({
      chatId, messageId: message.id, threadId, shouldReplaceHistory: true,
    });
  });

  const lang = useLang();

  const buttonRef = useSelectWithEnter(handleClick);
  const textRef = useRef<HTMLDivElement>();
  useTextHighlight(textRef, { search: peer ? searchQuery : undefined });

  if (!peer) {
    return undefined;
  }

  const user = isApiPeerUser(peer) ? peer : undefined;
  const senderName = topic && sender ? getMessageSenderName(lang, chatId, sender) : undefined;
  // A file album would show a count instead of the file name that the search matched
  const shouldShowAlbum = !message.content.document && !message.content.audio;

  return (
    <ListItem
      className="ChatMessage chat-item-clickable"
      testId="search-message"
      ripple={!isMobile}
      onClick={handleClick}
      buttonRef={buttonRef}
    >
      {topic ? (
        <div className="topic-icon-wrapper">
          <TopicIcon
            size={TOPIC_ICON_SIZE}
            topic={topic}
            className="topic-icon"
          />
        </div>
      ) : (
        <Avatar
          peer={peer}
          isSavedMessages={user?.isSelf}
        />
      )}
      <div className="info">
        <div className="info-row">
          {topic ? (
            <div className="title topic-title">
              <h3 dir="auto" className="fullName">{renderText(topic.title)}</h3>
            </div>
          ) : (
            <FullNameTitle
              peer={peer}
              withEmojiStatus
              isSavedMessages={user?.isSelf}
            />
          )}
          <div className="message-date">
            <Link className="date">
              {formatCompactTimestamp(lang, secondsToDate(message.date))}
            </Link>
          </div>

        </div>
        <div className="subtitle">
          <div className="message shared-canvas-container" dir="auto" ref={textRef}>
            {senderName && <span className="sender-name" data-text-content="">{renderText(senderName)}</span>}
            <MessagePreview message={message} thumbs="inline" withAlbum={shouldShowAlbum} />
          </div>
        </div>
      </div>
    </ListItem>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId, message, withTopic }): Complete<StateProps> => {
    const peer = selectPeer(global, chatId);
    const chat = selectChat(global, chatId);

    const isForumTopicMode = Boolean(withTopic && chat?.isForum
      && (!chat.isBotForum || isMessageInForumTopic(message)));
    const threadId = isForumTopicMode ? selectThreadIdFromMessage(global, message) : undefined;
    const topic = threadId !== undefined ? selectTopic(global, chatId, threadId) : undefined;
    const sender = topic ? selectSender(global, message) : undefined;

    return {
      peer,
      sender,
      topic,
      threadId,
    };
  },
)(ChatMessage));
