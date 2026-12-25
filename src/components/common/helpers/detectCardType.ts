const VISA = /^4\d/;
const MASTERCARD1 = /^5[1-5]/;
const MASTERCARD2 = /^2[2-7]\d{2}/;
const MIR = /^220[0-4]/;

export enum CardType {
  Default,
  Visa,
  Mastercard,
  Mir,
}

const cards: Record<number, string> = {
  [CardType.Default]: '',
  [CardType.Visa]: 'Visa',
  [CardType.Mastercard]: 'Mastercard',
  [CardType.Mir]: 'Mir',
};

export function detectCardType(cardNumber: string): number {
  cardNumber = cardNumber.replace(/\s/g, '');
  if (VISA.test(cardNumber)) {
    return CardType.Visa;
  }
  if (MIR.test(cardNumber)) {
    return CardType.Mir;
  }
  if (MASTERCARD1.test(cardNumber) || MASTERCARD2.test(cardNumber)) {
    return CardType.Mastercard;
  }
  return CardType.Default;
}

export function detectCardTypeText(cardNumber: string): string {
  const cardType = detectCardType(cardNumber);
  return cards[cardType] || '';
}

export function getCardTitle(cardNumber: string): string {
  return `${detectCardTypeText(cardNumber)} *${cardNumber.replace(/\s/g, '').slice(-4)}`.trim();
}
