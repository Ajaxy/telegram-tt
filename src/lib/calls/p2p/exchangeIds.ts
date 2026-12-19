const UINT32_RANGE = 0x100000000;
// Each step doubles the number of correct low bits, starting from three
const INVERSE_STEPS = 5;

// Own offer ids only look random: they are a sequence in which any number can be checked for membership at once.
// So an answer to an offer abandoned long ago is still told apart from a new offer, without a history of ids sent.
export class ExchangeIdSequence {
  private count = 0;

  private inverseMultiplier: number;

  constructor(private oddMultiplier: number, private offset: number) {
    let inverse = oddMultiplier;
    for (let step = 0; step < INVERSE_STEPS; step++) {
      inverse = Math.imul(inverse, 2 - Math.imul(oddMultiplier, inverse));
    }
    this.inverseMultiplier = inverse;
  }

  // The protocol has no exchange id 0
  takeNext() {
    let id = 0;
    while (!id) {
      id = (Math.imul(this.count, this.oddMultiplier) + this.offset) % UINT32_RANGE;
      if (id < 0) id += UINT32_RANGE;
      this.count++;
    }
    return id.toString();
  }

  has(exchangeId: string) {
    const index = Math.imul(Number(exchangeId) - this.offset, this.inverseMultiplier) >>> 0;
    return index < this.count;
  }
}

export function createExchangeIdSequence() {
  const takeRandom = () => Math.floor(Math.random() * UINT32_RANGE);

  return new ExchangeIdSequence(takeRandom() | 1, takeRandom());
}
