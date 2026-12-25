import {
  memo, useCallback, useEffect, useRef, useState,
} from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type {
  ApiCountryCode, ApiFormattedText, ApiUser, ApiUserStatus,
} from '../../api/types';

import { getUserStatus } from '../../global/helpers';
import { selectUser, selectUserFullInfo, selectUserStatus } from '../../global/selectors';
import { IS_TOUCH_ENV } from '../../util/browser/windowEnvironment';
import buildClassName from '../../util/buildClassName';
import { formatPhoneNumberWithCode } from '../../util/phoneNumber';
import isSameFormattedText from '../../util/text/isSameFormattedText';
import trimFormattedText from '../../util/text/trimFormattedText';
import { DEFAULT_MAX_NOTE_LENGTH } from '../../limits';
import renderText from '../common/helpers/renderText';

import useCurrentOrPrev from '../../hooks/useCurrentOrPrev';
import useEffectWithPrevDeps from '../../hooks/useEffectWithPrevDeps';
import useFlag from '../../hooks/useFlag';
import useLang from '../../hooks/useLang';

import Avatar from '../common/Avatar';
import Button from '../ui/Button';
import Island, { IslandDescription } from '@gili/layout/Island';
import Modal, {
  ModalCloseButton,
  ModalHeader,
  ModalHeaderAction,
  ModalTitle,
} from '@gili/modal/Modal';
import FormattedTextInput, { BASIC_TEXT_FORMATS } from '@gili/primitives/FormattedTextInput';
import TextInput from '@gili/primitives/TextInput';
import CheckboxField from '@gili/templates/CheckboxField';

import styles from './NewContactModal.module.scss';

export type OwnProps = {
  isOpen: boolean;
  userId?: string;
  isByPhoneNumber?: boolean;
};

type StateProps = {
  user?: ApiUser;
  userStatus?: ApiUserStatus;
  phoneCodeList: ApiCountryCode[];
  contactNoteLimit: number;
  currentNote?: ApiFormattedText;
};

const NewContactModal = ({
  isOpen,
  userId,
  isByPhoneNumber,
  user,
  userStatus,
  phoneCodeList,
  contactNoteLimit,
  currentNote,
}: OwnProps & StateProps) => {
  const { updateContact, importContact, closeNewContactDialog } = getActions();

  const lang = useLang();
  const renderingUser = useCurrentOrPrev(user);
  const renderingIsByPhoneNumber = useCurrentOrPrev(isByPhoneNumber);
  const inputRef = useRef<HTMLInputElement>();

  const [isShown, markIsShown, unmarkIsShown] = useFlag();
  const [firstName, setFirstName] = useState<string>(renderingUser?.firstName ?? '');
  const [lastName, setLastName] = useState<string>(renderingUser?.lastName ?? '');
  const [phone, setPhone] = useState<string>(renderingUser?.phoneNumber ?? '');
  const [note, setNote] = useState<ApiFormattedText | undefined>();
  const [shouldSharePhoneNumber, setShouldSharePhoneNumber] = useState<boolean>(true);
  const canBeSubmitted = Boolean(firstName && (!isByPhoneNumber || phone));

  const noteSymbolsLeft = contactNoteLimit - (note?.text.length || 0);

  useEffect(() => {
    if (isOpen) {
      markIsShown();
      setFirstName(renderingUser?.firstName ?? '');
      setLastName(renderingUser?.lastName ?? '');
      setPhone(renderingUser?.phoneNumber ?? '');
    }
  }, [isOpen, markIsShown, renderingUser?.firstName, renderingUser?.lastName, renderingUser?.phoneNumber]);

  // On open the draft takes the saved note. Later a loaded or changed note replaces only an untouched draft
  useEffectWithPrevDeps(([prevIsOpen, prevNote]) => {
    if (!isOpen) return;

    if (!prevIsOpen) {
      setShouldSharePhoneNumber(true);
      setNote(currentNote);
    } else if (!isSameFormattedText(prevNote, currentNote)) {
      // A saved draft keeps the spaces that saving trimmed, so it is compared trimmed
      setNote((draft) => (
        isSameFormattedText(trimFormattedText(draft || { text: '' }), prevNote) ? currentNote : draft
      ));
    }
  }, [isOpen, currentNote]);

  useEffect(() => {
    if (!IS_TOUCH_ENV && isShown) {
      inputRef.current?.focus();
    }
  }, [isShown]);

  const handlePhoneChange = useCallback((value: string) => {
    setPhone(formatPhoneNumberWithCode(phoneCodeList, value));
  }, [phoneCodeList]);

  const handleClose = useCallback(() => {
    closeNewContactDialog();
    setFirstName('');
    setLastName('');
    setPhone('');
    setNote(undefined);
  }, [closeNewContactDialog]);

  const handleSubmit = useCallback(() => {
    const trimmedNote = note && trimFormattedText(note);
    const noteToSend = trimmedNote?.text ? trimmedNote : undefined;

    if (isByPhoneNumber || !userId) {
      importContact({
        firstName,
        lastName,
        phoneNumber: phone,
      });
    } else {
      updateContact({
        userId,
        firstName,
        lastName,
        shouldSharePhoneNumber,
        note: noteToSend,
      });
    }
  }, [firstName, importContact, isByPhoneNumber, lastName, note, phone, shouldSharePhoneNumber, updateContact, userId]);

  if (!isOpen && !isShown) {
    return undefined;
  }

  const header = (
    <ModalHeader>
      <ModalCloseButton />
      <ModalTitle noAutoFocus>{lang('NewContact')}</ModalTitle>
      <ModalHeaderAction>
        <Button
          color="primary"
          pill
          disabled={!canBeSubmitted}
          noForcedUpperCase
          size="smaller"
          onClick={handleSubmit}
        >
          {lang('Done')}
        </Button>
      </ModalHeaderAction>
    </ModalHeader>
  );

  function renderAddContact() {
    return (
      <>
        <div className={styles.profile} dir={lang.isRtl ? 'rtl' : undefined}>
          <Avatar
            size="jumbo"
            peer={renderingUser}
            text={`${firstName} ${lastName}`}
          />
          <div className={styles.profileInfo}>
            <p className={styles.phoneNumber}>
              {renderingUser?.phoneNumber
                ? formatPhoneNumberWithCode(phoneCodeList, renderingUser.phoneNumber)
                : lang('MobileHidden')}
            </p>
            <span className={styles.userStatus} dir="auto">
              {getUserStatus(lang, renderingUser!, userStatus)}
            </span>
          </div>
        </div>
        <Island>
          <TextInput
            ref={inputRef}
            value={firstName}
            label={lang('FirstName')}
            onChange={setFirstName}
          />
          <TextInput
            value={lastName}
            label={lang('LastName')}
            onChange={setLastName}
          />
        </Island>
        <IslandDescription>
          {renderText(
            lang('NewContactPhoneHiddenText', { user: renderingUser?.firstName || '' }),
            ['emoji', 'simple_markdown'],
          )}
        </IslandDescription>
        <Island>
          <FormattedTextInput
            id="user-note"
            label={lang('UserNoteTitle')}
            value={note}
            allowedFormats={BASIC_TEXT_FORMATS}
            maxLength={contactNoteLimit}
            maxLengthIndicator={noteSymbolsLeft.toString()}
            isMultiline
            withEmojiPicker
            onChange={setNote}
          />
        </Island>
        <IslandDescription>{lang('EditUserNoteHint')}</IslandDescription>
        <Island>
          <CheckboxField
            label={lang('NewContactShare')}
            checked={shouldSharePhoneNumber}
            onChange={setShouldSharePhoneNumber}
          />
        </Island>
        <IslandDescription>
          {renderText(lang('AddContactSharedContactExceptionInfo', { user: renderingUser?.firstName }))}
        </IslandDescription>
      </>
    );
  }

  function renderCreateContact() {
    return (
      <>
        <div className={buildClassName(styles.profile, styles.centered)}>
          <Avatar size="jumbo" text={`${firstName} ${lastName}`} />
        </div>
        <Island>
          <TextInput
            ref={inputRef}
            value={phone}
            inputMode="tel"
            label={lang('ContactPhone')}
            onChange={handlePhoneChange}
          />
          <TextInput
            value={firstName}
            label={lang('FirstName')}
            onChange={setFirstName}
          />
          <TextInput
            value={lastName}
            label={lang('LastName')}
            onChange={setLastName}
          />
        </Island>
      </>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      header={header}
      ariaLabel={lang('NewContact')}
      width="slim"
      onClose={handleClose}
      onCloseAnimationEnd={unmarkIsShown}
    >
      {renderingUser && renderAddContact()}
      {renderingIsByPhoneNumber && renderCreateContact()}
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { userId }): Complete<StateProps> => {
    const user = userId ? selectUser(global, userId) : undefined;
    const userFullInfo = userId ? selectUserFullInfo(global, userId) : undefined;
    const contactNoteLimit = global.appConfig?.contactNoteLimit || DEFAULT_MAX_NOTE_LENGTH;

    return {
      user,
      userStatus: userId ? selectUserStatus(global, userId) : undefined,
      phoneCodeList: global.countryList.phoneCodes,
      contactNoteLimit,
      currentNote: userFullInfo?.note,
    };
  },
)(NewContactModal));
