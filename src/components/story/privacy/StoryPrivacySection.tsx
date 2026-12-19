import type { TeactNode } from '../../../lib/teact/teact';

import type { PrivacyVisibility } from '../../../api/types';
import type { StoryPrivacyVisibility } from '../../../types';
import type { IconName } from '../../../types/icons';
import type { RegularLangKey } from '../../../types/language';

import buildClassName from '../../../util/buildClassName';
import stopEvent from '../../../util/stopEvent';

import useLang from '../../../hooks/useLang';

import Icon from '../../common/icons/Icon';

import styles from './StoryPrivacySection.module.scss';

type OwnProps = {
  visibility?: PrivacyVisibility;
  getSubtitle: (visibility: StoryPrivacyVisibility) => TeactNode;
  onSelect: (visibility: StoryPrivacyVisibility) => void;
  onEditList: (visibility: StoryPrivacyVisibility) => void;
};

type PrivacyOption = {
  name: RegularLangKey;
  value: StoryPrivacyVisibility;
  color: [string, string];
  icon: IconName;
};

const OPTIONS: PrivacyOption[] = [{
  name: 'StoryPrivacyOptionEveryone',
  value: 'everybody',
  color: ['#50ABFF', '#007AFF'],
  icon: 'megaphone-filled',
}, {
  name: 'Contacts',
  value: 'contacts',
  color: ['#C36EFF', '#8B60FA'],
  icon: 'user-filled',
}, {
  name: 'StoryPrivacyOptionCloseFriends',
  value: 'closeFriends',
  color: ['#88D93A', '#30B73B'],
  icon: 'star-regular-filled',
}, {
  name: 'StoryPrivacyOptionSelectedContacts',
  value: 'nobody',
  color: ['#FFB743', '#F69A36'],
  icon: 'group-filled',
}];

const StoryPrivacySection = ({
  visibility,
  getSubtitle,
  onSelect,
  onEditList,
}: OwnProps) => {
  const lang = useLang();

  return (
    <div className={styles.list}>
      {OPTIONS.map((option) => (
        <label
          key={option.value}
          className={buildClassName(styles.option, option.value === visibility && styles.checked)}
        >
          <input
            type="radio"
            name="story_privacy"
            className={styles.input}
            value={option.value}
            checked={option.value === visibility}
            onChange={() => onSelect(option.value)}
            teactExperimentControlled
          />
          <span
            className={styles.icon}
            style={`--color-from: ${option.color[0]}; --color-to: ${option.color[1]}`}
          >
            <Icon name={option.icon} />
          </span>
          <div className={styles.optionContent}>
            <span>{lang(option.name)}</span>
            <div
              tabIndex={0}
              role="button"
              className={styles.action}
              aria-label={lang('Edit')}
              data-nested-control
              onClick={(e) => {
                stopEvent(e);
                onEditList(option.value);
              }}
              onKeyDown={(e) => handleActivationKey(e, () => onEditList(option.value))}
            >
              <span>{getSubtitle(option.value)}</span>
              <Icon name="next" />
            </div>
          </div>
        </label>
      ))}
    </div>
  );
};

function handleActivationKey(e: React.KeyboardEvent, callback: NoneToVoidFunction) {
  if (e.key !== 'Enter' && e.key !== ' ') return;

  stopEvent(e);
  callback();
}

export default StoryPrivacySection;
