import type { EconomySnapshot } from './neogram';

import { fetchEconomy } from './neogram';

export type EconomyState = EconomySnapshot & { isLoading: boolean; error?: string };

const emptyEconomyState: EconomyState = {
  stars: 0, starsLevel: 0, gram: 0, gramLevel: 0, starsProgress: 0, starsNextLevel: 100, gramProgress: 0, gramNextLevel: 100,
  isLoading: false,
};

let state = emptyEconomyState;
const listeners = new Set<(value: EconomyState) => void>();

function publish(nextState: EconomyState) {
  state = nextState;
  listeners.forEach((listener) => listener(state));
}

export const economyStore = {
  getSnapshot: () => state,
  subscribe(listener: (value: EconomyState) => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  update(snapshot: EconomySnapshot) {
    publish({ ...state, ...snapshot, isLoading: false, error: undefined });
  },
  async refresh(token: string) {
    publish({ ...state, isLoading: true, error: undefined });
    try {
      const snapshot = await fetchEconomy(token);
      publish({ ...snapshot, isLoading: false });
      return snapshot;
    } catch (err) {
      publish({ ...state, isLoading: false, error: err instanceof Error ? err.message : 'Не удалось загрузить баланс.' });
      throw err;
    }
  },
  reset() { publish(emptyEconomyState); },
};
