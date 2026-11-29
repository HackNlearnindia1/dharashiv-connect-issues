const HEADERS = ["Ticket ID","Date","Name","Phone","Role","Severity","Categories","Screen","Device","Description","Remarks","File Name","File Data","Status","Resolution"];
const ROLES = ["Citizen / Customer","Business / Merchant","Other"];
const PRIORITIES = ["High","Medium","Low"];
const CATEGORIES = ["Login / OTP / Registration Issue","Dashboard / Profile Issue","Business Listing / Search Issue","Booking / Order / Payment Issue","App Crash / Slow / UI Bug","New Feature / Development","Existing Feature Changes","Other / Remarks"];
const STATUSES = ['Open', 'In Progress', 'Resolved'];
const TICKET_ID = /^DC-(?:[0-9]{1,12}|[A-F0-9]{32})$/;
const LIMIT = 500 * 1024;

function doGet() {
  try {
    requireAdmin_();
    return HtmlService.createHtmlOutputFromFile('Dashboard').setTitle('Dharashiv Connect Tickets');
  } catch (_) {
    return HtmlService.createHtmlOutput('Admin access required.');
  }
}

function doPost(event) {
  let lock;
  try {
    const raw = event && event.postData && event.postData.contents;
    if (!raw || raw.length > 720000) return response_({status: 'error'});
    const payload = JSON.parse(raw);
    if (payload.action === 'track') return trackTicket_(payload.id);
    if (payload.action !== 'create' || typeof payload.requestId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.requestId)) {
      return response_({status: 'error'});
    }
    const id = 'DC-' + payload.requestId.replace(/-/g, '').toUpperCase();
    const name = field_(payload.name, 120);
    const phone = field_(payload.phone, 24);
    const description = field_(payload.description, 5000);
    const categories = payload.categories;
    if (!name || !description || !/^\+?[0-9 -]+$/.test(phone) ||
        !/^\d{10,15}$/.test(phone.replace(/\D/g, '')) ||
        !ROLES.includes(payload.role) || !PRIORITIES.includes(payload.severity) ||
        !Array.isArray(categories) || !categories.length || categories.length > CATEGORIES.length ||
        !categories.every(value => CATEGORIES.includes(value))) {
      return response_({status: 'error'});
    }
    const screen = field_(payload.screen, 200);
    const device = field_(payload.device, 200);
    const remarks = field_(payload.remarks, 2000);
    const attachment = attachment_(payload.attachment);
    lock = LockService.getScriptLock();
    lock.waitLock(10000);
    const sheet = sheet_();
    if (find_(sheet, id)) return response_({status: 'ok', id});
    let fileUrl = '';
    if (attachment) {
      const folder = DriveApp.getFolderById(setting_('ATTACHMENTS_FOLDER_ID'));
      fileUrl = folder.createFile(Utilities.newBlob(attachment.bytes, 'application/octet-stream', id + '-' + attachment.name)).getUrl();
    }
    sheet.appendRow([id, new Date(), literal_(name), "'" + phone, payload.role,
      payload.severity, [...new Set(categories)].join(' | '), literal_(screen), literal_(device),
      literal_(description), literal_(remarks), attachment ? literal_(attachment.name) : '', fileUrl, 'Open', '']);
    SpreadsheetApp.flush();
    return response_({status: 'ok', id});
  } catch (_) {
    console.error('Ticket submission failed');
    return response_({status: 'error'});
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}

function trackTicket_(value) {
  const id = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!TICKET_ID.test(id)) return response_({status: 'invalid'});
  const sheet = sheet_();
  const match = find_(sheet, id);
  if (!match) return response_({status: 'not_found'});
  const state = sheet.getRange(match.getRow(), 14).getDisplayValue();
  if (!STATUSES.includes(state)) return response_({status: 'error'});
  const result = {status: 'ok', ticketStatus: state};
  if (/^DC-[A-F0-9]{32}$/.test(id)) {
    const row = sheet.getRange(match.getRow(), 1, 1, HEADERS.length).getDisplayValues()[0];
    result.ticket = {id: row[0], date: row[1], role: row[4], severity: row[5],
      categories: row[6], screen: row[7], device: row[8], description: row[9],
      remarks: row[10], attachmentName: row[11], resolution: row[14]};
  }
  return response_(result);
}

function response_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function field_(value, max) {
  if (typeof value !== 'string' || value.length > max) throw new Error('Invalid field');
  return value.trim();
}

function literal_(value) {
  return /^[=+@-]/.test(value) ? "'" + value : value;
}

function attachment_(value) {
  if (value == null) return null;
  const name = field_(value.name, 200);
  const url = field_(value.dataUrl, 690000);
  const match = /^data:[^;,]*;base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  if (!/^[^/\\\r\n]+\.(png|jpe?g|webp|pdf|docx?|txt|csv|xlsx)$/i.test(name) || !match) throw new Error('Invalid attachment');
  const bytes = Utilities.base64Decode(match[1]);
  if (!bytes.length || bytes.length > LIMIT) throw new Error('Invalid attachment size');
  return {name, bytes};
}

function setting_(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value) throw new Error('Missing configuration');
  return value;
}

function sheet_() {
  const sheet = SpreadsheetApp.openById(setting_('TICKET_SHEET_ID')).getSheetByName('Sheet1');
  if (!sheet || JSON.stringify(sheet.getRange(1, 1, 1, HEADERS.length).getDisplayValues()[0]) !== JSON.stringify(HEADERS)) {
    throw new Error('Unexpected ticket columns');
  }
  return sheet;
}

function find_(sheet, id) {
  const count = sheet.getLastRow() - 1;
  return count > 0 ? sheet.getRange(2, 1, count, 1).createTextFinder(id).matchEntireCell(true).findNext() : null;
}

function requireAdmin_() {
  const email = Session.getActiveUser().getEmail().toLowerCase();
  const allowed = setting_('ADMIN_EMAILS').split(',').map(value => value.trim().toLowerCase());
  if (!email || !allowed.includes(email)) throw new Error('Admin access required');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Dharashiv Tickets').addItem('Open dashboard', 'openDashboard').addToUi();
}

function openDashboard() {
  requireAdmin_();
  const page = HtmlService.createHtmlOutputFromFile('Dashboard').setWidth(1000).setHeight(620);
  SpreadsheetApp.getUi().showModalDialog(page, 'Dharashiv Connect Tickets');
}

function listTickets(offset, query, filter) {
  requireAdmin_();
  const sheet = sheet_();
  const count = Math.max(0, sheet.getLastRow() - 1);
  const term = typeof query === 'string' ? query.trim().toUpperCase().slice(0, 40) : '';
  const status = STATUSES.includes(filter) ? filter : '';
  const ids = count ? sheet.getRange(2, 1, count, 1).getDisplayValues() : [];
  const states = status && count ? sheet.getRange(2, 14, count, 1).getDisplayValues() : [];
  const matches = [];
  for (let index = ids.length - 1; index >= 0; index--) {
    const id = ids[index][0];
    if (id && id.toUpperCase().includes(term) && (!status || states[index][0] === status)) {
      matches.push(index + 2);
    }
  }
  const total = matches.length;
  const requested = Number.isSafeInteger(offset) && offset >= 0 ? offset : 0;
  const start = Math.min(requested, total ? Math.floor((total - 1) / 25) * 25 : 0);
  const rows = matches.slice(start, start + 25).map(row => {
    const values = sheet.getRange(row, 1, 1, HEADERS.length).getDisplayValues()[0];
    const attachment = values[12];
    values[12] = /^https:\/\/drive\.google\.com\//.test(attachment) ? attachment : '';
    return values;
  });
  const counts = {Open: 0, 'In Progress': 0, Resolved: 0};
  const allStates = status ? states : (count ? sheet.getRange(2, 14, count, 1).getDisplayValues() : []);
  ids.forEach(([id], i) => {
    const state = allStates[i][0];
    if (id && STATUSES.includes(state)) counts[state]++;
  });
  return {rows, total, offset: start, counts, sheetUrl: sheet.getParent().getUrl()};
}

function getTicketScreenshot(id) {
  requireAdmin_();
  if (typeof id !== 'string' || !TICKET_ID.test(id)) throw new Error('Invalid ticket');
  const sheet = sheet_();
  const match = find_(sheet, id);
  if (!match) return '';
  const [name, value] = sheet.getRange(match.getRow(), 12, 1, 2).getDisplayValues()[0];
  if (value.length <= 50000 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return value;
  const file = /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)(?:[/?#]|$)/.exec(value);
  const extension = /\.(png|jpe?g|webp)$/i.exec(name)?.[1].toLowerCase();
  if (!file || !extension) return '';
  const driveFile = DriveApp.getFileById(file[1]);
  if (driveFile.getSize() > LIMIT) return '';
  const type = extension === 'jpg' ? 'jpeg' : extension;
  return 'data:image/' + type + ';base64,' + Utilities.base64Encode(driveFile.getBlob().getBytes());
}

function updateTicket(id, status, resolution) {
  requireAdmin_();
  if (!TICKET_ID.test(id) || !STATUSES.includes(status)) throw new Error('Invalid ticket or status');
  const note = field_(resolution, 2000);
  if (status === 'Resolved' && !note) throw new Error('Enter a resolution before closing the ticket.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = sheet_();
    const ticket = find_(sheet, id);
    if (!ticket) throw new Error('Ticket not found');
    sheet.getRange(ticket.getRow(), 14, 1, 2).setValues([[status, literal_(note)]]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}
