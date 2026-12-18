// HIS item master lookup (table `ite`), searched by item_code.
//
// Real HIS: set VITE_HIS_API in .env to a hospital-side service that runs
//   SELECT item_id, item_code, common_name, drug_generic_name, drug_trade_name,
//          nick_name, fix_item_type_id, active, modify_date
//   FROM ite WHERE item_code = :code
// and answers GET {VITE_HIS_API}/ite?item_code=CODE with a JSON array of those rows.
// The browser must never connect to the HIS database itself.
//
// Without VITE_HIS_API the app uses DEMO_ITE below: a few rows copied from an `ite` export,
// only the columns this app reads.

const API = import.meta.env?.VITE_HIS_API || '';

const DEMO_ITE = [
  { item_id: '318080110370045501', item_code: 'M775', common_name: 'Pharmacogenetics in TPMT (RAMA)', fix_item_type_id: '1', active: '0', modify_date: '2023-11-17' },
  { item_id: 'M849', item_code: 'M849', common_name: 'Pharmacogenetics for Carbamazepine (HLA-B*1502)(BML-Novatis Coupon)', nick_name: 'HLA', fix_item_type_id: '1', active: '0', modify_date: '2020-02-04' },
  { item_id: '324092708151371401', item_code: 'O302', common_name: 'Pharmacogenetics for Cardiovascular Disease by N Health', fix_item_type_id: '1', active: '1', modify_date: '2024-12-24' },
  { item_id: '2216062115413317301', item_code: 'M513', common_name: 'Pharmacogenetics for Allopurinol by HLA-B*5801', nick_name: 'HLA', fix_item_type_id: '1', active: '1', modify_date: '2025-01-16' },
  { item_id: '324092708190086401', item_code: 'O303', common_name: 'Pharmacogenetics for Neurology/Psychiatry by N Health', fix_item_type_id: '1', active: '1', modify_date: '2024-12-24' },
  { item_id: '324092708243380201', item_code: 'O304', common_name: 'Pharmacogenetics for Oncology by N Health', fix_item_type_id: '1', active: '1', modify_date: '2024-12-24' },
  { item_id: '326070911385820401', item_code: 'MM535', common_name: 'Pharmacogenetics in TPMT Activity (RAMA)', fix_item_type_id: '1', active: '1', modify_date: '2026-07-09' },
  { item_id: '320100814091007601', item_code: '53131613000979', common_name: 'Pharmann Arnizen Cream Gel 30 ML (3% Arnica extract) (ยาตัดออก)', drug_generic_name: '3% Arnica extract', drug_trade_name: 'Pharmann Arnizen', fix_item_type_id: '0', active: '1', modify_date: '2024-09-16' },
  { item_id: '322060616392278901', item_code: 'M321', common_name: 'Pharmacogenetics for Carbamazepine by HLA-B*1502 (East Asian non Japanese/Korean)', nick_name: 'HLA,Pha', fix_item_type_id: '1', active: '1', modify_date: '2024-11-20' },
  { item_id: '325120813555779801', item_code: 'M572', common_name: 'Pharmacogenetics for Clopidogrel by CYP2C19 genotyping', fix_item_type_id: '1', active: '1', modify_date: '2025-12-08' },
  { item_id: '325022810371279901', item_code: 'O310', common_name: 'Pharmacogenetics for HLA-B genotyping and HLA-A*3101', nick_name: 'O310', fix_item_type_id: '1', active: '1', modify_date: '2025-02-28' },
];

export const isDemoHis = !API;

/** fix_item_type_id: 0 = ยา, 1 = Lab (as seen in the `ite` export). Anything else is shown as-is. */
export const itemKind = (row) => (String(row.fix_item_type_id) === '0' ? 'drug' : String(row.fix_item_type_id) === '1' ? 'lab' : 'other');

/** Find one `ite` row by item_code (exact, case-insensitive). Resolves null when not found. */
export async function findItem(code) {
  const c = (code || '').trim();
  if (!c) return null;
  if (API) {
    const res = await fetch(`${API.replace(/\/$/, '')}/ite?item_code=${encodeURIComponent(c)}`);
    if (!res.ok) throw new Error(`HIS ตอบกลับ ${res.status}`);
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : [rows]).find((r) => r && r.item_code) || null;
  }
  await new Promise((r) => setTimeout(r, 250)); // feel of a network call in the demo
  return DEMO_ITE.find((r) => r.item_code.toLowerCase() === c.toLowerCase()) || null;
}

/**
 * Suggest drug and gene from a lab item name, e.g.
 * "Pharmacogenetics for Allopurinol by HLA-B*5801"            -> Allopurinol / HLA-B*5801
 * "Pharmacogenetics for Carbamazepine (HLA-B*1502)(...)"      -> Carbamazepine / HLA-B*1502
 * "Pharmacogenetics in TPMT (RAMA)"                           -> – / TPMT
 */
export function guessFromName(name = '') {
  const s = name.replace(/^Pharmacogenetics\s+/i, '');
  let m = s.match(/^for\s+(.+?)\s+by\s+(.+?)(?:\s*\(.*)?$/i);
  if (m) return { drug: m[1].trim(), gene: m[2].trim() };
  m = s.match(/^for\s+(.+?)\s*\(([^)]+)\)/i);
  if (m) return { drug: m[1].trim(), gene: m[2].trim() };
  m = s.match(/^in\s+(.+?)(?:\s*\(.*)?$/i);
  if (m) return { drug: '', gene: m[1].trim() };
  return { drug: '', gene: '' };
}
