import {
  memo, useMemo,
} from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import type { ApiChat, ApiChatBannedRights } from '../../api/types';

import { isChatPublic } from '../../global/helpers';
import { selectChat, selectChatFullInfo } from '../../global/selectors';
import stopEvent from '../../util/stopEvent';

import useLang from '../../hooks/useLang';
import useLastCallback from '../../hooks/useLastCallback';

import CheckboxRow from '../gili/layout/CheckboxRow';
import { RowDividerInset } from '../gili/layout/Row';
import Checkbox from '../ui/Checkbox';

export type OwnProps = {
  chatId?: string;
  permissions: ApiChatBannedRights;
  isMediaDropdownOpen: boolean;
  className?: string;
  shiftedClassName?: string;
  dropdownClassName?: string;
  permissionGroup?: boolean;
  handlePermissionChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  setIsMediaDropdownOpen: (open: boolean) => void;
  getControlIsDisabled?: (key: Exclude<keyof ApiChatBannedRights, 'untilDate'>) => boolean | undefined;
};

type StateProps = {
  chat?: ApiChat;
  hasLinkedChat?: boolean;
};

const permissionKeyList: (keyof ApiChatBannedRights)[] = [
  'sendPhotos', 'sendVideos', 'sendStickers',
  'sendAudios', 'sendDocs', 'sendVoices', 'sendRoundvideos', 'embedLinks', 'sendPolls', 'sendReactions',
];

export const MEDIA_DROPDOWN_ROW_COUNT = permissionKeyList.length;

const PermissionCheckboxList = ({
  chat,
  isMediaDropdownOpen,
  hasLinkedChat,
  permissions,
  className,
  shiftedClassName,
  dropdownClassName,
  permissionGroup,
  setIsMediaDropdownOpen,
  handlePermissionChange,
  getControlIsDisabled,
}: OwnProps & StateProps) => {
  const {
    showNotification,
  } = getActions();

  const { isForum } = chat || {};

  const lang = useLang();

  const isPublic = useMemo(() => chat && isChatPublic(chat), [chat]);
  const shouldDisablePermissionForPublicGroup = hasLinkedChat || isPublic;

  const countCheckedPermissions = useMemo(() => {
    return permissionKeyList.reduce((count, key) => {
      if (!permissions[key]) {
        count += 1;
      }
      return count;
    }, 0);
  }, [permissions]);

  const handleOpenMediaDropdown = useLastCallback((e: React.MouseEvent) => {
    stopEvent(e);
    setIsMediaDropdownOpen(!isMediaDropdownOpen);
  });

  const handleDisabledClick = useLastCallback(() => {
    showNotification({ message: lang('ChatPermissionNotAvailable') });
  });

  return (
    <>
      <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
        <Checkbox
          name="sendPlain"
          checked={!permissions.sendPlain}
          label={lang('UserRestrictionsSend')}
          blocking
          permissionGroup={permissionGroup}
          onChange={handlePermissionChange}
          disabled={getControlIsDisabled && getControlIsDisabled('sendPlain')}
        />
      </CheckboxRow>
      <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
        <Checkbox
          name="sendMedia"
          checked={!permissions.sendMedia}
          label={lang('UserRestrictionsSendMedia')}
          labelText={`${countCheckedPermissions}/${permissionKeyList.length}`}
          blocking
          permissionGroup={permissionGroup}
          rightIcon={isMediaDropdownOpen ? 'up' : 'down'}
          onChange={handlePermissionChange}
          onClickLabel={handleOpenMediaDropdown}
          disabled={getControlIsDisabled && getControlIsDisabled('sendMedia')}
        />
      </CheckboxRow>
      <div className={dropdownClassName}>
        <div
          className={className}
        >
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="sendPhotos"
              checked={!permissions.sendPhotos}
              label={lang('SendMediaPermissionPhotos')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('sendPhotos')}
            />
          </CheckboxRow>

          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="sendVideos"
              checked={!permissions.sendVideos}
              label={lang('SendMediaPermissionVideos')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('sendVideos')}
            />
          </CheckboxRow>

          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="sendStickers"
              checked={!permissions.sendStickers && !permissions.sendGifs}
              label={lang('SendMediaPermissionStickersGifs')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('sendStickers')}
            />
          </CheckboxRow>

          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="sendAudios"
              checked={!permissions.sendAudios}
              label={lang('SendMediaPermissionAudios')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('sendAudios')}
            />
          </CheckboxRow>

          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="sendDocs"
              checked={!permissions.sendDocs}
              label={lang('SendMediaPermissionFiles')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('sendDocs')}
            />
          </CheckboxRow>

          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="sendVoices"
              checked={!permissions.sendVoices}
              label={lang('SendMediaPermissionVoices')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('sendVoices')}
            />
          </CheckboxRow>

          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="sendRoundvideos"
              checked={!permissions.sendRoundvideos}
              label={lang('SendMediaPermissionRoundVideos')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('sendRoundvideos')}
            />
          </CheckboxRow>

          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="embedLinks"
              checked={!permissions.embedLinks}
              label={lang('SendMediaPermissionWebPages')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('embedLinks')}
            />
          </CheckboxRow>

          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="sendPolls"
              checked={!permissions.sendPolls}
              label={lang('SendMediaPermissionPolls')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('sendPolls')}
            />
          </CheckboxRow>

          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="sendReactions"
              checked={!permissions.sendReactions}
              label={lang('UserRestrictionsSendReactions')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('sendReactions')}
            />
          </CheckboxRow>
        </div>
      </div>
      <div className={shiftedClassName}>
        <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
          <Checkbox
            name="inviteUsers"
            checked={!permissions.inviteUsers}
            label={lang('UserRestrictionsInviteUsers')}
            blocking
            permissionGroup={permissionGroup}
            onChange={handlePermissionChange}
            disabled={getControlIsDisabled && getControlIsDisabled('inviteUsers')}
          />
        </CheckboxRow>
        <CheckboxRow
          dividerInset={RowDividerInset.WideRegular}
          onClick={shouldDisablePermissionForPublicGroup ? handleDisabledClick : undefined}
        >
          <Checkbox
            name="pinMessages"
            checked={!permissions.pinMessages}
            label={lang('UserRestrictionsPinMessages')}
            disabled={getControlIsDisabled ? getControlIsDisabled('pinMessages')
              : shouldDisablePermissionForPublicGroup}
            blocking
            permissionGroup={permissionGroup}
            onChange={handlePermissionChange}
          />
        </CheckboxRow>
        <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
          <Checkbox
            name="editRank"
            checked={!permissions.editRank}
            label={lang('UserRestrictionsEditRank')}
            blocking
            permissionGroup={permissionGroup}
            onChange={handlePermissionChange}
            disabled={getControlIsDisabled && getControlIsDisabled('editRank')}
          />
        </CheckboxRow>
        <CheckboxRow
          dividerInset={RowDividerInset.WideRegular}
          onClick={shouldDisablePermissionForPublicGroup ? handleDisabledClick : undefined}
        >
          <Checkbox
            name="changeInfo"
            checked={!permissions.changeInfo}
            label={lang('UserRestrictionsChangeInfo')}
            blocking
            permissionGroup={permissionGroup}
            disabled={getControlIsDisabled ? getControlIsDisabled('changeInfo')
              : shouldDisablePermissionForPublicGroup}
            onChange={handlePermissionChange}
          />
        </CheckboxRow>
        {isForum && (
          <CheckboxRow dividerInset={RowDividerInset.WideRegular}>
            <Checkbox
              name="manageTopics"
              checked={!permissions.manageTopics}
              label={lang('UserRestrictionsCreateTopics')}
              blocking
              permissionGroup={permissionGroup}
              onChange={handlePermissionChange}
              disabled={getControlIsDisabled && getControlIsDisabled('manageTopics')}
            />
          </CheckboxRow>
        )}
      </div>
    </>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId }): Complete<StateProps> => {
    const chat = chatId ? selectChat(global, chatId) : undefined;
    const fullInfo = chat && selectChatFullInfo(global, chat.id);
    const hasLinkedChat = Boolean(fullInfo?.linkedChatId);

    return {
      chat,
      hasLinkedChat,
    };
  },
)(PermissionCheckboxList));
