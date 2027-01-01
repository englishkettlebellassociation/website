/**
 * Competition entries from the website into a Google Sheet, with confirmation emails.
 * One script, two uses (set "kind" in SETTINGS):
 *
 *  kind: 'qualifier'  A qualifying competition such as the Southern Qualifier (page: enter.html).
 *                     Run by the host club: host fee by bank transfer, EKA qualification fee in the EKA store.
 *  kind: 'team'       England team events such as the IKMF European Championships (pages: enter-*.html).
 *                     Run by the EKA: one sheet and one web app take entries for every team event;
 *                     the entry fee is paid in the EKA store, and the page takes lifters there after they enter.
 *
 * WHAT IT DOES
 *  - Each entry adds one row to "Entries" (one per lifter, with tick boxes to mark payments)
 *    and one row to "Lifts" for each target or category entered (sorted for planning).
 *  - Emails the lifter their lifts, targets and how to pay, and emails you a note of each entry.
 *    Bank details are only ever sent here, never published on the website.
 *
 * HOW TO SET IT UP
 *  1. Fill in SETTINGS below (for a qualifier, including the bank details).
 *  2. Create a new, empty Google Sheet in the right Google account (the host club's for a qualifier,
 *     the EKA's for team events), e.g. "Southern Qualifier 2027 entries" or "England team entries".
 *  3. In the sheet: Extensions > Apps Script. Delete what's there, paste this whole file, save.
 *  4. Choose "setup" at the top and click Run. Approve the permissions Google asks for.
 *  5. Deploy > New deployment > type "Web app". Execute as: Me. Who has access: Anyone. Deploy.
 *  6. Copy the Web app URL (it ends in /exec). On GitHub, edit the entry page (enter.html, or e.g.
 *     enter-ikmf-europeans.html) and paste it between the quotes of scriptUrl: '' near the top. Commit.
 *     For team events, paste the same URL into every team entry page.
 *  7. Test it with your own entry, then delete that row from both tabs.
 *
 * If you change this script later, paste it in, save, run "setup" again (it only rewrites the
 * header rows), then Deploy > Manage deployments > pencil > Version: New version > Deploy,
 * so the same URL keeps working.
 */

var SETTINGS = {
  kind: 'qualifier',                       // 'qualifier' or 'team'
  contactEmail: 'winchesterkettlebellclub@gmail.com',   // gets a note of each entry; lifters' replies go here
  sender: 'Winchester Kettlebell Club',    // the name entry emails come from

  // Qualifier only
  closes: '2026-12-31T23:59:00',          // entries refused after this (UK time); match the entry page. '' = no check
  maxLifts: 3,                             // sets on the platform per lifter
  hostFee: '£10',
  bankAccountName: 'Winchester Kettlebell Club',
  bankSortCode: '00-00-00',                // <-- fill in
  bankAccountNumber: '00000000',           // <-- fill in
  paymentReference: 'Southern Qualifier',  // the same for every lifter; up to 18 characters for UK bank transfers.
                                           // Your bank statement shows the payer's name alongside it.

  ekaStore: 'https://membermojo.co.uk/englishkettlebellassociation/store',
  ekaJoin: 'https://membermojo.co.uk/englishkettlebellassociation/joinus'
};
/* For England team entries, use instead:
     kind: 'team', contactEmail: 'ekadatamanagement@gmail.com', sender: 'English Kettlebell Association',
     closes: '', maxLifts: 20
   (each entry page sets its own closing date; the bank settings aren't used). */

var HEADERS = {
  qualifier: {
    entries: ['Received', 'Name', 'Email', 'Mobile', 'Club', 'Sex', 'Year of birth', 'Age at end of year', 'Bodyweight (kg)',
      'Student', 'Para-athlete', 'Lifts', 'Number of lifts', 'EKA fee due', 'Payment reference', 'Emergency contact', 'Emergency phone',
      'Parent or guardian', 'Photos OK', 'Notes', 'Host fee received', 'EKA fee checked', 'Organiser notes'],
    ticks: ['Host fee received', 'EKA fee checked'],
    lifts: ['Lift', 'Kettlebell', 'Federation', 'Event', 'Sex', 'Age group', 'Bodyweight category', 'Target', 'Note',
      'Name', 'Club', 'Bodyweight (kg)', 'Lift no.', 'Photos OK', 'Received'],
    sort: [{ column: 1 }, { column: 2 }, { column: 5 }, { column: 12 }]
  },
  team: {
    entries: ['Received', 'Competition', 'Name', 'Email', 'Mobile', 'Date of birth', 'Sex', 'Age at end of year', 'Bodyweight (kg)', 'Club',
      'Para-athlete', 'Lifts', 'Number of entries', 'Qualification', 'Declarations', 'Emergency contact', 'Emergency phone',
      'Parent or guardian', 'Photos OK', 'Notes', 'Entry fee paid', 'Qualification checked', 'Organiser notes'],
    ticks: ['Entry fee paid', 'Qualification checked'],
    lifts: ['Competition', 'Lift', 'Kettlebell', 'Federation', 'Sex', 'Age group', 'Bodyweight category', 'Target', 'Note',
      'Name', 'Date of birth', 'Club', 'Bodyweight (kg)', 'Qualification', 'Lift no.', 'Received'],
    sort: [{ column: 1 }, { column: 2 }, { column: 3 }, { column: 5 }, { column: 13 }]
  }
};

function H_() { return HEADERS[SETTINGS.kind === 'team' ? 'team' : 'qualifier']; }

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), h = H_();
  var entries = ss.getSheetByName('Entries') || ss.insertSheet('Entries');
  var lifts = ss.getSheetByName('Lifts') || ss.insertSheet('Lifts');
  [[entries, h.entries], [lifts, h.lifts]].forEach(function (p) {
    p[0].getRange(1, 1, 1, p[1].length).setValues([p[1]]).setFontWeight('bold');
    p[0].setFrozenRows(1);
  });
  entries.getRange(1, h.entries.indexOf(h.ticks[0]) + 1, 1, 3).setBackground('#fff3b0');
  ss.getSheets().forEach(function (s) { if (s.getName() !== 'Entries' && s.getName() !== 'Lifts' && s.getLastRow() === 0) ss.deleteSheet(s); });
  PropertiesService.getScriptProperties().setProperty('sheetId', ss.getId());
  Logger.log('Ready. Now Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).');
}

function doGet() {
  return json_({ ok: true, open: !SETTINGS.closes || new Date() <= new Date(SETTINGS.closes) });
}

function doPost(e) {
  var S = SETTINGS, team = S.kind === 'team', h = H_(), p;
  try { p = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'The entry could not be read. Please try again.' }); }
  if (p.website) return json_({ ok: true, ref: '' });                       // spam trap: quietly ignore
  var eventName = clean_(p.event) || 'the competition', eventDate = clean_(p.eventDate);
  if (S.closes && new Date() > new Date(S.closes)) return json_({ ok: false, error: 'Sorry, entries for the ' + eventName + ' have closed.' });

  var need = ['name', 'email', 'mobile', 'club', 'sex', 'born', 'bodyweight', 'emergencyName', 'emergencyPhone'];
  if (team) need.push('dob', 'qualified');
  if (need.some(function (k) { return !String(p[k] || '').trim(); })) return json_({ ok: false, error: 'Some details are missing. Please check the form and try again.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) return json_({ ok: false, error: 'Please check your email address.' });
  if (p.age < 18 && !String(p.guardian || '').trim()) return json_({ ok: false, error: 'Lifters under 18 need a parent or guardian’s consent.' });
  var lifts = (p.lifts || []).slice(0, 30);
  var setsCount = lifts.reduce(function (m, l) { return Math.max(m, +l.set || 0); }, 0);
  if (!lifts.length || setsCount > S.maxLifts) return json_({ ok: false, error: 'Please enter between 1 and ' + S.maxLifts + ' lifts.' });

  var name = clean_(p.name), first = name.split(' ')[0];
  var ref = team ? '' : String(S.paymentReference).slice(0, 18);
  var now = new Date(), photos = p.photos ? 'Yes' : 'NO';

  // Group the targets by lift for the summary
  var bySet = {};
  lifts.forEach(function (l) { (bySet[l.set] = bySet[l.set] || { lift: clean_(l.lift), kb: clean_(l.kettlebell), items: [] }).items.push(l); });
  var summary = Object.keys(bySet).sort().map(function (k) {
    var s = bySet[k];
    return 'Lift ' + k + ': ' + s.lift + ', ' + s.kb + '\n' + s.items.map(function (l) {
      return '   • ' + clean_(l.federation) + ' ' + [clean_(l.ageGroup), clean_(l.category), clean_(l.event)].filter(String).join(', ') +
             ': target ' + clean_(l.target) + (l.note ? ' (' + clean_(l.note) + ')' : '');
    }).join('\n');
  }).join('\n');

  var ss, lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('sheetId'));
    var entries = ss.getSheetByName('Entries'), liftsSheet = ss.getSheetByName('Lifts');
    var row = team
      ? [now, eventName, name, clean_(p.email), phone_(p.mobile), clean_(p.dob), clean_(p.sex), +p.age || '', +p.bodyweight || '', clean_(p.club),
         p.para ? 'Yes' : '', summary, lifts.length, clean_(p.qualified), (p.declarations || []).map(clean_).join(' | '),
         clean_(p.emergencyName), phone_(p.emergencyPhone), clean_(p.guardian), photos, clean_(p.notes), false, false, '']
      : [now, name, clean_(p.email), phone_(p.mobile), clean_(p.club), clean_(p.sex), +p.born || '', +p.age || '', +p.bodyweight || '',
         p.student ? 'Yes' : '', p.para ? 'Yes' : '', summary, setsCount, '£' + (+p.ekaFee || 0), ref, clean_(p.emergencyName), phone_(p.emergencyPhone),
         clean_(p.guardian), photos, clean_(p.notes), false, false, ''];
    var r = lastRow_(entries) + 1;
    entries.getRange(r, 1, 1, row.length).setValues([row]);
    entries.getRange(r, h.entries.indexOf(h.ticks[0]) + 1, 1, 2).insertCheckboxes();

    var rows = lifts.map(function (l) {
      return team
        ? [eventName, clean_(l.lift), clean_(l.kettlebell), clean_(l.federation), clean_(p.sex), clean_(l.ageGroup), clean_(l.category),
           clean_(l.target), clean_(l.note), name, clean_(p.dob), clean_(p.club), +p.bodyweight || '', clean_(p.qualified), +l.set || '', now]
        : [clean_(l.lift), clean_(l.kettlebell), clean_(l.federation), clean_(l.event), clean_(p.sex), clean_(l.ageGroup), clean_(l.category),
           clean_(l.target), clean_(l.note), name, clean_(p.club), +p.bodyweight || '', +l.set || '', photos, now];
    });
    var lr = lastRow_(liftsSheet);
    liftsSheet.getRange(lr + 1, 1, rows.length, h.lifts.length).setValues(rows);
    if (lr + rows.length > 2)
      liftsSheet.getRange(2, 1, lr + rows.length - 1, h.lifts.length).sort(h.sort);
  } finally {
    lock.releaseLock();
  }

  var title = eventName + (eventDate ? ', ' + eventDate : '');
  var pay = team
    ? '\n\nNEXT: PAY YOUR ENTRY FEE\nPay in the EKA store: ' + S.ekaStore + '\nChoose the product for this competition and the number of entries above (' + lifts.length + ').' +
      '\nPlease choose bank transfer (BACS) at the store checkout if you can: it costs the EKA less than a card payment.' +
      '\nYour place is confirmed once you have paid and met the qualifying standard.'
    : '\n\nPLEASE PAY BEFORE ENTRIES CLOSE\n1. The host fee of ' + S.hostFee + ' by bank transfer:\n   Account name: ' + S.bankAccountName +
      '\n   Sort code: ' + S.bankSortCode + '\n   Account number: ' + S.bankAccountNumber + '\n   Reference: ' + ref +
      '\n2. The EKA qualification fee of £' + (+p.ekaFee || 0) + ' in the EKA store: ' + S.ekaStore +
      '\n   Please choose bank transfer (BACS) at the store checkout if you can: it costs the EKA less than a card payment.';
  MailApp.sendEmail(clean_(p.email), 'Your entry: ' + title,
    'Hi ' + first + ',\n\nThank you for entering the ' + title + '. ' + (team ? 'Your lifts, categories and qualifying targets:' : 'Your lifts and qualification targets:') +
    '\n\n' + summary + pay +
    '\n\nYou need to be a current EKA member. Not a member yet? Join here: ' + S.ekaJoin +
    '\n\nTo change your entry, reply to this email.' + (team ? '' : ' We will send flight times nearer the day.') + '\n\n' + S.sender,
    { name: S.sender, replyTo: S.contactEmail });
  MailApp.sendEmail(S.contactEmail, 'New entry: ' + name + ', ' + eventName + ' (' + lifts.length + (lifts.length === 1 ? ' entry' : ' entries') + ')',
    name + ' (' + (clean_(p.club) || 'no club') + ') has entered the ' + title + ':\n\n' + summary +
    (team ? '\n\nQualification: ' + clean_(p.qualified) + '\nDate of birth: ' + clean_(p.dob) + '\nEntry fee: check the EKA store for their payment.'
          : '\n\nHost fee: look for a payment from ' + name + ' with the reference "' + ref + '"\nEKA fee due: £' + (+p.ekaFee || 0)) +
    (p.photos ? '' : '\nNO PHOTOS, please.') + (p.notes ? '\n\nNotes: ' + clean_(p.notes) : '') + '\n\n' + ss.getUrl());

  // Bank details go only by email to the address given, never back to the browser, so a bot can't collect them
  return json_({ ok: true, ref: ref });
}

// The last row with something in its first two columns. (Google counts empty tick boxes as content,
// so getLastRow() would put new rows below any unticked boxes further down.)
function lastRow_(sh) {
  var n = sh.getLastRow(); if (n < 2) return 1;
  var v = sh.getRange(1, 1, n, 2).getValues();
  for (var i = n - 1; i >= 1; i--) if (String(v[i][0]).trim() !== '' || String(v[i][1]).trim() !== '') return i + 1;
  return 1;
}

function clean_(v) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 500);
  return /^[=+\-@]/.test(s) ? "'" + s : s;                                  // stop text being read as a spreadsheet formula
}
function phone_(v) { return "'" + String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40); }   // keep the leading 0
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
