import { memo, useEffect, useMemo, useState } from '../../lib/teact/teact';

import type { EconomySnapshot } from '../../api/neogram';
import type { NeoGramSession } from '../../api/neogram';
import type { NeoGramStory } from '../../api/neogram';

import {
  fetchNeoGramStories, publishNeoGramStory, sendNeoGramGift, transferNeoGramCurrency,
} from '../../api/neogram';
import { economyStore } from '../../api/neogramStore';
import buildClassName from '../../util/buildClassName';

import Button from '../ui/Button';
import DropdownMenu from '../ui/DropdownMenu';
import InputText from '../ui/InputText';
import Loading from '../ui/Loading';
import MenuItem from '../ui/MenuItem';
import Transition from '../ui/Transition';

import styles from './NeoGramChats.module.scss';

type ChatMessage = {
  id: string;
  text: string;
  own?: boolean;
  transaction?: { kind: 'gift' | 'transfer'; title: string; amount?: number; currency?: 'stars' | 'gram' };
};

type ChatPreview = {
  id: string;
  name: string;
  avatar: string;
  color: string;
  online?: boolean;
  badge?: string;
  decoration?: string;
  frame?: boolean;
  lastMessage: string;
  unread?: number;
  messages: ChatMessage[];
};

const INITIAL_CHATS: ChatPreview[] = [
  {
    id: 'mira', name: 'Мира ✦', avatar: 'М', color: 'violet', online: true, badge: 'PREMIUM',
    decoration: '🦋', frame: true, lastMessage: 'Покажешь новую коллекцию? ✨', unread: 2,
    messages: [
      { id: 'm1', text: 'Привет! Как тебе новая тема NeoGram?' },
      { id: 'm2', text: 'Очень красиво, особенно фиолетовые акценты 💜' },
      { id: 'm3', text: 'Покажешь новую коллекцию? ✨' },
    ],
  },
  {
    id: 'neo-devs', name: 'NeoGram · #DEV', avatar: 'N', color: 'blue', badge: '#DEV',
    decoration: '👑', lastMessage: 'Алексей: релиз уже близко', unread: 5,
    messages: [
      { id: 'd1', text: 'Обсуждаем идеи для следующего обновления.' },
      { id: 'd2', text: 'Алексей: релиз уже близко' },
    ],
  },
  {
    id: 'alex', name: 'Алексей', avatar: 'А', color: 'pink', online: true, badge: 'GRAM',
    lastMessage: 'Отправил тебе подарок 🎁',
    messages: [
      { id: 'a1', text: 'Увидимся вечером?' },
      { id: 'a2', text: 'Отправил тебе подарок 🎁' },
    ],
  },
  {
    id: 'friends', name: 'Наши', avatar: 'Н', color: 'gold', decoration: '🪽', frame: true,
    lastMessage: 'Стикер', messages: [{ id: 'f1', text: 'Всем хорошего дня ☀️' }],
  },
];

const MOCK_STORIES: NeoGramStory[] = [
  { id: 'story-1', peerId: 'mira', name: 'Мира', title: 'Вечерний вайб', avatar: 'М', color: 'violet' },
  { id: 'story-2', peerId: 'alex', name: 'Алексей', title: 'Новая коллекция', avatar: 'А', color: 'pink' },
  { id: 'story-3', peerId: 'neo-devs', name: 'NeoGram', title: 'Скоро обновление', avatar: 'N', color: 'blue' },
];

type Props = {
  session: NeoGramSession;
  balance: EconomySnapshot;
};

function NeoGramChats({ session, balance }: Props) {
  const [chats, setChats] = useState(INITIAL_CHATS);
  const [selectedChatId, setSelectedChatId] = useState(INITIAL_CHATS[0].id);
  const [stories, setStories] = useState<NeoGramStory[]>(MOCK_STORIES);
  const [storyText, setStoryText] = useState('');
  const [messageText, setMessageText] = useState('');
  const [filter, setFilter] = useState('');
  const [transactionError, setTransactionError] = useState('');
  const [isLoadingStories, setIsLoadingStories] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [activeStory, setActiveStory] = useState<NeoGramStory>();

  const selectedChat = chats.find(({ id }) => id === selectedChatId) || chats[0];
  const visibleChats = useMemo(() => chats.filter(({ name, lastMessage }) => (
    `${name} ${lastMessage}`.toLocaleLowerCase().includes(filter.toLocaleLowerCase())
  )), [chats, filter]);

  useEffect(() => {
    let isCancelled = false;
    setIsLoadingStories(true);
    void fetchNeoGramStories(session.token).then((result) => {
      if (!isCancelled) setStories(result);
    }).catch(() => undefined).finally(() => {
      if (!isCancelled) setIsLoadingStories(false);
    });
    return () => { isCancelled = true; };
  }, [session.token]);

  function appendMessage(message: ChatMessage) {
    setChats((current) => current.map((chat) => chat.id === selectedChat.id ? {
      ...chat,
      lastMessage: message.transaction?.title || message.text,
      messages: [...chat.messages, message],
    } : chat));
  }

  async function handlePublishStory() {
    const title = storyText.trim();
    if (!title || isSending) return;
    setIsSending(true);
    setTransactionError('');
    try {
      const story = await publishNeoGramStory(session.token, { title });
      setStories((current) => [story, ...current.filter(({ id }) => id !== story.id)]);
      setStoryText('');
    } catch (error) {
      setTransactionError(error instanceof Error ? error.message : 'Историю не удалось опубликовать.');
    } finally {
      setIsSending(false);
    }
  }

  async function handleTransfer(currency: 'stars' | 'gram') {
    const amount = 10;
    setIsSending(true);
    setTransactionError('');
    try {
      const result = await transferNeoGramCurrency(session.token, {
        recipientId: selectedChat.id,
        currency,
        amount,
      });
      economyStore.update(result.balance);
      appendMessage({
        id: `transfer-${Date.now()}`,
        text: '',
        own: true,
        transaction: { kind: 'transfer', title: `Перевод ${amount} ${currency === 'stars' ? '✦' : 'GRAM'}`, amount, currency },
      });
    } catch (error) {
      setTransactionError(error instanceof Error ? error.message : 'Перевод не выполнен.');
    } finally {
      setIsSending(false);
    }
  }

  async function handleSendGift() {
    setIsSending(true);
    setTransactionError('');
    try {
      const result = await sendNeoGramGift(session.token, {
        recipientId: selectedChat.id,
        giftId: 'neon-star',
        title: 'Неоновая звезда',
      });
      if (result.balance) economyStore.update(result.balance);
      appendMessage({
        id: `gift-${Date.now()}`,
        text: '',
        own: true,
        transaction: { kind: 'gift', title: result.gift.title || 'Неоновая звезда' },
      });
    } catch (error) {
      setTransactionError(error instanceof Error ? error.message : 'Подарок не отправлен.');
    } finally {
      setIsSending(false);
    }
  }

  function handleSendMessage() {
    const text = messageText.trim();
    if (!text) return;
    appendMessage({ id: `message-${Date.now()}`, text, own: true });
    setMessageText('');
  }

  return (
    <section className={styles.screen} aria-label="Чаты и истории">
      <header className={styles.header}>
        <div>
          <p className="neogram-eyebrow">NEOGRAM · ОБЩЕНИЕ</p>
          <h1>Чаты и Истории</h1>
        </div>
        <div className={styles.balance} aria-label="Баланс">
          <span>✦ {balance.stars.toLocaleString()}</span><span>◈ {balance.gram.toLocaleString()} GRAM</span>
        </div>
      </header>

      <div className={styles.storySection}>
        <div className={styles.sectionHeading}><strong>Истории</strong><span>Мгновения рядом</span></div>
        <div className={buildClassName(styles.storyRibbon, 'StoryRibbon no-scrollbar')}>
          <button type="button" className={buildClassName(styles.storyItem, styles.myStory)} onClick={() => setActiveStory({
            id: 'my-story', peerId: 'me', name: 'Моя история', title: 'Поделитесь моментом', avatar: '＋', color: 'violet',
          })}>
            <span className={buildClassName(styles.storyAvatar, styles.violet)}>＋</span>
            <span>Моя история</span>
          </button>
          {isLoadingStories && <Loading />}
          {stories.map((story) => (
            <button type="button" key={story.id} className={styles.storyItem} onClick={() => setActiveStory(story)}>
              <span className={buildClassName(styles.storyAvatar, styles[story.color] || styles.violet, styles.storyRing)}>
                {story.avatar || story.name.slice(0, 1)}
              </span>
              <span>{story.name}</span>
            </button>
          ))}
        </div>
        <div className={styles.storyComposer}>
          <InputText
            className={styles.input}
            value={storyText}
            placeholder="Поделиться историей"
            aria-label="Текст новой истории"
            onChange={(event) => setStoryText(event.target.value)}
          />
          <Button size="smaller" color="primary" ripple isLoading={isSending} disabled={!storyText.trim()} onClick={handlePublishStory}>
            Опубликовать
          </Button>
        </div>
      </div>

      <div className={styles.chatLayout}>
        <aside className={buildClassName(styles.chatPanel, 'chat-list custom-scroll')} aria-label="Список чатов">
          <div className={styles.listHeader}><strong>Сообщения</strong><span>{chats.length}</span></div>
          <InputText
            className={styles.search}
            value={filter}
            placeholder="Поиск"
            aria-label="Поиск чатов"
            onChange={(event) => setFilter(event.target.value)}
          />
          <div className={styles.chatRows}>
            {visibleChats.map((chat) => (
              <button
                key={chat.id}
                type="button"
                className={buildClassName(styles.chatRow, 'Chat ListItem-button', selectedChat.id === chat.id && styles.selected)}
                onClick={() => setSelectedChatId(chat.id)}
              >
                <span className={styles.avatarWrap}>
                  <span className={buildClassName(styles.avatar, styles[chat.color], chat.frame && styles.avatarFrame)}>{chat.avatar}</span>
                  {chat.online && <i className={styles.online} />}
                  {chat.decoration && <i className={styles.decoration}>{chat.decoration}</i>}
                </span>
                <span className={styles.chatCopy}>
                  <span className={styles.chatTitle}>{chat.name}<span className={styles.badges}>{chat.badge}</span></span>
                  <span className={styles.chatPreview}>{chat.lastMessage}</span>
                </span>
                {chat.unread && <span className={styles.unread}>{chat.unread}</span>}
              </button>
            ))}
            {!visibleChats.length && <p className={styles.empty}>Чаты не найдены</p>}
          </div>
        </aside>

        {selectedChat ? (
          <section className={buildClassName(styles.dialog, 'MessageList')} aria-label={`Переписка: ${selectedChat.name}`}>
            <header className={styles.dialogHeader}>
              <span className={buildClassName(styles.avatar, styles[selectedChat.color], selectedChat.frame && styles.avatarFrame)}>{selectedChat.avatar}</span>
              <div className={styles.dialogIdentity}><strong>{selectedChat.name} {selectedChat.decoration}</strong><span>{selectedChat.online ? 'в сети' : 'был(а) недавно'}</span></div>
              <DropdownMenu trigger={({ onTrigger }) => (
                <Button color="translucent" size="smaller" onClick={onTrigger} ariaLabel="Действия в чате">•••</Button>
              )}>
                <MenuItem onClick={() => void handleSendGift()}>🎁 Отправить NFT-подарок</MenuItem>
                <MenuItem onClick={() => void handleTransfer('stars')}>✦ Перевести 10 Звёзд</MenuItem>
                <MenuItem onClick={() => void handleTransfer('gram')}>◈ Перевести 10 GRAM</MenuItem>
              </DropdownMenu>
            </header>
            <div className={styles.messages}>
              {selectedChat.messages.map((message) => (
                <div key={message.id} className={buildClassName(styles.messageRow, message.own && styles.ownMessage, 'message-list-item')}>
                  {message.transaction ? (
                    <article className={buildClassName(styles.transaction, message.transaction.kind === 'gift' && styles.giftCard)}>
                      <span className={styles.transactionIcon}>{message.transaction.kind === 'gift' ? '🎁' : '✦'}</span>
                      <div><strong>{message.transaction.title}</strong><small>{message.transaction.kind === 'gift' ? 'NFT · коллекционный подарок' : 'Перевод отправлен'}</small></div>
                      {message.transaction.amount && <b>{message.transaction.amount} {message.transaction.currency === 'gram' ? 'GRAM' : '✦'}</b>}
                    </article>
                  ) : <div className={styles.bubble}>{message.text}</div>}
                </div>
              ))}
            </div>
            {transactionError && <p className={styles.error} role="alert">{transactionError}</p>}
            <footer className={buildClassName(styles.composer, 'composer') }>
              <InputText
                className={styles.messageInput}
                value={messageText}
                placeholder={`Сообщение для ${selectedChat.name}`}
                aria-label="Текст сообщения"
                onChange={(event) => setMessageText(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') handleSendMessage(); }}
              />
              <DropdownMenu trigger={({ onTrigger }) => (
                <Button color="translucent" size="smaller" onClick={onTrigger} ariaLabel="Подарки и переводы">✦</Button>
              )}>
                <MenuItem onClick={() => void handleSendGift()}>🎁 NFT-подарок</MenuItem>
                <MenuItem onClick={() => void handleTransfer('stars')}>✦ 10 Звёзд</MenuItem>
                <MenuItem onClick={() => void handleTransfer('gram')}>◈ 10 GRAM</MenuItem>
              </DropdownMenu>
              <Button color="primary" size="smaller" ripple isLoading={isSending} disabled={!messageText.trim()} onClick={handleSendMessage}>Отправить</Button>
            </footer>
          </section>
        ) : <div className={styles.empty}>Выберите чат</div>}
      </div>

      {activeStory && (
        <Transition name="fade" activeKey={activeStory.id} className={styles.storyOverlay} onClick={() => setActiveStory(undefined)}>
          <article className={styles.storyViewer} onClick={(event) => event.stopPropagation()}>
            <button type="button" className={styles.closeStory} aria-label="Закрыть историю" onClick={() => setActiveStory(undefined)}>×</button>
            <span className={buildClassName(styles.storyAvatar, styles.violet)}>{activeStory.avatar}</span>
            <strong>{activeStory.name}</strong>
            <p>{activeStory.title}</p>
            {activeStory.peerId === 'me' && (
              <form className={styles.storyComposer} onSubmit={(event) => { event.preventDefault(); void handlePublishStory(); }}>
                <InputText className={styles.input} value={storyText} placeholder="Что нового?" onChange={(event) => setStoryText(event.target.value)} />
                <Button color="primary" type="submit" isLoading={isSending}>Опубликовать</Button>
              </form>
            )}
          </article>
        </Transition>
      )}
    </section>
  );
}

export default memo(NeoGramChats);
