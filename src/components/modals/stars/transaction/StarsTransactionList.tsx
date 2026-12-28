import { memo, useEffect, useLayoutEffect, useRef } from '../../../../lib/teact/teact';

import type { StarsTransactionHistory, StarsTransactionType } from '../../../../types';

import { requestForcedReflow, requestMutation } from '../../../../lib/fasterdom/fasterdom';
import { getStarsTransactionKey } from '../../../../global/helpers/payments';

import useLang from '../../../../hooks/useLang';
import useResizeObserver from '../../../../hooks/useResizeObserver';

import InfiniteScroll from '../../../ui/InfiniteScroll';
import StarsTransactionItem from './StarsTransactionItem';

import styles from './StarsTransactionList.module.scss';

type OwnProps = {
  history: StarsTransactionHistory[StarsTransactionType];
  isActive: boolean;
  scrollContainerClosest: string;
  onLoadMore: NoneToVoidFunction;
  onHeightChange: (height: number) => void;
};

const TRANSACTION_ITEM_CLASS = 'StarsTransactionItem';

const StarsTransactionList = ({
  history, isActive, scrollContainerClosest, onLoadMore, onHeightChange,
}: OwnProps) => {
  const ref = useRef<HTMLDivElement>();
  const isMountedRef = useRef(false);
  const lang = useLang();
  const { transactions, nextOffset } = history || {};

  useEffect(() => {
    isMountedRef.current = true;
  }, []);

  // The observer reports a frame later than the slide starts
  useLayoutEffect(() => {
    if (!isActive) return;

    requestForcedReflow(() => {
      const height = ref.current!.offsetHeight;
      return () => onHeightChange(height);
    });
  }, [isActive, onHeightChange]);

  useResizeObserver(ref, ({ contentRect: { height } }) => {
    requestMutation(() => onHeightChange(height));
  }, !isActive);

  return (
    <InfiniteScroll
      ref={ref}
      onLoadMore={onLoadMore}
      items={transactions}
      scrollContainerClosest={scrollContainerClosest}
      itemSelector={`.${TRANSACTION_ITEM_CLASS}`}
      className={styles.root}
      noScrollRestore
    >
      {transactions && !transactions.length && !nextOffset ? (
        <div key="empty" className={styles.empty}>{lang('StarsTransactionsEmpty')}</div>
      ) : transactions?.map((transaction) => (
        <StarsTransactionItem
          key={getStarsTransactionKey(transaction)}
          transaction={transaction}
          className={TRANSACTION_ITEM_CLASS}
          noFadeIn={!isMountedRef.current}
        />
      ))}
    </InfiniteScroll>
  );
};

export default memo(StarsTransactionList);
