export type BenchmarkCategory = 'taiwan_official' | 'taiwan_vendor' | 'international';

export interface BenchmarkToolItem {
  id: string;
  name: string;
  provider: string;
  category: BenchmarkCategory;
  accessLabel: string;
  accessTone: 'free' | 'login' | 'saas';
  url: string;
  secondaryUrl?: { label: string; url: string };
  inputsAndDimensions: string;
  highlightsAndLimits: string;
  supportsHighVoltage: boolean;
  supportsDr: boolean;
  supportsPrintProposal: boolean;
}

export interface UnlistedVendorNote {
  vendor: string;
  url: string;
  note: string;
}

export const BENCHMARK_CATEGORY_LABELS: Record<BenchmarkCategory, string> = {
  taiwan_official: '台灣官方／公部門工具',
  taiwan_vendor: '台灣表後儲能與能源業者',
  international: '國際工商業儲能（C&I BESS）標竿',
};

export const BENCHMARK_TOOLS: BenchmarkToolItem[] = [
  // 1. 台灣官方／公部門
  {
    id: 'tpc-hvcs',
    name: '台電「高壓用戶服務入口網站」（HVCS）',
    provider: '台灣電力公司',
    category: 'taiwan_official',
    accessLabel: '免費（須工商憑證登入）',
    accessTone: 'login',
    url: 'https://service.taipower.com.tw/hvcs/',
    secondaryUrl: {
      label: '官方功能簡報 PDF',
      url: 'https://www-ws.gov.taipei/001/Upload/342/relfile/36967/8037706/324b1058-b58e-41a8-8007-0317d30ff23b.pdf',
    },
    inputsAndDimensions:
      '串接 AMI 實測資料：近 5 年帳單與每 15 分鐘平均需量匯出、契約容量試算、二／三段式時間電價試算、需量反應扣減試算（預估 CBL 與抑低量）、同業 24h 負載率對比與 PDF 電力報告書。',
    highlightsAndLimits:
      '台灣所有高壓表後儲能試算之上游實測資料來源；限制在於須客戶以工商憑證登入，且不含儲能系統模擬或投資報酬模型。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: true,
  },
  {
    id: 'tpc-tou-eval',
    name: '台電「時間電價試算評估系統」',
    provider: '台灣電力公司',
    category: 'taiwan_official',
    accessLabel: '免費公開試算',
    accessTone: 'free',
    url: 'https://www.taipower.com.tw/2289/2290/2291/2297/',
    secondaryUrl: {
      label: '低壓電力入口',
      url: 'https://www.taipower.com.tw/2289/2290/2291/2297/3425/normalPost',
    },
    inputsAndDimensions:
      '提供表燈（住商，適合月用電 800–4,400 度）及低壓電力之累進電價 vs 簡易型二／三段式時間電價比較。',
    highlightsAndLimits:
      '具官方權威背書，但僅涵蓋表燈與低壓電力，不含高壓／特高壓三段式、儲能排程與需量反應計算。',
    supportsHighVoltage: false,
    supportsDr: false,
    supportsPrintProposal: false,
  },
  {
    id: 'tpc-ebpps-trial',
    name: '台電「電子帳單服務系統－電費試算」',
    provider: '台灣電力公司',
    category: 'taiwan_official',
    accessLabel: '免費公開（須驗證碼）',
    accessTone: 'free',
    url: 'https://service.taipower.com.tw/ebpps2/electricityFeeTrial',
    inputsAndDimensions:
      '試算期間（< 70 天）、本期用電度數、表燈家用／營業別之非時間電價電費概算。',
    highlightsAndLimits:
      '明列 5 項不適用情境與誤差免責條款，適合作為電費試算合規免責警語之撰寫標竿。',
    supportsHighVoltage: false,
    supportsDr: false,
    supportsPrintProposal: false,
  },
  {
    id: 'tpc-dsm-zone',
    name: '台電「負載管理專區」＆「台灣電力 APP（AMI）」',
    provider: '台灣電力公司',
    category: 'taiwan_official',
    accessLabel: '免費公開文件／APP 綁定電號',
    accessTone: 'free',
    url: 'https://www.taipower.com.tw/2289/2406/2420/2427/37414/',
    secondaryUrl: {
      label: 'APP AMI 服務說明',
      url: 'https://www.taipower.com.tw/2289/2290/2321/3731/normalPost',
    },
    inputsAndDimensions:
      '提供計畫性／即時性需量反應、需量競價、再生能源義務用戶儲能調整用電措施辦法 PDF；APP 提供 AMI 費率試算與契約達 95% 推播預警。',
    highlightsAndLimits:
      '公開網頁無免登入之互動需量反應試算器，凸顯業務現場將台電條文轉化為互動試算工具的實務價值。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: false,
  },
  {
    id: 'moeaea-itri',
    name: '經濟部能源署「表後儲能補助專區」＆工研院「節約能源園區」',
    provider: '經濟部能源署／工業技術研究院',
    category: 'taiwan_official',
    accessLabel: '免費公開政策／住宅診斷',
    accessTone: 'free',
    url: 'https://www.moeaea.gov.tw/ECW/populace/infographics/Infographics.aspx?menu_id=2828&info_id=78',
    secondaryUrl: {
      label: '工研院節約能源園區家計簿',
      url: 'https://saving.energypark.org.tw/',
    },
    inputsAndDimensions:
      '能源署公告《產業儲能設備設置補助要點》（每 MWh 補助 500 萬元、單一對象上限 10 MWh／最高 50%）；工研院家計簿提供住宅電器診斷處方箋與列印功能。',
    highlightsAndLimits:
      '公部門目前尚無工商業表後儲能線上 ROI 試算器；能源署補助規則已納為本工具選配項目。',
    supportsHighVoltage: false,
    supportsDr: false,
    supportsPrintProposal: true,
  },

  // 2. 台灣表後儲能與能源業者
  {
    id: 'flyelephant-evbar',
    name: 'evbar 儲能系統節費試算',
    provider: '飛象資訊（FlyElephant）',
    category: 'taiwan_vendor',
    accessLabel: '需註冊登入（頁面含示範介面）',
    accessTone: 'login',
    url: 'https://evbar-ess.flyelephant.com.tw/',
    inputsAndDimensions:
      '支援電費單 AI 擷取、HVCS SVG/CSV 匯入與 8 種台電電價；涵蓋 11 種 115/2/1 版台電 DR、電力交易即時備轉、10 年現金流、租購 vs 自建對比、蒙地卡羅 NPV 與龍捲風敏感度。',
    highlightsAndLimits:
      '台灣單頁功能最完整的線上表後儲能試算平台，透明揭露物理假設並提供 PDF 匯出；惟初次客戶簡報時單頁元件偏多，需適度摺疊避免資訊過載。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: true,
  },
  {
    id: 'nenanhome-calculator',
    name: '能安家｜電力醫生 ROI 試算中心',
    provider: '能安家能源科技',
    category: 'taiwan_vendor',
    accessLabel: '免費公開免登入',
    accessTone: 'free',
    url: 'https://nenanhome.com/calculator',
    inputsAndDimensions:
      '企業表單逐字對齊台電高壓三段式電費單欄位（經常契約、四時段最高需量與計費度數、功因），依據離峰可充電量與尖峰需放電量計算最適儲能容量與綜合效益。',
    highlightsAndLimits:
      '經典「左輸入、右結果」雙欄佈局，客戶遞出電費單 60 秒內即可填完，毫無名詞轉換摩擦。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: false,
  },
  {
    id: 'poxa-tools',
    name: 'POXA 工具箱（契約容量優化）＆ POXA Calc（雲端投報試算）',
    provider: 'POXA Energy',
    category: 'taiwan_vendor',
    accessLabel: '工具箱免費／POXA Calc 商業 SaaS',
    accessTone: 'saas',
    url: 'https://poxa.io/',
    secondaryUrl: {
      label: '契約容量優化對比工具',
      url: 'https://poxa.io/tools/contract-capacity-optimizer',
    },
    inputsAndDimensions:
      '契約容量工具支援高壓／特高壓方案 A vs B 即時超約對比；POXA Calc 支援 19 種收益組合（套利＋日選時段型＋即時備轉＋互斥檢核）、ROI 熱力圖與 10 年報表。',
    highlightsAndLimits:
      '深入剖析台灣高壓表後儲能策略互斥與降契約容量權衡風險（降約同時壓縮 DR 上限），極具顧問參考價值。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: true,
  },
  {
    id: 'thingnario-enms',
    name: 'EnMS 表後儲能投資效益試算顧問',
    provider: '慧景科技（thingnario）',
    category: 'taiwan_vendor',
    accessLabel: '商業 B2B SaaS（申請試用）',
    accessTone: 'saas',
    url: 'https://thingnario.com/solution-enms-bess-advisor',
    inputsAndDimensions:
      '串接 HVCS 15 分鐘用電資料，支援最佳收益台數掃描、固定容量與光儲試算、RTE/DoD/SOH 衰減與貸款條件，一鍵產出完整客戶 PDF 提案。',
    highlightsAndLimits:
      '主打給 EPC/SI 業務「3 分鐘回覆客戶」且與現場 EnMS 控制策略同源，可展開全年任一天充放電曲線。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: true,
  },
  {
    id: 'fy-energy',
    name: '表後儲能效益評估工具',
    provider: '鋒岳潔能（FY Energy）',
    category: 'taiwan_vendor',
    accessLabel: 'B2B 顧問評估服務',
    accessTone: 'saas',
    url: 'https://fy.energy/solutions/assessment/',
    inputsAndDimensions:
      '匯入整年 15 分鐘紀錄與電費單，將收益獨立拆分為「時間電價套利、需量抑低、需量反應、即時備轉」四維度並輸出 PDF 評估報告。',
    highlightsAndLimits:
      '強項在於「投前評估 vs 投後逐月實際對帳」閉環驗證，以及四項收益來源互斥透明拆解。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: true,
  },
  {
    id: 'enelx-dr',
    name: '需量反應輔助服務試算器',
    provider: '義電智慧能源（Enel X Taiwan）',
    category: 'taiwan_vendor',
    accessLabel: '免費公開 3 步驟試算',
    accessTone: 'free',
    url: 'https://www.enelx.com/tw/zh/demand-response-calculator',
    inputsAndDimensions:
      '3 步驟極簡問答（縣市、產業別、0–5,000 kW 可調負載滑桿），估算參與台電電力交易平台需量反應輔助服務之年度潛力收入。',
    highlightsAndLimits:
      '極低認知負擔，適合無電費單時快速破冰；不含儲能建置、TOU 時間電價套利或日選時段型扣減。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: false,
  },
  {
    id: 'fortune-ess',
    name: '華城儲能效益試算（AFC／光儲配比）',
    provider: '華城電機（華城儲能）',
    category: 'taiwan_vendor',
    accessLabel: '免費公開免登入',
    accessTone: 'free',
    url: 'https://www.fortune-ess.com.tw/irr',
    inputsAndDimensions:
      '表前輔助服務（sReg / dReg / E-dReg，1–200 MW）與光儲配比估算，輸出 10 年 IRR（%）。',
    highlightsAndLimits:
      '屬表前 AFC 定位，不支援工廠表後 TOU 與日選 DR；未公開算式假設，反面印證「玻璃盒透明算式」對業務信任的重要性。',
    supportsHighVoltage: false,
    supportsDr: false,
    supportsPrintProposal: false,
  },
  {
    id: 'depower-tou',
    name: '時間電價電費試算器（附 Powerwall 試算）＆ OptiPower',
    provider: '崧象智能 DEPower ／ OptiPower',
    category: 'taiwan_vendor',
    accessLabel: '免費公開免登入',
    accessTone: 'free',
    url: 'https://www.de-power.com.tw/blogs/%E7%89%B9%E6%96%AF%E6%8B%89tesla-powerall%E5%AE%89%E8%A3%9D%E7%B4%B0%E7%AF%80%E5%B0%88%E6%AC%84/time-of-use-electricity-calculator-taiwan',
    secondaryUrl: {
      label: 'OptiPower 低壓契約優化',
      url: 'https://www.optipower.tw/',
    },
    inputsAndDimensions:
      '雖以住商表燈／低壓為主，但具備改值即時重算、顆數邊際效益表、一鍵複製試算摘要與完整台電 114/10/01 假設揭露。',
    highlightsAndLimits:
      '台灣前端互動試算 UX 細節典範，本工具已借鏡其即時試算、一鍵複製摘要與誠實假設揭露設計。',
    supportsHighVoltage: false,
    supportsDr: false,
    supportsPrintProposal: false,
  },

  // 3. 國際知名工商業儲能（C&I BESS）評估／試算平台
  {
    id: 'energy-solutions-sim',
    name: 'Energy Solutions Industrial BESS Simulator (v3.3)',
    provider: 'Energy Solutions',
    category: 'international',
    accessLabel: '免費公開免登入',
    accessTone: 'free',
    url: 'https://energy-solutions.co/tools/industrial-bess-simulator',
    inputsAndDimensions:
      '支援 8,760h CSV 或 1-Shift/2-Shift/24/7 合成曲線、RTE/SoC/衰減/WACC、輸出年淨節費、10 年 NPV、LCOS 與 24h 削峰／龍捲風敏感度圖。',
    highlightsAndLimits:
      '國際免費公開 Web 工具 UX 最高標竿：具備「玻璃盒可稽核計算軌跡」、A/B 鎖定對比、複製分享連結與列印規格書。',
    supportsHighVoltage: true,
    supportsDr: false,
    supportsPrintProposal: true,
  },
  {
    id: 'nlr-reopt',
    name: 'NLR（原 NREL）REopt Web Tool',
    provider: '美國能源部國家實驗室（NLR）',
    category: 'international',
    accessLabel: '免費公開免登入（含開源／API）',
    accessTone: 'free',
    url: 'https://reopt.nlr.gov/tool',
    secondaryUrl: {
      label: '國際場域使用說明',
      url: 'https://reopt.nlr.gov/tool/international-guidance',
    },
    inputsAndDimensions:
      '以 MILP 線性規劃求解最佳光儲／儲能容量與生命週期成本（LCC），內建 16/5 兩班制與 24/7 三班制標準負載範本及可摺疊進階輸入區。',
    highlightsAndLimits:
      '權威國家級開源引擎；非美國場域需手動輸入自訂分時電價，適合與台灣在地化快速工具互補。',
    supportsHighVoltage: true,
    supportsDr: false,
    supportsPrintProposal: true,
  },
  {
    id: 'etb-developer',
    name: 'Energy Toolbase — ETB Developer',
    provider: 'Energy Toolbase Software Inc.',
    category: 'international',
    accessLabel: '商業 SaaS（14 天免費試用）',
    accessTone: 'saas',
    url: 'https://www.energytoolbase.com/solutions/etb-developer/',
    secondaryUrl: {
      label: '提案總覽頁介紹',
      url: 'https://www.energytoolbase.com/blog/project-development/new-etb-developer-proposal-features-proposal-summary-page-and-document-templates/',
    },
    inputsAndDimensions:
      '維護逾 120,000 套電價資料庫，整合硬體規格與 EMS 數位雙生，執行削峰＋TOU 套利＋DR 價值疊加及金融報價。',
    highlightsAndLimits:
      '全球 C&I 光儲業務成交簡報標竿，以「多方案並排總覽頁」與白標互動提案最受業務推崇。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: true,
  },
  {
    id: 'homer-grid',
    name: 'UL Solutions — HOMER Grid',
    provider: 'UL Solutions',
    category: 'international',
    accessLabel: '商業訂閱軟體（提供試用）',
    accessTone: 'saas',
    url: 'https://homerenergy.com/homer-grid',
    secondaryUrl: {
      label: 'UL 官方產品頁',
      url: 'https://www.ul.com/software/homer-grid',
    },
    inputsAndDimensions:
      '專精併網型表後 C&I 儲能、光儲與 EV 充電最佳化，涵蓋季節性 TOU、需量費削峰、停電韌性權衡與電費帳單前後還原報告。',
    highlightsAndLimits:
      '強調先讓客戶核對「現況月帳單還原準確度」，再展示導入儲能後的月帳單節費拆解，有效提升決策信任。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: true,
  },
  {
    id: 'bslbatt-highjoule',
    name: 'BSLBATT ROI Calculator ＆ HighJoule 30 秒選型器',
    provider: 'BSLBATT ／ HighJoule',
    category: 'international',
    accessLabel: '免費公開免登入',
    accessTone: 'free',
    url: 'https://www.bsl-battery.com/news/commercial-battery-storage-roi-calculator',
    secondaryUrl: {
      label: 'HighJoule C&I 選型器',
      url: 'https://senergy-solar.com/sizing/',
    },
    inputsAndDimensions:
      'BSLBATT 採「基本 5 欄＋進階參數摺疊」快速呈現首年收益拆解；HighJoule 支援 1 vs 2 循環切換並直接換算標準機櫃台數（如 261 kWh/125 kW）。',
    highlightsAndLimits:
      '極佳的漸進式揭露與規格具象化範例，適合業務於 30 秒內讓廠務主管感知系統實體規模。',
    supportsHighVoltage: true,
    supportsDr: false,
    supportsPrintProposal: false,
  },
  {
    id: 'tesla-megapack',
    name: 'Tesla Megapack Configurator ＆ Fluence IQ / Gridcog / RatedPower / NLR SAM',
    provider: 'Tesla ／ Fluence ／ Gridcog ／ Enverus ／ NLR',
    category: 'international',
    accessLabel: 'Tesla & SAM 免費／其餘商業 SaaS',
    accessTone: 'free',
    url: 'https://www.tesla.com/megapack/design',
    secondaryUrl: {
      label: 'Gridcog BESS 平台',
      url: 'https://www.gridcog.com/technologies/battery-energy-storage-systems-bess',
    },
    inputsAndDimensions:
      'Tesla 4 欄即時選配 2h/4h 功率與能量（附 RTE 92%–93.7% 規格）；Fluence IQ（Mosaic/Nispera）、Gridcog、RatedPower 與 NLR SAM 則涵蓋進階多市場競標、場地佈局與電化學衰減模擬。',
    highlightsAndLimits:
      '展現從極簡硬體規格視覺化（Tesla）到反黑箱回測驗證（Gridcog）的國際多元生態系。',
    supportsHighVoltage: true,
    supportsDr: true,
    supportsPrintProposal: false,
  },
];

export const TAIWAN_OFFLINE_VENDORS_CHECKED: UnlistedVendorNote[] = [
  {
    vendor: '台達電子（Delta）',
    url: 'https://www.deltaww.com/campaign/EnergyStorageSystem/',
    note: '內含模擬預測與投報試算方案，惟公開網頁「系統選型評估」屬線下詢價表單。',
  },
  {
    vendor: '盛齊綠能（Billion Watts）',
    url: 'https://www.billionwatts.com.tw/battery-energy-storage-system-ess',
    note: '展示工商一體櫃（如 125 kW / 261 kWh）規格與建置實績，無公開自助試算器。',
  },
  {
    vendor: '精誠資訊（SYSTEX）',
    url: 'https://tw.systex.com/esg-ai-platform/',
    note: '提供 EnVision360 能源管理與 ESG 平台及儲能節費顧問合作，無公開對外線上試算頁。',
  },
  {
    vendor: '聯齊科技（NextDrive）',
    url: 'https://www.nextdrive.io/esg-ems/',
    note: '以 B2B AI 能源管理系統（多據點比較、節電可視化）為主，無公開試算器。',
  },
  {
    vendor: '聚恆科技（Hengs）／翰可能源（Senergy）',
    url: 'https://www.hengs.com/behind-the-meter.html',
    note: '以表後儲能統包與工程現場勘查評估為主，由團隊線下進行財務試算。',
  },
];
