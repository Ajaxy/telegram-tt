import { memo, useEffect, useMemo, useState } from '../../lib/teact/teact';

import type { EconomySnapshot, NeoGramProfile, ProfileStyle, ProfileAppearance } from '../../api/neogram';
import type { NeoGramSession } from '../../api/neogram';

import { fetchNeoGramProfile, purchaseNeoGramStars, saveNeoGramAppearance } from '../../api/neogram';
import { economyStore } from '../../api/neogramStore';
import buildClassName from '../../util/buildClassName';

import Button from '../ui/Button';
import DropdownMenu from '../ui/DropdownMenu';
import InputText from '../ui/InputText';
import Loading from '../ui/Loading';
import MenuItem from '../ui/MenuItem';
import Transition from '../ui/Transition';

import styles from './NeoGramProfile.module.scss';

type Props = {
  session: NeoGramSession;
  balance: EconomySnapshot;
};

type StarPack = { id: string; stars: number; price: number; label: string };

const STAR_PACKS: StarPack[] = [
  { id: 'starter', stars: 100, price: 1.99, label: 'Стартовый' },
  { id: 'popular', stars: 550, price: 8.99, label: 'Популярный' },
  { id: 'pro', stars: 1200, price: 17.99, label: 'Выгодный' },
];

const PROFILE_STYLES: Array<{ id: ProfileStyle; label: string; icon: string }> = [
  { id: 'neogram', label: 'NeoGram', icon: '✦' },
  { id: 'telegram', label: 'Telegram', icon: '◉' },
  { id: 'twitter', label: 'Twitter / X', icon: '𝕏' },
  { id: 'discord', label: 'Discord', icon: '◈' },
];

const FRAME_OPTIONS = [
  { id: 'aurora', label: 'Аврора', price: 35, animated: true },
  { id: 'amethyst', label: 'Аметист', price: 20, animated: false },
  { id: 'sakura', label: 'Сакура · сет', price: 90, animated: true },
  { id: 'night-forest', label: 'Ночной лес · сет', price: 90, animated: true },
  { id: 'autumn', label: 'Осенний ветер · сет', price: 90, animated: true },
];

const DECORATIONS = [
  { id: 'crown', label: 'Корона', icon: '👑', price: 20 },
  { id: 'wings', label: 'Крылья', icon: '🪽', price: 25 },
  { id: 'butterfly', label: 'Бабочка', icon: '🦋', price: 15 },
  { id: 'sparkle', label: 'Искры', icon: '✧', price: 12 },
];

const FONT_OPTIONS = [
  { id: 'system', label: 'Системный' },
  { id: 'serif', label: 'Элегантный' },
  { id: 'mono', label: 'Моно' },
];

const GRADIENT_OPTIONS = [
  { id: 'violet', label: 'Аметист' },
  { id: 'sunset', label: 'Закат' },
  { id: 'ocean', label: 'Океан' },
];

const DEFAULT_PROFILE: NeoGramProfile = {
  displayName: 'Участник NeoGram',
  username: '@neogram_user',
  status: 'Создаю свой цифровой мир ✨',
  clanTag: '#DEV',
  premium: true,
  profileStyle: 'neogram',
  stats: { friends: 128, gifts: 24, market: 42, games: 16 },
  appearance: { frame: 'aurora', natureSet: undefined, decorations: ['butterfly'], font: 'system', gradient: 'violet', animatedName: false },
  ownedItems: ['aurora', 'amethyst', 'butterfly'],
};

function formatCardNumber(value: string) {
  return value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

function getLevelProgress(balance: EconomySnapshot, currency: 'stars' | 'gram') {
  const currentLevel = currency === 'stars' ? balance.starsLevel : balance.gramLevel;
  const progress = currency === 'stars' ? balance.starsProgress : balance.gramProgress;
  const next = currency === 'stars' ? balance.starsNextLevel : balance.gramNextLevel;
  const required = next || 100;
  return { level: currentLevel, progress: progress || 0, required, percent: Math.min(100, ((progress || 0) / required) * 100) };
}

function NeoGramProfileScreen({ session, balance }: Props) {
  const [profile, setProfile] = useState<NeoGramProfile>(DEFAULT_PROFILE);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [selectedPack, setSelectedPack] = useState(STAR_PACKS[1]);
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [visible, setVisible] = useState(!document.hidden);
  const [profileTab, setProfileTab] = useState<'showcase' | 'gifts' | 'frames'>('showcase');

  useEffect(() => {
    const handleVisibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    void fetchNeoGramProfile(session.token).then((remote) => {
      if (!cancelled) setProfile((current) => ({ ...current, ...remote, appearance: { ...current.appearance, ...remote.appearance } }));
    }).catch(() => undefined).finally(() => {
      if (!cancelled) setIsLoading(false);
    });
    return () => { cancelled = true; };
  }, [session.token]);

  const starLevel = getLevelProgress(balance, 'stars');
  const gramLevel = getLevelProgress(balance, 'gram');
  const nameClass = buildClassName(
    styles.profileName,
    profile.appearance.animatedName && styles.animatedName,
    styles[`gradient-${profile.appearance.gradient}`],
    styles[`font-${profile.appearance.font}`],
  );
  const activeNatureSet = profile.appearance.natureSet;

  const stats = useMemo(() => [
    { label: 'Друзья', value: profile.stats.friends, icon: '◉' },
    { label: 'Подарки', value: profile.stats.gifts, icon: '🎁' },
    { label: 'Маркет', value: profile.stats.market, icon: '◈' },
    { label: 'Игры', value: profile.stats.games, icon: '✦' },
  ], [profile.stats]);

  function updateAppearance(patch: Partial<ProfileAppearance>) {
    setProfile((current) => ({ ...current, appearance: { ...current.appearance, ...patch } }));
  }

  async function applyAppearance(patch: Partial<ProfileAppearance>, price = 0) {
    if (isSaving) return;
    setIsSaving(true);
    setPaymentError('');
    try {
      const result = await saveNeoGramAppearance(session.token, { appearance: { ...profile.appearance, ...patch }, price });
      setProfile((current) => ({ ...current, appearance: result.profile.appearance, ownedItems: result.profile.ownedItems }));
      if (result.balance) economyStore.update(result.balance);
      setStatusMessage('Оформление сохранено');
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : 'Не удалось сохранить оформление.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleBuyStars(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cardNumber.replace(/\D/g, '').length < 15 || expiry.length !== 5 || cvc.length < 3) return;
    setIsSaving(true);
    setPaymentError('');
    try {
      const result = await purchaseNeoGramStars(session.token, {
        packId: selectedPack.id,
        stars: selectedPack.stars,
        card: { number: cardNumber.replace(/\s/g, ''), expiry, cvc },
      });
      economyStore.update(result.balance);
      setIsPaymentOpen(false);
      setCardNumber('');
      setExpiry('');
      setCvc('');
      setStatusMessage(`${selectedPack.stars} Звёзд добавлено`);
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : 'Оплата ��е прошла.');
    } finally {
      setIsSaving(false);
    }
  }

  function toggleDecoration(id: string) {
    const decorations = profile.appearance.decorations.includes(id)
      ? profile.appearance.decorations.filter((item) => item !== id)
      : [...profile.appearance.decorations, id];
    updateAppearance({ decorations });
  }

  return (
    <section className={styles.profileScreen} aria-label="Профиль NeoGram">
      <header className={styles.pageHeader}>
        <div><p className="neogram-eyebrow">ВАШЕ ПРОСТРАНСТВО</p><h1>Профиль</h1></div>
        <Button color="primary" ripple onClick={() => setIsBuilderOpen(true)}>✦ Конструктор</Button>
      </header>

      <section className={buildClassName(styles.profileCard, styles[`style-${profile.profileStyle}`], activeNatureSet && styles[`nature-${activeNatureSet}`], visible && styles.isVisible)}>
        <div className={styles.banner} aria-hidden="true">
          {activeNatureSet && <NatureAnimation natureSet={activeNatureSet} isActive={visible} />}
          <span className={styles.bannerOrb} />
        </div>
        <div className={styles.profileContent}>
          <div className={styles.identityRow}>
            <div className={buildClassName(styles.avatar, styles[`frame-${profile.appearance.frame}`], profile.appearance.frame?.startsWith('animated') && visible && styles.frameAnimated)}>
              <span>{profile.displayName.slice(0, 1)}</span>
            </div>
            <div className={styles.identityCopy}>
              <div className={styles.nameLine}>
                <h2 className={nameClass}>{profile.displayName}</h2>
                {profile.appearance.decorations.map((id) => <span key={id} className={styles.nameDecoration}>{DECORATIONS.find((item) => item.id === id)?.icon}</span>)}
                {profile.premium && <span className={styles.premiumBadge}>✦ PREMIUM</span>}
              </div>
              <span className={styles.username}>{profile.username} · {profile.clanTag}</span>
              <p className={styles.status}>{profile.status}</p>
            </div>
          </div>
          <div className={styles.quickActions}>
            <Button size="smaller" color="primary" ripple>✉ Сообщение</Button>
            <Button size="smaller" color="translucent">↗ Поделиться</Button>
            <DropdownMenu trigger={({ onTrigger }) => <Button size="smaller" color="translucent" onClick={onTrigger} ariaLabel="Ещё действия">•••</Button>}>
              <MenuItem onClick={() => setIsBuilderOpen(true)}>Настроить профиль</MenuItem>
              <MenuItem onClick={() => setIsPaymentOpen(true)}>Купить Звёзды</MenuItem>
            </DropdownMenu>
          </div>
          <div className={styles.statsGrid}>
            {stats.map((item) => <article key={item.label} className={styles.statTile}><span>{item.icon}</span><strong>{item.value.toLocaleString()}</strong><small>{item.label}</small></article>)}
          </div>
          <div className={styles.levelCards}>
            <LevelCard title="Уровень Зв��зд" icon="✦" amount={balance.stars} level={starLevel.level} progress={starLevel.progress} required={starLevel.required} percent={starLevel.percent} hint="Тратьте Звёзды на подарки и оформление" />
            <LevelCard title="Уровень GRAM" icon="◈" amount={balance.gram} level={gramLevel.level} progress={gramLevel.progress} required={gramLevel.required} percent={gramLevel.percent} hint="Оборот в маркете и играх" />
          </div>
          <div className={styles.showcase}>
            <div className={styles.showcaseTabs} role="tablist" aria-label="Витрина профиля">
              {(['showcase', 'gifts', 'frames'] as const).map((tab) => <Button key={tab} size="smaller" color={profileTab === tab ? 'primary' : 'translucent'} ariaSelected={profileTab === tab} onClick={() => setProfileTab(tab)}>{tab === 'showcase' ? 'Витрина' : tab === 'gifts' ? 'Подарки' : 'Оформление'}</Button>)}
            </div>
            <div className={styles.showcaseContent}>
              {profileTab === 'showcase' && <><span className={styles.showcaseGem}>✦</span><div><strong>Цифровая коллекция</strong><small>Редкие моменты и достижения</small></div><span className={styles.showcaseCount}>12 предметов</span></>}
              {profileTab === 'gifts' && <><span className={styles.showcaseGem}>🎁</span><div><strong>Коллекционные подарки</strong><small>Витрина подарков профиля</small></div><span className={styles.showcaseCount}>{profile.stats.gifts} подарков</span></>}
              {profileTab === 'frames' && <><span className={styles.showcaseGem}>◉</span><div><strong>Активный стиль</strong><small>{PROFILE_STYLES.find(({ id }) => id === profile.profileStyle)?.label}</small></div><span className={styles.showcaseCount}>{FRAME_OPTIONS.find(({ id }) => id === profile.appearance.frame)?.label || 'Рамка'}</span></>}
            </div>
          </div>
        </div>
      </section>

      {isLoading && <Loading />}
      {statusMessage && <p className={styles.success} role="status">{statusMessage}</p>}
      <section className={styles.economyPanel}>
        <div><h2>Двойная экономика</h2><p>Два независимых пути развития профиля</p></div>
        <div className={styles.balanceRow}><span>✦ {balance.stars.toLocaleString()} Звёзд</span><span>◈ {balance.gram.toLocaleString()} GRAM</span><Button size="smaller" color="primary" onClick={() => setIsPaymentOpen(true)}>＋ Купить Звёзды</Button></div>
      </section>

      {isBuilderOpen && (
        <Transition name="fade" activeKey="appearance-builder" className={styles.overlay} onClick={() => setIsBuilderOpen(false)}>
          <section className={styles.modal} role="dialog" aria-modal="true" aria-label="Конструктор оформления" onClick={(event) => event.stopPropagation()}>
            <header className={styles.modalHeader}><div><p className="neogram-eyebrow">ПЕРСОНАЛИЗАЦИЯ</p><h2>Конструктор оформления</h2></div><Button isText ariaLabel="Закрыть" onClick={() => setIsBuilderOpen(false)}>×</Button></header>
            <div className={styles.builderScroll}>
              <h3>Стиль профиля</h3>
              <div className={styles.styleOptions}>
                {PROFILE_STYLES.map((item) => <Button key={item.id} size="smaller" color={profile.profileStyle === item.id ? 'primary' : 'translucent'} ariaSelected={profile.profileStyle === item.id} onClick={() => setProfile((current) => ({ ...current, profileStyle: item.id }))}>{item.icon} {item.label}</Button>)}
              </div>
              <h3>Рамки и природные сеты</h3>
              <div className={styles.optionGrid}>
                {FRAME_OPTIONS.map((item) => {
                  const owned = profile.ownedItems.includes(item.id);
                  const active = profile.appearance.frame === item.id || profile.appearance.natureSet === item.id;
                  return <button key={item.id} type="button" className={buildClassName(styles.optionCard, active && styles.optionSelected)} onClick={() => {
                    const patch = item.id === 'sakura' || item.id === 'night-forest' || item.id === 'autumn'
                      ? { natureSet: item.id, frame: item.id }
                      : { frame: item.id, natureSet: undefined };
                    if (owned) updateAppearance(patch);
                    else void applyAppearance(patch, item.price);
                  }}>
                    <span className={buildClassName(styles.optionPreview, styles[`frame-${item.id}`])}>{item.animated ? '✧' : '◇'}</span><strong>{item.label}</strong><small>{owned ? (active ? 'Выбрано' : 'В коллекции') : `✦ ${item.price}`}</small>
                  </button>;
                })}
              </div>
              <h3>Украшения ника</h3>
              <div className={styles.optionGrid}>
                {DECORATIONS.map((item) => <button key={item.id} type="button" className={buildClassName(styles.optionCard, profile.appearance.decorations.includes(item.id) && styles.optionSelected)} onClick={() => {
                  if (profile.ownedItems.includes(item.id)) toggleDecoration(item.id);
                  else void applyAppearance({ decorations: [...profile.appearance.decorations, item.id] }, item.price);
                }}><span className={styles.decorationPreview}>{item.icon}</span><strong>{item.label}</strong><small>{profile.ownedItems.includes(item.id) ? 'В коллекции' : `✦ ${item.price}`}</small></button>)}
              </div>
              <div className={styles.builderControls}>
                <label>Шрифт имени<DropdownMenu trigger={({ onTrigger }) => <Button color="translucent" onClick={onTrigger}>{FONT_OPTIONS.find(({ id }) => id === profile.appearance.font)?.label}</Button>}>
                  {FONT_OPTIONS.map((font) => <MenuItem key={font.id} onClick={() => updateAppearance({ font: font.id })}>{font.label}</MenuItem>)}
                </DropdownMenu></label>
                <label>Градиент имени<DropdownMenu trigger={({ onTrigger }) => <Button color="translucent" onClick={onTrigger}>{GRADIENT_OPTIONS.find(({ id }) => id === profile.appearance.gradient)?.label}</Button>}>
                  {GRADIENT_OPTIONS.map((gradient) => <MenuItem key={gradient.id} onClick={() => updateAppearance({ gradient: gradient.id })}>{gradient.label}</MenuItem>)}
                </DropdownMenu></label>
                <Button color={profile.appearance.animatedName ? 'primary' : 'translucent'} onClick={() => updateAppearance({ animatedName: !profile.appearance.animatedName })}>Перелив ника {profile.appearance.animatedName ? 'вкл.' : 'выкл.'}</Button>
              </div>
              {paymentError && !isPaymentOpen && <p className={styles.error} role="alert">{paymentError}</p>}
            </div>
            <footer className={styles.modalFooter}><span>Баланс: ✦ {balance.stars.toLocaleString()}</span><Button color="primary" ripple isLoading={isSaving} onClick={() => void applyAppearance({})}>Сохранить оформление</Button></footer>
          </section>
        </Transition>
      )}

      {isPaymentOpen && (
        <Transition name="fade" activeKey="star-payment" className={styles.overlay} onClick={() => setIsPaymentOpen(false)}>
          <form className={styles.modal} role="dialog" aria-modal="true" aria-label="Покупка Звёзд" onSubmit={handleBuyStars} onClick={(event) => event.stopPropagation()}>
            <header className={styles.modalHeader}><div><p className="neogram-eyebrow">NEOGRAM PAY</p><h2>Купить Звёзды</h2></div><Button type="button" isText ariaLabel="Закрыть" onClick={() => setIsPaymentOpen(false)}>×</Button></header>
            <p className={styles.paymentNotice}>Оплата банковской картой обрабатывается защищённо. Данные карты не сохраняются в приложении.</p>
            <div className={styles.packGrid}>
              {STAR_PACKS.map((pack) => <button key={pack.id} type="button" className={buildClassName(styles.pack, selectedPack.id === pack.id && styles.optionSelected)} onClick={() => setSelectedPack(pack)}><strong>✦ {pack.stars.toLocaleString()}</strong><span>{pack.label}</span><b>${pack.price.toFixed(2)}</b></button>)}
            </div>
            <div className={styles.cardFields}>
              <InputText className={styles.cardInput} label="Номер карты" value={cardNumber} placeholder="0000 0000 0000 0000" inputMode="numeric" autoComplete="cc-number" maxLength={19} onChange={(event) => setCardNumber(formatCardNumber(event.target.value))} />
              <div className={styles.cardRow}><InputText className={styles.cardInput} label="Срок" value={expiry} placeholder="ММ/ГГ" inputMode="numeric" autoComplete="cc-exp" maxLength={5} onChange={(event) => setExpiry(formatExpiry(event.target.value))} /><InputText className={styles.cardInput} label="CVC" value={cvc} placeholder="•••" inputMode="numeric" autoComplete="cc-csc" maxLength={4} onChange={(event) => setCvc(event.target.value.replace(/\D/g, '').slice(0, 4))} /></div>
            </div>
            {paymentError && <p className={styles.error} role="alert">{paymentError}</p>}
            <footer className={styles.modalFooter}><span>Итого: ${selectedPack.price.toFixed(2)}</span><Button type="submit" color="primary" ripple isLoading={isSaving} disabled={cardNumber.replace(/\D/g, '').length < 15 || expiry.length !== 5 || cvc.length < 3}>Оплатить картой</Button></footer>
          </form>
        </Transition>
      )}
    </section>
  );
}

function LevelCard({ title, icon, amount, level, progress, required, percent, hint }: {
  title: string; icon: string; amount: number; level: number; progress: number; required: number; percent: number; hint: string;
}) {
  return <article className={styles.levelCard}><div className={styles.levelHeading}><span>{icon}</span><div><strong>{title}</strong><small>Уровень {level}</small></div><b>{amount.toLocaleString()}</b></div><div className={styles.progressTrack} role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={required}><span style={`width: ${percent}%`} /></div><div className={styles.progressLabels}><small>{progress.toLocaleString()} / {required.toLocaleString()} XP</small><small>{Math.round(percent)}%</small></div><p>{hint}</p></article>;
}

function NatureAnimation({ natureSet, isActive }: { natureSet: string; isActive: boolean }) {
  const icon = natureSet === 'sakura' ? '✿' : natureSet === 'night-forest' ? '🦋' : '﹏';
  const className = buildClassName(styles.natureParticles, styles[`particles-${natureSet}`], !isActive && styles.paused);
  return <div className={className} aria-hidden="true">{Array.from({ length: 7 }, (_, index) => <span key={index} style={`--particle-index: ${index}`}>{icon}</span>)}</div>;
}

export default memo(NeoGramProfileScreen);
