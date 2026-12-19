// Illustrative data for the demo. Trains, timings, station layouts and crowd figures are NOT real.
// bridges = foot overbridge positions in metres from the engine end.
import { toMin } from '../core/time.js';

const station = (name, platforms, bridges, stairsSec, metresPerPlatform, alightMin, peakFactor) =>
  ({ name, platforms, bridges, stairsSec, metresPerPlatform, alightMin, peakFactor, peakHours: [[7, 11], [17, 22]] });

export const stations = {
  NDLS: station('New Delhi', 16, [60, 250, 440], 100, 18, 2, 1.7),
  CNB: station('Kanpur Central', 10, [120, 400], 90, 16, 1.5, 1.5),
  LKO: station('Lucknow', 9, [250], 90, 15, 1.5, 1.4),
  PRYJ: station('Prayagraj Jn', 10, [90, 330], 90, 16, 1.5, 1.4),
};

const train = (id, name, from, to, dep, arr, platform, coaches = 22, typicalDelay = { mean: 15, sd: 20 }) =>
  ({ id, name, from, to, dep, arr, platform, coaches, typicalDelay });

export const trains = [
  train('D101', 'Demo Superfast 101', 'NDLS', 'CNB', toMin('16:00'), toMin('21:10'), 1),
  train('D103', 'Demo Mail 103', 'NDLS', 'CNB', toMin('14:30'), toMin('20:40'), 3),
  train('D201', 'Demo Express 201', 'CNB', 'LKO', toMin('22:20'), toMin('23:50'), 7),
  train('D203', 'Demo Passenger 203', 'CNB', 'LKO', toMin('23:30'), toMin('01:25', 1), 5),
  train('D205', 'Demo Intercity 205', 'CNB', 'LKO', toMin('05:45', 1), toMin('07:20', 1), 2),
  train('D301', 'Demo Express 301', 'CNB', 'PRYJ', toMin('22:45'), toMin('01:30', 1), 6),
  train('D303', 'Demo Night 303', 'CNB', 'PRYJ', toMin('01:10', 1), toMin('04:00', 1), 4),
];

// A scripted evening: each report is [time it arrives, delay in minutes]. Gaps are deliberate.
// `outages` are periods when the live-status service cannot be reached at all.
const reports = (list) => list.map(([at, delayMin, arrived = false, platform = null]) => ({ observedAt: toMin(at), delayMin, arrived, platform }));

export const scenarios = [
  {
    id: 'platform',
    name: 'Running late, then the platform changes',
    firstId: 'D101', nextId: 'D201',
    start: toMin('16:00'), end: toMin('23:00'),
    reports: {
      D101: reports([['16:00', 5, false, 2], ['16:40', 10, false, 2], ['17:20', 15, false, 2], ['18:00', 20, false, 2], ['18:40', 25, false, 2],
        ['19:20', 30, false, 2], ['20:00', 32, false, 2], ['20:40', 32, false, 2], ['21:20', 32, false, 2]]),
      D201: reports([['16:30', 0, false, 1], ['20:15', 0, false, 6]]),
    },
  },
  {
    id: 'deadzone',
    name: 'Hill section: your phone loses signal',
    firstId: 'D101', nextId: 'D201',
    start: toMin('16:00'), end: toMin('23:30'),
    // loss = how much extra delay trains usually pick up on this stretch.
    deadZone: { from: toMin('18:30'), to: toMin('19:45'), loss: { mean: 15, sd: 12 } },
    reports: { D101: reports([['16:00', 0], ['17:15', 10], ['18:15', 20], ['19:15', 42], ['19:45', 52], ['20:45', 55], ['21:45', 58], ['22:08', 58, true]]) },
  },
  {
    id: 'outage',
    name: 'Fog, and live status goes down',
    firstId: 'D101', nextId: 'D201',
    start: toMin('16:00'), end: toMin('23:30'),
    outages: [[toMin('18:45'), toMin('21:00')]],
    reports: {
      D101: reports([['16:00', 0], ['17:30', 15], ['18:30', 35], ['21:00', 75], ['22:20', 82, true]]),
      D201: reports([['18:00', 25], ['21:00', 10]]),
    },
  },
  {
    id: 'fog',
    name: 'Dense fog: delay grows, updates go quiet',
    firstId: 'D101', nextId: 'D201',
    start: toMin('16:00'), end: toMin('23:30'),
    reports: { D101: reports([['16:00', 0], ['17:05', 8], ['18:00', 22], ['18:40', 31], ['20:00', 55], ['20:45', 68], ['21:30', 80]]) },
  },
  {
    id: 'recover',
    name: 'Scare, then the train makes up time',
    firstId: 'D101', nextId: 'D201',
    start: toMin('16:00'), end: toMin('23:00'),
    reports: { D101: reports([['16:00', 0], ['17:00', 20], ['17:45', 48], ['18:30', 45], ['19:15', 30], ['20:00', 14], ['20:45', 8], ['21:18', 8, true]]) },
  },
  {
    id: 'clear',
    name: 'Clear evening, on time',
    firstId: 'D101', nextId: 'D201',
    start: toMin('16:00'), end: toMin('23:00'),
    reports: { D101: reports([['16:00', 0], ['17:00', 2], ['18:00', 0], ['19:00', 4], ['20:00', 3], ['21:00', 2], ['21:12', 2, true]]) },
  },
];
