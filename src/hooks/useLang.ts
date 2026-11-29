import { useRef, useUnmountCleanup } from '../lib/teact/teact';

import {
  addLocalizationCallback,
  getTranslationFn,
  type LangFn,
} from '../util/localization';
import useForceUpdate from './useForceUpdate';

export default function useLang(): LangFn {
  const forceUpdate = useForceUpdate();
  const unsubscribeRef = useRef<NoneToVoidFunction>();

  unsubscribeRef.current ??= addLocalizationCallback(forceUpdate);
  useUnmountCleanup(unsubscribeRef.current);

  return getTranslationFn();
}
