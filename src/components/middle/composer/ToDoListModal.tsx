import {
  memo, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiFormattedText, ApiMessage, ApiNewMediaTodo } from '../../../api/types';
import type { TabState } from '../../../global/types/tabState';

import { requestMeasure } from '../../../lib/fasterdom/fasterdom';
import { selectChatMessage } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import focusEditableElement from '../../../util/focusEditableElement';
import { generateUniqueNumberId } from '../../../util/generateUniqueId';
import { MEMO_EMPTY_ARRAY } from '../../../util/memo';
import trimFormattedText from '../../../util/text/trimFormattedText';

import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import useReorderableList from '../../../hooks/useReorderableList';

import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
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
import FormattedTextInput, { CUSTOM_EMOJI_FORMATS } from '@gili/primitives/FormattedTextInput';
import SwitchField from '@gili/templates/SwitchField';

import styles from './ToDoListModal.module.scss';

export type OwnProps = {
  modal: TabState['todoListModal'];
  onSend: (todoList: ApiNewMediaTodo) => void;
  onClear: () => void;
};

export type StateProps = {
  editingMessage?: ApiMessage;
  maxItemsCount: number;
  maxTitleLength: number;
  maxItemLength: number;
};

type TodoItem = {
  id: number;
  value?: ApiFormattedText;
  isFrozen?: boolean;
};

const EMPTY_TEXT: ApiFormattedText = { text: '' };

const ToDoListModal = ({
  modal,
  editingMessage,
  maxItemsCount,
  maxTitleLength,
  maxItemLength,
  onSend,
  onClear,
}: OwnProps & StateProps) => {
  const { editTodo, closeTodoListModal, appendTodoList } = getActions();

  const lang = useLang();

  const itemListRef = useRef<HTMLDivElement>();

  const [title, setTitle] = useState<ApiFormattedText | undefined>();
  const [items, setItems] = useState<TodoItem[]>(() => [createTodoItem()]);
  const [isOthersCanComplete, setIsOthersCanComplete] = useState(true);
  const [isOthersCanAppend, setIsOthersCanAppend] = useState(true);

  const isOpen = Boolean(modal);
  const renderingModal = useCurrentOrPrev(modal);
  // Treat "Add task" as edit mode for own checklists
  const isAddTaskMode = Boolean(renderingModal?.forNewTask && !editingMessage?.isOutgoing);

  const editingTodo = editingMessage?.content.todo?.todo;
  const parsedCheckList = editingMessage ? undefined : renderingModal?.initialCheckList;

  const frozenItems = useMemo(() => {
    if (!isAddTaskMode || !editingTodo) {
      return MEMO_EMPTY_ARRAY;
    }

    return editingTodo.items.map((item): TodoItem => ({
      id: item.id,
      value: item.title,
      isFrozen: true,
    }));
  }, [isAddTaskMode, editingTodo]);

  const availableItemsCount = maxItemsCount - frozenItems.length;

  useLayoutEffect(() => {
    if (!editingTodo) {
      return;
    }

    setTitle(editingTodo.title);
    setIsOthersCanComplete(editingTodo.othersCanComplete ?? false);
    setIsOthersCanAppend(editingTodo.othersCanAppend ?? false);

    if (isAddTaskMode) {
      return;
    }

    const editingItems = editingTodo.items.map((item): TodoItem => ({
      id: item.id,
      value: item.title,
    }));
    setItems(normalizeItems(editingItems, maxItemsCount));
  }, [editingTodo, isAddTaskMode, maxItemsCount]);

  useLayoutEffect(() => {
    if (!isOpen || !parsedCheckList) {
      return;
    }

    setTitle(parsedCheckList.title ? { text: parsedCheckList.title } : undefined);
    setItems(normalizeItems(parsedCheckList.items.map((text) => createTodoItem({ text })), maxItemsCount));
  }, [isOpen, maxItemsCount, parsedCheckList]);

  useEffect(() => {
    if (isOpen) {
      return;
    }

    setTitle(undefined);
    setItems([createTodoItem()]);
    setIsOthersCanComplete(true);
    setIsOthersCanAppend(true);
  }, [isOpen]);

  const filledItems = useMemo(() => {
    return items.map((item) => ({
      id: item.id,
      text: trimFormattedText(item.value || EMPTY_TEXT),
    })).filter(({ text }) => Boolean(text.text));
  }, [items]);

  const reorderableItemIds = useMemo(() => {
    return filledItems.map(({ id }) => id);
  }, [filledItems]);

  const renderingItems = useMemo(() => {
    return [...frozenItems, ...items];
  }, [frozenItems, items]);

  const trimmedTitle = useMemo(() => trimFormattedText(title || EMPTY_TEXT), [title]);
  const remainingItemsCount = Math.max(availableItemsCount - filledItems.length, 0);
  const isSubmitDisabled = (!isAddTaskMode && !trimmedTitle.text) || !filledItems.length;
  const modalTitleKey = isAddTaskMode
    ? 'TitleAppendToDoList'
    : editingMessage ? 'TitleEditToDoList' : 'TitleNewToDoList';
  const submitLabelKey = isAddTaskMode ? 'Add' : editingMessage ? 'Save' : 'Create';

  const handleReorderItems = useLastCallback((itemIds: number[]) => {
    setItems((currentItems) => {
      const itemsById = new Map(currentItems.map((item) => [item.id, item]));
      const nextItems = itemIds.reduce<TodoItem[]>((result, id) => {
        const item = itemsById.get(id);

        if (item) {
          result.push(item);
        }

        return result;
      }, []);

      return normalizeItems(nextItems, availableItemsCount);
    });
  });

  const {
    draggedId: draggedItemId,
    getRowProps: getReorderableRowProps,
    getDragElementProps: getReorderableDragElementProps,
    getHandleProps: getReorderableHandleProps,
    getPlaceholderStyle: getReorderablePlaceholderStyle,
    getDragStyle: getReorderableDragStyle,
  } = useReorderableList({
    itemIds: reorderableItemIds,
    withAutoscroll: true,
    onReorder: handleReorderItems,
  });

  const updateItem = useLastCallback((id: number, value: ApiFormattedText) => {
    const nextItems = items.map((item) => (
      item.id === id ? { ...item, value } : item
    ));

    setItems(normalizeItems(nextItems, availableItemsCount));
  });

  const handleRemoveItem = useLastCallback((id: number) => {
    setItems(normalizeItems(items.filter((item) => item.id !== id), availableItemsCount));
  });

  const focusItemInput = useLastCallback((shouldFocusLast?: boolean) => {
    if (!itemListRef.current) {
      return;
    }

    // Frozen tasks are disabled, so they are not editable and are skipped
    const inputs = itemListRef.current.querySelectorAll<HTMLElement>('[role="textbox"][contenteditable="true"]');
    const input = shouldFocusLast ? inputs[inputs.length - 1] : inputs[0];

    if (!input) {
      return;
    }

    requestMeasure(() => {
      focusEditableElement(input, true, true);
    });
  });

  const handleTitleSubmit = useLastCallback(() => {
    focusItemInput();
  });

  const handleItemSubmit = useLastCallback(() => {
    focusItemInput(true);
  });

  const handleSubmit = useLastCallback(() => {
    if (!isOpen) {
      return;
    }

    const todoItems = filledItems.map(({ id, text }) => ({
      id,
      title: text,
    }));

    if (isAddTaskMode && editingMessage) {
      appendTodoList({
        chatId: editingMessage.chatId,
        messageId: editingMessage.id,
        items: todoItems,
      });
      closeTodoListModal();
      return;
    }

    const payload: ApiNewMediaTodo = {
      todo: {
        title: trimmedTitle,
        items: todoItems,
        othersCanComplete: isOthersCanComplete,
        othersCanAppend: isOthersCanAppend,
      },
    };

    if (editingMessage) {
      editTodo({
        chatId: editingMessage.chatId,
        todo: payload,
        messageId: editingMessage.id,
      });
      closeTodoListModal();
      return;
    }

    onSend(payload);
  });

  const renderHeader = useMemo(() => (
    <ModalHeader>
      <ModalCloseButton />
      <ModalTitle noAutoFocus>{lang(modalTitleKey)}</ModalTitle>
      <ModalHeaderAction>
        <Button
          color="primary"
          pill
          disabled={isSubmitDisabled}
          noForcedUpperCase
          size="smaller"
          onClick={handleSubmit}
        >
          {lang(submitLabelKey)}
        </Button>
      </ModalHeaderAction>
    </ModalHeader>
  ), [isSubmitDisabled, lang, modalTitleKey, submitLabelKey]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClear}
      header={renderHeader}
      ariaLabel={lang(modalTitleKey)}
      width="slim"
    >
      <IslandTitle>{lang('InputTitle')}</IslandTitle>
      <Island>
        <FormattedTextInput
          label={lang('InputTitle')}
          value={title}
          allowedFormats={CUSTOM_EMOJI_FORMATS}
          maxLength={maxTitleLength}
          disabled={isAddTaskMode}
          autoFocus={!isAddTaskMode}
          withEmojiPicker
          onChange={setTitle}
          onSubmit={handleTitleSubmit}
        />
      </Island>

      <IslandTitle>{lang('ToDoListTasksTitle')}</IslandTitle>
      <Island ref={itemListRef} className={styles.itemList} teactFastList>
        {renderingItems.map((item, index) => {
          if (item.isFrozen) {
            return (
              <div key={item.id} className={styles.itemRowFrame}>
                <div className={styles.itemRow}>
                  <div className={styles.itemLeadingIcon} />
                  <FormattedTextInput
                    className={styles.itemInput}
                    value={item.value}
                    allowedFormats={CUSTOM_EMOJI_FORMATS}
                    disabled
                    onChange={handleFrozenItemChange}
                  />
                </div>
              </div>
            );
          }

          const isFilledItem = Boolean(item.value?.text.trim());
          const isAddItemRow = !isFilledItem && index === renderingItems.length - 1;
          const isFirstEditableItem = index === frozenItems.length;
          const shouldShowRemoveButton = items.length > 1 && !isAddItemRow;
          const rowProps = isFilledItem ? getReorderableRowProps(item.id) : undefined;
          const handleProps = isFilledItem ? getReorderableHandleProps(item.id) : undefined;
          const dragElementProps = isFilledItem ? getReorderableDragElementProps(item.id) : undefined;
          const placeholderStyle = isFilledItem ? getReorderablePlaceholderStyle(item.id) : undefined;
          const dragStyle = isFilledItem ? getReorderableDragStyle(item.id) : undefined;

          return (
            <div
              key={item.id}
              ref={rowProps?.ref}
              className={styles.itemRowFrame}
              style={placeholderStyle}
            >
              <div
                ref={dragElementProps?.ref}
                style={dragStyle}
                className={buildClassName(
                  styles.itemRow,
                  isAddItemRow && styles.itemRowAdd,
                  draggedItemId === item.id && styles.itemRowDragging,
                )}
              >
                <div
                  className={buildClassName(
                    styles.itemLeadingIcon,
                    isAddItemRow && styles.itemLeadingIconAdd,
                    isFilledItem && styles.itemDragHandle,
                  )}
                  role={handleProps?.role}
                  tabIndex={handleProps?.tabIndex}
                  aria-label={isFilledItem ? lang('DragToSortAria') : undefined}
                  onMouseDown={handleProps?.onMouseDown}
                  onTouchStart={handleProps?.onTouchStart}
                  onKeyDown={handleProps?.onKeyDown}
                  ref={handleProps?.ref}
                >
                  <Icon
                    name={isAddItemRow ? 'add' : 'hamburger'}
                    className={styles.itemLeadingIconGlyph}
                  />
                </div>
                <FormattedTextInput
                  className={styles.itemInput}
                  placeholder={isAddItemRow ? lang('TitleAddTask') : lang('TitleTask')}
                  value={item.value}
                  allowedFormats={CUSTOM_EMOJI_FORMATS}
                  maxLength={maxItemLength}
                  autoFocus={isAddTaskMode && isFirstEditableItem}
                  withEmojiPicker
                  onChange={(value) => updateItem(item.id, value)}
                  onSubmit={handleItemSubmit}
                />
                {shouldShowRemoveButton && (
                  <Button
                    round
                    size="tiny"
                    color="translucent"
                    className={styles.itemRemove}
                    ariaLabel={lang('Delete')}
                    iconName="close"
                    onClick={() => handleRemoveItem(item.id)}
                  />
                )}
              </div>
            </div>
          );
        })}
      </Island>
      <IslandDescription>
        {remainingItemsCount > 0 ? (
          lang('HintTodoListTasksCount2', { count: remainingItemsCount }, { pluralValue: remainingItemsCount })
        ) : lang('ToDoListTasksLimitReached')}
      </IslandDescription>

      {!isAddTaskMode && (
        <>
          <IslandTitle>{lang('PollModalSettingsTitle')}</IslandTitle>
          <Island>
            <SwitchField
              label={lang('AllowOthersMarkAsDone')}
              checked={isOthersCanComplete}
              onChange={setIsOthersCanComplete}
            />
            <SwitchField
              label={lang('AllowOthersAddTasks')}
              checked={isOthersCanAppend}
              onChange={setIsOthersCanAppend}
            />
          </Island>
        </>
      )}
    </Modal>
  );
};

function createTodoItem(value?: ApiFormattedText): TodoItem {
  return {
    id: generateUniqueNumberId(),
    value,
  };
}

// Frozen tasks belong to the list being appended to and are shown read-only
function handleFrozenItemChange() {}

function normalizeItems(items: TodoItem[], maxItemsCount: number) {
  const nextItems = [...items];

  while (
    nextItems.length > 1
    && !nextItems[nextItems.length - 1].value?.text.trim()
    && !nextItems[nextItems.length - 2].value?.text.trim()
  ) {
    nextItems.pop();
  }

  if (!nextItems.length) {
    nextItems.push(createTodoItem());
  }

  if (nextItems.length < maxItemsCount && nextItems[nextItems.length - 1].value?.text.trim()) {
    nextItems.push(createTodoItem());
  }

  return nextItems;
}

export default memo(withGlobal<OwnProps>(
  (global, { modal }): Complete<StateProps> => {
    const { appConfig } = global;
    const editingMessage = modal?.messageId ? selectChatMessage(global, modal.chatId, modal.messageId) : undefined;

    return {
      editingMessage,
      maxItemsCount: appConfig.todoItemsMax,
      maxTitleLength: appConfig.todoTitleLengthMax,
      maxItemLength: appConfig.todoItemLengthMax,
    };
  },
)(ToDoListModal));
