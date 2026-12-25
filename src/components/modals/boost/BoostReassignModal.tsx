import { memo, useCallback, useEffect, useMemo, useState } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiChat, ApiMyBoost } from '../../../api/types';
import type { GlobalState } from '../../../global/types';

import { getChatTitle } from '../../../global/helpers';
import { selectChat } from '../../../global/selectors';
import { formatShortDuration } from '../../../util/dates/duration';
import { buildCollectionByCallback } from '../../../util/iteratees';
import { formatCalendarDate, secondsToDate } from '../../../util/localization/dateFormat';
import { getServerTime } from '../../../util/serverTime';
import renderText from '../../common/helpers/renderText';

import { useShallowSelector } from '../../../hooks/data/useSelector';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Avatar from '../../common/Avatar';
import AvatarList from '../../common/AvatarList';
import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import Island from '@gili/layout/Island';
import Row, { RowDividerInset } from '@gili/layout/Row';
import Modal, {
  ModalCloseButton,
  ModalFooterActions,
  ModalHeader,
  ModalTitle,
} from '@gili/modal/Modal';
import Checkbox from '@gili/primitives/Checkbox';

import styles from './BoostReassignModal.module.scss';

type OwnProps = {
  isOpen: boolean;
  chat: ApiChat;
  boosts: ApiMyBoost[];
  onClose: NoneToVoidFunction;
  onReassign: (slots: number[]) => void;
};

type StateProps = {
  boostsPerSentGift: number;
};

const COOLDOWN_UPDATE_INTERVAL = 1000;
const MAX_HEADER_AVATARS = 3;

const BoostReassignModal = ({
  isOpen,
  chat,
  boosts,
  boostsPerSentGift,
  onClose,
  onReassign,
}: OwnProps & StateProps) => {
  const { showNotification } = getActions();
  const lang = useLang();
  const forceUpdate = useForceUpdate();

  const [selectedSlots, setSelectedSlots] = useState<number[]>([]);

  const sortedBoosts = useMemo(() => [...boosts].sort((a, b) => a.date - b.date), [boosts]);

  const chatsSelector = useCallback((global: GlobalState) => (
    buildCollectionByCallback(boosts, ({ chatId }) => [chatId!, selectChat(global, chatId!)])
  ), [boosts]);
  const chatsById = useShallowSelector(chatsSelector);

  const now = getServerTime();
  const hasCoolingBoosts = sortedBoosts.some((boost) => boost.cooldownUntil && boost.cooldownUntil > now);

  useEffect(() => {
    if (!isOpen) {
      setSelectedSlots([]);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !hasCoolingBoosts) return undefined;

    const interval = setInterval(forceUpdate, COOLDOWN_UPDATE_INTERVAL);
    return () => clearInterval(interval);
  }, [isOpen, hasCoolingBoosts, forceUpdate]);

  const selectedChats = useMemo(() => {
    const chatIds = new Set<string>();
    sortedBoosts.forEach((boost) => {
      if (selectedSlots.includes(boost.slot) && boost.chatId) chatIds.add(boost.chatId);
    });
    return [...chatIds].map((id) => chatsById[id]).filter(Boolean).reverse();
  }, [chatsById, selectedSlots, sortedBoosts]);

  const handleBoostClick = useLastCallback((boost: ApiMyBoost) => {
    if (boost.cooldownUntil && boost.cooldownUntil > getServerTime()) {
      showNotification({
        message: {
          key: 'BoostReassignWaitForCooldown',
          variables: { count: boostsPerSentGift },
          options: { withNodes: true, withMarkdown: true, pluralValue: boostsPerSentGift },
        },
      });
      return;
    }

    setSelectedSlots((slots) => (
      slots.includes(boost.slot) ? slots.filter((slot) => slot !== boost.slot) : [...slots, boost.slot]
    ));
  });

  const handleReassign = useLastCallback(() => {
    onReassign(selectedSlots);
  });

  return (
    <Modal
      isOpen={isOpen}
      width="slim"
      header={(
        <ModalHeader>
          <ModalCloseButton />
          <ModalTitle>{lang('BoostReassignTitle')}</ModalTitle>
        </ModalHeader>
      )}
      stickyFooter={(
        <ModalFooterActions className={styles.footer}>
          <Button className={styles.button} disabled={!selectedSlots.length} onClick={handleReassign}>
            {lang('BoostReassignTitle')}
            {Boolean(selectedSlots.length) && <span className={styles.counter}>{selectedSlots.length}</span>}
          </Button>
        </ModalFooterActions>
      )}
      onClose={onClose}
    >
      <div className={styles.avatars}>
        {Boolean(selectedChats.length) && (
          <>
            <AvatarList size="large" peers={selectedChats} limit={MAX_HEADER_AVATARS} />
            <Icon name="next" className={styles.arrow} />
          </>
        )}
        <Avatar peer={chat} size="large" />
      </div>
      <p className={styles.description}>
        {renderText(
          lang(
            'BoostReassignText',
            { chat: getChatTitle(lang, chat), count: boostsPerSentGift },
            { pluralValue: boostsPerSentGift },
          ),
          ['simple_markdown', 'emoji'],
        )}
      </p>
      <Island>
        {sortedBoosts.map((boost) => {
          const boostChat = boost.chatId ? chatsById[boost.chatId] : undefined;
          const isCooling = Boolean(boost.cooldownUntil && boost.cooldownUntil > now);

          return (
            <Row
              key={boost.slot}
              className={isCooling ? styles.cooling : undefined}
              before={<Avatar className={styles.rowAvatar} peer={boostChat} size="medium" />}
              title={boostChat ? getChatTitle(lang, boostChat) : ''}
              subtitle={isCooling
                ? lang('BoostReassignAvailableIn', { time: formatShortDuration(lang, boost.cooldownUntil! - now) })
                : lang('BoostReassignExpiresOn', {
                  date: formatCalendarDate(lang, secondsToDate(boost.expires), { variant: 'date', isShort: true }),
                })}
              after={(
                <Checkbox
                  checked={selectedSlots.includes(boost.slot)}
                  disabled={isCooling}
                  nonInteractive
                />
              )}
              dividerInset={RowDividerInset.WideRegular}
              ripple
              onClick={() => handleBoostClick(boost)}
            />
          );
        })}
      </Island>
    </Modal>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    return {
      boostsPerSentGift: global.appConfig.boostsPerSentGift,
    };
  },
)(BoostReassignModal));
