import { memo } from '../../lib/teact/teact';

import type { ApiFakeType } from '../../api/types';

import useLang from '../../hooks/useLang';

import './FakeIcon.scss';

type OwnProps = {
  fakeType: ApiFakeType | 'spam';
};

const LANG_KEYS = {
  fake: 'FakeMessage',
  scam: 'ScamMessage',
  spam: 'SpamMessage',
} as const;

const FakeIcon = ({
  fakeType,
}: OwnProps) => {
  const lang = useLang();

  return (
    <span className="FakeIcon">
      {lang(LANG_KEYS[fakeType])}
    </span>
  );
};

export default memo(FakeIcon);
