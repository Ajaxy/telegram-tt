import type { TeactNode } from '../../../lib/teact/teact';
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type {
  ApiChat, ApiCountry, ApiFormattedText, ApiNewPoll,
} from '../../../api/types';
import type { TabState } from '../../../global/types';
import type { MessageList } from '../../../types';
import type { IconName } from '../../../types/icons';
import { ApiMessageEntityTypes, MAIN_THREAD_ID } from '../../../api/types';

import { requestMeasure } from '../../../lib/fasterdom/fasterdom';
import { isChatChannel } from '../../../global/helpers';
import { getChatNotifySettings } from '../../../global/helpers/notifications';
import { getPeerTitle } from '../../../global/helpers/peers';
import {
  selectChat,
  selectNotifyDefaults,
  selectNotifyException,
  selectPeerPaidMessagesStars,
  selectTabState,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { formatShortDuration } from '../../../util/dates/duration';
import { DAY, HOUR } from '../../../util/dates/units';
import focusEditableElement from '../../../util/focusEditableElement';
import { generateUniqueNumberId } from '../../../util/generateUniqueId';
import { formatDateTime, secondsToDate } from '../../../util/localization/dateFormat';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';
import { getServerTime } from '../../../util/serverTime';
import trimFormattedText from '../../../util/text/trimFormattedText';

import useContextMenuHandlers from '../../../hooks/useContextMenuHandlers';
import useFlag from '../../../hooks/useFlag';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useReorderableList from '../../../hooks/useReorderableList';
import useSchedule from '../../../hooks/useSchedule';
import usePaidMessageConfirmation from '../../middle/composer/hooks/usePaidMessageConfirmation';

import CalendarModal from '../../common/CalendarModal.async';
import CountryPickerModal from '../../common/CountryPickerModal.async';
import Icon from '../../common/icons/Icon';
import PaymentMessageConfirmDialog from '../../common/PaymentMessageConfirmDialog';
import CustomSendMenu from '../../middle/composer/CustomSendMenu.async';
import Button from '../../ui/Button';
import Menu from '../../ui/Menu';
import MenuItem from '../../ui/MenuItem';
import Control, {
  ControlAfter,
  ControlDescription,
  ControlIcon,
  ControlLabel,
} from '@gili/layout/Control';
import Interactive from '@gili/layout/Interactive';
import Island, {
  IslandDescription,
  IslandTitle,
} from '@gili/layout/Island';
import Modal, {
  ModalCloseButton,
  ModalHeader,
  ModalHeaderAction,
  ModalTitle,
} from '@gili/modal/Modal';
import Checkbox from '@gili/primitives/Checkbox';
import FormattedTextInput, { CUSTOM_EMOJI_FORMATS } from '@gili/primitives/FormattedTextInput';
import Radio from '@gili/primitives/Radio';
import Switch from '@gili/primitives/Switch';

import styles from './PollModal.module.scss';

const PAYMENT_DIALOG_KEY = 'poll';
const MAX_OPTION_LENGTH = 100;
const MAX_QUESTION_LENGTH = 255;
const MAX_SOLUTION_LENGTH = 200;
// As in tdesktop, which allows inline code in the explanation on top of the basic styles
const SOLUTION_FORMATS: readonly ApiMessageEntityTypes[] = [
  ApiMessageEntityTypes.Bold,
  ApiMessageEntityTypes.Italic,
  ApiMessageEntityTypes.Underline,
  ApiMessageEntityTypes.Strike,
  ApiMessageEntityTypes.Code,
  ApiMessageEntityTypes.Spoiler,
  ApiMessageEntityTypes.CustomEmoji,
];
const EMPTY_TEXT: ApiFormattedText = { text: '' };
const MIN_OPTIONS_COUNT = 1;
const MIN_QUIZ_OPTIONS_COUNT = 2;

const CLOSE_PERIOD_OPTIONS = [
  HOUR,
  3 * HOUR,
  8 * HOUR,
  DAY,
  3 * DAY,
];

const ICON_COLORS = {
  anonymous: '#0a84ff',
  multiple: '#ffb300',
  quiz: '#34c759',
  addAnswers: '#2faeff',
  revote: '#6a5cff',
  shuffle: '#b75bff',
  duration: '#ff5e3a',
  results: '#3a8cff',
} as const;

export type OwnProps = {
  modal: NonNullable<TabState['pollModal']>;
  isOpen: boolean;
};

type StateProps = {
  chat?: ApiChat;
  isChannel?: boolean;
  pollMaxAnswers: number;
  pollClosePeriodMax: number;
  pollCountriesMax: number;
  phoneCountryIso2?: string;
  countryList: ApiCountry[];
  paidMessagesStars?: number;
  paymentMessageConfirmDialogKey?: string;
  starsBalance: number;
  isStarsBalanceModalOpen: boolean;
  isSilentPosting?: boolean;
};

type SettingRowProps = {
  iconName?: IconName;
  iconBackgroundColor?: string;
  label: TeactNode;
  description?: TeactNode;
  checked: boolean;
  disabled?: boolean;
  locked?: boolean;
  onChange: (checked: boolean) => void;
};

type ValueRowProps = {
  iconName?: IconName;
  iconBackgroundColor?: string;
  label: TeactNode;
  value: TeactNode;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
};

type PollOption = {
  id: string;
  value?: ApiFormattedText;
};

const PollModal = ({
  modal,
  isOpen,
  chat,
  isChannel,
  pollMaxAnswers,
  pollClosePeriodMax,
  pollCountriesMax,
  phoneCountryIso2,
  countryList,
  paidMessagesStars,
  paymentMessageConfirmDialogKey,
  starsBalance,
  isStarsBalanceModalOpen,
  isSilentPosting,
}: OwnProps & StateProps) => {
  const {
    closePollModal,
    sendMessage,
    showNotification,
  } = getActions();

  const lang = useLang();

  const mainButtonRef = useRef<HTMLButtonElement>();
  const optionListRef = useRef<HTMLDivElement>();
  const durationMenuRef = useRef<HTMLDivElement>();

  const [question, setQuestion] = useState<ApiFormattedText | undefined>();
  const [description, setDescription] = useState<ApiFormattedText | undefined>();
  const [options, setOptions] = useState<PollOption[]>(() => [createPollOption()]);
  const [isPublic, setIsPublic] = useState(true);
  const [isMultipleAnswers, setIsMultipleAnswers] = useState(true);
  const [isQuizMode, setIsQuizMode] = useState(Boolean(modal.isQuiz));
  const [correctAnswerIds, setCorrectAnswerIds] = useState<string[]>([]);
  const [solution, setSolution] = useState<ApiFormattedText | undefined>();
  const [canAddAnswers, setCanAddAnswers] = useState(true);
  const [canRevote, setCanRevote] = useState(true);
  const [shouldShuffleAnswers, setShouldShuffleAnswers] = useState(false);
  const [isRestrictedToSubscribers, setIsRestrictedToSubscribers] = useState(false);
  const [selectedCountryIds, setSelectedCountryIds] = useState<string[] | undefined>();
  const [closePeriod, setClosePeriod] = useState<number | undefined>();
  const [closeDate, setCloseDate] = useState<number | undefined>();
  const [durationAnchorAt, setDurationAnchorAt] = useState(() => getServerTime());
  const [shouldHideResultsUntilClose, setShouldHideResultsUntilClose] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [isCloseDatePickerOpen, setIsCloseDatePickerOpen] = useState(false);

  const [requestCalendar, calendar] = useSchedule();
  const [isCountryPickerModalOpen, openCountryPickerModal, closeCountryPickerModal] = useFlag();

  const {
    isContextMenuOpen: isCustomSendMenuOpen,
    handleContextMenu,
    handleContextMenuClose,
    handleContextMenuHide,
  } = useContextMenuHandlers(mainButtonRef, !isOpen || modal.messageListType === 'scheduled');

  const {
    isContextMenuOpen: isDurationMenuOpen,
    handleContextMenu: handleDurationMenuOpen,
    handleContextMenuClose: handleDurationMenuClose,
    handleContextMenuHide: handleDurationMenuHide,
  } = useContextMenuHandlers(durationMenuRef, !isOpen);

  const {
    closeConfirmDialog,
    dialogHandler,
    shouldAutoApprove,
    setAutoApprove,
    handleWithConfirmation,
    cancelWaitingForStars,
  } = usePaidMessageConfirmation(
    PAYMENT_DIALOG_KEY,
    modal.chatId,
    paidMessagesStars || 0,
    isStarsBalanceModalOpen,
    starsBalance,
    true,
  );

  useEffect(() => {
    if (!isChannel) {
      setIsRestrictedToSubscribers(false);
      setSelectedCountryIds(undefined);
      return;
    }

    setIsPublic(false);
    setCanAddAnswers(false);
  }, [isChannel]);

  useEffect(() => {
    if (isQuizMode || !isPublic) {
      setCanAddAnswers(false);
    }
  }, [isPublic, isQuizMode]);

  useEffect(() => {
    if (closePeriod || closeDate) {
      return;
    }

    setShouldHideResultsUntilClose(false);
  }, [closeDate, closePeriod]);

  useEffect(() => {
    if (!isMultipleAnswers && correctAnswerIds.length > 1) {
      setCorrectAnswerIds(correctAnswerIds.slice(0, 1));
    }
  }, [correctAnswerIds, isMultipleAnswers]);

  const filledOptions = useMemo(() => {
    return options.map((option) => ({
      id: option.id,
      text: trimFormattedText(option.value || EMPTY_TEXT),
    })).filter(({ text }) => Boolean(text.text));
  }, [options]);

  const correctAnswerPositions = useMemo(() => {
    return correctAnswerIds.reduce<number[]>((result, id) => {
      const answerIndex = filledOptions.findIndex((option) => option.id === id);

      if (answerIndex >= 0) {
        result.push(answerIndex);
      }

      return result;
    }, []);
  }, [correctAnswerIds, filledOptions]);

  const reorderableOptionIds = useMemo(() => {
    return filledOptions.map(({ id }) => id);
  }, [filledOptions]);

  const trimmedQuestion = useMemo(() => trimFormattedText(question || EMPTY_TEXT), [question]);
  const isInScheduledList = modal.messageListType === 'scheduled';
  const canSchedule = Boolean(!paidMessagesStars && !chat?.isMonoforum);
  const isCorrectAnswerInvalid = hasSubmitted && isQuizMode && !correctAnswerPositions.length;
  const isAddAnswersDisabled = isQuizMode || !isPublic;
  const minOptionsCount = isQuizMode ? MIN_QUIZ_OPTIONS_COUNT : MIN_OPTIONS_COUNT;
  const remainingOptionsCount = Math.max(pollMaxAnswers - filledOptions.length, 0);
  const hasCountryLimit = selectedCountryIds !== undefined;
  const selectedCountriesCount = selectedCountryIds?.length || 0;
  const isSendDisabled = !trimmedQuestion.text
    || filledOptions.length < minOptionsCount
    || (isQuizMode && !correctAnswerPositions.length)
    || (hasCountryLimit && !selectedCountriesCount);

  const hasLimitedDuration = closePeriod !== undefined || closeDate !== undefined;
  const closeDateLabel = closeDate !== undefined
    ? formatDateTime(lang, secondsToDate(closeDate), { date: 'short', time: 'short' })
    : closePeriod !== undefined
      ? formatShortDuration(lang, closePeriod)
      : lang('PollSelectCloseDate');
  const selectedCountriesLabel = useMemo(() => {
    if (!selectedCountriesCount) {
      return lang('PollChooseCountry');
    }

    if (selectedCountriesCount === 1) {
      const selectedCountryId = selectedCountryIds![0];
      const country = countryList.find(({ iso2 }) => iso2 === selectedCountryId);

      return country?.defaultName || selectedCountryId;
    }

    return lang('PollCountriesCount', { count: selectedCountriesCount }, { pluralValue: selectedCountriesCount });
  }, [countryList, lang, selectedCountriesCount, selectedCountryIds]);
  const maxCloseDateAt = (durationAnchorAt + pollClosePeriodMax) * 1000;
  const closeDatePickerSelectedAt = closeDate !== undefined
    ? closeDate * 1000
    : (durationAnchorAt + (closePeriod || DAY)) * 1000;
  const messageList: MessageList = {
    chatId: modal.chatId,
    threadId: modal.threadId || MAIN_THREAD_ID,
    type: modal.messageListType === 'scheduled' ? 'scheduled' : 'thread',
  };

  const handleClose = useLastCallback(() => {
    cancelWaitingForStars();
    closePollModal();
  });

  const handleReorderOptions = useLastCallback((optionIds: string[]) => {
    setOptions((currentOptions) => {
      const optionsById = new Map(currentOptions.map((option) => [option.id, option]));
      const nextOptions = optionIds.reduce<PollOption[]>((result, id) => {
        const option = optionsById.get(id);

        if (option) {
          result.push(option);
        }

        return result;
      }, []);

      return normalizeOptions(nextOptions, pollMaxAnswers);
    });
  });

  const {
    draggedId: draggedOptionId,
    getRowProps: getReorderableRowProps,
    getDragElementProps: getReorderableDragElementProps,
    getHandleProps: getReorderableHandleProps,
    getPlaceholderStyle: getReorderablePlaceholderStyle,
    getDragStyle: getReorderableDragStyle,
  } = useReorderableList({
    itemIds: reorderableOptionIds,
    withAutoscroll: true,
    onReorder: handleReorderOptions,
  });

  const updateOption = useLastCallback((id: string, value: ApiFormattedText) => {
    const nextOptions = options.map((option) => (
      option.id === id ? { ...option, value } : option
    ));

    setOptions(normalizeOptions(nextOptions, pollMaxAnswers));
  });

  const handleRemoveOption = useLastCallback((id: string) => {
    const nextOptions = normalizeOptions(options.filter((option) => option.id !== id), pollMaxAnswers);
    setOptions(nextOptions);
    setCorrectAnswerIds(correctAnswerIds.filter((correctAnswerId) => correctAnswerId !== id));
  });

  const handleToggleCorrectAnswer = useLastCallback((id: string) => {
    if (!isMultipleAnswers) {
      setCorrectAnswerIds([id]);
      return;
    }

    setCorrectAnswerIds((prevCorrectAnswers) => (
      prevCorrectAnswers.includes(id)
        ? prevCorrectAnswers.filter((currentId) => currentId !== id)
        : [...prevCorrectAnswers, id]
    ));
  });

  const handleOptionSubmit = useLastCallback(() => {
    const inputs = optionListRef.current?.querySelectorAll<HTMLElement>('[role="textbox"]');
    const lastInput = inputs?.[inputs.length - 1];

    if (!lastInput) {
      return;
    }

    requestMeasure(() => {
      focusEditableElement(lastInput, true, true);
    });
  });

  const handleQuizModeChange = useLastCallback((checked: boolean) => {
    setIsQuizMode(checked);
  });

  const handleMultipleAnswersChange = useLastCallback((checked: boolean) => {
    setIsMultipleAnswers(checked);
  });

  const handleCountryLimitChange = useLastCallback((checked: boolean) => {
    if (!checked) {
      setSelectedCountryIds(undefined);
      return;
    }

    setSelectedCountryIds(phoneCountryIso2 ? [phoneCountryIso2] : MEMO_EMPTY_ARRAY);
  });

  const handleCountrySelectionSubmit = useLastCallback((countryIds: string[]) => {
    setSelectedCountryIds(countryIds);
  });

  const handleCountrySelectionLimit = useLastCallback((selectionLimit: number) => {
    showNotification({
      message: {
        key: 'PollCountriesLimit',
        variables: { count: selectionLimit },
        options: {
          pluralValue: selectionLimit,
          withNodes: true,
          withMarkdown: true,
          renderTextFilters: ['br', 'links'],
        },
      },
    });
  });

  const handleLimitedDurationChange = useLastCallback((checked: boolean) => {
    if (!checked) {
      setClosePeriod(undefined);
      setCloseDate(undefined);
      setShouldHideResultsUntilClose(false);
      return;
    }

    const nowAt = Math.floor(Date.now() / 1000);
    setDurationAnchorAt(nowAt);
    setClosePeriod(DAY);
    setCloseDate(undefined);
  });

  const handleCloseDateSave = useLastCallback((date: Date) => {
    setClosePeriod(undefined);
    setCloseDate(Math.round(date.getTime() / 1000));
    setIsCloseDatePickerOpen(false);
  });

  const handleCloseCloseDatePicker = useLastCallback(() => {
    setIsCloseDatePickerOpen(false);
  });

  const handleOpenCloseDatePicker = useLastCallback(() => {
    setDurationAnchorAt(Math.floor(Date.now() / 1000));
    setIsCloseDatePickerOpen(true);
  });

  const handleSelectClosePeriod = useLastCallback((period: number) => {
    setClosePeriod(period);
    setCloseDate(undefined);
  });

  const buildPoll = useLastCallback((): ApiNewPoll | undefined => {
    const normalizedOptions = normalizeOptions(
      options.map((option) => ({
        ...option,
        value: option.value && trimFormattedText(option.value),
      })),
      pollMaxAnswers,
    );

    setQuestion(trimmedQuestion);
    setOptions(normalizedOptions);
    setHasSubmitted(true);

    if (!trimmedQuestion.text || filledOptions.length < minOptionsCount) {
      return undefined;
    }

    if (isQuizMode && !correctAnswerPositions.length) {
      return undefined;
    }

    if (hasCountryLimit && !selectedCountriesCount) {
      return undefined;
    }

    const answers = filledOptions.map(({ text }, index) => ({
      text,
      option: String(index),
    }));
    const trimmedSolution = isQuizMode ? trimFormattedText(solution || EMPTY_TEXT) : undefined;

    const payload: ApiNewPoll = {
      summary: {
        id: generateUniqueNumberId().toString(),
        hash: '0',
        question: trimmedQuestion,
        answers,
        isPublic: !isChannel && isPublic ? true : undefined,
        isMultipleChoice: isMultipleAnswers ? true : undefined,
        isQuiz: isQuizMode ? true : undefined,
        canAddAnswers: !isChannel && isPublic && canAddAnswers ? true : undefined,
        isRevoteDisabled: !canRevote ? true : undefined,
        shouldShuffleAnswers: shouldShuffleAnswers ? true : undefined,
        isRestrictedToSubscribers: isChannel && isRestrictedToSubscribers ? true : undefined,
        allowedCountryCodes: isChannel && selectedCountryIds?.length ? selectedCountryIds : undefined,
        shouldHideResultsUntilClose: shouldHideResultsUntilClose ? true : undefined,
        closePeriod,
        closeDate,
        isCreator: true,
      },
      correctAnswers: isQuizMode ? correctAnswerPositions : undefined,
      solution: trimmedSolution?.text,
      solutionEntities: trimmedSolution?.entities,
    };

    return payload;
  });

  const submitPoll = useLastCallback((
    poll: ApiNewPoll,
    isSilent?: boolean,
    scheduledAt?: number,
    scheduleRepeatPeriod?: number,
  ) => {
    sendMessage({
      messageList,
      text: description?.text,
      entities: description?.entities,
      poll,
      confirmedStars: paidMessagesStars || 0,
      isSilent: scheduledAt ? undefined : (isSilent || isSilentPosting),
      scheduledAt,
      scheduleRepeatPeriod,
    });
    closePollModal();
  });

  const handleSendNow = useLastCallback((isSilent?: boolean) => {
    const poll = buildPoll();

    if (!poll) {
      return;
    }

    handleWithConfirmation(submitPoll, poll, isSilent);
  });

  const handleSendScheduled = useLastCallback((scheduledAt: number, scheduleRepeatPeriod?: number) => {
    const poll = buildPoll();

    if (!poll) {
      return;
    }

    handleWithConfirmation(submitPoll, poll, undefined, scheduledAt, scheduleRepeatPeriod);
  });

  const handlePrimarySend = useLastCallback(() => {
    if (isInScheduledList) {
      requestCalendar(handleSendScheduled);
      return;
    }

    handleSendNow();
  });

  const handleSilentSend = useLastCallback(() => {
    handleSendNow(true);
  });

  const handleScheduleSend = useLastCallback(() => {
    requestCalendar(handleSendScheduled);
  });

  const renderHeader = useMemo(() => (
    <ModalHeader>
      <ModalCloseButton />
      <ModalTitle>{lang('NewPoll')}</ModalTitle>
      <ModalHeaderAction>
        <Button
          ref={mainButtonRef}
          color="primary"
          pill
          disabled={isSendDisabled}
          noForcedUpperCase
          size="smaller"
          onClick={handlePrimarySend}
          onContextMenu={!isInScheduledList ? handleContextMenu : undefined}
        >
          {lang('Send')}
        </Button>
        {!isInScheduledList && (
          <CustomSendMenu
            isOpen={isCustomSendMenuOpen}
            canSchedule={canSchedule}
            onSendSilent={handleSilentSend}
            onSendSchedule={handleScheduleSend}
            onClose={handleContextMenuClose}
            onCloseAnimationEnd={handleContextMenuHide}
          />
        )}
      </ModalHeaderAction>
    </ModalHeader>
  ), [canSchedule, handleContextMenu, handleContextMenuClose, handleContextMenuHide,
    isCustomSendMenuOpen, isInScheduledList, isSendDisabled, lang]);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleClose}
        header={renderHeader}
        ariaLabel={lang('NewPoll')}
        width="slim"
      >
        <IslandTitle>{lang('PollModalQuestionTitle')}</IslandTitle>
        <Island>
          <FormattedTextInput
            label={lang('AskAQuestion')}
            value={question}
            allowedFormats={CUSTOM_EMOJI_FORMATS}
            maxLength={MAX_QUESTION_LENGTH}
            autoFocus
            withEmojiPicker
            error={hasSubmitted && !trimmedQuestion.text ? lang('PollsChooseQuestion') : undefined}
            onChange={setQuestion}
          />
          <FormattedTextInput
            label={lang('DescriptionOptionalPlaceholder')}
            value={description}
            allowedFormats={CUSTOM_EMOJI_FORMATS}
            withEmojiPicker
            onChange={setDescription}
          />
        </Island>

        <IslandTitle>{lang('PollModalOptionsTitle')}</IslandTitle>
        <Island ref={optionListRef} className={styles.optionList} teactFastList>
          {options.map((option, index) => {
            const isFilledOption = Boolean(option.value?.text.trim());
            const isAddOptionRow = !isFilledOption && index === options.length - 1;
            const isCorrectAnswerChecked = correctAnswerIds.includes(option.id);
            const shouldShowRemoveButton = options.length > 1 && !isAddOptionRow;
            const shouldShowOptionError = hasSubmitted && !filledOptions.length && index === 0;
            const rowProps = isFilledOption ? getReorderableRowProps(option.id) : undefined;
            const handleProps = isFilledOption ? getReorderableHandleProps(option.id) : undefined;
            const dragElementProps = isFilledOption ? getReorderableDragElementProps(option.id) : undefined;
            const placeholderStyle = isFilledOption ? getReorderablePlaceholderStyle(option.id) : undefined;
            const dragStyle = isFilledOption ? getReorderableDragStyle(option.id) : undefined;

            return (
              <div
                key={option.id}
                ref={rowProps?.ref}
                className={styles.optionRowFrame}
                style={placeholderStyle}
              >
                <div
                  ref={dragElementProps?.ref}
                  style={dragStyle}
                  className={buildClassName(
                    styles.optionRow,
                    isAddOptionRow && styles.optionRowAdd,
                    draggedOptionId === option.id && styles.optionRowDragging,
                  )}
                >
                  <div
                    className={buildClassName(
                      styles.optionLeadingIcon,
                      isAddOptionRow && styles.optionLeadingIconAdd,
                      isFilledOption && styles.optionDragHandle,
                    )}
                    role={handleProps?.role}
                    tabIndex={handleProps?.tabIndex}
                    aria-label={isFilledOption ? lang('DragToSortAria') : undefined}
                    onMouseDown={handleProps?.onMouseDown}
                    onTouchStart={handleProps?.onTouchStart}
                    onKeyDown={handleProps?.onKeyDown}
                    ref={handleProps?.ref}
                  >
                    <Icon
                      name={isAddOptionRow ? 'add' : 'hamburger'}
                      className={styles.optionLeadingIconGlyph}
                    />
                  </div>
                  {isQuizMode && (
                    <div className={styles.optionSelector}>
                      {isMultipleAnswers ? (
                        <Checkbox
                          checked={isCorrectAnswerChecked}
                          disabled={isAddOptionRow}
                          isInvalid={isCorrectAnswerInvalid && !isCorrectAnswerChecked && !isAddOptionRow}
                          onChange={() => handleToggleCorrectAnswer(option.id)}
                        />
                      ) : (
                        <Radio
                          value={option.id}
                          checked={isCorrectAnswerChecked}
                          disabled={isAddOptionRow}
                          className={isCorrectAnswerInvalid && !isCorrectAnswerChecked && !isAddOptionRow
                            ? styles.optionRadioInvalid
                            : undefined}
                          onChange={() => handleToggleCorrectAnswer(option.id)}
                        />
                      )}
                    </div>
                  )}
                  <FormattedTextInput
                    className={styles.optionInput}
                    placeholder={isAddOptionRow ? lang('CreatePollAddOption') : lang('OptionHint')}
                    value={option.value}
                    allowedFormats={CUSTOM_EMOJI_FORMATS}
                    maxLength={MAX_OPTION_LENGTH}
                    withEmojiPicker
                    error={shouldShowOptionError ? lang('PollsChooseAnswers') : undefined}
                    onChange={(value) => updateOption(option.id, value)}
                    onSubmit={handleOptionSubmit}
                  />
                  {shouldShowRemoveButton && (
                    <Button
                      round
                      size="tiny"
                      color="translucent"
                      className={styles.optionRemove}
                      ariaLabel={lang('Delete')}
                      iconName="close"
                      onClick={() => handleRemoveOption(option.id)}
                    />
                  )}
                </div>
              </div>
            );
          })}
          {isCorrectAnswerInvalid && (
            <IslandDescription key="correct-answer-error" className={styles.errorDescription}>
              {lang('PollsChooseCorrect')}
            </IslandDescription>
          )}
        </Island>
        <IslandDescription>
          {remainingOptionsCount > 0 ? (
            lang('PollModalAddMoreText', { count: remainingOptionsCount }, { pluralValue: remainingOptionsCount })
          ) : lang('PollModalAddNoMore')}
        </IslandDescription>

        <IslandTitle>{lang('PollModalSettingsTitle')}</IslandTitle>
        <Island>
          {!isChannel && (
            <SettingRow
              iconName="eye"
              iconBackgroundColor={ICON_COLORS.anonymous}
              label={lang('PollAnswersVisible')}
              description={lang('PollAnswersVisibleDescription')}
              checked={isPublic}
              onChange={setIsPublic}
            />
          )}
          <SettingRow
            iconName="choice-selected"
            iconBackgroundColor={ICON_COLORS.multiple}
            label={lang('PollMultiple')}
            description={lang('PollMultipleDescription')}
            checked={isMultipleAnswers}
            onChange={handleMultipleAnswersChange}
          />
          {!isChannel && (
            <SettingRow
              iconName="add-filled"
              iconBackgroundColor={ICON_COLORS.addAnswers}
              label={lang('PollAllowAddingAnswers')}
              description={lang('PollAllowAddingAnswersDescription')}
              checked={canAddAnswers}
              disabled={isAddAnswersDisabled}
              locked={isAddAnswersDisabled}
              onChange={setCanAddAnswers}
            />
          )}
          <SettingRow
            iconName="reload"
            iconBackgroundColor={ICON_COLORS.revote}
            label={lang('PollAllowVoteChanges')}
            description={lang('PollAllowVoteChangesDescription')}
            checked={canRevote}
            onChange={setCanRevote}
          />
          <SettingRow
            iconName="replace-round"
            iconBackgroundColor={ICON_COLORS.shuffle}
            label={lang('PollRandomOrder')}
            description={lang('PollRandomOrderDescription')}
            checked={shouldShuffleAnswers}
            onChange={setShouldShuffleAnswers}
          />
          <SettingRow
            iconName="check-filled"
            iconBackgroundColor={ICON_COLORS.quiz}
            label={lang('PollQuiz')}
            description={lang('PollQuizDescription')}
            checked={isQuizMode}
            onChange={handleQuizModeChange}
          />
          <SettingRow
            iconName="timer-filled"
            iconBackgroundColor={ICON_COLORS.duration}
            label={lang('PollLimitedDuration')}
            description={lang('PollLimitedDurationDescription')}
            checked={hasLimitedDuration}
            onChange={handleLimitedDurationChange}
          />
          {hasLimitedDuration ? (
            <>
              <div ref={durationMenuRef} className={styles.durationMenuWrapper}>
                <ValueRow
                  label={lang('PollDuration')}
                  value={closeDateLabel}
                  onClick={handleDurationMenuOpen}
                />
                <Menu
                  isOpen={isDurationMenuOpen}
                  className={buildClassName('with-menu-transitions', styles.durationMenu)}
                  positionX="right"
                  positionY="bottom"
                  autoClose
                  onClose={handleDurationMenuClose}
                  onCloseAnimationEnd={handleDurationMenuHide}
                >
                  {CLOSE_PERIOD_OPTIONS.map((period) => (
                    <MenuItem
                      key={period}
                      disabled={period > pollClosePeriodMax}
                      onClick={() => handleSelectClosePeriod(period)}
                    >
                      {formatShortDuration(lang, period)}
                    </MenuItem>
                  ))}
                  <MenuItem onClick={handleOpenCloseDatePicker}>
                    {lang('PollDurationOther')}
                  </MenuItem>
                </Menu>
              </div>
              <SettingRow
                label={lang('PollHideResultsUntilClose')}
                checked={shouldHideResultsUntilClose}
                onChange={setShouldHideResultsUntilClose}
              />
            </>
          ) : undefined}
          {isChannel && (
            <>
              <SettingRow
                iconName="user-filled"
                iconBackgroundColor={ICON_COLORS.anonymous}
                label={lang('PollRestrictToSubscribers')}
                description={lang('PollRestrictToSubscribersDescription')}
                checked={isRestrictedToSubscribers}
                onChange={setIsRestrictedToSubscribers}
              />
              <SettingRow
                iconName="flag-filled"
                iconBackgroundColor={ICON_COLORS.multiple}
                label={lang('PollLimitByCountry')}
                description={lang('PollLimitByCountryDescription')}
                checked={hasCountryLimit}
                onChange={handleCountryLimitChange}
              />
              {hasCountryLimit ? (
                <ValueRow
                  label={lang('PollAllowedCountries')}
                  value={selectedCountriesLabel}
                  onClick={openCountryPickerModal}
                />
              ) : undefined}
            </>
          )}
        </Island>

        {isQuizMode && (
          <>
            <IslandTitle>{lang('PollsSolutionTitle')}</IslandTitle>
            <Island>
              <FormattedTextInput
                label={lang('PollsSolutionTitle')}
                value={solution}
                allowedFormats={SOLUTION_FORMATS}
                maxLength={MAX_SOLUTION_LENGTH}
                isMultiline
                withEmojiPicker
                onChange={setSolution}
              />
            </Island>
            <IslandDescription>{lang('CreatePollExplanationInfo')}</IslandDescription>
          </>
        )}
      </Modal>
      {calendar}
      <CalendarModal
        isOpen={isCloseDatePickerOpen}
        selectedAt={closeDatePickerSelectedAt}
        maxAt={maxCloseDateAt}
        isFutureMode
        withTimePicker
        submitButtonLabel={lang('Save')}
        onClose={handleCloseCloseDatePicker}
        onSubmit={handleCloseDateSave}
      />
      <CountryPickerModal
        isOpen={isCountryPickerModalOpen}
        onClose={closeCountryPickerModal}
        countryList={countryList}
        title={lang('PollAllowedCountries')}
        initialSelectedCountryIds={selectedCountryIds}
        selectionLimit={pollCountriesMax}
        emptySelectionMessage={lang('PollChooseCountry')}
        onSubmit={handleCountrySelectionSubmit}
        onSelectionLimit={handleCountrySelectionLimit}
      />
      <PaymentMessageConfirmDialog
        isOpen={paymentMessageConfirmDialogKey === PAYMENT_DIALOG_KEY}
        onClose={closeConfirmDialog}
        userName={chat ? getPeerTitle(lang, chat) : undefined}
        messagePriceInStars={paidMessagesStars || 0}
        messagesCount={1}
        shouldAutoApprove={shouldAutoApprove}
        setAutoApprove={setAutoApprove}
        confirmHandler={dialogHandler}
      />
    </>
  );
};

const SettingRow = ({
  iconName,
  iconBackgroundColor,
  label,
  description,
  checked,
  disabled,
  locked,
  onChange,
}: SettingRowProps) => {
  return (
    <Interactive asLabel clickable disabled={disabled}>
      <Control inputEnd>
        <Switch checked={checked} disabled={disabled} locked={locked} onChange={onChange} />
        <ControlIcon iconName={iconName} backgroundColor={iconBackgroundColor} />
        <ControlLabel>{label}</ControlLabel>
        {description !== undefined ? (
          <ControlDescription>{description}</ControlDescription>
        ) : undefined}
      </Control>
    </Interactive>
  );
};

const ValueRow = ({
  iconName,
  iconBackgroundColor,
  label,
  value,
  onClick,
}: ValueRowProps) => {
  return (
    <Interactive clickable onClick={onClick}>
      <Control>
        <ControlIcon iconName={iconName} backgroundColor={iconBackgroundColor} />
        <ControlLabel>{label}</ControlLabel>
        <ControlAfter className={styles.rowValue}>
          {value}
        </ControlAfter>
      </Control>
    </Interactive>
  );
};

function createPollOption(): PollOption {
  return {
    id: generateUniqueNumberId().toString(),
  };
}

function normalizeOptions(options: PollOption[], maxOptionsCount: number) {
  const nextOptions = [...options];

  while (
    nextOptions.length > 1
    && !nextOptions[nextOptions.length - 1].value?.text.trim()
    && !nextOptions[nextOptions.length - 2].value?.text.trim()
  ) {
    nextOptions.pop();
  }

  if (!nextOptions.length) {
    nextOptions.push(createPollOption());
  }

  if (nextOptions.length < maxOptionsCount && nextOptions[nextOptions.length - 1].value?.text.trim()) {
    nextOptions.push(createPollOption());
  }

  return nextOptions;
}

export default memo(withGlobal<OwnProps>(
  (global, { modal }): Complete<StateProps> => {
    const tabState = selectTabState(global);
    const { chatId } = modal;
    const chat = selectChat(global, chatId);

    return {
      chat,
      isChannel: chat ? isChatChannel(chat) : undefined,
      pollMaxAnswers: global.appConfig.pollMaxAnswers,
      pollClosePeriodMax: global.appConfig.pollClosePeriodMax,
      pollCountriesMax: global.appConfig.pollCountriesMax,
      phoneCountryIso2: global.appConfig.phoneCountryIso2,
      countryList: global.countryList.general,
      paidMessagesStars: selectPeerPaidMessagesStars(global, chatId),
      paymentMessageConfirmDialogKey: tabState.paymentMessageConfirmDialogKey,
      starsBalance: global.stars?.balance.amount || 0,
      isStarsBalanceModalOpen: Boolean(tabState.starsBalanceModal),
      isSilentPosting: chat ? getChatNotifySettings(
        chat,
        selectNotifyDefaults(global),
        selectNotifyException(global, chat.id),
      )?.isSilentPosting : undefined,
    };
  },
)(PollModal));
