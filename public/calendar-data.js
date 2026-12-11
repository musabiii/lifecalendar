export const storageKey = 'lifecalendar-v1';
export const backupLimit = 2 * 1024 * 1024;
const backupFormat = 'pin-arik';
const backupVersion = 1;

export function parseDate(value) {
  return new Date(value + 'T00:00:00Z').getTime();
}

export function isoDate(time) {
  return new Date(time).toISOString().slice(0, 10);
}

export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function localToday() {
  const now = new Date();
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return parseDate(`${year}-${month}-${day}`);
}

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const time = parseDate(value);
  return Number.isFinite(time) && isoDate(time) === value;
}

function isRecord(item) {
  return item && typeof item.id === 'string' && item.id.length > 0
    && typeof item.name === 'string' && item.name.trim().length > 0 && item.name.length <= 100;
}

function isEvent(item) {
  return isRecord(item) && isDate(item.date)
    && (item.note === undefined || typeof item.note === 'string' && item.note.length <= 700);
}

function isPeriod(item) {
  return isRecord(item) && isDate(item.start) && isDate(item.end) && item.start <= item.end
    && typeof item.color === 'string' && /^#[0-9a-f]{6}$/i.test(item.color);
}

function validList(list, validate) {
  return Array.isArray(list) && list.every(validate) && new Set(list.map(item => item.id)).size === list.length;
}

function normalizeCalendar(data, defaultPeriods = []) {
  if (!data || !isDate(data.birth) || parseDate(data.birth) > localToday()
      || !Number.isInteger(data.horizon) || data.horizon < 1 || data.horizon > 120
      || !validList(data.events, isEvent)) {
    throw new Error('В файле нет корректной даты рождения, горизонта или списка событий.');
  }
  const periods = data.periods === undefined ? defaultPeriods : data.periods;
  if (!validList(periods, isPeriod)) throw new Error('В списке периодов есть некорректные даты или цвета.');

  return {
    demo: data.demo === true,
    birth: data.birth,
    horizon: data.horizon,
    view: data.view === 'months' ? 'months' : 'weeks',
    events: data.events.map(({ id, name, date, note = '' }) => ({ id, name, date, note })),
    periods: periods.map(({ id, name, start, end, color }) => ({ id, name, start, end, color }))
  };
}

export function readCalendar(raw, sample) {
  if (raw === null) return structuredClone(sample);
  const data = JSON.parse(raw);
  return normalizeCalendar(data, data?.demo ? sample.periods : []);
}

export function createBackup(state) {
  return JSON.stringify({ format: backupFormat, version: backupVersion, calendar: state }, null, 2);
}

export function readBackup(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('Выберите файл JSON, ранее сохранённый из «Пинарика».');
  }
  if (data?.format !== backupFormat || data.version !== backupVersion) {
    throw new Error('Выберите резервную копию «Пинарика» поддерживаемой версии.');
  }
  return normalizeCalendar(data.calendar);
}
