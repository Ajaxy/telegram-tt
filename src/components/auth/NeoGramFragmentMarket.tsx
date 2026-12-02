import { memo, useEffect, useMemo, useRef, useState } from '../../lib/teact/teact';

import type { EconomySnapshot, NeoGramCollectible, NeoGramSession } from '../../api/neogram';

import {
  drawFragmentCollectible, fetchFragmentMarket, fetchNeoGramCollectibles, listFragmentCollectible,
  purchaseFragmentListing, purchaseP2PCollectible,
} from '../../api/neogram';
import { economyStore } from '../../api/neogramStore';
import buildClassName from '../../util/buildClassName';

import Button from '../ui/Button';
import InputText from '../ui/InputText';
import Loading from '../ui/Loading';
import Transition from '../ui/Transition';

import styles from './NeoGramFragmentMarket.module.scss';

type MarketKind = NeoGramCollectible['kind'];
type Props = { session: NeoGramSession; balance: EconomySnapshot };
type MarketTab = MarketKind | 'owned';
type Rarity = NeoGramCollectible['rarity'];

const MARKET_TABS: Array<{ id: MarketTab; label: string; icon: string }> = [
  { id: 'gift', label: 'Подарки', icon: '🎁' },
  { id: 'number', label: 'Номера', icon: '✦' },
  { id: 'username', label: 'Юзернеймы', icon: '@' },
  { id: 'owned', label: 'Моя коллекция', icon: '◇' },
];

const RARITY_LABELS: Record<Rarity, string> = {
  common: 'Обычный', rare: 'Редкий', epic: 'Эпический', legendary: 'Легендарный',
};

const PROFILE_GIFTS: NeoGramCollectible[] = [
  { id: 'aurora-bloom', title: 'Aurora Bloom', kind: 'gift', rarity: 'legendary', serial: 1, supply: 100, attributes: [{ trait: 'Серия', value: 'Северное сияние' }, { trait: 'Выпуск', value: 'Genesis' }] },
  { id: 'moon-cat', title: 'Moon Cat', kind: 'gift', rarity: 'epic', serial: 7, supply: 250, attributes: [{ trait: 'Серия', value: 'Лунный сад' }, { trait: 'Выпуск', value: 'Nightfall' }] },
  { id: 'crystal-heart', title: 'Crystal Heart', kind: 'gift', rarity: 'rare', serial: 42, supply: 1000, attributes: [{ trait: 'Серия', value: 'Кристалл' }, { trait: 'Выпуск', value: 'Prism' }] },
];

function createRequestKey(action: string, itemId: string) {
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `fragment:${action}:${itemId}:${id}`;
}

function getRarityClass(rarity: Rarity, classNames: Record<string, string>) {
  return classNames[`rarity-${rarity}`];
}

function NeoGramFragmentMarket({ session, balance }: Props) {
  const [activeTab, setActiveTab] = useState<MarketTab>('gift');
  const [marketItems, setMarketItems] = useState<NeoGramCollectible[]>([]);
  const [ownedItems, setOwnedItems] = useState<NeoGramCollectible[]>(PROFILE_GIFTS);
  const [selectedItem, setSelectedItem] = useState<NeoGramCollectible>();
  const [listingPrice, setListingPrice] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<string>();
  const requestKeys = useRef<Record<string, string>>({});

  const items = activeTab === 'owned' ? ownedItems : marketItems;
  const tabIndex = MARKET_TABS.findIndex(({ id }) => id === activeTab);
  const filteredItems = useMemo(() => items.filter((item) => (
    activeTab === 'owned' || item.kind === activeTab
  )), [activeTab, items]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError('');
    const request = activeTab === 'owned'
      ? fetchNeoGramCollectibles(session.token)
      : fetchFragmentMarket(session.token, activeTab);
    void request.then((result) => {
      if (cancelled) return;
      if (activeTab === 'owned') {
        setOwnedItems((current) => mergeCollectibles(current, result.items));
      } else {
        setMarketItems(result.items);
      }
      if (result.balance) economyStore.update(result.balance);
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : 'Не удалось загрузить маркет.');
    }).finally(() => {
      if (!cancelled) setIsLoading(false);
    });
    return () => { cancelled = true; };
  }, [activeTab, session.token]);

  async function runMutation(action: string, itemId: string, mutation: (idempotencyKey: string) => Promise<{ item?: NeoGramCollectible; balance?: EconomySnapshot }>) {
    if (pendingAction) return;
    const requestId = `${action}:${itemId}`;
    const idempotencyKey = requestKeys.current[requestId] || createRequestKey(action, itemId);
    requestKeys.current[requestId] = idempotencyKey;
    setPendingAction(requestId);
    setError('');
    setStatus('');
    try {
      const result = await mutation(idempotencyKey);
      delete requestKeys.current[requestId];
      if (result.balance) economyStore.update(result.balance);
      if (result.item) setOwnedItems((current) => mergeCollectibles(current, [result.item!]));
      setStatus('Операция подтверждена сервером. Баланс синхронизирован.');
      if (activeTab !== 'owned') {
        const updated = await fetchFragmentMarket(session.token, activeTab);
        setMarketItems(updated.items);
        if (updated.balance) economyStore.update(updated.balance);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Операцию не удалось подтвердить. Повторите действие: будет использован тот же ключ транзакции.');
    } finally {
      setPendingAction(undefined);
    }
  }

  function handleBuy(item: NeoGramCollectible) {
    if (!item.isListed || !item.price) return;
    const purchase = item.kind === 'number' || item.kind === 'username'
      ? purchaseP2PCollectible
      : purchaseFragmentListing;
    void runMutation('buy', item.id, (idempotencyKey) => purchase(session.token, item.id, idempotencyKey));
  }

  function handleDraw(kind: MarketKind) {
    void runMutation('draw', kind, (idempotencyKey) => drawFragmentCollectible(session.token, kind, idempotencyKey));
  }

  function handleList(item: NeoGramCollectible) {
    const price = Number(listingPrice);
    if (!Number.isFinite(price) || price <= 0) {
      setError('Укажите цену в GRAM больше нуля.');
      return;
    }
    void runMutation('list', item.id, (idempotencyKey) => listFragmentCollectible(session.token, item.id, price, idempotencyKey));
    setSelectedItem(undefined);
    setListingPrice('');
  }

  return (
    <section className={styles.screen} aria-label="Подарки и Fragment-маркет">
      <header className={styles.header}>
        <div><p className="neogram-eyebrow">FRAGMENT · DIGITAL COLLECTIBLES</p><h1>Подарки и маркет</h1><p>Коллекционные подарки, редкие номера и юзернеймы за GRAM.</p></div>
        <div className={styles.balance}><span>◈</span><strong>{balance.gram.toLocaleString()}</strong><small>GRAM</small></div>
      </header>

      <section className={styles.collectionSection} aria-labelledby="collection-title">
        <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>ВАША ВИТРИНА</p><h2 id="collection-title">Коллекционные подарки</h2></div><span className={styles.count}>{ownedItems.filter(({ kind }) => kind === 'gift').length} предмета</span></div>
        <div className={styles.giftGrid}>
          {ownedItems.filter(({ kind }) => kind === 'gift').map((gift) => (
            <GiftCard key={gift.id} item={gift} onInspect={() => setSelectedItem(gift)} />
          ))}
        </div>
      </section>

      <section className={styles.marketSection} aria-labelledby="market-title">
        <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>ПЕРВИЧНЫЕ ЛОТЫ · P2P</p><h2 id="market-title">Fragment-маркет</h2></div><span className={styles.marketBadge}>◈ GRAM</span></div>
        <div className={styles.tabs} role="tablist" aria-label="Категории маркета">
          {MARKET_TABS.map((tab) => (
            <Button key={tab.id} className={buildClassName(styles.tab, activeTab === tab.id && styles.activeTab)} size="smaller" color={activeTab === tab.id ? 'primary' : 'translucent'} role="tab" ariaSelected={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}>
              <span>{tab.icon}</span>{tab.label}
            </Button>
          ))}
        </div>
        <Transition name="slideFade" activeKey={activeTab} direction={tabIndex >= 0 ? 1 : -1} shouldCleanup className={styles.tabContent}>
          <MarketPanel
            activeTab={activeTab}
            items={filteredItems}
            isLoading={isLoading}
            pendingAction={pendingAction}
            onBuy={handleBuy}
            onDraw={handleDraw}
            onInspect={setSelectedItem}
            onList={setSelectedItem}
          />
        </Transition>
      </section>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {status && <p className={styles.success} role="status">{status}</p>}

      {selectedItem && (
        <Transition name="zoomFade" activeKey={selectedItem.id} className={styles.overlay} onClick={() => setSelectedItem(undefined)}>
          <section className={styles.passport} role="dialog" aria-modal="true" aria-label={`Паспорт DNA: ${selectedItem.title}`} onClick={(event) => event.stopPropagation()}>
            <header className={styles.passportHeader}><div><p className={styles.eyebrow}>{selectedItem.kind === 'number' ? 'NUMBER DNA' : selectedItem.kind === 'username' ? 'USERNAME DNA' : 'GIFT DNA'}</p><h2>{selectedItem.title}</h2></div><Button isText ariaLabel="Закрыть паспорт" onClick={() => setSelectedItem(undefined)}>✕</Button></header>
            <CollectibleArtwork item={selectedItem} className={styles.passportArtwork} />
            <div className={styles.passportDetails}>
              <span className={buildClassName(styles.rarityBadge, getRarityClass(selectedItem.rarity, styles))}>{RARITY_LABELS[selectedItem.rarity]} · DNA</span>
              {selectedItem.serial && <div><small>Экземпляр</small><strong>#{selectedItem.serial}/{selectedItem.supply || '∞'}</strong></div>}
              {selectedItem.number && <div><small>Номер</small><strong className={buildClassName(styles.dnaValue, styles.animatedRarity)}>{selectedItem.number}</strong></div>}
              {selectedItem.username && <div><small>Юзернейм</small><strong className={buildClassName(styles.dnaValue, styles.animatedRarity)}>@{selectedItem.username.replace(/^@/, '')}</strong></div>}
              {(selectedItem.attributes || []).map((attribute) => <div key={attribute.trait}><small>{attribute.trait}</small><strong>{attribute.value}</strong></div>)}
              <p>{rarityDescription(selectedItem.rarity)} Уникальные метаданные подтверждаются сервером при покупке и переводе.</p>
            </div>
            {activeTab === 'owned' && (
              <div className={styles.listingForm}>
                <InputText label="Цена лота · GRAM" value={listingPrice} inputMode="decimal" onChange={(event) => setListingPrice(event.currentTarget.value.replace(/[^\d.]/g, ''))} />
                <Button color="primary" isLoading={pendingAction === `list:${selectedItem.id}`} onClick={() => handleList(selectedItem)}>Выставить в P2P</Button>
              </div>
            )}
          </section>
        </Transition>
      )}
    </section>
  );
}

function MarketPanel({ activeTab, items, isLoading, pendingAction, onBuy, onDraw, onInspect, onList }: {
  activeTab: MarketTab;
  items: NeoGramCollectible[];
  isLoading: boolean;
  pendingAction?: string;
  onBuy: (item: NeoGramCollectible) => void;
  onDraw: (kind: MarketKind) => void;
  onInspect: (item: NeoGramCollectible) => void;
  onList: (item: NeoGramCollectible) => void;
}) {
  if (isLoading) return <div className={styles.loading}><Loading /></div>;

  return (
    <div className={styles.panel}>
      {activeTab !== 'owned' && (
        <div className={styles.drawBanner}>
          <div><strong>{activeTab === 'number' ? 'Открой свой Number DNA' : activeTab === 'username' ? 'Найди имя с характером' : 'Испытай удачу'}</strong><small>{activeTab === 'number' ? 'Серии +888, +777 и +666 выдаютс�� согласно серверным правилам доступа.' : 'Один запрос — одно списание. Результат и баланс возвращает сервер.'}</small></div>
          <Button size="smaller" color="primary" isLoading={pendingAction === `draw:${activeTab}`} onClick={() => onDraw(activeTab)}>Крутить · GRAM</Button>
        </div>
      )}
      {activeTab === 'number' && <p className={styles.accessNote}>Доступность серий +888 / +777 / +666 проверяется бэкендом. Клиент не обещает номер до подтверждения выдачи.</p>}
      {items.length ? (
        <div className={styles.itemGrid}>
          {items.map((item) => (
            <article key={item.id} className={styles.marketCard}>
              <button type="button" className={styles.cardInspect} onClick={() => onInspect(item)} aria-label={`Открыть паспорт ${item.title}`}>
                <CollectibleArtwork item={item} className={styles.cardArtwork} />
                <span className={styles.cardDetails}><strong className={styles.animatedRarity}>{item.title}</strong><small>{item.number || (item.username ? `@${item.username.replace(/^@/, '')}` : item.ownerName || 'Fragment collectible')}</small></span>
                <span className={buildClassName(styles.rarityBadge, getRarityClass(item.rarity, styles))}>{RARITY_LABELS[item.rarity]}</span>
                {item.serial && <span className={styles.serial}>#{item.serial}/{item.supply || '∞'}</span>}
              </button>
              <footer className={styles.cardFooter}>
                <span>{item.price ? `◈ ${item.price.toLocaleString()} GRAM` : item.isListed ? 'Предложение' : 'Не выставлен'}</span>
                {activeTab === 'owned'
                  ? <Button size="smaller" color="translucent" onClick={() => onList(item)}>P2P</Button>
                  : item.isListed && item.price
                    ? <Button size="smaller" color="primary" isLoading={pendingAction === `buy:${item.id}`} onClick={() => onBuy(item)}>Купить</Button>
                    : <Button size="smaller" color="translucent" onClick={() => onInspect(item)}>DNA</Button>}
              </footer>
            </article>
          ))}
        </div>
      ) : <p className={styles.empty}>{activeTab === 'owned' ? 'Коллекция появится здесь после подтверждённых операций.' : 'Лотов пока нет. Попробуйте получить коллекционный предмет.'}</p>}
    </div>
  );
}

function GiftCard({ item, onInspect }: { item: NeoGramCollectible; onInspect: () => void }) {
  return (
    <button type="button" className={buildClassName(styles.giftCard, styles[`gift-${item.rarity}`])} onClick={onInspect} aria-label={`Посмотреть ${item.title}, экземпляр ${item.serial}`}>
      <CollectibleArtwork item={item} className={styles.giftArtwork} />
      <span className={styles.giftMeta}><strong>{item.title}</strong><small>#{item.serial}/{item.supply || '∞'}</small><span className={buildClassName(styles.rarityBadge, getRarityClass(item.rarity, styles))}>{RARITY_LABELS[item.rarity]}</span></span>
    </button>
  );
}

function CollectibleArtwork({ item, className }: { item: NeoGramCollectible; className: string }) {
  const symbol = item.kind === 'number' ? '✦' : item.kind === 'username' ? '@' : '✧';
  return (
    <span className={buildClassName(styles.artwork, styles[`art-${item.rarity}`], className)} aria-hidden="true">
      {item.image ? <img src={item.image} alt="" /> : <><span className={styles.artHalo} /><span className={styles.artSymbol}>{symbol}</span><span className={styles.artSerial}>{item.number || item.username || item.serial || 'DNA'}</span></>}
    </span>
  );
}

function mergeCollectibles(current: NeoGramCollectible[], incoming: NeoGramCollectible[]) {
  const items = new Map(current.map((item) => [item.id, item]));
  incoming.forEach((item) => items.set(item.id, item));
  return Array.from(items.values());
}

function rarityDescription(rarity: Rarity) {
  switch (rarity) {
    case 'legendary': return 'Легендарный предмет с ограниченным выпуском.';
    case 'epic': return 'Эпическая редкость и особая серия.';
    case 'rare': return 'Редкая находка из коллекционной серии.';
    default: return 'Коллекционный предмет цифровой серии.';
  }
}

export default memo(NeoGramFragmentMarket);
