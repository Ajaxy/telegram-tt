import { memo, useEffect, useRef, useState } from '../../lib/teact/teact';

import type { NeoGramTheme } from '../../neogram';

import { clearNeoGramSession, getSavedTheme, saveNeoGramSession, applyTheme } from '../../neogram';
import { getSavedSessionToken, requestNeoGramPin, validateNeoGramSession, verifyNeoGramPin } from '../../api/neogram';
import type { NeoGramSession } from '../../api/neogram';
import { economyStore } from '../../api/neogramStore';

import Button from '../ui/Button';
import DropdownMenu from '../ui/DropdownMenu';
import InputText from '../ui/InputText';
import Loading from '../ui/Loading';
import MenuItem from '../ui/MenuItem';
import Transition from '../ui/Transition';

import './Auth.scss';

type NumberSeries = {
  id: '888' | '777' | '666';
  prefix: string;
  icon: string;
  title: string;
  pattern: string;
  digits: number;
};

type ScreenProps = {
  onSession?: (session: NeoGramSession | undefined) => void;
};

const NUMBER_SERIES: NumberSeries[] = [
  { id: '888', prefix: '+888', icon: '💎', title: 'Коллекционные', pattern: '8888 8888', digits: 8 },
  { id: '777', prefix: '+777', icon: '✨', title: 'Золотые', pattern: '7 777', digits: 4 },
  { id: '666', prefix: '+666', icon: '🔥', title: 'Л��гендарные', pattern: '6 666', digits: 4 },
];

const NAV_ITEMS = [
  { id: 'chats', icon: '✉', label: 'Чаты' },
  { id: 'feed', icon: '◉', label: 'Лента' },
  { id: 'games', icon: '✦', label: 'Игры' },
  { id: 'clans', icon: '♧', label: 'Кланы' },
  { id: 'profile', icon: '◌', label: 'Профиль' },
] as const;

function formatLocalNumber(value: string, series: NumberSeries) {
  const digits = value.replace(/\D/g, '').slice(0, series.digits);
  if (series.id === '888') return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
  if (series.id === '777' || series.id === '666') return digits.length > 1 ? `${digits.slice(0, 1)} ${digits.slice(1)}` : digits;
  return digits;
}

function getFullPhone(value: string, series: NumberSeries) {
  return `${series.prefix} ${value.replace(/\D/g, '')}`.trim();
}

function NeoGramAuth({ onSession }: ScreenProps) {
  const [theme, setTheme] = useState<NeoGramTheme>(getSavedTheme());
  const [session, setSession] = useState<NeoGramSession>();
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [series, setSeries] = useState(NUMBER_SERIES[0]);
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState(['', '', '', '']);
  const [step, setStep] = useState<'phone' | 'pin'>('phone');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const pinRefs = useRef<Array<HTMLInputElement | undefined>>([]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    let isCancelled = false;
    const token = getSavedSessionToken();
    if (!token) {
      setIsCheckingSession(false);
      return undefined;
    }
    void validateNeoGramSession(token).then((savedSession) => {
      if (isCancelled) return;
      if (savedSession) {
        setSession(savedSession);
        onSession?.(savedSession);
        void economyStore.refresh(savedSession.token).catch(() => undefined);
      }
    }).catch((err: Error) => {
      if (!isCancelled) setError(`Не удалось проверить сохранённую сессию: ${err.message}`);
    }).finally(() => {
      if (!isCancelled) setIsCheckingSession(false);
    });
    return () => {
      isCancelled = true;
    };
  }, [onSession]);

  async function handleRequestPin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading || phone.replace(/\D/g, '').length !== series.digits) return;
    setError('');
    setIsLoading(true);
    try {
      await requestNeoGramPin(getFullPhone(phone, series));
      setStep('pin');
      setPin(['', '', '', '']);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить PIN-код.');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleVerifyPin() {
    const code = pin.join('');
    if (code.length !== 4 || isLoading) return;
    setError('');
    setIsLoading(true);
    try {
      const result = await verifyNeoGramPin(getFullPhone(phone, series), code);
      saveNeoGramSession(result.token);
      setSession(result);
      onSession?.(result);
      void economyStore.refresh(result.token).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось подтвердить PIN-код.');
    } finally {
      setIsLoading(false);
    }
  }

  function handlePinChange(index: number, value: string) {
    const digits = value.replace(/\D/g, '').slice(-4);
    if (digits.length > 1) {
      const next = [...pin];
      digits.slice(0, 4 - index).split('').forEach((digit, offset) => { next[index + offset] = digit; });
      setPin(next);
      pinRefs.current[Math.min(index + digits.length, 3)]?.focus();
      return;
    }
    const next = [...pin];
    next[index] = digits;
    setPin(next);
    if (digits && index < 3) pinRefs.current[index + 1]?.focus();
  }

  function handlePinKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' && !pin[index] && index > 0) {
      pinRefs.current[index - 1]?.focus();
    }
  }

  function handleSignOut() {
    clearNeoGramSession();
    economyStore.reset();
    setSession(undefined);
    setStep('phone');
    setPhone('');
    setPin(['', '', '', '']);
    onSession?.(undefined);
  }

  if (isCheckingSession) {
    return <div className="neogram-loading"><Loading /></div>;
  }

  if (session) {
    return <NeoGramHome session={session} theme={theme} onThemeChange={setTheme} onSignOut={handleSignOut} />;
  }

  return (
    <main className="neogram-auth">
      <header className="neogram-topbar">
        <a className="neogram-brand" href="#" aria-label="NeoGram">N<span>G</span></a>
        <ThemeMenu theme={theme} onThemeChange={setTheme} />
      </header>
      <section className="neogram-auth-content">
        <div className="neogram-orb" aria-hidden="true"><span>NG</span></div>
        <p className="neogram-eyebrow">НОВОЕ ПРОСТРАНСТВО ОБЩЕНИЯ</p>
        <h1>{step === 'phone' ? 'Всё начинается здесь' : 'Введите PIN-код'}</h1>
        <p className="neogram-subtitle">
          {step === 'phone' ? 'Войдите в NeoGram и откройте свой мир.' : `Код отправлен на ${getFullPhone(phone, series)}`}
        </p>
        {step === 'phone' ? (
          <form className="neogram-form" onSubmit={handleRequestPin}>
            <div className="neogram-series-label">СЕРИЯ НОМЕРА</div>
            <div className="neogram-series-list">
              {NUMBER_SERIES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`neogram-series${series.id === option.id ? ' is-selected' : ''}`}
                  onClick={() => { setSeries(option); setPhone(''); }}
                  aria-pressed={series.id === option.id}
                >
                  <span className="neogram-series-icon">{option.icon}</span>
                  <span className="neogram-series-copy"><strong>{option.prefix} · {option.title}</strong><small>{option.prefix} {option.pattern}</small></span>
                  <span className="neogram-series-check" aria-hidden="true">{series.id === option.id ? '✓' : ''}</span>
                </button>
              ))}
            </div>
            <InputText
              id="neogram-phone"
              className="neogram-input"
              label="Номер телефона"
              value={phone}
              placeholder={`${series.prefix} ${series.pattern}`}
              inputMode="tel"
              autoComplete="tel-national"
              onChange={(event) => setPhone(formatLocalNumber(event.target.value, series))}
            />
            {error && <p className="neogram-error" role="alert">{error}</p>}
            <Button className="neogram-submit" type="submit" fluid ripple isLoading={isLoading} disabled={phone.replace(/\D/g, '').length !== series.digits}>
              Получить PIN
            </Button>
            <p className="neogram-legal">Продолжая, вы соглашаетесь с условиями использования NeoGram.</p>
          </form>
        ) : (
          <div className="neogram-form neogram-pin-form">
            <div className="neogram-pin-fields" role="group" aria-label="Четырёхзначный PIN-код">
              {pin.map((digit, index) => (
                <InputText
                  key={index}
                  ref={(element) => { pinRefs.current[index] = element; }}
                  id={`neogram-pin-${index}`}
                  className="neogram-pin-input"
                  value={digit}
                  maxLength={4}
                  inputMode="numeric"
                  autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  aria-label={`Цифра ${index + 1}`}
                  onChange={(event) => handlePinChange(index, event.target.value)}
                  onKeyDown={(event) => handlePinKeyDown(index, event)}
                />
              ))}
            </div>
            {error && <p className="neogram-error" role="alert">{error}</p>}
            <Button className="neogram-submit" fluid ripple isLoading={isLoading} disabled={pin.join('').length !== 4} onClick={handleVerifyPin}>
              Продолжить
            </Button>
            <Button className="neogram-back" isText onClick={() => { setStep('phone'); setError(''); }}>
              Изменить номер
            </Button>
          </div>
        )}
      </section>
      <footer className="neogram-footer"><span>NEOGRAM</span><span>Связь без границ</span></footer>
    </main>
  );
}

function ThemeMenu({ theme, onThemeChange }: { theme: NeoGramTheme; onThemeChange: (value: NeoGramTheme) => void }) {
  const labels: Record<NeoGramTheme, string> = { neon: 'NeoGram Neon', dark: 'Тёмная', light: 'Светлая' };
  return (
    <DropdownMenu trigger={({ onTrigger }) => (
      <Button className="neogram-theme-trigger" color="translucent" size="smaller" onClick={onTrigger} ariaLabel="Выбрать тему">
        <span className="neogram-theme-dot" />{labels[theme]}
      </Button>
    )}>
      <MenuItem onClick={() => onThemeChange('neon')}>✦ NeoGram Neon</MenuItem>
      <MenuItem onClick={() => onThemeChange('dark')}>◐ Тёмная</MenuItem>
      <MenuItem onClick={() => onThemeChange('light')}>☼ Светлая</MenuItem>
    </DropdownMenu>
  );
}

function NeoGramHome({ session, theme, onThemeChange, onSignOut }: {
  session: NeoGramSession;
  theme: NeoGramTheme;
  onThemeChange: (value: NeoGramTheme) => void;
  onSignOut: () => void;
}) {
  const [activeTab, setActiveTab] = useState<(typeof NAV_ITEMS)[number]['id']>('chats');
  const [economy, setEconomy] = useState(economyStore.getSnapshot());

  useEffect(() => economyStore.subscribe(setEconomy), []);

  const displayName = session.user?.name || 'Участник NeoGram';

  return (
    <main className="neogram-home">
      <header className="neogram-home-header">
        <a className="neogram-brand" href="#" aria-label="NeoGram">N<span>G</span></a>
        <div className="neogram-home-actions"><ThemeMenu theme={theme} onThemeChange={onThemeChange} /><Button color="translucent" size="smaller" onClick={onSignOut}>Выйти</Button></div>
      </header>
      <section className="neogram-home-content">
        <p className="neogram-eyebrow">{NAV_ITEMS.find((item) => item.id === activeTab)?.label.toUpperCase()}</p>
        <h1>Добро пожаловать, {displayName}</h1>
        <p className="neogram-subtitle">Ваше пространство NeoGram готово.</p>
        <div className="neogram-economy" aria-label="Баланс двойной экономики">
          <EconomyCard icon="✦" title="Звёзды" amount={economy.stars} level={economy.starsLevel} />
          <EconomyCard icon="◈" title="GRAM" amount={economy.gram} level={economy.gramLevel} />
        </div>
        {economy.error && <p className="neogram-error">Баланс пока недоступен: {economy.error}</p>}
        {economy.isLoading && <Loading />}
        {activeTab !== 'chats' && <p className="neogram-coming-soon">Раздел «{NAV_ITEMS.find((item) => item.id === activeTab)?.label}» появится в следующих обновлениях.</p>}
      </section>
      <nav className="neogram-bottom-nav" aria-label="Основная навигация">
        {NAV_ITEMS.map((item) => (
          <Button
            key={item.id}
            className={`neogram-nav-item${activeTab === item.id ? ' is-active' : ''}`}
            color="translucent"
            ariaLabel={item.label}
            ariaSelected={activeTab === item.id}
            onClick={() => setActiveTab(item.id)}
          >
            <span className="neogram-nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
          </Button>
        ))}
      </nav>
    </main>
  );
}

function EconomyCard({ icon, title, amount, level }: { icon: string; title: string; amount: number; level: number }) {
  return (
    <article className="neogram-economy-card">
      <span className="neogram-economy-icon" aria-hidden="true">{icon}</span>
      <div><span className="neogram-economy-title">{title}</span><strong>{amount.toLocaleString()}</strong><small>Уровень {level}</small></div>
    </article>
  );
}

const Auth = memo(NeoGramAuth);

export default Auth;
