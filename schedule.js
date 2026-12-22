const Schedule = (() => {
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const STEP = 30;
  const DAY_START = 7 * 60;
  const DAY_END = 22 * 60;
  const TYPE_LABELS = { class: 'Class', duty: 'Duty', other: 'Other' };
  const CSV_MARKER = 'Schedule v1';
  const dayAliases = [
    ['m', 'mo', 'mon', 'monday'], ['t', 'tu', 'tue', 'tues', 'tuesday'],
    ['w', 'we', 'wed', 'weds', 'wednesday'], ['r', 'th', 'thu', 'thur', 'thurs', 'thursday'],
    ['f', 'fr', 'fri', 'friday'], ['s', 'sa', 'sat', 'saturday'], ['su', 'sun', 'sunday']
  ];
  const aliases = {
    name: ['subjectname', 'subjecttitle', 'subject', 'classname', 'class', 'coursetitle', 'coursename', 'course', 'description', 'subjectdescription', 'coursedescription', 'classsubjectnamesubjectcode', 'subjectnamesubjectcode', 'name'],
    code: ['code', 'subjectcode', 'classcode', 'coursecode', 'subjectid', 'courseid'],
    day: ['day', 'days', 'dayoftheweek', 'daysoftheweek', 'nameoftheday', 'weekday', 'scheduleday', 'schedulenameoftheday', 'classday', 'meetingday', 'meetingdays'],
    schedule: ['schedule', 'classschedule', 'meetingschedule'],
    time: ['time', 'timerange', 'classtime', 'meetingtime', 'scheduletime', 'startendtime', 'timefromto'],
    start: ['start', 'starttime', 'timestart', 'begin', 'begintime', 'from', 'timefrom', 'timein'],
    end: ['end', 'endtime', 'timeend', 'finish', 'finishtime', 'to', 'timeto', 'timeout'],
    room: ['room', 'roomnumber', 'roomno', 'location', 'venue', 'roombuilding', 'roomnumberbuildingname', 'roomandbuilding', 'roomnumberandbuildingname'],
    building: ['building', 'buildingname', 'campus'],
    notes: ['note', 'notes', 'remarks', 'comments', 'etc', 'etcnotes', 'additionalnotes'],
    section: ['section', 'group', 'classsection', 'subjectsection', 'block'],
    exportMarker: ['schedulizerexport'],
    type: ['type'],
    source: ['source'],
    category: ['colorcategory'],
    color: ['categorycolor']
  };
  const clockPattern = String.raw`\d{1,2}(?::\d{2}(?::\d{2})?)?\s*(?:[ap]\.?m\.?)?`;
  const rangePattern = new RegExp(`(${clockPattern})\\s*(?:[-–—−]|\\bto\\b)\\s*(${clockPattern})`, 'i');
  const text = value => String(value ?? '').trim();
  const normalizeName = value => text(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  const normalizeCode = value => normalizeName(value).replace(/[^\p{L}\p{N}]/gu, '');

  function timeParts(minutes) {
    const hour = Math.floor(minutes / 60);
    return {
      clock: `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')}`,
      period: hour % 24 < 12 ? 'AM' : 'PM'
    };
  }

  function formatTime(minutes) {
    const { clock, period } = timeParts(minutes);
    return `${clock} ${period}`;
  }

  function formatRange(start, end) {
    const first = timeParts(start);
    const last = timeParts(end);
    const startLabel = first.period === last.period ? first.clock : `${first.clock} ${first.period}`;
    return `${startLabel}–${last.clock} ${last.period}`;
  }

  function parseDays(value) {
    const tokens = text(value).toLowerCase().replace(/\./g, '').replace(/\band\b/g, ' ').split(/[\s,;/+&|]+/).filter(Boolean);
    const days = new Set();
    for (const token of tokens) {
      const match = dayAliases.findIndex(names => names.includes(token));
      if (match !== -1) {
        days.add(match);
        continue;
      }
      if (!/^(?:mon|tue|wed|thu|fri|sat|sun|th|su|sa|m|t|w|r|f){2,}$/.test(token)) return [];
      const compactDays = token.match(/mon|tue|wed|thu|fri|sat|sun|th|su|sa|m|t|w|r|f/g);
      for (const day of compactDays) days.add(dayAliases.findIndex(names => names.includes(day)));
    }
    return [...days].sort((a, b) => a - b);
  }

  function parseClock(value) {
    if (typeof value === 'string' && /^0?\.\d+$/.test(value.trim())) return parseClock(Number(value));
    if (typeof value === 'number') {
      if (value >= 0 && value < 1) {
        const minutes = Math.round(value * 1440);
        return Math.abs(value * 1440 - minutes) < 0.0001 ? { minutes, kind: 'fixed' } : null;
      }
      return Number.isInteger(value) && value <= 24 && value >= 1 ? { minutes: value * 60, kind: 'bare' } : null;
    }
    const match = text(value).toLowerCase().match(/^(\d{1,2})(?::(\d{2})(?::(\d{2}))?)?\s*([ap])?\.?m?\.?$/);
    if (!match) return null;
    const [, hours, minutes, seconds, period] = match;
    const hour = Number(hours);
    const minute = Number(minutes || 0);
    if (minute >= 60 || Number(seconds || 0) !== 0) return null;
    if (period) {
      if (hour < 1 || hour > 12) return null;
      return { minutes: ((hour % 12) + (period === 'p' ? 12 : 0)) * 60 + minute, kind: 'period' };
    }
    if (hour > 24 || (hour === 24 && minute !== 0)) return null;
    return { minutes: hour * 60 + minute, kind: hour >= 1 && hour <= 12 ? 'bare' : 'fixed' };
  }

  function timePair(start, end) {
    const a = parseClock(start);
    const b = parseClock(end);
    if (!a || !b) return null;
    const choices = (clock, other) => clock.kind === 'bare' && other.kind === 'period'
      ? [clock.minutes % 720, (clock.minutes % 720) + 720] : [clock.minutes];
    const ranges = choices(a, b).flatMap(from => choices(b, a).map(to => [from, to]));
    const valid = ranges.filter(([from, to]) => to > from && to <= 1440);
    valid.sort(([firstStart, firstEnd], [secondStart, secondEnd]) => (firstEnd - firstStart) - (secondEnd - secondStart));
    return valid[0] || null;
  }

  function readWorkbook(fileBytes, csv) {
    if (csv) {
      let decoded;
      try {
        decoded = new TextDecoder('utf-8', { fatal: true }).decode(fileBytes);
      } catch {
        // Let SheetJS detect legacy CSV encodings when the file is not UTF-8.
      }
      if (decoded !== undefined) return XLSX.read(decoded, { type: 'string', raw: true });
    }
    return XLSX.read(fileBytes, { type: 'array', raw: csv });
  }

  function parseWorkbook(fileBytes, { csv = false } = {}) {
    const workbook = readWorkbook(fileBytes, csv);
    const items = [];
    const issues = [];
    let foundHeader = false;
    for (const sheetName of workbook.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: true, defval: '', blankrows: true });
      if (!rows.some(row => row.some(value => text(value)))) continue;
      let columns;
      const header = rows.findIndex(row => {
        const headings = row.map(normalizeCode);
        columns = Object.fromEntries(Object.entries(aliases).map(([key, labels]) => [key, headings.findIndex(heading => labels.includes(heading))]));
        return (columns.name >= 0 || columns.code >= 0) && (columns.day >= 0 || columns.schedule >= 0)
          && ((columns.start >= 0 && columns.end >= 0) || columns.time >= 0 || columns.schedule >= 0);
      });
      if (header < 0) {
        issues.push(`${sheetName}: class, day, and time headings were not recognized.`);
        continue;
      }
      foundHeader = true;
      const firstRowNumber = XLSX.utils.decode_range(workbook.Sheets[sheetName]['!ref']).s.r + 1;
      for (let index = header + 1; index < rows.length; index++) {
        const row = rows[index];
        if (!row.some(value => text(value))) continue;
        try {
          items.push(parseRow(row, columns));
        } catch (error) {
          issues.push(`${sheetName}, row ${firstRowNumber + index}: ${error.message}`);
        }
      }
    }
    if (!foundHeader) issues.unshift('Add a Subject Name or Subject Code column, a Day column, and start and end times.');
    return { items, issues };
  }

  function parseRow(row, columns) {
    const get = key => row[columns[key]];
    const fromExport = text(get('exportMarker')) === CSV_MARKER;
    const readText = key => {
      const value = text(get(key));
      return fromExport && value.startsWith("'") ? value.slice(1) : value;
    };
    let name = readText('name');
    let code = readText('code');
    if (!fromExport && !code && name) {
      const codePattern = String.raw`[A-Z]{1,8}[ -]?\d{2,}[A-Z]?`;
      const codeFirst = name.match(new RegExp(`^(${codePattern})\\s*[-–—/]\\s*(.+)$`, 'i'));
      const codeLast = name.match(new RegExp(`^(.+?)\\s*\\((${codePattern})\\)$`, 'i'));
      if (codeFirst) [, code, name] = codeFirst;
      else if (codeLast) [, name, code] = codeLast;
      else if (new RegExp(`^${codePattern}$`, 'i').test(name)) [code, name] = [name, ''];
    }
    if (!name && !code) throw new Error('Enter a subject name or code.');

    const schedule = text(get('schedule'));
    const times = text(get('time')) || schedule;
    const range = times.match(rangePattern);
    const dayText = text(get('day')) || schedule.replace(rangePattern, '').replace(/[\s,:;()@-]+$/, '').trim();
    const days = parseDays(dayText);
    if (!days.length) throw new Error('Enter a weekday, such as Wed or Wednesday.');

    const hasTimeColumns = text(get('start')) && text(get('end'));
    const pair = hasTimeColumns ? timePair(get('start'), get('end')) : range && timePair(range[1], range[2]);
    if (!pair) throw new Error('Enter a start and end time with the end after the start.');
    const [start, end] = pair;
    if (start % STEP || end % STEP) throw new Error('Use times ending in :00 or :30.');
    if (start < DAY_START || end > DAY_END) throw new Error('Choose times between 7:00 AM and 10:00 PM.');
    const type = fromExport ? text(get('type')).toLowerCase() || 'class' : 'class';
    if (!Object.hasOwn(TYPE_LABELS, type)) throw new Error('Choose Class, Duty, or Other for Type.');
    const source = fromExport && days.length === 1 && get('source') === 'Manual' ? 'manual' : 'import';
    const categoryName = readText('category');
    const color = text(get('color')).toLowerCase();
    const restore = fromExport ? { categoryName, color: /^#[\da-f]{6}$/.test(color) ? color : '' } : null;
    return {
      name, code, type, source, restore,
      slots: days.map(day => ({ day, start, end })),
      room: [readText('room'), readText('building')].filter(Boolean).join(', '),
      notes: readText('notes'), section: readText('section')
    };
  }

  function findConflict(item, scheduled) {
    const others = scheduled.filter(other => other.id !== item.id);
    if (item.type === 'class') {
      const name = normalizeName(item.name);
      const code = normalizeCode(item.code);
      const duplicate = others.find(other => other.type === 'class' && (
        (name && name === normalizeName(other.name)) || (code && code === normalizeCode(other.code))
      ));
      if (duplicate) return { kind: 'duplicate', item: duplicate };
    }
    for (const other of others) {
      const overlap = item.slots.find(slot => other.slots.some(existing => (
        slot.day === existing.day && slot.start < existing.end && existing.start < slot.end
      )));
      if (overlap) return { kind: 'overlap', item: other, day: overlap.day };
    }
    return null;
  }

  function itemKey(item) {
    return JSON.stringify([item.type, normalizeName(item.name), normalizeCode(item.code), normalizeName(item.section), normalizeName(item.room), item.notes.trim(), item.slots.map(({ day, start, end }) => [day, start, end])]);
  }

  function writeScheduleCsv(schedule) {
    const headings = ['Subject Name', 'Subject Code', 'Day', 'Start Time', 'End Time', 'Room', 'Notes', 'Section', 'Type', 'Color Category', 'Category Color', 'Source', 'Schedulizer Export'];
    // Keep formula-like cell values inert in spreadsheets and reversible on import.
    const csvText = value => /^['=+\-@＝＋－＠]/u.test(value) ? `'${value}` : value;
    const rows = schedule.map(item => {
      const { start, end } = item.slots[0];
      return [
        csvText(item.name), csvText(item.code), item.slots.map(slot => DAYS[slot.day]).join(', '),
        formatTime(start), formatTime(end), csvText(item.room), csvText(item.notes), csvText(item.section),
        TYPE_LABELS[item.type], csvText(item.category.name), item.category.color,
        item.source === 'manual' ? 'Manual' : '', CSV_MARKER
      ];
    });
    const sheet = XLSX.utils.aoa_to_sheet([headings, ...rows]);
    return new Blob(['\ufeff', XLSX.utils.sheet_to_csv(sheet, { forceQuotes: true })], { type: 'text/csv;charset=utf-8' });
  }

  function writeTemplate() {
    const rows = [
      ['Subject Name', 'Subject Code', 'Day', 'Start Time', 'End Time', 'Room', 'Building', 'Notes', 'Section'],
      ['Web Development', 'CS 201', 'Monday', '8:00 AM', '10:00 AM', 'Lab 204', 'Technology Building', '', 'A'],
      ['Web Development', 'CS 201', 'Wednesday', '2:00 PM', '4:00 PM', 'Lab 204', 'Technology Building', 'Alternate section', 'B'],
      ['Data Structures', 'CS 202', 'Tue, Thu', '9:30 AM', '11:00 AM', 'Room 305', 'Main Building', '', 'A']
    ];
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols'] = [23, 16, 17, 14, 14, 16, 24, 26, 12].map(wch => ({ wch }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Classes');
    return new Blob([XLSX.write(book, { bookType: 'xlsx', type: 'array' })], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  return { DAYS, STEP, DAY_START, DAY_END, TYPE_LABELS, formatTime, formatRange, timeParts, findConflict, itemKey, parseWorkbook, writeTemplate, writeScheduleCsv };
})();
