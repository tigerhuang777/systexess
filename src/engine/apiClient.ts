import {
  createDefaultInput,
  type CalculatorInput,
  type CalculatorResult,
} from './calculator.ts';
import {
  parseInputFromSearchParams,
  serializeInputToSearchParams,
} from './urlState.ts';

export type PrimaryDbSource = 'google_sheet' | 'd1_pending_gsheet';
export type RecordsReadSource = 'google_sheet' | 'd1_fallback' | 'd1_pending_gsheet';

export interface EvaluationRecord {
  id: string;
  created_at: string;
  sales_rep: string;
  notes: string;
  company_name: string;
  contract_capacity_kw: number;
  voltage_type: string;
  shift_pattern: string;
  suggested_capacity_kwh: number;
  effective_capacity_kwh: number;
  capacity_mode: string;
  calendar_year: number;
  rte_pct: number;
  dod_pct: number;
  non_summer_cycles: number;
  dr_enabled: number;
  dr_months: string;
  dr_contract_kw: number;
  dr_execution_tier: string;
  first_year_tou_ntd: number;
  first_year_dr_ntd: number;
  first_year_total_ntd: number;
  ten_year_total_ntd: number;
  capex_unit_price: number | null;
  include_moea_subsidy: number;
  payback_years: number | null;
  share_query: string;
  input_json: string;
  gsheet_synced: number;
  gsheet_sync_error: string;
}

export interface CreateRecordPayload {
  sales_rep: string;
  notes: string;
  company_name: string;
  contract_capacity_kw: number;
  voltage_type: string;
  shift_pattern: string;
  suggested_capacity_kwh: number;
  effective_capacity_kwh: number;
  capacity_mode: string;
  calendar_year: number;
  rte_pct: number;
  dod_pct: number;
  non_summer_cycles: number;
  dr_enabled: number;
  dr_months: string;
  dr_contract_kw: number;
  dr_execution_tier: string;
  first_year_tou_ntd: number;
  first_year_dr_ntd: number;
  first_year_total_ntd: number;
  ten_year_total_ntd: number;
  capex_unit_price: number | null;
  include_moea_subsidy: number;
  payback_years: number | null;
  share_query: string;
  input_json: string;
}

export interface HealthResponse {
  ok: boolean;
  database: string;
  primarySource?: PrimaryDbSource;
  recordCount: number;
  gsheetConfigured: boolean;
  gsheetUrl: string;
  defaultGsheetUrl?: string;
  error?: string;
}

export interface RecordsListResponse {
  ok: boolean;
  records: EvaluationRecord[];
  total: number;
  source?: RecordsReadSource;
  primarySource?: PrimaryDbSource;
  warning?: string;
  error?: string;
}

export interface CreateRecordResponse {
  ok: boolean;
  record?: EvaluationRecord;
  source?: RecordsReadSource;
  primarySource?: PrimaryDbSource;
  gsheetSync?: {
    attempted: boolean;
    synced: boolean;
    error: string;
  };
  error?: string;
}

export interface DeleteRecordResponse {
  ok: boolean;
  deletedId?: string;
  error?: string;
}

export interface GsheetSettingsResponse {
  ok: boolean;
  gsheetUrl: string;
  defaultGsheetUrl?: string;
  webhookUrl: string;
  hasSecret: boolean;
  updatedAt: string;
  primarySource?: PrimaryDbSource;
  error?: string;
}

export interface GsheetTestResponse {
  ok: boolean;
  spreadsheetName?: string;
  sheetName?: string;
  rowCount?: number;
  message?: string;
  error?: string;
}

export interface GsheetSyncAllResponse {
  ok: boolean;
  syncedCount: number;
  failedCount: number;
  error?: string;
  message?: string;
}

export function isOfflineFileProtocol(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'file:';
}

export function validateGoogleSheetUrlClient(raw: string): { valid: boolean; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, error: '' };
  let parsed: URL;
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
      error: '網址必須以 https://docs.google.com/spreadsheets/ 開頭',
    };
  }
  return { valid: true, error: '' };
}

export function validateAppsScriptWebhookUrlClient(raw: string): { valid: boolean; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, error: '' };
  let parsed: URL;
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
      error: '網址必須以 https://script.google.com/macros/s/ 開頭',
    };
  }
  return { valid: true, error: '' };
}

export function buildCreateRecordPayload(
  input: CalculatorInput,
  result: CalculatorResult,
  salesRep: string,
  notes: string
): CreateRecordPayload {
  const cleanCompany = input.companyName.trim() || '未命名客戶案件';
  const normalizedInput: CalculatorInput = {
    ...input,
    companyName: cleanCompany,
  };
  const drActive = result.drEligibility.isActive;
  const paybackRaw = result.finance
    ? (result.finance.degradedPaybackYears ?? result.finance.simplePaybackYears)
    : null;
  const paybackRounded =
    paybackRaw !== null && Number.isFinite(paybackRaw)
      ? Number(paybackRaw.toFixed(2))
      : null;

  return {
    sales_rep: salesRep.trim(),
    notes: notes.trim(),
    company_name: cleanCompany,
    contract_capacity_kw: result.input.contractCapacityKw,
    voltage_type: result.input.voltageType,
    shift_pattern: result.input.shiftType,
    suggested_capacity_kwh: result.formulaCapacityKwh,
    effective_capacity_kwh: result.effectiveCapacityKwh,
    capacity_mode: result.input.methodology,
    calendar_year: result.input.calendarYear,
    rte_pct: result.input.rtePct,
    dod_pct: result.input.dodPct,
    non_summer_cycles: result.input.nonSummerCyclesPerDay,
    dr_enabled: drActive ? 1 : 0,
    dr_months: drActive ? result.input.drSelectedMonths.join(',') : '',
    dr_contract_kw: drActive ? result.drEligibility.appliedContractKw : 0,
    dr_execution_tier: drActive ? result.input.drScenario : 'disabled',
    first_year_tou_ntd: Math.round(result.year1.totalTouArbitrageNtd),
    first_year_dr_ntd: Math.round(result.year1.drAnnualDeductionNtd),
    first_year_total_ntd: Math.round(result.year1.totalAnnualSavingsNtd),
    ten_year_total_ntd: Math.round(result.tenYearTotals.totalSavingsNtd),
    capex_unit_price: result.input.capexUnitPricePerKwh,
    include_moea_subsidy:
      result.input.capexUnitPricePerKwh !== null && result.input.includeMoeaSubsidy ? 1 : 0,
    payback_years: paybackRounded,
    share_query: serializeInputToSearchParams(normalizedInput),
    input_json: JSON.stringify(normalizedInput),
  };
}

export function parseRecordToCalculatorInput(record: EvaluationRecord): CalculatorInput {
  const defaults = createDefaultInput();
  if (record.input_json) {
    try {
      const parsed = JSON.parse(record.input_json) as Partial<CalculatorInput>;
      if (parsed && typeof parsed === 'object') {
        const voltageType =
          parsed.voltageType === 'extra_high_voltage' || parsed.voltageType === 'high_voltage'
            ? parsed.voltageType
            : record.voltage_type === 'extra_high_voltage'
              ? 'extra_high_voltage'
              : 'high_voltage';
        const shiftType =
          parsed.shiftType === 'three_shift' || parsed.shiftType === 'two_shift'
            ? parsed.shiftType
            : record.shift_pattern === 'three_shift'
              ? 'three_shift'
              : 'two_shift';
        const methodology =
          parsed.methodology === 'sales_quick' || parsed.methodology === 'strict_engineering'
            ? parsed.methodology
            : record.capacity_mode === 'sales_quick'
              ? 'sales_quick'
              : 'strict_engineering';
        const calendarYear = parsed.calendarYear === 2027 || record.calendar_year === 2027 ? 2027 : 2026;
        const nonSummerCyclesPerDay: 1.0 | 1.75 =
          parsed.nonSummerCyclesPerDay === 1.75 || record.non_summer_cycles === 1.75 ? 1.75 : 1.0;

        return {
          ...defaults,
          ...parsed,
          companyName:
            typeof parsed.companyName === 'string' && parsed.companyName.trim()
              ? parsed.companyName
              : record.company_name,
          contractCapacityKw:
            typeof parsed.contractCapacityKw === 'number' && Number.isFinite(parsed.contractCapacityKw)
              ? parsed.contractCapacityKw
              : record.contract_capacity_kw,
          voltageType,
          shiftType,
          methodology,
          calendarYear,
          nonSummerCyclesPerDay,
          drSelectedMonths: Array.isArray(parsed.drSelectedMonths)
            ? parsed.drSelectedMonths.filter((m) => Number.isInteger(m) && m >= 5 && m <= 10)
            : record.dr_months
              ? record.dr_months
                  .split(',')
                  .map((x) => Number(x.trim()))
                  .filter((m) => Number.isInteger(m) && m >= 5 && m <= 10)
              : [],
        };
      }
    } catch {
      // Fall back to share_query below
    }
  }

  if (record.share_query) {
    return parseInputFromSearchParams(`?${record.share_query.replace(/^\?/, '')}`);
  }

  const useManual = Math.abs(record.effective_capacity_kwh - record.suggested_capacity_kwh) > 0.01;
  return {
    ...defaults,
    companyName: record.company_name,
    contractCapacityKw: record.contract_capacity_kw,
    voltageType: record.voltage_type === 'extra_high_voltage' ? 'extra_high_voltage' : 'high_voltage',
    shiftType: record.shift_pattern === 'three_shift' ? 'three_shift' : 'two_shift',
    useManualCapacity: useManual,
    manualCapacityKwh: useManual ? record.effective_capacity_kwh : null,
    methodology: record.capacity_mode === 'sales_quick' ? 'sales_quick' : 'strict_engineering',
    dodPct: record.dod_pct,
    rtePct: record.rte_pct,
    calendarYear: record.calendar_year === 2027 ? 2027 : 2026,
    nonSummerCyclesPerDay: record.non_summer_cycles === 1.75 ? 1.75 : 1.0,
    drEnabled: Boolean(record.dr_enabled),
    drSelectedMonths: record.dr_months
      ? record.dr_months
          .split(',')
          .map((x) => Number(x.trim()))
          .filter((m) => Number.isInteger(m) && m >= 5 && m <= 10)
      : [],
    drScenario:
      record.dr_execution_tier === 'steady_80' || record.dr_execution_tier === 'reduced_60'
        ? record.dr_execution_tier
        : 'golden_95',
    capexUnitPricePerKwh: record.capex_unit_price,
    includeMoeaSubsidy: Boolean(record.include_moea_subsidy),
  };
}

function escapeCsvCellClient(value: string | number | null | undefined, isNumeric = false): string {
  if (value === null || value === undefined) return '';
  if (isNumeric) {
    const n = Number(value);
    return Number.isFinite(n) ? String(n) : '';
  }
  let str = String(value);
  if (/^[\t\r ]*[=+\-@]|^[\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatTaipeiNow(): string {
  const now = new Date();
  const taipei = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const yyyy = taipei.getUTCFullYear();
  const mm = String(taipei.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(taipei.getUTCDate()).padStart(2, '0');
  const hh = String(taipei.getUTCHours()).padStart(2, '0');
  const mi = String(taipei.getUTCMinutes()).padStart(2, '0');
  const ss = String(taipei.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

/**
 * Generates a 27-column UTF-8 BOM CSV aligned with Google Sheet「評估紀錄」A1:AA1
 * for 100% offline single-file HTML export without any network calls.
 */
export function buildOfflineSingleRecordCsv(
  input: CalculatorInput,
  result: CalculatorResult,
  salesRep = '',
  notes = ''
): string {
  const payload = buildCreateRecordPayload(input, result, salesRep, notes);
  const headers = [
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

  const nowDate = new Date();
  const yyyymmdd = nowDate.toISOString().slice(0, 10).replace(/-/g, '');
  const offlineId = `ESS-${yyyymmdd}-OFFLINE`;
  const drEnabled = Boolean(payload.dr_enabled);
  const drTierLabel = !drEnabled
    ? '停用'
    : payload.dr_execution_tier === 'steady_80'
      ? '穩健保守 (80-94.9%, 100%)'
      : payload.dr_execution_tier === 'reduced_60'
        ? '折減保守 (60-79.9%, 80%)'
        : '黃金策略 (≥95%, 120%)';
  const shareUrl = `https://systexess.pages.dev/?${payload.share_query}`;

  const row = [
    escapeCsvCellClient(offlineId, false),
    escapeCsvCellClient(formatTaipeiNow(), false),
    escapeCsvCellClient(payload.sales_rep, false),
    escapeCsvCellClient(payload.notes, false),
    escapeCsvCellClient(payload.company_name, false),
    escapeCsvCellClient(payload.contract_capacity_kw, true),
    escapeCsvCellClient(payload.voltage_type === 'extra_high_voltage' ? '特高壓三段' : '高壓三段', false),
    escapeCsvCellClient(payload.shift_pattern === 'three_shift' ? '三班制' : '兩班制', false),
    escapeCsvCellClient(payload.suggested_capacity_kwh, true),
    escapeCsvCellClient(payload.effective_capacity_kwh, true),
    escapeCsvCellClient(payload.capacity_mode === 'sales_quick' ? '業務速算口徑' : '嚴謹工程口徑', false),
    escapeCsvCellClient(payload.calendar_year, true),
    escapeCsvCellClient(payload.rte_pct, true),
    escapeCsvCellClient(payload.dod_pct, true),
    escapeCsvCellClient(payload.non_summer_cycles, true),
    escapeCsvCellClient(drEnabled ? '啟用' : '停用', false),
    escapeCsvCellClient(payload.dr_months, false),
    escapeCsvCellClient(payload.dr_contract_kw, true),
    escapeCsvCellClient(drTierLabel, false),
    escapeCsvCellClient(payload.first_year_tou_ntd, true),
    escapeCsvCellClient(payload.first_year_dr_ntd, true),
    escapeCsvCellClient(payload.first_year_total_ntd, true),
    escapeCsvCellClient(payload.ten_year_total_ntd, true),
    escapeCsvCellClient(payload.capex_unit_price, true),
    escapeCsvCellClient(payload.include_moea_subsidy ? '是' : '否', false),
    escapeCsvCellClient(
      payload.payback_years !== null ? Number(payload.payback_years.toFixed(1)) : null,
      true
    ),
    escapeCsvCellClient(shareUrl, false),
  ];

  return `\uFEFF${headers.map((h) => escapeCsvCellClient(h, false)).join(',')}\r\n${row.join(',')}\r\n`;
}

export function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function safeJsonFetch<T>(
  url: string,
  init?: RequestInit
): Promise<{ reachable: boolean; status: number; data: T | null; error: string }> {
  if (isOfflineFileProtocol()) {
    return { reachable: false, status: 0, data: null, error: '目前為離線單檔模式' };
  }
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      ...init,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        reachable: false,
        status: res.status,
        data: null,
        error: '目前環境未啟用雲端 API 服務',
      };
    }
    const parsed = (await res.json()) as T;
    return { reachable: true, status: res.status, data: parsed, error: '' };
  } catch {
    return {
      reachable: false,
      status: 0,
      data: null,
      error: '無法連線至雲端資料庫 API',
    };
  }
}

export async function apiGetHealth(): Promise<{
  reachable: boolean;
  data: HealthResponse | null;
}> {
  const res = await safeJsonFetch<HealthResponse>('/api/health', { method: 'GET' });
  if (!res.reachable || !res.data || !res.data.ok) {
    return { reachable: false, data: null };
  }
  return { reachable: true, data: res.data };
}

export async function apiListRecords(q = '', limit = 100): Promise<{
  reachable: boolean;
  data: RecordsListResponse | null;
  error: string;
}> {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  params.set('limit', String(limit));
  const res = await safeJsonFetch<RecordsListResponse>(`/api/records?${params.toString()}`, {
    method: 'GET',
  });
  return {
    reachable: res.reachable,
    data: res.data,
    error: res.data?.error || res.error,
  };
}

export async function apiCreateRecord(payload: CreateRecordPayload): Promise<{
  reachable: boolean;
  data: CreateRecordResponse | null;
  error: string;
}> {
  const res = await safeJsonFetch<CreateRecordResponse>('/api/records', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return {
    reachable: res.reachable,
    data: res.data,
    error: res.data?.error || res.error,
  };
}

export async function apiDeleteRecord(id: string): Promise<{
  reachable: boolean;
  data: DeleteRecordResponse | null;
  error: string;
}> {
  const res = await safeJsonFetch<DeleteRecordResponse>(
    `/api/records/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  return {
    reachable: res.reachable,
    data: res.data,
    error: res.data?.error || res.error,
  };
}

export async function apiGetGsheetSettings(): Promise<{
  reachable: boolean;
  data: GsheetSettingsResponse | null;
  error: string;
}> {
  const res = await safeJsonFetch<GsheetSettingsResponse>('/api/settings/gsheet', {
    method: 'GET',
  });
  return {
    reachable: res.reachable,
    data: res.data,
    error: res.data?.error || res.error,
  };
}

export async function apiSaveGsheetSettings(body: {
  gsheetUrl: string;
  webhookUrl: string;
  webhookSecret?: string;
  keepExistingSecret: boolean;
}): Promise<{
  reachable: boolean;
  data: GsheetSettingsResponse | null;
  error: string;
}> {
  const res = await safeJsonFetch<GsheetSettingsResponse>('/api/settings/gsheet', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return {
    reachable: res.reachable,
    data: res.data,
    error: res.data?.error || res.error,
  };
}

export async function apiTestGsheetConnection(body: {
  webhookUrl?: string;
  webhookSecret?: string;
  keepExistingSecret?: boolean;
}): Promise<{
  reachable: boolean;
  data: GsheetTestResponse | null;
  error: string;
}> {
  const res = await safeJsonFetch<GsheetTestResponse>('/api/settings/gsheet/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return {
    reachable: res.reachable,
    data: res.data,
    error: res.data?.error || res.error,
  };
}

export async function apiSyncAllToGsheet(force = false): Promise<{
  reachable: boolean;
  data: GsheetSyncAllResponse | null;
  error: string;
}> {
  const res = await safeJsonFetch<GsheetSyncAllResponse>('/api/settings/gsheet/sync-all', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force }),
  });
  return {
    reachable: res.reachable,
    data: res.data,
    error: res.data?.error || res.error,
  };
}
