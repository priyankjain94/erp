/** Business words shared with the server (apps/api/src/domain.ts). Keep the ids identical. */
export const LEAD_STAGES = [
  { id: 'new', name: 'New' }, { id: 'contacted', name: 'Contacted' }, { id: 'qualified', name: 'Qualified' },
  { id: 'visit', name: 'Visit / Meeting' }, { id: 'proposal', name: 'Proposal sent' }, { id: 'negotiation', name: 'Negotiation' },
  { id: 'won', name: 'Won' }, { id: 'nurture', name: 'Nurture' }, { id: 'lost', name: 'Lost' }
] as const;
export const OPEN_STAGES = ['new', 'contacted', 'qualified', 'visit', 'proposal', 'negotiation'];
export const leadStageName = (id: string) => LEAD_STAGES.find(s => s.id === id)?.name || id;
export const LOST_REASONS = ['Budget', 'Timing', 'Bought elsewhere', 'Not reachable', 'Not interested'];

export const SOURCES = [
  { id: 'walkin', name: 'Showroom walk-in', family: 'direct' }, { id: 'online', name: 'Online', family: 'direct' },
  { id: 'field', name: 'Field sales', family: 'direct' }, { id: 'architect', name: 'Architect / Interior planner', family: 'partner' },
  { id: 'contractor', name: 'Civil engineer / Contractor', family: 'partner' }, { id: 'agent', name: 'Real estate agent', family: 'partner' },
  { id: 'referral', name: 'Client referral', family: 'referral' }
] as const;
export const sourceName = (id: string) => SOURCES.find(s => s.id === id)?.name || id;
export const INTERESTS = ['Kitchen', 'Wardrobe', 'TV unit', 'Full home', 'Office', 'Vanity', 'Study unit'];

export const STAGES = [
  { id: 'survey', name: 'Site survey', short: 'Survey' }, { id: 'drawing', name: 'Production drawing and client approval', short: 'Drawing' },
  { id: 'pi', name: 'Production PI (factory)', short: 'Factory PI' }, { id: 'order', name: 'Hardware procurement and production', short: 'Production' },
  { id: 'dispatch', name: 'Dispatch and delivery', short: 'Dispatch' }, { id: 'install', name: 'Installation', short: 'Install' },
  { id: 'handover', name: 'Completion and handover', short: 'Handover' }, { id: 'closed', name: 'Completed', short: 'Done' }
] as const;
export const stageIdx = (s: string) => STAGES.findIndex(x => x.id === s);
export const stageShort = (s: string) => STAGES.find(x => x.id === s)?.short || s;
export const stageName = (s: string) => STAGES.find(x => x.id === s)?.name || s;
export const CUSTOMER_STAGE: Record<string, string> = { survey: 'Measurement', drawing: 'Design', pi: 'In production', order: 'In production', dispatch: 'On the way', install: 'Installing', handover: 'Installed', closed: 'Completed' };

export const ITEM_TYPES: Record<string, string> = { WR: 'Wardrobe', TV: 'TV unit', VN: 'Vanity', KT: 'Kitchen', DR: 'Dresser', ST: 'Study unit', SR: 'Shoe rack', CU: 'Crockery unit', OT: 'Other' };
export const typeName = (t: string) => ITEM_TYPES[t] || t;
export const CHECKLIST = ['Shutters aligned', 'Handles and knobs fixed', 'Soft-close and channels working', 'Edges and gaps finished', 'Site cleaned, debris removed'];
export const SNAG_TYPES = ['Missing part', 'Damaged', 'Wrong size', 'Site issue'];
export const PAUSE_REASONS = ['Lunch / break', 'Material short', 'Site not ready', 'Customer request', 'End of day'];
export const BLOCK_REASONS = ['Waiting for customer', 'Waiting for material', 'Waiting for payment', 'Waiting for another team', 'Other'];
export const TICKET_CATEGORIES = [
  { id: 'installation', name: 'Installation issue' }, { id: 'hardware', name: 'Hardware (hinge, channel, handle)' }, { id: 'damage', name: 'Damage / breakage' },
  { id: 'finish', name: 'Finish / colour / edge' }, { id: 'alignment', name: 'Alignment / gap / door sag' }, { id: 'missing', name: 'Missing part' },
  { id: 'service', name: 'General service / warranty' }, { id: 'other', name: 'Other' }
];

/** Templates staff can send from a lead when the 24-hour WhatsApp window is closed (plain names, not Meta ids). */
export const LEAD_TEMPLATES = [
  { id: 'follow_up_gentle', name: 'Gentle follow-up', auto: 'a3' }, { id: 'visit_reminder', name: 'Visit reminder', auto: 'a4' },
  { id: 'quote_followup', name: 'Quotation follow-up', auto: 'a6' }, { id: 'welcome_catalogue', name: 'Welcome + catalogue', auto: 'a1' }
];

/* ---------- formatting ---------- */
export function inr(n: number | null | undefined) {
  const v = Number(n || 0);
  if (v >= 1e7) return '₹' + (v / 1e7).toFixed(v >= 1e8 ? 0 : 2).replace(/\.?0+$/, '') + ' Cr';
  if (v >= 1e5) return '₹' + (v / 1e5).toFixed(1).replace(/\.0$/, '') + ' L';
  return '₹' + v.toLocaleString('en-IN');
}
export const inrFull = (n: number | null | undefined) => '₹' + Number(n || 0).toLocaleString('en-IN');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function today(): string { const d = new Date(); return ymd(d); }
export function ymd(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function addDaysStr(n: number) { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); }
export function fmtDate(s: string | number | null | undefined) {
  if (s === null || s === undefined || s === '') return '';
  const d = typeof s === 'number' ? new Date(s) : new Date(String(s).length === 10 ? s + 'T00:00:00' : s);
  if (isNaN(d.getTime())) return String(s);
  const t = today(), k = ymd(d);
  if (k === t) return 'Today'; if (k === addDaysStr(1)) return 'Tomorrow'; if (k === addDaysStr(-1)) return 'Yesterday';
  return `${d.getDate()} ${MON[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
}
export function fmtTime(ms: number | null | undefined) {
  if (!ms) return '';
  const d = new Date(ms), h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
  return `${fmtDate(ms)}, ${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'am' : 'pm'}`;
}
export function ago(ms: number | null | undefined) {
  if (!ms) return '';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return fmtDate(ms);
}
export const daysUntil = (ds: string | null | undefined) => ds ? Math.round((new Date(ds + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 864e5) : 0;
export const digits = (p: string) => String(p || '').replace(/\D/g, '');
export const tel = (p: string) => 'tel:+' + (digits(p).length === 10 ? '91' + digits(p) : digits(p));
export const waLink = (p: string, text = '') => `https://wa.me/${digits(p).length === 10 ? '91' + digits(p) : digits(p)}${text ? '?text=' + encodeURIComponent(text) : ''}`;
export const first = (name: string) => String(name || '').trim().split(/\s+/).filter(w => !/^(mr|mrs|ms|dr|ar|er)\.?$/i.test(w))[0] || name;
/** WhatsApp lets us send free text for 24 hours after the client's last message. */
export const windowOpen = (lastIn: number | null | undefined) => !!lastIn && Date.now() - lastIn < 24 * 3600 * 1000;
