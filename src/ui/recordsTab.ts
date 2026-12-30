import { DEFAULT_GSHEET_URL, GSHEET_APPS_SCRIPT_CODE } from '../data/gsheetScript.ts';
import {
  formatCapacity,
  formatNtd,
  formatWanNtd,
  type CalculatorInput,
  type CalculatorResult,
} from '../engine/calculator.ts';
import {
  validateAppsScriptWebhookUrlClient,
  validateGoogleSheetUrlClient,
  type EvaluationRecord,
  type PrimaryDbSource,
  type RecordsReadSource,
} from '../engine/apiClient.ts';
import { escapeHtml } from './dom.ts';
import { iconSvg } from './icons.ts';

export interface RecordsTabState {
  cloudStatus: 'checking' | 'online' | 'offline';
  primarySource: PrimaryDbSource;
  recordsSource: RecordsReadSource;
  sourceWarning: string;
  records: EvaluationRecord[];
  totalCount: number;
  loading: boolean;
  searchQuery: string;
  pendingDeleteId: string | null;
  deletingId: string | null;
  syncingAll: boolean;
  gsheetSettingsOpen: boolean;
  gsheetConfigured: boolean;
  gsheetUrl: string;
  defaultGsheetUrl: string;
  webhookUrl: string;
  hasSecret: boolean;
  settingsUpdatedAt: string;
  // Draft form values for Google Sheet settings
  draftGsheetUrl: string;
  draftWebhookUrl: string;
  draftSecret: string;
  draftClearSecret: boolean;
  savingSettings: boolean;
  testingConnection: boolean;
  copiedScript: boolean;
  settingsFeedback: { type: 'success' | 'error' | 'info'; text: string } | null;
}

export function createInitialRecordsState(isOfflineFile: boolean): RecordsTabState {
  return {
    cloudStatus: isOfflineFile ? 'offline' : 'checking',
    primarySource: 'd1_pending_gsheet',
    recordsSource: 'd1_pending_gsheet',
    sourceWarning: '',
    records: [],
    totalCount: 0,
    loading: false,
    searchQuery: '',
    pendingDeleteId: null,
    deletingId: null,
    syncingAll: false,
    gsheetSettingsOpen: false,
    gsheetConfigured: false,
    gsheetUrl: DEFAULT_GSHEET_URL,
    defaultGsheetUrl: DEFAULT_GSHEET_URL,
    webhookUrl: '',
    hasSecret: false,
    settingsUpdatedAt: '',
    draftGsheetUrl: DEFAULT_GSHEET_URL,
    draftWebhookUrl: '',
    draftSecret: '',
    draftClearSecret: false,
    savingSettings: false,
    testingConnection: false,
    copiedScript: false,
    settingsFeedback: null,
  };
}

function formatRecordTimestamp(isoStr: string): string {
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    const taipei = new Date(d.getTime() + 8 * 60 * 60 * 1000);
    const yyyy = taipei.getUTCFullYear();
    const mm = String(taipei.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(taipei.getUTCDate()).padStart(2, '0');
    const hh = String(taipei.getUTCHours()).padStart(2, '0');
    const mi = String(taipei.getUTCMinutes()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd} ${hh}:${mi}`;
  } catch {
    return isoStr;
  }
}

export function renderGsheetUrlValidation(raw: string): string {
  const res = validateGoogleSheetUrlClient(raw);
  if (res.valid) return '';
  return `<div class="field-error-text" role="alert">${iconSvg('alert', 13)} <span>${escapeHtml(res.error)}</span></div>`;
}

export function renderWebhookUrlValidation(raw: string): string {
  const res = validateAppsScriptWebhookUrlClient(raw);
  if (res.valid) return '';
  return `<div class="field-error-text" role="alert">${iconSvg('alert', 13)} <span>${escapeHtml(res.error)}</span></div>`;
}

export function renderRecordsListContent(state: RecordsTabState): string {
  if (state.loading && state.records.length === 0) {
    return `
      <div class="records-empty-box">
        <div class="records-empty-title">載入案件資料庫中...</div>
        <p class="records-empty-desc">正在同步讀取最新評估紀錄。</p>
      </div>
    `;
  }

  if (state.records.length === 0) {
    if (state.searchQuery.trim()) {
      return `
        <div class="records-empty-box">
          <div class="records-empty-title">查無符合「${escapeHtml(state.searchQuery.trim())}」的案件紀錄</div>
          <p class="records-empty-desc">可嘗試改以公司簡稱、業務姓名、案件編號或備註關鍵字搜尋。</p>
          <button type="button" id="btn-clear-records-search-empty" class="btn btn-outline btn-sm" style="margin-top:10px;">
            清除搜尋條件
          </button>
        </div>
      `;
    }
    return `
      <div class="records-empty-box">
        <div class="records-empty-icon">${iconSvg('database', 24)}</div>
        <div class="records-empty-title">尚無已儲存的評估案件</div>
        <p class="records-empty-desc">回到「收益評估試算」填入客戶條件後點擊「儲存至資料庫」，案件將自動存檔並可一鍵同步至 Google Sheet 與團隊共用。</p>
        <button type="button" data-goto-tab="calculator" class="btn btn-primary btn-sm" style="margin-top:12px;">
          ${iconSvg('calculator', 14)} 前往收益試算並儲存第一筆案件
        </button>
      </div>
    `;
  }

  const rowsHtml = state.records
    .map((rec) => {
      const voltageLabel = rec.voltage_type === 'extra_high_voltage' ? '特高壓三段' : '高壓三段';
      const shiftLabel = rec.shift_pattern === 'three_shift' ? '三班制' : '兩班制';
      const isManualCap = Math.abs(rec.effective_capacity_kwh - rec.suggested_capacity_kwh) > 0.01;
      const isPendingDelete = state.pendingDeleteId === rec.id;
      const isDeleting = state.deletingId === rec.id;
      const isSynced = Boolean(rec.gsheet_synced);

      const syncBadge = isSynced
        ? `<span class="badge badge-emerald">${iconSvg('check', 11)} 已同步 Sheet</span>`
        : rec.gsheet_sync_error
          ? `<span class="badge badge-rose" title="${escapeHtml(rec.gsheet_sync_error)}">${iconSvg('alert', 11)} 同步失敗（待補送）</span>`
          : `<span class="badge badge-amber">${iconSvg('cloud', 11)} 暫存 D1</span>`;

      const actionButtons = isPendingDelete
        ? `
          <div class="record-confirm-row">
            <span class="record-confirm-label">確定刪除？</span>
            <button type="button" data-record-confirm-delete="${escapeHtml(rec.id)}" class="btn btn-danger btn-xs" ${isDeleting ? 'disabled' : ''}>
              ${isDeleting ? '刪除中...' : '確認刪除'}
            </button>
            <button type="button" data-record-cancel-delete="1" class="btn btn-outline btn-xs" ${isDeleting ? 'disabled' : ''}>
              取消
            </button>
          </div>
        `
        : `
          <div class="record-actions-row">
            <button type="button" data-record-load="${escapeHtml(rec.id)}" class="btn btn-brand-soft btn-xs">
              ${iconSvg('calculator', 12)} 載入回試算
            </button>
            <button type="button" data-record-proposal="${escapeHtml(rec.id)}" class="btn btn-outline btn-xs">
              ${iconSvg('file-text', 12)} 開啟提案簡報
            </button>
            <button type="button" data-record-delete="${escapeHtml(rec.id)}" class="btn btn-subtle btn-xs btn-icon-danger" title="刪除此筆案件">
              ${iconSvg('trash', 12)} 刪除
            </button>
          </div>
        `;

      return `
        <article class="record-item" data-record-id="${escapeHtml(rec.id)}">
          <div class="record-col-main">
            <div class="record-title-row">
              <h3 class="record-company">${escapeHtml(rec.company_name)}</h3>
              ${syncBadge}
            </div>
            <div class="record-meta-line tabular-nums">
              <span class="record-id-chip">${escapeHtml(rec.id)}</span>
              <span>${escapeHtml(formatRecordTimestamp(rec.created_at))}</span>
              ${rec.sales_rep ? `<span class="record-sales-chip">業務：${escapeHtml(rec.sales_rep)}</span>` : ''}
            </div>
            ${rec.notes ? `<p class="record-notes">${escapeHtml(rec.notes)}</p>` : ''}
            ${rec.gsheet_sync_error ? `<p class="record-sync-err">同步異常：${escapeHtml(rec.gsheet_sync_error)}</p>` : ''}
          </div>

          <div class="record-col-specs tabular-nums">
            <div class="record-spec-pills">
              <span class="pill">契約 ${escapeHtml(formatNtd(rec.contract_capacity_kw, true))} kW</span>
              <span class="pill">${escapeHtml(voltageLabel)}</span>
              <span class="pill">${escapeHtml(shiftLabel)}</span>
              <span class="pill">容量 ${escapeHtml(formatCapacity(rec.effective_capacity_kwh))} kWh${isManualCap ? '（覆寫）' : ''}</span>
              <span class="pill ${rec.dr_enabled ? 'pill-amber' : ''}">DR ${rec.dr_enabled ? `${escapeHtml(formatCapacity(rec.dr_contract_kw))} kW` : '停用'}</span>
            </div>
          </div>

          <div class="record-col-kpi tabular-nums">
            <div class="record-kpi-item">
              <span class="record-kpi-label">首年總節費</span>
              <strong class="record-kpi-val record-kpi-brand">${escapeHtml(formatWanNtd(rec.first_year_total_ntd, 1))}</strong>
              <span class="record-kpi-sub">TOU ${escapeHtml(formatWanNtd(rec.first_year_tou_ntd, 1))}＋DR ${escapeHtml(formatWanNtd(rec.first_year_dr_ntd, 1))}</span>
            </div>
            <div class="record-kpi-item">
              <span class="record-kpi-label">10 年累計節費</span>
              <strong class="record-kpi-val record-kpi-emerald">${escapeHtml(formatWanNtd(rec.ten_year_total_ntd, 0))}</strong>
              <span class="record-kpi-sub">${rec.payback_years !== null ? `預估回本 ${Number(rec.payback_years).toFixed(1)} 年` : `${rec.calendar_year} 年日曆・RTE ${rec.rte_pct}%`}</span>
            </div>
          </div>

          <div class="record-col-actions">
            ${actionButtons}
          </div>
        </article>
      `;
    })
    .join('');

  return `<div class="records-list">${rowsHtml}</div>`;
}

function renderGsheetSettingsDrawer(state: RecordsTabState, offlineMode: boolean): string {
  const effectiveSheetUrl = state.gsheetUrl || state.defaultGsheetUrl;
  const urlValidationHtml = renderGsheetUrlValidation(state.draftGsheetUrl);
  const webhookValidationHtml = renderWebhookUrlValidation(state.draftWebhookUrl);

  const feedbackHtml = state.settingsFeedback
    ? `
      <div id="gsheet-settings-feedback" class="gsheet-feedback gsheet-feedback-${state.settingsFeedback.type}" role="status">
        ${iconSvg(
          state.settingsFeedback.type === 'success'
            ? 'check-circle'
            : state.settingsFeedback.type === 'error'
              ? 'alert'
              : 'info',
          15
        )}
        <span>${escapeHtml(state.settingsFeedback.text)}</span>
      </div>
    `
    : '<div id="gsheet-settings-feedback"></div>';

  return `
    <section class="card">
      <button type="button" id="toggle-gsheet-settings" class="drawer-toggle" aria-expanded="${state.gsheetSettingsOpen}">
        <div style="min-width:0;">
          <div class="drawer-title">
            ${iconSvg('settings', 15)}
            <span>Google Sheet 主資料庫／同步設定（3 步驟 60 秒啟用）</span>
            <span class="badge ${state.gsheetConfigured ? 'badge-emerald' : 'badge-amber'}">
              ${state.gsheetConfigured ? '已啟用即時同步' : '待貼上 Apps Script 網址'}
            </span>
          </div>
          <p class="card-subtitle" style="margin-top:3px;">
            支援以 Google Sheet「評估紀錄（27 欄）」作為團隊主資料庫，即時雙向讀取／寫入並同步驅動「統計總覽」儀表板。
          </p>
        </div>
        <span>${iconSvg(state.gsheetSettingsOpen ? 'chevron-up' : 'chevron-down', 16)}</span>
      </button>

      ${
        state.gsheetSettingsOpen
          ? `
        <div class="drawer-body gsheet-settings-body">
          <div class="gsheet-steps-grid">
            <div class="gsheet-step-card">
              <div class="gsheet-step-num">步驟 1</div>
              <strong>開啟正式 Google 試算表</strong>
              <p>開啟「工商業儲能方案評估資料庫（SYSTEX ESS）」，點選上方選單「<strong>擴充功能 → Apps Script</strong>」。</p>
              ${
                effectiveSheetUrl
                  ? `<a href="${escapeHtml(effectiveSheetUrl)}" target="_blank" rel="noopener noreferrer" class="btn-link" style="margin-top:4px;">開啟正式 Google Sheet ${iconSvg('external', 12)}</a>`
                  : ''
              }
            </div>
            <div class="gsheet-step-card">
              <div class="gsheet-step-num">步驟 2</div>
              <strong>貼上 <code>Code.gs</code> 並部署網頁應用程式</strong>
              <p>點下方「一鍵複製 <code>Code.gs</code>」覆蓋編輯器內容，點擊右上角「<strong>部署 → 新增部署作業 → 網頁應用程式</strong>」（執行身分：<strong>我</strong>；存取權：<strong>所有人</strong>）。</p>
            </div>
            <div class="gsheet-step-card">
              <div class="gsheet-step-num">步驟 3</div>
              <strong>貼回網址儲存並測試連線</strong>
              <p>複製產生的 <code>https://script.google.com/macros/s/.../exec</code> 網址貼入下方欄位，點擊「儲存設定」與「測試連線」即完成切換！</p>
            </div>
          </div>

          ${
            !offlineMode
              ? `
            <div class="gsheet-form-grid">
              <div>
                <div class="field-label-row">
                  <label for="input-gsheet-url" class="field-label">${iconSvg('sheet', 14)} Google Sheet 試算表網址（供快速開啟按鈕使用）</label>
                </div>
                <input
                  id="input-gsheet-url"
                  type="url"
                  class="input-control"
                  value="${escapeHtml(state.draftGsheetUrl)}"
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  autocomplete="off"
                />
                <div id="gsheet-url-validation-slot">${urlValidationHtml}</div>
              </div>

              <div>
                <div class="field-label-row">
                  <label for="input-gsheet-webhook" class="field-label">${iconSvg('link', 14)} Apps Script Web App 網址（主資料庫同步端點）</label>
                </div>
                <input
                  id="input-gsheet-webhook"
                  type="url"
                  class="input-control"
                  value="${escapeHtml(state.draftWebhookUrl)}"
                  placeholder="https://script.google.com/macros/s/.../exec"
                  autocomplete="off"
                />
                <div id="gsheet-webhook-validation-slot">${webhookValidationHtml}</div>
              </div>

              <div>
                <div class="field-label-row">
                  <label for="input-gsheet-secret" class="field-label">${iconSvg('shield', 14)} 選填驗證密鑰（對應 Code.gs 內 SHARED_SECRET）</label>
                  ${
                    state.hasSecret
                      ? `<span class="badge badge-emerald">已儲存密鑰（伺服器不回傳明文）</span>`
                      : `<span class="field-hint">若 Code.gs 留空則免填</span>`
                  }
                </div>
                <input
                  id="input-gsheet-secret"
                  type="password"
                  class="input-control"
                  value="${escapeHtml(state.draftSecret)}"
                  placeholder="${state.hasSecret ? '留空則保留既有密鑰，或輸入新密鑰覆寫' : '選填：自訂驗證密鑰'}"
                  autocomplete="new-password"
                  ${state.draftClearSecret ? 'disabled' : ''}
                />
                ${
                  state.hasSecret
                    ? `
                  <label class="checkbox-label" style="margin-top:6px;font-size:11.5px;">
                    <input id="checkbox-clear-gsheet-secret" type="checkbox" ${state.draftClearSecret ? 'checked' : ''} />
                    清除已儲存的驗證密鑰
                  </label>
                `
                    : ''
                }
              </div>

              <div class="gsheet-form-actions">
                <button type="button" id="btn-save-gsheet-settings" class="btn btn-primary" ${state.savingSettings ? 'disabled' : ''}>
                  ${iconSvg('save', 14)} ${state.savingSettings ? '儲存中...' : '儲存設定'}
                </button>
                <button type="button" id="btn-test-gsheet-connection" class="btn btn-outline" ${state.testingConnection ? 'disabled' : ''}>
                  ${iconSvg('refresh', 14)} ${state.testingConnection ? '測試連線中...' : '測試連線'}
                </button>
                <button type="button" id="btn-copy-apps-script" class="btn btn-brand-soft">
                  ${state.copiedScript ? `${iconSvg('check', 14)} 已複製 Code.gs` : `${iconSvg('copy', 14)} 一鍵複製 Code.gs`}
                </button>
              </div>
              ${feedbackHtml}
            </div>
          `
              : `
            <div class="gsheet-form-actions">
              <button type="button" id="btn-copy-apps-script" class="btn btn-brand-soft">
                ${state.copiedScript ? `${iconSvg('check', 14)} 已複製 Code.gs` : `${iconSvg('copy', 14)} 一鍵複製 Code.gs`}
              </button>
            </div>
          `
          }

          <details class="code-details">
            <summary class="code-details-summary">檢視完整 Google Apps Script (<code>Code.gs</code>) 程式碼（27 欄標準欄位＋CRUD 橋接）</summary>
            <pre class="code-preview"><code>${escapeHtml(GSHEET_APPS_SCRIPT_CODE)}</code></pre>
          </details>
        </div>
      `
          : ''
      }
    </section>
  `;
}

export function renderRecordsTab(
  state: RecordsTabState,
  currentInput: CalculatorInput,
  currentResult: CalculatorResult
): string {
  const effectiveSheetUrl = state.gsheetUrl || state.defaultGsheetUrl;

  if (state.cloudStatus === 'offline') {
    const clientName = currentInput.companyName.trim() || '未命名客戶案件';
    return `
      <div class="stack-lg">
        <section class="card card-pad offline-banner-card">
          <div class="offline-banner-inner">
            <div class="offline-icon-circle">${iconSvg('cloud-off', 22)}</div>
            <div style="min-width:0;flex:1;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <h2 style="font-size:16px;font-weight:800;color:#0f172a;">目前為離線單檔模式（雲端資料庫僅於 Cloudflare 線上版啟用）</h2>
                <span class="badge badge-slate">離線單檔 HTML</span>
              </div>
              <p style="font-size:12.5px;color:#475569;margin-top:6px;line-height:1.6;">
                您目前正透過本機檔案（<code>file://</code>）或無後端環境開啟此工具。所有台電三段式電價試算、日選 4h DR、圖表互動與 A4 PDF 提案簡報皆可 100% 離線使用；若需將本次試算存檔或匯入 Google Sheet「評估紀錄（27 欄）」，請使用下方本機 CSV 匯出功能。
              </p>
              <div class="offline-actions-row">
                <button type="button" id="btn-offline-export-current-csv" class="btn btn-primary">
                  ${iconSvg('download', 14)} 本機匯出單筆 CSV（${escapeHtml(clientName)}｜首年 ${escapeHtml(formatWanNtd(currentResult.year1.totalAnnualSavingsNtd, 1))}）
                </button>
                <button type="button" data-goto-tab="calculator" class="btn btn-outline">
                  ${iconSvg('calculator', 14)} 返回收益評估試算
                </button>
                ${
                  effectiveSheetUrl
                    ? `<a href="${escapeHtml(effectiveSheetUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline">${iconSvg('sheet', 14)} 開啟正式 Google Sheet ${iconSvg('external', 12)}</a>`
                    : ''
                }
              </div>
            </div>
          </div>
        </section>

        ${renderGsheetSettingsDrawer(state, true)}
      </div>
    `;
  }

  const unsyncedCount = state.records.filter((r) => !r.gsheet_synced).length;
  const isGsheetPrimary = state.primarySource === 'google_sheet';

  return `
    <div class="stack-md">
      <!-- Cloud Status Cards -->
      <section class="records-status-grid">
        <div class="card card-pad status-card">
          <div class="status-card-head">
            <div class="status-card-icon status-icon-brand">${iconSvg('database', 18)}</div>
            <div style="min-width:0;flex:1;">
              <div class="status-card-title-row">
                <h2 class="card-title">${isGsheetPrimary ? 'Google Sheet 主資料庫 ＋ D1 快取' : 'Cloudflare D1 雲端資料庫'}</h2>
                <span class="badge badge-emerald">${iconSvg('check', 11)} 已連線</span>
              </div>
              <p class="card-subtitle">
                ${
                  isGsheetPrimary
                    ? '目前以 Google Sheet「評估紀錄」為主資料庫即時雙向讀寫，Cloudflare D1 同步保留邊緣快取備援。'
                    : '目前已啟用 Cloudflare D1（systexess-db）安全儲存；完成下方 Google Sheet 設定後即切換為主資料庫。'
                }
              </p>
            </div>
          </div>
          <div class="status-card-metrics tabular-nums">
            <div class="status-metric">
              <span class="status-metric-label">累計評估案件</span>
              <strong class="status-metric-val">${state.totalCount} <span class="status-metric-unit">筆</span></strong>
            </div>
            <div class="status-metric">
              <span class="status-metric-label">目前讀取來源</span>
              <strong class="status-metric-val" style="font-size:13.5px;">
                ${
                  state.recordsSource === 'google_sheet'
                    ? 'Google Sheet 即時'
                    : state.recordsSource === 'd1_fallback'
                      ? 'D1 備援快取'
                      : 'Cloudflare D1'
                }
              </strong>
            </div>
          </div>
        </div>

        <div class="card card-pad status-card">
          <div class="status-card-head">
            <div class="status-card-icon ${state.gsheetConfigured ? 'status-icon-emerald' : 'status-icon-amber'}">${iconSvg('sheet', 18)}</div>
            <div style="min-width:0;flex:1;">
              <div class="status-card-title-row">
                <h2 class="card-title">Google Sheet 即時同步橋接</h2>
                <span class="badge ${state.gsheetConfigured ? 'badge-emerald' : 'badge-amber'}">
                  ${state.gsheetConfigured ? '主資料庫已啟用' : effectiveSheetUrl ? '試算表已就緒・待貼上 Webhook' : '尚未設定'}
                </span>
              </div>
              <p class="card-subtitle">
                ${
                  state.gsheetConfigured
                    ? unsyncedCount > 0
                      ? `尚有 ${unsyncedCount} 筆暫存於 D1 的案件待補同步至 Google Sheet。`
                      : '所有案件均與 Google Sheet「評估紀錄（27 欄）」及「統計總覽」即時同步。'
                    : '點開下方「Google Sheet 同步設定」貼上 Apps Script 網址即可啟用即時同步。'
                }
              </p>
            </div>
          </div>
          <div class="status-card-actions">
            ${
              effectiveSheetUrl
                ? `<a id="btn-open-gsheet-external" href="${escapeHtml(effectiveSheetUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">${iconSvg('sheet', 14)} 開啟 Google Sheet ${iconSvg('external', 12)}</a>`
                : ''
            }
            <button type="button" id="btn-toggle-gsheet-quick" class="btn btn-outline btn-sm">
              ${iconSvg('settings', 13)} ${state.gsheetSettingsOpen ? '收合同步設定' : '開啟同步設定'}
            </button>
          </div>
        </div>
      </section>

      ${
        state.sourceWarning
          ? `
        <div class="alert-inline" style="margin-top:0;" role="status">
          <span style="flex-shrink:0;margin-top:1px;">${iconSvg('alert', 16)}</span>
          <div>
            <strong>Google Sheet 暫時連線異常，已自動降級讀取 Cloudflare D1 快取</strong>
            <p style="margin-top:2px;">${escapeHtml(state.sourceWarning)}</p>
          </div>
        </div>
      `
          : ''
      }

      <!-- Search + Action Toolbar + Records List -->
      <section class="card card-pad">
        <div class="records-toolbar">
          <div class="records-search-wrap">
            <span class="records-search-icon">${iconSvg('search', 15)}</span>
            <input
              id="input-records-search"
              type="search"
              class="input-control records-search-input"
              value="${escapeHtml(state.searchQuery)}"
              placeholder="搜尋公司行號、業務姓名、備註或案件編號..."
              aria-label="搜尋案件紀錄"
            />
            ${
              state.searchQuery
                ? `<button type="button" id="btn-clear-records-search" class="records-search-clear" title="清除搜尋" aria-label="清除搜尋">${iconSvg('x', 14)}</button>`
                : ''
            }
          </div>

          <div class="records-toolbar-actions">
            <a
              id="btn-records-export-csv"
              href="/api/records/export.csv"
              download="systexess-records.csv"
              class="btn btn-outline btn-sm"
            >
              ${iconSvg('download', 14)} 匯出 UTF-8 CSV
            </a>
            <button
              type="button"
              id="btn-records-sync-all"
              class="btn btn-outline btn-sm"
              ${!state.gsheetConfigured || state.syncingAll ? 'disabled' : ''}
              title="${state.gsheetConfigured ? '將尚未同步至 Google Sheet 的 D1 紀錄批次寫入' : '請先設定 Google Apps Script 網址'}"
            >
              ${iconSvg('sheet', 14)} ${state.syncingAll ? '同步中...' : `一鍵補同步${unsyncedCount > 0 ? ` (${unsyncedCount})` : ''}`}
            </button>
            <button type="button" id="btn-records-refresh" class="btn btn-subtle btn-sm" ${state.loading ? 'disabled' : ''}>
              ${iconSvg('refresh', 14)} ${state.loading ? '讀取中...' : '重新整理'}
            </button>
          </div>
        </div>

        <div id="records-list-slot">
          ${renderRecordsListContent(state)}
        </div>
      </section>

      <!-- Collapsible Google Sheet Sync Settings -->
      ${renderGsheetSettingsDrawer(state, false)}
    </div>
  `;
}
