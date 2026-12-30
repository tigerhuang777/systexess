import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import worker from '../../cloudflare/_worker.js';
import { createLocalD1 } from '../../scripts/localD1.mjs';
import { GSHEET_APPS_SCRIPT_CODE } from '../data/gsheetScript.ts';
import { calculateBessEvaluation, createDefaultInput } from './calculator.ts';
import {
  buildCreateRecordPayload,
  buildOfflineSingleRecordCsv,
  parseRecordToCalculatorInput,
} from './apiClient.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

const EXPECTED_RECORD_COLUMNS = [
  'id',
  'created_at',
  'sales_rep',
  'notes',
  'company_name',
  'contract_capacity_kw',
  'voltage_type',
  'shift_pattern',
  'suggested_capacity_kwh',
  'effective_capacity_kwh',
  'capacity_mode',
  'calendar_year',
  'rte_pct',
  'dod_pct',
  'non_summer_cycles',
  'dr_enabled',
  'dr_months',
  'dr_contract_kw',
  'dr_execution_tier',
  'first_year_tou_ntd',
  'first_year_dr_ntd',
  'first_year_total_ntd',
  'ten_year_total_ntd',
  'capex_unit_price',
  'include_moea_subsidy',
  'payback_years',
  'share_query',
  'input_json',
  'gsheet_synced',
  'gsheet_sync_error',
];

const EXPECTED_HEADERS_27 = [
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

function createTestEnv() {
  const db = createLocalD1(':memory:');
  const env = {
    DB: db,
    ASSETS: {
      async fetch(req: Request) {
        return new Response(`ASSET:${new URL(req.url).pathname}`, { status: 200 });
      },
    },
  };
  const ctx = {
    waitUntil(p: Promise<unknown>) {
      void p;
    },
  };
  return { db, env, ctx };
}

function makeSamplePayload(overrides: Record<string, unknown> = {}) {
  const input = {
    ...createDefaultInput(),
    companyName: '精誠測試精密工業股份有限公司',
    contractCapacityKw: 1500,
    capexUnitPricePerKwh: 12000,
    includeMoeaSubsidy: true,
  };
  const result = calculateBessEvaluation(input);
  return {
    ...buildCreateRecordPayload(input, result, '陳小華', '二廠預計 Q3 評估導入'),
    ...overrides,
  };
}

async function reqJson(
  env: ReturnType<typeof createTestEnv>['env'],
  ctx: ReturnType<typeof createTestEnv>['ctx'],
  urlPath: string,
  method = 'GET',
  body?: unknown
) {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const request = new Request(`https://systexess.pages.dev${urlPath}`, init);
  const response = await worker.fetch(request, env, ctx);
  const rawBytes = new Uint8Array(await response.arrayBuffer());
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(rawBytes);
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, headers: response.headers, rawBytes, text, json };
}

describe('Cloudflare Pages _worker.js D1 schema, CRUD, security & CSV export', () => {
  it('initializes exact 30-column evaluation_records and 3-column app_settings tables', async () => {
    const { db, env, ctx } = createTestEnv();
    try {
      const health = await reqJson(env, ctx, '/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.json.ok, true);
      assert.equal(health.json.database, 'd1');
      assert.equal(health.json.recordCount, 0);
      assert.equal(health.json.gsheetConfigured, false);
      assert.equal(health.json.primarySource, 'd1_pending_gsheet');

      const recCols = await db.prepare('PRAGMA table_info(evaluation_records)').all();
      assert.deepEqual(
        recCols.results.map((r: any) => r.name),
        EXPECTED_RECORD_COLUMNS
      );
      assert.equal(recCols.results.length, 30);

      const settingCols = await db.prepare('PRAGMA table_info(app_settings)').all();
      assert.deepEqual(
        settingCols.results.map((r: any) => r.name),
        ['key', 'value', 'updated_at']
      );
    } finally {
      db.close();
    }
  });

  it('creates, searches, safely resists SQL injection, roundtrips input, and deletes records', async () => {
    const { db, env, ctx } = createTestEnv();
    try {
      // Validation checks
      const missingCompany = await reqJson(
        env,
        ctx,
        '/api/records',
        'POST',
        makeSamplePayload({ company_name: '   ' })
      );
      assert.equal(missingCompany.status, 400);

      const badVoltage = await reqJson(
        env,
        ctx,
        '/api/records',
        'POST',
        makeSamplePayload({ voltage_type: 'low_voltage' })
      );
      assert.equal(badVoltage.status, 400);

      const badJson = await reqJson(env, ctx, '/api/records', 'POST', '{bad-json');
      assert.equal(badJson.status, 400);

      // Valid creations
      const created1 = await reqJson(env, ctx, '/api/records', 'POST', makeSamplePayload());
      assert.equal(created1.status, 201);
      assert.equal(created1.json.ok, true);
      assert.match(created1.json.record.id, /^ESS-\d{8}-[0-9a-f]{8}$/);
      assert.equal(created1.json.gsheetSync.attempted, false);

      const created2 = await reqJson(
        env,
        ctx,
        '/api/records',
        'POST',
        makeSamplePayload({
          company_name: '台南光電特高壓廠',
          sales_rep: '林大明',
          notes: '100% 連續三班製程_需評估離峰契約',
          voltage_type: 'extra_high_voltage',
          shift_pattern: 'three_shift',
        })
      );
      assert.equal(created2.status, 201);

      // Roundtrip loaded CalculatorInput
      const restored = parseRecordToCalculatorInput(created1.json.record);
      assert.equal(restored.companyName, '精誠測試精密工業股份有限公司');
      assert.equal(restored.contractCapacityKw, 1500);
      assert.equal(restored.capexUnitPricePerKwh, 12000);
      assert.equal(restored.includeMoeaSubsidy, true);

      // Fuzzy search across company_name, sales_rep, notes
      const bySales = await reqJson(env, ctx, '/api/records?q=' + encodeURIComponent('林大明'));
      assert.equal(bySales.status, 200);
      assert.equal(bySales.json.records.length, 1);
      assert.equal(bySales.json.records[0].company_name, '台南光電特高壓廠');
      assert.equal(bySales.json.total, 2);

      // LIKE wildcard escaping (`100%` and `_` should match literal text, not everything)
      const wildcardMatch = await reqJson(env, ctx, '/api/records?q=' + encodeURIComponent('100%'));
      assert.equal(wildcardMatch.json.records.length, 1);
      const justPercent = await reqJson(env, ctx, '/api/records?q=' + encodeURIComponent('%'));
      assert.equal(justPercent.json.records.length, 1);

      // SQL injection payload must be harmless
      const sqli = await reqJson(
        env,
        ctx,
        '/api/records?q=' + encodeURIComponent("' OR '1'='1'; DROP TABLE evaluation_records; --")
      );
      assert.equal(sqli.status, 200);
      assert.equal(sqli.json.records.length, 0);
      assert.equal(sqli.json.total, 2);

      // Delete existing + 404 on repeat
      const delOk = await reqJson(env, ctx, `/api/records/${created1.json.record.id}`, 'DELETE');
      assert.equal(delOk.status, 200);
      assert.equal(delOk.json.ok, true);

      const del404 = await reqJson(env, ctx, `/api/records/${created1.json.record.id}`, 'DELETE');
      assert.equal(del404.status, 404);
    } finally {
      db.close();
    }
  });

  it('exports UTF-8 BOM 27-column CSV with RFC 4180 quoting and CSV formula injection protection', async () => {
    const { db, env, ctx } = createTestEnv();
    try {
      await reqJson(
        env,
        ctx,
        '/api/records',
        'POST',
        makeSamplePayload({
          company_name: '=SUM(A1:A2), "危險"公司',
          sales_rep: '+cmd|calc',
          notes: '@HYPERLINK("https://evil.test")\n-1+1',
        })
      );

      const csvRes = await reqJson(env, ctx, '/api/records/export.csv', 'GET');
      assert.equal(csvRes.status, 200);
      assert.ok(csvRes.headers.get('content-type')?.includes('text/csv'));
      assert.ok(csvRes.headers.get('content-disposition')?.includes('systexess-records.csv'));
      assert.deepEqual(Array.from(csvRes.rawBytes.slice(0, 3)), [0xef, 0xbb, 0xbf], 'CSV must begin with UTF-8 BOM bytes');
      assert.equal(csvRes.text.charCodeAt(0), 0xfeff, 'CSV must begin with UTF-8 BOM');

      const withoutBom = csvRes.text.slice(1);
      const firstLine = withoutBom.split('\r\n')[0];
      assert.deepEqual(firstLine.split(','), EXPECTED_HEADERS_27);

      // Verify formula triggers are prefixed with single quote
      assert.ok(withoutBom.includes(`"'=SUM(A1:A2), ""危險""公司"`));
      assert.ok(withoutBom.includes(`'+cmd|calc`));
      assert.ok(withoutBom.includes(`"'@HYPERLINK(""https://evil.test"")\n-1+1"`));

      // Verify offline single-record CSV helper also outputs exact 27 columns + BOM + formula guard
      const input = { ...createDefaultInput(), companyName: '=1+1' };
      const offlineCsv = buildOfflineSingleRecordCsv(input, calculateBessEvaluation(input), '+rep', '-note');
      assert.equal(offlineCsv.charCodeAt(0), 0xfeff);
      assert.deepEqual(offlineCsv.slice(1).split('\r\n')[0].split(','), EXPECTED_HEADERS_27);
      assert.ok(offlineCsv.includes(`'=1+1`));
      assert.ok(offlineCsv.includes(`'+rep`));
      assert.ok(offlineCsv.includes(`'-note`));
    } finally {
      db.close();
    }
  });

  it('enforces strict SSRF URL validation and never leaks webhook secret in settings responses', async () => {
    const { db, env, ctx } = createTestEnv();
    try {
      const badUrls = [
        { gsheetUrl: 'http://169.254.169.254/latest/meta-data', webhookUrl: '' },
        { gsheetUrl: 'https://evil.example.com/spreadsheets/d/123', webhookUrl: '' },
        { gsheetUrl: 'http://docs.google.com/spreadsheets/d/123', webhookUrl: '' },
        { gsheetUrl: '', webhookUrl: 'https://evil.example.com/macros/s/123/exec' },
        { gsheetUrl: '', webhookUrl: 'https://script.google.com/other/path' },
        { gsheetUrl: '', webhookUrl: 'https://user:pass@script.google.com/macros/s/123/exec' },
      ];

      for (const bad of badUrls) {
        const res = await reqJson(env, ctx, '/api/settings/gsheet', 'PUT', {
          ...bad,
          webhookSecret: '',
          keepExistingSecret: false,
        });
        assert.equal(res.status, 400, `Expected 400 for SSRF payload: ${JSON.stringify(bad)}`);
      }

      const secretVal = 'super-secret-token-2026';
      const saveOk = await reqJson(env, ctx, '/api/settings/gsheet', 'PUT', {
        gsheetUrl: 'https://docs.google.com/spreadsheets/d/TEST_SHEET_ID/edit',
        webhookUrl: 'https://script.google.com/macros/s/TEST_DEPLOY_ID/exec',
        webhookSecret: secretVal,
        keepExistingSecret: false,
      });
      assert.equal(saveOk.status, 200);
      assert.equal(saveOk.json.ok, true);
      assert.equal(saveOk.json.hasSecret, true);
      assert.equal(saveOk.text.includes(secretVal), false, 'PUT response must never leak secret');

      const getSettings = await reqJson(env, ctx, '/api/settings/gsheet', 'GET');
      assert.equal(getSettings.status, 200);
      assert.equal(getSettings.json.hasSecret, true);
      assert.equal(getSettings.json.primarySource, 'google_sheet');
      assert.equal(getSettings.text.includes(secretVal), false, 'GET response must never leak secret');

      // Updating URL with keepExistingSecret: true preserves stored secret
      const keepRes = await reqJson(env, ctx, '/api/settings/gsheet', 'PUT', {
        gsheetUrl: 'https://docs.google.com/spreadsheets/d/TEST_SHEET_ID_2/edit',
        webhookUrl: 'https://script.google.com/macros/s/TEST_DEPLOY_ID/exec',
        webhookSecret: '',
        keepExistingSecret: true,
      });
      assert.equal(keepRes.status, 200);
      assert.equal(keepRes.json.hasSecret, true);

      // Explicitly clearing secret when keepExistingSecret: false
      const clearRes = await reqJson(env, ctx, '/api/settings/gsheet', 'PUT', {
        gsheetUrl: 'https://docs.google.com/spreadsheets/d/TEST_SHEET_ID_2/edit',
        webhookUrl: 'https://script.google.com/macros/s/TEST_DEPLOY_ID/exec',
        webhookSecret: '',
        keepExistingSecret: false,
      });
      assert.equal(clearRes.status, 200);
      assert.equal(clearRes.json.hasSecret, false);
    } finally {
      db.close();
    }
  });

  it('operates in Google Sheet Primary DB mode with D1 cache, fallback tolerance, test & sync-all', async () => {
    const { db, env, ctx } = createTestEnv();
    const originalFetch = globalThis.fetch;
    const sheetStore = new Map<string, any>();
    let webhookShouldFail = false;
    const receivedActions: { action: string; token: string }[] = [];

    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}'));
      receivedActions.push({ action: body.action, token: body.token });

      if (webhookShouldFail) {
        return new Response('<html>Google Login Required</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }

      if (body.action === 'ping') {
        return Response.json({
          ok: true,
          spreadsheetName: '工商業儲能方案評估資料庫（SYSTEX ESS）',
          sheetName: '評估紀錄',
          rowCount: sheetStore.size,
        });
      }
      if (body.action === 'append') {
        sheetStore.set(body.record.id, { ...body.record, gsheet_synced: 1 });
        return Response.json({ ok: true, id: body.record.id, rowNumber: sheetStore.size + 1 });
      }
      if (body.action === 'list') {
        const list = Array.from(sheetStore.values());
        return Response.json({ ok: true, records: list, total: list.length });
      }
      if (body.action === 'delete') {
        const existed = sheetStore.delete(body.id);
        return Response.json({ ok: true, id: body.id, deleted: existed });
      }
      if (body.action === 'batch_upsert') {
        for (const r of body.records || []) {
          sheetStore.set(r.id, { ...r, gsheet_synced: 1 });
        }
        return Response.json({ ok: true, insertedCount: (body.records || []).length });
      }
      return Response.json({ ok: false, error: 'unknown action' });
    }) as typeof fetch;

    try {
      // Configure Google Sheet webhook
      await reqJson(env, ctx, '/api/settings/gsheet', 'PUT', {
        gsheetUrl: 'https://docs.google.com/spreadsheets/d/OFFICIAL_ID/edit',
        webhookUrl: 'https://script.google.com/macros/s/OFFICIAL_DEPLOY/exec',
        webhookSecret: 'bridge-key-99',
        keepExistingSecret: false,
      });

      // 1. Test connection (ping)
      const pingRes = await reqJson(env, ctx, '/api/settings/gsheet/test', 'POST', {});
      assert.equal(pingRes.status, 200);
      assert.equal(pingRes.json.ok, true);
      assert.equal(pingRes.json.spreadsheetName, '工商業儲能方案評估資料庫（SYSTEX ESS）');
      assert.equal(receivedActions.at(-1)?.token, 'bridge-key-99');

      // 2. Primary write to Google Sheet + D1 cache
      const create1 = await reqJson(
        env,
        ctx,
        '/api/records',
        'POST',
        makeSamplePayload({ company_name: '台北主庫測試廠' })
      );
      assert.equal(create1.status, 201);
      assert.equal(create1.json.source, 'google_sheet');
      assert.equal(create1.json.gsheetSync.attempted, true);
      assert.equal(create1.json.gsheetSync.synced, true);
      assert.equal(create1.json.record.gsheet_synced, 1);

      // 3. Failure tolerance: webhook returns HTML error page -> record still saved in D1 as fallback
      webhookShouldFail = true;
      const create2 = await reqJson(
        env,
        ctx,
        '/api/records',
        'POST',
        makeSamplePayload({ company_name: '新竹備援測試廠' })
      );
      assert.equal(create2.status, 201);
      assert.equal(create2.json.source, 'd1_fallback');
      assert.equal(create2.json.gsheetSync.attempted, true);
      assert.equal(create2.json.gsheetSync.synced, false);
      assert.ok(create2.json.gsheetSync.error.includes('非 JSON'));

      // 4. GET /api/records falls back gracefully to D1 when Google Sheet is unreachable
      const fallbackList = await reqJson(env, ctx, '/api/records', 'GET');
      assert.equal(fallbackList.status, 200);
      assert.equal(fallbackList.json.source, 'd1_fallback');
      assert.equal(fallbackList.json.records.length, 2);
      assert.ok(fallbackList.json.warning.length > 0);

      // 5. Google Sheet recovers: sync-all pushes the unsynced D1 record
      webhookShouldFail = false;
      const syncRes = await reqJson(env, ctx, '/api/settings/gsheet/sync-all', 'POST', {});
      assert.equal(syncRes.status, 200);
      assert.equal(syncRes.json.ok, true);
      assert.equal(syncRes.json.syncedCount, 1);
      assert.equal(syncRes.json.failedCount, 0);
      assert.equal(sheetStore.size, 2);

      // 6. Direct edit in Google Sheet is reflected via GET /api/records
      const rec1 = sheetStore.get(create1.json.record.id);
      rec1.notes = '直接在試算表更新的追蹤紀錄';
      const liveList = await reqJson(env, ctx, '/api/records', 'GET');
      assert.equal(liveList.status, 200);
      assert.equal(liveList.json.source, 'google_sheet');
      const found1 = liveList.json.records.find((r: any) => r.id === create1.json.record.id);
      assert.equal(found1.notes, '直接在試算表更新的追蹤紀錄');

      // 7. Delete removes from BOTH Google Sheet and D1
      const delRes = await reqJson(env, ctx, `/api/records/${create1.json.record.id}`, 'DELETE');
      assert.equal(delRes.status, 200);
      assert.equal(sheetStore.has(create1.json.record.id), false);
    } finally {
      globalThis.fetch = originalFetch;
      db.close();
    }
  });

  it('delegates non-/api routes to env.ASSETS and returns 503 if env.DB is missing', async () => {
    const { db, env, ctx } = createTestEnv();
    try {
      const assetRes = await worker.fetch(new Request('https://systexess.pages.dev/index.html'), env, ctx);
      assert.equal(assetRes.status, 200);
      assert.equal(await assetRes.text(), 'ASSET:/index.html');

      const noDbRes = await worker.fetch(new Request('https://systexess.pages.dev/api/health'), {} as any, ctx);
      assert.equal(noDbRes.status, 503);
    } finally {
      db.close();
    }
  });

  it('verifies _routes.json, official defaultGsheetUrl, Google Apps Script syntax, parity with gsheetScript.ts, and 5-action CRUD execution', async () => {
    const routes = JSON.parse(fs.readFileSync(path.join(ROOT, 'cloudflare', '_routes.json'), 'utf8'));
    assert.deepEqual(routes, { version: 1, include: ['/api/*'], exclude: [] });

    const expectedSheetUrl =
      'https://docs.google.com/spreadsheets/d/1v3C1LAFLdEIQgaGuPO5Q2rEruuny88hPpEaV8HXYF1I/edit';
    const { db, env, ctx } = createTestEnv();
    try {
      const health = await reqJson(env, ctx, '/api/health');
      assert.equal(health.json.defaultGsheetUrl, expectedSheetUrl);
      assert.equal(health.json.gsheetUrl, expectedSheetUrl);
    } finally {
      db.close();
    }

    const gsCode = fs.readFileSync(path.join(ROOT, 'docs', 'google-apps-script.gs'), 'utf8');
    // Exact parity between docs/google-apps-script.gs and src/data/gsheetScript.ts
    assert.equal(GSHEET_APPS_SCRIPT_CODE, gsCode);

    // Mock Google Apps Script runtime starting from a brand-new 26-column sheet with strict bounds checks
    const grid: any[][] = [];
    let maxCols = 26;
    let sheetCreated = false;
    const hiddenCols = new Set<number>();
    const assertColBounds = (col: number, numCols: number) => {
      if (col < 1 || col + numCols - 1 > maxCols) {
        throw new Error(`Range out of bounds: col=${col}, numCols=${numCols}, maxCols=${maxCols}`);
      }
    };
    const mockSheet = {
      getName: () => '評估紀錄',
      getLastRow: () => grid.length,
      getMaxColumns: () => maxCols,
      insertColumnsAfter: (afterPos: number, howMany: number) => {
        assert.equal(afterPos, maxCols);
        maxCols += howMany;
        for (const r of grid) while (r.length < maxCols) r.push('');
      },
      insertColumnAfter: () => {
        maxCols += 1;
        for (const r of grid) while (r.length < maxCols) r.push('');
      },
      isColumnHiddenByUser: (c: number) => hiddenCols.has(c),
      hideColumns: (c: number) => {
        assertColBounds(c, 1);
        hiddenCols.add(c);
      },
      setRowHeight: () => {},
      setFrozenRows: () => {},
      setFrozenColumns: () => {},
      autoResizeColumns: () => {},
      deleteRow: (rowIndex: number) => {
        grid.splice(rowIndex - 1, 1);
      },
      getRange: (row: number, col: number, numRows = 1, numCols = 1) => {
        assertColBounds(col, numCols);
        return {
          getValue: () => (grid[row - 1] ? grid[row - 1][col - 1] ?? '' : ''),
          setValue: (val: any) => {
            while (grid.length < row) grid.push(new Array(maxCols).fill(''));
            grid[row - 1][col - 1] = val;
          },
          getValues: () => {
            const out: any[][] = [];
            for (let r = 0; r < numRows; r++) {
              const srcRow = grid[row - 1 + r] || [];
              const slice: any[] = [];
              for (let c = 0; c < numCols; c++) slice.push(srcRow[col - 1 + c] ?? '');
              out.push(slice);
            }
            return out;
          },
          setValues: (vals: any[][]) => {
            for (let r = 0; r < vals.length; r++) {
              while (grid.length < row + r) grid.push(new Array(maxCols).fill(''));
              for (let c = 0; c < vals[r].length; c++) {
                grid[row - 1 + r][col - 1 + c] = vals[r][c];
              }
            }
          },
          setBackground() { return this; },
          setFontColor() { return this; },
          setFontWeight() { return this; },
          setHorizontalAlignment() { return this; },
          setVerticalAlignment() { return this; },
          setWrap() { return this; },
          setNumberFormat() { return this; },
        };
      },
    };

    const sandbox: Record<string, any> = {
      SpreadsheetApp: {
        getActiveSpreadsheet: () => ({
          getName: () => '工商業儲能方案評估資料庫（SYSTEX ESS）',
          getUrl: () => expectedSheetUrl,
          getSheetByName: (name: string) => (sheetCreated && name === '評估紀錄' ? mockSheet : null),
          insertSheet: () => {
            sheetCreated = true;
            return mockSheet;
          },
        }),
      },
      LockService: {
        getScriptLock: () => ({
          tryLock: () => true,
          releaseLock: () => {},
        }),
      },
      ContentService: {
        MimeType: { JSON: 'application/json' },
        createTextOutput: (text: string) => ({
          _text: text,
          setMimeType() { return this; },
        }),
      },
      Utilities: {
        formatDate: (d: Date) => d.toISOString().slice(0, 19).replace('T', ' '),
      },
    };
    const context = vm.createContext(sandbox);
    vm.runInContext(`${gsCode}\nthis.__HEADERS_27__ = HEADERS_27;`, context);
    assert.deepEqual(Array.from(sandbox.__HEADERS_27__), EXPECTED_HEADERS_27);

    const callGs = (payload: any) =>
      JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify(payload) } })._text);

    // Regression #4: ping on brand-new 26-column sheet expands to 28 columns before writing 27 headers
    const ping = callGs({ action: 'ping' });
    assert.equal(ping.ok, true);
    assert.equal(ping.sheetName, '評估紀錄');
    assert.equal(ping.rowCount, 0);
    assert.equal(maxCols, 28, 'New 26-column sheet must expand to 28 columns');
    assert.deepEqual(grid[0].slice(0, 27), EXPECTED_HEADERS_27);
    assert.equal(grid[0][27], 'input_json_internal');
    assert.equal(hiddenCols.has(28), true, 'AB internal JSON column should be hidden');

    // append + deduplicate
    const sample = {
      id: 'ESS-20261230-abcd1234',
      created_at: '2026-12-30T01:00:00.000Z',
      ...makeSamplePayload({ company_name: '=測試公式公司' }),
    };
    const app1 = callGs({ action: 'append', record: sample });
    assert.equal(app1.ok, true);
    assert.equal(app1.deduplicated, false);
    assert.equal(grid[1][4], "'=測試公式公司", 'Formula injection must be sanitized in sheet');
    assert.equal(grid[1][6], '高壓三段', 'Column G must match Google Sheet data validation');
    assert.equal(grid[1][7], '兩班制', 'Column H must match Google Sheet data validation');

    const appDup = callGs({ action: 'append', record: { ...sample, notes: '更新備註' } });
    assert.equal(appDup.ok, true);
    assert.equal(appDup.deduplicated, true);
    assert.equal(grid.length, 2);

    // list
    const listed = callGs({ action: 'list', q: '更新備註', limit: 50 });
    assert.equal(listed.ok, true);
    assert.equal(listed.records.length, 1);
    assert.equal(listed.records[0].id, sample.id);

    // Regression #5: direct Google Sheet edits (DR tier steady_80 -> golden_95 & manual effective capacity) override stale AB JSON
    const steadyInput = {
      ...createDefaultInput(),
      companyName: '桃園編輯回寫廠',
      contractCapacityKw: 1000,
      useManualCapacity: false,
      manualCapacityKwh: null,
      drScenario: 'steady_80' as const,
    };
    const steadyRec = {
      id: 'ESS-20261230-edit0001',
      created_at: '2026-12-30T01:30:00.000Z',
      ...buildCreateRecordPayload(steadyInput, calculateBessEvaluation(steadyInput), '王業務', ''),
    };
    assert.equal(callGs({ action: 'append', record: steadyRec }).ok, true);
    // Simulate user editing column J (index 9: effective capacity 2880 -> 3600) & column S (index 18: DR tier -> 黃金策略) in Google Sheet
    grid[2][9] = 3600;
    grid[2][18] = '黃金策略 (≥95%, 120%)';
    const afterEditList = callGs({ action: 'list', q: '桃園編輯回寫廠', limit: 10 });
    assert.equal(afterEditList.records.length, 1);
    const parsedEditInput = JSON.parse(afterEditList.records[0].input_json);
    assert.equal(parsedEditInput.useManualCapacity, true, 'Manual capacity edit in sheet must enable useManualCapacity');
    assert.equal(parsedEditInput.manualCapacityKwh, 3600);
    assert.equal(parsedEditInput.drScenario, 'golden_95', 'DR tier edited back to golden_95 in sheet must take priority');

    // batch_upsert
    const batch = callGs({
      action: 'batch_upsert',
      records: [
        sample,
        {
          id: 'ESS-20261230-ef567890',
          created_at: '2026-12-30T02:00:00.000Z',
          ...makeSamplePayload({ company_name: '台中特高壓三班廠', voltage_type: 'extra_high_voltage', shift_pattern: 'three_shift' }),
        },
      ],
    });
    assert.equal(batch.ok, true);
    assert.equal(batch.insertedCount, 1);
    assert.equal(batch.updatedCount, 1);
    assert.equal(grid.length, 4);
    assert.equal(grid[3][6], '特高壓三段');
    assert.equal(grid[3][7], '三班制');

    // delete
    const del = callGs({ action: 'delete', id: sample.id });
    assert.equal(del.ok, true);
    assert.equal(del.deleted, true);
    assert.equal(grid.length, 3);

    // Regression #3b: handleList_ supports limit up to 5000 (does not cap at 500)
    const templateRow = grid[1].slice();
    for (let i = 0; i < 550; i++) {
      const r = templateRow.slice();
      r[0] = `ESS-20261230-bulk${String(i).padStart(4, '0')}`;
      grid.push(r);
    }
    const bulkList = callGs({ action: 'list', q: '', limit: 5000 });
    assert.equal(bulkList.ok, true);
    assert.equal(bulkList.records.length, grid.length - 1);
    assert.ok(bulkList.records.length > 500, 'handleList_ must allow >500 rows up to 5000');
  });

  it('prevents secret exfiltration on /test, preserves D1 cache on paginated list, and merges unsynced D1 records in CSV export', async () => {
    const { db, env, ctx } = createTestEnv();
    const originalFetch = globalThis.fetch;
    const fetchCalls: { url: string; body: any }[] = [];
    const remoteRecords: any[] = [];
    let failRemoteAppend = false;

    globalThis.fetch = (async (targetUrl: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(targetUrl);
      const body = JSON.parse(String(init?.body || '{}'));
      fetchCalls.push({ url: urlStr, body });

      if (body.action === 'ping') {
        return Response.json({
          ok: true,
          spreadsheetName: 'Test Sheet',
          sheetName: '評估紀錄',
          rowCount: remoteRecords.length,
        });
      }
      if (body.action === 'append') {
        if (failRemoteAppend) {
          return new Response('<html>Down</html>', { status: 503 });
        }
        remoteRecords.unshift({ ...body.record, gsheet_synced: 1 });
        return Response.json({ ok: true, id: body.record.id });
      }
      if (body.action === 'list') {
        const lim = Number(body.limit || 100);
        return Response.json({
          ok: true,
          records: remoteRecords.slice(0, lim),
          total: remoteRecords.length,
        });
      }
      return Response.json({ ok: false, error: 'unexpected' });
    }) as typeof fetch;

    try {
      const storedWebhook = 'https://script.google.com/macros/s/LEGIT_DEPLOY_ID/exec';
      const attackerWebhook = 'https://script.google.com/macros/s/ATTACKER_DEPLOY_ID/exec';
      const secretVal = 'top-secret-do-not-leak';

      await reqJson(env, ctx, '/api/settings/gsheet', 'PUT', {
        gsheetUrl: 'https://docs.google.com/spreadsheets/d/OFFICIAL/edit',
        webhookUrl: storedWebhook,
        webhookSecret: secretVal,
        keepExistingSecret: false,
      });

      // Regression #1a: attacker URL with keepExistingSecret: true -> 400 and ZERO fetch call
      const callsBefore = fetchCalls.length;
      const exfil1 = await reqJson(env, ctx, '/api/settings/gsheet/test', 'POST', {
        webhookUrl: attackerWebhook,
        keepExistingSecret: true,
      });
      assert.equal(exfil1.status, 400);
      assert.equal(fetchCalls.length, callsBefore, 'Must reject without making outbound request');

      // Regression #1b: attacker URL omitting webhookSecret -> outbound token MUST be empty, NEVER stored secret
      const exfil2 = await reqJson(env, ctx, '/api/settings/gsheet/test', 'POST', {
        webhookUrl: attackerWebhook,
      });
      assert.equal(exfil2.status, 200);
      assert.equal(fetchCalls.at(-1)?.url, attackerWebhook);
      assert.equal(fetchCalls.at(-1)?.body.token, '', 'Must never leak stored secret to a different URL');

      // Regression #1c: testing the SAME stored URL with keepExistingSecret: true -> sends stored secret
      const legitTest = await reqJson(env, ctx, '/api/settings/gsheet/test', 'POST', {
        webhookUrl: storedWebhook,
        keepExistingSecret: true,
      });
      assert.equal(legitTest.status, 200);
      assert.equal(fetchCalls.at(-1)?.url, storedWebhook);
      assert.equal(fetchCalls.at(-1)?.body.token, secretVal);

      // Regression #2: paginated list (limit=2 when total=3) must NOT prune the 3rd synced record from D1
      await reqJson(env, ctx, '/api/records', 'POST', makeSamplePayload({ company_name: '案件一' }));
      await reqJson(env, ctx, '/api/records', 'POST', makeSamplePayload({ company_name: '案件二' }));
      await reqJson(env, ctx, '/api/records', 'POST', makeSamplePayload({ company_name: '案件三' }));

      const paged = await reqJson(env, ctx, '/api/records?limit=2', 'GET');
      assert.equal(paged.status, 200);
      assert.equal(paged.json.records.length, 2);
      assert.equal(paged.json.total, 3);
      const cachedCount = await db.prepare('SELECT COUNT(*) AS count FROM evaluation_records').first();
      assert.equal(cachedCount.count, 3, 'Paginated list must not delete remaining cached rows from D1');

      // Regression #3a: CSV export merges unsynced D1 records (gsheet_synced = 0) with live Google Sheet records
      failRemoteAppend = true;
      const unsyncedCreate = await reqJson(
        env,
        ctx,
        '/api/records',
        'POST',
        makeSamplePayload({ company_name: '暫存未同步公司' })
      );
      assert.equal(unsyncedCreate.status, 201);
      assert.equal(unsyncedCreate.json.record.gsheet_synced, 0);
      failRemoteAppend = false;

      const csvRes = await reqJson(env, ctx, '/api/records/export.csv', 'GET');
      assert.equal(csvRes.status, 200);
      assert.ok(csvRes.text.includes('案件一'), 'CSV must include remote Google Sheet records');
      assert.ok(csvRes.text.includes('案件三'), 'CSV must include remote Google Sheet records');
      assert.ok(csvRes.text.includes('暫存未同步公司'), 'CSV must also include unsynced D1 records');
    } finally {
      globalThis.fetch = originalFetch;
      db.close();
    }
  });
});
