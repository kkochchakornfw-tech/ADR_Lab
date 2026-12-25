// Drug / gene registry: which drugs the app follows, their gene test, HIS item codes and call schedule.
// Admins edit it on the settings page. Stored in the database, or in this browser in demo mode (see api.js).

const KEY = 'adr_app_drug_config_v1';

/**
 * Gene results that get their own week list on the settings page. Waiting uses Unknown's list (all on hold).
 * Positive patients are not followed by phone, so Positive has no weeks.
 */
export const RESULTS = [
  { key: 'Negative', label: 'Negative', hint: 'ตรวจแล้ว ไม่พบยีนเสี่ยง' },
  { key: 'Unknown', label: 'Unknown', hint: 'ไม่ได้ตรวจยีน' },
];

/** One-click week sets on the settings page. */
export const PRESETS = [
  { label: 'W1, W2, W3, W4, W6, W9', weeks: ['w1', 'w2', 'w3', 'w4', 'w6', 'w9'] },
  { label: 'W1, W2, W4', weeks: ['w1', 'w2', 'w4'] },
];

/** The original protocol, by gene result. */
export const PROTOCOL = {
  Negative: ['w1', 'w2', 'w4'],
  Unknown: ['w1', 'w2', 'w3', 'w4', 'w6', 'w9'],
};

const DEFAULTS = [
  { name: 'Allopurinol', gene: 'HLA-B*58:01', short: 'Allo', weeks: { ...PROTOCOL }, active: true,
    codes: [{ code: 'M513', kind: 'lab', name: 'Pharmacogenetics for Allopurinol by HLA-B*5801' }] },
  { name: 'Carbamazepine', gene: 'HLA-B*15:02', short: 'Carba', weeks: { ...PROTOCOL }, active: true,
    codes: [{ code: 'M321', kind: 'lab', name: 'Pharmacogenetics for Carbamazepine by HLA-B*1502 (East Asian non Japanese/Korean)' }] },
];

/** Settings saved by the first version had one `schedule` for every result; turn them into a list per result. */
function normalize(d) {
  if (d.weeks && !Array.isArray(d.weeks)) return d;
  const one = d.schedule === 'short' ? PRESETS[1].weeks
    : d.schedule === 'full' ? PRESETS[0].weeks
    : d.schedule === 'custom' ? d.weeks || [] : null;
  const { schedule, ...rest } = d;
  return { ...rest, weeks: one ? { Negative: [...one], Unknown: [...one] } : { ...PROTOCOL } };
}

/* Live views of the registry. Mutated in place so every module that imported them sees changes. */
export const DRUGS = {};          // name -> config, inactive ones included (old records still need their gene)
export const DRUG_LIST = [];      // names of active drugs, in order

/** Load a registry into the live views without storing it (the server version keeps it in the database). */
export function applyDrugs(list) {
  Object.keys(DRUGS).forEach((k) => delete DRUGS[k]);
  list.map(normalize).forEach((d) => { DRUGS[d.name] = d; });
  DRUG_LIST.splice(0, DRUG_LIST.length, ...list.filter((d) => d.active).map((d) => d.name));
}

export function loadDrugs() {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : null;
    if (Array.isArray(list) && list.length) return list.map(normalize);
  } catch { /* fall back to defaults */ }
  return DEFAULTS.map((d) => ({ ...d }));
}

export function saveDrugs(list) {
  applyDrugs(list);
  try { localStorage.setItem(KEY, JSON.stringify(list.map(normalize))); } catch { /* storage full or blocked */ }
}

applyDrugs(loadDrugs());

/** Weeks scheduled for a patient on this drug with this gene result. */
export function drugWeeks(drug, pgx) {
  if (pgx === 'Positive') return [];
  const byResult = (DRUGS[drug] && DRUGS[drug].weeks) || PROTOCOL;
  return byResult[pgx] || byResult.Unknown || PROTOCOL.Unknown;
}

/** Every week any drug can schedule, whatever the gene result. */
export function usedWeekIds() {
  const used = new Set();
  const all = Object.keys(DRUGS).length ? Object.keys(DRUGS) : [''];
  all.forEach((name) => ['Negative', 'Unknown'].forEach((pgx) => drugWeeks(name, pgx).forEach((w) => used.add(w))));
  return used;
}

/** Short label for tight spots: the configured short name, else the first 5 letters. */
export const drugShort = (name) => (DRUGS[name] && DRUGS[name].short) || (name || '').slice(0, 5);
