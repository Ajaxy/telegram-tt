import { getActions, withGlobal } from '../../../global';

import type { ApiContact, ApiCountryCode, ApiUser } from '../../../api/types';

import { getCanAddContact, getUserFullName } from '../../../global/helpers';
import { selectUser } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { copyTextToClipboard } from '../../../util/clipboard';
import { formatPhoneNumberWithCode } from '../../../util/phoneNumber';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Avatar from '../../common/Avatar';
import PeerColorWrapper from '../../common/PeerColorWrapper';
import Button from '../../ui/Button';

import styles from './Contact.module.scss';

type OwnProps = {
  contact: ApiContact;
  noUserColors?: boolean;
};

type StateProps = {
  user?: ApiUser;
  phoneCodeList: ApiCountryCode[];
};

const UNREGISTERED_CONTACT_ID = '0';

const Contact = ({
  contact, user, phoneCodeList, noUserColors,
}: OwnProps & StateProps) => {
  const {
    openChat, openAddContactDialog, showNotification, openChatWithInfo,
  } = getActions();
  const lang = useLang();

  const { phoneNumber, userId } = contact;
  const isRegistered = userId !== UNREGISTERED_CONTACT_ID;
  const canAddContact = isRegistered && user && getCanAddContact(user);

  const handleOpenChat = useLastCallback(() => {
    openChat({ id: userId });
  });

  const handleAddContact = useLastCallback(() => {
    openAddContactDialog({ userId: user?.id });
  });

  const handleClick = useLastCallback(() => {
    if (user) {
      openChatWithInfo({ id: userId });
    } else {
      copyTextToClipboard(phoneNumber);
      showNotification({
        message: {
          key: 'PhoneCopied',
          options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
        },
      });
    }
  });

  return (
    <PeerColorWrapper
      noUserColors={noUserColors}
      peer={user}
      emojiIconClassName={styles.emojiIconBackground}
      className={buildClassName(styles.root, 'Contact')}
    >
      <div className={styles.infoContainer} onClick={handleClick}>
        <Avatar size="medium" peer={user} text={getContactName(contact)} />
        <div className={styles.info}>
          <div className={buildClassName(styles.name, 'contact-name')}>
            {user ? getUserFullName(lang, user) : getContactName(contact)}
          </div>
          <div className={buildClassName(styles.phone, 'contact-phone')}>
            {formatPhoneNumberWithCode(phoneCodeList, phoneNumber)}
          </div>
        </div>
      </div>
      {isRegistered && (
        <>
          <div className={styles.divider} />
          <div className={buildClassName(styles.buttons, 'contact-buttons')}>
            <Button
              isText
              color="translucent"
              ripple
              size="tiny"
              onClick={handleOpenChat}
              className={buildClassName(styles.button, 'contact-button')}
            >
              {lang('Message')}
            </Button>
            {canAddContact && (
              <Button
                isText
                color="translucent"
                ripple
                size="tiny"
                onClick={handleAddContact}
                className={buildClassName(styles.button, 'contact-button')}
              >
                {lang('Add')}
              </Button>
            )}
          </div>
        </>
      )}
    </PeerColorWrapper>
  );
};

function getContactName(contact: ApiContact) {
  if (contact.firstName && contact.lastName) {
    return `${contact.firstName} ${contact.lastName}`;
  }

  if (contact.firstName) {
    return contact.firstName;
  }

  if (contact.lastName) {
    return contact.lastName;
  }

  return '';
}

export default withGlobal<OwnProps>((global, { contact }): Complete<StateProps> => {
  const {
    countryList: { phoneCodes: phoneCodeList },
  } = global;
  const user = selectUser(global, contact.userId);

  return {
    user,
    phoneCodeList,
  };
})(Contact);
