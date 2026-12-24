// Settings on disk. Anything missing or invalid falls back to the default, so a damaged file cannot stop the app.
import fs from 'node:fs';
import path from 'node:path';
import { QUALITIES } from './quality.mjs';

export const FPS = [30, 60];

export const KEEP = [0, 30, 90]; // days a video is kept once its transcript exists; 0 = always

// Common words of the team's work to begin with; everyone changes the list as they like.
export const TERMS = 'Dataverse, Power Automate, Power BI, Power Apps, Dynamics 365, ServiceLayer, SharePoint, Azure, SAP, Supabase, Notion, Figma, API, MCP, POC, plugin, webhook, backlog, sprint, prompt, use case, Copilot, GitHub, Claude';
const BEFORE = ['', 'ServiceLayer, Dataverse, Power Automate, Power BI, Dynamics 365, plugin, webhook, API, backlog, sprint, SharePoint, Azure']; // earlier beginnings, never touched by the user

export function cleanSettings(raw, defaults) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    folder: typeof s.folder === 'string' && path.isAbsolute(s.folder) ? s.folder : defaults.folder,
    quality: Object.hasOwn(QUALITIES, String(s.quality)) ? Number(s.quality) : 1080,
    fps: FPS.includes(Number(s.fps)) ? Number(s.fps) : 60,
    systemAudio: s.systemAudio !== false,
    mic: s.mic !== false,
    enlarge: s.enlarge !== false,
    autoStart: s.autoStart === true,
    transcript: s.transcript !== false,
    summary: s.summary !== false,
    claude: s.claude === true, // the person's own Claude writes the summary
    claudeAt: typeof s.claudeAt === 'string' && path.isAbsolute(s.claudeAt) ? s.claudeAt : null, // the profile of the Claude app that has the extension; null is the usual one
    speech: s.speech === 'en' ? 'en' : 'tr', // the usual language; the other one is still recognised
    terms: typeof s.terms === 'string' ? s.terms.slice(0, 600) : TERMS, // names and words the transcript should spell right
    spellings: Array.isArray(s.spellings) ? s.spellings.filter(x => [x?.from, x?.to].every(w => typeof w === 'string' && w.trim() && w.length <= 60)).map(({ from, to }) => ({ from, to })).slice(-200) : [], // words the user corrected for good
    keepVideo: KEEP.includes(Number(s.keepVideo)) ? Number(s.keepVideo) : 0,
    theme: ['light', 'dark'].includes(s.theme) ? s.theme : 'auto',
    motion: s.motion !== false, // a switch of its own: company images often turn animations off in Windows for speed, not because anyone minds them
    lang: s.lang === 'en' ? 'en' : 'tr',
    toldTray: s.toldTray === true, // was told once that closing the window does not end the app
  };
}

export function loadSettings(file, defaults) {
  let raw = null; try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run or damaged file */ }
  if (raw && (raw.terms === BEFORE[1] || !raw.spellings && raw.terms === BEFORE[0])) delete raw.terms;
  return cleanSettings(raw, defaults);
}

export function saveSettings(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(settings, null, 2)); fs.renameSync(file + '.tmp', file);
}
