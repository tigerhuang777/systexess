import { GSHEET_APPS_SCRIPT_CODE } from '../data/gsheetScript.ts';
import {
  ENGINEERING_DEFAULTS,
  FACTORY_PRESETS,
  TARIFF_METADATA,
  type CalendarYear,
  type DrScenarioMode,
  type MethodologyMode,
  type ShiftType,
  type VoltageType,
} from '../data/taipowerData.ts';
import {
  buildAuditSummaryText,
  calculateBessEvaluation,
  createDefaultInput,
  formatCapacity,
  formatNtd,
  formatWanNtd,
  type CalculatorInput,
  type CalculatorResult,
  type ScheduleViewMode,
} from '../engine/calculator.ts';
import {
  apiCreateRecord,
  apiDeleteRecord,
  apiGetGsheetSettings,
  apiGetHealth,
  apiListRecords,
  apiSaveGsheetSettings,
  apiSyncAllToGsheet,
  apiTestGsheetConnection,
  buildCreateRecordPayload,
  buildOfflineSingleRecordCsv,
  isOfflineFileProtocol,
  parseRecordToCalculatorInput,
  triggerCsvDownload,
  validateAppsScriptWebhookUrlClient,
  validateGoogleSheetUrlClient,
} from '../engine/apiClient.ts';
import {
  parseInputFromSearchParams,
  serializeInputToSearchParams,
} from '../engine/urlState.ts';
import { bindChartInteractions, renderSchedule24hChart } from './charts.ts';
import { copyToClipboard, escapeHtml } from './dom.ts';
import { iconSvg } from './icons.ts';
import {
  renderAdvancedSummaryPills,
  renderContractAlert,
  renderDrSubControls,
  renderFinancePreview,
  renderFinanceSubtitleText,
  renderFormulaSummaryInner,
  renderInputPanel,
  type PanelOpenState,
} from './inputPanel.ts';
import { renderCalculatorWorkspace, type WorkspaceUiState } from './calculatorView.ts';
import { renderProposalSheet, renderProposalTab, type ProposalMeta } from './proposalView.ts';
import { renderTaipowerOfficialTab } from './officialTab.ts';
import { renderBenchmarksTab, type BenchmarkFilter } from './benchmarksTab.ts';
import {
  createInitialRecordsState,
  renderGsheetUrlValidation,
  renderRecordsListContent,
  renderRecordsTab,
  renderWebhookUrlValidation,
  type RecordsTabState,
} from './recordsTab.ts';

type NavTab = 'calculator' | 'proposal' | 'taipower' | 'benchmarks' | 'records';

interface SaveModalState {
  open: boolean;
  companyName: string;
  salesRep: string;
  notes: string;
  saving: boolean;
  error: string;
}

interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AppState {
  activeTab: NavTab;
  input: CalculatorInput;
  panelOpen: PanelOpenState;
  workspaceUi: WorkspaceUiState;
  proposalMeta: ProposalMeta;
  benchmarkFilter: BenchmarkFilter;
  copiedLink: boolean;
  recordsState: RecordsTabState;
  saveModal: SaveModalState;
  lastSalesRep: string;
  toast: ToastMessage | null;
}

const NAV_TABS: { id: NavTab; label: string; icon: string }[] = [
  { id: 'calculator', label: '收益評估試算', icon: 'calculator' },
  { id: 'proposal', label: '客戶提案簡報（可列印 / PDF）', icon: 'file-text' },
  { id: 'taipower', label: '台電電價與 DR 官方依據', icon: 'book' },
  { id: 'benchmarks', label: '線上參考工具評比', icon: 'compass' },
  { id: 'records', label: '案件資料庫', icon: 'database' },
];

function createInitialState(): AppState {
  const parsed =
    typeof window !== 'undefined'
      ? parseInputFromSearchParams(window.location.search)
      : createDefaultInput();
  const todayStr = new Date().toISOString().slice(0, 10);
  const offlineFile = isOfflineFileProtocol();

  return {
    activeTab: 'calculator',
    input: parsed,
    panelOpen: {
      advancedOpen: false,
      financeOpen: parsed.capexUnitPricePerKwh !== null,
    },
    workspaceUi: {
      scheduleMode: 'summer',
      traceOpen: false,
      yearTableOpen: false,
      copiedSummary: false,
    },
    proposalMeta: {
      proposalDate: todayStr,
      consultantName: '',
      consultantContact: '',
    },
    benchmarkFilter: 'all',
    copiedLink: false,
    recordsState: createInitialRecordsState(offlineFile),
    saveModal: {
      open: false,
      companyName: parsed.companyName,
      salesRep: '',
      notes: '',
      saving: false,
      error: '',
    },
    lastSalesRep: '',
    toast: null,
  };
}

export function mountApp(root: HTMLElement): void {
  const state = createInitialState();
  let toastTimer: number | null = null;
  let searchDebounceTimer: number | null = null;
  let toastSeq = 0;

  function showToast(type: ToastMessage['type'], text: string, durationMs = 3600): void {
    toastSeq += 1;
    const currentId = toastSeq;
    state.toast = { id: currentId, type, text };
    renderToastSlot();
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      if (state.toast?.id === currentId) {
        state.toast = null;
        renderToastSlot();
      }
    }, durationMs);
  }

  function renderToastHtml(): string {
    if (!state.toast) return '';
    const iconName =
      state.toast.type === 'success'
        ? 'check-circle'
        : state.toast.type === 'error'
          ? 'alert'
          : 'info';
    return `
      <div class="toast-banner toast-${state.toast.type}" role="status" aria-live="polite">
        <span class="toast-icon">${iconSvg(iconName, 16)}</span>
        <span class="toast-text">${escapeHtml(state.toast.text)}</span>
        <button type="button" id="btn-dismiss-toast" class="toast-close" aria-label="關閉通知">
          ${iconSvg('x', 14)}
        </button>
      </div>
    `;
  }

  function renderToastSlot(): void {
    const slot = root.querySelector<HTMLElement>('#toast-container');
    if (slot) {
      slot.innerHTML = renderToastHtml();
    }
  }

  function updateNavBadge(): void {
    const badge = root.querySelector<HTMLElement>('#nav-records-count');
    if (!badge) return;
    if (state.recordsState.cloudStatus === 'online') {
      badge.textContent = String(state.recordsState.totalCount);
      badge.style.display = '';
    } else {
      badge.style.display = 'none';
    }
  }

  function renderSaveModalHtml(result: CalculatorResult): string {
    if (!state.saveModal.open) return '';
    const isOffline = state.recordsState.cloudStatus === 'offline';
    const isGsheetPrimary = state.recordsState.primarySource === 'google_sheet';

    return `
      <div id="save-record-modal" class="save-modal-backdrop no-print" role="dialog" aria-modal="true" aria-labelledby="save-modal-title">
        <div class="save-modal-card">
          <div class="save-modal-head">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              <span class="save-modal-icon">${iconSvg('save', 17)}</span>
              <div>
                <h2 id="save-modal-title" class="save-modal-title">儲存評估案件至資料庫</h2>
                <p class="save-modal-sub">
                  ${
                    isOffline
                      ? '目前為離線單檔模式，可改為本機匯出標準 27 欄 CSV。'
                      : isGsheetPrimary
                        ? '將優先寫入正式 Google Sheet「評估紀錄」並同步留存於 Cloudflare D1。'
                        : '將寫入 Cloudflare D1 雲端資料庫，後續啟用 Google Sheet 後可一鍵補同步。'
                  }
                </p>
              </div>
            </div>
            <button type="button" id="btn-close-save-modal" class="modal-close-btn" aria-label="關閉視窗">
              ${iconSvg('x', 16)}
            </button>
          </div>

          <div class="save-modal-summary tabular-nums">
            <div class="save-summary-pill">
              <span>契約容量</span>
              <strong>${escapeHtml(formatNtd(state.input.contractCapacityKw, true))} kW</strong>
            </div>
            <div class="save-summary-pill">
              <span>採用容量</span>
              <strong>${escapeHtml(formatCapacity(result.effectiveCapacityKwh))} kWh</strong>
            </div>
            <div class="save-summary-pill">
              <span>首年總節費</span>
              <strong style="color:#0F3D3E;">${escapeHtml(formatWanNtd(result.year1.totalAnnualSavingsNtd, 1))}</strong>
            </div>
            <div class="save-summary-pill">
              <span>10 年累計</span>
              <strong style="color:#047857;">${escapeHtml(formatWanNtd(result.tenYearTotals.totalSavingsNtd, 0))}</strong>
            </div>
          </div>

          <div class="save-modal-body">
            <div>
              <label for="input-save-company" class="field-label">公司行號（必填）</label>
              <input
                id="input-save-company"
                type="text"
                class="input-control"
                style="margin-top:4px;"
                value="${escapeHtml(state.saveModal.companyName)}"
                placeholder="請輸入客戶公司名稱"
                maxlength="120"
              />
            </div>

            <div>
              <label for="input-save-sales-rep" class="field-label">業務姓名（選填）</label>
              <input
                id="input-save-sales-rep"
                type="text"
                class="input-control"
                style="margin-top:4px;"
                value="${escapeHtml(state.saveModal.salesRep)}"
                placeholder="例如：王大明 / 台北業務二部"
                maxlength="80"
              />
            </div>

            <div>
              <label for="input-save-notes" class="field-label">案件備註（選填）</label>
              <textarea
                id="input-save-notes"
                rows="3"
                class="input-control textarea-control"
                style="margin-top:4px;"
                placeholder="記錄客戶場域狀況、電費單檢核進度或後續追蹤事項..."
                maxlength="1000"
              >${escapeHtml(state.saveModal.notes)}</textarea>
            </div>

            <div id="save-modal-error-slot">
              ${
                state.saveModal.error
                  ? `<div class="field-error-text" role="alert">${iconSvg('alert', 13)} <span>${escapeHtml(state.saveModal.error)}</span></div>`
                  : ''
              }
            </div>
          </div>

          <div class="save-modal-foot">
            <button type="button" id="btn-cancel-save-modal" class="btn btn-outline" ${state.saveModal.saving ? 'disabled' : ''}>
              取消
            </button>
            ${
              isOffline
                ? `
              <button type="button" id="btn-offline-export-modal-csv" class="btn btn-primary">
                ${iconSvg('download', 14)} 本機匯出單筆 CSV
              </button>
            `
                : `
              <button type="button" id="btn-confirm-save-record" class="btn btn-primary" ${state.saveModal.saving ? 'disabled' : ''}>
                ${iconSvg('save', 14)} ${state.saveModal.saving ? '儲存中...' : '確認儲存至資料庫'}
              </button>
            `
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderHeader(): string {
    const showBadge = state.recordsState.cloudStatus === 'online';
    const tabsHtml = NAV_TABS.map((t) => {
      const badgeHtml =
        t.id === 'records'
          ? `<span class="nav-badge tabular-nums" id="nav-records-count" style="${showBadge ? '' : 'display:none;'}">${state.recordsState.totalCount}</span>`
          : '';
      return `
        <button type="button" id="tab-${t.id}" data-nav-tab="${t.id}" class="nav-tab ${state.activeTab === t.id ? 'is-active' : ''}">
          ${iconSvg(t.icon, 15)}
          <span>${escapeHtml(t.label)}</span>
          ${badgeHtml}
        </button>
      `;
    }).join('');

    return `
      <header class="site-header no-print">
        <div class="container">
          <div class="header-top">
            <div class="brand-lockup">
              <div class="brand-mark">${iconSvg('battery', 20)}</div>
              <div>
                <h1 class="brand-title">工商業儲能方案收益評估系統</h1>
                <p class="brand-subtitle">台電 114/10/01 高壓／特高壓三段式時間電價（115/12/16 不調整）× 115/02/01 日選時段型 4h 需量反應</p>
              </div>
            </div>
            <div class="header-actions">
              <button type="button" id="btn-open-save-modal" class="btn btn-brand-soft">
                ${iconSvg('save', 14)} 儲存至資料庫
              </button>
              <button type="button" id="btn-share-link" class="btn btn-outline">
                ${state.copiedLink ? `${iconSvg('check', 14)} 已複製分享連結` : `${iconSvg('link', 14)} 複製分享連結`}
              </button>
              <button type="button" id="btn-open-proposal" data-goto-tab="proposal" class="btn btn-primary">
                ${iconSvg('file-text', 14)} 產出客戶提案
              </button>
            </div>
          </div>
          <nav class="nav-tabs" aria-label="主導覽分頁">${tabsHtml}</nav>
        </div>
      </header>
    `;
  }

  function renderFooter(): string {
    return `
      <footer class="site-footer no-print">
        <div class="container footer-inner">
          <span>資料驗證基準日：${escapeHtml(TARIFF_METADATA.verifiedDate)}｜所有費率、天數、階梯規則與連結均嚴格對應台電及經濟部公開公告文件。</span>
          <span>實務精算請匯入台電高壓用戶入口網（HVCS）15 分鐘 AMI 實測需量資料。</span>
        </div>
      </footer>
    `;
  }

  function renderFull(): void {
    const result = calculateBessEvaluation(state.input);
    let mainContent = '';

    if (state.activeTab === 'calculator') {
      mainContent = `
        <div class="calculator-grid">
          <div class="sticky-sidebar" id="input-panel-root">
            ${renderInputPanel(state.input, result, state.panelOpen)}
          </div>
          <div id="workspace-root">
            ${renderCalculatorWorkspace(state.input, result, state.workspaceUi)}
          </div>
        </div>
      `;
    } else if (state.activeTab === 'proposal') {
      mainContent = renderProposalTab(result, state.proposalMeta);
    } else if (state.activeTab === 'taipower') {
      mainContent = renderTaipowerOfficialTab();
    } else if (state.activeTab === 'records') {
      mainContent = renderRecordsTab(state.recordsState, state.input, result);
    } else {
      mainContent = renderBenchmarksTab(state.benchmarkFilter);
    }

    root.innerHTML = `
      <div class="app-shell">
        ${renderHeader()}
        <main class="site-main">
          <div class="container">${mainContent}</div>
        </main>
        ${renderFooter()}
        <div id="save-modal-slot">${renderSaveModalHtml(result)}</div>
        <div id="toast-container" class="toast-container no-print">${renderToastHtml()}</div>
      </div>
    `;

    bindChartInteractions(root);
  }

  function renderSaveModalSlot(): void {
    const slot = root.querySelector<HTMLElement>('#save-modal-slot');
    if (slot) {
      slot.innerHTML = renderSaveModalHtml(calculateBessEvaluation(state.input));
    }
  }

  async function refreshHealthAndSettings(syncDraftFields = false): Promise<void> {
    if (isOfflineFileProtocol()) {
      state.recordsState.cloudStatus = 'offline';
      updateNavBadge();
      if (state.activeTab === 'records') renderFull();
      return;
    }

    const health = await apiGetHealth();
    if (!health.reachable || !health.data) {
      state.recordsState.cloudStatus = 'offline';
      updateNavBadge();
      if (state.activeTab === 'records') renderFull();
      return;
    }

    state.recordsState.cloudStatus = 'online';
    state.recordsState.totalCount = health.data.recordCount;
    state.recordsState.gsheetConfigured = health.data.gsheetConfigured;
    state.recordsState.gsheetUrl = health.data.gsheetUrl || '';
    state.recordsState.defaultGsheetUrl = health.data.defaultGsheetUrl || state.recordsState.defaultGsheetUrl;
    state.recordsState.primarySource =
      health.data.primarySource || (health.data.gsheetConfigured ? 'google_sheet' : 'd1_pending_gsheet');
    updateNavBadge();

    if (syncDraftFields) {
      const settingsRes = await apiGetGsheetSettings();
      if (settingsRes.reachable && settingsRes.data?.ok) {
        state.recordsState.gsheetUrl = settingsRes.data.gsheetUrl || '';
        state.recordsState.defaultGsheetUrl =
          settingsRes.data.defaultGsheetUrl || state.recordsState.defaultGsheetUrl;
        state.recordsState.webhookUrl = settingsRes.data.webhookUrl || '';
        state.recordsState.hasSecret = Boolean(settingsRes.data.hasSecret);
        state.recordsState.settingsUpdatedAt = settingsRes.data.updatedAt || '';
        state.recordsState.gsheetConfigured = Boolean(settingsRes.data.webhookUrl);
        state.recordsState.primarySource =
          settingsRes.data.primarySource ||
          (settingsRes.data.webhookUrl ? 'google_sheet' : 'd1_pending_gsheet');
        state.recordsState.draftGsheetUrl =
          settingsRes.data.gsheetUrl || settingsRes.data.defaultGsheetUrl || '';
        state.recordsState.draftWebhookUrl = settingsRes.data.webhookUrl || '';
        state.recordsState.draftSecret = '';
        state.recordsState.draftClearSecret = false;
      }
    }
  }

  async function refreshRecordsList(preserveSearchFocus = false): Promise<void> {
    if (isOfflineFileProtocol()) {
      state.recordsState.cloudStatus = 'offline';
      if (state.activeTab === 'records') renderFull();
      return;
    }

    state.recordsState.loading = true;
    if (state.activeTab === 'records' && !preserveSearchFocus) {
      const listSlot = root.querySelector<HTMLElement>('#records-list-slot');
      if (listSlot && state.recordsState.records.length === 0) {
        listSlot.innerHTML = renderRecordsListContent(state.recordsState);
      }
    }

    const res = await apiListRecords(state.recordsState.searchQuery, 100);
    state.recordsState.loading = false;

    if (!res.reachable || !res.data || !res.data.ok) {
      if (!res.reachable) {
        state.recordsState.cloudStatus = 'offline';
      } else {
        state.recordsState.sourceWarning = res.error || '讀取案件列表失敗';
      }
      updateNavBadge();
      if (state.activeTab === 'records') renderFull();
      return;
    }

    state.recordsState.cloudStatus = 'online';
    state.recordsState.records = res.data.records;
    state.recordsState.totalCount = res.data.total;
    if (res.data.source) state.recordsState.recordsSource = res.data.source;
    if (res.data.primarySource) state.recordsState.primarySource = res.data.primarySource;
    state.recordsState.sourceWarning = res.data.warning || '';
    updateNavBadge();

    if (state.activeTab === 'records') {
      if (preserveSearchFocus) {
        const listSlot = root.querySelector<HTMLElement>('#records-list-slot');
        if (listSlot) {
          listSlot.innerHTML = renderRecordsListContent(state.recordsState);
        }
      } else {
        renderFull();
      }
    }
  }

  function openSaveModal(): void {
    state.saveModal = {
      open: true,
      companyName: state.input.companyName,
      salesRep: state.lastSalesRep || state.proposalMeta.consultantName || '',
      notes: '',
      saving: false,
      error: '',
    };
    renderSaveModalSlot();
    const firstInput = root.querySelector<HTMLInputElement>('#input-save-sales-rep');
    if (firstInput && state.saveModal.companyName.trim()) {
      firstInput.focus();
    } else {
      root.querySelector<HTMLInputElement>('#input-save-company')?.focus();
    }
  }

  function closeSaveModal(): void {
    if (state.saveModal.saving) return;
    state.saveModal.open = false;
    state.saveModal.error = '';
    renderSaveModalSlot();
  }

  function exportOfflineSingleCsv(companyOverride?: string, salesRep = '', notes = ''): void {
    const effectiveInput: CalculatorInput = {
      ...state.input,
      companyName: (companyOverride ?? state.input.companyName).trim() || '未命名客戶案件',
    };
    const res = calculateBessEvaluation(effectiveInput);
    const csv = buildOfflineSingleRecordCsv(effectiveInput, res, salesRep, notes);
    const safeFilePart = effectiveInput.companyName.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
    triggerCsvDownload(csv, `systexess-${safeFilePart || 'record'}.csv`);
    showToast('success', `已匯出「${effectiveInput.companyName}」27 欄 UTF-8 CSV 檔案`);
  }

  /**
   * Partial live update when typing in text/number inputs or dragging sliders,
   * preserving exact keyboard/cursor focus while keeping all dependent DOM slots synced.
   */
  function updateLiveCalculations(): void {
    const result = calculateBessEvaluation(state.input);
    const activeId = document.activeElement?.id || '';

    const workspaceEl = root.querySelector<HTMLElement>('#workspace-root');
    if (workspaceEl) {
      workspaceEl.innerHTML = renderCalculatorWorkspace(state.input, result, state.workspaceUi);
      bindChartInteractions(workspaceEl);
    }

    const formulaBox = root.querySelector<HTMLElement>('#formula-summary-box');
    if (formulaBox) {
      formulaBox.innerHTML = renderFormulaSummaryInner(state.input, result);
    }

    const alertSlot = root.querySelector<HTMLElement>('#contract-alert-slot');
    if (alertSlot) {
      alertSlot.innerHTML = renderContractAlert(state.input);
    }

    const pillsSlot = root.querySelector<HTMLElement>('#advanced-summary-pills');
    if (pillsSlot) {
      pillsSlot.innerHTML = renderAdvancedSummaryPills(state.input, result);
    }

    const drCheckbox = root.querySelector<HTMLInputElement>('#checkbox-dr-enabled');
    if (drCheckbox) {
      drCheckbox.disabled = !result.drEligibility.meetsRegularContractMin100Kw;
      drCheckbox.checked = state.input.drEnabled;
    }

    const drSubSlot = root.querySelector<HTMLElement>('#dr-subcontrols-slot');
    if (drSubSlot) {
      if (activeId === 'input-custom-dr-kw') {
        const goldenDrVal = root.querySelector<HTMLElement>('#val-golden-dr-kw');
        if (goldenDrVal) {
          goldenDrVal.textContent =
            result.drEligibility.goldenRecommendedContractKw > 0
              ? `${formatCapacity(result.drEligibility.goldenRecommendedContractKw)} kW`
              : '未達 20 kW 門檻';
        }
        const resetDrSlot = root.querySelector<HTMLElement>('#btn-reset-custom-dr-slot');
        if (resetDrSlot) {
          resetDrSlot.innerHTML =
            state.input.customDrContractKw !== null
              ? `<button type="button" id="btn-reset-custom-dr" class="btn-link">還原</button>`
              : '';
        }
      } else {
        drSubSlot.innerHTML = renderDrSubControls(state.input, result);
      }
    }

    const financeSubtitle = root.querySelector<HTMLElement>('#finance-drawer-subtitle');
    if (financeSubtitle) {
      financeSubtitle.textContent = renderFinanceSubtitleText(state.input);
    }

    const clearCapexSlot = root.querySelector<HTMLElement>('#btn-clear-capex-slot');
    if (clearCapexSlot) {
      clearCapexSlot.innerHTML =
        state.input.capexUnitPricePerKwh !== null && state.input.capexUnitPricePerKwh > 0
          ? `<button type="button" id="btn-clear-capex" class="btn-link btn-link-danger">清除報價</button>`
          : '';
    }

    const moeaCheckbox = root.querySelector<HTMLInputElement>('#checkbox-moea-subsidy');
    if (moeaCheckbox) {
      const disabled =
        state.input.capexUnitPricePerKwh === null || state.input.capexUnitPricePerKwh <= 0;
      moeaCheckbox.disabled = disabled;
      moeaCheckbox.checked = !disabled && state.input.includeMoeaSubsidy;
    }

    const financeSlot = root.querySelector<HTMLElement>('#finance-preview-slot');
    if (financeSlot) {
      financeSlot.innerHTML = renderFinancePreview(result);
    }

    root.querySelectorAll<HTMLButtonElement>('[data-quick-kw]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.quickKw) === state.input.contractCapacityKw);
    });

    root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      const p = FACTORY_PRESETS.find((item) => item.id === btn.dataset.preset);
      const matched =
        !!p &&
        state.input.contractCapacityKw === p.contractCapacityKw &&
        state.input.voltageType === p.voltageType &&
        state.input.shiftType === p.shiftType;
      btn.classList.toggle('is-active', matched);
    });
  }

  // Event delegation: clicks
  root.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('#btn-dismiss-toast')) {
      state.toast = null;
      renderToastSlot();
      return;
    }

    if (target.closest('#btn-open-save-modal') || target.closest('#btn-open-save-modal-panel')) {
      openSaveModal();
      return;
    }

    if (
      target.closest('#btn-close-save-modal') ||
      target.closest('#btn-cancel-save-modal') ||
      target.id === 'save-record-modal'
    ) {
      closeSaveModal();
      return;
    }

    if (target.closest('#btn-offline-export-modal-csv')) {
      exportOfflineSingleCsv(
        state.saveModal.companyName,
        state.saveModal.salesRep,
        state.saveModal.notes
      );
      closeSaveModal();
      return;
    }

    if (target.closest('#btn-offline-export-current-csv')) {
      exportOfflineSingleCsv(state.input.companyName, state.lastSalesRep, '');
      return;
    }

    if (target.closest('#btn-confirm-save-record')) {
      const cleanCompany = state.saveModal.companyName.trim();
      if (!cleanCompany) {
        state.saveModal.error = '請填寫「公司行號」';
        const errSlot = root.querySelector<HTMLElement>('#save-modal-error-slot');
        if (errSlot) {
          errSlot.innerHTML = `<div class="field-error-text" role="alert">${iconSvg('alert', 13)} <span>請填寫「公司行號」</span></div>`;
        }
        return;
      }

      state.input = { ...state.input, companyName: cleanCompany };
      const companyInputEl = root.querySelector<HTMLInputElement>('#input-company-name');
      if (companyInputEl) companyInputEl.value = cleanCompany;

      state.saveModal.saving = true;
      state.saveModal.error = '';
      renderSaveModalSlot();

      const resCalc = calculateBessEvaluation(state.input);
      const payload = buildCreateRecordPayload(
        state.input,
        resCalc,
        state.saveModal.salesRep,
        state.saveModal.notes
      );
      const apiRes = await apiCreateRecord(payload);
      state.saveModal.saving = false;

      if (!apiRes.reachable || !apiRes.data?.ok || !apiRes.data.record) {
        if (!apiRes.reachable) {
          state.recordsState.cloudStatus = 'offline';
          state.saveModal.error = '無法連線至雲端資料庫，請改用本機 CSV 匯出。';
          renderSaveModalSlot();
          updateNavBadge();
          return;
        }
        state.saveModal.error = apiRes.error || '儲存失敗，請檢查欄位後重試。';
        renderSaveModalSlot();
        return;
      }

      const savedRec = apiRes.data.record;
      state.lastSalesRep = state.saveModal.salesRep.trim();
      if (state.lastSalesRep && !state.proposalMeta.consultantName) {
        state.proposalMeta.consultantName = state.lastSalesRep;
      }
      state.saveModal.open = false;
      state.recordsState.totalCount += 1;
      state.recordsState.records = [savedRec, ...state.recordsState.records];
      renderSaveModalSlot();
      updateNavBadge();

      const syncInfo = apiRes.data.gsheetSync;
      let toastMsg = `已儲存「${savedRec.company_name}」（${savedRec.id}）`;
      if (syncInfo?.attempted) {
        toastMsg += syncInfo.synced
          ? '，已即時同步至 Google Sheet'
          : `（已存於 D1，Google Sheet 待補同步：${syncInfo.error}）`;
      } else {
        toastMsg += '至 Cloudflare D1 雲端資料庫';
      }
      showToast(syncInfo?.attempted && !syncInfo.synced ? 'info' : 'success', toastMsg, 4800);

      if (state.activeTab === 'records') {
        renderFull();
      }
      return;
    }

    const navBtn = target.closest<HTMLElement>('[data-nav-tab], [data-goto-tab]');
    if (navBtn) {
      const nextTab = (navBtn.dataset.navTab || navBtn.dataset.gotoTab) as NavTab;
      if (nextTab && nextTab !== state.activeTab) {
        state.activeTab = nextTab;
        renderFull();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (nextTab === 'records') {
          await refreshHealthAndSettings(true);
          if (state.recordsState.cloudStatus === 'online') {
            await refreshRecordsList(false);
          }
        }
      }
      return;
    }

    if (target.closest('#btn-share-link')) {
      const qs = serializeInputToSearchParams(state.input);
      const baseHref = window.location.href.split('?')[0].split('#')[0];
      const nextUrl = `${baseHref}?${qs}`;
      try {
        window.history.replaceState(null, '', `?${qs}`);
      } catch {
        // file:// singlefile safety
      }
      await copyToClipboard(nextUrl);
      state.copiedLink = true;
      const btn = root.querySelector<HTMLButtonElement>('#btn-share-link');
      if (btn) btn.innerHTML = `${iconSvg('check', 14)} 已複製分享連結`;
      window.setTimeout(() => {
        state.copiedLink = false;
        const b = root.querySelector<HTMLButtonElement>('#btn-share-link');
        if (b) b.innerHTML = `${iconSvg('link', 14)} 複製分享連結`;
      }, 2200);
      return;
    }

    if (target.closest('#btn-print-proposal')) {
      window.print();
      return;
    }

    // ---- Records Tab Actions ----
    if (target.closest('#btn-clear-records-search') || target.closest('#btn-clear-records-search-empty')) {
      state.recordsState.searchQuery = '';
      renderFull();
      await refreshRecordsList(false);
      return;
    }

    if (target.closest('#btn-records-refresh')) {
      await refreshHealthAndSettings(false);
      await refreshRecordsList(false);
      showToast('info', '已重新整理案件資料庫');
      return;
    }

    if (target.closest('#btn-records-sync-all')) {
      if (!state.recordsState.gsheetConfigured || state.recordsState.syncingAll) return;
      state.recordsState.syncingAll = true;
      renderFull();
      const res = await apiSyncAllToGsheet(false);
      state.recordsState.syncingAll = false;
      if (res.reachable && res.data?.ok) {
        const msg =
          res.data.syncedCount > 0
            ? `已成功補同步 ${res.data.syncedCount} 筆案件至 Google Sheet`
            : res.data.message || '所有案件皆已與 Google Sheet 同步';
        showToast('success', msg);
        await refreshRecordsList(false);
      } else {
        showToast('error', `補同步失敗：${res.error || '請確認 Apps Script 設定'}`);
        renderFull();
      }
      return;
    }

    const loadRecordBtn = target.closest<HTMLElement>('[data-record-load]');
    if (loadRecordBtn) {
      const recId = loadRecordBtn.dataset.recordLoad;
      const rec = state.recordsState.records.find((r) => r.id === recId);
      if (rec) {
        state.input = parseRecordToCalculatorInput(rec);
        state.panelOpen.financeOpen = state.input.capexUnitPricePerKwh !== null;
        if (rec.sales_rep) state.proposalMeta.consultantName = rec.sales_rep;
        state.activeTab = 'calculator';
        renderFull();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast('success', `已載入案件「${rec.company_name}」（${rec.id}）回收益評估試算`);
      }
      return;
    }

    const proposalRecordBtn = target.closest<HTMLElement>('[data-record-proposal]');
    if (proposalRecordBtn) {
      const recId = proposalRecordBtn.dataset.recordProposal;
      const rec = state.recordsState.records.find((r) => r.id === recId);
      if (rec) {
        state.input = parseRecordToCalculatorInput(rec);
        if (rec.sales_rep) state.proposalMeta.consultantName = rec.sales_rep;
        state.activeTab = 'proposal';
        renderFull();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast('success', `已載入案件「${rec.company_name}」至客戶提案簡報`);
      }
      return;
    }

    const deleteRecordBtn = target.closest<HTMLElement>('[data-record-delete]');
    if (deleteRecordBtn) {
      state.recordsState.pendingDeleteId = deleteRecordBtn.dataset.recordDelete || null;
      const listSlot = root.querySelector<HTMLElement>('#records-list-slot');
      if (listSlot) {
        listSlot.innerHTML = renderRecordsListContent(state.recordsState);
      }
      return;
    }

    if (target.closest('[data-record-cancel-delete]')) {
      state.recordsState.pendingDeleteId = null;
      const listSlot = root.querySelector<HTMLElement>('#records-list-slot');
      if (listSlot) {
        listSlot.innerHTML = renderRecordsListContent(state.recordsState);
      }
      return;
    }

    const confirmDeleteBtn = target.closest<HTMLElement>('[data-record-confirm-delete]');
    if (confirmDeleteBtn) {
      const recId = confirmDeleteBtn.dataset.recordConfirmDelete;
      if (!recId) return;
      state.recordsState.deletingId = recId;
      const listSlot = root.querySelector<HTMLElement>('#records-list-slot');
      if (listSlot) listSlot.innerHTML = renderRecordsListContent(state.recordsState);

      const res = await apiDeleteRecord(recId);
      state.recordsState.deletingId = null;
      state.recordsState.pendingDeleteId = null;

      if (res.reachable && res.data?.ok) {
        state.recordsState.records = state.recordsState.records.filter((r) => r.id !== recId);
        state.recordsState.totalCount = Math.max(0, state.recordsState.totalCount - 1);
        updateNavBadge();
        renderFull();
        showToast('success', `已刪除案件紀錄 ${recId}`);
      } else {
        showToast('error', res.error || '刪除案件失敗');
        renderFull();
      }
      return;
    }

    if (target.closest('#toggle-gsheet-settings') || target.closest('#btn-toggle-gsheet-quick')) {
      state.recordsState.gsheetSettingsOpen = !state.recordsState.gsheetSettingsOpen;
      if (state.recordsState.gsheetSettingsOpen && state.recordsState.cloudStatus === 'online') {
        await refreshHealthAndSettings(true);
      }
      renderFull();
      return;
    }

    if (target.closest('#btn-copy-apps-script')) {
      await copyToClipboard(GSHEET_APPS_SCRIPT_CODE);
      state.recordsState.copiedScript = true;
      const btn = root.querySelector<HTMLButtonElement>('#btn-copy-apps-script');
      if (btn) btn.innerHTML = `${iconSvg('check', 14)} 已複製 Code.gs`;
      showToast('success', '已複製完整 Google Apps Script (Code.gs) 程式碼');
      window.setTimeout(() => {
        state.recordsState.copiedScript = false;
        const b = root.querySelector<HTMLButtonElement>('#btn-copy-apps-script');
        if (b) b.innerHTML = `${iconSvg('copy', 14)} 一鍵複製 Code.gs`;
      }, 2200);
      return;
    }

    if (target.closest('#btn-save-gsheet-settings')) {
      const sheetCheck = validateGoogleSheetUrlClient(state.recordsState.draftGsheetUrl);
      const webhookCheck = validateAppsScriptWebhookUrlClient(state.recordsState.draftWebhookUrl);
      if (!sheetCheck.valid || !webhookCheck.valid) {
        state.recordsState.settingsFeedback = {
          type: 'error',
          text: !sheetCheck.valid ? sheetCheck.error : webhookCheck.error,
        };
        renderFull();
        return;
      }

      state.recordsState.savingSettings = true;
      state.recordsState.settingsFeedback = null;
      renderFull();

      const hasNewSecret = state.recordsState.draftSecret.trim().length > 0;
      const keepExistingSecret =
        !state.recordsState.draftClearSecret && !hasNewSecret && state.recordsState.hasSecret;

      const res = await apiSaveGsheetSettings({
        gsheetUrl: state.recordsState.draftGsheetUrl.trim(),
        webhookUrl: state.recordsState.draftWebhookUrl.trim(),
        webhookSecret: state.recordsState.draftClearSecret ? '' : state.recordsState.draftSecret.trim(),
        keepExistingSecret,
      });

      state.recordsState.savingSettings = false;
      if (res.reachable && res.data?.ok) {
        state.recordsState.gsheetUrl = res.data.gsheetUrl || '';
        state.recordsState.webhookUrl = res.data.webhookUrl || '';
        state.recordsState.hasSecret = Boolean(res.data.hasSecret);
        state.recordsState.settingsUpdatedAt = res.data.updatedAt || '';
        state.recordsState.gsheetConfigured = Boolean(res.data.webhookUrl);
        state.recordsState.primarySource =
          res.data.primarySource || (res.data.webhookUrl ? 'google_sheet' : 'd1_pending_gsheet');
        state.recordsState.draftSecret = '';
        state.recordsState.draftClearSecret = false;
        state.recordsState.settingsFeedback = {
          type: 'success',
          text: res.data.webhookUrl
            ? '設定已儲存，已啟用 Google Sheet 主資料庫即時同步模式！建議點選「測試連線」確認。'
            : '設定已儲存（目前未設定 Apps Script 網址，系統維持以 Cloudflare D1 運行）。',
        };
        showToast('success', '已儲存 Google Sheet 同步設定');
        renderFull();
      } else {
        state.recordsState.settingsFeedback = {
          type: 'error',
          text: res.error || '儲存設定失敗',
        };
        renderFull();
      }
      return;
    }

    if (target.closest('#btn-test-gsheet-connection')) {
      const targetUrl = state.recordsState.draftWebhookUrl.trim() || state.recordsState.webhookUrl.trim();
      if (!targetUrl) {
        state.recordsState.settingsFeedback = {
          type: 'error',
          text: '請先填入 Google Apps Script Web App 網址（https://script.google.com/macros/s/...）',
        };
        renderFull();
        return;
      }
      const webhookCheck = validateAppsScriptWebhookUrlClient(targetUrl);
      if (!webhookCheck.valid) {
        state.recordsState.settingsFeedback = {
          type: 'error',
          text: webhookCheck.error,
        };
        renderFull();
        return;
      }

      state.recordsState.testingConnection = true;
      state.recordsState.settingsFeedback = { type: 'info', text: '正在呼叫 Google Apps Script 進行連線測試...' };
      renderFull();

      const isSameAsStoredUrl =
        Boolean(state.recordsState.webhookUrl) &&
        targetUrl === state.recordsState.webhookUrl.trim();
      const hasNewSecret = state.recordsState.draftSecret.trim().length > 0;
      const keepExistingSecret =
        isSameAsStoredUrl &&
        !state.recordsState.draftClearSecret &&
        !hasNewSecret &&
        state.recordsState.hasSecret;

      const res = await apiTestGsheetConnection({
        webhookUrl: targetUrl,
        webhookSecret: state.recordsState.draftClearSecret
          ? ''
          : hasNewSecret
            ? state.recordsState.draftSecret.trim()
            : isSameAsStoredUrl
              ? undefined
              : '',
        keepExistingSecret,
      });

      state.recordsState.testingConnection = false;
      if (res.reachable && res.data?.ok) {
        state.recordsState.settingsFeedback = {
          type: 'success',
          text: `連線成功！試算表：「${res.data.spreadsheetName || 'Google Sheet'}」｜分頁：「${res.data.sheetName || '評估紀錄'}」｜目前共 ${res.data.rowCount ?? 0} 筆紀錄。`,
        };
        showToast('success', 'Google Sheet 連線測試成功');
      } else {
        state.recordsState.settingsFeedback = {
          type: 'error',
          text: `連線測試失敗：${res.error || '無法連通 Apps Script Web App'}`,
        };
      }
      renderFull();
      return;
    }

    // ---- Existing Calculator & Tabs Actions ----
    const presetBtn = target.closest<HTMLElement>('[data-preset]');
    if (presetBtn) {
      const preset = FACTORY_PRESETS.find((p) => p.id === presetBtn.dataset.preset);
      if (preset) {
        state.input = {
          ...state.input,
          companyName: preset.companyName,
          contractCapacityKw: preset.contractCapacityKw,
          voltageType: preset.voltageType,
          shiftType: preset.shiftType,
          useManualCapacity: false,
          manualCapacityKwh: null,
          nonSummerCyclesPerDay:
            preset.shiftType === 'three_shift'
              ? ENGINEERING_DEFAULTS.threeShiftNonSummerCycles
              : ENGINEERING_DEFAULTS.twoShiftNonSummerCycles,
          annualDegradationPct:
            preset.shiftType === 'three_shift'
              ? ENGINEERING_DEFAULTS.threeShiftDegradationPct
              : ENGINEERING_DEFAULTS.twoShiftDegradationPct,
          customDrContractKw: null,
        };
        renderFull();
      }
      return;
    }

    const quickKwBtn = target.closest<HTMLElement>('[data-quick-kw]');
    if (quickKwBtn) {
      const kw = Number(quickKwBtn.dataset.quickKw);
      if (Number.isFinite(kw) && kw > 0) {
        state.input = { ...state.input, contractCapacityKw: kw, customDrContractKw: null };
        renderFull();
      }
      return;
    }

    if (target.closest('#btn-restore-formula')) {
      state.input = { ...state.input, useManualCapacity: false, manualCapacityKwh: null };
      renderFull();
      return;
    }

    if (target.closest('#toggle-advanced-params')) {
      state.panelOpen.advancedOpen = !state.panelOpen.advancedOpen;
      renderFull();
      return;
    }

    if (target.closest('#toggle-finance-card')) {
      state.panelOpen.financeOpen = !state.panelOpen.financeOpen;
      renderFull();
      return;
    }

    const methodBtn = target.closest<HTMLElement>('[data-methodology]');
    if (methodBtn) {
      state.input = {
        ...state.input,
        methodology: methodBtn.dataset.methodology as MethodologyMode,
        customDrContractKw: null,
      };
      renderFull();
      return;
    }

    const yearBtn = target.closest<HTMLElement>('[data-calendar-year]');
    if (yearBtn) {
      const yr = Number(yearBtn.dataset.calendarYear) as CalendarYear;
      if (yr === 2026 || yr === 2027) {
        state.input = { ...state.input, calendarYear: yr };
        renderFull();
      }
      return;
    }

    const cycBtn = target.closest<HTMLElement>('[data-ns-cycles]');
    if (cycBtn) {
      const cyc = Number(cycBtn.dataset.nsCycles) === 1.75 ? 1.75 : 1.0;
      state.input = {
        ...state.input,
        nonSummerCyclesPerDay: cyc,
        annualDegradationPct: cyc === 1.75 ? 2.5 : 2.0,
      };
      renderFull();
      return;
    }

    const drPresetBtn = target.closest<HTMLElement>('[data-dr-preset]');
    if (drPresetBtn) {
      state.input = {
        ...state.input,
        drSelectedMonths: drPresetBtn.dataset.drPreset === 'core' ? [6, 7, 8, 9] : [5, 6, 7, 8, 9, 10],
      };
      renderFull();
      return;
    }

    const drMonthBtn = target.closest<HTMLElement>('[data-dr-month]');
    if (drMonthBtn) {
      const m = Number(drMonthBtn.dataset.drMonth);
      const exists = state.input.drSelectedMonths.includes(m);
      const next = exists
        ? state.input.drSelectedMonths.filter((x) => x !== m)
        : [...state.input.drSelectedMonths, m].sort((a, b) => a - b);
      state.input = { ...state.input, drSelectedMonths: next };
      renderFull();
      return;
    }

    if (target.closest('#btn-reset-custom-dr')) {
      state.input = { ...state.input, customDrContractKw: null };
      renderFull();
      return;
    }

    if (target.closest('#btn-reset-advanced')) {
      state.input = {
        ...state.input,
        methodology: 'strict_engineering',
        dodPct: ENGINEERING_DEFAULTS.defaultDodPct,
        rtePct: ENGINEERING_DEFAULTS.defaultRtePct,
        calendarYear: 2026,
        nonSummerCyclesPerDay:
          state.input.shiftType === 'three_shift'
            ? ENGINEERING_DEFAULTS.threeShiftNonSummerCycles
            : ENGINEERING_DEFAULTS.twoShiftNonSummerCycles,
        annualDegradationPct:
          state.input.shiftType === 'three_shift'
            ? ENGINEERING_DEFAULTS.threeShiftDegradationPct
            : ENGINEERING_DEFAULTS.twoShiftDegradationPct,
        drEnabled: true,
        drSelectedMonths: [5, 6, 7, 8, 9, 10],
        drScenario: 'golden_95',
        customDrContractKw: null,
      };
      renderFull();
      return;
    }

    if (target.closest('#btn-clear-capex')) {
      state.input = { ...state.input, capexUnitPricePerKwh: null, includeMoeaSubsidy: false };
      renderFull();
      return;
    }

    if (target.closest('#btn-quick-toggle-dr')) {
      state.input = { ...state.input, drEnabled: !state.input.drEnabled };
      renderFull();
      return;
    }

    if (target.closest('#btn-quick-toggle-shift')) {
      const nextShift: ShiftType = state.input.shiftType === 'two_shift' ? 'three_shift' : 'two_shift';
      state.input = {
        ...state.input,
        shiftType: nextShift,
        nonSummerCyclesPerDay: nextShift === 'three_shift' ? 1.75 : 1.0,
        annualDegradationPct: nextShift === 'three_shift' ? 2.5 : 2.0,
      };
      renderFull();
      return;
    }

    const scheduleModeBtn = target.closest<HTMLElement>('[data-schedule-mode]');
    if (scheduleModeBtn) {
      state.workspaceUi.scheduleMode = scheduleModeBtn.dataset.scheduleMode as ScheduleViewMode;
      const slot = root.querySelector<HTMLElement>('#schedule-chart-slot');
      if (slot) {
        const res = calculateBessEvaluation(state.input);
        slot.innerHTML = renderSchedule24hChart(res, state.workspaceUi.scheduleMode, false);
        bindChartInteractions(slot);
      }
      return;
    }

    if (target.closest('#toggle-year-table')) {
      state.workspaceUi.yearTableOpen = !state.workspaceUi.yearTableOpen;
      updateLiveCalculations();
      return;
    }

    if (target.closest('#toggle-glass-box')) {
      state.workspaceUi.traceOpen = !state.workspaceUi.traceOpen;
      updateLiveCalculations();
      return;
    }

    if (target.closest('#btn-copy-summary')) {
      const res = calculateBessEvaluation(state.input);
      await copyToClipboard(buildAuditSummaryText(res));
      state.workspaceUi.copiedSummary = true;
      const btn = root.querySelector<HTMLButtonElement>('#btn-copy-summary');
      if (btn) btn.innerHTML = `${iconSvg('check', 14)} 已複製文字摘要`;
      window.setTimeout(() => {
        state.workspaceUi.copiedSummary = false;
        const b = root.querySelector<HTMLButtonElement>('#btn-copy-summary');
        if (b) b.innerHTML = `${iconSvg('copy', 14)} 一鍵複製文字摘要`;
      }, 2200);
      return;
    }

    const benchFilterBtn = target.closest<HTMLElement>('[data-benchmark-filter]');
    if (benchFilterBtn) {
      state.benchmarkFilter = benchFilterBtn.dataset.benchmarkFilter as BenchmarkFilter;
      renderFull();
    }
  });

  // Event delegation: live text/number/range/textarea inputs (zero focus loss!)
  root.addEventListener('input', (event) => {
    const el = event.target as HTMLInputElement | HTMLTextAreaElement | null;
    if (!el) return;

    if (el.id === 'input-save-company') {
      state.saveModal.companyName = el.value;
      if (state.saveModal.error && el.value.trim()) {
        state.saveModal.error = '';
        const errSlot = root.querySelector<HTMLElement>('#save-modal-error-slot');
        if (errSlot) errSlot.innerHTML = '';
      }
      return;
    }

    if (el.id === 'input-save-sales-rep') {
      state.saveModal.salesRep = el.value;
      return;
    }

    if (el.id === 'input-save-notes') {
      state.saveModal.notes = el.value;
      return;
    }

    if (el.id === 'input-records-search') {
      state.recordsState.searchQuery = el.value;
      if (searchDebounceTimer !== null) {
        window.clearTimeout(searchDebounceTimer);
      }
      searchDebounceTimer = window.setTimeout(() => {
        void refreshRecordsList(true);
      }, 220);
      return;
    }

    if (el.id === 'input-gsheet-url') {
      state.recordsState.draftGsheetUrl = el.value;
      const slot = root.querySelector<HTMLElement>('#gsheet-url-validation-slot');
      if (slot) slot.innerHTML = renderGsheetUrlValidation(el.value);
      return;
    }

    if (el.id === 'input-gsheet-webhook') {
      state.recordsState.draftWebhookUrl = el.value;
      const slot = root.querySelector<HTMLElement>('#gsheet-webhook-validation-slot');
      if (slot) slot.innerHTML = renderWebhookUrlValidation(el.value);
      return;
    }

    if (el.id === 'input-gsheet-secret') {
      state.recordsState.draftSecret = el.value;
      return;
    }

    if (el.id === 'input-company-name') {
      state.input = { ...state.input, companyName: el.value };
      return;
    }

    if (el.id === 'input-contract-kw') {
      const val = el.value === '' ? 0 : Math.max(0, Number(el.value));
      state.input = {
        ...state.input,
        contractCapacityKw: Number.isFinite(val) ? val : 0,
        customDrContractKw: null,
      };
      updateLiveCalculations();
      return;
    }

    if (el.id === 'input-manual-capacity-kwh') {
      const val = Number(el.value);
      state.input = {
        ...state.input,
        manualCapacityKwh: Number.isFinite(val) && val > 0 ? val : null,
      };
      updateLiveCalculations();
      return;
    }

    if (el.id === 'range-dod') {
      state.input = { ...state.input, dodPct: Number(el.value), customDrContractKw: null };
      const lbl = root.querySelector('#val-dod');
      if (lbl) lbl.textContent = `${state.input.dodPct}%`;
      updateLiveCalculations();
      return;
    }

    if (el.id === 'range-rte') {
      state.input = { ...state.input, rtePct: Number(el.value), customDrContractKw: null };
      const lbl = root.querySelector('#val-rte');
      if (lbl) lbl.textContent = `${state.input.rtePct}%`;
      updateLiveCalculations();
      return;
    }

    if (el.id === 'range-degradation') {
      state.input = { ...state.input, annualDegradationPct: Number(el.value) };
      const lbl = root.querySelector('#val-degradation');
      if (lbl) lbl.textContent = `${state.input.annualDegradationPct.toFixed(1)}% / 年`;
      updateLiveCalculations();
      return;
    }

    if (el.id === 'input-custom-dr-kw') {
      const v = el.value === '' ? null : Number(el.value);
      state.input = {
        ...state.input,
        customDrContractKw: v !== null && Number.isFinite(v) && v > 0 ? v : null,
      };
      updateLiveCalculations();
      return;
    }

    if (el.id === 'input-capex-unit') {
      const v = el.value === '' ? null : Number(el.value);
      state.input = {
        ...state.input,
        capexUnitPricePerKwh: v !== null && Number.isFinite(v) && v > 0 ? v : null,
        includeMoeaSubsidy: v !== null && v > 0 ? state.input.includeMoeaSubsidy : false,
      };
      updateLiveCalculations();
      return;
    }

    if (
      el.id === 'input-proposal-date' ||
      el.id === 'input-consultant-name' ||
      el.id === 'input-consultant-contact'
    ) {
      if (el.id === 'input-proposal-date') state.proposalMeta.proposalDate = el.value;
      if (el.id === 'input-consultant-name') state.proposalMeta.consultantName = el.value;
      if (el.id === 'input-consultant-contact') state.proposalMeta.consultantContact = el.value;
      const sheetSlot = root.querySelector<HTMLElement>('#proposal-sheet-slot');
      if (sheetSlot) {
        sheetSlot.innerHTML = renderProposalSheet(calculateBessEvaluation(state.input), state.proposalMeta);
      }
    }
  });

  // Event delegation: selects & checkboxes
  root.addEventListener('change', (event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement | null;
    if (!el) return;

    if (el.id === 'checkbox-clear-gsheet-secret') {
      state.recordsState.draftClearSecret = (el as HTMLInputElement).checked;
      if (state.recordsState.draftClearSecret) {
        state.recordsState.draftSecret = '';
      }
      renderFull();
      return;
    }

    if (el.id === 'select-voltage-type') {
      state.input = { ...state.input, voltageType: el.value as VoltageType };
      renderFull();
      return;
    }

    if (el.id === 'select-shift-type') {
      const shiftType = el.value as ShiftType;
      state.input = {
        ...state.input,
        shiftType,
        nonSummerCyclesPerDay:
          shiftType === 'three_shift'
            ? ENGINEERING_DEFAULTS.threeShiftNonSummerCycles
            : ENGINEERING_DEFAULTS.twoShiftNonSummerCycles,
        annualDegradationPct:
          shiftType === 'three_shift'
            ? ENGINEERING_DEFAULTS.threeShiftDegradationPct
            : ENGINEERING_DEFAULTS.twoShiftDegradationPct,
      };
      renderFull();
      return;
    }

    if (el.id === 'checkbox-manual-capacity') {
      const checked = (el as HTMLInputElement).checked;
      const res = calculateBessEvaluation(state.input);
      state.input = {
        ...state.input,
        useManualCapacity: checked,
        manualCapacityKwh:
          checked && (state.input.manualCapacityKwh === null || state.input.manualCapacityKwh <= 0)
            ? res.formulaCapacityKwh
            : state.input.manualCapacityKwh,
      };
      renderFull();
      return;
    }

    if (el.id === 'checkbox-dr-enabled') {
      state.input = { ...state.input, drEnabled: (el as HTMLInputElement).checked };
      renderFull();
      return;
    }

    if (el.id === 'select-dr-scenario') {
      state.input = {
        ...state.input,
        drScenario: el.value as DrScenarioMode,
        customDrContractKw: null,
      };
      renderFull();
      return;
    }

    if (el.id === 'checkbox-moea-subsidy') {
      state.input = { ...state.input, includeMoeaSubsidy: (el as HTMLInputElement).checked };
      renderFull();
    }
  });

  // Escape key closes save modal cleanly
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.saveModal.open) {
      closeSaveModal();
    }
  });

  renderFull();

  // Silent cloud health check on boot (skipped completely in file:// offline mode for 0 console errors)
  if (!isOfflineFileProtocol()) {
    void refreshHealthAndSettings(false);
  }
}

// Browser bootstrap entry point
if (typeof document !== 'undefined') {
  const mount = () => {
    const el = document.getElementById('app');
    if (el) mountApp(el);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
}
