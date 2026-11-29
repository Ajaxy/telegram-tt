import type { TeactNode } from '../../lib/teact/teact';
import { useRef } from '../../lib/teact/teact';
import { setExtraStyles } from '../../lib/teact/teact-dom';

import { requestMeasure, requestMutation } from '../../lib/fasterdom/fasterdom';

import useResizeObserver from '../../hooks/useResizeObserver';

import Transition from '../ui/Transition';

import styles from './PasswordStepTransition.module.scss';

type OwnProps = {
  isPasswordStep: boolean;
  children: TeactNode;
};

const CONFIRM_STEP = 0;
const PASSWORD_STEP = 1;

const PasswordStepTransition = ({ isPasswordStep, children }: OwnProps) => {
  const ref = useRef<HTMLDivElement>();
  const confirmStepRef = useRef<HTMLDivElement>();
  const passwordStepRef = useRef<HTMLDivElement>();
  const stepRef = isPasswordStep ? passwordStepRef : confirmStepRef;

  useResizeObserver(stepRef, () => {
    requestMeasure(() => {
      const container = ref.current;
      const height = stepRef.current?.offsetHeight;
      if (!container || !height) return;

      requestMutation(() => {
        setExtraStyles(container, { height: `${height}px` });
      });
    });
  });

  return (
    <div ref={ref} className={styles.root}>
      <Transition name="slideFade" activeKey={isPasswordStep ? PASSWORD_STEP : CONFIRM_STEP}>
        <div ref={stepRef} className={isPasswordStep ? styles.passwordStep : undefined}>
          {children}
        </div>
      </Transition>
    </div>
  );
};

export default PasswordStepTransition;
