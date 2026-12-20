// What a passenger can do about tickets when the connection fails.
// Based on unofficial summaries of railway rules, so every line stays cautious. No promises.

export const LINKED = ['yes', 'no', 'unsure'];

// Each line is [English, Hindi].
const LINES = {
  yes: ['Linked tickets: you may be able to claim a refund.', 'लिंक टिकट: हो सकता है आपको रिफ़ंड मिले।'],
  no: ["Separate tickets: don't count on a refund.", 'अलग टिकट: रिफ़ंड की उम्मीद न रखें।'],
  unsure: ['Check in IRCTC if your tickets are linked.', 'IRCTC पर देखें कि आपके टिकट लिंक हैं या नहीं।'],
  tdr: ['File a TDR soon. Time limits are short.', 'जल्दी TDR फ़ाइल करें। समय सीमा कम होती है।'],
  noBoard: ["Don't board a later train on your old ticket.", 'पुराने टिकट पर बाद की ट्रेन में न चढ़ें।'],
  travel: ['Try current booking, a general ticket or a bus.', 'करंट बुकिंग, जनरल टिकट या बस देखें।'],
  tte: ['Ask the ticket examiner (TTE).', 'टिकट निरीक्षक (TTE) से पूछें।'],
  look: ['Look for seats or a bus now.', 'अभी सीट या बस देखें।'],
  refund: ['Check refund options before your next train leaves.', 'अगली ट्रेन छूटने से पहले रिफ़ंड के विकल्प देखें।'],
  cancelled: ['Check IRCTC or the enquiry counter about a refund.', 'रिफ़ंड के लिए IRCTC या पूछताछ काउंटर पर पूछें।'],
  ask: ['Ask before boarding another train on this ticket.', 'इस टिकट पर दूसरी ट्रेन में चढ़ने से पहले पूछें।'],
  confirm: ['Confirm the rules with IRCTC.', 'नियम IRCTC से पक्का करें।'],
};

/** `missed` is true once the second train has gone. */
export function ticketAdvice(linked = 'unsure', missed = false, lang = 'en', cancelled = false) {
  const first = LINKED.includes(linked) ? linked : 'unsure';
  const keys = cancelled ? ['cancelled', 'ask', 'confirm'] : missed ? [first, 'tdr', 'noBoard', 'travel', 'confirm'] : [first, 'tte', 'look', 'refund', 'confirm'];
  return keys.map((key) => LINES[key][lang === 'hi' ? 1 : 0]);
}
