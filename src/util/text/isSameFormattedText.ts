import type { ApiFormattedText } from '../../api/types';

import { areDeepEqual } from '../areDeepEqual';
import { MEMO_EMPTY_ARRAY } from '../memo';

// A missing text equals an empty one, and missing entities equal an empty list
export default function isSameFormattedText(first?: ApiFormattedText, second?: ApiFormattedText) {
  return (first?.text || '') === (second?.text || '')
    && areDeepEqual(first?.entities || MEMO_EMPTY_ARRAY, second?.entities || MEMO_EMPTY_ARRAY);
}
