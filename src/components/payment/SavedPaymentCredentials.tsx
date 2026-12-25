import { memo, useMemo } from '../../lib/teact/teact';

import type { ApiPaymentCredentials } from '../../api/types';

import { MEMO_EMPTY_ARRAY } from '../../util/memo';

import useLang from '../../hooks/useLang';

import Island, { IslandTitle } from '../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../gili/layout/Row';
import RadioGroup from '../ui/RadioGroup';

interface OwnProps {
  selectedId: string;
  savedCredentials?: ApiPaymentCredentials[];
  onSelect: (id: string) => void;
  onNewCardClick: NoneToVoidFunction;
}

const SavedPaymentCredentials = ({
  selectedId,
  savedCredentials,
  onSelect,
  onNewCardClick,
}: OwnProps) => {
  const lang = useLang();

  const options = useMemo(() => {
    return savedCredentials?.length
      ? savedCredentials.map(({ id, title }) => ({ label: title, value: id }))
      : MEMO_EMPTY_ARRAY;
  }, [savedCredentials]);

  return (
    <>
      <IslandTitle>{lang('PaymentCardTitle')}</IslandTitle>
      <Island>
        <RadioGroup
          name="saved-credentials"
          options={options}
          selected={selectedId}
          onChange={onSelect}
        />
        <Row
          before={<RowIcon name="add" />}
          title={lang('PaymentCheckoutMethodNewCard')}
          dividerInset={RowDividerInset.IconCompact}
          tone="primary"
          onClick={onNewCardClick}
        />
      </Island>
    </>
  );
};

export default memo(SavedPaymentCredentials);
