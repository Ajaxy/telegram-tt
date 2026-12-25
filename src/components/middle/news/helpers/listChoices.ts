export type ListChoices<T> = Map<T, boolean>;

export function applyListChoices<T>(list: T[], choices?: ListChoices<T>) {
  if (!choices?.size) return list;

  const result = list.filter((item) => choices.get(item) !== false);
  choices.forEach((isChosen, item) => {
    if (isChosen && !result.includes(item)) result.push(item);
  });
  return result;
}

export function chooseListItems<T>(
  choices: ListChoices<T> | undefined, savedList: T[], list: T[], newList: T[],
) {
  const updated = new Map(choices);
  list.forEach((item) => {
    if (!newList.includes(item)) setChoice(updated, savedList, item, false);
  });
  newList.forEach((item) => {
    if (!list.includes(item)) setChoice(updated, savedList, item, true);
  });
  return updated;
}

export function chooseListItem<T>(choices: ListChoices<T> | undefined, savedList: T[], item: T, isChosen: boolean) {
  const updated = new Map(choices);
  setChoice(updated, savedList, item, isChosen);
  return updated;
}

// A choice that matches the saved list is dropped, so the list changed elsewhere later is not undone by it
function setChoice<T>(choices: ListChoices<T>, savedList: T[], item: T, isChosen: boolean) {
  if (savedList.includes(item) === isChosen) {
    choices.delete(item);
  } else {
    choices.set(item, isChosen);
  }
}
