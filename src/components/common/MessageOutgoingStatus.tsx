import { memo } from '../../lib/teact/teact';

import type { ApiMessageOutgoingStatus } from '../../api/types';

import Transition from '../ui/Transition';
import Icon from './icons/Icon';

import './MessageOutgoingStatus.scss';

type OwnProps = {
  status: ApiMessageOutgoingStatus;
};

enum Keys {
  failed, pending, succeeded, read,
}

const MessageOutgoingStatus = ({ status }: OwnProps) => {
  return (
    <div className="MessageOutgoingStatus" data-testid="message-status" data-status={status}>
      <Transition name="reveal" activeKey={Keys[status]} noHeavyAnimation>
        {status === 'failed' ? (
          <div className="MessageOutgoingStatus--failed">
            <Icon name="message-failed" />
          </div>
        ) : <Icon name={status === 'succeeded' ? 'check' : `message-${status}`} />}
      </Transition>
    </div>
  );
};

export default memo(MessageOutgoingStatus);
