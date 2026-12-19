import { memo, useEffect, useRef } from '../../../lib/teact/teact';

import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';

import Transition from '../../ui/Transition';

import styles from './GiftResaleChipLabel.module.scss';

type OwnProps = {
  text: string;
};

const GiftResaleChipLabel = ({ text }: OwnProps) => {
  const ref = useRef<HTMLSpanElement>();
  const measureRef = useRef<HTMLSpanElement>();
  const textKeyRef = useRef(0);
  const lastTextRef = useRef(text);

  if (lastTextRef.current !== text) {
    lastTextRef.current = text;
    textKeyRef.current += 1;
  }

  // The width follows the hidden copy of the text, so it changes through the CSS transition instead of jumping
  useEffect(() => {
    requestMeasure(() => {
      const width = measureRef.current!.offsetWidth;

      requestMutation(() => {
        ref.current!.style.width = `${width}px`;
      });
    });
  }, [text]);

  return (
    <span ref={ref} className={styles.root}>
      <span ref={measureRef} className={styles.measure} aria-hidden>{text}</span>
      <Transition name="fade" activeKey={textKeyRef.current} shouldCleanup noHeavyAnimation className={styles.text}>
        <span className={styles.slide}>{text}</span>
      </Transition>
    </span>
  );
};

export default memo(GiftResaleChipLabel);
