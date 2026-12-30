import {
  BENCHMARK_CATEGORY_LABELS,
  BENCHMARK_TOOLS,
  TAIWAN_OFFLINE_VENDORS_CHECKED,
  type BenchmarkCategory,
} from '../data/benchmarkTools.ts';
import { escapeHtml } from './dom.ts';
import { iconSvg } from './icons.ts';

export type BenchmarkFilter = 'all' | BenchmarkCategory;

export function renderBenchmarksTab(filter: BenchmarkFilter): string {
  const filtered =
    filter === 'all' ? BENCHMARK_TOOLS : BENCHMARK_TOOLS.filter((t) => t.category === filter);

  const counts = {
    all: BENCHMARK_TOOLS.length,
    taiwan_official: BENCHMARK_TOOLS.filter((t) => t.category === 'taiwan_official').length,
    taiwan_vendor: BENCHMARK_TOOLS.filter((t) => t.category === 'taiwan_vendor').length,
    international: BENCHMARK_TOOLS.filter((t) => t.category === 'international').length,
  };

  const filters: { id: BenchmarkFilter; label: string }[] = [
    { id: 'all', label: `全部工具 (${counts.all})` },
    { id: 'taiwan_official', label: `${BENCHMARK_CATEGORY_LABELS.taiwan_official} (${counts.taiwan_official})` },
    { id: 'taiwan_vendor', label: `${BENCHMARK_CATEGORY_LABELS.taiwan_vendor} (${counts.taiwan_vendor})` },
    { id: 'international', label: `${BENCHMARK_CATEGORY_LABELS.international} (${counts.international})` },
  ];

  const cardsHtml = filtered
    .map((tool) => {
      const accessBadge =
        tool.accessTone === 'free'
          ? 'badge-emerald'
          : tool.accessTone === 'login'
            ? 'badge-amber'
            : 'badge-slate';

      return `
        <article class="benchmark-card">
          <div>
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;">
              <span style="font-size:11px;font-weight:600;color:#64748b;">${escapeHtml(BENCHMARK_CATEGORY_LABELS[tool.category])} ・ ${escapeHtml(tool.provider)}</span>
              <span class="badge ${accessBadge}">${escapeHtml(tool.accessLabel)}</span>
            </div>

            <h3 style="margin-top:8px;font-size:14.5px;font-weight:700;color:#0f172a;">
              <a href="${escapeHtml(tool.url)}" target="_blank" rel="noreferrer" style="display:inline-flex;align-items:center;gap:6px;" class="btn-link">
                <span style="font-size:14.5px;color:#0f172a;">${escapeHtml(tool.name)}</span>
                <span style="color:#94a3b8;">${iconSvg('external', 13)}</span>
              </a>
            </h3>

            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:9px;">
              <span class="badge ${tool.supportsHighVoltage ? 'badge-brand' : 'badge-slate'}">${tool.supportsHighVoltage ? iconSvg('check-circle', 11) : '—'} 高壓／工商業</span>
              <span class="badge ${tool.supportsDr ? 'badge-amber' : 'badge-slate'}">${tool.supportsDr ? iconSvg('check-circle', 11) : '—'} 需量反應（DR）</span>
              <span class="badge ${tool.supportsPrintProposal ? 'badge-emerald' : 'badge-slate'}">${tool.supportsPrintProposal ? iconSvg('check-circle', 11) : '—'} 報告／PDF 匯出</span>
            </div>

            <div style="margin-top:11px;font-size:12px;line-height:1.6;color:#334155;">
              <div><strong>輸入與計算維度：</strong>${escapeHtml(tool.inputsAndDimensions)}</div>
              <div class="micro-note" style="margin-top:8px;"><strong>評析與特色：</strong>${escapeHtml(tool.highlightsAndLimits)}</div>
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:14px;border-top:1px solid #f1f5f9;padding-top:10px;font-size:12px;">
            <a href="${escapeHtml(tool.url)}" target="_blank" rel="noreferrer" class="btn-link">
              前往官網／試算工具 ${iconSvg('external', 12)}
            </a>
            ${
              tool.secondaryUrl
                ? `<a href="${escapeHtml(tool.secondaryUrl.url)}" target="_blank" rel="noreferrer" class="btn-link" style="color:#475569;">${escapeHtml(tool.secondaryUrl.label)} ${iconSvg('external', 12)}</a>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');

  const offlineVendorsHtml = TAIWAN_OFFLINE_VENDORS_CHECKED.map(
    (v) => `
      <a href="${escapeHtml(v.url)}" target="_blank" rel="noreferrer" class="link-card" style="flex-direction:column;gap:4px;">
        <div style="display:flex;width:100%;justify-content:space-between;align-items:center;font-size:12.5px;font-weight:700;color:#0f172a;">
          <span>${escapeHtml(v.vendor)}</span>
          <span style="color:#94a3b8;">${iconSvg('external', 12)}</span>
        </div>
        <p style="font-size:11px;color:#475569;line-height:1.5;">${escapeHtml(v.note)}</p>
      </a>
    `
  ).join('');

  return `
    <div class="stack-lg">
      <section class="card card-pad">
        <span class="badge badge-brand badge-wrap">${iconSvg('compass', 13)} 實地瀏覽核實之儲能收益評估參考工具總評比</span>
        <h2 style="margin-top:8px;font-size:18px;font-weight:800;color:#0f172a;">台灣官方、台灣業者與國際工商業儲能（C&I BESS）試算平台比較</h2>
        <p style="margin-top:4px;font-size:12px;color:#475569;max-width:860px;line-height:1.6;">
          彙整台灣公部門、本土儲能軟體／能源業者及國際權威 C&I BESS 評估平台（均經實地檢核真實網址與存取權限），凸顯本工具定位：「免工商憑證、免登入、30 秒完成高壓／特高壓三段式＋日選 4h DR 玻璃盒透明試算與 A4 列印提案」。
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;">
          ${filters
            .map(
              (f) =>
                `<button type="button" data-benchmark-filter="${f.id}" class="btn btn-sm ${filter === f.id ? 'btn-primary' : 'btn-subtle'}">${escapeHtml(f.label)}</button>`
            )
            .join('')}
        </div>
      </section>

      <section class="benchmark-grid">${cardsHtml}</section>

      <section class="card card-pad">
        <div class="card-header">
          <h3 class="card-title">台灣其他主要儲能／能源整合商盤點（經查證目前無公開自助線上試算器）</h3>
        </div>
        <div class="vendor-grid">${offlineVendorsHtml}</div>
      </section>
    </div>
  `;
}
