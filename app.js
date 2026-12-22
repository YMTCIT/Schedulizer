(() => {
  const { DAYS, STEP, DAY_START, DAY_END, TYPE_LABELS, formatTime, formatRange, timeParts, findConflict, itemKey, parseWorkbook, writeTemplate } = Schedule;
  const $ = id => document.getElementById(id);
  const typeIcons = { class: 'book', duty: 'duty', other: 'other' };
  const defaultColors = { class: '#6c65ed', duty: '#dfa34a', other: '#44a987' };
  const sampleRows = [
    ['CS 201', 'Web Development', 'class', 0, 480, 600, 'Lab 204'],
    ['', 'Library duty', 'duty', 0, 780, 900, 'Main Library'],
    ['CS 202', 'Data Structures', 'class', 1, 570, 690, 'Room 305'],
    ['CS 204', 'Discrete Mathematics', 'class', 1, 960, 1080, 'Room 208'],
    ['CS 203', 'Database Systems', 'class', 2, 510, 630, 'Lab 102'],
    ['', 'Library duty', 'duty', 2, 780, 930, 'Main Library'],
    ['IT 210', 'UI/UX Design', 'class', 3, 600, 720, 'Design Studio'],
    ['', 'Study group', 'other', 3, 840, 930, 'Learning Commons'],
    ['CS 205', 'Computer Networks', 'class', 4, 480, 600, 'Lab 301'],
    ['', 'Library duty', 'duty', 4, 810, 930, 'Main Library'],
    ['PE 201', 'Physical Education', 'class', 5, 600, 690, 'Sports Hall'],
    ['CS 201', 'Web Development', 'class', 2, 690, 810, 'Lab 204', 'Section B'],
    ['CS 206', 'Software Engineering', 'class', 2, 840, 960, 'Room 302'],
    ['CS 207', 'Operating Systems', 'class', 5, 780, 900, 'Lab 101']
  ];
  const sampleItems = sampleRows.map(([code, name, type, day, start, end, room, section = ''], index) => ({
    id: `sample-${index}`, code, name, type, slots: [{ day, start, end }], room, section, notes: '', source: 'sample'
  }));
  const previewItems = sampleItems.slice(0, 11);
  const fileInput = $('file-input');
  const dropZone = $('drop-zone');
  const importMessage = $('import-message');
  const itemSearch = $('item-search');
  const itemsList = $('items-list');
  const timetable = $('timetable');
  const activityDialog = $('activity-dialog');
  const activityForm = $('activity-form');
  const activityFields = activityForm.elements;
  const detailsDialog = $('details-dialog');
  const categoryForm = $('category-form');
  const cardColorList = $('card-color-list');
  const exportActions = $('export-actions');
  const toast = $('toast');
  let items = [];
  let selected = new Set();
  let active = false;
  let nextId = 0;
  let importVersion = 0;
  let draggedId = null;
  let editingId = null;
  let detailsId = null;
  let toastTimer;
  let polishing = false;
  let dark = false;
  let categories;
  let nextCategory = 0;
  let exportVersion = 0;
  let exporting = false;
  const cardCategories = new Map();

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    svg.classList.add('icon');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', `#i-${name}`);
    svg.append(use);
    return svg;
  }

  const titleOf = item => item.name || item.code;
  const scheduledItems = () => items.filter(item => selected.has(item.id));
  const visibleItems = () => active ? scheduledItems() : previewItems;
  const getItem = id => items.find(item => item.id === id);
  const slotLabel = slot => `${DAYS[slot.day]}, ${formatRange(slot.start, slot.end)}`;
  const itemNoun = count => count === 1 ? 'item' : 'items';

  function calendarDays() {
    const relevant = active ? items : previewItems;
    return relevant.some(item => item.slots.some(slot => slot.day === 6)) ? DAYS : DAYS.slice(0, 6);
  }

  function mixColor(base, color, amount) {
    const channels = [1, 3, 5].map(index => {
      const a = parseInt(base.slice(index, index + 2), 16);
      const b = parseInt(color.slice(index, index + 2), 16);
      return Math.round(a + (b - a) * amount).toString(16).padStart(2, '0');
    });
    return `#${channels.join('')}`;
  }

  function getCategory(item) {
    return categories.get(cardCategories.get(item.id) || item.type);
  }

  function palette(category) {
    const edge = category.color;
    return {
      edge,
      fill: dark ? mixColor('#202337', edge, .26) : mixColor('#ffffff', edge, .14),
      ink: dark ? mixColor('#faf8ff', edge, .19) : mixColor('#181a2b', edge, .38)
    };
  }

  function colorCard(node, category) {
    const { fill, edge, ink } = palette(category);
    node.style.setProperty('--event-fill', fill);
    node.style.setProperty('--event-edge', edge);
    node.style.setProperty('--event-ink', ink);
  }

  function conflictLabel(conflict) {
    return conflict.kind === 'duplicate'
      ? `Same subject as ${titleOf(conflict.item)}`
      : `Overlaps ${titleOf(conflict.item)} on ${DAYS[conflict.day]}`;
  }

  function renderItems() {
    $('item-count').textContent = items.length;
    $('item-count').setAttribute('aria-label', `${items.length} ${itemNoun(items.length)}`);
    $('items-empty').hidden = items.length > 0;
    $('items-controls').hidden = items.length === 0;
    $('search-box').hidden = items.length < 7;
    if (items.length < 7) itemSearch.value = '';
    const query = itemSearch.value.trim().toLowerCase();
    const matches = items.filter(item => [item.name, item.code, item.room, item.section, ...item.slots.map(slot => DAYS[slot.day])]
      .some(value => value.toLowerCase().includes(query)));
    const scheduled = scheduledItems();
    const cards = matches.map(item => makeItemCard(item, scheduled));
    if (items.length && !cards.length) cards.push(element('p', 'no-results', 'No items match your search.'));
    itemsList.replaceChildren(...cards);
  }

  function makeItemCard(item, scheduled) {
    const chosen = selected.has(item.id);
    const conflict = chosen ? null : findConflict(item, scheduled);
    const card = element('div', 'item-card');
    card.dataset.state = chosen ? 'scheduled' : conflict ? 'conflict' : 'available';
    colorCard(card, getCategory(item));
    const toggle = element('button', 'item-toggle');
    toggle.type = 'button';
    toggle.dataset.id = item.id;
    toggle.setAttribute('aria-pressed', String(chosen));
    if (conflict) toggle.setAttribute('aria-disabled', 'true');
    toggle.draggable = !chosen && !conflict;
    const badge = element('span', 'item-icon');
    badge.append(icon(typeIcons[item.type]));
    const copy = element('span', 'item-copy');
    copy.append(element('strong', 'item-name', titleOf(item)));
    const description = [item.name && item.code, item.section, item.room].filter(Boolean).join(' · ');
    if (description) copy.append(element('span', 'item-code', description));
    copy.append(element('span', 'item-meta', item.slots.map(slotLabel).join(' / ')));
    if (item.notes) copy.append(element('span', 'item-meta', item.notes));
    copy.append(element('span', 'item-status', chosen ? 'Scheduled' : conflict ? conflictLabel(conflict) : 'Available'));
    const action = element('span', 'item-action');
    action.append(icon(chosen ? 'check' : conflict ? 'lock' : 'plus'));
    toggle.append(badge, copy, action);
    card.append(toggle);
    if (item.source === 'manual') {
      card.classList.add('has-edit');
      const edit = element('button', 'icon-button item-edit');
      edit.type = 'button';
      edit.dataset.edit = item.id;
      edit.setAttribute('aria-label', `Edit ${titleOf(item)}`);
      edit.append(icon('edit'));
      card.append(edit);
    }
    return card;
  }

  function renderCalendar() {
    const visible = visibleItems();
    const days = calendarDays();
    timetable.style.setProperty('--days', days.length);
    timetable.style.setProperty('--hours', (DAY_END - DAY_START) / 60);

    const top = element('div', 'week-head');
    top.append(element('div', 'day-label time-heading', 'Time'));
    days.forEach(day => top.append(element('div', 'day-label', day)));
    const body = element('div', 'week-body');
    const axis = element('div', 'time-axis');
    for (let time = DAY_START; time <= DAY_END; time += 60) {
      const { clock, period } = timeParts(time);
      const label = element('span', 'time-label', clock);
      label.style.setProperty('--slot', (time - DAY_START) / STEP);
      label.append(element('small', '', period));
      axis.append(label);
    }
    body.append(axis);
    days.forEach((_, day) => {
      const column = element('div', 'day-column');
      column.dataset.day = day;
      column.setAttribute('aria-label', DAYS[day]);
      for (const item of visible) {
        for (const slot of item.slots.filter(meeting => meeting.day === day)) {
          column.append(makeEvent(item, slot));
        }
      }
      body.append(column);
    });
    if (active && !visible.length) {
      const empty = element('div', 'calendar-empty');
      empty.append(element('div', '', 'Click or drag an available item to add it to your schedule.'));
      body.append(empty);
    }
    timetable.replaceChildren(top, body);

    $('sample-label').hidden = active;
    const used = new Set(visible.map(item => getCategory(item).id));
    const legend = [...categories.values()].filter(category => category.id in defaultColors || used.has(category.id));
    $('legend').replaceChildren(...legend.map(category => {
      const label = element('span');
      colorCard(label, category);
      label.append(element('i'), document.createTextNode(category.name));
      return label;
    }));
    updateExportButtons();
  }

  function positionEvent(block, slot) {
    block.style.setProperty('--from', (slot.start - DAY_START) / STEP);
    block.style.setProperty('--length', (slot.end - slot.start) / STEP);
  }

  function makeEvent(item, slot) {
    const block = element(active || polishing ? 'button' : 'div', 'event');
    colorCard(block, getCategory(item));
    block.title = [item.code && item.name ? `${item.code} · ${item.name}` : titleOf(item), slotLabel(slot), item.room].filter(Boolean).join('\n');
    if (active || polishing) {
      block.type = 'button';
      block.dataset.event = item.id;
      const action = polishing ? 'Change color for' : 'Details for';
      block.setAttribute('aria-label', `${action} ${titleOf(item)}, ${slotLabel(slot)}`);
    }
    if (slot.end - slot.start === STEP) block.classList.add('is-short');
    else if (slot.end - slot.start === 2 * STEP) block.classList.add('is-compact');
    const description = item.code && item.name ? item.name : item.room;
    block.append(element('strong', '', item.code || item.name));
    if (description) block.append(element('span', 'event-description', description));
    block.append(element('span', 'event-time', formatRange(slot.start, slot.end)));
    positionEvent(block, slot);
    return block;
  }

  function render() {
    renderItems();
    renderCalendar();
    if (polishing) {
      renderCategories();
      renderCardColors();
    }
    $('reset-button').disabled = !active && importMessage.hidden && !dropZone.disabled;
  }

  function renderCategories() {
    const rows = [...categories.values()].map(category => {
      const row = element('div', 'category-row');
      const label = element('label', '', category.name);
      const input = element('input');
      input.type = 'color';
      input.value = category.color;
      input.dataset.category = category.id;
      input.setAttribute('aria-label', `${category.name} color`);
      label.append(input);
      row.append(label);
      if (!(category.id in defaultColors)) {
        const remove = element('button', 'icon-button');
        remove.type = 'button';
        remove.dataset.removeCategory = category.id;
        remove.setAttribute('aria-label', `Remove ${category.name} category`);
        remove.append(icon('close'));
        row.append(remove);
      }
      return row;
    });
    $('category-list').replaceChildren(...rows);
  }

  function renderCardColors() {
    const rows = visibleItems().map(item => {
      const row = element('div', 'card-color-row');
      const label = element('label', 'card-color-label', titleOf(item));
      label.htmlFor = `color-${item.id}`;
      label.append(element('small', '', item.slots.map(slotLabel).join(' / ')));
      const select = element('select', 'card-color-choice');
      select.id = label.htmlFor;
      select.dataset.card = item.id;
      for (const category of categories.values()) select.add(new Option(category.name, category.id));
      const category = getCategory(item);
      select.value = category.id;
      colorCard(select, category);
      row.append(label, select);
      return row;
    });
    if (!rows.length) rows.push(element('p', 'no-results', 'Schedule an item to change its card color.'));
    cardColorList.replaceChildren(...rows);
  }

  function addCategory(event) {
    event.preventDefault();
    const name = $('category-name').value.trim();
    const message = $('category-message');
    const duplicate = [...categories.values()].some(category => category.name.toLowerCase() === name.toLowerCase());
    if (!name || duplicate) {
      message.textContent = duplicate ? 'A category with this name already exists.' : 'Enter a category name.';
      message.hidden = false;
      $('category-name').focus();
      return;
    }
    createCategory(name, $('category-color').value);
    categoryForm.reset();
    message.hidden = true;
    renderCategories();
    renderCardColors();
    $('category-name').focus();
  }

  function createCategory(name, color) {
    const id = `custom-${++nextCategory}`;
    const category = { id, name, color };
    categories.set(id, category);
    return category;
  }

  function setPolishing(value) {
    polishing = value;
    $('planner-intro').hidden = value;
    $('planner-sidebar').hidden = value;
    $('polish-intro').hidden = !value;
    $('polish-sidebar').hidden = !value;
    $('next-button').hidden = value;
    exportActions.hidden = !value;
    if (value) {
      renderCategories();
      renderCardColors();
    }
  }

  function changeStep(value) {
    setPolishing(value);
    renderCalendar();
    (value ? $('polish-title') : $('add-button')).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function setTheme(value) {
    dark = value;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('theme-button').setAttribute('aria-pressed', String(dark));
  }

  function updateExportButtons() {
    const disabled = exporting || !visibleItems().length;
    exportActions.setAttribute('aria-busy', String(exporting));
    exportActions.querySelectorAll('button').forEach(button => { button.disabled = disabled; });
  }

  async function exportSchedule(format) {
    if (exporting || !visibleItems().length) return;
    const version = ++exportVersion;
    exporting = true;
    updateExportButtons();
    const schedule = visibleItems().map(item => {
      const category = getCategory(item);
      return { ...item, category, colors: palette(category) };
    });
    const days = calendarDays();
    const filename = active ? 'schedulizer-schedule' : 'schedulizer-sample';
    try {
      const blob = await ScheduleExport.create(format, schedule, days, !active);
      if (version !== exportVersion) return;
      saveBlob(blob, `${filename}.${format}`);
      showToast(`${format === 'xlsx' ? 'Excel' : format.toUpperCase()} download ready.`);
    } catch (error) {
      if (version === exportVersion) {
        console.error('Schedule export failed', error);
        showToast('The download could not be created. Try again.', 'info');
      }
    } finally {
      if (version === exportVersion) {
        exporting = false;
        updateExportButtons();
      }
    }
  }

  function showToast(message, symbol = 'check') {
    clearTimeout(toastTimer);
    toast.replaceChildren(icon(symbol), document.createTextNode(message));
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
  }

  function toggleItem(id, { focusItem = false, addOnly = false } = {}) {
    const item = getItem(id);
    if (!item) return;
    if (selected.has(id)) {
      if (addOnly) return;
      selected.delete(id);
      showToast(`${titleOf(item)} removed from your schedule.`);
    } else {
      const conflict = findConflict(item, scheduledItems());
      if (conflict) {
        showToast(conflictLabel(conflict), 'info');
        return;
      }
      selected.add(id);
      showToast(`${titleOf(item)} added to your schedule.`);
    }
    render();
    if (focusItem) itemsList.querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true });
  }

  function showImportMessage(message, status, issues = []) {
    importMessage.dataset.status = status;
    importMessage.replaceChildren(document.createTextNode(message));
    if (issues.length) {
      const details = element('details');
      const list = element('ul');
      issues.slice(0, 8).forEach(issue => list.append(element('li', '', issue)));
      if (issues.length > 8) list.append(element('li', '', `Plus ${issues.length - 8} more. Use the Excel template to check the workbook format.`));
      details.append(element('summary', '', 'See import details'), list);
      importMessage.append(details);
    }
    importMessage.hidden = false;
  }

  function restoreCategories(savedColors, replaceColors) {
    const byName = new Map([...categories.values()].map(category => [category.name.toLowerCase(), category]));
    const restoredColors = new Map();
    const used = new Set();
    for (const { id, name, color } of savedColors) {
      const lowerName = name.toLowerCase();
      const key = `${lowerName}\0${color}`;
      let category = restoredColors.get(key) || byName.get(lowerName);
      if (category && category.color !== color && replaceColors && !used.has(category.id)) category.color = color;
      if (!category || category.color !== color) {
        let uniqueName = name;
        for (let suffix = 2; byName.has(uniqueName.toLowerCase()); suffix++) uniqueName = `${name} (${suffix})`;
        category = createCategory(uniqueName, color);
        byName.set(uniqueName.toLowerCase(), category);
      }
      restoredColors.set(key, category);
      used.add(category.id);
      cardCategories.set(id, category.id);
    }
  }

  async function importFile(file) {
    if (!file) return;
    const version = ++importVersion;
    setImportBusy(true);
    importMessage.hidden = true;
    $('reset-button').disabled = false;
    try {
      if (!/\.(xlsx|xlsm|xls|csv)$/i.test(file.name)) throw new Error('Choose an XLSX, XLS, XLSM, or CSV file.');
      const bytes = await file.arrayBuffer();
      if (version !== importVersion) return;
      const { items: imported, issues } = parseWorkbook(bytes, { csv: /\.csv$/i.test(file.name) });
      if (!imported.length) {
        showImportMessage('No schedule items could be imported from this file.', 'error', issues);
        return;
      }

      const kept = items.filter(item => item.source !== 'sample');
      const known = new Map(kept.map(item => [itemKey(item), item]));
      const knownImports = new Map(kept.filter(item => item.source === 'import').map(item => [itemKey(item), item]));
      for (const item of kept) {
        if (selected.has(item.id)) known.set(itemKey(item), item);
      }
      const additions = [];
      const toRestore = new Set();
      const savedColors = [];
      for (const { restore, ...item } of imported) {
        const key = itemKey(item);
        const match = (restore ? known : knownImports).get(key);
        if (match) {
          if (restore) toRestore.add(match);
          continue;
        }
        const added = { ...item, id: `item-${++nextId}` };
        if (!known.has(key)) known.set(key, added);
        if (added.source === 'import') knownImports.set(key, added);
        additions.push(added);
        if (restore) {
          toRestore.add(added);
          if (restore.categoryName && restore.color) savedColors.push({ id: added.id, name: restore.categoryName, color: restore.color });
        }
      }
      items = [...kept, ...additions];
      selected = new Set(kept.filter(item => selected.has(item.id)).map(item => item.id));
      restoreCategories(savedColors, !kept.length);
      const scheduled = scheduledItems();
      let blocked = 0;
      let restored = 0;
      for (const item of toRestore) {
        if (selected.has(item.id)) continue;
        if (findConflict(item, scheduled)) {
          blocked++;
          continue;
        }
        selected.add(item.id);
        scheduled.push(item);
        restored++;
      }
      if (kept.length !== items.length) itemSearch.value = '';
      active = true;
      const duplicateCount = imported.length - additions.length;
      const noun = toRestore.size ? itemNoun(additions.length) : additions.length === 1 ? 'class option' : 'class options';
      const parts = [additions.length ? `${additions.length} ${noun} imported.` : 'This file added no new items.'];
      if (restored) parts.push(`${restored} restored to your schedule.`);
      if (blocked) parts.push(`${blocked} left unscheduled due to conflicts.`);
      if (duplicateCount) parts.push(`${duplicateCount} ${duplicateCount === 1 ? 'duplicate' : 'duplicates'} skipped.`);
      if (issues.length) parts.push(`${issues.length} ${issues.length === 1 ? 'issue' : 'issues'} to review.`);
      showImportMessage(parts.join(' '), issues.length || blocked ? 'warning' : 'success', issues);
    } catch (error) {
      if (version !== importVersion) return;
      const message = /Choose an/.test(error.message) ? error.message : 'This file could not be read. Try a workbook saved from Excel or use the template.';
      showImportMessage(message, 'error');
    } finally {
      if (version === importVersion) {
        setImportBusy(false);
        render();
      }
    }
  }

  function setImportBusy(busy) {
    dropZone.disabled = busy;
    dropZone.setAttribute('aria-busy', String(busy));
    $('upload-title').textContent = busy ? 'Reading workbook…' : 'Click to upload';
  }

  function downloadTemplate() {
    saveBlob(writeTemplate(), 'Schedulizer-class-template.xlsx');
  }

  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = element('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function clearDrag() {
    draggedId = null;
    timetable.classList.remove('is-dragging');
    timetable.querySelectorAll('.drop-marker').forEach(marker => marker.remove());
    timetable.querySelectorAll('.is-drop-target').forEach(column => column.classList.remove('is-drop-target'));
  }

  function showDragSlots(item) {
    timetable.classList.add('is-dragging');
    for (const slot of item.slots) {
      const column = timetable.querySelector(`[data-day="${slot.day}"]`);
      if (!column) continue;
      const marker = element('div', 'event drop-marker');
      positionEvent(marker, slot);
      column.classList.add('is-drop-target');
      column.append(marker);
    }
  }

  function initializeForm() {
    DAYS.forEach((day, index) => activityFields.day.add(new Option(day, index)));
    for (let time = DAY_START; time <= DAY_END; time += STEP) {
      if (time < DAY_END) activityFields.start.add(new Option(formatTime(time), time));
      if (time > DAY_START) activityFields.end.add(new Option(formatTime(time), time));
    }
  }

  function getActivityDraft() {
    const type = activityFields.type.value;
    return {
      id: editingId, type, source: 'manual', section: '',
      name: activityFields.activityName.value.trim(),
      code: type === 'class' ? activityFields.code.value.trim() : '',
      room: activityFields.room.value.trim(), notes: activityFields.notes.value.trim(),
      slots: [{ day: Number(activityFields.day.value), start: Number(activityFields.start.value), end: Number(activityFields.end.value) }]
    };
  }

  function updateActivityMessage() {
    const draft = getActivityDraft();
    const [slot] = draft.slots;
    const conflict = slot.start < slot.end ? findConflict(draft, scheduledItems()) : null;
    const error = slot.start >= slot.end ? 'End time must be after start time.' : '';
    const message = error || (conflict ? `${conflictLabel(conflict)}. You can save this activity as an option.` : '');
    activityFields.end.setCustomValidity(error);
    $('activity-code-field').hidden = draft.type !== 'class';
    $('activity-message').hidden = !message;
    $('activity-message').textContent = message;
    $('activity-message').classList.toggle('is-error', Boolean(error));
  }

  function openActivity(item) {
    editingId = item?.id || null;
    activityForm.reset();
    activityFields.type.value = item?.type || 'duty';
    activityFields.day.value = item?.slots[0].day ?? 0;
    activityFields.start.value = item?.slots[0].start ?? 780;
    activityFields.end.value = item?.slots[0].end ?? 900;
    activityFields.activityName.value = item?.name || '';
    activityFields.activityName.setCustomValidity('');
    activityFields.code.value = item?.code || '';
    activityFields.room.value = item?.room || '';
    activityFields.notes.value = item?.notes || '';
    $('activity-title').textContent = item ? 'Edit activity' : 'Add an activity';
    $('save-activity').textContent = item ? 'Save changes' : 'Add activity';
    $('delete-activity').hidden = !item;
    updateActivityMessage();
    activityDialog.showModal();
  }

  function saveActivity(event) {
    event.preventDefault();
    const draft = getActivityDraft();
    if (!draft.name) {
      activityFields.activityName.setCustomValidity('Enter an activity name.');
      activityFields.activityName.reportValidity();
      return;
    }
    const conflict = findConflict(draft, scheduledItems());
    if (editingId) {
      items = items.map(item => item.id === editingId ? draft : item);
      if (conflict) selected.delete(editingId);
    } else {
      draft.id = `item-${++nextId}`;
      items.unshift(draft);
      if (!conflict) selected.add(draft.id);
    }
    active = true;
    itemSearch.value = '';
    activityDialog.close();
    render();
    showToast(conflict ? `${titleOf(draft)} saved as an option.` : `${titleOf(draft)} ${editingId ? 'updated' : 'added to your schedule'}.`);
  }

  function openDetails(item) {
    if (!item) return;
    detailsId = item.id;
    $('details-title').textContent = titleOf(item);
    $('details-subtitle').textContent = [TYPE_LABELS[item.type], item.name && item.code, item.section].filter(Boolean).join(' · ');
    const badge = $('details-icon');
    colorCard(badge, getCategory(item));
    badge.replaceChildren(icon(typeIcons[item.type]));
    const details = item.slots.map(slot => ['clock', slotLabel(slot)]);
    if (item.room) details.push(['location', item.room]);
    if (item.notes) details.push(['info', item.notes]);
    $('details-content').replaceChildren(...details.map(([symbol, value]) => {
      const row = element('div', 'detail-row');
      row.append(icon(symbol), document.createTextNode(value));
      return row;
    }));
    $('details-edit').hidden = item.source !== 'manual';
    detailsDialog.showModal();
  }

  function resetSchedule() {
    importVersion++;
    exportVersion++;
    exporting = false;
    items = [];
    selected = new Set();
    active = false;
    nextId = 0;
    editingId = null;
    detailsId = null;
    nextCategory = 0;
    categories = new Map(Object.entries(defaultColors).map(([id, color]) => [id, { id, name: TYPE_LABELS[id], color }]));
    cardCategories.clear();
    categoryForm.reset();
    $('category-message').hidden = true;
    $('category-list').replaceChildren();
    cardColorList.replaceChildren();
    setPolishing(false);
    fileInput.value = '';
    itemSearch.value = '';
    importMessage.hidden = true;
    importMessage.replaceChildren();
    clearTimeout(toastTimer);
    toast.hidden = true;
    toast.replaceChildren();
    activityForm.reset();
    setImportBusy(false);
    clearDrag();
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    $('details-content').replaceChildren();
    $('details-title').textContent = '';
    $('details-subtitle').textContent = '';
    render();
    $('calendar-scroll').scrollLeft = 0;
  }

  fileInput.addEventListener('change', () => {
    const [file] = fileInput.files;
    fileInput.value = '';
    importFile(file);
  });
  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    dropZone.classList.add('is-over');
  });
  dropZone.addEventListener('dragleave', event => {
    if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove('is-over');
  });
  dropZone.addEventListener('drop', event => {
    event.preventDefault();
    dropZone.classList.remove('is-over');
    const [file] = event.dataTransfer.files;
    importFile(file);
  });
  for (const name of ['dragover', 'drop']) {
    window.addEventListener(name, event => {
      if (event.dataTransfer.types.includes('Files')) event.preventDefault();
    });
  }

  $('sample-button').addEventListener('click', () => {
    items = [...sampleItems];
    selected = new Set(previewItems.map(item => item.id));
    active = true;
    render();
    $('calendar-scroll').focus({ preventScroll: true });
    showToast('Sample schedule loaded.');
  });
  itemSearch.addEventListener('input', renderItems);
  itemsList.addEventListener('click', event => {
    const edit = event.target.closest('[data-edit]');
    if (edit) return openActivity(getItem(edit.dataset.edit));
    const button = event.target.closest('[data-id]');
    if (button && button.getAttribute('aria-disabled') !== 'true') toggleItem(button.dataset.id, { focusItem: true });
  });
  itemsList.addEventListener('dragstart', event => {
    const button = event.target.closest('[data-id]');
    if (!button?.draggable) return;
    draggedId = button.dataset.id;
    event.dataTransfer.setData('text/plain', draggedId);
    event.dataTransfer.effectAllowed = 'copy';
    showDragSlots(getItem(draggedId));
  });
  itemsList.addEventListener('dragend', clearDrag);
  timetable.addEventListener('dragover', event => {
    if (!draggedId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  });
  timetable.addEventListener('drop', event => {
    if (!draggedId) return;
    event.preventDefault();
    const id = draggedId;
    clearDrag();
    toggleItem(id, { addOnly: true });
  });
  timetable.addEventListener('click', event => {
    const button = event.target.closest('[data-event]');
    if (!button) return;
    if (polishing) $(`color-${button.dataset.event}`)?.focus();
    else openDetails(getItem(button.dataset.event));
  });

  $('add-button').addEventListener('click', () => openActivity());
  activityForm.addEventListener('input', () => {
    activityFields.activityName.setCustomValidity('');
    updateActivityMessage();
  });
  activityForm.addEventListener('submit', saveActivity);
  $('delete-activity').addEventListener('click', () => {
    if (!editingId) return;
    const name = titleOf(getItem(editingId));
    items = items.filter(item => item.id !== editingId);
    selected.delete(editingId);
    cardCategories.delete(editingId);
    activityDialog.close();
    render();
    showToast(`${name} deleted.`);
  });
  $('details-edit').addEventListener('click', () => {
    detailsDialog.close();
    openActivity(getItem(detailsId));
  });
  $('details-remove').addEventListener('click', () => {
    detailsDialog.close();
    toggleItem(detailsId);
    $('calendar-scroll').focus({ preventScroll: true });
  });
  $('template-button').addEventListener('click', downloadTemplate);
  $('guide-template').addEventListener('click', downloadTemplate);
  $('guide-button').addEventListener('click', () => $('guide-dialog').showModal());
  $('reset-button').addEventListener('click', () => $('reset-dialog').showModal());
  $('confirm-reset').addEventListener('click', () => {
    resetSchedule();
    dropZone.focus();
  });
  $('theme-button').addEventListener('click', () => {
    setTheme(!dark);
    render();
  });
  $('next-button').addEventListener('click', () => changeStep(true));
  $('back-button').addEventListener('click', () => changeStep(false));
  categoryForm.addEventListener('submit', addCategory);
  $('category-name').addEventListener('input', () => { $('category-message').hidden = true; });
  $('category-list').addEventListener('input', event => {
    const category = categories.get(event.target.dataset.category);
    if (!category) return;
    category.color = event.target.value;
    renderCalendar();
    cardColorList.querySelectorAll('select').forEach(select => colorCard(select, categories.get(select.value)));
  });
  $('category-list').addEventListener('click', event => {
    const button = event.target.closest('[data-remove-category]');
    if (!button) return;
    const id = button.dataset.removeCategory;
    categories.delete(id);
    for (const [itemId, categoryId] of cardCategories) {
      if (categoryId === id) cardCategories.delete(itemId);
    }
    renderCategories();
    renderCardColors();
    renderCalendar();
    $('category-name').focus();
  });
  cardColorList.addEventListener('change', event => {
    const select = event.target;
    cardCategories.set(select.dataset.card, select.value);
    colorCard(select, categories.get(select.value));
    renderCalendar();
  });
  exportActions.addEventListener('click', event => {
    const button = event.target.closest('[data-export]');
    if (button) exportSchedule(button.dataset.export);
  });
  document.querySelectorAll('[data-close]').forEach(button => {
    button.addEventListener('click', () => button.closest('dialog').close());
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      setTheme(false);
      resetSchedule();
    }
  });

  initializeForm();
  resetSchedule();
})();
