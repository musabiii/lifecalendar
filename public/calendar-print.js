const svgNS = 'http://www.w3.org/2000/svg';
const printDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
});
const monthLabels = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const hatches = [
  ['path', {d:'M-1 5 5 -1 M2 8 8 2'}],
  ['path', {d:'M-1 1 5 7 M2 -2 8 4'}],
  ['path', {d:'M3 0v6'}],
  ['path', {d:'M0 3h6'}],
  ['path', {d:'M3 0v6 M0 3h6'}],
  ['circle', {cx:3, cy:3, r:1.05, fill:'#111', stroke:'none'}],
  ['path', {d:'M0 2h3 M3 5h3'}],
  ['path', {d:'M0 0h3v3H0z M3 3h3v3H3z', fill:'#111', stroke:'none'}]
];
const monochrome = {
  past:'#454545', future:'#fafafa', current:'#fafafa',
  outline:'#777', currentOutline:'#111', markFill:'#fff', markStroke:'#111'
};
const empty = { ...monochrome, past:'#fff', future:'#fff', current:'#fff' };

function colorPalette() {
  const styles = getComputedStyle(document.documentElement);
  const color = name => styles.getPropertyValue(name).trim();
  return {
    past:color('--past'), future:color('--future'), current:color('--sheet'),
    outline:color('--line'), currentOutline:color('--orange'), event:color('--event-mark'),
    markFill:color('--event-mark'), markStroke:color('--sheet')
  };
}

function svg(tag, attributes = {}, text) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name,value] of Object.entries(attributes)) node.setAttribute(name,String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

function periodPattern(id, index) {
  const scale = [1, 0.72, 1.4][Math.floor(index/hatches.length)%3];
  const pattern = svg('pattern', {id, width:6, height:6, patternUnits:'userSpaceOnUse', patternTransform:`scale(${scale})`});
  const [tag, attributes] = hatches[index%hatches.length];
  pattern.append(svg(tag, {fill:'none', stroke:'#111', 'stroke-width':0.8, ...attributes}));
  return pattern;
}

function tileFill(past, current, marked, palette) {
  return (marked && palette.event) || (current ? palette.current : past ? palette.past : palette.future);
}

function drawTile(group, x, y, width, height, {past, current, marked, fills = []}, palette) {
  const rect = {x, y, width, height, rx:0.65};
  group.append(svg('rect', {...rect, fill:fills.length ? palette.future : tileFill(past,current,marked,palette)}));
  for (const [index,fill] of fills.entries()) {
    const part = width/fills.length;
    group.append(svg('rect', {x:x+index*part, y, width:part, height, fill}));
  }
  group.append(svg('rect', {...rect, fill:'none', stroke:current ? palette.currentOutline : palette.outline, 'stroke-width':current ? 1.6 : 0.9}));
  if (marked && (!palette.event || fills.length)) group.append(svg('path', {d:diamond(x+width/2,y+height/2), fill:palette.markFill, stroke:palette.markStroke, 'stroke-width':0.9}));
}

function rectangle(x,y,width,height) {
  const round = value => Math.round(value*100)/100;
  return `M${round(x)} ${round(y)}h${round(width)}v${round(height)}h${round(-width)}z`;
}

function diamond(cx,cy) {
  const x = Math.round(cx*100)/100;
  const y = Math.round((cy-3.2)*100)/100;
  return `M${x} ${y}l3.2 3.2-3.2 3.2-3.2-3.2z`;
}

function drawMapTiles(cells, {columns, tileWidth, columnX, rowY, today, periodFills, palette, isEmpty}) {
  const fills = new Map();
  function addFill(color,path) {
    if (!fills.has(color)) fills.set(color,[]);
    fills.get(color).push(path);
  }
  const outlines = [];
  const currentOutlines = [];
  const marks = [];
  const tileHeight = 7.65;
  cells.forEach((cell,index) => {
    const x = columnX(index%columns);
    const y = rowY(Math.floor(index/columns));
    const tile = rectangle(x,y,tileWidth,tileHeight);
    const current = !isEmpty && cell.from <= today && today < cell.to;
    const marked = !isEmpty && cell.events.length > 0;
    const hasPeriod = !isEmpty && cell.periods.length > 0;
    if (hasPeriod) {
      const partWidth = tileWidth/cell.periods.length;
      cell.periods.forEach((period,part) => {
        addFill(periodFills.get(period.id),rectangle(x + part*partWidth,y,partWidth,tileHeight));
      });
    } else {
      addFill(tileFill(cell.to <= today,current,marked,palette),tile);
    }
    if (current) currentOutlines.push(tile);
    else outlines.push(tile);
    if (marked && (!palette.event || hasPeriod)) marks.push(diamond(x+tileWidth/2,y+tileHeight/2));
  });
  const group = svg('g');
  for (const [fill,parts] of fills) {
    if (parts.length) group.append(svg('path',{d:parts.join(''), fill}));
  }
  group.append(svg('path',{d:outlines.join(''), fill:'none', stroke:palette.outline, 'stroke-width':0.9}));
  if (currentOutlines.length) group.append(svg('path',{d:currentOutlines.join(''), fill:'none', stroke:palette.currentOutline, 'stroke-width':1.6}));
  if (marks.length) group.append(svg('path',{d:marks.join(''), fill:palette.markFill, stroke:palette.markStroke, 'stroke-width':0.9}));
  return group;
}

function swatch(style, palette) {
  const icon = svg('svg', {viewBox:'0 0 24 12', width:24, height:12, 'aria-hidden':'true'});
  drawTile(icon,1,1,22,10,style,palette);
  return icon;
}

function dateLabel(date) {
  return `${date.slice(5,7)}.${date.slice(0,4)}`;
}

function printEntry(label, icon) {
  const item = document.createElement('li');
  if (icon) item.append(icon);
  item.append(label);
  return item;
}

export function renderPrintCalendar(sheet, {cells, columns, monthly, today, range, demo, birth, decades, mode}) {
  const isEmpty = mode === 'empty';
  const inColor = mode === 'color';
  const palette = isEmpty ? empty : inColor ? colorPalette() : monochrome;
  const svgMap = sheet.querySelector('.print-map');
  const yearCount = Math.ceil(cells.length/columns);
  const width = 780;
  const left = 62;
  const gap = monthly ? 3 : 1.6;
  const quarterGap = monthly ? 8 : 0;
  const tileWidth = (width-left-2-(columns-1)*gap-3*quarterGap)/columns;
  const rowY = year => 18 + year*10 + Math.floor(year/10)*4;
  const columnX = column => left + column*(tileWidth+gap) + Math.floor(column/3)*quarterGap;
  const height = rowY(yearCount-1) + 10;
  svgMap.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svgMap.setAttribute('width',width);
  svgMap.setAttribute('height',height);
  const orderedPeriods = new Map();
  const printedEvents = new Map();
  for (const cell of cells) {
    if (!cell || isEmpty) continue;
    for (const period of cell.periods) orderedPeriods.set(period.id,period);
    for (const event of cell.events) printedEvents.set(event.id,event);
  }
  const periods = [...orderedPeriods.values()].sort((a,b) => a.start.localeCompare(b.start));
  const definitions = svg('defs');
  const periodFills = new Map(periods.map((period,index) => {
    if (inColor) return [period.id,period.color];
    const id = `print-hatch-${index}`;
    definitions.append(periodPattern(id,index));
    return [period.id,`url(#${id})`];
  }));
  const labels = svg('g', {fill:'#111', 'font-size':9.2, 'font-family':'Arial, sans-serif'});
  labels.append(svg('text',{x:0,y:9},'Год'),svg('text',{x:40,y:9},'Лет'));
  const ticks = monthly ? monthLabels.map((label,index) => [index,label]) : [0,6,12,18,25,31,38,45,51].map(index => [index,String(index+1)]);
  for (const [index,label] of ticks) {
    labels.append(svg('text',{x:columnX(index)+tileWidth/2,y:9,'text-anchor':'middle'},label));
  }
  const birthYear = Number(birth.slice(0,4));
  for (let year = 0; year < yearCount; year++) {
    const attrs = {y:rowY(year)+6, 'font-weight':year%10 === 0 ? 700 : 400};
    labels.append(svg('text',{...attrs,x:0},birthYear+year),svg('text',{...attrs,x:55,'text-anchor':'end'},year));
  }
  svgMap.replaceChildren(definitions,labels,drawMapTiles(cells,{columns,tileWidth,columnX,rowY,today,periodFills,palette,isEmpty}));
  const currentLabel = monthly ? 'Текущий месяц' : 'Текущая неделя';
  sheet.querySelector('.print-caption').textContent = `${monthly ? 'По месяцам' : 'По неделям'} · ${range}${demo ? ' · Демо' : ''}${isEmpty ? ' · Пустые плитки' : ''}`;
  const key = sheet.querySelector('.print-key');
  key.hidden = isEmpty;
  key.replaceChildren(...(isEmpty ? [] : [
    printEntry('Прожито',swatch({past:true},palette)),
    printEntry('Впереди',swatch({},palette)),
    printEntry(currentLabel,swatch({current:true},palette)),
    printEntry('Событие',swatch({marked:true},palette))
  ]));
  const periodList = sheet.querySelector('.print-period-list');
  periodList.parentElement.hidden = !periods.length;
  periodList.replaceChildren(...periods.map(period => {
    const item = printEntry(`${period.name} · `,swatch({fills:[periodFills.get(period.id)]},palette));
    const dates = document.createElement('span');
    dates.className = 'print-period-dates';
    dates.textContent = `${dateLabel(period.start)}-${dateLabel(period.end)}`;
    item.append(dates);
    return item;
  }));
  sheet.querySelector('.print-pattern-note').hidden = inColor || periods.length <= hatches.length*3;
  const eventList = sheet.querySelector('.print-event-list');
  eventList.parentElement.hidden = !printedEvents.size;
  const events = [...printedEvents.values()].sort((a,b) => a.date.localeCompare(b.date));
  eventList.replaceChildren(...events.map(event => printEntry(
    `${printDate.format(new Date(event.date+'T00:00:00Z'))} · ${event.name}`
  )));
  const decadeList = sheet.querySelector('.print-decade-list');
  decadeList.parentElement.hidden = !decades.length;
  decadeList.replaceChildren(...decades.map(({age,remaining}) => printEntry(`${age} — ${remaining}`)));
  const note = sheet.querySelector('.print-age-note');
  note.textContent = monthly ? 'Возраст в строке показывает, сколько лет исполняется в этом календарном году.' : 'Каждая строка начинается в день рождения.';
}

function paintGraphic(context, graphic, x, y) {
  context.save();
  context.translate(x,y);
  context.textBaseline = 'alphabetic';
  for (const shape of graphic.querySelectorAll('path, rect, text')) {
    const attribute = name => shape.getAttribute(name) ?? shape.parentElement.getAttribute(name);
    const fill = attribute('fill');
    if (shape.localName === 'text') {
      context.font = `${attribute('font-weight') ?? 400} ${attribute('font-size')}px ${attribute('font-family')}`;
      const anchor = attribute('text-anchor');
      context.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left';
      context.fillStyle = fill;
      context.fillText(shape.textContent,Number(attribute('x')),Number(attribute('y')));
      continue;
    }

    const path = new Path2D(attribute('d') ?? '');
    if (shape.localName === 'rect') {
      path.roundRect(...['x','y','width','height','rx'].map(name => Number(attribute(name))));
    }
    if (fill !== 'none') {
      context.fillStyle = fill;
      context.fill(path);
    }
    const stroke = attribute('stroke');
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = Number(attribute('stroke-width'));
      context.stroke(path);
    }
  }
  context.restore();
}

function wrapText(context, text, width) {
  const lines = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (context.measureText(candidate).width <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (line && context.measureText(line + character).width > width) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function createCalendarImage(sheet, filename) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const map = sheet.querySelector('.print-map');
  const mapWidth = Number(map.getAttribute('width'));
  const mapHeight = Number(map.getAttribute('height'));
  const margin = 32;
  const width = mapWidth + margin*2;
  const textFont = '13px Arial, sans-serif';
  const lineHeight = 18;
  const mapTop = margin + 87;
  const noteTop = mapTop + mapHeight + 8;
  const detailsTop = noteTop + 29;
  const sections = sheet.querySelector('.print-details');
  const weights = sections.querySelector('.print-decades').hidden ? [1,1] : [1,1.15,.8];
  const available = mapWidth - 18*(weights.length-1);
  const totalWeight = weights.reduce((sum,weight) => sum + weight,0);
  const columns = [...sections.children].filter(section => !section.hidden).map((section,index) => {
    const columnWidth = available*weights[index]/totalWeight;
    context.font = textFont;
    const items = [...section.querySelectorAll('li')].map(item => {
      const icon = item.querySelector('svg');
      return {icon, lines:wrapText(context,item.textContent,columnWidth - (icon ? 30 : 0))};
    });
    const height = 23 + items.reduce((sum,item) => sum + item.lines.length*lineHeight + 3,0);
    return {title:section.querySelector('h2').textContent, columnWidth, items, height};
  });
  const height = Math.ceil(detailsTop + Math.max(0,...columns.map(column => column.height)) + margin);
  const scale = Math.min(2,8192/height,Math.sqrt(16_000_000/(width*height)));
  canvas.width = Math.ceil(width*scale);
  canvas.height = Math.ceil(height*scale);
  context.scale(scale,scale);
  context.fillStyle = '#fff';
  context.fillRect(0,0,canvas.width/scale,canvas.height/scale);
  context.fillStyle = '#111';
  context.textBaseline = 'top';
  context.font = 'bold 28px Georgia, serif';
  context.fillText(sheet.querySelector('h1').textContent,margin,margin);
  context.font = '14px Arial, sans-serif';
  context.fillText(sheet.querySelector('.print-caption').textContent,margin,margin+35);
  context.font = textFont;
  let legendX = margin;
  for (const item of sheet.querySelectorAll('.print-key li')) {
    paintGraphic(context,item.querySelector('svg'),legendX,margin+63);
    context.fillText(item.textContent,legendX+30,margin+62);
    legendX += 50 + context.measureText(item.textContent).width;
  }
  paintGraphic(context,map,margin,mapTop);
  context.font = '11px Arial, sans-serif';
  context.fillText(sheet.querySelector('.print-age-note').textContent,margin,noteTop);
  let columnX = margin;
  for (const column of columns) {
    context.font = 'bold 14px Arial, sans-serif';
    context.fillText(column.title,columnX,detailsTop);
    context.font = textFont;
    let y = detailsTop + 23;
    for (const {icon, lines} of column.items) {
      if (icon) paintGraphic(context,icon,columnX,y+1);
      for (const line of lines) {
        context.fillText(line,columnX + (icon ? 30 : 0),y);
        y += lineHeight;
      }
      y += 3;
    }
    columnX += column.columnWidth + 18;
  }

  // Encode before yielding so the native share dialog can use the current click.
  const data = canvas.toDataURL('image/png');
  const prefix = 'data:image/png;base64,';
  if (!data.startsWith(prefix)) throw new Error('PNG encoding failed');
  const png = Uint8Array.from(atob(data.slice(prefix.length)), character => character.charCodeAt(0));
  return new File([png],filename,{type:'image/png'});
}

export function downloadCalendarImage(png) {
  const url = URL.createObjectURL(png);
  const link = document.createElement('a');
  link.href = url;
  link.download = png.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
