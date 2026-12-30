/**
 * 工商業儲能方案評估資料庫（SYSTEX ESS）— Google Apps Script 主資料庫橋接程式 (Code.gs)
 *
 * 【安裝與部署 3 步驟】
 * 1. 開啟正式 Google 試算表「工商業儲能方案評估資料庫（SYSTEX ESS）」，點選「擴充功能 → Apps Script」。
 * 2. 清空預設內容並完整貼上本檔案程式碼；若需啟用密鑰驗證，請於下方 SHARED_SECRET 填入自訂密鑰。
 * 3. 點擊右上角「部署 → 新增部署作業 → 類型選擇『網頁應用程式』」：
 *    - 執行身分：我
 *    - 誰可以存取：所有人
 *    部署後複製「網頁應用程式網址（https://script.google.com/macros/s/.../exec）」，
 *    貼回網站「案件資料庫 → Google Sheet 同步設定」儲存並測試連線即可啟用即時主資料庫模式！
 *
 * 【支援動作 (POST JSON)】
 * - ping        ：驗證連線、確保「評估紀錄」分頁與 27 欄標準表頭存在，回傳試算表與列數資訊
 * - list        ：即時讀取「評估紀錄」案件列表（最新在前，支援關鍵字 q 搜尋與筆數 limit）
 * - append      ：新增單筆案件（依案件編號 id 自動去重／覆寫），維持數字格式供統計總覽公式即時計算
 * - delete      ：依案件編號 id 刪除該筆列資料
 * - batch_upsert：批次將 Cloudflare D1 暫存案件補同步至試算表（依 id 去重）
 */

const SHEET_NAME = '評估紀錄';
const SHARED_SECRET = ''; // 選填：若填入密鑰，網站「驗證密鑰」須填寫相同文字
const DEFAULT_SITE_ORIGIN = 'https://systexess.pages.dev';
const DEFAULT_SPREADSHEET_URL =
  'https://docs.google.com/spreadsheets/d/1v3C1LAFLdEIQgaGuPO5Q2rEruuny88hPpEaV8HXYF1I/edit';

/**
 * 統一 27 欄標準標題（對應 A1:AA1，須與「統計總覽」公式及 Cloudflare Worker 100% 對齊）
 */
const HEADERS_27 = [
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

const INTERNAL_JSON_HEADER = 'input_json_internal'; // 隱藏欄 AB（第 28 欄），保存完整進階參數快照
const TOTAL_COLUMNS = HEADERS_27.length + 1;

function doGet() {
  return jsonOut_({
    ok: true,
    service: 'systexess-gsheet-primary-db',
    sheetName: SHEET_NAME,
    columns: HEADERS_27.length,
    message: '請透過 POST 傳送 JSON 請求（支援 ping / list / append / delete / batch_upsert）',
  });
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    if (SHARED_SECRET) {
      const token = payload && typeof payload.token === 'string' ? payload.token.trim() : '';
      if (token !== SHARED_SECRET) {
        return jsonOut_({ ok: false, error: '驗證密鑰不符（Unauthorized）' });
      }
    }

    const action = payload && typeof payload.action === 'string' ? payload.action.trim() : '';
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) {
      return jsonOut_({ ok: false, error: '無法取得目前綁定的 Google 試算表' });
    }

    if (action === 'ping') {
      const sheet = ensureSheet_(ss);
      const rowCount = Math.max(0, sheet.getLastRow() - 1);
      return jsonOut_({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        sheetName: sheet.getName(),
        rowCount: rowCount,
      });
    }

    if (action === 'list') {
      const sheet = ensureSheet_(ss);
      return jsonOut_(handleList_(sheet, payload));
    }

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) {
      return jsonOut_({ ok: false, error: '試算表忙碌中，請稍後重試' });
    }

    try {
      const sheet = ensureSheet_(ss);

      if (action === 'append') {
        if (!payload.record || typeof payload.record !== 'object') {
          return jsonOut_({ ok: false, error: '缺少 record 資料物件' });
        }
        return jsonOut_(handleAppend_(sheet, payload.record, payload.shareUrl));
      }

      if (action === 'delete') {
        const targetId = payload && typeof payload.id === 'string' ? payload.id.trim() : '';
        if (!targetId) {
          return jsonOut_({ ok: false, error: '缺少要刪除的案件編號 id' });
        }
        return jsonOut_(handleDelete_(sheet, targetId));
      }

      if (action === 'batch_upsert') {
        const list = Array.isArray(payload.records) ? payload.records : [];
        return jsonOut_(handleBatchUpsert_(sheet, list, payload.siteOrigin));
      }

      return jsonOut_({ ok: false, error: '不支援的動作類型：' + action });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: err && err.message ? String(err.message) : 'Apps Script 執行發生未預期錯誤',
    });
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * 確保「評估紀錄」分頁與 27 欄標準標題＋隱藏第 28 欄 (AB) 存在
 */
function ensureSheet_(ss) {
  let sheet = ss.getSheetByName(SHEET_NAME);
  let isNew = false;
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    isNew = true;
  }

  // 新建工作表預設僅 26 欄 (A:Z)，須先一次補齊至 28 欄 (A:AA 標準欄 + AB 隱藏快照欄) 再寫入表頭
  const currentMaxCols = sheet.getMaxColumns();
  if (currentMaxCols < TOTAL_COLUMNS) {
    sheet.insertColumnsAfter(currentMaxCols, TOTAL_COLUMNS - currentMaxCols);
  }

  const firstHeaderVal = String(sheet.getRange(1, 1).getValue() || '').trim();
  if (isNew || !firstHeaderVal) {
    const headerRange = sheet.getRange(1, 1, 1, HEADERS_27.length);
    headerRange.setValues([HEADERS_27]);
    headerRange
      .setBackground('#0F3D3E')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setWrap(true);
    sheet.setRowHeight(1, 32);
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(5);
    sheet.autoResizeColumns(1, HEADERS_27.length);
  }

  // 確保隱藏欄 AB (第 28 欄) 標題存在且保持隱藏
  const abHeader = String(sheet.getRange(1, TOTAL_COLUMNS).getValue() || '').trim();
  if (!abHeader) {
    sheet.getRange(1, TOTAL_COLUMNS).setValue(INTERNAL_JSON_HEADER);
  }
  if (!sheet.isColumnHiddenByUser(TOTAL_COLUMNS)) {
    sheet.hideColumns(TOTAL_COLUMNS);
  }

  return sheet;
}

function sanitizeSheetText_(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  // 防護試算表公式注入（若文字以 = + - @ 開頭，加上前綴單引號）
  if (/^[\t\r ]*[=+\-@]|^[\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function toNumberOrBlank_(val) {
  if (val === null || val === undefined || val === '') return '';
  const n = Number(val);
  return isFinite(n) ? n : '';
}

function formatTaipeiTimestamp_(isoStr) {
  try {
    const d = isoStr ? new Date(isoStr) : new Date();
    if (isNaN(d.getTime())) return String(isoStr || '');
    return Utilities.formatDate(d, 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss');
  } catch (e) {
    return String(isoStr || '');
  }
}

function voltageToLabel_(v) {
  return v === 'extra_high_voltage' ? '特高壓三段' : '高壓三段';
}

function labelToVoltage_(label) {
  return String(label || '').indexOf('特高壓') !== -1 ? 'extra_high_voltage' : 'high_voltage';
}

function shiftToLabel_(s) {
  return s === 'three_shift' ? '三班制' : '兩班制';
}

function labelToShift_(label) {
  return String(label || '').indexOf('三班') !== -1 ? 'three_shift' : 'two_shift';
}

function capacityModeToLabel_(m) {
  if (m === 'sales_quick') return '業務速算口徑';
  if (m === 'strict_engineering') return '嚴謹工程口徑';
  if (m === 'manual') return '手動覆寫';
  if (m === 'formula') return '公式自動';
  return String(m || '嚴謹工程口徑');
}

function labelToCapacityMode_(label) {
  const s = String(label || '');
  if (s.indexOf('速算') !== -1 || s === 'sales_quick') return 'sales_quick';
  if (s.indexOf('手動') !== -1 || s === 'manual') return 'manual';
  if (s.indexOf('公式') !== -1 || s === 'formula') return 'formula';
  return 'strict_engineering';
}

function drTierToLabel_(tier, enabled) {
  if (!enabled || tier === 'disabled') return '停用';
  if (tier === 'golden_95') return '黃金策略 (≥95%, 120%)';
  if (tier === 'steady_80') return '穩健保守 (80-94.9%, 100%)';
  if (tier === 'reduced_60') return '折減保守 (60-79.9%, 80%)';
  return String(tier || '');
}

function labelToDrTier_(label, enabled) {
  if (!enabled) return 'disabled';
  const s = String(label || '');
  if (s.indexOf('穩健') !== -1 || s === 'steady_80') return 'steady_80';
  if (s.indexOf('折減') !== -1 || s === 'reduced_60') return 'reduced_60';
  if (s.indexOf('停用') !== -1 || s === 'disabled') return 'disabled';
  return 'golden_95';
}

function buildShareUrl_(rec, shareUrlOverride, siteOrigin) {
  if (shareUrlOverride && typeof shareUrlOverride === 'string') return shareUrlOverride;
  if (rec.share_url && typeof rec.share_url === 'string') return rec.share_url;
  const base = (siteOrigin || DEFAULT_SITE_ORIGIN).replace(/\/+$/, '');
  const qs = rec.share_query ? String(rec.share_query).replace(/^\?/, '') : '';
  return qs ? base + '/?' + qs : base + '/';
}

/**
 * 將 30 欄結構化案件物件轉為試算表 28 欄列資料（A:AA 為 27 欄標準欄位，AB 為隱藏快照）
 */
function recordToRow_(rec, shareUrlOverride, siteOrigin) {
  const drEnabled =
    rec.dr_enabled === true ||
    rec.dr_enabled === 1 ||
    rec.dr_enabled === '1' ||
    rec.dr_enabled === '啟用';
  const includeSubsidy =
    rec.include_moea_subsidy === true ||
    rec.include_moea_subsidy === 1 ||
    rec.include_moea_subsidy === '1' ||
    rec.include_moea_subsidy === '是';
  const shareUrl = buildShareUrl_(rec, shareUrlOverride, siteOrigin);
  const inputJson =
    typeof rec.input_json === 'string'
      ? rec.input_json
      : rec.input_json
        ? JSON.stringify(rec.input_json)
        : '';

  return [
    sanitizeSheetText_(rec.id),
    formatTaipeiTimestamp_(rec.created_at),
    sanitizeSheetText_(rec.sales_rep || ''),
    sanitizeSheetText_(rec.notes || ''),
    sanitizeSheetText_(rec.company_name || ''),
    toNumberOrBlank_(rec.contract_capacity_kw),
    voltageToLabel_(rec.voltage_type),
    shiftToLabel_(rec.shift_pattern),
    toNumberOrBlank_(rec.suggested_capacity_kwh),
    toNumberOrBlank_(rec.effective_capacity_kwh),
    capacityModeToLabel_(rec.capacity_mode),
    toNumberOrBlank_(rec.calendar_year),
    toNumberOrBlank_(rec.rte_pct),
    toNumberOrBlank_(rec.dod_pct),
    toNumberOrBlank_(rec.non_summer_cycles),
    drEnabled ? '啟用' : '停用',
    sanitizeSheetText_(drEnabled ? rec.dr_months || '' : ''),
    toNumberOrBlank_(drEnabled ? rec.dr_contract_kw : 0),
    drTierToLabel_(rec.dr_execution_tier, drEnabled),
    Math.round(Number(rec.first_year_tou_ntd || 0)),
    Math.round(Number(rec.first_year_dr_ntd || 0)),
    Math.round(Number(rec.first_year_total_ntd || 0)),
    Math.round(Number(rec.ten_year_total_ntd || 0)),
    toNumberOrBlank_(rec.capex_unit_price),
    includeSubsidy ? '是' : '否',
    rec.payback_years !== null && rec.payback_years !== undefined && rec.payback_years !== ''
      ? Number(Number(rec.payback_years).toFixed(1))
      : '',
    sanitizeSheetText_(shareUrl),
    inputJson,
  ];
}

function applyRowNumberFormats_(sheet, startRow, numRows) {
  if (numRows <= 0) return;
  sheet.getRange(startRow, 6, numRows, 1).setNumberFormat('#,##0.##'); // F: 契約容量
  sheet.getRange(startRow, 9, numRows, 2).setNumberFormat('#,##0.##'); // I:J: 建議/採計容量
  sheet.getRange(startRow, 12, numRows, 1).setNumberFormat('0');       // L: 日曆年度
  sheet.getRange(startRow, 18, numRows, 1).setNumberFormat('#,##0.##'); // R: 約定抑低契約
  sheet.getRange(startRow, 20, numRows, 5).setNumberFormat('#,##0');   // T:X: 金額與報價單價
  sheet.getRange(startRow, 26, numRows, 1).setNumberFormat('0.0');     // Z: 回本年限
}

function parseTimestampToIso_(cellVal) {
  if (cellVal instanceof Date && !isNaN(cellVal.getTime())) {
    return cellVal.toISOString();
  }
  const s = String(cellVal || '').trim();
  if (!s) return new Date().toISOString();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    const sec = m[6] || '00';
    const d = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + sec + '+08:00');
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  const d2 = new Date(s);
  return !isNaN(d2.getTime()) ? d2.toISOString() : s;
}

/**
 * 將試算表列資料還原為完整 30 欄結構化案件（支援使用者直接在試算表編輯後同步回網站）
 */
function rowToRecord_(row) {
  const id = String(row[0] || '').trim();
  const companyName = String(row[4] || '').trim();
  if (!id || !companyName) return null;

  const createdAt = parseTimestampToIso_(row[1]);
  const salesRep = String(row[2] || '').trim();
  const notes = String(row[3] || '').trim();
  const contractKw = Number(row[5]) || 0;
  const voltageType = labelToVoltage_(row[6]);
  const shiftPattern = labelToShift_(row[7]);
  const suggestedKwh = Number(row[8]) || Number((contractKw * 2.88).toFixed(2));
  const effectiveKwh = Number(row[9]) || suggestedKwh;
  const capacityMode = labelToCapacityMode_(row[10]);
  const calendarYear = Number(row[11]) === 2027 ? 2027 : 2026;
  const rtePct = Number(row[12]) || 85;
  const dodPct = Number(row[13]) || 90;
  const nonSummerCycles = Number(row[14]) === 1.75 ? 1.75 : 1.0;
  const drEnabledStr = String(row[15] || '').trim();
  const drEnabled = drEnabledStr === '啟用' || drEnabledStr === '是' || drEnabledStr === '1' ? 1 : 0;
  const drMonths = String(row[16] || '').trim();
  const drContractKw = Number(row[17]) || 0;
  const drExecutionTier = labelToDrTier_(row[18], drEnabled === 1);
  const firstYearTou = Number(row[19]) || 0;
  const firstYearDr = Number(row[20]) || 0;
  const firstYearTotal = Number(row[21]) || firstYearTou + firstYearDr;
  const tenYearTotal = Number(row[22]) || 0;
  const capexUnitPrice = row[23] !== '' && row[23] !== null && isFinite(Number(row[23])) ? Number(row[23]) : null;
  const subsidyStr = String(row[24] || '').trim();
  const includeSubsidy =
    capexUnitPrice !== null && (subsidyStr === '是' || subsidyStr === '納入' || subsidyStr === '1') ? 1 : 0;
  const paybackYears = row[25] !== '' && row[25] !== null && isFinite(Number(row[25])) ? Number(row[25]) : null;
  const shareUrl = String(row[26] || '').trim();
  const shareQuery = shareUrl.indexOf('?') !== -1 ? shareUrl.split('?')[1] : '';

  let inputObj = null;
  const rawInternalJson = String(row[27] || '').trim();
  if (rawInternalJson) {
    try {
      inputObj = JSON.parse(rawInternalJson);
    } catch (e) {
      inputObj = null;
    }
  }

  const useManual = Math.abs(effectiveKwh - suggestedKwh) > 0.01;
  const drMonthsArr = drMonths
    ? drMonths
        .split(',')
        .map(function (n) {
          return Number(n.trim());
        })
        .filter(function (n) {
          return n >= 5 && n <= 10;
        })
    : [];

  const mergedInput = {
    companyName: companyName,
    contractCapacityKw: contractKw,
    voltageType: voltageType,
    shiftType: shiftPattern,
    useManualCapacity: useManual
      ? true
      : inputObj && typeof inputObj.useManualCapacity === 'boolean'
        ? inputObj.useManualCapacity
        : false,
    manualCapacityKwh: useManual
      ? effectiveKwh
      : inputObj && inputObj.useManualCapacity
        ? effectiveKwh
        : null,
    methodology: capacityMode === 'sales_quick' ? 'sales_quick' : 'strict_engineering',
    dodPct: dodPct,
    rtePct: rtePct,
    calendarYear: calendarYear,
    nonSummerCyclesPerDay: nonSummerCycles,
    annualDegradationPct:
      inputObj && typeof inputObj.annualDegradationPct === 'number'
        ? inputObj.annualDegradationPct
        : shiftPattern === 'three_shift'
          ? 2.5
          : 2.0,
    drEnabled: drEnabled === 1,
    drSelectedMonths: drMonthsArr,
    drScenario:
      drExecutionTier === 'golden_95' ||
      drExecutionTier === 'steady_80' ||
      drExecutionTier === 'reduced_60'
        ? drExecutionTier
        : inputObj && inputObj.drScenario
          ? inputObj.drScenario
          : 'golden_95',
    customDrContractKw: inputObj && inputObj.customDrContractKw ? inputObj.customDrContractKw : null,
    capexUnitPricePerKwh: capexUnitPrice,
    includeMoeaSubsidy: includeSubsidy === 1,
  };

  return {
    id: id,
    created_at: createdAt,
    sales_rep: salesRep,
    notes: notes,
    company_name: companyName,
    contract_capacity_kw: contractKw,
    voltage_type: voltageType,
    shift_pattern: shiftPattern,
    suggested_capacity_kwh: suggestedKwh,
    effective_capacity_kwh: effectiveKwh,
    capacity_mode: capacityMode,
    calendar_year: calendarYear,
    rte_pct: rtePct,
    dod_pct: dodPct,
    non_summer_cycles: nonSummerCycles,
    dr_enabled: drEnabled,
    dr_months: drMonths,
    dr_contract_kw: drContractKw,
    dr_execution_tier: drExecutionTier,
    first_year_tou_ntd: firstYearTou,
    first_year_dr_ntd: firstYearDr,
    first_year_total_ntd: firstYearTotal,
    ten_year_total_ntd: tenYearTotal,
    capex_unit_price: capexUnitPrice,
    include_moea_subsidy: includeSubsidy,
    payback_years: paybackYears,
    share_query: shareQuery,
    input_json: JSON.stringify(mergedInput),
    gsheet_synced: 1,
    gsheet_sync_error: '',
  };
}

function handleList_(sheet, payload) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return { ok: true, records: [], total: 0 };
  }

  const values = sheet.getRange(2, 1, lastRow - 1, TOTAL_COLUMNS).getValues();
  const allRecords = [];
  for (let i = 0; i < values.length; i++) {
    const rec = rowToRecord_(values[i]);
    if (rec) allRecords.push(rec);
  }

  // 依建立時間由新到舊排序
  allRecords.sort(function (a, b) {
    return String(b.created_at).localeCompare(String(a.created_at));
  });

  const q = payload && typeof payload.q === 'string' ? payload.q.trim().toLowerCase() : '';
  const limit = Math.min(5000, Math.max(1, Number(payload && payload.limit) || 100));

  const filtered = q
    ? allRecords.filter(function (r) {
        return (
          r.company_name.toLowerCase().indexOf(q) !== -1 ||
          r.sales_rep.toLowerCase().indexOf(q) !== -1 ||
          r.notes.toLowerCase().indexOf(q) !== -1 ||
          r.id.toLowerCase().indexOf(q) !== -1
        );
      })
    : allRecords;

  return {
    ok: true,
    records: filtered.slice(0, limit),
    total: allRecords.length,
  };
}

function buildExistingIdRowMap_(sheet) {
  const map = {};
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return map;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    const id = String(ids[i][0] || '').trim();
    if (id) map[id] = i + 2;
  }
  return map;
}

function handleAppend_(sheet, record, shareUrl) {
  const id = String(record.id || '').trim();
  if (!id) {
    return { ok: false, error: '案件缺少 id' };
  }

  const rowValues = recordToRow_(record, shareUrl, DEFAULT_SITE_ORIGIN);
  const existingMap = buildExistingIdRowMap_(sheet);

  if (existingMap[id]) {
    const rowIndex = existingMap[id];
    sheet.getRange(rowIndex, 1, 1, TOTAL_COLUMNS).setValues([rowValues]);
    applyRowNumberFormats_(sheet, rowIndex, 1);
    return { ok: true, id: id, rowNumber: rowIndex, deduplicated: true };
  }

  const nextRow = Math.max(2, sheet.getLastRow() + 1);
  sheet.getRange(nextRow, 1, 1, TOTAL_COLUMNS).setValues([rowValues]);
  applyRowNumberFormats_(sheet, nextRow, 1);
  return { ok: true, id: id, rowNumber: nextRow, deduplicated: false };
}

function handleDelete_(sheet, targetId) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return { ok: true, id: targetId, deleted: false };
  }

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  let deleted = false;
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0] || '').trim() === targetId) {
      sheet.deleteRow(i + 2);
      deleted = true;
    }
  }
  return { ok: true, id: targetId, deleted: deleted };
}

function handleBatchUpsert_(sheet, records, siteOrigin) {
  const existingMap = buildExistingIdRowMap_(sheet);
  const seenInBatch = {};
  const rowsToAppend = [];
  let updatedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (!rec || !rec.id) {
      skippedCount++;
      continue;
    }
    const id = String(rec.id).trim();
    if (!id || seenInBatch[id]) {
      skippedCount++;
      continue;
    }
    seenInBatch[id] = true;

    const rowValues = recordToRow_(rec, rec.share_url, siteOrigin || DEFAULT_SITE_ORIGIN);
    if (existingMap[id]) {
      const rowIndex = existingMap[id];
      sheet.getRange(rowIndex, 1, 1, TOTAL_COLUMNS).setValues([rowValues]);
      applyRowNumberFormats_(sheet, rowIndex, 1);
      updatedCount++;
    } else {
      rowsToAppend.push(rowValues);
    }
  }

  if (rowsToAppend.length > 0) {
    const startRow = Math.max(2, sheet.getLastRow() + 1);
    sheet.getRange(startRow, 1, rowsToAppend.length, TOTAL_COLUMNS).setValues(rowsToAppend);
    applyRowNumberFormats_(sheet, startRow, rowsToAppend.length);
  }

  return {
    ok: true,
    insertedCount: rowsToAppend.length,
    updatedCount: updatedCount,
    skippedCount: skippedCount,
    totalRows: Math.max(0, sheet.getLastRow() - 1),
  };
}
