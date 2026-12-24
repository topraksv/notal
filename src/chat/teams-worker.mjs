// Runs next to the app for a second: reading the Teams cache needs a few hundred MB, which leave with this process.
import { findCall, participants, readMeetings } from './teams.mjs';

const [from, to] = process.argv.slice(2, 4).map(x => new Date(Number(x))), name = process.argv[4] ?? '', meeting = findCall(readMeetings().meetings, { from, to, name });
const messages = (meeting?.messages ?? []).filter(m => m.at >= from && m.at <= to).map(m => ({ at: m.at.toISOString(), who: m.sender, text: [m.text, ...(m.files.length ? [`[dosya: ${m.files.join(', ')}]`] : [])].filter(Boolean).join(' ') }));
process.send({ title: meeting && meeting.title !== 'Adsız toplantı' ? meeting.title : null, messages, people: meeting ? participants(meeting, { from, to }) : [] }, () => process.exit(0));
