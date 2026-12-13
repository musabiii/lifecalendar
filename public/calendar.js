import { backupLimit, createBackup, isoDate as iso, localToday, newId, parseDate as parse, readBackup, readCalendar, storageKey } from './calendar-data.js';

import { createCalendarImage, downloadCalendarImage, renderPrintCalendar } from './calendar-print.js';
import { quotes } from './calendar-quotes.js';

const $ = id => document.getElementById(id);
const day = 86400000;
const week = day * 7;
const fmt = new Intl.DateTimeFormat('ru-RU', {day:'numeric', month:'long', timeZone:'UTC'});
const eventFmt = new Intl.DateTimeFormat('ru-RU', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
const monthTitleFmt = new Intl.DateTimeFormat('ru-RU', {month:'long', year:'numeric', timeZone:'UTC'});
const monthNames = new Intl.DateTimeFormat('ru-RU', {month:'long', timeZone:'UTC'});
const yearUnits = new Intl.NumberFormat('ru-RU', {style:'unit', unit:'year', unitDisplay:'long'});
const monthUnits = new Intl.NumberFormat('ru-RU', {style:'unit', unit:'month', unitDisplay:'long'});
const numbers = new Intl.NumberFormat('ru-RU');
const narrowChart = matchMedia('(max-width:760px)');
const dates = new Intl.DateTimeFormat('ru-RU', {day:'numeric', month:'short', timeZone:'UTC'});
const sample = {
  demo:true, birth:'1994-06-18', horizon:90, view:'months',
  periods:[
    {id:'sample-period1', name:'Учёба в вузе', start:'2012-09-01', end:'2016-06-30', color:'#6879aa'},
    {id:'sample-period2', name:'Жизнь в новом городе', start:'2018-06-01', end:'2022-07-31', color:'#508575'}
  ],
  events:[
    {id:'sample1', date:'1994-06-18', name:'День рождения', note:''},
    {id:'sample2', date:'2001-09-01', name:'Первый школьный день', note:''},
    {id:'sample3', date:'2012-09-01', name:'Начало учёбы в вузе', note:''},
    {id:'sample4', date:'2018-06-16', name:'Переезд в новый город', note:''},
    {id:'sample5', date:'2024-08-03', name:'Первый поход в горы', note:''}
  ]
};
let state = structuredClone(sample);
let editing = null;
let editingPeriod = null;
let selectedDate;
let currentCell = null;
let cells = [];
let columnsCount = 53;
let firstIndex = 0;
let lastIndex = 0;
let gridFocus = null;
let positionedToday;
let printMode = 'monochrome';
function anniversary(birth, offset) {
  const date = new Date(birth);
  const originalMonth = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() + offset);
  if (date.getUTCMonth() !== originalMonth) date.setUTCDate(0);
  return date.getTime();
}
function announce(message) { $('status').textContent = message; }
try {
  state = readCalendar(localStorage.getItem(storageKey), sample);
} catch { announce('Браузер не смог прочитать сохранённый календарь. Открыт пример.'); }
function save(next) {
  state = next;
  let persisted = false;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    persisted = true;
    announce('');
  } catch { announce('Браузер не сохранил изменения. Они доступны до закрытия страницы.'); }
  render();
  return persisted;
}
function ageAt(birth, date) {
  const year = new Date(date).getUTCFullYear() - new Date(birth).getUTCFullYear();
  return date < anniversary(birth, year) ? year - 1 : year;
}
function monthStart(year, month) {
  return new Date(0).setUTCFullYear(year,month,1);
}
function formatPeriodMonth(date) {
  return `${date.slice(5,7)}.${date.slice(0,4)}`;
}
function fullMonthsBetween(from, to) {
  const start = new Date(from);
  const end = new Date(to);
  const year = end.getUTCFullYear();
  const month = end.getUTCMonth();
  const daysInMonth = (monthStart(year,month+1)-monthStart(year,month))/day;
  const elapsedMonthDay = Math.min(start.getUTCDate(),daysInMonth);
  const difference = (year-start.getUTCFullYear())*12 + month-start.getUTCMonth();
  return difference - Number(end.getUTCDate() < elapsedMonthDay);
}
function formatDuration(from, to, {compact = false} = {}) {
  const fullMonths = fullMonthsBetween(from,to);
  const years = Math.floor(fullMonths/12);
  const months = fullMonths%12;
  const units = [];
  if (years) units.push(compact ? `${years} г.` : yearUnits.format(years));
  if (months) units.push(compact ? `${months} мес.` : monthUnits.format(months));
  return units.join(compact ? ' ' : ' и ') || (compact ? '< 1 мес.' : 'меньше месяца');
}
function nextDecades(birth,today,horizon) {
  const first = (Math.floor(ageAt(birth,today)/10)+1)*10;
  const list = [];
  for (let age = first; age <= horizon; age += 10) {
    const months = fullMonthsBetween(today,anniversary(birth,age));
    const remaining = months >= 12 ? `через ${yearUnits.format(Math.floor(months/12))}`
      : months > 0 ? `через ${monthUnits.format(months)}` : 'меньше чем через месяц';
    list.push({age:yearUnits.format(age),remaining});
  }
  return list;
}
function renderDecadeLegend(decades) {
  $('decade-legend').hidden = !decades.length;
  $('decade-list').replaceChildren(...decades.map(({age,remaining}) => {
    const item = document.createElement('li');
    const label = document.createElement('strong');
    label.textContent = age;
    item.append(label,` — ${remaining}`);
    return item;
  }));
}
function cellIndex(date, birth, monthly) {
  if (monthly) {
    const month = new Date(date);
    return (month.getUTCFullYear()-new Date(birth).getUTCFullYear())*12 + month.getUTCMonth();
  }
  const age = ageAt(birth,date);
  return age*53 + Math.floor((date-anniversary(birth,age))/week);
}
function monthColumn(index) {
  return index+1+Math.floor(index/3);
}
function renderAxes(monthly) {
  const ticks = monthly
    ? 'янв фев мар апр май июн июл авг сен окт ноя дек'.split(' ').map((name,index) => [monthColumn(index),name])
    : [1,7,13,19,26,32,39,46,52].map(column => [column,String(column).padStart(2,'0')]);
  $('axis-ticks').replaceChildren(...ticks.map(([column,name]) => {
    const tick = document.createElement('span');
    tick.style.gridColumn = column;
    tick.textContent = name;
    return tick;
  }));
}
function render() {
  const birth = parse(state.birth);
  const today = localToday();
  positionedToday = today;
  const end = anniversary(birth, state.horizon);
  const age = Math.max(0, ageAt(birth, today));
  const interactive = !narrowChart.matches;
  const monthly = state.view === 'months';
  const birthYear = new Date(birth).getUTCFullYear();
  const endYear = new Date(end-day).getUTCFullYear();
  const yearCount = monthly ? endYear-birthYear+1 : state.horizon;
  columnsCount = monthly ? 12 : 53;
  firstIndex = cellIndex(birth,birth,monthly);
  lastIndex = cellIndex(end-day,birth,monthly);
  renderAxes(monthly);
  $('chart').classList.toggle('monthly',monthly);
  $('view-weeks').setAttribute('aria-pressed',String(!monthly));
  $('view-months').setAttribute('aria-pressed',String(monthly));
  $('mode-label').hidden = !state.demo;
  $('quick-birth').max = iso(today);
  $('quick-birth').value = state.demo ? '' : state.birth;
  $('quick-horizon').value = state.horizon;
  const units = new Intl.PluralRules('ru').select(state.horizon);
  const yearWord = {one:'год',few:'года',many:'лет'}[units] || 'лет';
  $('range').textContent = `${new Date(birth).getUTCFullYear()}–${new Date(end).getUTCFullYear()} · ${numbers.format(state.horizon)} ${yearWord} обзора`;
  renderDecadeLegend(nextDecades(birth,today,state.horizon));
  const indexed = new Map();
  const events = [...state.events].sort((a,b) => b.date.localeCompare(a.date));
  const periods = [...state.periods].sort((a,b) => a.start.localeCompare(b.start));
  const ranges = periods.map(period => ({period, start:parse(period.start), end:parse(period.end)+day}));
  const periodCells = new Map(periods.map(period => [period.id, []]));
  for (const event of events) {
    const time = parse(event.date);
    if (!(time >= birth && time < end)) continue;
    const index = cellIndex(time,birth,monthly);
    if (!indexed.has(index)) indexed.set(index, []);
    indexed.get(index).push(event);
  }
  currentCell = null;
  cells = [];
  const grid = document.createDocumentFragment();
  for (let year = 0; year < yearCount; year++) {
    const calendarYear = birthYear+year;
    const start = monthly ? monthStart(calendarYear,0) : anniversary(birth,year);
    const limit = monthly ? monthStart(calendarYear+1,0) : anniversary(birth,year+1);
    const row = document.createElement('div');
    row.className = 'year-row' + (year % 10 === 0 ? ' decade' : '');
    const label = document.createElement('span');
    label.className = 'year';
    label.setAttribute('aria-hidden','true');
    const rowYear = document.createElement('span');
    rowYear.textContent = calendarYear;
    const rowAge = document.createElement('span');
    rowAge.textContent = year;
    label.append(rowYear,rowAge);
    const columns = document.createElement('div');
    columns.className = 'calendar-row';
    const yearPeriods = ranges.filter(range => range.start < limit && range.end > start);
    for (let column = 0; column < columnsCount; column++) {
      const index = year*columnsCount+column;
      if (index < firstIndex || index > lastIndex) {
        const blank = document.createElement('span');
        blank.className = 'cell outside';
        blank.style.gridColumn = monthColumn(column);
        blank.setAttribute('aria-hidden','true');
        columns.append(blank);
        continue;
      }
      const month = monthly ? monthStart(calendarYear,column) : null;
      const from = monthly ? Math.max(month,birth) : start+column*week;
      const to = monthly ? Math.min(monthStart(calendarYear,column+1),end) : Math.min(from+week,limit);
      const cellEvents = indexed.get(index) || [];
      const cellPeriods = yearPeriods.filter(range => range.start < to && range.end > from).map(range => range.period);
      const isToday = today >= from && today < to;
      const cell = document.createElement(interactive ? 'button' : 'span');
      cell.className = 'cell' + (to <= today ? ' past' : '') + (cellEvents.length ? ' mark' : '') + (isToday ? ' now' : '');
      if (monthly) cell.style.gridColumn = monthColumn(column);
      if (cellPeriods.length) {
        cell.classList.add('period');
        cell.style.setProperty('--period-fill', periodFill(cellPeriods));
        for (const period of cellPeriods) periodCells.get(period.id).push(cell);
      }
      cell.dataset.index = String(index);
      const label = monthly ? monthTitleFmt.format(from) : `Неделя ${column+1}`;
      if (interactive) {
        cell.type = 'button';
        cell.tabIndex = -1;
        const names = [...cellPeriods,...cellEvents].map(item => item.name);
        const interval = monthly ? label : eventFmt.formatRange(from,to-day);
        cell.title = interval + (names.length ? ' · ' + names.join(', ') : '');
        cell.setAttribute('aria-label', cell.title);
      }
      if (isToday) {
        cell.setAttribute('aria-current','date');
        currentCell = cell;
      }
      cells[index] = {cell, from, to, events:cellEvents, periods:cellPeriods, label};
      columns.append(cell);
    }
    row.append(label, columns);
    grid.append(row);
  }
  gridFocus = currentCell || cells[firstIndex].cell;
  if (interactive) gridFocus.tabIndex = 0;
  $('grid').setAttribute('aria-hidden', String(!interactive));
  $('grid').setAttribute('aria-label', monthly ? 'Месяцы жизни. Для перехода используйте стрелки.' : 'Недели жизни. Для перехода используйте стрелки.');
  $('grid').replaceChildren(grid);
  const unit = monthly ? 'месяц' : 'неделю';
  $('chart-help').textContent = `Нажмите на клетку, чтобы открыть ${unit}.`;
  $('map-note').textContent = monthly
    ? 'Возраст в строке — сколько лет исполняется в этом календарном году.'
    : 'У каждой строки указан год и возраст на день рождения. Последняя клетка включает оставшиеся 1–2 дня года жизни.';
  $('today-label').textContent = currentCell ? (monthly ? 'Текущий месяц' : 'Текущая неделя') : 'Сегодня вне карты';
  $('today-action').hidden = !currentCell;
  if (currentCell) {
    const item = itemFor(currentCell);
    $('today-title').textContent = monthly ? item.label : dates.formatRange(item.from,item.to-day);
    $('today-details').textContent = monthly ? `Сегодня ${fmt.format(today)}` : `${item.label} · полных лет: ${age}`;
  } else {
    $('today-title').textContent = fmt.format(today);
    $('today-details').textContent = 'Горизонт можно изменить в настройках.';
  }
  const bindPreview = createCellPreview($('grid'));
  $('history').replaceChildren(...events.map(event => {
    const time = parse(event.date);
    const outside = time < birth || time >= end;
    const label = eventFmt.format(time) + (outside ? ' · вне карты' : '');
    const entry = timelineEntry(event.name,label,() => openEvent(event.date, event));
    if (!outside) {
      const {cell} = cells[cellIndex(time,birth,monthly)];
      bindPreview(entry.firstElementChild, [cell], 'var(--event-mark)');
    }
    return entry;
  }));
  $('empty').hidden = events.length > 0;
  $('periods-list').replaceChildren(...ranges.map(({period,start, end:finish}) => {
    const label = `${formatPeriodMonth(period.start)}-${formatPeriodMonth(period.end)}`;
    const duration = formatDuration(start,finish,{compact:true});
    const entry = timelineEntry(period.name, label + (finish <= birth || start >= end ? ' · вне карты' : ''), () => openPeriod(period), period.color, duration);
    bindPreview(entry.firstElementChild, periodCells.get(period.id), period.color);
    return entry;
  }));
  $('periods-empty').hidden = periods.length > 0;
  $('period-legend').hidden = !ranges.some(range => range.start < end && range.end > birth);
}
function createCellPreview(grid) {
  grid.style.removeProperty('--preview-glow');
  let hovered = null;
  let focused = null;
  let highlighted = null;
  function preview() {
    const current = hovered ?? focused;
    if (current === highlighted) return;
    highlighted?.cells.forEach(cell => cell.classList.remove('preview'));
    if (current) grid.style.setProperty('--preview-glow', current.color);
    else grid.style.removeProperty('--preview-glow');
    current?.cells.forEach(cell => cell.classList.add('preview'));
    highlighted = current;
  }
  return (button, cells, color) => {
    if (!cells.length) return;
    const item = {cells, color};
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      hovered = item;
      preview();
    });
    button.addEventListener('pointerleave', () => {
      if (hovered === item) hovered = null;
      preview();
    });
    button.addEventListener('focus', () => {
      if (!button.matches(':focus-visible')) return;
      focused = item;
      preview();
    });
    button.addEventListener('blur', () => {
      if (focused === item) focused = null;
      preview();
    });
  };
}
function periodFill(periods) {
  const colors = [...new Set(periods.map(period => period.color))];
  if (colors.length === 1) return colors[0];
  const stops = colors.map((color,index) => `${color} ${index/colors.length*100}% ${(index+1)/colors.length*100}%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
function timelineEntry(name, detail, action, color, duration) {
  const li = document.createElement('li');
  const button = document.createElement('button');
  button.className = 'event';
  button.type = 'button';
  const icon = document.createElement('span');
  icon.className = color ? 'period-chip' : 'swatch';
  if (color) icon.style.setProperty('--period-color', color);
  icon.setAttribute('aria-hidden','true');
  const copy = document.createElement('span');
  const title = document.createElement('strong');
  title.textContent = name;
  const date = document.createElement('span');
  date.className = 'stamp';
  date.textContent = detail;
  const arrow = document.createElement('span');
  arrow.className = 'chevron';
  arrow.textContent = '›';
  arrow.setAttribute('aria-hidden','true');
  copy.append(title);
  if (duration) {
    const details = document.createElement('span');
    details.className = 'period-details';
    const length = document.createElement('span');
    length.className = 'period-duration';
    length.textContent = duration;
    details.append(date,length);
    copy.append(details);
    button.title = `${name} · ${detail} · ${duration}`;
  } else copy.append(date);
  button.append(icon,copy,arrow);
  button.addEventListener('click', action);
  li.append(button);
  return li;
}
function itemFor(cell) {
  return cells[Number(cell.dataset.index)];
}
function moveFocus(cell) {
  gridFocus.tabIndex = -1;
  gridFocus = cell;
  cell.tabIndex = 0;
  cell.focus({preventScroll:true});
}
$('grid').addEventListener('keydown', event => {
  const cell = event.target.closest('button.cell');
  const deltas = {ArrowUp:-columnsCount, ArrowDown:columnsCount, ArrowLeft:-1, ArrowRight:1};
  if (!cell || !(event.key in deltas)) return;
  event.preventDefault();
  const index = Math.max(firstIndex,Math.min(lastIndex,Number(cell.dataset.index)+deltas[event.key]));
  const next = cells[index].cell;
  moveFocus(next);
  next.scrollIntoView({block:'nearest'});
});
function openCell(cell) {
  if (!narrowChart.matches) moveFocus(cell);
  const selected = itemFor(cell);
  const today = localToday();
  selectedDate = cell === currentCell ? today : selected.from;
  $('cell-title').textContent = selected.label;
  $('cell-dates').textContent = eventFmt.formatRange(selected.from, selected.to-day);
  const countdown = $('cell-countdown');
  countdown.hidden = selected.from <= today;
  const unit = state.view === 'months' ? 'месяца' : 'недели';
  countdown.textContent = countdown.hidden ? '' : `До начала ${unit} — ${formatDuration(today,selected.from)}.`;
  $('cell-periods').hidden = selected.periods.length === 0;
  $('cell-periods').replaceChildren(...selected.periods.map(period => {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'period-chip';
    dot.style.setProperty('--period-color', period.color);
    dot.setAttribute('aria-hidden','true');
    li.append(dot,period.name);
    return li;
  }));
  $('cell-events').replaceChildren(...selected.events.map(record => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'button';
    const marker = document.createElement('span');
    marker.className = 'swatch mark';
    marker.setAttribute('aria-hidden', 'true');
    button.append(marker, record.name);
    button.addEventListener('click', () => { $('cell-dialog').close(); openEvent(record.date,record); });
    li.append(button);
    return li;
  }));
  $('cell-dialog').showModal();
}
$('grid').addEventListener('click', event => {
  const cell = event.target.closest('.cell[data-index]');
  if (cell) openCell(cell);
});
for (const view of ['weeks','months']) {
  $(`view-${view}`).addEventListener('click', () => {
    if (state.view !== view) save({...state, view});
  });
}
for (const button of document.querySelectorAll('dialog .close')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}
$('settings').addEventListener('click', () => {
  $('settings-hint').textContent = state.demo
    ? 'Введите свою дату рождения, чтобы начать личный календарь. Демонстрационные записи будут убраны.'
    : 'Горизонт определяет длину карты. Записи за её пределами останутся в списках.';
  $('birthday').value = state.demo ? '' : state.birth;
  $('birthday').max = iso(localToday());
  $('horizon').value = state.horizon;
  $('settings-error').textContent = '';
  $('backup-error').textContent = '';
  $('settings-dialog').showModal();
  $('birthday').focus();
});
$('settings-form').addEventListener('submit', event => {
  event.preventDefault();
  const birth = $('birthday').value;
  const horizon = $('horizon').valueAsNumber;
  if (!Number.isFinite(parse(birth)) || parse(birth) > localToday()) {
    $('settings-error').textContent = 'Введите дату рождения не позднее сегодняшней.';
    return;
  }
  applyProfile(birth,horizon);
  $('settings-dialog').close();
});
function applyProfile(birth,horizon) {
  const events = state.demo ? state.events.filter(item => !item.id.startsWith('sample')) : state.events;
  const periods = state.demo ? state.periods.filter(item => !item.id.startsWith('sample-')) : state.periods;
  return save({...state, birth, horizon, demo:false, events, periods});
}
$('quick-settings').addEventListener('input', () => { $('quick-settings-error').textContent = ''; });
$('quick-birth').addEventListener('change', event => {
  const birth = event.target.value;
  if (!Number.isFinite(parse(birth)) || parse(birth) > localToday()) {
    $('quick-settings-error').textContent = 'Введите дату рождения не позднее сегодняшней.';
    return;
  }
  if ((state.demo || birth !== state.birth) && applyProfile(birth,state.horizon)) announce('Дата рождения сохранена.');
});
$('quick-horizon').addEventListener('change', event => {
  const input = event.target;
  if (!input.validity.valid) {
    $('quick-settings-error').textContent = 'Введите целое число от 1 до 120.';
    return;
  }
  const horizon = input.valueAsNumber;
  if (horizon !== state.horizon && save({...state,horizon})) announce('Горизонт обзора сохранён.');
});
$('backup-download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([createBackup(state)], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = `pinarik-${iso(localToday())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('backup-open').addEventListener('click', () => {
  $('backup-error').textContent = '';
  $('backup-file').click();
});
$('backup-file').addEventListener('change', async event => {
  const input = event.target;
  const [file] = input.files;
  input.value = '';
  if (!file) return;
  $('backup-open').disabled = true;
  try {
    if (file.size > backupLimit) throw new Error('Выберите резервную копию размером до 2 МБ.');
    const restored = readBackup(await file.text());
    if (!$('settings-dialog').open) return;
    if (!confirm('Заменить текущий календарь данными из резервной копии?')) return;
    const persisted = save(restored);
    $('settings-dialog').close();
    if (persisted) announce('Календарь восстановлен из резервной копии.');
  } catch (error) {
    $('backup-error').textContent = error.message;
  } finally {
    $('backup-open').disabled = false;
  }
});
function defaultDate() {
  return iso(localToday());
}
function openEvent(date, event = null) {
  editing = event;
  $('event-title').textContent = event ? 'Событие' : 'Новое событие';
  $('event-name').value = event?.name || '';
  $('event-date').value = date;
  $('event-date').min = event && event.date < state.birth ? event.date : state.birth;
  $('event-note').value = event?.note || '';
  $('delete-event').hidden = !event;
  $('event-error').textContent = '';
  $('event-dialog').showModal();
  $('event-name').focus();
}
for (const id of ['today-action','new-event','side-add','empty-add']) {
  $(id).addEventListener('click', () => openEvent(defaultDate()));
}
$('cell-add').addEventListener('click', () => {
  $('cell-dialog').close();
  openEvent(iso(selectedDate));
});
$('event-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('event-name').value.trim();
  const date = $('event-date').value;
  if (!name || !Number.isFinite(parse(date))) {
    $('event-error').textContent = 'Укажите название и дату события.';
    return;
  }
  const record = {
    id:editing?.id || newId(),
    name, date, note:$('event-note').value.trim()
  };
  save({...state, events:[...state.events.filter(item => item.id !== record.id),record]});
  $('event-dialog').close();
});
$('delete-event').addEventListener('click', () => {
  if (!editing || !confirm(`Удалить событие «${editing.name}»?`)) return;
  save({...state, events:state.events.filter(item => item.id !== editing.id)});
  $('event-dialog').close();
  $('side-add').focus();
});
for (const id of ['period-start-month','period-end-month']) {
  const select = $(id);
  select.add(new Option('Месяц',''));
  for (let month = 0; month < 12; month++) {
    const name = monthNames.format(Date.UTC(2020,month,1));
    select.add(new Option(name,String(month+1).padStart(2,'0')));
  }
}
function openPeriod(period = null) {
  editingPeriod = period;
  $('period-title').textContent = period ? 'Период' : 'Новый период';
  $('period-name').value = period?.name || '';
  $('period-start-year').value = period ? Number(period.start.slice(0,4)) : '';
  $('period-end-year').value = period ? Number(period.end.slice(0,4)) : '';
  $('period-start-month').value = period ? period.start.slice(5,7) : '';
  $('period-end-month').value = period ? period.end.slice(5,7) : '';
  $('period-color').value = period?.color || '#6879aa';
  $('period-delete').hidden = !period;
  $('period-error').textContent = '';
  $('period-dialog').showModal();
  $('period-name').focus();
}
for (const id of ['period-add','period-empty-add']) {
  $(id).addEventListener('click', () => openPeriod());
}
$('period-form').addEventListener('input', () => { $('period-error').textContent = ''; });
function periodMonth(side) {
  const year = String($(`period-${side}-year`).valueAsNumber).padStart(4,'0');
  return `${year}-${$(`period-${side}-month`).value}`;
}
function lastDayOfMonth(month) {
  const date = new Date(parse(`${month}-01`));
  date.setUTCMonth(date.getUTCMonth()+1,0);
  return iso(date.getTime());
}
$('period-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('period-name').value.trim();
  const first = periodMonth('start');
  const last = periodMonth('end');
  if (!name || first > last) {
    $('period-error').textContent = !name ? 'Введите название периода.' : 'Месяц окончания должен совпадать с месяцем начала или быть позже.';
    return;
  }
  const start = editingPeriod?.start.slice(0,7) === first ? editingPeriod.start : `${first}-01`;
  const end = editingPeriod?.end.slice(0,7) === last ? editingPeriod.end : lastDayOfMonth(last);
  const id = editingPeriod?.id || newId();
  const period = {id, name, start, end, color:$('period-color').value};
  save({...state, periods:[...state.periods.filter(item => item.id !== id),period]});
  $('period-dialog').close();
  $('period-add').focus();
});
$('period-delete').addEventListener('click', () => {
  if (!editingPeriod || !confirm(`Удалить период «${editingPeriod.name}»?`)) return;
  save({...state, periods:state.periods.filter(item => item.id !== editingPeriod.id)});
  $('period-dialog').close();
  $('period-add').focus();
});
window.addEventListener('focus', () => {
  if (!document.querySelector('dialog[open]') && positionedToday !== localToday()) render();
});
const printMenu = $('print-menu');
printMenu.addEventListener('click', event => {
  const option = event.target.closest('button[data-print-mode]');
  if (!option) return;
  printMode = option.dataset.printMode;
  printMenu.open = false;
  $('print-calendar').focus({preventScroll:true});
  window.print();
});
printMenu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !printMenu.open) return;
  event.preventDefault();
  printMenu.open = false;
  $('print-calendar').focus({preventScroll:true});
});
document.addEventListener('click', event => {
  if (printMenu.open && !printMenu.contains(event.target)) printMenu.open = false;
});
function preparePrint(sheet, mode) {
  const today = localToday();
  if (positionedToday !== today) render();
  renderPrintCalendar(sheet,{
    cells, columns:columnsCount, monthly:state.view === 'months', today,
    range:$('range').textContent, demo:state.demo, birth:state.birth,
    decades:nextDecades(parse(state.birth),today,state.horizon),
    mode
  });
}
window.addEventListener('beforeprint', () => preparePrint($('print-sheet'),printMode));
function makeCalendarImage() {
  const sheet = $('print-sheet').cloneNode(true);
  preparePrint(sheet,'color');
  return createCalendarImage(sheet,`pinarik-${iso(localToday())}.png`);
}
$('download-image').addEventListener('click', () => {
  try {
    downloadCalendarImage(makeCalendarImage());
  } catch {
    announce('Не удалось скачать изображение календаря.');
  }
});
const shareImage = $('share-image');
shareImage.addEventListener('click', async () => {
  if (shareImage.hasAttribute('aria-busy')) return;
  shareImage.setAttribute('aria-busy','true');
  try {
    if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
      const data = {files:[makeCalendarImage()]};
      if (navigator.canShare(data)) {
        await navigator.share(data);
        return;
      }
    }
    announce('Системное меню «Поделиться» недоступно в этом браузере. Изображение можно скачать.');
  } catch (error) {
    if (error.name !== 'AbortError') announce('Не удалось поделиться изображением календаря.');
  } finally {
    shareImage.removeAttribute('aria-busy');
  }
});
narrowChart.addEventListener('change', render);
const quoteInterval = 60_000;
let quoteIndex = Math.floor(Math.random() * quotes.length);
function showQuote() {
  const quote = quotes[quoteIndex];
  $('life-quote').textContent = `«${quote.text}»`;
  $('quote-author').textContent = quote.author;
  $('quote-source').textContent = quote.work;
  $('quote-source').href = quote.source;
  $('quote-translation').hidden = !quote.translated;
}
function nextQuote() {
  const offset = 1 + Math.floor(Math.random() * (quotes.length - 1));
  quoteIndex = (quoteIndex + offset) % quotes.length;
  showQuote();
}
showQuote();
$('life-quote-card').hidden = false;
let quoteTimer = setInterval(nextQuote, quoteInterval);
$('quote-refresh').addEventListener('click', () => {
  nextQuote();
  clearInterval(quoteTimer);
  quoteTimer = setInterval(nextQuote, quoteInterval);
});
render();
