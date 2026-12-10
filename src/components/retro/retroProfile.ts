import { createSignal } from '../../util/signals';

// The peer shown in the Retro profile dialog (`.pen` › Telegram Retro — Profile Dialog), opened from a message nick

const [getRetroProfilePeerId, setRetroProfilePeerId] = createSignal<string | undefined>(undefined);

export { getRetroProfilePeerId };

export function openRetroProfile(peerId: string) {
  setRetroProfilePeerId(peerId);
}

export function closeRetroProfile() {
  setRetroProfilePeerId(undefined);
}
