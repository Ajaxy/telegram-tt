import { memo, useMemo } from '../../../lib/teact/teact';

import useLang from '../../../hooks/useLang';

import TableAboutModal, { type TableAboutData } from '../../modals/common/TableAboutModal';
import SpeechInfoHero from './SpeechInfoHero';

import styles from './SpeechInfoModal.module.scss';

type OwnProps = {
  isOpen: boolean;
  onClose: NoneToVoidFunction;
};

// As in the other clients: what "Learn More" under on-device recognition opens
const SpeechInfoModal = ({ isOpen, onClose }: OwnProps) => {
  const lang = useLang();

  const listItemData = useMemo(() => [
    ['lock', lang('SpeechInfoPrivateTitle'), lang('SpeechInfoPrivateText')],
    ['ai', lang('SpeechInfoModelsTitle'), lang('SpeechInfoModelsText')],
    ['download', lang('SpeechInfoCompactTitle'), lang('SpeechInfoCompactText')],
  ] satisfies TableAboutData, [lang]);

  return (
    <TableAboutModal
      isOpen={isOpen}
      header={(
        <div className="flex-column-centered">
          <SpeechInfoHero />
          <h3 className={styles.title}>{lang('SpeechInfoTitle')}</h3>
          <p className={styles.text}>{lang('SpeechInfoText')}</p>
        </div>
      )}
      listItemData={listItemData}
      buttonText={lang('Understood', undefined, { withNodes: true })}
      onClose={onClose}
    />
  );
};

export default memo(SpeechInfoModal);
