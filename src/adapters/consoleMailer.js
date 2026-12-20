// Stands in for email when running locally: nothing is sent.
export const consoleMailer = {
  async invite(tripId, email, tag) { console.log(`[FAMILY] would ask for confirmation, journey ${tripId}`); return `${tripId}-${tag}`; },
  async send(channel, text) { console.log(`[FAMILY ${channel}] ${text}`); },
  async close(channel) { console.log(`[FAMILY] closed ${channel}`); },
};
