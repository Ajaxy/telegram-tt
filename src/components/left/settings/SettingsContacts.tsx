import { memo, useState } from '../../../lib/teact/teact';

import useLang from '../../../hooks/useLang';

import SearchInput from '../../ui/SearchInput';
import ContactList from '../main/ContactList.async';

type OwnProps = {
  isActive: boolean;
  onReset: NoneToVoidFunction;
};

const SettingsContacts = ({ isActive, onReset }: OwnProps) => {
  const lang = useLang();
  const [filter, setFilter] = useState('');

  return (
    <div className="settings-contacts-layout">
      <SearchInput
        value={filter}
        placeholder={lang('SearchFriends')}
        onChange={setFilter}
        onReset={() => setFilter('')}
      />
      <ContactList filter={filter} isActive={isActive} onReset={onReset} />
    </div>
  );
};

export default memo(SettingsContacts);
