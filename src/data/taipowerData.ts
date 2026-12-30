export type VoltageType = 'high_voltage' | 'extra_high_voltage';
export type ShiftType = 'two_shift' | 'three_shift';
export type CalendarYear = 2026 | 2027;
export type MethodologyMode = 'strict_engineering' | 'sales_quick';
export type DrScenarioMode = 'golden_95' | 'steady_80' | 'reduced_60';

export interface DemandChargeSchedule {
  regular: { summer: number; nonSummer: number };
  semiPeak: { summer: number; nonSummer: number };
  saturdaySemiPeak: { summer: number; nonSummer: number };
  offPeak: { summer: number; nonSummer: number };
}

export interface EnergyChargeSchedule {
  summer: {
    peak: number;
    semiPeak: number;
    offPeak: number;
    saturdaySemiPeak: number;
    sundayOffPeak: number;
  };
  nonSummer: {
    peak: null;
    semiPeak: number;
    offPeak: number;
    saturdaySemiPeak: number;
    sundayOffPeak: number;
  };
}

export interface TariffPlan {
  id: VoltageType;
  label: string;
  shortLabel: string;
  voltageLevels: string;
  demandCharges: DemandChargeSchedule;
  energyCharges: EnergyChargeSchedule;
}

export interface DrMonthlyCalendar {
  month: number;
  label: string;
  executionDays: number;
  summerOverlapDays: number;
  nonSummerOverlapDays: number;
  excludedWeekdaysNote: string;
}

export interface YearCalendarData {
  year: CalendarYear;
  rocYear: number;
  label: string;
  summer: {
    periodLabel: string;
    totalDays: number;
    arbitrageWorkdays: number;
    regularSaturdays: number;
    sundayAndOffPeakHolidays: number;
    weekdayOffPeakHolidaysDetail: string;
  };
  nonSummer: {
    periodLabel: string;
    totalDays: number;
    arbitrageWorkdays: number;
    regularSaturdays: number;
    sundayAndOffPeakHolidays: number;
    weekdayOffPeakHolidaysDetail: string;
  };
  annualTotal: {
    totalDays: number;
    arbitrageWorkdays: number;
    regularSaturdays: number;
    sundayAndOffPeakHolidays: number;
  };
  drMonths: DrMonthlyCalendar[];
  drTotalDays: number;
  drCoreSummerDays: number;
  drSummerOverlapTotal: number;
  drNonSummerOverlapTotal: number;
}

export interface OfficialReferenceLink {
  id: string;
  category: 'tariff' | 'dr' | 'engineering';
  title: string;
  issuer: string;
  dateOrRef: string;
  url: string;
}

export interface FactoryPreset {
  id: string;
  name: string;
  badge: string;
  companyName: string;
  contractCapacityKw: number;
  voltageType: VoltageType;
  shiftType: ShiftType;
  description: string;
}

export const TARIFF_METADATA = {
  effectiveDateLabel: '114 年 10 月 1 日起實施（115/12/16 決議不調整）',
  approvalReference:
    '經濟部 114.11.17 經授能字第11400334600號函備查詳細電價表；115.12.16 第 3 次電價費率審議會正式決議 115 年下半年電價不調整',
  verifiedDate: '2026 年 12 月 29 日（民國 115 年 12 月 29 日）',
  summerPeriod: '5 月 16 日 ～ 10 月 15 日（共 153 日）',
  nonSummerPeriod: '10 月 16 日 ～ 翌年 5 月 15 日（平年 212 日）',
  vatIncludedNote: '台電公告單價均內含 5% 營業稅；高壓／特高壓一般產業主表單價自 113/10/16 起維持不變。',
  offPeakFreeQuotaRule:
    '三段式用戶之「週六半尖峰契約＋離峰契約」在「（經常契約＋半尖峰契約）× 0.5」範圍內免計收基本電費，惟仍須事前向台電申請訂定離峰契約容量。',
  overContractRule:
    '最高需量採 15 分鐘平均需量計算；超出契約容量 10% 以內按契約單價 2 倍計收，超出 10% 以上按 3 倍計收。',
  newlyAddedOffPeakHolidays: [
    '小年夜（農曆除夕前 1 日）',
    '教師節／孔子誕辰紀念日（9 月 28 日）',
    '臺灣光復紀念日（10 月 25 日）',
    '行憲紀念日（12 月 25 日）',
  ],
} as const;

export const TARIFF_PLANS: Record<VoltageType, TariffPlan> = {
  high_voltage: {
    id: 'high_voltage',
    label: '高壓三段式時間電價（尖峰時間固定）',
    shortLabel: '高壓三段',
    voltageLevels: '11.4 kV / 22.8 kV（一般經常契約 100 kW 以上）',
    demandCharges: {
      regular: { summer: 223.6, nonSummer: 166.9 },
      semiPeak: { summer: 166.9, nonSummer: 166.9 },
      saturdaySemiPeak: { summer: 44.7, nonSummer: 33.3 },
      offPeak: { summer: 44.7, nonSummer: 33.3 },
    },
    energyCharges: {
      summer: {
        peak: 9.39,
        semiPeak: 5.85,
        offPeak: 2.53,
        saturdaySemiPeak: 2.6,
        sundayOffPeak: 2.53,
      },
      nonSummer: {
        peak: null,
        semiPeak: 5.47,
        offPeak: 2.32,
        saturdaySemiPeak: 2.41,
        sundayOffPeak: 2.32,
      },
    },
  },
  extra_high_voltage: {
    id: 'extra_high_voltage',
    label: '特高壓三段式時間電價（尖峰時間固定）',
    shortLabel: '特高壓三段',
    voltageLevels: '69 kV / 161 kV / 345 kV',
    demandCharges: {
      regular: { summer: 217.3, nonSummer: 160.6 },
      semiPeak: { summer: 160.6, nonSummer: 160.6 },
      saturdaySemiPeak: { summer: 43.4, nonSummer: 32.1 },
      offPeak: { summer: 43.4, nonSummer: 32.1 },
    },
    energyCharges: {
      summer: {
        peak: 8.69,
        semiPeak: 5.38,
        offPeak: 2.4,
        saturdaySemiPeak: 2.5,
        sundayOffPeak: 2.4,
      },
      nonSummer: {
        peak: null,
        semiPeak: 5.03,
        offPeak: 2.18,
        saturdaySemiPeak: 2.31,
        sundayOffPeak: 2.18,
      },
    },
  },
};

export const TIME_BAND_DEFINITIONS = {
  summerWeekday: {
    peak: { label: '尖峰時間', range: '16:00～22:00', hours: 6 },
    semiPeak: { label: '半尖峰時間', range: '09:00～16:00、22:00～24:00', hours: 9 },
    offPeak: { label: '離峰時間', range: '00:00～09:00', hours: 9 },
  },
  nonSummerWeekday: {
    peak: { label: '尖峰時間', range: '（無尖峰時段）', hours: 0 },
    semiPeak: { label: '半尖峰時間', range: '06:00～11:00、14:00～24:00', hours: 15 },
    offPeak: { label: '離峰時間', range: '00:00～06:00、11:00～14:00', hours: 9 },
  },
  saturday: {
    summerSemiPeak: '09:00～24:00（15h）',
    summerOffPeak: '00:00～09:00（9h）',
    nonSummerSemiPeak: '06:00～11:00、14:00～24:00（15h）',
    nonSummerOffPeak: '00:00～06:00、11:00～14:00（9h）',
  },
} as const;

export const CALENDAR_DATA: Record<CalendarYear, YearCalendarData> = {
  2026: {
    year: 2026,
    rocYear: 115,
    label: '2026 年（民國 115 年）',
    summer: {
      periodLabel: '5/16～10/15',
      totalDays: 153,
      arbitrageWorkdays: 106,
      regularSaturdays: 21,
      sundayAndOffPeakHolidays: 26,
      weekdayOffPeakHolidaysDetail:
        '端午 6/19(五)、中秋 9/25(五)、教師節 9/28(一)（註：國慶 10/10 逢週六轉離峰日；10/9 補假於時間電價表仍屬平日）',
    },
    nonSummer: {
      periodLabel: '1/1～5/15、10/16～12/31',
      totalDays: 212,
      arbitrageWorkdays: 144,
      regularSaturdays: 27,
      sundayAndOffPeakHolidays: 41,
      weekdayOffPeakHolidaysDetail:
        '元旦 1/1(四)、除夕～初四 2/16～2/20(一～五)、勞動節 5/1(五)、行憲紀念日 12/25(五)',
    },
    annualTotal: {
      totalDays: 365,
      arbitrageWorkdays: 250,
      regularSaturdays: 48,
      sundayAndOffPeakHolidays: 67,
    },
    drMonths: [
      { month: 5, label: '5 月', executionDays: 20, summerOverlapDays: 10, nonSummerOverlapDays: 10, excludedWeekdaysNote: '5/1（五）勞動節' },
      { month: 6, label: '6 月', executionDays: 21, summerOverlapDays: 21, nonSummerOverlapDays: 0, excludedWeekdaysNote: '6/19（五）端午節' },
      { month: 7, label: '7 月', executionDays: 23, summerOverlapDays: 23, nonSummerOverlapDays: 0, excludedWeekdaysNote: '無' },
      { month: 8, label: '8 月', executionDays: 21, summerOverlapDays: 21, nonSummerOverlapDays: 0, excludedWeekdaysNote: '無' },
      { month: 9, label: '9 月', executionDays: 20, summerOverlapDays: 20, nonSummerOverlapDays: 0, excludedWeekdaysNote: '9/25（五）中秋節、9/28（一）教師節' },
      { month: 10, label: '10 月', executionDays: 20, summerOverlapDays: 10, nonSummerOverlapDays: 10, excludedWeekdaysNote: '10/9（五）國慶補假、10/26（一）光復節補假' },
    ],
    drTotalDays: 125,
    drCoreSummerDays: 85,
    drSummerOverlapTotal: 105,
    drNonSummerOverlapTotal: 20,
  },
  2027: {
    year: 2027,
    rocYear: 116,
    label: '2027 年（民國 116 年）',
    summer: {
      periodLabel: '5/16～10/15',
      totalDays: 153,
      arbitrageWorkdays: 107,
      regularSaturdays: 21,
      sundayAndOffPeakHolidays: 25,
      weekdayOffPeakHolidaysDetail:
        '端午 6/9(三)、中秋 9/15(三)、教師節 9/28(二)（註：國慶 10/10 逢週日）',
    },
    nonSummer: {
      periodLabel: '1/1～5/15、10/16～12/31',
      totalDays: 212,
      arbitrageWorkdays: 143,
      regularSaturdays: 28,
      sundayAndOffPeakHolidays: 41,
      weekdayOffPeakHolidaysDetail:
        '元旦 1/1(五)、小年夜 2/4(四)、除夕 2/5(五)、初三～初五 2/8～2/10(一～三)、清明 4/5(一)、光復節 10/25(一)',
    },
    annualTotal: {
      totalDays: 365,
      arbitrageWorkdays: 250,
      regularSaturdays: 49,
      sundayAndOffPeakHolidays: 66,
    },
    drMonths: [
      { month: 5, label: '5 月', executionDays: 21, summerOverlapDays: 11, nonSummerOverlapDays: 10, excludedWeekdaysNote: '5/1 逢週六（補假在 4/30）' },
      { month: 6, label: '6 月', executionDays: 21, summerOverlapDays: 21, nonSummerOverlapDays: 0, excludedWeekdaysNote: '6/9（三）端午節' },
      { month: 7, label: '7 月', executionDays: 22, summerOverlapDays: 22, nonSummerOverlapDays: 0, excludedWeekdaysNote: '無' },
      { month: 8, label: '8 月', executionDays: 22, summerOverlapDays: 22, nonSummerOverlapDays: 0, excludedWeekdaysNote: '無' },
      { month: 9, label: '9 月', executionDays: 20, summerOverlapDays: 20, nonSummerOverlapDays: 0, excludedWeekdaysNote: '9/15（三）中秋節、9/28（二）教師節' },
      { month: 10, label: '10 月', executionDays: 19, summerOverlapDays: 10, nonSummerOverlapDays: 9, excludedWeekdaysNote: '10/11（一）國慶補假、10/25（一）光復節' },
    ],
    drTotalDays: 125,
    drCoreSummerDays: 85,
    drSummerOverlapTotal: 106,
    drNonSummerOverlapTotal: 19,
  },
};

export const DR_DAILY_PROGRAM = {
  programName: '需量反應負載管理措施 — 計畫性調整用電措施「日選時段型（4 小時）」',
  effectiveDateLabel: '115 年 2 月 1 日起實施',
  approvalReference:
    '經濟部 115.01.05 經能字第11458004040號函同意備查；台電 115.01.20 電業字第1158003270號公告實施',
  amendmentHighlight:
    '115/2/1 現行版維持費率、時段與階梯比率不變，唯一修正為配合《紀念日及節日實施條例》將「補假日」比照離峰日自執行抑低日與 CBL 計算排除。',
  minRegularContractKw: 100,
  minCurtailmentContractKw: 20,
  eligibleMonths: [5, 6, 7, 8, 9, 10] as const,
  eligiblePeriodLabel: '每年 5 月 1 日 ～ 10 月 31 日（按月申請，非 5～10 月不可參加）',
  fourHourFixedWindow: '16:00～20:00（固定不可更改）',
  fourHourDurationHours: 4,
  fourHourBaseRateNtdPerKwh: 1.84,
  maxExecutionRatePct: 120.0,
  goldenContractRatio: 0.89,
  goldenContractRangeLabel: '88%～90%',
  hasDemandChargeDeduction: false,
  hasNonCompliancePenalty: false,
  subOptions: [
    {
      hours: 2,
      label: '連續抑低 2 小時',
      window: '18:00～20:00',
      baseRate: 2.47,
      bonusRate: 2.964,
      isActiveModel: false,
    },
    {
      hours: 4,
      label: '連續抑低 4 小時（本工具模型）',
      window: '16:00～20:00',
      baseRate: 1.84,
      bonusRate: 2.208,
      isActiveModel: true,
    },
    {
      hours: 6,
      label: '連續抑低 6 小時',
      window: '16:00～22:00（批次生產為 15:30～21:30）',
      baseRate: 1.69,
      bonusRate: 2.028,
      isActiveModel: false,
    },
  ],
  deductionTiers: [
    {
      rangeLabel: 'x < 60%',
      minPct: 0,
      maxPct: 59.9,
      multiplierPct: 0,
      multiplier: 0.0,
      effectiveRate4h: 0.0,
      note: '未達最低門檻，當日無扣減（無罰款，不影響其他日）',
    },
    {
      rangeLabel: '60% ≤ x < 80%',
      minPct: 60,
      maxPct: 79.9,
      multiplierPct: 80,
      multiplier: 0.8,
      effectiveRate4h: 1.472,
      note: '達標折減級距（1.84 × 80%）',
    },
    {
      rangeLabel: '80% ≤ x < 95%',
      minPct: 80,
      maxPct: 94.9,
      multiplierPct: 100,
      multiplier: 1.0,
      effectiveRate4h: 1.84,
      note: '標準扣減級距（1.84 × 100%）',
    },
    {
      rangeLabel: '95% ≤ x ≤ 120%',
      minPct: 95,
      maxPct: 120,
      multiplierPct: 120,
      multiplier: 1.2,
      effectiveRate4h: 2.208,
      note: '滿額獎勵級距（1.84 × 120%）；認列上限為 1.2 × 約定抑低契約容量',
    },
  ],
  cblSummary:
    '基準用電容量 CBL = min(經常契約容量, 前 20 個有效基準日 16:00–20:00 平均 15 分鐘需量 + 負載調整因子 LAF)；其中 LAF = max(0, 當日 22:00–24:00 平均需量 − 前 20 日 22:00–24:00 平均需量)。',
  officialExample: {
    source: '台電業務處 115 年 4 月 28 日《需量反應負載管理措施簡介》第 7 頁',
    condition: '高壓用戶，8 月選用日選時段型 4h（16:00–20:00），經常契約 2,000 kW，約定抑低契約 1,000 kW，執行率 80%（扣減比率 100%）',
    dailyFormula: '1,000 × 80% × 4 × 1.84 × 100% = 5,888 元／日',
    monthlyFormula: '5,888 × 22 工作日 = 129,536 元／月',
    bonusComparison: '若同案達成 100% 執行率（≥95% 享 120% 扣減比率）：1,000 × 100% × 4 × 1.84 × 120% = 8,832 元／日，全期 125 日達 1,104,000 元／年',
  },
  compatibility: {
    stackable: [
      '台電高壓／特高壓三段式（固定／可變動）、二段式、批次生產時間電價套利（完全可合法疊加）',
      '擇一搭配：彈性反應型（重疊時段扣除原約定抑低量）或電力交易平台輔助服務（如即時備轉）',
    ],
    mutuallyExclusive: [
      '月選 8 日型（當月嚴格互斥）',
      '保證反應型、需量競價（經濟型／可靠型／聯合型）',
      '再生能源義務用戶儲能調整用電措施（義務時數型／累進回饋型）',
    ],
  },
} as const;

export const MOEA_SUBSIDY_INFO = {
  programName: '經濟部能源署《產業儲能設備設置補助要點》',
  subsidyPerMwhNtd: 5_000_000,
  maxSubsidizedMwh: 10,
  maxTotalSubsidyNtd: 50_000_000,
  maxCostRatio: 0.5,
  summaryText: '每 MWh 補助 500 萬元，單一對象上限 10 MWh（最高 5,000 萬元），且補助比例最高不超過建置費 50%（實際資格與撥款依能源署當期公告審查為準）。',
  sourceUrl: 'https://www.moeaea.gov.tw/ECW/populace/infographics/Infographics.aspx?menu_id=2828&info_id=78',
} as const;

export const STANDARD_CI_CABINETS = [
  {
    name: '標準液冷工商一體櫃',
    powerKw: 125,
    energyKwh: 261,
    specLabel: '125 kW / 261 kWh',
  },
  {
    name: '貨櫃式儲能（1 MWh 級）',
    powerKw: 500,
    energyKwh: 1000,
    specLabel: '500 kW / 1,000 kWh',
  },
  {
    name: '貨櫃式儲能（4h 長時型）',
    powerKw: 1000,
    energyKwh: 4000,
    specLabel: '1 MW / 4 MWh',
  },
] as const;

export const ENGINEERING_DEFAULTS = {
  formulaPowerRatio: 0.8,
  formulaHours: 4,
  formulaSafetyFactor: 0.9,
  defaultDodPct: 90,
  minDodPct: 80,
  maxDodPct: 95,
  defaultRtePct: 85,
  minRtePct: 80,
  maxRtePct: 92,
  twoShiftNonSummerCycles: 1.0 as const,
  threeShiftNonSummerCycles: 1.75 as const,
  twoShiftDegradationPct: 2.0,
  threeShiftDegradationPct: 2.5,
  minDegradationPct: 1.0,
  maxDegradationPct: 3.5,
  evaluationYears: 10,
  contractQuickOptions: [500, 1000, 2000, 5000] as const,
} as const;

export const FACTORY_PRESETS: FactoryPreset[] = [
  {
    id: 'precision_machinery',
    name: '精密機械廠',
    badge: '1,000 kW・兩班制',
    companyName: '範例：台灣精密機械廠',
    contractCapacityKw: 1000,
    voltageType: 'high_voltage',
    shiftType: 'two_shift',
    description: '高壓三段式、早晚兩班生產（~16h/日），深夜離峰充電裕度極佳，預設非夏月 1 充 1 放。',
  },
  {
    id: 'semiconductor_osat',
    name: '半導體封測廠',
    badge: '3,000 kW・三班制',
    companyName: '範例：先進半導體封測廠',
    contractCapacityKw: 3000,
    voltageType: 'high_voltage',
    shiftType: 'three_shift',
    description: '高壓三段式、24h 連續三班高基載，夏月 100% 吸收放電，預設啟用非夏月午間補電（1.75 充放）。',
  },
  {
    id: 'ehv_electronics',
    name: '特高壓電子廠',
    badge: '8,000 kW・特高壓三班',
    companyName: '範例：特高壓光電電子大廠',
    contractCapacityKw: 8000,
    voltageType: 'extra_high_voltage',
    shiftType: 'three_shift',
    description: '特高壓三段式（69/161 kV）、24h 三班連續運轉，適合貨櫃級長時儲能配置與離峰免費契約規劃。',
  },
];

export const OFFICIAL_REFERENCE_LINKS: OfficialReferenceLink[] = [
  {
    id: 'moea-115-12-16',
    category: 'tariff',
    title: '經濟部 115 年第 3 次電價費率審議會決議：115 年下半年電價不調整',
    issuer: '經濟部',
    dateOrRef: '2026/12/16 新聞稿',
    url: 'https://www.moea.gov.tw/MNS/populace/news/News.aspx?kind=1&menu_id=40&news_id=124874',
  },
  {
    id: 'moea-115-03-27',
    category: 'tariff',
    title: '經濟部 115 年第 1 次電價費率審議會決議：115 年上半年電價不調整',
    issuer: '經濟部',
    dateOrRef: '2026/03/27 新聞稿',
    url: 'https://www.moea.gov.tw/Mns/populace/news/News.aspx?kind=1&menu_id=40&news_id=122235',
  },
  {
    id: 'moea-114-09-19',
    category: 'tariff',
    title: '經濟部 114 年第 2 次電價費率審議會決議：產業電價不調整',
    issuer: '經濟部',
    dateOrRef: '2025/09/19 新聞稿',
    url: 'https://www.moea.gov.tw/MNS/populace/news/News.aspx?kind=1&menu_id=40&news_id=120519',
  },
  {
    id: 'tpc-tariff-detail',
    category: 'tariff',
    title: '台灣電力公司《各類電價表及計算範例（114 年 10 月 1 日起實施）》PDF',
    issuer: '台灣電力公司',
    dateOrRef: '114.11.17 經授能字第11400334600號函備查',
    url: 'https://www.taipower.com.tw/media/tk1ph2y3/%E5%90%84%E9%A1%9E%E9%9B%BB%E5%83%B9%E8%A1%A8%E5%8F%8A%E8%A8%88%E7%AE%97%E7%AF%84%E4%BE%8B.pdf',
  },
  {
    id: 'tpc-tariff-summary',
    category: 'tariff',
    title: '台灣電力公司《簡要電價表（114 年 10 月 1 日起實施）》PDF',
    issuer: '台灣電力公司',
    dateOrRef: '114/10/01 生效',
    url: 'https://www.taipower.com.tw/media/dhuhrppu/%E7%B0%A1%E8%A6%81%E9%9B%BB%E5%83%B9%E8%A1%A8.pdf?mediaDL=true',
  },
  {
    id: 'tpc-calendar-115-116',
    category: 'tariff',
    title: '台灣電力公司《最近兩年時間電價日曆表（115 年／116 年）》PDF',
    issuer: '台灣電力公司',
    dateOrRef: '114/8/26 及 115/7/2 製',
    url: 'https://www.taipower.com.tw/media/c4al2pqn/%E6%9C%80%E8%BF%91%E5%85%A9%E5%B9%B4%E6%99%82%E9%96%93%E9%9B%BB%E5%83%B9%E6%97%A5%E6%9B%86%E8%A1%A8.pdf?mediaDL=true',
  },
  {
    id: 'tpc-dr-announcement',
    category: 'dr',
    title: '修正「需量反應負載管理措施」，自 115 年 2 月 1 日起實施（官方公告頁）',
    issuer: '台灣電力公司',
    dateOrRef: '115.01.20 電業字第1158003270號',
    url: 'https://www.taipower.com.tw/2289/2323/2338/66270/normalPost',
  },
  {
    id: 'tpc-dr-115-pdf',
    category: 'dr',
    title: '《需量反應負載管理措施（115 年 2 月 1 日起實施）》官方條文 PDF',
    issuer: '台灣電力公司',
    dateOrRef: '115.01.05 經能字第11458004040號函備查',
    url: 'https://www.taipower.com.tw/media/psaij5qr/%E9%9C%80%E9%87%8F%E5%8F%8D%E6%87%89%E8%B2%A0%E8%BC%89%E7%AE%A1%E7%90%86%E6%8E%AA%E6%96%BD(115%E5%B9%B42%E6%9C%881%E6%97%A5%E8%B5%B7%E5%AF%A6%E6%96%BD).pdf',
  },
  {
    id: 'tpc-dr-115-briefing',
    category: 'dr',
    title: '115 年台電業務處《需量反應負載管理措施簡介》（含日選時段型 4h 官方試算案例）PDF',
    issuer: '台灣電力公司業務處負載管理組',
    dateOrRef: '115/04/28',
    url: 'https://demo2024.taipower.com.tw/media/vfgbx2cx/%E8%B2%A0%E8%BC%89%E7%AE%A1%E7%90%86%E6%A5%AD%E5%8B%99%E6%8E%A8%E5%8B%95%E4%BB%8B%E7%B4%B9.pdf?mediaDL=true',
  },
  {
    id: 'tpc-dr-zone',
    category: 'dr',
    title: '台電負載管理專區 — 相關規定與實施成效',
    issuer: '台灣電力公司',
    dateOrRef: '115/02/01 版',
    url: 'https://www.taipower.com.tw/2289/2406/2420/2427/12036/',
  },
  {
    id: 'moeaea-subsidy',
    category: 'engineering',
    title: '經濟部能源署《產業儲能設備設置補助要點》懶人包（每 MWh 補助 500 萬元）',
    issuer: '經濟部能源署',
    dateOrRef: '2026 年公告',
    url: 'https://www.moeaea.gov.tw/ECW/populace/infographics/Infographics.aspx?menu_id=2828&info_id=78',
  },
  {
    id: 'tpc-hvcs',
    category: 'engineering',
    title: '台電高壓用戶服務入口網站（HVCS）— 15 分鐘 AMI 需量匯出與官方診斷',
    issuer: '台灣電力公司',
    dateOrRef: '須工商憑證登入',
    url: 'https://service.taipower.com.tw/hvcs/',
  },
  {
    id: 'nrel-atb',
    category: 'engineering',
    title: 'NREL Annual Technology Baseline (ATB 2024/2025) — Commercial & Utility Battery Storage（AC-AC RTE 85% 基準）',
    issuer: 'NREL (NLR)',
    dateOrRef: '2024/2025',
    url: 'https://atb.nlr.gov/electricity/2024b/utility-scale_battery_storage',
  },
  {
    id: 'ember-2025',
    category: 'engineering',
    title: 'Ember Energy《How cheap is battery storage?》（LFP 年衰減 2.0% 與壽命基準）',
    issuer: 'Ember Energy',
    dateOrRef: '2025/12',
    url: 'https://ember-energy.org/latest-insights/how-cheap-is-battery-storage/',
  },
  {
    id: 'poxa-2026-1228',
    category: 'engineering',
    title: 'POXA Energy《表後儲能收益分析（二）：時間電價套利》與《需量反應收益組合》',
    issuer: 'POXA Energy',
    dateOrRef: '2026/12/21 & 2026/12/28',
    url: 'https://poxa.io/report/20261228',
  },
];
