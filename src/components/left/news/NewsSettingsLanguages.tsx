import { memo, useMemo, useState } from '../../../lib/teact/teact';

import { SUPPORTED_TRANSLATION_LANGUAGES } from '../../../config';
import buildClassName from '../../../util/buildClassName';

import useLang from '../../../hooks/useLang';

import ItemPicker, { type ItemPickerOption } from '../../common/pickers/ItemPicker';
import Island from '../../gili/layout/Island';
import InputText from '../../ui/InputText';

import styles from './NewsSettings.module.scss';

type OwnProps = {
  selectedLanguages: string[];
  isMultiple?: boolean;
  onChange: (languages: string[]) => void;
};

const NewsSettingsLanguages = ({ selectedLanguages, isMultiple, onChange }: OwnProps) => {
  const lang = useLang();
  const [searchQuery, setSearchQuery] = useState('');

  const allOptions = useMemo(() => {
    const translatedNames = new Intl.DisplayNames([lang.code], { type: 'language' });
    return SUPPORTED_TRANSLATION_LANGUAGES.map((langCode: string) => {
      const label = translatedNames.of(langCode);
      const subLabel = new Intl.DisplayNames([langCode], { type: 'language' }).of(langCode);
      return label && subLabel ? { value: langCode, label, subLabel } : undefined;
    }).filter(Boolean) satisfies ItemPickerOption[];
  }, [lang.code]);

  const options = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return allOptions;

    return allOptions.filter(({ value, label, subLabel }) => (
      [value, label, subLabel].some((text) => text.toLowerCase().includes(query))
    ));
  }, [allOptions, searchQuery]);

  return (
    <div className={buildClassName(styles.content, styles.languages)}>
      <Island>
        <InputText
          value={searchQuery}
          placeholder={lang('Search')}
          noMargin
          onChange={(e) => setSearchQuery(e.currentTarget.value)}
        />
      </Island>
      <Island className={styles.languagesPicker}>
        {isMultiple ? (
          <ItemPicker
            items={options}
            selectedValues={selectedLanguages}
            filterValue={searchQuery}
            allowMultiple
            withDefaultPadding
            itemInputType="checkbox"
            onSelectedValuesChange={onChange}
            onFilterChange={setSearchQuery}
          />
        ) : (
          <ItemPicker
            items={options}
            selectedValue={selectedLanguages[0]}
            filterValue={searchQuery}
            withDefaultPadding
            itemInputType="radio"
            onSelectedValueChange={(value) => onChange([value])}
            onFilterChange={setSearchQuery}
          />
        )}
      </Island>
    </div>
  );
};

export default memo(NewsSettingsLanguages);
