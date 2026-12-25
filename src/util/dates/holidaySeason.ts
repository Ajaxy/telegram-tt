const JANUARY = 0;
const DECEMBER = 11;
const HOLIDAY_START_DAY = 24;

export function getIsHolidaySeason(date: Date) {
  return (date.getMonth() === DECEMBER && date.getDate() >= HOLIDAY_START_DAY) || getIsNewYearDay(date);
}

export function getIsNewYearDay(date: Date) {
  return date.getMonth() === JANUARY && date.getDate() === 1;
}

export function getNearestNewYear(date: Date) {
  return date.getMonth() === DECEMBER ? date.getFullYear() + 1 : date.getFullYear();
}
