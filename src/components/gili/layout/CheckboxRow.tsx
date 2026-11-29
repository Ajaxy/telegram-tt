import type { ElementRef, TeactNode } from '../../../lib/teact/teact';

import type { RowDividerInset } from './Row';

import buildClassName from '../../../util/buildClassName';

import styles from './CheckboxRow.module.scss';

type OwnProps = {
  ref?: ElementRef<HTMLDivElement>;
  dividerInset: RowDividerInset;
  children: TeactNode;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
};

const CheckboxRow = ({
  ref,
  dividerInset,
  children,
  onClick,
}: OwnProps) => {
  return (
    <div
      ref={ref}
      data-checkbox-row
      className={buildClassName(styles.root, styles[dividerInset])}
      onClick={onClick}
    >
      {children}
    </div>
  );
};

export default CheckboxRow;
