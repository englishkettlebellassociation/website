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
  sh.getRange(2, HEAD.indexOf('Done') + 1, 1000, 1).insertCheckboxes();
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
    var r = sh.getLastRow() + 1;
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

function clean_(v, max) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max || 300);
  return /^[=+\-@]/.test(s) ? "'" + s : s;                                       // stop text being read as a spreadsheet formula
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
