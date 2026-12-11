/**
 * Competition entries from the website (enter.html) into a Google Sheet, with confirmation emails.
 *
 * WHAT IT DOES
 *  - Each entry sent from the website's entry page adds:
 *      • one row to "Entries" (one per lifter), with tick boxes for "Host fee received" and "EKA fee checked";
 *      • one row to "Lifts" for each federation target entered (sorted for planning flights).
 *  - Emails the lifter their lifts, their targets and how to pay (bank details are only ever sent here,
 *    never published on the website), and emails you a note of each entry.
 *  - Refuses entries after the closing date.
 *
 * HOW TO SET IT UP (once per competition)
 *  1. Fill in SETTINGS below, including the bank details.
 *  2. Create a new, empty Google Sheet in the club's Google account, e.g. "Southern Qualifier 2027 entries".
 *  3. In the sheet: Extensions > Apps Script. Delete what's there, paste this whole file, save.
 *  4. Choose "setup" at the top and click Run. Approve the permissions Google asks for.
 *  5. Deploy > New deployment > type "Web app". Execute as: Me. Who has access: Anyone. Deploy.
 *  6. Copy the Web app URL (it ends in /exec). On GitHub, edit src/pages/enter.html and paste it
 *     between the quotes of scriptUrl: '' near the top. Commit. The entry form appears on the website.
 *  7. Test it with your own entry, then delete that row from both tabs.
 *
 * If you change this script later, use Deploy > Manage deployments > Edit > Version: New version,
 * so the same URL keeps working.
 */

var SETTINGS = {
  eventName: 'Southern Qualifier',
  eventDate: 'Saturday 16 January 2027',
  closes: '2026-12-31T23:59:00',          // entries refused after this (UK time); match enter.html
  maxLifts: 3,                             // sets on the platform per lifter
  host: 'Winchester Kettlebell Club',
  hostFee: '£10',
  bankAccountName: 'Winchester Kettlebell Club',
  bankSortCode: '00-00-00',                // <-- fill in
  bankAccountNumber: '00000000',           // <-- fill in
  referencePrefix: 'Southern Qualifier',                   // payment reference = prefix + surname, e.g. "COMP NAME"
  ekaStore: 'https://membermojo.co.uk/englishkettlebellassociation/store',
  ekaJoin: 'https://membermojo.co.uk/englishkettlebellassociation/joinus',
  contactEmail: 'winchesterkettlebellclub@gmail.com'
};

var ENTRY_HEADERS = ['Received', 'Name', 'Email', 'Mobile', 'Club', 'Sex', 'Year of birth', 'Age at end of year', 'Bodyweight (kg)',
  'Student', 'Para-athlete', 'Lifts', 'Number of lifts', 'EKA fee due', 'Payment reference', 'Emergency contact', 'Emergency phone',
  'Parent or guardian', 'Photos OK', 'Notes', 'Host fee received', 'EKA fee checked', 'Organiser notes'];
var LIFT_HEADERS = ['Lift', 'Kettlebell', 'Federation', 'Event', 'Sex', 'Age group', 'Bodyweight category', 'Target', 'Note',
  'Name', 'Club', 'Bodyweight (kg)', 'Lift no.', 'Photos OK', 'Received'];

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var entries = ss.getSheetByName('Entries') || ss.insertSheet('Entries');
  var lifts = ss.getSheetByName('Lifts') || ss.insertSheet('Lifts');
  [[entries, ENTRY_HEADERS], [lifts, LIFT_HEADERS]].forEach(function (p) {
    p[0].getRange(1, 1, 1, p[1].length).setValues([p[1]]).setFontWeight('bold');
    p[0].setFrozenRows(1);
  });
  var first = ENTRY_HEADERS.indexOf('Host fee received') + 1;
  entries.getRange(1, first, 1, 3).setBackground('#fff3b0');
  ss.getSheets().forEach(function (s) { if (s.getName() !== 'Entries' && s.getName() !== 'Lifts' && s.getLastRow() === 0) ss.deleteSheet(s); });
  PropertiesService.getScriptProperties().setProperty('sheetId', ss.getId());
  Logger.log('Ready. Now Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).');
}

function doGet() {
  return json_({ ok: true, open: new Date() <= new Date(SETTINGS.closes) });
}

function doPost(e) {
  var S = SETTINGS, p;
  try { p = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'The entry could not be read. Please try again.' }); }
  if (p.website) return json_({ ok: true, ref: '' });                       // spam trap: quietly ignore
  if (new Date() > new Date(S.closes)) return json_({ ok: false, error: 'Sorry, entries for the ' + S.eventName + ' have closed.' });

  var missing = ['name', 'email', 'mobile', 'club', 'sex', 'born', 'bodyweight', 'emergencyName', 'emergencyPhone']
    .filter(function (k) { return !String(p[k] || '').trim(); });
  if (missing.length) return json_({ ok: false, error: 'Some details are missing. Please check the form and try again.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) return json_({ ok: false, error: 'Please check your email address.' });
  if (p.age < 18 && !String(p.guardian || '').trim()) return json_({ ok: false, error: 'Lifters under 18 need a parent or guardian’s consent.' });
  var lifts = (p.lifts || []).slice(0, 30);
  var setsCount = lifts.reduce(function (m, l) { return Math.max(m, +l.set || 0); }, 0);
  if (!lifts.length || setsCount > S.maxLifts) return json_({ ok: false, error: 'Please enter between 1 and ' + S.maxLifts + ' lifts.' });

  var name = clean_(p.name), surname = name.split(/\s+/).pop().toUpperCase().replace(/[^A-Z'-]/g, '');
  var ref = (S.referencePrefix + ' ' + surname).slice(0, 18);
  var now = new Date();

  // Group the targets by lift for the summary
  var bySet = {};
  lifts.forEach(function (l) { (bySet[l.set] = bySet[l.set] || { lift: clean_(l.lift), kb: clean_(l.kettlebell), items: [] }).items.push(l); });
  var summary = Object.keys(bySet).sort().map(function (k) {
    var s = bySet[k];
    return 'Lift ' + k + ': ' + s.lift + ', ' + s.kb + '\n' + s.items.map(function (l) {
      return '   • ' + clean_(l.federation) + ' ' + [clean_(l.ageGroup), clean_(l.category), clean_(l.event)].filter(String).join(', ') +
             ': ' + clean_(l.target) + (l.note ? ' (' + clean_(l.note) + ')' : '');
    }).join('\n');
  }).join('\n');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('sheetId'));
    var entries = ss.getSheetByName('Entries'), liftsSheet = ss.getSheetByName('Lifts');
    var row = [now, name, clean_(p.email), phone_(p.mobile), clean_(p.club), clean_(p.sex), +p.born || '', +p.age || '', +p.bodyweight || '',
      p.student ? 'Yes' : '', p.para ? 'Yes' : '', summary, setsCount, '£' + (+p.ekaFee || 0), ref, clean_(p.emergencyName), phone_(p.emergencyPhone),
      clean_(p.guardian), p.photos ? 'Yes' : 'NO', clean_(p.notes), false, false, ''];
    var r = entries.getLastRow() + 1;
    entries.getRange(r, 1, 1, row.length).setValues([row]);
    var first = ENTRY_HEADERS.indexOf('Host fee received') + 1;
    entries.getRange(r, first, 1, 2).insertCheckboxes();

    var rows = lifts.map(function (l) {
      return [clean_(l.lift), clean_(l.kettlebell), clean_(l.federation), clean_(l.event), clean_(p.sex), clean_(l.ageGroup), clean_(l.category),
              clean_(l.target), clean_(l.note), name, clean_(p.club), +p.bodyweight || '', +l.set || '', p.photos ? 'Yes' : 'NO', now];
    });
    liftsSheet.getRange(liftsSheet.getLastRow() + 1, 1, rows.length, LIFT_HEADERS.length).setValues(rows);
    if (liftsSheet.getLastRow() > 2)
      liftsSheet.getRange(2, 1, liftsSheet.getLastRow() - 1, LIFT_HEADERS.length).sort([{ column: 1 }, { column: 2 }, { column: 5 }, { column: 12 }]);
  } finally {
    lock.releaseLock();
  }

  MailApp.sendEmail(clean_(p.email), 'Your entry: ' + S.eventName + ', ' + S.eventDate,
    'Hi ' + name.split(' ')[0] + ',\n\nThank you for entering the ' + S.eventName + ' on ' + S.eventDate + '. Your lifts and qualification targets:\n\n' +
    summary + '\n\nPLEASE PAY BEFORE ENTRIES CLOSE\n1. The host fee of ' + S.hostFee + ' by bank transfer:\n   Account name: ' + S.bankAccountName +
    '\n   Sort code: ' + S.bankSortCode + '\n   Account number: ' + S.bankAccountNumber + '\n   Reference: ' + ref +
    '\n2. The EKA qualification fee of £' + (+p.ekaFee || 0) + ' in the EKA store: ' + S.ekaStore +
    '\n\nYou need to be a current EKA member to qualify. Not a member yet? Join here: ' + S.ekaJoin +
    '\n\nTo change your entry, reply to this email. We will send flight times nearer the day.\n\n' + S.host,
    { name: S.host, replyTo: S.contactEmail });
  MailApp.sendEmail(S.contactEmail, 'New entry: ' + name + ' (' + setsCount + ' lift' + (setsCount === 1 ? '' : 's') + ')',
    name + ' (' + (clean_(p.club) || 'no club') + ') has entered:\n\n' + summary + '\n\nHost fee reference to look for: ' + ref +
    '\nEKA fee due: £' + (+p.ekaFee || 0) + (p.photos ? '' : '\nNO PHOTOS, please.') + (p.notes ? '\n\nNotes: ' + clean_(p.notes) : '') +
    '\n\n' + SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('sheetId')).getUrl());

  return json_({ ok: true, ref: ref, bank: { name: S.bankAccountName, sortCode: S.bankSortCode, account: S.bankAccountNumber } });
}

function clean_(v) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 500);
  return /^[=+\-@]/.test(s) ? "'" + s : s;                                  // stop text being read as a spreadsheet formula
}
function phone_(v) { return "'" + String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40); }   // keep the leading 0
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
