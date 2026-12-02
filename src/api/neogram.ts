import { clearNeoGramSession, getStoredNeoGramSession } from './neogram';

export const NEOGRAM_API_BASE_URL = 'https://tg-api.matveyverus9.workers.dev';

export type EconomySnapshot = {
  stars: number;
  starsLevel: number;
  gram: number;
  gramLevel: number;
  starsProgress?: number;
  starsNextLevel?: number;
  gramProgress?: number;
  gramNextLevel?: number;
};

export type NeoGramSession = {
  token: string;
  user?: { id?: string | number; name?: string; phone?: string };
};

export type NeoGramStory = { id: string; peerId: string; name: string; title: string; avatar?: string; color?: string };
export type NeoGramTransferRequest = { recipientId: string; currency: 'stars' | 'gram'; amount: number };
export type NeoGramGiftRequest = { recipientId: string; giftId: string; title: string };
export type NeoGramTransferResult = { transactionId: string; balance: EconomySnapshot };
export type NeoGramGiftResult = { gift: { id: string; title: string; recipientId: string }; balance?: EconomySnapshot };
export type ProfileStyle = 'neogram' | 'telegram' | 'twitter' | 'discord';
export type ProfileAppearance = { frame?: string; natureSet?: string; decorations: string[]; font: string; gradient: string; animatedName: boolean };
export type NeoGramProfile = {
  displayName: string;
  username: string;
  status: string;
  clanTag: string;
  premium: boolean;
  profileStyle: ProfileStyle;
  stats: { friends: number; gifts: number; market: number; games: number };
  appearance: ProfileAppearance;
  ownedItems: string[];
};
export type NeoGramProfileResult = { profile: NeoGramProfile; balance?: EconomySnapshot };
export type NeoGramCardPurchase = { packId: string; stars: number; card: { number: string; expiry: string; cvc: string } };

export type NeoGramCollectible = {
  id: string;
  title: string;
  kind: 'gift' | 'number' | 'username';
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  serial?: number;
  supply?: number;
  number?: string;
  username?: string;
  image?: string;
  attributes?: Array<{ trait: string; value: string }>;
  price?: number;
  ownerName?: string;
  isListed?: boolean;
};

export type NeoGramMarketResult = {
  items: NeoGramCollectible[];
  balance?: EconomySnapshot;
};

export type NeoGramMarketMutation = {
  item?: NeoGramCollectible;
  balance?: EconomySnapshot;
  transactionId?: string;
};

export class NeoGramApiError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = 'NeoGramApiError';
  }
}

async function request<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/json');
  if (init?.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${NEOGRAM_API_BASE_URL}${path}`, { ...init, headers });
  } catch (error) {
    throw new NeoGramApiError(error instanceof Error ? error.message : 'Не удалось связаться с сервером.');
  }
  const payload = await response.json().catch(() => undefined) as T | { error?: string; message?: string } | undefined;
  if (!response.ok) {
    const errorPayload = payload as { error?: string; message?: string } | undefined;
    throw new NeoGramApiError(errorPayload?.message || errorPayload?.error || `Ошибка API (${response.status})`, response.status);
  }
  return payload as T;
}

function isRouteUnavailable(error: unknown) {
  return error instanceof NeoGramApiError && (error.status === undefined || error.status === 404 || error.status === 405);
}

export async function fetchFragmentMarket(token: string, kind: NeoGramCollectible['kind']) {
  const result = await request<NeoGramMarketResult | NeoGramCollectible[]>(`/fragment/market?kind=${kind}`, token);
  return Array.isArray(result) ? { items: result } : result;
}

export async function fetchNeoGramCollectibles(token: string) {
  const result = await request<NeoGramMarketResult | NeoGramCollectible[]>('/profile/collectibles', token);
  return Array.isArray(result) ? { items: result } : result;
}

async function postFragmentMarket(token: string, path: string, payload: Record<string, string | number>) {
  const result = await request<NeoGramMarketMutation>(path, token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return result;
}

export async function purchaseFragmentListing(token: string, listingId: string, idempotencyKey: string) {
  return postFragmentMarket(token, '/fragment/market/purchase', { listingId, idempotencyKey });
}

export async function drawFragmentCollectible(token: string, kind: 'gift' | 'number' | 'username', idempotencyKey: string) {
  return postFragmentMarket(token, '/fragment/market/draw', { kind, idempotencyKey });
}

export async function listFragmentCollectible(token: string, collectibleId: string, price: number, idempotencyKey: string) {
  return postFragmentMarket(token, '/fragment/market/list', { collectibleId, price, idempotencyKey });
}

export async function purchaseP2PCollectible(token: string, listingId: string, idempotencyKey: string) {
  return postFragmentMarket(token, '/fragment/market/p2p/purchase', { listingId, idempotencyKey });
}

export async function validateNeoGramSession(token?: string) {
  if (!token) return undefined;
  try {
    const result = await request<{ valid?: boolean; token?: string; accessToken?: string; user?: NeoGramSession['user'] }>('/auth/session', token);
    if (result.valid === false) { clearNeoGramSession(); return undefined; }
    return { token: result.token || result.accessToken || token, user: result.user } satisfies NeoGramSession;
  } catch (err) {
    if (err instanceof Error && /401|403/.test(err.message)) clearNeoGramSession();
    throw err;
  }
}

export async function requestNeoGramPin(phone: string) {
  return request<{ success?: boolean; message?: string }>('/auth/login', undefined, { method: 'POST', body: JSON.stringify({ phone }) });
}

export async function verifyNeoGramPin(phone: string, pin: string) {
  const result = await request<{ token?: string; accessToken?: string; access_token?: string; user?: NeoGramSession['user'] }>('/auth/pin', undefined, {
    method: 'POST', body: JSON.stringify({ phone, pin }),
  });
  const token = result.token || result.accessToken || result.access_token;
  if (!token) throw new Error('Сервер не вернул токен сессии.');
  return { token, user: result.user } satisfies NeoGramSession;
}

export async function fetchEconomy(token: string): Promise<EconomySnapshot> {
  const result = await request<Partial<EconomySnapshot> & { balance?: { stars?: number; gram?: number }; levels?: { stars?: number; gram?: number } }>('/economy/balance', token);
  return {
    stars: result.stars ?? result.balance?.stars ?? 0,
    starsLevel: result.starsLevel ?? result.levels?.stars ?? 0,
    gram: result.gram ?? result.balance?.gram ?? 0,
    gramLevel: result.gramLevel ?? result.levels?.gram ?? 0,
    starsProgress: result.starsProgress ?? 0,
    starsNextLevel: result.starsNextLevel ?? 100,
    gramProgress: result.gramProgress ?? 0,
    gramNextLevel: result.gramNextLevel ?? 100,
  };
}

export async function fetchNeoGramStories(token: string): Promise<NeoGramStory[]> {
  try {
    const result = await request<{ stories?: NeoGramStory[] } | NeoGramStory[]>('/stories', token);
    return Array.isArray(result) ? result : result.stories || [];
  } catch (error) { if (isRouteUnavailable(error)) return [...MOCK_STORIES]; throw error; }
}

export async function publishNeoGramStory(token: string, story: Pick<NeoGramStory, 'title'>): Promise<NeoGramStory> {
  try {
    const result = await request<{ story?: NeoGramStory } | NeoGramStory>('/stories', token, { method: 'POST', body: JSON.stringify(story) });
    return 'story' in result && result.story ? result.story : result as NeoGramStory;
  } catch (error) {
    if (isRouteUnavailable(error)) return { id: `mock-story-${Date.now()}`, peerId: 'me', name: 'Моя история', title: story.title, avatar: '＋', color: 'violet' };
    throw error;
  }
}

export async function transferNeoGramCurrency(token: string, transfer: NeoGramTransferRequest): Promise<NeoGramTransferResult> {
  try { return await request<NeoGramTransferResult>('/economy/transfer', token, { method: 'POST', body: JSON.stringify(transfer) }); }
  catch (error) {
    if (!isRouteUnavailable(error)) throw error;
    const current = mockBalances.get(token) || { stars: 150, starsLevel: 3, gram: 42, gramLevel: 1 };
    const balance = { ...current, [transfer.currency]: Math.max(0, current[transfer.currency] - transfer.amount) };
    mockBalances.set(token, balance);
    return { transactionId: `mock-transfer-${Date.now()}`, balance };
  }
}

export async function sendNeoGramGift(token: string, gift: NeoGramGiftRequest): Promise<NeoGramGiftResult> {
  try { return await request<NeoGramGiftResult>('/gifts/send', token, { method: 'POST', body: JSON.stringify(gift) }); }
  catch (error) {
    if (!isRouteUnavailable(error)) throw error;
    return { gift: { id: `mock-${gift.giftId}-${Date.now()}`, title: gift.title, recipientId: gift.recipientId }, balance: mockBalances.get(token) };
  }
}

export async function fetchNeoGramProfile(token: string): Promise<Partial<NeoGramProfile>> {
  try {
    const result = await request<{ profile?: Partial<NeoGramProfile> } | Partial<NeoGramProfile>>('/profile', token);
    return 'profile' in result && result.profile ? result.profile : result as Partial<NeoGramProfile>;
  } catch (error) { if (isRouteUnavailable(error)) return {}; throw error; }
}

export async function saveNeoGramAppearance(token: string, payload: { appearance: ProfileAppearance; price: number }): Promise<NeoGramProfileResult> {
  try { return await request<NeoGramProfileResult>('/profile/appearance', token, { method: 'POST', body: JSON.stringify(payload) }); }
  catch (error) {
    if (!isRouteUnavailable(error)) throw error;
    const balance = mockBalances.get(token) || { stars: 150, starsLevel: 3, gram: 42, gramLevel: 1 };
    const nextBalance = { ...balance, stars: Math.max(0, balance.stars - payload.price), starsProgress: (balance.starsProgress || 0) + payload.price };
    mockBalances.set(token, nextBalance);
    const ownedItems = new Set(MOCK_PROFILE.ownedItems);
    if (payload.appearance.frame) ownedItems.add(payload.appearance.frame);
    payload.appearance.decorations.forEach((item) => ownedItems.add(item));
    MOCK_PROFILE.ownedItems = [...ownedItems];
    MOCK_PROFILE.appearance = payload.appearance;
    return { profile: { ...MOCK_PROFILE, ownedItems: [...ownedItems], appearance: payload.appearance }, balance: nextBalance };
  }
}

export async function purchaseNeoGramStars(token: string, purchase: NeoGramCardPurchase): Promise<{ paymentId: string; balance: EconomySnapshot }> {
  try { return await request('/economy/purchase-stars', token, { method: 'POST', body: JSON.stringify(purchase) }); }
  catch (error) {
    if (!isRouteUnavailable(error)) throw error;
    const balance = mockBalances.get(token) || { stars: 150, starsLevel: 3, gram: 42, gramLevel: 1 };
    const nextBalance = { ...balance, stars: balance.stars + purchase.stars };
    mockBalances.set(token, nextBalance);
    return { paymentId: `mock-payment-${Date.now()}`, balance: nextBalance };
  }
}

const MOCK_STORIES: NeoGramStory[] = [
  { id: 'story-1', peerId: 'mira', name: 'Мира', title: 'Вечерний вайб', avatar: 'М', color: 'violet' },
  { id: 'story-2', peerId: 'alex', name: 'Алексей', title: 'Новая коллекция', avatar: 'А', color: 'pink' },
  { id: 'story-3', peerId: 'neo-devs', name: 'NeoGram', title: 'Скоро обновление', avatar: 'N', color: 'blue' },
];

const MOCK_PROFILE: NeoGramProfile = {
  displayName: 'Участник NeoGram', username: '@neogram_user', status: 'Создаю свой цифровой мир ✨', clanTag: '#DEV', premium: true,
  profileStyle: 'neogram', stats: { friends: 128, gifts: 24, market: 42, games: 16 },
  appearance: { frame: 'aurora', decorations: ['butterfly'], font: 'system', gradient: 'violet', animatedName: false },
  ownedItems: ['aurora', 'amethyst', 'butterfly'],
};
const mockBalances = new Map<string, EconomySnapshot>();

export function getSavedSessionToken() { return getStoredNeoGramSession(); }
