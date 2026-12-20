// Every word the passenger reads, in one place. To add a language, add a column here and in ticket.js.
// The Hindi was written by an AI and needs checking by a fluent speaker.

export const LANGUAGES = { en: 'English', hi: 'हिन्दी' };

const STRINGS = {
  // key: [English, Hindi]
  settings: ['Settings', 'सेटिंग्स'], back: ['Back', 'वापस'], language: ['Language', 'भाषा'],
  from: ['From', 'कहाँ से'], train: ['Train', 'ट्रेन'], changeAt: ['Change at', 'कहाँ बदलें'], to: ['To', 'कहाँ तक'],
  nextTrain: ['Next connection', 'अगली कनेक्टिंग ट्रेन'], firstTrain: ['First train', 'पहली ट्रेन'], station: ['Station', 'स्टेशन'], numberOrName: ['Number or name', 'नंबर या नाम'],
  moreOptions: ['More options', 'और विकल्प'], linked: ['Tickets linked?', 'टिकट लिंक हैं?'],
  unsure: ['Not sure', 'पता नहीं'], yes: ['Yes', 'हाँ'], no: ['No', 'नहीं'],
  myCoach: ['My coach', 'मेरा कोच'], nextCoach: ['Next coach', 'अगला कोच'], any: ['Any', 'कोई भी'],
  walking: ['Walking pace', 'चलने की रफ़्तार'], paceFast: ['Fast, light bags', 'तेज़, कम सामान'],
  paceNormal: ['Normal', 'सामान्य'], paceSlow: ['Heavy luggage, kids or elders', 'भारी सामान, बच्चे या बुज़ुर्ग'],
  watch: ['Watch my connection', 'मेरा कनेक्शन देखें'], resume: ['Back to current journey →', 'मौजूदा यात्रा पर लौटें →'],
  timetable: ['2016 timetable', '2016 की समय-सारणी'],
  checking: ['Checking…', 'जाँच रहे हैं…'],
  ok: ["You'll make it", 'ट्रेन मिल जाएगी'], tight: ["It's tight", 'समय कम है'], miss: ['Plan another train', 'दूसरी ट्रेन देखें'],
  missed: ['Missed it', 'ट्रेन छूट गई'], onBoard: ['You should be on board', 'आप ट्रेन में होंगे'],
  beAtDoor: ['Be at the door before {station}.', '{station} से पहले दरवाज़े पर आ जाएँ।'],
  youArrive: ['You arrive', 'आप पहुँचेंगे'], toChange: ['To change', 'बदलने में'], nextLeaves: ['Next leaves', 'अगली चलेगी'],
  minutes: ['{n} min', '{n} मिनट'], platform: ['Platform {n}', 'प्लेटफ़ॉर्म {n}'],
  backup: ['Backup', 'बैकअप'], nextOption: ['Next option', 'अगला विकल्प'], newTicket: ['needs a new ticket', 'नया टिकट चाहिए'],
  noBackup: ['No backup found. Ask at the enquiry counter.', 'कोई बैकअप नहीं मिला। पूछताछ काउंटर पर पूछें।'],
  byTimetable: ['By timetable', 'समय-सारणी के अनुसार'], assumedLate: ['No live status. Assuming {n} min late', 'लाइव स्थिति नहीं। {n} मिनट देरी मानी है'],
  arrivedLate: ['Arrived {n} min late', '{n} मिनट देर से पहुँची'],
  lateBy: ['{n} min late', '{n} मिनट लेट'], onTime: ['On time', 'समय पर'], yourUpdate: ['(your update)', '(आपकी जानकारी)'],
  updated: ['updated {time}', 'अपडेट {time}'], nextDay: ['next day', 'अगले दिन'],
  myTicket: ['What about my ticket?', 'मेरे टिकट का क्या होगा?'], messages: ['Messages', 'संदेश'], noMessages: ['No messages yet.', 'अभी कोई संदेश नहीं।'],
  askDelay: ['No recent news. How late is your first train?', 'कोई नई खबर नहीं। आपकी पहली ट्रेन कितनी लेट है?'], other: ['Other', 'अन्य'],
  date: ['Travel date', 'यात्रा की तारीख'], today: ['Today', 'आज'], tomorrow: ['Tomorrow', 'कल'],
  checkDays: ['Check that your trains run on this date.', 'जाँच लें कि आपकी ट्रेनें इस तारीख को चलती हैं।'],
  journeyOn: ['Journey on {date}', '{date} को यात्रा'], startsThen: ['Updates start on the day.', 'अपडेट यात्रा के दिन से शुरू होंगे।'],
  familyEmail: ['Family email', 'परिवार का ईमेल'], share: ['Share with family', 'परिवार को बताएँ'],
  familyAsked: ['Email sent. Ask them to confirm it, and to check spam. Not there? Check the address and send again.', 'ईमेल भेज दिया है। उनसे पुष्टि करने को कहें, स्पैम भी देखें। न मिले तो पता जाँचकर दोबारा भेजें।'],
  familyOn: ['Sharing is set up. Enter an address to send again or change it.', 'साझा करना चालू है। दोबारा भेजने या बदलने के लिए ईमेल डालें।'],
  wrongDelay: ['Delay or cancelled?', 'देरी या रद्द?'],
  cancel: ['Cancelled or blocked', 'रद्द या रास्ता बंद'], undo: ['It is running. Undo', 'ट्रेन चल रही है। वापस लें'],
  otherWay: ['Find another way', 'दूसरा रास्ता देखें'], toldCancelled: ['You reported it cancelled or blocked', 'आपने इसे रद्द या बंद बताया'],
  firstCancelled: ['Your first train is cancelled or blocked. Find another way to {station}.', 'आपकी पहली ट्रेन रद्द या बंद है। {station} पहुँचने का दूसरा रास्ता देखें।'],
  nextCancelled: ['Your next train is cancelled or blocked.', 'आपकी अगली ट्रेन रद्द या बंद है।'], first: ['First', 'पहली'], next: ['Next', 'अगली'],
  minutesLate: ['Minutes late', 'कितने मिनट लेट'], update: ['Update', 'अपडेट करें'], endJourney: ['End journey', 'यात्रा समाप्त करें'],
  noSignal: ['No signal. Using saved data.', 'नेटवर्क नहीं है। सेव की हुई जानकारी दिखा रहे हैं।'],
  liveDown: ['Live status unavailable.', 'लाइव स्थिति उपलब्ध नहीं है।'],
  offline: ['Offline. Showing saved data.', 'ऑफ़लाइन। सेव की हुई जानकारी।'],
  reconnecting: ['Reconnecting…', 'दोबारा जुड़ रहे हैं…'], synced: ['Signal back. Synced.', 'नेटवर्क वापस आ गया।'],
  gap: ['{n} min gap', '{n} मिनट का अंतर'],
  shortGap: ['Short gap. Not booked yet? Pick a later train.', 'अंतर कम है। टिकट बुक नहीं किया? बाद की ट्रेन चुनें।'],
  noDirect: ['No direct train found between those stations. Try another change station.', 'इन स्टेशनों के बीच सीधी ट्रेन नहीं मिली। कोई और स्टेशन चुनें।'],
  noStop: ["That train doesn't stop at your From station. Pick another train.", 'यह ट्रेन आपके स्टेशन पर नहीं रुकती। दूसरी ट्रेन चुनें।'],
  pickAll: ['Pick a train, your stations and a connecting train.', 'ट्रेन, स्टेशन और अगली ट्रेन चुनें।'],
  noServer: ["Can't reach the server. Try again in a moment.", 'सर्वर से संपर्क नहीं हो पा रहा। थोड़ी देर बाद कोशिश करें।'],
  gone: ['That journey is no longer saved on the server. Please set it up again.', 'यह यात्रा सर्वर पर सेव नहीं है। दोबारा सेट करें।'],
  noMatch: ['No match', 'कुछ नहीं मिला'],
  notify: ['Notify me on this phone', 'इस फ़ोन पर सूचना दें'],
  notifyOn: ['Notifications are on for this journey.', 'इस यात्रा की सूचनाएँ चालू हैं।'],
  notifyOff: ['Notifications are blocked or unavailable here.', 'यहाँ सूचनाएँ बंद हैं या उपलब्ध नहीं हैं।'],

  // Alert messages
  fallback: [' If you miss it: {option}.', ' छूट जाए तो: {option}।'],
  option: ['{backup} at {backupTime} (needs a new ticket)', '{backup}, {backupTime} (नया टिकट चाहिए)'],
  SAFE: ['Good news: you should make {train} ({time}) again.', 'अच्छी खबर: {train} ({time}) अब मिल जानी चाहिए।'],
  AT_RISK: ["It's tight for {train} ({time}).{fallback}", '{train} ({time}) के लिए समय कम है।{fallback}'],
  LIKELY_MISS: ["You probably won't make {train} ({time}). {advice}", '{train} ({time}) शायद नहीं मिलेगी। {advice}'],
  couldCatch: ['Next you could catch: {option}.', 'अगली ट्रेन: {option}।'],
  askCounter: ['Ask at the station enquiry counter.', 'स्टेशन के पूछताछ काउंटर पर पूछें।'],
  BACKUP: ['Change of plan: the next train you could catch is now {option}.', 'योजना बदली: अब अगली ट्रेन {option}।'],
  DEADZONE: ['No network ahead for about {n} min. Your phone will keep checking.{fallback}', 'आगे लगभग {n} मिनट नेटवर्क नहीं रहेगा। आपका फ़ोन जाँच करता रहेगा।{fallback}'],
  CANCELLED_FIRST: ['{first} is cancelled or blocked. Find another way to {station}.', '{first} रद्द या बंद है। {station} पहुँचने का दूसरा रास्ता देखें।'],
  CANCELLED_NEXT: ['{train} is cancelled or blocked. {advice}', '{train} रद्द या बंद है। {advice}'],
  OFFLINE: ["Can't get live train status. If you know the delay, enter it.{fallback}", 'लाइव स्थिति नहीं मिल रही। देरी पता हो तो डालें।{fallback}'],
  STALE: ['No news on {first} for {n} min. How late is it? Open Fog Mode to tell us.', '{first} की {n} मिनट से कोई खबर नहीं। कितनी लेट है? Fog Mode खोलकर बताएँ।'],
  arrivesAt: ['{name} now arrives at platform {after}, not {before}.', '{name} अब प्लेटफ़ॉर्म {before} की जगह {after} पर आएगी।'],
  leavesFrom: ['{name} now leaves from platform {after}, not {before}.', '{name} अब प्लेटफ़ॉर्म {before} की जगह {after} से चलेगी।'],
  PLATFORM: ['{changes} Allow {n} min to change{difference}.', '{changes} बदलने के लिए {n} मिनट रखें{difference}।'],
  more: [', {n} more than before', ', पहले से {n} मिनट ज़्यादा'],
  less: [', {n} less than before', ', पहले से {n} मिनट कम'],
};

export function t(lang, key, values = {}) {
  const entry = STRINGS[key];
  if (!entry) return key;
  return entry[lang === 'hi' ? 1 : 0].replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}

/** Builds an alert from facts, so it can be shown in whichever language the reader has chosen. */
export function alertText(lang, kind, data) {
  const option = data.backup ? t(lang, 'option', data) : '';
  const fallback = option ? t(lang, 'fallback', { option }) : '';
  const advice = option ? t(lang, 'couldCatch', { option }) : t(lang, 'askCounter');
  const changes = (data.changes ?? []).map((c) => t(lang, c.arriving ? 'arrivesAt' : 'leavesFrom', c)).join(' ');
  const difference = data.extra ? t(lang, data.extra > 0 ? 'more' : 'less', { n: Math.abs(data.extra) }) : '';
  return t(lang, kind, { ...data, option, fallback, advice, changes, difference });
}
