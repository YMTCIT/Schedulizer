const ScheduleExport = (() => {
  const { DAY_START, DAY_END, STEP, TYPE_LABELS, formatTime, formatRange } = Schedule;
  const WIDTH = 1920;
  const HEIGHT = 1080;
  const slots = (DAY_END - DAY_START) / STEP;
  const scripts = new Map();
  const titleOf = item => [item.code, item.name].filter(Boolean).join(' · ');

  function loadScript(path) {
    if (!scripts.has(path)) {
      const load = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = path;
        script.onload = resolve;
        script.onerror = () => {
          script.remove();
          scripts.delete(path);
          reject(new Error(`Unable to load ${path}`));
        };
        document.head.append(script);
      });
      scripts.set(path, load);
    }
    return scripts.get(path);
  }

  function getTheme() {
    const css = getComputedStyle(document.documentElement);
    const get = name => css.getPropertyValue(`--${name}`).trim();
    return {
      page: get('page'), surface: get('surface'), ink: get('ink'), muted: get('muted'),
      header: get('calendar-head'), axis: get('calendar-axis'), alt: get('calendar-alt'),
      line: get('calendar-line'), minor: get('calendar-minor'), label: get('calendar-label')
    };
  }

  function drawSchedule(schedule, days, theme, sample, scale) {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH * scale;
    canvas.height = HEIGHT * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';
    const frame = 44;
    const gridWidth = WIDTH - 2 * frame;
    const top = 84;
    const headerHeight = 45;
    const axisWidth = 115;
    const dayWidth = (gridWidth - axisWidth) / days.length;
    const rowHeight = 28;
    const firstRow = top + headerHeight;
    const bodyHeight = rowHeight * slots;
    const gridBottom = firstRow + bodyHeight;

    function fill(color, x, y, width, height) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width, height);
    }

    function label(value, x, y, options = {}) {
      const { size = 17, weight = 500, color = theme.ink, align = 'left', maxWidth } = options;
      ctx.font = `${weight} ${size}px Inter, sans-serif`;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      const text = String(value).replace(/\s+/g, ' ').trim();
      if (!maxWidth || ctx.measureText(text).width <= maxWidth) {
        ctx.fillText(text, x, y);
        return;
      }
      const letters = Array.from(text.slice(0, 160));
      while (letters.length && ctx.measureText(`${letters.join('')}…`).width > maxWidth) letters.pop();
      ctx.fillText(`${letters.join('')}…`, x, y);
    }

    fill(theme.page, 0, 0, WIDTH, HEIGHT);
    label(sample ? 'Sample schedule' : 'Weekly schedule', frame, 46, { size: 34, weight: 750 });
    fill(theme.surface, frame, top, gridWidth, gridBottom - top);
    fill(theme.header, frame, top, gridWidth, headerHeight);
    fill(theme.axis, frame, firstRow, axisWidth, bodyHeight);
    label('TIME', frame + axisWidth / 2, top + headerHeight / 2, { color: theme.muted, align: 'center', weight: 680, size: 14 });
    days.forEach((day, index) => {
      const x = frame + axisWidth + index * dayWidth;
      if (index % 2) fill(theme.alt, x, firstRow, dayWidth, bodyHeight);
      fill(theme.line, x, top, 1, gridBottom - top);
      label(day, x + dayWidth / 2, top + headerHeight / 2, { color: theme.label, align: 'center', weight: 700, size: 18 });
    });
    for (let i = 0; i <= slots; i++) {
      const y = firstRow + i * rowHeight;
      fill(i % 2 ? theme.minor : theme.line, frame + axisWidth, y, gridWidth - axisWidth, 1);
      if (!(i % 2)) {
        const time = DAY_START + i * STEP;
        const labelY = i === slots ? y - 10 : y + 12;
        label(formatTime(time), frame + axisWidth / 2, labelY, { color: theme.muted, align: 'center', size: 14, weight: 570 });
      }
    }

    for (const item of schedule) {
      for (const slot of item.slots) {
        const x = frame + axisWidth + slot.day * dayWidth + 5;
        const y = firstRow + (slot.start - DAY_START) / STEP * rowHeight + 2;
        const w = dayWidth - 10;
        const h = (slot.end - slot.start) / STEP * rowHeight - 4;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 7);
        ctx.clip();
        fill(item.colors.fill, x, y, w, h);
        fill(item.colors.edge, x, y, 5, h);
        const color = item.colors.ink;
        const maxWidth = w - 24;
        label(titleOf(item), x + 14, y + (h < 30 ? h / 2 : 15), { color, maxWidth, size: h < 30 ? 14 : 17, weight: 750 });
        if (h >= 48) label(formatRange(slot.start, slot.end), x + 14, y + 36, { color, maxWidth, size: 14 });
        if (h >= 73 && item.room) label(item.room, x + 14, y + 56, { color, maxWidth, size: 14 });
        if (h >= 95 && item.notes) label(item.notes, x + 14, y + (item.room ? 76 : 56), { color, maxWidth, size: 13 });
        ctx.restore();
      }
    }
    ctx.strokeStyle = theme.line;
    ctx.strokeRect(frame + .5, top + .5, gridWidth - 1, gridBottom - top);

    const categories = new Map(schedule.map(item => [item.category.id, item.category]));
    let x = frame;
    let y = gridBottom + 25;
    for (const { color, name } of categories.values()) {
      ctx.font = '620 15px Inter, sans-serif';
      const width = ctx.measureText(name).width + 43;
      if (x + width > WIDTH - frame) {
        x = frame;
        y += 23;
      }
      if (y > HEIGHT - 16) break;
      fill(color, x, y - 5, 10, 10);
      label(name, x + 16, y, { color: theme.label, size: 15, weight: 620 });
      x += width;
    }
    return canvas;
  }

  const argb = hex => `FF${hex.length === 4 ? hex.slice(1).replace(/(.)/g, '$1$1').toUpperCase() : hex.slice(1).toUpperCase()}`;
  const cellFill = color => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: argb(color) } });

  function addCalendarSheet(book, schedule, days, theme, sample) {
    const sheet = book.addWorksheet('Weekly Schedule', {
      views: [{ state: 'frozen', xSplit: 1, ySplit: 2, showGridLines: false }],
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
    });
    sheet.columns = [{ width: 14 }, ...days.map(() => ({ width: 25 }))];
    sheet.mergeCells(1, 1, 1, days.length + 1);
    const title = sheet.getCell(1, 1);
    title.value = sample ? 'Sample schedule' : 'Weekly schedule';
    title.font = { size: 19, bold: true, color: { argb: argb(theme.ink) } };
    title.alignment = { vertical: 'middle', indent: 1 };
    title.fill = cellFill(theme.surface);
    sheet.getRow(1).height = 30;
    sheet.getRow(2).height = 23;
    ['Time', ...days].forEach((label, index) => {
      const cell = sheet.getCell(2, index + 1);
      cell.value = label;
      cell.fill = cellFill(theme.header);
      cell.font = { bold: true, color: { argb: argb(theme.label) } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    for (let i = 0; i <= slots; i++) {
      const row = sheet.getRow(i + 3);
      row.height = i === slots ? 15 : 23;
      const axis = row.getCell(1);
      axis.value = (DAY_START + i * STEP) / 1440;
      axis.numFmt = 'h:mm AM/PM';
      axis.fill = cellFill(theme.axis);
      axis.alignment = { horizontal: 'center', vertical: 'middle' };
      axis.font = { size: 9, color: { argb: argb(theme.muted) } };
      for (let column = 2; column <= days.length + 1; column++) {
        const cell = row.getCell(column);
        cell.fill = cellFill(column % 2 ? theme.alt : theme.surface);
        const border = { style: 'thin', color: { argb: argb(theme.line) } };
        cell.border = { left: border, top: border };
      }
    }
    for (const item of schedule) {
      for (const slot of item.slots) {
        const column = slot.day + 2;
        const from = (slot.start - DAY_START) / STEP + 3;
        const length = (slot.end - slot.start) / STEP;
        const cell = sheet.getCell(from, column);
        cell.value = length === 1 ? titleOf(item) : [titleOf(item), formatRange(slot.start, slot.end), item.room].filter(Boolean).join('\n');
        cell.fill = cellFill(item.colors.fill);
        cell.font = { bold: true, size: 10, color: { argb: argb(item.colors.ink) } };
        cell.border = { left: { style: 'medium', color: { argb: argb(item.colors.edge) } } };
        cell.alignment = { indent: 1, vertical: 'middle', wrapText: true };
        if (length > 1) sheet.mergeCells(from, column, from + length - 1, column);
      }
    }
    sheet.pageSetup.printArea = `A1:${String.fromCharCode(65 + days.length)}${slots + 3}`;
  }

  function addDetailsSheet(book, schedule, days, theme) {
    const sheet = book.addWorksheet('Schedule Items', {
      views: [{ state: 'frozen', ySplit: 1 }]
    });
    const headings = ['Activity', 'Subject Code', 'Type', 'Category', 'Day', 'Start Time', 'End Time', 'Room', 'Section', 'Notes'];
    sheet.columns = [30, 15, 13, 18, 15, 14, 14, 27, 14, 42].map((width, index) => ({ header: headings[index], width }));
    sheet.getRow(1).font = { bold: true, color: { argb: argb(theme.ink) } };
    sheet.getRow(1).fill = cellFill(theme.header);
    for (const item of schedule) {
      for (const slot of item.slots) {
        const start = slot.start / 1440;
        const end = slot.end / 1440;
        const row = sheet.addRow([item.name || item.code, item.code, TYPE_LABELS[item.type], item.category.name, days[slot.day], start, end, item.room, item.section, item.notes]);
        row.getCell(4).fill = cellFill(item.colors.fill);
        row.getCell(4).font = { color: { argb: argb(item.colors.ink) } };
        row.getCell(6).numFmt = 'h:mm AM/PM';
        row.getCell(7).numFmt = 'h:mm AM/PM';
        row.getCell(10).alignment = { wrapText: true };
      }
    }
    sheet.autoFilter = `A1:J${sheet.rowCount}`;
  }

  async function writeExcel(schedule, days, theme, sample, canvas) {
    await loadScript('assets/exceljs.min.js');
    const book = new ExcelJS.Workbook();
    book.creator = 'Schedulizer';
    addCalendarSheet(book, schedule, days, theme, sample);
    addDetailsSheet(book, schedule, days, theme);
    const preview = book.addWorksheet('1080p Preview', {
      views: [{ showGridLines: false, zoomScale: 55, zoomScaleNormal: 100 }]
    });
    const image = book.addImage({ base64: canvas.toDataURL('image/png'), extension: 'png' });
    preview.addImage(image, { tl: { col: 0, row: 0 }, ext: { width: WIDTH, height: HEIGHT }, editAs: 'oneCell' });
    return new Blob([await book.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  async function create(format, schedule, days, sample) {
    if (format === 'csv') return Schedule.writeScheduleCsv(schedule);
    const theme = getTheme();
    await document.fonts.ready;
    const canvas = drawSchedule(schedule, days, theme, sample, format === 'pdf' ? 2 : 1);
    if (format === 'png') {
      return new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Unable to encode the schedule image')), 'image/png');
      });
    }
    if (format === 'xlsx') return writeExcel(schedule, days, theme, sample, canvas);
    await loadScript('assets/jspdf.umd.min.js');
    const documentPdf = new jspdf.jsPDF({
      orientation: 'landscape', unit: 'px', format: [WIDTH, HEIGHT], compress: true, hotfixes: ['px_scaling']
    });
    documentPdf.setProperties({ title: sample ? 'Sample schedule' : 'Weekly schedule', creator: 'Schedulizer' });
    documentPdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, WIDTH, HEIGHT, undefined, 'FAST');
    return documentPdf.output('blob');
  }

  return { create };
})();
