const HEADERS = ["Ticket ID","Date","Name","Phone","Role","Severity","Categories","Screen","Device","Description","Remarks","File Name","File Data","Status","Resolution"];
const ROLES = ["Citizen / Customer","Business / Merchant","Other"];
const PRIORITIES = ["High","Medium","Low"];
const CATEGORIES = ["Login / OTP / Registration Issue","Dashboard / Profile Issue","Business Listing / Search Issue","Booking / Order / Payment Issue","App Crash / Slow / UI Bug","New Feature / Development","Existing Feature Changes","Other / Remarks"];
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

function listTickets(offset) {
  requireAdmin_();
  const sheet = sheet_();
  const total = sheet.getLastRow() - 1;
  const start = Number.isSafeInteger(offset) && offset >= 0 ? Math.min(offset, total) : 0;
  const count = Math.min(50, total - start);
  const rows = count ? sheet.getRange(total - start - count + 2, 1, count, HEADERS.length).getDisplayValues().reverse() : [];
  return {rows, total, offset: start, sheetUrl: sheet.getParent().getUrl()};
}

function updateTicket(id, status, resolution) {
  requireAdmin_();
  if (!/^DC-[A-F0-9]{32}$/.test(id) || !['Open', 'In Progress', 'Resolved'].includes(status)) throw new Error('Invalid ticket or status');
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
