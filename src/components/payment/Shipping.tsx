import {
  memo, useCallback, useEffect,
  useMemo,
} from '../../lib/teact/teact';

import type { FormEditDispatch, FormState } from '../../hooks/reducers/usePaymentReducer';
import type { ShippingOption } from '../../types';

import { formatCurrency } from '../../util/formatCurrency';

import useLang from '../../hooks/useLang';

import Island from '../gili/layout/Island';
import RadioGroup from '../ui/RadioGroup';

export type OwnProps = {
  state: FormState;
  shippingOptions: ShippingOption[];
  currency: string;
  dispatch: FormEditDispatch;
};

const Shipping = ({
  state,
  shippingOptions,
  currency,
  dispatch,
}: OwnProps) => {
  const lang = useLang();

  useEffect(() => {
    // Options depend on the address, so the previous choice can be gone after it changes
    if (!shippingOptions?.length || shippingOptions.some(({ id }) => id === state.shipping)) {
      return;
    }
    dispatch({ type: 'changeShipping', payload: shippingOptions[0].id });
  }, [shippingOptions, state.shipping, dispatch]);

  const handleShippingSelect = useCallback((value) => {
    dispatch({ type: 'changeShipping', payload: value });
  }, [dispatch]);

  const options = useMemo(() => (shippingOptions.map(({ id: value, title: label, amount }) => ({
    label,
    subLabel: formatCurrency(lang, amount, currency),
    value,
  }))), [shippingOptions, currency, lang]);

  return (
    <Island>
      <RadioGroup
        name="shipping-options"
        options={options}
        onChange={handleShippingSelect}
        selected={state.shipping}
      />
    </Island>
  );
};

export default memo(Shipping);
