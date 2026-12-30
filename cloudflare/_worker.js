/**
 * Cloudflare Pages Functions Worker (_worker.js)
 * 工商業表後儲能方案收益評估系統
 * 架構：Google Sheet 為主資料庫（Primary DB，27 欄 A:AA + 隱藏欄 AB）＋ Cloudflare D1 為邊緣快取與無縫備援
 *
 * Bindings:
 *   - env.DB: Cloudflare D1 Database (systexess-db)
 *   - env.ASSETS: Cloudflare Pages static asset fetcher
 *   - Optional env vars: env.GSHEET_URL, env.GSHEET_WEBHOOK_URL, env.GSHEET_WEBHOOK_SECRET
 */

const MAX_REQUEST_BODY_BYTES = 256 * 1024;
const MAX_WEBHOOK_RESPONSE_BYTES = 1024 * 1024; // Allow larger list responses from Google Sheet (up to 1 MB)
const WEBHOOK_TIMEOUT_MS = 10_000;
const SYNC_BATCH_SIZE = 50;

const DEFAULT_SITE_ORIGIN = 'https://systexess.pages.dev';
// 正式 Google Sheet 主資料庫試算表網址（工商業儲能方案評估資料庫 SYSTEX ESS）
const DEFAULT_GSHEET_URL =
  'https://docs.google.com/spreadsheets/d/1v3C1LAFLdEIQgaGuPO5Q2rEruuny88hPpEaV8HXYF1I/edit';

const ALLOWED_VOLTAGE_TYPES = new Set(['high_voltage', 'extra_high_voltage']);
const ALLOWED_SHIFT_PATTERNS = new Set(['two_shift', 'three_shift']);
const ALLOWED_CAPACITY_MODES = new Set(['strict_engineering', 'sales_quick', 'formula', 'manual']);
const ALLOWED_CALENDAR_YEARS = new Set([2026, 2027]);

const SETTING_KEYS = {
  gsheetUrl: 'gsheet_url',
  webhookUrl: 'gsheet_webhook_url',
  webhookSecret: 'gsheet_webhook_secret',
};

const CREATE_RECORDS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS evaluation_records (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  sales_rep TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  company_name TEXT NOT NULL,
  contract_capacity_kw REAL NOT NULL,
  voltage_type TEXT NOT NULL,
  shift_pattern TEXT NOT NULL,
  suggested_capacity_kwh REAL NOT NULL,
  effective_capacity_kwh REAL NOT NULL,
  capacity_mode TEXT NOT NULL,
  calendar_year INTEGER NOT NULL,
  rte_pct REAL NOT NULL,
  dod_pct REAL NOT NULL,
  non_summer_cycles REAL NOT NULL,
  dr_enabled INTEGER NOT NULL,
  dr_months TEXT NOT NULL,
  dr_contract_kw REAL NOT NULL,
  dr_execution_tier TEXT NOT NULL,
  first_year_tou_ntd REAL NOT NULL,
  first_year_dr_ntd REAL NOT NULL,
  first_year_total_ntd REAL NOT NULL,
  ten_year_total_ntd REAL NOT NULL,
  capex_unit_price REAL,
  include_moea_subsidy INTEGER NOT NULL DEFAULT 0,
  payback_years REAL,
  share_query TEXT NOT NULL DEFAULT '',
  input_json TEXT NOT NULL,
  gsheet_synced INTEGER NOT NULL DEFAULT 0,
  gsheet_sync_error TEXT NOT NULL DEFAULT ''
)`.trim();

const CREATE_SETTINGS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`.trim();

const CREATE_RECORDS_INDEX_SQL = `
CREATE INDEX IF NOT EXISTS idx_evaluation_records_created_at
ON evaluation_records (created_at DESC)
`.trim();

/**
 * Tracks D1 binding objects already verified in this isolate (binding-scoped, never request-scoped).
 */
const INITIALIZED_DBS = new WeakSet();

/**
 * 統一 27 欄標準欄位（與 Google Sheet「評估紀錄」分頁 A1:AA1 完全一致）
 */
const CSV_HEADERS = [
  '案件編號',
  '建立時間',
  '業務姓名',
  '備註',
  '公司行號',
  '契約容量 (kW)',
  '用電形式',
  '工作型態',
  '建議建置容量 (kWh)',
  '實際採計容量 (kWh)',
  '計算口徑',
  '日曆年度',
  '往返效率 RTE (%)',
  '放電深度 DoD (%)',
  '非夏月每日循環',
  '日選 4h DR',
  'DR 參與月份',
  '約定抑低契約 (kW)',
  'DR 執行情境',
  '首年時間電價節費 (元)',
  '首年日選 DR 節費 (元)',
  '首年總節費 (元)',
  '10年累計節費 (元)',
  '業務報價單價 (元/kWh)',
  '含能源署補助',
  '預估回本年限 (年)',
  '試算分享連結',
];

const UPSERT_RECORD_SQL = `
INSERT INTO evaluation_records (
  id, created_at, sales_rep, notes, company_name,
  contract_capacity_kw, voltage_type, shift_pattern,
  suggested_capacity_kwh, effective_capacity_kwh, capacity_mode,
  calendar_year, rte_pct, dod_pct, non_summer_cycles,
  dr_enabled, dr_months, dr_contract_kw, dr_execution_tier,
  first_year_tou_ntd, first_year_dr_ntd, first_year_total_ntd, ten_year_total_ntd,
  capex_unit_price, include_moea_subsidy, payback_years,
  share_query, input_json, gsheet_synced, gsheet_sync_error
) VALUES (
  ?, ?, ?, ?, ?,
  ?, ?, ?,
  ?, ?, ?,
  ?, ?, ?, ?,
  ?, ?, ?, ?,
  ?, ?, ?, ?,
  ?, ?, ?,
  ?, ?, ?, ?
)
ON CONFLICT(id) DO UPDATE SET
  created_at = excluded.created_at,
  sales_rep = excluded.sales_rep,
  notes = excluded.notes,
  company_name = excluded.company_name,
  contract_capacity_kw = excluded.contract_capacity_kw,
  voltage_type = excluded.voltage_type,
  shift_pattern = excluded.shift_pattern,
  suggested_capacity_kwh = excluded.suggested_capacity_kwh,
  effective_capacity_kwh = excluded.effective_capacity_kwh,
  capacity_mode = excluded.capacity_mode,
  calendar_year = excluded.calendar_year,
  rte_pct = excluded.rte_pct,
  dod_pct = excluded.dod_pct,
  non_summer_cycles = excluded.non_summer_cycles,
  dr_enabled = excluded.dr_enabled,
  dr_months = excluded.dr_months,
  dr_contract_kw = excluded.dr_contract_kw,
  dr_execution_tier = excluded.dr_execution_tier,
  first_year_tou_ntd = excluded.first_year_tou_ntd,
  first_year_dr_ntd = excluded.first_year_dr_ntd,
  first_year_total_ntd = excluded.first_year_total_ntd,
  ten_year_total_ntd = excluded.ten_year_total_ntd,
  capex_unit_price = excluded.capex_unit_price,
  include_moea_subsidy = excluded.include_moea_subsidy,
  payback_years = excluded.payback_years,
  share_query = excluded.share_query,
  input_json = excluded.input_json,
  gsheet_synced = excluded.gsheet_synced,
  gsheet_sync_error = excluded.gsheet_sync_error
`.trim();

function logInfo(event, details = {}) {
  console.log(
    JSON.stringify({
      level: 'info',
      service: 'systexess-worker',
      event,
      ts: new Date().toISOString(),
      ...details,
    })
  );
}

function logError(event, details = {}) {
  console.error(
    JSON.stringify({
      level: 'error',
      service: 'systexess-worker',
      event,
      ts: new Date().toISOString(),
      ...details,
    })
  );
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function readBoundedText(bodyStream, maxBytes) {
  if (!bodyStream) return { ok: true, text: '' };
  const reader = bodyStream.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, error: '資料內容超過大小上限' };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { ok: true, text };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '讀取串流失敗' };
  }
}

async function readJsonBody(request, { allowEmpty = false } = {}) {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BODY_BYTES) {
      return { ok: false, status: 413, error: '請求主體過大' };
    }
  }

  const readRes = await readBoundedText(request.body, MAX_REQUEST_BODY_BYTES);
  if (!readRes.ok) {
    return { ok: false, status: 413, error: readRes.error };
  }

  const trimmed = readRes.text.trim();
  if (!trimmed) {
    if (allowEmpty) return { ok: true, data: {} };
    return { ok: false, status: 400, error: '請求內容不可為空' };
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: '請求 JSON 必須為物件格式' };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, error: '請求 JSON 格式錯誤' };
  }
}

async function ensureSchema(db) {
  if (INITIALIZED_DBS.has(db)) return;
  await db.batch([
    db.prepare(CREATE_RECORDS_TABLE_SQL),
    db.prepare(CREATE_SETTINGS_TABLE_SQL),
    db.prepare(CREATE_RECORDS_INDEX_SQL),
  ]);
  INITIALIZED_DBS.add(db);
}

function validateGoogleSheetUrl(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return { valid: true, value: '' };
  if (trimmed.length > 2048) {
    return { valid: false, error: 'Google Sheet 網址長度超過限制' };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Google Sheet 網址格式無效' };
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'docs.google.com' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    !parsed.pathname.startsWith('/spreadsheets/')
  ) {
    return {
      valid: false,
      error: 'Google Sheet 網址必須以 https://docs.google.com/spreadsheets/ 開頭',
    };
  }
  return { valid: true, value: trimmed };
}

function validateAppsScriptWebhookUrl(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return { valid: true, value: '' };
  if (trimmed.length > 2048) {
    return { valid: false, error: 'Apps Script Web App 網址長度超過限制' };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Apps Script Web App 網址格式無效' };
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'script.google.com' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    !parsed.pathname.startsWith('/macros/s/')
  ) {
    return {
      valid: false,
      error: 'Apps Script Web App 網址必須以 https://script.google.com/macros/s/ 開頭',
    };
  }
  return { valid: true, value: trimmed };
}

function generateCaseId(nowDate) {
  const yyyymmdd = nowDate.toISOString().slice(0, 10).replace(/-/g, '');
  const shortUuid = crypto.randomUUID().replace(/-/g, '').slice(0, 8);
  return `ESS-${yyyymmdd}-${shortUuid}`;
}

function escapeLikePattern(query) {
  return query.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function parseFiniteNumber(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val.replace(/,/g, ''));
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function parseNullableNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  return parseFiniteNumber(val);
}

function toDbFlag(val) {
  if (val === true || val === 1 || val === '1' || val === 'true' || val === '是' || val === '啟用' || val === '納入') {
    return 1;
  }
  return 0;
}

function normalizeDrMonths(raw) {
  if (Array.isArray(raw)) {
    const cleaned = Array.from(
      new Set(
        raw
          .map((x) => Number(x))
          .filter((n) => Number.isInteger(n) && n >= 5 && n <= 10)
      )
    ).sort((a, b) => a - b);
    return cleaned.join(',');
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const cleaned = Array.from(
      new Set(
        trimmed
          .split(',')
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isInteger(n) && n >= 5 && n <= 10)
      )
    ).sort((a, b) => a - b);
    return cleaned.join(',');
  }
  return '';
}

function buildShareUrl(shareQuery, origin) {
  const cleanQuery = typeof shareQuery === 'string' ? shareQuery.trim().replace(/^\?/, '') : '';
  const base = origin && /^https?:\/\//i.test(origin) ? origin.replace(/\/+$/, '') : DEFAULT_SITE_ORIGIN;
  return cleanQuery ? `${base}/?${cleanQuery}` : `${base}/`;
}

function bindRecordStatement(db, rec) {
  return db.prepare(UPSERT_RECORD_SQL).bind(
    rec.id,
    rec.created_at,
    rec.sales_rep,
    rec.notes,
    rec.company_name,
    rec.contract_capacity_kw,
    rec.voltage_type,
    rec.shift_pattern,
    rec.suggested_capacity_kwh,
    rec.effective_capacity_kwh,
    rec.capacity_mode,
    rec.calendar_year,
    rec.rte_pct,
    rec.dod_pct,
    rec.non_summer_cycles,
    rec.dr_enabled,
    rec.dr_months,
    rec.dr_contract_kw,
    rec.dr_execution_tier,
    rec.first_year_tou_ntd,
    rec.first_year_dr_ntd,
    rec.first_year_total_ntd,
    rec.ten_year_total_ntd,
    rec.capex_unit_price,
    rec.include_moea_subsidy,
    rec.payback_years,
    rec.share_query,
    rec.input_json,
    rec.gsheet_synced,
    rec.gsheet_sync_error
  );
}

function validateAndBuildRecord(payload, nowDate) {
  const companyName = typeof payload.company_name === 'string' ? payload.company_name.trim() : '';
  if (!companyName) {
    return { ok: false, error: '請填寫「公司行號」' };
  }
  if (companyName.length > 120) {
    return { ok: false, error: '「公司行號」不可超過 120 字元' };
  }

  const salesRep = typeof payload.sales_rep === 'string' ? payload.sales_rep.trim().slice(0, 80) : '';
  const notes = typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 1000) : '';

  const contractCapacityKw = parseFiniteNumber(payload.contract_capacity_kw);
  if (contractCapacityKw === null || contractCapacityKw < 0 || contractCapacityKw > 500000) {
    return { ok: false, error: '「契約容量 (kW)」數值無效（須介於 0 至 500,000）' };
  }

  const voltageType = typeof payload.voltage_type === 'string' ? payload.voltage_type.trim() : '';
  if (!ALLOWED_VOLTAGE_TYPES.has(voltageType)) {
    return { ok: false, error: '「用電形式」須為 high_voltage 或 extra_high_voltage' };
  }

  const shiftPattern = typeof payload.shift_pattern === 'string' ? payload.shift_pattern.trim() : '';
  if (!ALLOWED_SHIFT_PATTERNS.has(shiftPattern)) {
    return { ok: false, error: '「工作型態」須為 two_shift 或 three_shift' };
  }

  const suggestedCapacityKwh = parseFiniteNumber(payload.suggested_capacity_kwh);
  if (suggestedCapacityKwh === null || suggestedCapacityKwh < 0) {
    return { ok: false, error: '「建議建置容量 (kWh)」數值無效' };
  }

  const effectiveCapacityKwh = parseFiniteNumber(payload.effective_capacity_kwh);
  if (effectiveCapacityKwh === null || effectiveCapacityKwh < 0) {
    return { ok: false, error: '「實際採計容量 (kWh)」數值無效' };
  }

  const capacityMode = typeof payload.capacity_mode === 'string' ? payload.capacity_mode.trim() : '';
  if (!ALLOWED_CAPACITY_MODES.has(capacityMode)) {
    return { ok: false, error: '「計算口徑」格式無效' };
  }

  const calendarYear = parseFiniteNumber(payload.calendar_year);
  if (calendarYear === null || !Number.isInteger(calendarYear) || !ALLOWED_CALENDAR_YEARS.has(calendarYear)) {
    return { ok: false, error: '「日曆年度」須為 2026 或 2027' };
  }

  const rtePct = parseFiniteNumber(payload.rte_pct);
  if (rtePct === null || rtePct < 50 || rtePct > 100) {
    return { ok: false, error: '「往返效率 RTE (%)」數值須介於 50 至 100' };
  }

  const dodPct = parseFiniteNumber(payload.dod_pct);
  if (dodPct === null || dodPct < 50 || dodPct > 100) {
    return { ok: false, error: '「放電深度 DoD (%)」數值須介於 50 至 100' };
  }

  const nonSummerCycles = parseFiniteNumber(payload.non_summer_cycles);
  if (nonSummerCycles === null || nonSummerCycles < 0 || nonSummerCycles > 4) {
    return { ok: false, error: '「非夏月每日循環」數值無效' };
  }

  const drEnabled = toDbFlag(payload.dr_enabled);
  const drMonths = normalizeDrMonths(payload.dr_months);

  const drContractKw = parseFiniteNumber(payload.dr_contract_kw);
  if (drContractKw === null || drContractKw < 0) {
    return { ok: false, error: '「約定抑低契約 (kW)」數值無效' };
  }

  const drExecutionTier =
    typeof payload.dr_execution_tier === 'string'
      ? payload.dr_execution_tier.trim().slice(0, 40)
      : drEnabled
        ? 'golden_95'
        : 'disabled';

  const firstYearTouNtd = parseFiniteNumber(payload.first_year_tou_ntd);
  const firstYearDrNtd = parseFiniteNumber(payload.first_year_dr_ntd);
  const firstYearTotalNtd = parseFiniteNumber(payload.first_year_total_ntd);
  const tenYearTotalNtd = parseFiniteNumber(payload.ten_year_total_ntd);

  if (
    firstYearTouNtd === null ||
    firstYearDrNtd === null ||
    firstYearDrNtd < 0 ||
    firstYearTotalNtd === null ||
    tenYearTotalNtd === null
  ) {
    return { ok: false, error: '試算金額欄位數值無效' };
  }

  const capexUnitPrice = parseNullableNumber(payload.capex_unit_price);
  if (capexUnitPrice !== null && capexUnitPrice <= 0) {
    return { ok: false, error: '「業務報價單價」若填寫須為大於 0 的數值' };
  }

  const includeMoeaSubsidy = capexUnitPrice !== null ? toDbFlag(payload.include_moea_subsidy) : 0;

  const paybackYears = parseNullableNumber(payload.payback_years);
  if (paybackYears !== null && paybackYears < 0) {
    return { ok: false, error: '「預估回本年限」不可為負數' };
  }

  const shareQuery =
    typeof payload.share_query === 'string' ? payload.share_query.trim().slice(0, 1000) : '';

  let inputJson = '';
  if (typeof payload.input_json === 'string') {
    const trimmedJson = payload.input_json.trim();
    if (!trimmedJson) {
      return { ok: false, error: '缺少 input_json 試算參數快照' };
    }
    try {
      JSON.parse(trimmedJson);
    } catch {
      return { ok: false, error: 'input_json 必須為合法 JSON 字串' };
    }
    inputJson = trimmedJson;
  } else if (payload.input_json && typeof payload.input_json === 'object') {
    inputJson = JSON.stringify(payload.input_json);
  } else {
    return { ok: false, error: '缺少 input_json 試算參數快照' };
  }

  if (inputJson.length > 16000) {
    return { ok: false, error: 'input_json 長度超過上限' };
  }

  const record = {
    id: generateCaseId(nowDate),
    created_at: nowDate.toISOString(),
    sales_rep: salesRep,
    notes,
    company_name: companyName,
    contract_capacity_kw: contractCapacityKw,
    voltage_type: voltageType,
    shift_pattern: shiftPattern,
    suggested_capacity_kwh: suggestedCapacityKwh,
    effective_capacity_kwh: effectiveCapacityKwh,
    capacity_mode: capacityMode,
    calendar_year: calendarYear,
    rte_pct: rtePct,
    dod_pct: dodPct,
    non_summer_cycles: nonSummerCycles,
    dr_enabled: drEnabled,
    dr_months: drMonths,
    dr_contract_kw: drContractKw,
    dr_execution_tier: drExecutionTier || 'disabled',
    first_year_tou_ntd: firstYearTouNtd,
    first_year_dr_ntd: firstYearDrNtd,
    first_year_total_ntd: firstYearTotalNtd,
    ten_year_total_ntd: tenYearTotalNtd,
    capex_unit_price: capexUnitPrice,
    include_moea_subsidy: includeMoeaSubsidy,
    payback_years: paybackYears,
    share_query: shareQuery,
    input_json: inputJson,
    gsheet_synced: 0,
    gsheet_sync_error: '',
  };

  return { ok: true, record };
}

/**
 * Normalizes a record returned from Google Sheet Apps Script (`action: 'list'`)
 * into the exact 30-column D1 `evaluation_records` shape.
 */
function normalizeRemoteRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : String(raw.id || '').trim();
  const companyName = typeof raw.company_name === 'string' ? raw.company_name.trim() : '';
  if (!id || !companyName) return null;

  const voltageType =
    raw.voltage_type === 'extra_high_voltage' || String(raw.voltage_type || '').includes('特高壓')
      ? 'extra_high_voltage'
      : 'high_voltage';
  const shiftPattern =
    raw.shift_pattern === 'three_shift' || String(raw.shift_pattern || '').includes('三班')
      ? 'three_shift'
      : 'two_shift';
  const capacityMode = ALLOWED_CAPACITY_MODES.has(raw.capacity_mode)
    ? raw.capacity_mode
    : String(raw.capacity_mode || '').includes('速算')
      ? 'sales_quick'
      : 'strict_engineering';

  const calendarYearNum = parseFiniteNumber(raw.calendar_year);
  const calendarYear = calendarYearNum === 2027 ? 2027 : 2026;
  const contractCapacityKw = Math.max(0, parseFiniteNumber(raw.contract_capacity_kw) ?? 0);
  const suggestedCapacityKwh = Math.max(
    0,
    parseFiniteNumber(raw.suggested_capacity_kwh) ?? Number((contractCapacityKw * 2.88).toFixed(2))
  );
  const effectiveCapacityKwh = Math.max(
    0,
    parseFiniteNumber(raw.effective_capacity_kwh) ?? suggestedCapacityKwh
  );
  const rtePct = parseFiniteNumber(raw.rte_pct) ?? 85;
  const dodPct = parseFiniteNumber(raw.dod_pct) ?? 90;
  const nonSummerCycles = parseFiniteNumber(raw.non_summer_cycles) === 1.75 ? 1.75 : 1.0;
  const drEnabled = toDbFlag(raw.dr_enabled);
  const drMonths = normalizeDrMonths(raw.dr_months);
  const drContractKw = Math.max(0, parseFiniteNumber(raw.dr_contract_kw) ?? 0);
  const drExecutionTier =
    typeof raw.dr_execution_tier === 'string' && raw.dr_execution_tier.trim()
      ? raw.dr_execution_tier.trim().slice(0, 40)
      : drEnabled
        ? 'golden_95'
        : 'disabled';
  const firstYearTouNtd = parseFiniteNumber(raw.first_year_tou_ntd) ?? 0;
  const firstYearDrNtd = Math.max(0, parseFiniteNumber(raw.first_year_dr_ntd) ?? 0);
  const firstYearTotalNtd = parseFiniteNumber(raw.first_year_total_ntd) ?? firstYearTouNtd + firstYearDrNtd;
  const tenYearTotalNtd = parseFiniteNumber(raw.ten_year_total_ntd) ?? 0;
  const capexUnitPrice = parseNullableNumber(raw.capex_unit_price);
  const includeMoeaSubsidy = capexUnitPrice !== null ? toDbFlag(raw.include_moea_subsidy) : 0;
  const paybackYears = parseNullableNumber(raw.payback_years);

  let shareQuery = typeof raw.share_query === 'string' ? raw.share_query.trim() : '';
  if (!shareQuery && typeof raw.share_url === 'string' && raw.share_url.includes('?')) {
    shareQuery = raw.share_url.split('?')[1] || '';
  }

  let inputJson = '';
  if (typeof raw.input_json === 'string' && raw.input_json.trim()) {
    try {
      JSON.parse(raw.input_json);
      inputJson = raw.input_json.trim();
    } catch {
      inputJson = '';
    }
  } else if (raw.input_json && typeof raw.input_json === 'object') {
    inputJson = JSON.stringify(raw.input_json);
  }

  if (!inputJson) {
    const useManual = Math.abs(effectiveCapacityKwh - suggestedCapacityKwh) > 0.01;
    inputJson = JSON.stringify({
      companyName,
      contractCapacityKw,
      voltageType,
      shiftType: shiftPattern,
      useManualCapacity: useManual,
      manualCapacityKwh: useManual ? effectiveCapacityKwh : null,
      methodology: capacityMode === 'sales_quick' ? 'sales_quick' : 'strict_engineering',
      dodPct,
      rtePct,
      calendarYear,
      nonSummerCyclesPerDay: nonSummerCycles,
      annualDegradationPct: shiftPattern === 'three_shift' ? 2.5 : 2.0,
      drEnabled: Boolean(drEnabled),
      drSelectedMonths: drMonths
        ? drMonths.split(',').map((n) => Number(n)).filter((n) => Number.isInteger(n))
        : [],
      drScenario:
        drExecutionTier === 'steady_80' || drExecutionTier === 'reduced_60'
          ? drExecutionTier
          : 'golden_95',
      customDrContractKw: null,
      capexUnitPricePerKwh: capexUnitPrice,
      includeMoeaSubsidy: Boolean(includeMoeaSubsidy),
    });
  }

  return {
    id: id.slice(0, 80),
    created_at:
      typeof raw.created_at === 'string' && raw.created_at.trim()
        ? raw.created_at.trim()
        : new Date().toISOString(),
    sales_rep: typeof raw.sales_rep === 'string' ? raw.sales_rep.trim().slice(0, 80) : '',
    notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 1000) : '',
    company_name: companyName.slice(0, 120),
    contract_capacity_kw: contractCapacityKw,
    voltage_type: voltageType,
    shift_pattern: shiftPattern,
    suggested_capacity_kwh: suggestedCapacityKwh,
    effective_capacity_kwh: effectiveCapacityKwh,
    capacity_mode: capacityMode,
    calendar_year: calendarYear,
    rte_pct: rtePct,
    dod_pct: dodPct,
    non_summer_cycles: nonSummerCycles,
    dr_enabled: drEnabled,
    dr_months: drMonths,
    dr_contract_kw: drContractKw,
    dr_execution_tier: drExecutionTier,
    first_year_tou_ntd: firstYearTouNtd,
    first_year_dr_ntd: firstYearDrNtd,
    first_year_total_ntd: firstYearTotalNtd,
    ten_year_total_ntd: tenYearTotalNtd,
    capex_unit_price: capexUnitPrice,
    include_moea_subsidy: includeMoeaSubsidy,
    payback_years: paybackYears,
    share_query: shareQuery.slice(0, 1000),
    input_json: inputJson.slice(0, 16000),
    gsheet_synced: 1,
    gsheet_sync_error: '',
  };
}

async function readGsheetSettings(db, env) {
  const { results } = await db
    .prepare('SELECT key, value, updated_at FROM app_settings WHERE key IN (?, ?, ?)')
    .bind(SETTING_KEYS.gsheetUrl, SETTING_KEYS.webhookUrl, SETTING_KEYS.webhookSecret)
    .all();

  const map = new Map();
  let latestUpdatedAt = '';
  for (const row of results || []) {
    map.set(row.key, row.value);
    if (row.updated_at && row.updated_at > latestUpdatedAt) {
      latestUpdatedAt = row.updated_at;
    }
  }

  const dbGsheetUrl = (map.get(SETTING_KEYS.gsheetUrl) || '').trim();
  const dbWebhookUrl = (map.get(SETTING_KEYS.webhookUrl) || '').trim();
  const dbSecret = (map.get(SETTING_KEYS.webhookSecret) || '').trim();

  const envGsheetUrl = typeof env?.GSHEET_URL === 'string' ? env.GSHEET_URL.trim() : '';
  const envWebhookUrl = typeof env?.GSHEET_WEBHOOK_URL === 'string' ? env.GSHEET_WEBHOOK_URL.trim() : '';
  const envSecret = typeof env?.GSHEET_WEBHOOK_SECRET === 'string' ? env.GSHEET_WEBHOOK_SECRET.trim() : '';

  const gsheetUrl = dbGsheetUrl || envGsheetUrl || DEFAULT_GSHEET_URL;
  const webhookUrl = dbWebhookUrl || envWebhookUrl;
  const secret = dbWebhookUrl ? dbSecret : dbSecret || envSecret;

  return {
    gsheetUrl,
    defaultGsheetUrl: DEFAULT_GSHEET_URL,
    webhookUrl,
    secret,
    hasSecret: Boolean(secret),
    updatedAt: latestUpdatedAt,
    primarySource: webhookUrl ? 'google_sheet' : 'd1_pending_gsheet',
  };
}

async function callAppsScriptWebhook(webhookUrl, payload) {
  const urlCheck = validateAppsScriptWebhookUrl(webhookUrl);
  if (!urlCheck.valid || !urlCheck.value) {
    return {
      ok: false,
      error: urlCheck.error || 'Apps Script Web App 網址無效',
    };
  }

  try {
    const response = await fetch(urlCheck.value, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });

    const bodyRead = await readBoundedText(response.body, MAX_WEBHOOK_RESPONSE_BYTES);
    const rawText = bodyRead.ok ? bodyRead.text.trim() : '';

    if (!response.ok) {
      return {
        ok: false,
        error: `Apps Script 回傳 HTTP ${response.status}${rawText ? `：${rawText.slice(0, 120)}` : ''}`,
      };
    }

    let parsed = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      return {
        ok: false,
        error: 'Apps Script 回傳非 JSON 格式（請確認 Web App 部署權限已設為「所有人」）',
      };
    }

    if (!parsed || typeof parsed !== 'object' || parsed.ok !== true) {
      const errMsg =
        parsed && typeof parsed.error === 'string' && parsed.error.trim()
          ? parsed.error.trim().slice(0, 240)
          : 'Apps Script 回報操作失敗';
      return { ok: false, error: errMsg };
    }

    return { ok: true, data: parsed };
  } catch (err) {
    const errName = err instanceof Error ? err.name : '';
    if (errName === 'TimeoutError' || errName === 'AbortError') {
      return { ok: false, error: '連線至 Google Apps Script 逾時（超過 10 秒）' };
    }
    return {
      ok: false,
      error: `連線至 Google Apps Script 失敗：${err instanceof Error ? err.message.slice(0, 180) : '未知錯誤'}`,
    };
  }
}

function formatVoltageLabel(v) {
  return v === 'extra_high_voltage' ? '特高壓三段' : '高壓三段';
}

function formatShiftLabel(s) {
  return s === 'three_shift' ? '三班制' : '兩班制';
}

function formatCapacityModeLabel(m) {
  if (m === 'sales_quick') return '業務速算口徑';
  if (m === 'strict_engineering') return '嚴謹工程口徑';
  if (m === 'manual') return '手動覆寫';
  if (m === 'formula') return '公式自動';
  return String(m || '');
}

function formatDrTierLabel(tier, enabled) {
  if (!enabled || tier === 'disabled') return '停用';
  if (tier === 'golden_95') return '黃金策略 (≥95%, 120%)';
  if (tier === 'steady_80') return '穩健保守 (80-94.9%, 100%)';
  if (tier === 'reduced_60') return '折減保守 (60-79.9%, 80%)';
  return String(tier || '');
}

function formatTaipeiTime(isoStr) {
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr || '');
    const taipeiMs = d.getTime() + 8 * 60 * 60 * 1000;
    const t = new Date(taipeiMs);
    const yyyy = t.getUTCFullYear();
    const mm = String(t.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(t.getUTCDate()).padStart(2, '0');
    const hh = String(t.getUTCHours()).padStart(2, '0');
    const mi = String(t.getUTCMinutes()).padStart(2, '0');
    const ss = String(t.getUTCSeconds()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
  } catch {
    return String(isoStr || '');
  }
}

function escapeCsvCell(value, isNumeric = false) {
  if (value === null || value === undefined) return '';
  if (isNumeric) {
    const n = Number(value);
    return Number.isFinite(n) ? String(n) : '';
  }

  let str = String(value);
  // Prevent CSV formula injection (Excel / Google Sheets DDE & formula triggers)
  if (/^[\t\r ]*[=+\-@]|^[\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function recordToCsvRow(rec, origin) {
  const drEnabled = Boolean(rec.dr_enabled);
  const cells = [
    escapeCsvCell(rec.id, false),
    escapeCsvCell(formatTaipeiTime(rec.created_at), false),
    escapeCsvCell(rec.sales_rep, false),
    escapeCsvCell(rec.notes, false),
    escapeCsvCell(rec.company_name, false),
    escapeCsvCell(rec.contract_capacity_kw, true),
    escapeCsvCell(formatVoltageLabel(rec.voltage_type), false),
    escapeCsvCell(formatShiftLabel(rec.shift_pattern), false),
    escapeCsvCell(rec.suggested_capacity_kwh, true),
    escapeCsvCell(rec.effective_capacity_kwh, true),
    escapeCsvCell(formatCapacityModeLabel(rec.capacity_mode), false),
    escapeCsvCell(rec.calendar_year, true),
    escapeCsvCell(rec.rte_pct, true),
    escapeCsvCell(rec.dod_pct, true),
    escapeCsvCell(rec.non_summer_cycles, true),
    escapeCsvCell(drEnabled ? '啟用' : '停用', false),
    escapeCsvCell(drEnabled ? rec.dr_months : '', false),
    escapeCsvCell(drEnabled ? rec.dr_contract_kw : 0, true),
    escapeCsvCell(formatDrTierLabel(rec.dr_execution_tier, drEnabled), false),
    escapeCsvCell(Math.round(Number(rec.first_year_tou_ntd || 0)), true),
    escapeCsvCell(Math.round(Number(rec.first_year_dr_ntd || 0)), true),
    escapeCsvCell(Math.round(Number(rec.first_year_total_ntd || 0)), true),
    escapeCsvCell(Math.round(Number(rec.ten_year_total_ntd || 0)), true),
    escapeCsvCell(rec.capex_unit_price, true),
    escapeCsvCell(rec.include_moea_subsidy ? '是' : '否', false),
    escapeCsvCell(
      rec.payback_years !== null && rec.payback_years !== undefined
        ? Number(Number(rec.payback_years).toFixed(1))
        : null,
      true
    ),
    escapeCsvCell(buildShareUrl(rec.share_query, origin), false),
  ];
  return cells.join(',');
}

async function queryD1Records(db, q, limit) {
  const totalRow = await db.prepare('SELECT COUNT(*) AS count FROM evaluation_records').first();
  const total = Number(totalRow?.count || 0);

  let recordsResult;
  if (q) {
    const pattern = `%${escapeLikePattern(q)}%`;
    recordsResult = await db
      .prepare(
        `SELECT * FROM evaluation_records
         WHERE company_name LIKE ? ESCAPE '\\'
            OR sales_rep LIKE ? ESCAPE '\\'
            OR notes LIKE ? ESCAPE '\\'
            OR id LIKE ? ESCAPE '\\'
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .bind(pattern, pattern, pattern, pattern, limit)
      .all();
  } else {
    recordsResult = await db
      .prepare('SELECT * FROM evaluation_records ORDER BY created_at DESC LIMIT ?')
      .bind(limit)
      .all();
  }

  return {
    records: recordsResult.results || [],
    total,
  };
}

async function syncRemoteRecordsIntoD1Cache(db, normalizedRecords, isFullUnfilteredList) {
  const statements = normalizedRecords.map((rec) => bindRecordStatement(db, rec));

  if (isFullUnfilteredList) {
    const existing = await db
      .prepare('SELECT id FROM evaluation_records WHERE gsheet_synced = 1')
      .all();
    const remoteIds = new Set(normalizedRecords.map((r) => r.id));
    for (const row of existing.results || []) {
      if (!remoteIds.has(row.id)) {
        statements.push(db.prepare('DELETE FROM evaluation_records WHERE id = ?').bind(row.id));
      }
    }
  }

  if (statements.length > 0) {
    for (let i = 0; i < statements.length; i += SYNC_BATCH_SIZE) {
      await db.batch(statements.slice(i, i + SYNC_BATCH_SIZE));
    }
  }
}

async function handleHealth(env) {
  await ensureSchema(env.DB);
  const countRow = await env.DB.prepare('SELECT COUNT(*) AS count FROM evaluation_records').first();
  const settings = await readGsheetSettings(env.DB, env);
  const recordCount = Number(countRow?.count || 0);

  return jsonResponse({
    ok: true,
    database: 'd1',
    primarySource: settings.primarySource,
    recordCount,
    gsheetConfigured: Boolean(settings.webhookUrl),
    gsheetUrl: settings.gsheetUrl,
    defaultGsheetUrl: settings.defaultGsheetUrl,
  });
}

async function handleListRecords(url, env) {
  await ensureSchema(env.DB);
  const q = (url.searchParams.get('q') || '').trim();
  const rawLimit = Number(url.searchParams.get('limit') || '100');
  const limit = Number.isFinite(rawLimit) ? Math.min(500, Math.max(1, Math.trunc(rawLimit))) : 100;

  const settings = await readGsheetSettings(env.DB, env);

  if (settings.webhookUrl) {
    const remoteRes = await callAppsScriptWebhook(settings.webhookUrl, {
      action: 'list',
      token: settings.secret,
      q,
      limit,
    });

    if (remoteRes.ok && Array.isArray(remoteRes.data?.records)) {
      const normalized = remoteRes.data.records
        .map((item) => normalizeRemoteRecord(item))
        .filter(Boolean);
      const remoteTotal = Number(remoteRes.data?.total ?? normalized.length);
      const isFullUnfilteredList = q === '' && normalized.length >= remoteTotal;

      try {
        await syncRemoteRecordsIntoD1Cache(env.DB, normalized, isFullUnfilteredList);
      } catch (cacheErr) {
        logError('d1_cache_sync_failed', {
          error: cacheErr instanceof Error ? cacheErr.message : 'Unknown cache error',
        });
      }

      // Include any local unsynced fallback records (gsheet_synced = 0) not yet present in Google Sheet
      const remoteIds = new Set(normalized.map((r) => r.id));
      const pendingLocal = await env.DB.prepare(
        'SELECT * FROM evaluation_records WHERE gsheet_synced = 0 ORDER BY created_at DESC'
      ).all();
      const qLower = q.toLowerCase();
      const localPendingMatches = (pendingLocal.results || []).filter((r) => {
        if (remoteIds.has(r.id)) return false;
        if (!qLower) return true;
        return (
          String(r.company_name || '').toLowerCase().includes(qLower) ||
          String(r.sales_rep || '').toLowerCase().includes(qLower) ||
          String(r.notes || '').toLowerCase().includes(qLower) ||
          String(r.id || '').toLowerCase().includes(qLower)
        );
      });

      const merged = [...localPendingMatches, ...normalized].sort((a, b) =>
        String(b.created_at || '').localeCompare(String(a.created_at || ''))
      );
      const totalUnsynced = (pendingLocal.results || []).filter((r) => !remoteIds.has(r.id)).length;

      return jsonResponse({
        ok: true,
        records: merged.slice(0, limit),
        total: remoteTotal + totalUnsynced,
        source: 'google_sheet',
        primarySource: 'google_sheet',
        warning: '',
      });
    }

    const fallbackReason = remoteRes.ok
      ? 'Google Sheet 回傳格式異常，已切換至 D1 邊緣快取'
      : remoteRes.error;
    logError('gsheet_list_fallback_to_d1', { error: fallbackReason });

    const d1Data = await queryD1Records(env.DB, q, limit);
    return jsonResponse({
      ok: true,
      records: d1Data.records,
      total: d1Data.total,
      source: 'd1_fallback',
      primarySource: 'google_sheet',
      warning: fallbackReason,
    });
  }

  const d1Data = await queryD1Records(env.DB, q, limit);
  return jsonResponse({
    ok: true,
    records: d1Data.records,
    total: d1Data.total,
    source: 'd1_pending_gsheet',
    primarySource: 'd1_pending_gsheet',
    warning: '',
  });
}

async function handleCreateRecord(request, url, env) {
  await ensureSchema(env.DB);
  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) {
    return jsonResponse({ ok: false, error: parsedBody.error }, parsedBody.status);
  }

  const built = validateAndBuildRecord(parsedBody.data, new Date());
  if (!built.ok) {
    return jsonResponse({ ok: false, error: built.error }, 400);
  }

  const rec = built.record;
  const shareUrl = buildShareUrl(rec.share_query, url.origin);
  const settings = await readGsheetSettings(env.DB, env);
  const gsheetSync = { attempted: false, synced: false, error: '' };
  let writeSource = 'd1_pending_gsheet';

  // Primary write to Google Sheet first when webhook is configured
  if (settings.webhookUrl) {
    gsheetSync.attempted = true;
    const syncResult = await callAppsScriptWebhook(settings.webhookUrl, {
      action: 'append',
      token: settings.secret,
      record: rec,
      shareUrl,
    });

    if (syncResult.ok) {
      rec.gsheet_synced = 1;
      rec.gsheet_sync_error = '';
      gsheetSync.synced = true;
      writeSource = 'google_sheet';
    } else {
      rec.gsheet_synced = 0;
      rec.gsheet_sync_error = syncResult.error.slice(0, 300);
      gsheetSync.error = rec.gsheet_sync_error;
      writeSource = 'd1_fallback';
      logError('gsheet_append_failed', { recordId: rec.id, error: rec.gsheet_sync_error });
    }
  }

  // Persist into Cloudflare D1 (edge cache + guaranteed durability)
  await bindRecordStatement(env.DB, rec).run();

  logInfo('record_created', {
    recordId: rec.id,
    contractCapacityKw: rec.contract_capacity_kw,
    source: writeSource,
    gsheetAttempted: gsheetSync.attempted,
    gsheetSynced: gsheetSync.synced,
  });

  return jsonResponse(
    {
      ok: true,
      record: rec,
      source: writeSource,
      primarySource: settings.primarySource,
      gsheetSync,
    },
    201
  );
}

async function handleDeleteRecord(recordId, env) {
  await ensureSchema(env.DB);
  const cleanId = recordId.trim();
  if (!cleanId || cleanId.length > 80) {
    return jsonResponse({ ok: false, error: '無效的案件編號' }, 400);
  }

  const settings = await readGsheetSettings(env.DB, env);
  let deletedFromSheet = false;

  if (settings.webhookUrl) {
    const remoteRes = await callAppsScriptWebhook(settings.webhookUrl, {
      action: 'delete',
      token: settings.secret,
      id: cleanId,
    });
    if (!remoteRes.ok) {
      logError('gsheet_delete_failed', { recordId: cleanId, error: remoteRes.error });
      return jsonResponse(
        { ok: false, error: `無法自 Google Sheet 刪除案件：${remoteRes.error}` },
        502
      );
    }
    deletedFromSheet = Boolean(remoteRes.data?.deleted);
  }

  const res = await env.DB.prepare('DELETE FROM evaluation_records WHERE id = ?')
    .bind(cleanId)
    .run();

  const changes = Number(res?.meta?.changes ?? 0);
  if (changes === 0 && !deletedFromSheet) {
    return jsonResponse({ ok: false, error: '找不到指定的案件紀錄' }, 404);
  }

  logInfo('record_deleted', {
    recordId: cleanId,
    deletedFromSheet,
    deletedFromD1: changes > 0,
  });
  return jsonResponse({
    ok: true,
    deletedId: cleanId,
    source: settings.webhookUrl ? 'google_sheet' : 'd1_pending_gsheet',
  });
}

async function handleExportCsv(url, env) {
  await ensureSchema(env.DB);
  const settings = await readGsheetSettings(env.DB, env);
  let records = [];

  if (settings.webhookUrl) {
    const remoteRes = await callAppsScriptWebhook(settings.webhookUrl, {
      action: 'list',
      token: settings.secret,
      q: '',
      limit: 5000,
    });
    if (remoteRes.ok && Array.isArray(remoteRes.data?.records)) {
      const normalized = remoteRes.data.records
        .map((item) => normalizeRemoteRecord(item))
        .filter(Boolean);
      const remoteIds = new Set(normalized.map((r) => r.id));
      const pendingLocal = await env.DB.prepare(
        'SELECT * FROM evaluation_records WHERE gsheet_synced = 0 ORDER BY created_at DESC'
      ).all();
      const unsyncedOnly = (pendingLocal.results || []).filter((r) => !remoteIds.has(r.id));
      records = [...unsyncedOnly, ...normalized].sort((a, b) =>
        String(b.created_at || '').localeCompare(String(a.created_at || ''))
      );
    } else {
      const { results } = await env.DB.prepare(
        'SELECT * FROM evaluation_records ORDER BY created_at DESC'
      ).all();
      records = results || [];
    }
  } else {
    const { results } = await env.DB.prepare(
      'SELECT * FROM evaluation_records ORDER BY created_at DESC'
    ).all();
    records = results || [];
  }

  const lines = [CSV_HEADERS.map((h) => escapeCsvCell(h, false)).join(',')];
  for (const rec of records) {
    lines.push(recordToCsvRow(rec, url.origin));
  }

  const csvContent = `\uFEFF${lines.join('\r\n')}\r\n`;
  logInfo('records_csv_exported', { rowCount: records.length });

  return new Response(csvContent, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="systexess-records.csv"',
      'Cache-Control': 'no-store',
    },
  });
}

async function handleGetGsheetSettings(env) {
  await ensureSchema(env.DB);
  const settings = await readGsheetSettings(env.DB, env);
  return jsonResponse({
    ok: true,
    gsheetUrl: settings.gsheetUrl,
    defaultGsheetUrl: settings.defaultGsheetUrl,
    webhookUrl: settings.webhookUrl,
    hasSecret: settings.hasSecret,
    updatedAt: settings.updatedAt,
    primarySource: settings.primarySource,
  });
}

async function handlePutGsheetSettings(request, env) {
  await ensureSchema(env.DB);
  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) {
    return jsonResponse({ ok: false, error: parsedBody.error }, parsedBody.status);
  }

  const body = parsedBody.data;
  const gsheetCheck = validateGoogleSheetUrl(body.gsheetUrl ?? '');
  if (!gsheetCheck.valid) {
    return jsonResponse({ ok: false, error: gsheetCheck.error }, 400);
  }

  const webhookCheck = validateAppsScriptWebhookUrl(body.webhookUrl ?? '');
  if (!webhookCheck.valid) {
    return jsonResponse({ ok: false, error: webhookCheck.error }, 400);
  }

  const keepExistingSecret = body.keepExistingSecret === true;
  const rawSecret = typeof body.webhookSecret === 'string' ? body.webhookSecret.trim() : '';
  if (rawSecret.length > 256) {
    return jsonResponse({ ok: false, error: '驗證密鑰不可超過 256 字元' }, 400);
  }

  const nowIso = new Date().toISOString();
  const upsertSql = `
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `.trim();

  const statements = [
    env.DB.prepare(upsertSql).bind(SETTING_KEYS.gsheetUrl, gsheetCheck.value, nowIso),
    env.DB.prepare(upsertSql).bind(SETTING_KEYS.webhookUrl, webhookCheck.value, nowIso),
  ];

  if (!keepExistingSecret) {
    statements.push(env.DB.prepare(upsertSql).bind(SETTING_KEYS.webhookSecret, rawSecret, nowIso));
  }

  await env.DB.batch(statements);
  const saved = await readGsheetSettings(env.DB, env);

  logInfo('gsheet_settings_updated', {
    hasGsheetUrl: Boolean(saved.gsheetUrl),
    hasWebhookUrl: Boolean(saved.webhookUrl),
    hasSecret: saved.hasSecret,
    keptExistingSecret: keepExistingSecret,
    primarySource: saved.primarySource,
  });

  return jsonResponse({
    ok: true,
    gsheetUrl: saved.gsheetUrl,
    defaultGsheetUrl: saved.defaultGsheetUrl,
    webhookUrl: saved.webhookUrl,
    hasSecret: saved.hasSecret,
    updatedAt: saved.updatedAt,
    primarySource: saved.primarySource,
  });
}

async function handleTestGsheetConnection(request, env) {
  await ensureSchema(env.DB);
  const parsedBody = await readJsonBody(request, { allowEmpty: true });
  if (!parsedBody.ok) {
    return jsonResponse({ ok: false, error: parsedBody.error }, parsedBody.status);
  }

  const body = parsedBody.data;
  const stored = await readGsheetSettings(env.DB, env);

  let targetWebhookUrl = stored.webhookUrl;
  if (typeof body.webhookUrl === 'string' && body.webhookUrl.trim() !== '') {
    const check = validateAppsScriptWebhookUrl(body.webhookUrl);
    if (!check.valid) {
      return jsonResponse({ ok: false, error: check.error }, 400);
    }
    targetWebhookUrl = check.value;
  }

  if (!targetWebhookUrl) {
    return jsonResponse({ ok: false, error: '尚未設定 Google Apps Script Web App 網址' }, 400);
  }

  const isSameAsStoredUrl = Boolean(stored.webhookUrl) && targetWebhookUrl === stored.webhookUrl;
  const providedSecret = typeof body.webhookSecret === 'string' ? body.webhookSecret.trim() : '';

  let targetToken = '';
  if (providedSecret !== '') {
    targetToken = providedSecret;
  } else if (isSameAsStoredUrl && (body.keepExistingSecret === true || body.webhookSecret === undefined)) {
    targetToken = stored.secret;
  } else if (!isSameAsStoredUrl && body.keepExistingSecret === true && stored.hasSecret) {
    return jsonResponse(
      {
        ok: false,
        error: '基於安全考量，測試與已儲存不同之 Apps Script 網址時不可沿用既有驗證密鑰，請重新輸入密鑰或清除後再測試',
      },
      400
    );
  }

  const testResult = await callAppsScriptWebhook(targetWebhookUrl, {
    action: 'ping',
    token: targetToken,
  });

  if (!testResult.ok) {
    logError('gsheet_test_failed', { error: testResult.error });
    return jsonResponse({ ok: false, error: testResult.error }, 502);
  }

  const info = testResult.data || {};
  logInfo('gsheet_test_succeeded', {
    spreadsheetName: info.spreadsheetName || '',
    sheetName: info.sheetName || '',
    rowCount: info.rowCount ?? 0,
  });

  return jsonResponse({
    ok: true,
    spreadsheetName: String(info.spreadsheetName || ''),
    sheetName: String(info.sheetName || '評估紀錄'),
    rowCount: Number(info.rowCount ?? 0),
    message: 'Google Sheet 連線測試成功',
  });
}

async function handleSyncAllToGsheet(request, url, env) {
  await ensureSchema(env.DB);
  const parsedBody = await readJsonBody(request, { allowEmpty: true });
  if (!parsedBody.ok) {
    return jsonResponse({ ok: false, error: parsedBody.error }, parsedBody.status);
  }

  const force = parsedBody.data.force === true;
  const settings = await readGsheetSettings(env.DB, env);

  if (!settings.webhookUrl) {
    return jsonResponse(
      { ok: false, syncedCount: 0, failedCount: 0, error: '尚未設定 Google Apps Script Web App 網址' },
      400
    );
  }

  const urlCheck = validateAppsScriptWebhookUrl(settings.webhookUrl);
  if (!urlCheck.valid) {
    return jsonResponse(
      { ok: false, syncedCount: 0, failedCount: 0, error: urlCheck.error },
      400
    );
  }

  const querySql = force
    ? 'SELECT * FROM evaluation_records ORDER BY created_at ASC'
    : 'SELECT * FROM evaluation_records WHERE gsheet_synced = 0 ORDER BY created_at ASC';

  const { results } = await env.DB.prepare(querySql).all();
  const pending = results || [];

  if (pending.length === 0) {
    return jsonResponse({
      ok: true,
      syncedCount: 0,
      failedCount: 0,
      error: '',
      message: '所有案件紀錄均已同步至 Google Sheet',
    });
  }

  let syncedCount = 0;
  let failedCount = 0;
  let lastError = '';

  for (let i = 0; i < pending.length; i += SYNC_BATCH_SIZE) {
    const chunk = pending.slice(i, i + SYNC_BATCH_SIZE);
    const enrichedChunk = chunk.map((rec) => ({
      ...rec,
      share_url: buildShareUrl(rec.share_query, url.origin),
    }));

    const res = await callAppsScriptWebhook(urlCheck.value, {
      action: 'batch_upsert',
      token: settings.secret,
      records: enrichedChunk,
      siteOrigin: url.origin,
    });

    if (res.ok) {
      const updates = chunk.map((r) =>
        env.DB.prepare(
          'UPDATE evaluation_records SET gsheet_synced = 1, gsheet_sync_error = ? WHERE id = ?'
        ).bind('', r.id)
      );
      await env.DB.batch(updates);
      syncedCount += chunk.length;
    } else {
      const errText = res.error.slice(0, 300);
      lastError = errText;
      const updates = chunk.map((r) =>
        env.DB.prepare(
          'UPDATE evaluation_records SET gsheet_synced = 0, gsheet_sync_error = ? WHERE id = ?'
        ).bind(errText, r.id)
      );
      await env.DB.batch(updates);
      failedCount += chunk.length;
      logError('gsheet_sync_batch_failed', { chunkSize: chunk.length, error: errText });
    }
  }

  logInfo('gsheet_sync_all_completed', { force, syncedCount, failedCount });
  return jsonResponse(
    {
      ok: failedCount === 0,
      syncedCount,
      failedCount,
      error: lastError,
    },
    failedCount === 0 ? 200 : 502
  );
}

export default {
  async fetch(request, env, _ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith('/api/')) {
      if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
        return env.ASSETS.fetch(request);
      }
      return new Response('Not Found', { status: 404 });
    }

    if (!env || !env.DB) {
      logError('missing_d1_binding', { path: pathname, method: request.method });
      return jsonResponse({ ok: false, error: '尚未綁定 Cloudflare D1 資料庫 (DB)' }, 503);
    }

    try {
      const method = request.method.toUpperCase();

      if (pathname === '/api/health') {
        if (method !== 'GET') return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
        return await handleHealth(env);
      }

      if (pathname === '/api/records') {
        if (method === 'GET') return await handleListRecords(url, env);
        if (method === 'POST') return await handleCreateRecord(request, url, env);
        return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
      }

      if (pathname === '/api/records/export.csv') {
        if (method !== 'GET') return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
        return await handleExportCsv(url, env);
      }

      if (pathname.startsWith('/api/records/')) {
        const rawId = pathname.slice('/api/records/'.length);
        if (rawId && !rawId.includes('/')) {
          if (method !== 'DELETE') {
            return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
          }
          let decodedId = '';
          try {
            decodedId = decodeURIComponent(rawId);
          } catch {
            return jsonResponse({ ok: false, error: '無效的案件編號編碼' }, 400);
          }
          return await handleDeleteRecord(decodedId, env);
        }
      }

      if (pathname === '/api/settings/gsheet') {
        if (method === 'GET') return await handleGetGsheetSettings(env);
        if (method === 'PUT') return await handlePutGsheetSettings(request, env);
        return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
      }

      if (pathname === '/api/settings/gsheet/test') {
        if (method !== 'POST') return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
        return await handleTestGsheetConnection(request, env);
      }

      if (pathname === '/api/settings/gsheet/sync-all') {
        if (method !== 'POST') return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
        return await handleSyncAllToGsheet(request, url, env);
      }

      return jsonResponse({ ok: false, error: '找不到指定的 API 路徑' }, 404);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      logError('unhandled_api_error', {
        path: pathname,
        method: request.method,
        error: message,
      });
      return jsonResponse({ ok: false, error: '伺服器內部錯誤，請稍後再試' }, 500);
    }
  },
};
