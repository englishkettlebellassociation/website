/**
 * The EKA website's contact form (contact.html): messages go to a Google Sheet and are emailed to you.
 * Anonymous messages keep no name or email address.
 *
 * SETTING UP (once)
 *  1. Signed in to the EKA's Google account, create a Google Sheet called "EKA contact form".
 *  2. Extensions > Apps Script. Delete what's there, paste this whole file, save.
 *  3. Choose "setup" at the top and click Run. Approve the permissions Google asks for.
 *  4. Deploy > New deployment > type "Web app". Execute as: Me. Who has access: Anyone. Deploy.
 *  5. Copy the Web app URL (ends in /exec). On GitHub, edit src/pages/contact.html and paste it
 *     between the quotes of scriptUrl: '' near the top. Commit.
 *
 * To send some topics to someone else (e.g. kit questions to whoever runs the kit), add them to ROUTES.
 */

var SETTINGS = {
  to: 'ekadatamanagement@gmail.com',
  sender: 'English Kettlebell Association'
};
var ROUTES = {
  // 'Kit': 'someone@example.com',
};
var HEAD = ['Received', 'Topic', 'Anonymous', 'Name', 'Email', 'Message', 'Sent to', 'Done', 'Notes'];

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Messages') || ss.getSheets()[0].setName('Messages');
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
  sh.setFrozenRows(1);
  // Move any messages that landed below the old pre-filled tick boxes back up, and clear the empty boxes
  var n = sh.getLastRow();
  if (n > 1) {
    var rng = sh.getRange(2, 1, n - 1, HEAD.length), keep = rng.getValues().filter(function (r) { return String(r[0]).trim() !== '' || String(r[1]).trim() !== ''; });
    rng.clearContent(); rng.clearDataValidations();
    if (keep.length) { sh.getRange(2, 1, keep.length, HEAD.length).setValues(keep); sh.getRange(2, HEAD.indexOf('Done') + 1, keep.length, 1).insertCheckboxes(); }
  }
  PropertiesService.getScriptProperties().setProperty('sheetId', ss.getId());
}

function doPost(e) {
  var p;
  try { p = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'The message could not be read. Please try again.' }); }
  if (p.website) return json_({ ok: true });                                     // spam trap
  var anon = !!p.anonymous, msg = clean_(p.message, 4000), topic = clean_(p.topic, 80) || 'Message';
  if (msg.length < 5) return json_({ ok: false, error: 'Please write your message.' });
  if (!anon && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(p.email || ''))) return json_({ ok: false, error: 'Please check your email address, or tick "Send anonymously".' });
  var to = ROUTES[topic] || SETTINGS.to;
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('sheetId')), sh = ss.getSheetByName('Messages');
    var r = lastRow_(sh) + 1;
    sh.getRange(r, 1, 1, HEAD.length).setValues([[new Date(), topic, anon ? 'Yes' : 'No', anon ? '' : clean_(p.name), anon ? '' : clean_(p.email), msg, to, false, '']]);
    sh.getRange(r, HEAD.indexOf('Done') + 1).insertCheckboxes();
  } finally { lock.releaseLock(); }
  MailApp.sendEmail(to, (anon ? 'Anonymous: ' : 'Website: ') + topic,
    (anon ? 'Sent anonymously: no name or email was kept, so you can\'t reply.' : 'From ' + clean_(p.name) + ' <' + clean_(p.email) + '>. Reply to this email to answer.') +
    '\n\n' + msg, anon ? {} : { replyTo: clean_(p.email) });
  if (!anon) MailApp.sendEmail(clean_(p.email), 'We got your message', 'Hi ' + (clean_(p.name).split(' ')[0] || 'there') +
    ',\n\nThanks for contacting the English Kettlebell Association. We\'ll reply as soon as we can.\n\nYour message:\n' + msg + '\n\n' + SETTINGS.sender,
    { name: SETTINGS.sender, replyTo: to });
  return json_({ ok: true });
}

// The last row with something in its first two columns. (Google counts empty tick boxes as content,
// so getLastRow() would put new rows below any unticked boxes further down.)
function lastRow_(sh) {
  var n = sh.getLastRow(); if (n < 2) return 1;
  var v = sh.getRange(1, 1, n, 2).getValues();
  for (var i = n - 1; i >= 1; i--) if (String(v[i][0]).trim() !== '' || String(v[i][1]).trim() !== '') return i + 1;
  return 1;
}

function clean_(v, max) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max || 300);
  return /^[=+\-@]/.test(s) ? "'" + s : s;                                       // stop text being read as a spreadsheet formula
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
