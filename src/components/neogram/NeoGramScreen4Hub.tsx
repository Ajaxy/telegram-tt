import { memo, useEffect, useRef, useState } from '../../lib/teact/teact';

import type { EconomySnapshot, NeoGramCollectible, NeoGramSession } from '../../api/neogram';

import {
  drawFragmentCollectible, fetchFragmentMarket, fetchNeoGramCollectibles, purchaseP2PCollectible,
} from '../../api/neogram';
import { economyStore } from '../../api/neogramStore';
import buildClassName from '../../util/buildClassName';

import Button from '../ui/Button';
import Loading from '../ui/Loading';
import Transition from '../ui/Transition';

import styles from '../auth/NeoGramFragmentMarket.module.scss';

type HubTab = 'showcase' | 'number' | 'username' | 'roulette';
type DrawKind = 'gift' | 'number' | 'username';
type Props = { session: NeoGramSession; balance: EconomySnapshot };

const TABS: Array<{ id: HubTab; label: string; icon: string }> = [
  { id: 'showcase', label: 'Витрина подарков', icon: '🎁' },
  { id: 'number', label: 'Номера +888/+777/+666', icon: '✦' },
  { id: 'username', label: 'Юзернеймы', icon: '@' },
  { id: 'roulette', label: 'Рулетка', icon: '◉' },
];

const RARITY_LABELS: Record<NeoGramCollectible['rarity'], string> = {
  common: 'Обычный', rare: 'Редкий', epic: 'Эпический', legendary: 'Легендарный',
};

function makeIdempotencyKey(action: string, itemId: string) {
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `screen4:${action}:${itemId}:${id}`;
}

function NeoGramScreen4Hub({ session, balance }: Props) {
  const [activeTab, setActiveTab] = useState<HubTab>('showcase');
  const [rouletteKind, setRouletteKind] = useState<DrawKind>('gift');
  const [items, setItems] = useState<NeoGramCollectible[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<string>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const keys = useRef<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError('');
    const request = activeTab === 'showcase'
      ? fetchNeoGramCollectibles(session.token)
      : activeTab === 'number' || activeTab === 'username'
        ? fetchFragmentMarket(session.token, activeTab)
        : fetchNeoGramCollectibles(session.token);
    void request.then((result) => {
      if (cancelled) return;
      setItems(result.items);
      if (result.balance) economyStore.update(result.balance);
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : 'Не удалось загрузить коллекцию.');
    }).finally(() => {
      if (!cancelled) setIsLoading(false);
    });
    return () => { cancelled = true; };
  }, [activeTab, session.token]);

  async function handleBuy(item: NeoGramCollectible) {
    if (pendingAction || !item.isListed) return;
    const operationId = `buy:${item.id}`;
    const key = keys.current[operationId] || makeIdempotencyKey('buy', item.id);
    keys.current[operationId] = key;
    setPendingAction(operationId);
    setError('');
    setStatus('');
    try {
      const result = await purchaseP2PCollectible(session.token, item.id, key);
      delete keys.current[operationId];
      if (result.balance) economyStore.update(result.balance);
      if (result.item) setItems((current) => current.filter(({ id }) => id !== item.id));
      setStatus('Сделка подтверждена сервером; баланс обновлён.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Сделка не подтверждена. Повторите запрос, чтобы продолжить с тем же ключом операции.');
    } finally {
      setPendingAction(undefined);
    }
  }

  async function handleSpin() {
    if (pendingAction) return;
    const operationId = `draw:${rouletteKind}`;
    const key = keys.current[operationId] || makeIdempotencyKey('draw', rouletteKind);
    keys.current[operationId] = key;
    setPendingAction(operationId);
    setError('');
    setStatus('');
    try {
      const result = await drawFragmentCollectible(session.token, rouletteKind, key);
      delete keys.current[operationId];
      if (result.balance) economyStore.update(result.balance);
      if (result.item) {
        setItems((current) => [result.item!, ...current.filter(({ id }) => id !== result.item!.id)]);
        setStatus(`Получен предмет: ${result.item.title}. Номер и редкость назначены сервером.`);
      } else {
        setStatus('Запрос обработан сервером. Обновите к��ллекцию, чтобы увидеть результат.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Рулетка не завершена. Повтор запроса использует тот же ключ операции.');
    } finally {
      setPendingAction(undefined);
    }
  }

  const visibleItems = activeTab === 'showcase'
    ? items.filter(({ kind }) => kind === 'gift')
    : activeTab === 'number'
      ? items.filter(({ kind }) => kind === 'number')
      : activeTab === 'username'
        ? items.filter(({ kind }) => kind === 'username')
        : [];

  return (
    <section className={styles.screen} aria-label="Витрина подарков и Fragment-маркет">
      <header className={styles.header}>
        <div>
          <p className="neogram-eyebrow">NEOGRAM · FRAGMENT</p>
          <h1>Подарки и маркет</h1>
          <p>Коллекционные предметы, редкие номера и имена за GRAM.</p>
        </div>
        <div className={styles.balance}><span>◈</span><strong>{balance.gram.toLocaleString()}</strong><small>GRAM</small></div>
      </header>

      <nav className={styles.tabs} role="tablist" aria-label="Экран 4">
        {TABS.map((tab) => (
          <Button
            key={tab.id}
            className={buildClassName(styles.tab, activeTab === tab.id && styles.activeTab)}
            size="smaller"
            color={activeTab === tab.id ? 'primary' : 'translucent'}
            role="tab"
            ariaSelected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            <span>{tab.icon}</span>{tab.label}
          </Button>
        ))}
      </nav>

      <Transition name="slideFade" activeKey={activeTab} shouldCleanup className={styles.tabContent}>
        {activeTab === 'roulette' ? (
          <section className={styles.panel} aria-label="Рулетка коллекционных предметов">
            <div className={styles.drawBanner}>
              <div><strong>Рулетка коллекционных предметов</strong><small>Вероятность, назначение экземпляра и списание GRAM подтверждает только сервер.</small></div>
            </div>
            <div className={styles.tabs} role="group" aria-label="Тип предмета для рулетки">
              {(['gift', 'number', 'username'] as const).map((kind) => (
                <Button key={kind} size="smaller" color={rouletteKind === kind ? 'primary' : 'translucent'} ariaSelected={rouletteKind === kind} onClick={() => setRouletteKind(kind)}>
                  {kind === 'gift' ? 'Подарок' : kind === 'number' ? 'Номер' : 'Юзернейм'}
                </Button>
              ))}
            </div>
            {rouletteKind === 'number' && <p className={styles.accessNote}>Доступ к сериям +888 / +777 / +666 определяется серверными правилами.</p>}
            <Button color="primary" ripple isLoading={pendingAction === `draw:${rouletteKind}`} disabled={Boolean(pendingAction)} onClick={() => void handleSpin()}>
              Крутить рулетку · GRAM
            </Button>
          </section>
        ) : (
          <section className={styles.panel} aria-label={activeTab === 'showcase' ? 'Коллекция подарков' : activeTab === 'number' ? 'Маркет номеров' : 'Маркет юзернеймов'}>
            {isLoading ? <div className={styles.loading}><Loading /></div> : visibleItems.length ? (
              <div className={activeTab === 'showcase' ? styles.giftGrid : styles.itemGrid}>
                {visibleItems.map((item) => (
                  <article key={item.id} className={activeTab === 'showcase' ? buildClassName(styles.giftCard, styles[`gift-${item.rarity}`]) : styles.marketCard}>
                    <CollectibleCard item={item} isShowcase={activeTab === 'showcase'} />
                    {activeTab !== 'showcase' && (
                      <footer className={styles.cardFooter}>
                        <span>{item.price ? `◈ ${item.price.toLocaleString()} GRAM` : 'Паспорт DNA'}</span>
                        {item.isListed && <Button size="smaller" color="primary" isLoading={pendingAction === `buy:${item.id}`} disabled={Boolean(pendingAction)} onClick={() => void handleBuy(item)}>Купить</Button>}
                      </footer>
                    )}
                  </article>
                ))}
              </div>
            ) : <p className={styles.empty}>{activeTab === 'showcase' ? 'Коллекционные подарки появятся после загрузки из профиля.' : 'Лотов в этой категории пока нет.'}</p>}
          </section>
        )}
      </Transition>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {status && <p className={styles.success} role="status">{status}</p>}
    </section>
  );
}

function CollectibleCard({ item, isShowcase }: { item: NeoGramCollectible; isShowcase: boolean }) {
  const artClass = buildClassName(styles.artwork, styles[`art-${item.rarity}`], isShowcase ? styles.giftArtwork : styles.cardArtwork);
  const rarityClass = buildClassName(styles.rarityBadge, styles[`rarity-${item.rarity}`]);
  const displayName = item.kind === 'number' ? item.number || item.title : item.kind === 'username' ? `@${(item.username || item.title).replace(/^@/, '')}` : item.title;
  return (
    <>
      <span className={artClass} aria-hidden="true">
        {item.image ? <img src={item.image} alt="" /> : <><span className={styles.artHalo} /><span className={styles.artSymbol}>{item.kind === 'number' ? '✦' : item.kind === 'username' ? '@' : '✧'}</span><span className={styles.artSerial}>{displayName}</span></>}
      </span>
      <span className={styles.cardDetails}><strong className={styles.animatedRarity}>{displayName}</strong><small>{item.serial ? `Экземпляр #${item.serial}/${item.supply || '∞'}` : item.ownerName || 'Fragment DNA'}</small></span>
      <span className={rarityClass}>{RARITY_LABELS[item.rarity]}</span>
    </>
  );
}

export default memo(NeoGramScreen4Hub);
