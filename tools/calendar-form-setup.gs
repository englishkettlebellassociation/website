/**
 * EKA competition calendar: Google Form + review sheet, created in one go.
 *
 * HOW TO USE (once):
 *  1. Create a new, empty Google Sheet in the EKA's Google account, e.g. "EKA calendar submissions".
 *  2. In the sheet: Extensions > Apps Script. Delete what's there, paste in this whole file, save.
 *  3. Choose the function "setup" at the top and click Run. Approve the permissions it asks for.
 *  4. When it finishes, the log (View > Logs, or the Execution log) shows the form's links.
 *  5. In the sheet: File > Share > Publish to web > choose the "Website" tab and
 *     "Comma-separated values (.csv)" > Publish. Copy the link and send it to whoever updates the
 *     website: it goes in site.json as "calendar_sheet_csv".
 *
 * AFTER THAT: organisers fill in the form and are emailed a personal link to update it later.
 * You get an email for every new event and every update. In the "Submissions" tab set
 * "Approved" to Yes and the event appears on the website calendar straight away.
 * Updates to an approved event go live straight away too (no re-approval needed).
 * Only the "Website" tab is published. Organisers' names, emails and phone numbers stay private.
 */

var FORM_TITLE = 'Add your competition to the EKA calendar';

// The review columns added to the right of the form answers, for the EKA to fill in.
var REVIEW = [
  ['Approved', ['Yes', 'No']],
  ['Show as', ['Domestic competition', 'Online competition', 'Other international', 'England team event']],
  ['Status', ['Confirmed', 'Provisional', 'Cancelled', 'Postponed']],
  ['Selection track', ['Capped', 'Uncapped', 'TBC']],
  ['EKA entry and payment deadline', null],
  ['Fee payable to the EKA', null],
  ['EKA entry and payment link', null],
  ['EKA notes (private)', null]
];

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // ---------- The form ----------
  var form = FormApp.create(FORM_TITLE);
  form.setDescription(
    'Running a kettlebell sport competition? Tell us about it and, once the EKA has checked it, ' +
    'it will appear on the competition calendar at englishkettlebellassociation.co.uk.\n\n' +
    'Your own name, email and phone number are only seen by the EKA, to contact you about the listing. ' +
    'Everything about the event itself may be published.');
  form.setConfirmationMessage('Thank you. The EKA will check your event and add it to the calendar, usually within a few days. ' +
    'We have emailed you a link so you can add or change details at any time.');
  form.setAllowResponseEdits(true);

  form.addSectionHeaderItem().setTitle('About you (not published)');
  form.addTextItem().setTitle('Your name').setRequired(true);
  form.addTextItem().setTitle('Your email').setRequired(true)
      .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  form.addTextItem().setTitle('Your phone number');
  form.addTextItem().setTitle('Club or organisation running the event').setRequired(true);

  form.addSectionHeaderItem().setTitle('The event (published on the calendar)');
  form.addTextItem().setTitle('Event name').setRequired(true);
  form.addMultipleChoiceItem().setTitle('Type of event')
      .setChoiceValues(['Competition in the UK', 'Online competition', 'International competition (outside the UK)'])
      .setRequired(true);
  form.addListItem().setTitle('Federation or series')
      .setChoiceValues(['IKMF', 'IUKL', 'WKSF', 'Grassroots League', 'TOKCC', 'Independent / other']);
  form.addDateItem().setTitle('Start date').setRequired(true);
  form.addDateItem().setTitle('End date').setHelpText('Leave blank for a one-day event.');
  form.addTextItem().setTitle('Venue').setHelpText('Leave blank for an online competition.');
  form.addTextItem().setTitle('Town or city');
  form.addTextItem().setTitle('Country');
  form.addParagraphTextItem().setTitle('Lifts and events')
      .setHelpText("e.g. 5' jerk, snatch and long cycle, one or two kettlebells; mini-pentathlon");
  form.addTextItem().setTitle('Entry fee').setHelpText('A short summary, e.g. "£25 per lifter, £10 for juniors"');
  form.addParagraphTextItem().setTitle('Timetable')
      .setHelpText('e.g. Weigh-in 8.00–9.00am, first flight 10.00am. Leave blank if not known yet.');
  form.addDateItem().setTitle('Registration opens');
  form.addDateItem().setTitle('Registration closes');
  form.addTextItem().setTitle('Link for details and entries')
      .setHelpText('Event page, Facebook event or entry form, starting https://')
      .setValidation(FormApp.createTextValidation().requireTextIsUrl().build());
  form.addMultipleChoiceItem().setTitle('Are all the details confirmed?')
      .setChoiceValues(['Yes', 'Some details still to follow'])
      .setHelpText('You will be emailed a link to update your entry whenever you like.')
      .setRequired(true);
  form.addParagraphTextItem().setTitle('Anything else the EKA should know (not published)');

  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();
  Utilities.sleep(4000);

  // ---------- The submissions tab ----------
  var sub = null;
  ss.getSheets().forEach(function (s) { if (s.getFormUrl && s.getFormUrl()) sub = s; });
  if (!sub) throw new Error('Could not find the form responses tab. Wait a minute and run "finishSetup".');
  finishSetup_(ss, sub, form);
}

/** If setup stopped after creating the form, run this to finish the sheet. */
function finishSetup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sub = null;
  ss.getSheets().forEach(function (s) { if (s.getFormUrl && s.getFormUrl()) sub = s; });
  finishSetup_(ss, sub, FormApp.openByUrl(sub.getFormUrl()));
}

function finishSetup_(ss, sub, form) {
  sub.setName('Submissions');
  var lastCol = sub.getLastColumn();
  var head = sub.getRange(1, 1, 1, lastCol).getValues()[0];
  if (head.indexOf('Approved') < 0) {
    REVIEW.forEach(function (r, i) {
      var col = lastCol + 1 + i;
      sub.getRange(1, col).setValue(r[0]).setBackground('#fff3b0').setFontWeight('bold');
      if (r[1]) sub.getRange(2, col, 998, 1).setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(r[1], true).setAllowInvalid(false).build());
    });
    sub.getRange(2, lastCol + 5, 998, 1).setNumberFormat('dd mmm yyyy');
    sub.setFrozenRows(1);
    lastCol = sub.getLastColumn();
    head = sub.getRange(1, 1, 1, lastCol).getValues()[0];
  }
  function L(title) {  // column letter for a header
    var i = head.indexOf(title);
    if (i < 0) throw new Error('Missing column: ' + title);
    var n = i + 1, s = '';
    while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }
  function col(title) { return "Submissions!" + L(title) + "2:" + L(title); }
  var ok = col('Approved') + '="Yes"';
  function plain(title) { return '=IFERROR(FILTER(' + col(title) + ', ' + ok + '), "")'; }
  function date(title) {
    return '=IFERROR(ARRAYFORMULA(LET(c, FILTER(' + col(title) + ', ' + ok + '), IF(c="", "", TEXT(c, "yyyy-mm-dd")))), "")';
  }

  // ---------- The website tab (the only part that is published) ----------
  var web = ss.getSheetByName('Website') || ss.insertSheet('Website');
  web.clear();
  var cols = [
    ['Event name', plain('Event name')],
    ['Type', '=IFERROR(ARRAYFORMULA(LET(t, FILTER(' + col('Type of event') + ', ' + ok + '), o, FILTER(' + col('Show as') + ', ' + ok + '), ' +
             'IF(o<>"", o, IF(t="Online competition", "Online competition", IF(LEFT(t, 13)="International", "Other international", "Domestic competition"))))), "")'],
    ['Federation or series', plain('Federation or series')],
    ['Start date', date('Start date')],
    ['End date', date('End date')],
    ['Venue', plain('Venue')],
    ['Town or city', plain('Town or city')],
    ['Country', plain('Country')],
    ['Lifts / events', plain('Lifts and events')],
    ['Entry fees (short summary)', plain('Entry fee')],
    ['Registration opens', date('Registration opens')],
    ['Registration closes', date('Registration closes')],
    ['Status', '=IFERROR(ARRAYFORMULA(LET(s, FILTER(' + col('Status') + ', ' + ok + '), IF(s="", "Confirmed", s))), "")'],
    ['Selection track', plain('Selection track')],
    ['EKA entry and payment deadline', date('EKA entry and payment deadline')],
    ['Fee payable to the EKA', plain('Fee payable to the EKA')],
    ['EKA entry and payment link', plain('EKA entry and payment link')],
    ['Event link', plain('Link for details and entries')],
    ['Timetable', plain('Timetable')],
    ['Details', '=IFERROR(ARRAYFORMULA(LET(d, FILTER(' + col('Are all the details confirmed?') + ', ' + ok + '), IF(LEFT(d, 4)="Some", "To follow", ""))), "")']
  ];
  cols.forEach(function (c, i) {
    web.getRange(1, i + 1).setValue(c[0]).setFontWeight('bold');
    web.getRange(2, i + 1).setFormula(c[1]);
  });
  web.setFrozenRows(1);
  web.getRange('A1').setNote('Filled in automatically from approved rows in Submissions. Don\'t type here. ' +
    'This is the only tab to publish (File > Share > Publish to web > Website > CSV).');

  // ---------- Email me when an event is submitted ----------
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'notify') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('notify').forForm(form).onFormSubmit().create();
  PropertiesService.getScriptProperties().setProperty('sheetId', ss.getId());

  Logger.log('Form to share with organisers: ' + form.getPublishedUrl());
  Logger.log('Short link: ' + (form.shortenFormUrl ? form.shortenFormUrl(form.getPublishedUrl()) : ''));
  Logger.log('Edit the form: ' + form.getEditUrl());
  Logger.log('Next: File > Share > Publish to web > "Website" tab > CSV, and send the link to the website editor.');
}

/**
 * Runs whenever the form is submitted or an existing entry is edited.
 * Emails the organiser their personal link for making changes, and tells the EKA what happened.
 * Edits to an approved event go live straight away; the EKA email lets you check them.
 */
function notify(e) {
  var resp = e.response, answers = {};
  resp.getItemResponses().forEach(function (ir) { answers[ir.getItem().getTitle()] = ir.getResponse(); });
  var name = answers['Event name'] || '(no name)';
  var organiser = answers['Your name'] || 'An organiser', to = answers['Your email'];
  var editUrl = resp.getEditResponseUrl();
  var props = PropertiesService.getScriptProperties(), key = 'seen_' + resp.getId();
  var isUpdate = !!props.getProperty(key);
  props.setProperty(key, '1');
  var sheetUrl = 'https://docs.google.com/spreadsheets/d/' + props.getProperty('sheetId') + '/edit';

  if (to) {
    MailApp.sendEmail(to,
      (isUpdate ? 'Updated: ' : 'Thanks for submitting: ') + name,
      'Hi ' + organiser + ',\n\n' +
      (isUpdate ? 'Your changes to "' + name + '" have been saved.'
                : 'Thank you for telling the English Kettlebell Association about "' + name + '". We will check it and add it to the competition calendar, usually within a few days.') +
      '\n\nTo add details (entry fees, timetable and so on) or make changes at any time, use your personal link:\n' + editUrl +
      '\n\nOnce your event is on the calendar, changes appear on the website straight away.\n\nEnglish Kettlebell Association',
      { name: 'English Kettlebell Association' });
  }
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(),
    (isUpdate ? 'Calendar event UPDATED: ' : 'NEW calendar event to approve: ') + name,
    organiser + (isUpdate ? ' has updated "' : ' has submitted "') + name + '" (' + (answers['Start date'] || 'no date') + ').\n\n' +
    (isUpdate ? 'If it is already approved, the change is live on the website now. Check it in the Submissions tab and set Approved to No if anything is wrong.'
              : 'To publish it, set Approved to Yes in the Submissions tab.') +
    '\n\n' + sheetUrl);
}
