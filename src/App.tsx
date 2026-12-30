import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  UtensilsCrossed,
  BookOpen,
  Package,
  Croissant,
  Soup,
  Settings,
  Lock,
  Unlock,
  Plus,
  BookmarkPlus,
  RotateCcw,
  Smartphone,
  Save,
  Undo2,
  ArrowLeftRight,
  Trash2,
  Search,
  X,
  Check,
  Copy,
  Download,
  Upload,
  CloudUpload,
  CloudDownload,
  Pencil,
  ArrowUpDown,
  Eye,
  EyeOff,
  ClipboardList,
  Activity,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Ruler,
  AlertCircle,
  Columns3,
  RefreshCw,
  Maximize2,
  CheckCircle2,
  AlertTriangle,
  TrendingDown,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ComposedChart,
  Line,
  Area,
  ReferenceLine,
  CartesianGrid,
} from 'recharts';

// ======================== TYPES ========================

type AppMode = 'cn' | 'toast';
type AppTab = 'recipe' | 'catalog' | 'pantry' | 'intake' | 'body' | 'me';
// 一级 5 格：配方 / 目录 / 食材库 / 摄入 / 身体；「热量」是配方页的分段二级；「我的」收进配方页的齿轮
type RecipeSub = 'recipe' | 'kcal';
// 身体页内只剩两屏：概览（含原规划内容）+ 详细表格（点概览「当前体重」进入）
// 左右滑动切页已取消：身体页就是一张长概览，纵向无限滚动
const BODY_SUB_ORDER = ['overview', 'records'] as const;
type BodySub = typeof BODY_SUB_ORDER[number];
// 摄入页「上次填的克数」记忆：键 dish:<id> / recipe:<kind>:<id> / ing:<kind>:<k_id>，仅存本机，不进云同步
const LAST_INTAKE_G_KEY = 'rm_intake_last_g';
const readLastIntakeG = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(LAST_INTAKE_G_KEY);
    const j = raw ? JSON.parse(raw) : null;
    return j && typeof j === 'object' ? (j as Record<string, string>) : {};
  } catch {
    return {};
  }
};
// 启动默认页：App 打开时先显示哪个底栏页签（配方细分中餐/烘焙，只存本机，不进云同步）
const DEFAULT_TAB_KEY = 'rm_default_tab';
const DEFAULT_TAB_OPTIONS: { id: string; label: string; tab: AppTab; mode?: AppMode }[] = [
  { id: 'recipe', label: '配方·中餐', tab: 'recipe', mode: 'cn' },
  { id: 'recipe:toast', label: '配方·烘焙', tab: 'recipe', mode: 'toast' },
  { id: 'catalog', label: '目录', tab: 'catalog' },
  { id: 'pantry', label: '食材库', tab: 'pantry' },
  { id: 'intake', label: '摄入', tab: 'intake' },
  { id: 'body', label: '身体', tab: 'body' },
];
const readDefaultEntry = () => {
  try {
    const raw = localStorage.getItem(DEFAULT_TAB_KEY);
    return DEFAULT_TAB_OPTIONS.find((o) => o.id === raw) || DEFAULT_TAB_OPTIONS[0];
  } catch {
    return DEFAULT_TAB_OPTIONS[0];
  }
};
const readDefaultTab = (): AppTab => readDefaultEntry().tab;
const readDefaultMode = (): AppMode => readDefaultEntry().mode || 'cn';
// 行内长按滑调克重时置位，滑动切页据此让位
const SLIDE_GATE = { active: false };
// 材料排序键：分类在食材库里的顺序 → 该分类内的库内顺序（未知项排到最后）
const ingRank = (cat: string | undefined, key: string, order: string[], libKeys: string[]) => {
  const ci = order.indexOf(cat || '');
  const ki = libKeys.indexOf(key);
  return [ci < 0 ? order.length : ci, ki < 0 ? 99999 : ki];
};
type CnStage = '主料' | '腌料' | '碗汁' | '油';
type SwapMode = 'weight' | 'kcal' | 'water' | 'fat' | 'sugar';

interface CnIng {
  k_id: string;
  n: string;
  cat: string;
  w: number;
  f: number;
  c: number;
  p: number;
  k: number;
  na: number;
  g: number;
  stage: string;
  main: boolean;
  salt: boolean;
  sugar: boolean;
  liq: boolean;
  addedSugar?: number;
  // 膳食纤维与微量营养素（每 100g；MICRO_REF 注入，也可由自定义食材填写）
  fb?: number;
  ca?: number;
  fe?: number;
  zn?: number;
  kp?: number;
  mgo?: number;
  vc?: number;
}

interface CnRecipeItem {
  key: string;
  g: number;
  stage: CnStage;
}

interface CnStep {
  time: string;
  title: string;
  desc: string;
}

interface CnRecipe {
  id: string;
  createdAt?: number;
  name: string;
  tag: string;
  seasonName: string;
  cookedW: number;
  splits: number;
  note: string;
  tips?: string[];
  items: { key: string; g: number; stage: string }[];
  steps: CnStep[];
  isCustom?: boolean;
}

interface ToastIng {
  k_id: string;
  n: string;
  cat: string;
  w: number;
  f: number;
  c: number;
  p: number;
  k: number;
  g: number;
  flour: boolean;
  liq: boolean;
  sugar: boolean;
  fat: boolean;
  salt: boolean;
  yeast: boolean;
  addedSugar?: number;
  // 膳食纤维与微量营养素（每 100g；MICRO_REF 注入，也可由自定义原料填写）
  fb?: number;
  ca?: number;
  fe?: number;
  zn?: number;
  kp?: number;
  mgo?: number;
  vc?: number;
}

interface ToastPrefExtra {
  key: string;
  g: number;
  unverified?: unknown;
}

interface ToastPref {
  kind: string;
  name: string;
  flourKey?: string;
  liquidKey?: string;
  yeastKey?: string;
  pct?: number;
  hydro?: number;
  lockF?: boolean;
  fg?: number;
  lockL?: boolean;
  lg?: number;
  lockY?: boolean;
  yg?: number;
  extras?: ToastPrefExtra[];
}

function cloneToastPrefs(prefs: ToastPref[]): ToastPref[] {
  return (prefs || []).map((pf) => ({
    ...pf,
    extras: pf.extras ? pf.extras.map((ex) => ({ ...ex })) : [],
  }));
}

function resolveToastPrefAmounts(pf: ToastPref, mainFlourG: number) {
  const flourG =
    pf.lockF && typeof pf.fg === 'number' && !Number.isNaN(pf.fg)
      ? Math.max(0, pf.fg)
      : mainFlourG > 0 && typeof pf.pct === 'number' && pf.pct > 0
      ? Math.max(0, (mainFlourG * pf.pct) / 100)
      : Math.max(0, pf.fg || 0);
  const liquidG =
    pf.lockL && typeof pf.lg === 'number' && !Number.isNaN(pf.lg)
      ? Math.max(0, pf.lg)
      : Math.max(0, flourG * (typeof pf.hydro === 'number' ? pf.hydro : 1));
  const yeastG =
    pf.yeastKey && pf.lockY && typeof pf.yg === 'number' && !Number.isNaN(pf.yg)
      ? Math.max(0, pf.yg)
      : pf.yeastKey && typeof pf.yg === 'number' && !Number.isNaN(pf.yg)
      ? Math.max(0, pf.yg)
      : 0;
  const extras = (pf.extras || [])
    .filter((ex) => ex && ex.key)
    .map((ex) => ({ ...ex, g: Math.max(0, Number(ex.g) || 0) }));
  const extrasG = extras.reduce((s, ex) => s + ex.g, 0);
  const totalG = flourG + liquidG + yeastG + extrasG;
  const actualHydroPct = flourG > 0 ? (liquidG * 100) / flourG : 0;
  return { flourG, liquidG, yeastG, extras, extrasG, totalG, actualHydroPct };
}

interface ToastRecipeItem {
  key: string;
  name: string;
  cat: string;
  g: number;
  note: string;
}

interface ToastRecipe {
  id: string;
  createdAt?: number;
  name: string;
  cat: string;
  tag: string;
  desc: string;
  boxes: number;
  items: ToastRecipeItem[];
  prefs: ToastPref[];
  isCustom?: boolean;
}

// ---- 安卓系统返回：模块级就挂好 window 钩子，保证 WebView 里一定存在 ----
// 原生 MainActivity.onBackPressed() 调 window.__rmHandleBack()：非首页回上一层，已在首页才退出 App。
const rmBackBridge: { handle: (() => void) | null } = { handle: null };
{
  const globalWin = window as unknown as {
    __rmHandleBack?: () => void;
    __rmBackBound?: boolean;
    AndroidSystemBars?: { exitApp?: () => void };
    Capacitor?: { Plugins?: { App?: { addListener?: (e: string, cb: () => void) => unknown } } };
  };
  globalWin.__rmHandleBack = () => {
    if (rmBackBridge.handle) {
      rmBackBridge.handle();
      return;
    }
    // 还没挂上应用内逻辑时，退回上一页兜底
    window.history.back();
  };
  if (!globalWin.__rmBackBound) {
    globalWin.__rmBackBound = true;
    const capApp = globalWin.Capacitor?.Plugins?.App;
    if (capApp && typeof capApp.addListener === 'function') {
      try {
        capApp.addListener('backButton', () => globalWin.__rmHandleBack?.());
      } catch {
        /* 非 Capacitor 环境忽略 */
      }
    }
  }
}

// 六餐：摄入页按这 6 个框分餐记录（未标餐的旧记录按时间就近归位）
type MealId = 'breakfast' | 'am' | 'lunch' | 'pm' | 'dinner' | 'night';
const MEAL_ORDER: { id: MealId; label: string }[] = [
  { id: 'breakfast', label: '早餐' },
  { id: 'am', label: '上午加餐' },
  { id: 'lunch', label: '午餐' },
  { id: 'pm', label: '下午加餐' },
  { id: 'dinner', label: '晚餐' },
  { id: 'night', label: '夜宵' },
];
const mealFromTs = (ts: number): MealId => {
  const h = new Date(ts).getHours();
  if (h < 10) return 'breakfast';
  if (h < 12) return 'am';
  if (h < 15) return 'lunch';
  if (h < 17) return 'pm';
  if (h < 21) return 'dinner';
  return 'night';
};

interface IntakeEntry {
  id: string;
  date: string;
  ts: number;
  name: string;
  g: number;
  kcal: number;
  c: number;
  p: number;
  f: number;
  fb?: number; // 膳食纤维 g
  sg?: number; // 添加糖 g
  na?: number; // 钠 mg
  ca?: number; // 钙 mg
  fe?: number; // 铁 mg
  zn?: number; // 锌 mg
  k?: number; // 钾 mg
  mgo?: number; // 镁 mg
  vc?: number; // 维生素 C mg
  src: 'manual' | 'dish' | 'recipe' | 'ing';
  dishId?: string;
  recipeId?: string;
  ingKey?: string;
  meal?: MealId;
}

// 成品熟重库：配方页「存成品」按实测熟重算出每 100g，中餐/烘焙共用同一份
interface DishItem {
  id: string;
  name: string;
  kind: 'cn' | 'toast';
  createdAt: number;
  cookedW: number;
  kcal: number;
  c: number;
  p: number;
  f: number;
  na?: number;
  fb?: number; // 膳食纤维 g（每 100g 熟重）
  ca?: number;
  fe?: number;
  zn?: number;
  k?: number; // 钾 mg
  mgo?: number;
  vc?: number;
  // 由食材库「长按换分类 → 成品熟重」转来时记录来源：删掉这张成品卡就把食材放回原分类
  fromIng?: { key: string; mode: 'cn' | 'toast'; cat: string };
}

// 成品库「手动添加 / 编辑」草稿：字段一律字符串，提交时统一转数字（0 视为未填）
interface DishDraft {
  id?: string;
  createdAt?: number;
  name: string;
  kind: 'cn' | 'toast';
  cookedW: string;
  kcal: string;
  c: string;
  p: string;
  f: string;
  na: string;
  fb: string;
  ca: string;
  fe: string;
  zn: string;
  k: string;
  mgo: string;
  vc: string;
}
const emptyDishDraft = (): DishDraft => ({
  name: '',
  kind: 'cn',
  cookedW: '',
  kcal: '',
  c: '',
  p: '',
  f: '',
  na: '',
  fb: '',
  ca: '',
  fe: '',
  zn: '',
  k: '',
  mgo: '',
  vc: '',
});
// 成品库「手动添加/编辑」时：填了总熟重就按整份口径输入，保存时折回每 100g
const dishRound2 = (v: number) => Math.round(v * 100) / 100;
const dishDraftFrom = (d: DishItem): DishDraft => {
  // 有熟重时把存储的每 100g 数值还原成「整份」数值，保证编辑往返不漂移
  const ratio = d.cookedW && d.cookedW > 0 ? d.cookedW / 100 : 1;
  const str = (v: number | undefined) => (v ? String(dishRound2(v * ratio)) : '');
  return {
    id: d.id,
    createdAt: d.createdAt,
    name: d.name,
    kind: d.kind,
    cookedW: d.cookedW ? String(d.cookedW) : '',
    kcal: str(d.kcal),
    c: str(d.c),
    p: str(d.p),
    f: str(d.f),
    na: str(d.na),
    fb: str(d.fb),
    ca: str(d.ca),
    fe: str(d.fe),
    zn: str(d.zn),
    k: str(d.k),
    mgo: str(d.mgo),
    vc: str(d.vc),
  };
};

// 微量元素：进度条用的固定键位（单位统一 mg）
type MicroKey = 'ca' | 'fe' | 'zn' | 'k' | 'mgo' | 'vc';
const MICROS: { key: MicroKey; label: string }[] = [
  { key: 'ca', label: '钙' },
  { key: 'fe', label: '铁' },
  { key: 'zn', label: '锌' },
  { key: 'k', label: '钾' },
  { key: 'mgo', label: '镁' },
  { key: 'vc', label: '维C' },
];

interface IntakeGoal {
  kcal: number;
  c: number;
  p: number;
  f: number;
  fb: number; // 膳食纤维 g
  sg: number; // 添加糖 g（上限）
  na: number; // 钠 mg（上限）
  ca: number;
  fe: number;
  zn: number;
  k: number;
  mgo: number;
  vc: number;
}

const EMPTY_INTAKE_GOAL: IntakeGoal = {
  kcal: 1850,
  c: 210,
  p: 120,
  f: 60,
  fb: 25,
  sg: 25,
  na: 2000,
  ca: 800,
  fe: 12,
  zn: 12.5,
  k: 2000,
  mgo: 330,
  vc: 100,
};

// 身体数据：目标由它推导（Mifflin-St Jeor / Katch-McArdle + 活动系数 + 缺口）
interface BodyProfile {
  sex: 'male' | 'female';
  age: number;
  height: number; // cm
  weight: number; // kg
  bf: number; // 体脂率 %，>0 时用 Katch-McArdle
  activity: 'low' | 'mid' | 'high'; // 1.375 / 1.55 / 1.725
  goal: 'cut' | 'keep' | 'bulk';
  cutRate: 'slow' | 'mid' | 'fast'; // 缺口 10% / 18% / 25%
  auto: boolean; // true: 目标随身体数据自动重算
}

const EMPTY_BODY_PROFILE: BodyProfile = {
  sex: 'male',
  age: 28,
  height: 167,
  weight: 57.3,
  bf: 13.2,
  activity: 'mid',
  goal: 'cut',
  cutRate: 'mid',
  auto: true,
};

const ACTIVITY_FACTOR: Record<BodyProfile['activity'], number> = { low: 1.375, mid: 1.55, high: 1.725 };
const CUT_DEFICIT: Record<BodyProfile['cutRate'], number> = { slow: 0.1, mid: 0.18, fast: 0.25 };

// 依据身体数据算 13 项目标 + 返回 BMR/TDEE 供界面展示
function calcTargets(p: BodyProfile): { goal: IntakeGoal; bmr: number; tdee: number; lbm: number } {
  const w = p.weight > 0 ? p.weight : 60;
  const h = p.height > 0 ? p.height : 170;
  const age = p.age > 0 ? p.age : 30;
  const lbm = p.bf > 0 ? w * (1 - p.bf / 100) : 0;
  // 有体脂优先 Katch-McArdle（基于去脂体重），否则 Mifflin-St Jeor
  const bmr = lbm > 0 ? 370 + 21.6 * lbm : p.sex === 'male' ? 10 * w + 6.25 * h - 5 * age + 5 : 10 * w + 6.25 * h - 5 * age - 161;
  const tdee = bmr * ACTIVITY_FACTOR[p.activity];
  const deficit = p.goal === 'cut' ? CUT_DEFICIT[p.cutRate] : p.goal === 'bulk' ? -0.1 : 0;
  let kcal = Math.round((tdee * (1 - deficit)) / 10) * 10;
  if (p.sex === 'male' && kcal < 1500) kcal = 1500;
  if (p.sex === 'female' && kcal < 1200) kcal = 1200;

  // 蛋白：减脂 2.0 g/kg、维持 1.6、增肌 1.8；脂肪 0.9/1.0 g/kg，不低于 0.5 g/kg；碳水吃剩余热量
  const protPerKg = p.goal === 'cut' ? 2.0 : p.goal === 'bulk' ? 1.8 : 1.6;
  const prot = Math.round(w * protPerKg * 10) / 10;
  const fatKg = p.goal === 'cut' ? 0.9 : 1.0;
  let fat = Math.round(w * fatKg * 10) / 10;
  if (fat < w * 0.5) fat = Math.round(w * 0.5 * 10) / 10;
  let carb = Math.round(((kcal - prot * 4 - fat * 9) / 4) * 10) / 10;
  if (carb < 0) carb = 0;
  while (carb === 0 && fat > w * 0.5 + 1) {
    fat = Math.round((fat - 1) * 10) / 10;
    carb = Math.round(((kcal - prot * 4 - fat * 9) / 4) * 10) / 10;
  }
  if (carb < 0) carb = 0;
  const kcalFinal = Math.round((prot * 4 + fat * 9 + carb * 4) / 10) * 10;

  const fb = Math.max(25, Math.round((kcalFinal * 14) / 1000)); // 14 g / 1000 kcal，不低于 25 g
  const sg = 25; // 添加糖：最好低于 25 g（国标上限 50 g）
  const na = 2000; // 钠 PI-NCD ≤ 2000 mg
  const ironFix = p.sex === 'female' ? 18 : 12;
  const znFix = p.sex === 'female' ? 7.5 : 12.5;
  const mgoFix = age < 30 ? 330 : 320;

  return {
    goal: {
      kcal: kcalFinal,
      c: carb,
      p: prot,
      f: fat,
      fb,
      sg,
      na,
      ca: 800,
      fe: ironFix,
      zn: znFix,
      k: 2000,
      mgo: mgoFix,
      vc: 100,
    },
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    lbm: Math.round(lbm * 10) / 10,
  };
}

// 摄入条目草稿（所有数值以字符串存，保存时再解析）
// 热量 = 碳×4 + 蛋×4 + 脂×9（三者全空时返回空串，交给手填）
const kcalFromMacros = (c: string, p: string, f: string): string => {
  if (!c.trim() && !p.trim() && !f.trim()) return '';
  const sum = (parseFloat(c) || 0) * 4 + (parseFloat(p) || 0) * 4 + (parseFloat(f) || 0) * 9;
  return sum > 0 ? String(Math.round(sum * 10) / 10) : '';
};

type IntakeGoalDraft = Record<keyof IntakeGoal, string>;

const goalDraftFromGoal = (g: IntakeGoal): IntakeGoalDraft => ({
  kcal: String(g.kcal),
  c: String(g.c),
  p: String(g.p),
  f: String(g.f),
  fb: String(g.fb),
  sg: String(g.sg),
  na: String(g.na),
  ca: String(g.ca),
  fe: String(g.fe),
  zn: String(g.zn),
  k: String(g.k),
  mgo: String(g.mgo),
  vc: String(g.vc),
});

interface IngOverride {
  c?: number;
  p?: number;
  f?: number;
  na?: number;
  g?: number;
  k?: number;
  addedSugar?: number;
  // 分类覆盖：普通分类名 = 换分组；DISH_ING_CAT = 已转为成品熟重（原食材不再出现在食材库/选料里）
  cat?: string;
  // 备选营养覆盖（每 100g）：纤维 g，钙/铁/锌/钾/镁/维C mg
  micro?: Partial<MicroRef>;
}

interface SlideHud {
  visible: boolean;
  label: string;
  value: number;
  x: number;
  y: number;
}

interface CnUndoSnap {
  label: string;
  sig: string;
  items: CnRecipeItem[];
  cookedW: number;
}

interface ToastUndoSnap {
  label: string;
  sig: string;
  items: ToastRecipeItem[];
  prefs?: ToastPref[];
  bakedW: number;
}

interface IntakeUndoSnap {
  label: string;
  sig: string;
  entries: IntakeEntry[];
}

// ======================== CONSTANTS & DATA ========================

const CN_STAGES: CnStage[] = ['主料', '腌料', '碗汁', '油'];
const CN_QUICK_STAGES: CnStage[] = ['主料', '腌料', '碗汁', '油'];

// 阶段配色：按用户上传的效果图取色（红 / 绿 / 蓝 / 橙），加料按钮仍是主题蓝，不跟阶段色
const STAGE_COLOR: Record<CnStage, string> = {
  主料: '#E73D3D',
  腌料: '#12B681',
  碗汁: '#2962EA',
  油: '#F29C0E',
};

const STAGE_DEFAULT_CAT: Record<CnStage, string | null> = {
  主料: '肉类',
  腌料: '调味料',
  碗汁: '调味料',
  油: '油脂',
};

const LS_KEY = 'recipe_master_react_v2_2_state';

const CN_LIB_BASE: Record<string, CnIng> = {"chickenbreast": {"k_id": "chickenbreast", "n": "鸡胸肉", "cat": "肉类", "w": 74.0, "f": 2.5, "c": 0.0, "p": 22.5, "k": 112.5, "na": 45.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "chickenleg": {"k_id": "chickenleg", "n": "鸡腿肉（去皮去骨）", "cat": "肉类", "w": 73.0, "f": 5.7, "c": 0.0, "p": 20.0, "k": 132.0, "na": 65.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "chickenleg_skinless_bonein": {"k_id": "chickenleg_skinless_bonein", "n": "鸡腿肉（去皮带骨）", "cat": "肉类", "w": 54.8, "f": 4.3, "c": 0.0, "p": 15.0, "k": 99.0, "na": 49.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "chickenleg_skinon_boneless": {"k_id": "chickenleg_skinon_boneless", "n": "鸡腿肉（带皮去骨）", "cat": "肉类", "w": 66.0, "f": 14.5, "c": 0.0, "p": 18.0, "k": 203.0, "na": 62.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "chickenleg_skinon_bonein": {"k_id": "chickenleg_skinon_bonein", "n": "鸡腿肉（带皮带骨）", "cat": "肉类", "w": 49.5, "f": 10.9, "c": 0.0, "p": 13.5, "k": 152.0, "na": 47.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "porklean": {"k_id": "porklean", "n": "猪瘦肉", "cat": "肉类", "w": 71.0, "f": 6.2, "c": 1.0, "p": 20.3, "k": 143.0, "na": 57.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "porkbelly": {"k_id": "porkbelly", "n": "五花肉", "cat": "肉类", "w": 55.0, "f": 30.8, "c": 0.0, "p": 14.1, "k": 333.0, "na": 55.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "beeflean": {"k_id": "beeflean", "n": "牛瘦肉", "cat": "肉类", "w": 68.0, "f": 5.5, "c": 1.2, "p": 21.3, "k": 145.0, "na": 58.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "porkloin": {"k_id": "porkloin", "n": "猪通脊", "cat": "肉类", "w": 71.0, "f": 7.9, "c": 0.0, "p": 20.2, "k": 154.0, "na": 45.0, "g": 500.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "porkfat": {"k_id": "porkfat", "n": "猪肥膘", "cat": "肉类", "w": 12.0, "f": 88.0, "c": 0.0, "p": 2.4, "k": 800.0, "na": 20.0, "g": 150.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": false}, "meat_saozi": {"k_id": "meat_saozi", "n": "豪华肉臊子", "cat": "肉类", "w": 55.0, "f": 16.9, "c": 11.4, "p": 15.4, "k": 255.0, "na": 1200.0, "g": 90.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "fishmeat": {"k_id": "fishmeat", "n": "鱼肉(巴沙/草鱼)", "cat": "水产", "w": 78.0, "f": 4.3, "c": 0.0, "p": 17.7, "k": 110.0, "na": 60.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "shrimp": {"k_id": "shrimp", "n": "虾仁", "cat": "水产", "w": 77.0, "f": 1.4, "c": 1.5, "p": 18.6, "k": 93.0, "na": 165.0, "g": 500.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "egg": {"k_id": "egg", "n": "鸡蛋", "cat": "蛋豆乳", "w": 75.2, "f": 10.0, "c": 0.7, "p": 12.6, "k": 144.0, "na": 131.0, "g": 50.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "eggwhite": {"k_id": "eggwhite", "n": "蛋白", "cat": "蛋豆乳", "w": 84.7, "f": 0.2, "c": 0.7, "p": 11.0, "k": 49.0, "na": 166.0, "g": 50.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "yolk": {"k_id": "yolk", "n": "蛋黄", "cat": "蛋豆乳", "w": 50.0, "f": 30.0, "c": 3.6, "p": 15.9, "k": 348.0, "na": 50.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "milk": {"k_id": "milk", "n": "牛奶", "cat": "蛋豆乳", "w": 87.7, "f": 4.5, "c": 5.5, "p": 4.0, "k": 78.5, "na": 44.0, "g": 100.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "milk40_cb": {"k_id": "milk40_cb", "n": "重百优选纯牛奶4.0", "cat": "蛋豆乳", "w": 86.0, "f": 4.5, "c": 5.5, "p": 4.0, "k": 78.0, "na": 55.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": true}, "tofu": {"k_id": "tofu", "n": "嫩豆腐", "cat": "蛋豆乳", "w": 89.0, "f": 4.5, "c": 2.4, "p": 4.0, "k": 66.1, "na": 7.0, "g": 300.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "tofugan": {"k_id": "tofugan", "n": "厚豆干", "cat": "蛋豆乳", "w": 67.0, "f": 7.4, "c": 8.3, "p": 15.8, "k": 163.5, "na": 126.0, "g": 150.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "carrot": {"k_id": "carrot", "n": "胡萝卜", "cat": "根茎类", "w": 88.2, "f": 0.2, "c": 8.8, "p": 1.0, "k": 39.0, "na": 69.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "onion": {"k_id": "onion", "n": "洋葱", "cat": "根茎类", "w": 89.0, "f": 0.2, "c": 9.0, "p": 1.1, "k": 40.0, "na": 4.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "mushroom": {"k_id": "mushroom", "n": "香菇(鲜)", "cat": "菌菇类", "w": 92.0, "f": 0.3, "c": 5.2, "p": 2.2, "k": 26.0, "na": 1.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "scallion": {"k_id": "scallion", "n": "小葱", "cat": "叶菜类", "w": 90.0, "f": 0.3, "c": 6.0, "p": 1.8, "k": 30.0, "na": 10.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "ginger": {"k_id": "ginger", "n": "姜", "cat": "调味料", "w": 87.0, "f": 0.8, "c": 8.0, "p": 1.3, "k": 41.0, "na": 14.0, "g": 15.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "garlic": {"k_id": "garlic", "n": "蒜", "cat": "调味料", "w": 63.0, "f": 0.2, "c": 27.0, "p": 4.5, "k": 128.0, "na": 17.0, "g": 15.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "cucumber": {"k_id": "cucumber", "n": "黄瓜", "cat": "瓜茄类", "w": 95.8, "f": 0.2, "c": 2.9, "p": 0.8, "k": 15.0, "na": 5.0, "g": 300.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "blackfungus": {"k_id": "blackfungus", "n": "黑木耳(干)", "cat": "菌菇类", "w": 10.7, "f": 1.5, "c": 65.7, "p": 12.1, "k": 335.0, "na": 49.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "potato": {"k_id": "potato", "n": "土豆", "cat": "根茎类", "w": 81.8, "f": 0.2, "c": 15.2, "p": 2.0, "k": 69.0, "na": 6.0, "g": 200.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "greenpepper": {"k_id": "greenpepper", "n": "青椒", "cat": "瓜茄类", "w": 93.0, "f": 0.2, "c": 5.4, "p": 1.0, "k": 22.0, "na": 3.0, "g": 250.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "pickledmustard": {"k_id": "pickledmustard", "n": "酸菜", "cat": "其他蔬菜", "w": 90.0, "f": 0.5, "c": 3.8, "p": 1.7, "k": 27.0, "na": 1800.0, "g": 400.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "enoki": {"k_id": "enoki", "n": "金针菇", "cat": "菌菇类", "w": 90.0, "f": 0.4, "c": 6.0, "p": 2.4, "k": 37.0, "na": 4.0, "g": 200.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "celtuce": {"k_id": "celtuce", "n": "莴笋", "cat": "根茎类", "w": 95.5, "f": 0.1, "c": 2.8, "p": 1.0, "k": 16.0, "na": 37.0, "g": 200.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "pickledginger": {"k_id": "pickledginger", "n": "酸姜", "cat": "其他蔬菜", "w": 88.0, "f": 0.2, "c": 6.5, "p": 1.0, "k": 32.0, "na": 1200.0, "g": 50.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "tomato_provence": {"k_id": "tomato_provence", "n": "普罗旺斯番茄", "cat": "瓜茄类", "w": 94.5, "f": 0.2, "c": 3.9, "p": 0.9, "k": 21.0, "na": 5.0, "g": 300.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "driedshiitake": {"k_id": "driedshiitake", "n": "香菇(干)", "cat": "菌菇类", "w": 13.0, "f": 1.8, "c": 50.0, "p": 20.0, "k": 275.0, "na": 11.0, "g": 8.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "celery": {"k_id": "celery", "n": "芹菜", "cat": "叶菜类", "w": 95.0, "f": 0.1, "c": 3.0, "p": 0.8, "k": 16.0, "na": 159.0, "g": 200.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "xingbaogu": {"k_id": "xingbaogu", "n": "杏鲍菇", "cat": "菌菇类", "w": 88.5, "f": 0.1, "c": 8.3, "p": 1.3, "k": 31.0, "na": 2.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "koumo": {"k_id": "koumo", "n": "口蘑", "cat": "菌菇类", "w": 91.2, "f": 0.2, "c": 4.5, "p": 2.9, "k": 24.0, "na": 5.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "baicai": {"k_id": "baicai", "n": "白菜", "cat": "叶菜类", "w": 95.0, "f": 0.2, "c": 3.2, "p": 1.5, "k": 18.0, "na": 58.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "bocai": {"k_id": "bocai", "n": "菠菜", "cat": "叶菜类", "w": 91.2, "f": 0.3, "c": 4.5, "p": 2.6, "k": 28.0, "na": 85.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "shengcai": {"k_id": "shengcai", "n": "生菜", "cat": "叶菜类", "w": 95.7, "f": 0.3, "c": 2.0, "p": 1.3, "k": 15.0, "na": 33.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "youmaicai": {"k_id": "youmaicai", "n": "油麦菜", "cat": "叶菜类", "w": 95.0, "f": 0.4, "c": 2.1, "p": 1.4, "k": 15.0, "na": 40.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "xiaobaicai": {"k_id": "xiaobaicai", "n": "小白菜", "cat": "叶菜类", "w": 94.5, "f": 0.3, "c": 2.7, "p": 1.5, "k": 17.0, "na": 74.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "jiucai": {"k_id": "jiucai", "n": "韭菜", "cat": "叶菜类", "w": 92.0, "f": 0.4, "c": 4.6, "p": 2.4, "k": 26.0, "na": 8.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "kongxincai": {"k_id": "kongxincai", "n": "空心菜", "cat": "叶菜类", "w": 92.7, "f": 0.3, "c": 3.6, "p": 2.2, "k": 20.0, "na": 94.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "luobo": {"k_id": "luobo", "n": "萝卜", "cat": "根茎类", "w": 93.0, "f": 0.1, "c": 4.5, "p": 0.9, "k": 21.0, "na": 62.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "lianou": {"k_id": "lianou", "n": "莲藕", "cat": "根茎类", "w": 77.9, "f": 0.2, "c": 16.4, "p": 1.9, "k": 73.0, "na": 44.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "shanyao": {"k_id": "shanyao", "n": "山药", "cat": "根茎类", "w": 84.8, "f": 0.2, "c": 12.4, "p": 1.9, "k": 57.0, "na": 18.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "lipuyutou": {"k_id": "lipuyutou", "n": "去皮荔浦芋头", "cat": "根茎类", "w": 79.0, "f": 0.2, "c": 18.5, "p": 2.2, "k": 82.0, "na": 25.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "xihongshi": {"k_id": "xihongshi", "n": "西红柿", "cat": "瓜茄类", "w": 94.4, "f": 0.2, "c": 3.9, "p": 0.9, "k": 20.0, "na": 5.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "qiezi": {"k_id": "qiezi", "n": "茄子", "cat": "瓜茄类", "w": 93.4, "f": 0.2, "c": 4.9, "p": 1.1, "k": 23.0, "na": 5.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "donggua": {"k_id": "donggua", "n": "冬瓜", "cat": "瓜茄类", "w": 96.6, "f": 0.2, "c": 2.6, "p": 0.4, "k": 12.0, "na": 2.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "nangua": {"k_id": "nangua", "n": "南瓜", "cat": "瓜茄类", "w": 93.5, "f": 0.1, "c": 5.3, "p": 0.7, "k": 23.0, "na": 1.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "sigua": {"k_id": "sigua", "n": "丝瓜", "cat": "瓜茄类", "w": 94.3, "f": 0.2, "c": 4.2, "p": 1.0, "k": 20.0, "na": 3.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "kugua": {"k_id": "kugua", "n": "苦瓜", "cat": "瓜茄类", "w": 93.4, "f": 0.1, "c": 4.9, "p": 1.0, "k": 22.0, "na": 3.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "doujiao": {"k_id": "doujiao", "n": "豆角", "cat": "豆类", "w": 89.0, "f": 0.2, "c": 6.7, "p": 2.4, "k": 34.0, "na": 4.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "sijidou": {"k_id": "sijidou", "n": "四季豆", "cat": "豆类", "w": 90.3, "f": 0.4, "c": 5.7, "p": 2.0, "k": 30.0, "na": 8.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "wandou": {"k_id": "wandou", "n": "豌豆", "cat": "豆类", "w": 72.0, "f": 0.3, "c": 21.2, "p": 7.4, "k": 111.0, "na": 2.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "maodou": {"k_id": "maodou", "n": "毛豆", "cat": "豆类", "w": 67.5, "f": 5.0, "c": 10.5, "p": 13.1, "k": 131.0, "na": 3.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "helandou": {"k_id": "helandou", "n": "荷兰豆", "cat": "豆类", "w": 89.0, "f": 0.2, "c": 6.9, "p": 2.5, "k": 30.0, "na": 6.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "jiangdou": {"k_id": "jiangdou", "n": "豇豆", "cat": "豆类", "w": 89.2, "f": 0.2, "c": 6.7, "p": 2.5, "k": 34.0, "na": 3.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "pinggu": {"k_id": "pinggu", "n": "平菇", "cat": "菌菇类", "w": 93.1, "f": 0.3, "c": 4.6, "p": 1.9, "k": 24.0, "na": 6.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "muer_wet": {"k_id": "muer_wet", "n": "木耳(鲜/泡发)", "cat": "菌菇类", "w": 89.5, "f": 0.2, "c": 6.0, "p": 1.5, "k": 27.0, "na": 5.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "xilanhua": {"k_id": "xilanhua", "n": "西兰花", "cat": "花菜类", "w": 89.3, "f": 0.6, "c": 4.3, "p": 4.1, "k": 36.0, "na": 19.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "huayecai": {"k_id": "huayecai", "n": "花椰菜", "cat": "花菜类", "w": 92.1, "f": 0.2, "c": 4.6, "p": 2.1, "k": 26.0, "na": 32.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "jielan": {"k_id": "jielan", "n": "芥蓝", "cat": "花菜类", "w": 91.8, "f": 0.4, "c": 3.6, "p": 2.8, "k": 25.0, "na": 50.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "xilantai": {"k_id": "xilantai", "n": "西兰苔", "cat": "花菜类", "w": 89.0, "f": 0.4, "c": 5.5, "p": 3.0, "k": 33.0, "na": 20.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "apple": {"k_id": "apple", "n": "苹果", "cat": "水果", "w": 85.6, "f": 0.2, "c": 13.8, "p": 0.3, "k": 52.0, "na": 1.0, "g": 200.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "cornstarch": {"k_id": "cornstarch", "n": "玉米淀粉", "cat": "粉与淀粉", "w": 13.0, "f": 0.1, "c": 85.0, "p": 0.3, "k": 345.0, "na": 2.0, "g": 40.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "potatostarch": {"k_id": "potatostarch", "n": "土豆淀粉", "cat": "粉与淀粉", "w": 18.0, "f": 0.1, "c": 80.0, "p": 0.4, "k": 327.0, "na": 6.0, "g": 50.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "tapioca": {"k_id": "tapioca", "n": "木薯淀粉", "cat": "粉与淀粉", "w": 13.0, "f": 0.1, "c": 87.0, "p": 0.1, "k": 350.0, "na": 1.0, "g": 40.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "wheatflour": {"k_id": "wheatflour", "n": "中筋面粉", "cat": "粉与淀粉", "w": 12.0, "f": 1.5, "c": 73.0, "p": 10.5, "k": 350.0, "na": 2.0, "g": 50.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "riceflour": {"k_id": "riceflour", "n": "糯米粉", "cat": "粉与淀粉", "w": 11.5, "f": 1.0, "c": 80.0, "p": 6.5, "k": 356.0, "na": 1.0, "g": 50.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "qiaotou_steammix": {"k_id": "qiaotou_steammix", "n": "桥头粉蒸肉调料", "cat": "粉与淀粉", "w": 15.0, "f": 7.1, "c": 65.6, "p": 6.9, "k": 357.0, "na": 2088.0, "g": 50.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "breadcrumb": {"k_id": "breadcrumb", "n": "面包糠", "cat": "粉与淀粉", "w": 5.0, "f": 5.0, "c": 75.0, "p": 12.0, "k": 395.0, "na": 500.0, "g": 30.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "purplepotato": {"k_id": "purplepotato", "n": "紫薯粉", "cat": "粉与淀粉", "w": 6.5, "f": 0.7, "c": 82.0, "p": 4.5, "k": 353.0, "na": 30.0, "g": 30.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "multigrainrice": {"k_id": "multigrainrice", "n": "杂粮饭", "cat": "主食", "w": 54.0, "f": 1.6, "c": 40.0, "p": 4.2, "k": 191.2, "na": 5.0, "g": 150.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "sams_oats": {"k_id": "sams_oats", "n": "山姆高纤快熟燕麦片", "cat": "主食", "w": 9.0, "f": 13.6, "c": 54.7, "p": 12.2, "k": 390.0, "na": 10.0, "g": 100.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "wuchangrice_cb": {"k_id": "wuchangrice_cb", "n": "重百优选五常大米", "cat": "主食", "w": 13.5, "f": 0.9, "c": 78.3, "p": 6.1, "k": 351.0, "na": 2.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "blackrice_zyc": {"k_id": "blackrice_zyc", "n": "邹有才东北黑米", "cat": "主食", "w": 12.0, "f": 2.9, "c": 75.6, "p": 7.7, "k": 364.0, "na": 4.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "oatrice_ne": {"k_id": "oatrice_ne", "n": "东北燕麦米", "cat": "主食", "w": 11.5, "f": 7.8, "c": 65.9, "p": 12.0, "k": 385.0, "na": 5.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "salt": {"k_id": "salt", "n": "食盐", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "na": 39300.0, "g": 9.0, "stage": "粉料", "main": false, "salt": true, "sugar": false, "liq": false}, "sugar": {"k_id": "sugar", "n": "白砂糖", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 400.0, "na": 1.0, "g": 6.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 100.0}, "honey": {"k_id": "honey", "n": "蜂蜜", "cat": "调味料", "w": 20.0, "f": 0.0, "c": 80.0, "p": 0.3, "k": 321.0, "na": 5.0, "g": 20.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 80.0}, "allulose": {"k_id": "allulose", "n": "阿洛酮糖", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 40.0, "na": 0.0, "g": 10.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 0.0}, "allulose45": {"k_id": "allulose45", "n": "阿洛酮糖4.5倍甜", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 40.0, "na": 0.0, "g": 3.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 0.0}, "erythritol": {"k_id": "erythritol", "n": "赤藓糖醇", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 0.0, "na": 0.0, "g": 6.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 0.0}, "msg": {"k_id": "msg", "n": "味精", "cat": "调味料", "w": 0.5, "f": 0.0, "c": 25.0, "p": 40.0, "k": 150.0, "na": 8160.0, "g": 12.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "chickenbouillon": {"k_id": "chickenbouillon", "n": "鸡精", "cat": "调味料", "w": 3.0, "f": 1.2, "c": 45.0, "p": 10.0, "k": 230.0, "na": 20000.0, "g": 6.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 5.0}, "lightsoy": {"k_id": "lightsoy", "n": "李锦记味极鲜生抽", "cat": "调味料", "w": 72.0, "f": 0.0, "c": 6.0, "p": 10.0, "k": 64.0, "na": 7510.0, "g": 20.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": true, "addedSugar": 4.5}, "darksoy": {"k_id": "darksoy", "n": "味达美冰糖老抽", "cat": "调味料", "w": 52.0, "f": 0.0, "c": 28.7, "p": 9.3, "k": 152.0, "na": 6667.0, "g": 10.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": true, "addedSugar": 25.0}, "oyster": {"k_id": "oyster", "n": "海天上等蚝油", "cat": "调味料", "w": 72.0, "f": 0.0, "c": 15.3, "p": 3.3, "k": 74.4, "na": 4280.0, "g": 15.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": true, "addedSugar": 11.0}, "pixiandouban": {"k_id": "pixiandouban", "n": "丹丹郫县豆瓣酱", "cat": "调味料", "w": 55.0, "f": 1.3, "c": 16.9, "p": 7.4, "k": 109.0, "na": 6200.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 2.0}, "whitevinegar": {"k_id": "whitevinegar", "n": "白醋", "cat": "调味料", "w": 95.0, "f": 0.0, "c": 1.0, "p": 0.0, "k": 18.0, "na": 10.0, "g": 10.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "wine": {"k_id": "wine", "n": "料酒", "cat": "调味料", "w": 92.0, "f": 0.0, "c": 4.0, "p": 0.5, "k": 30.0, "na": 1000.0, "g": 15.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": true}, "whitepepper": {"k_id": "whitepepper", "n": "白胡椒粉", "cat": "调味料", "w": 10.0, "f": 2.0, "c": 60.0, "p": 10.0, "k": 300.0, "na": 30.0, "g": 2.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "blackpepper": {"k_id": "blackpepper", "n": "黑胡椒粉", "cat": "调味料", "w": 9.0, "f": 3.0, "c": 60.0, "p": 10.0, "k": 310.0, "na": 20.0, "g": 2.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "cuminpowder": {"k_id": "cuminpowder", "n": "孜然粉", "cat": "调味料", "w": 8.1, "f": 22.3, "c": 44.2, "p": 17.8, "k": 375.0, "na": 168.0, "g": 2.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "onionpowder": {"k_id": "onionpowder", "n": "葱姜蒜粉", "cat": "调味料", "w": 8.0, "f": 2.0, "c": 60.0, "p": 10.0, "k": 300.0, "na": 40.0, "g": 3.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "gingerpowder": {"k_id": "gingerpowder", "n": "生姜粉", "cat": "调味料", "w": 10.0, "f": 4.2, "c": 71.6, "p": 9.0, "k": 335.0, "na": 27.0, "g": 1.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "onionpow": {"k_id": "onionpow", "n": "洋葱粉", "cat": "调味料", "w": 5.0, "f": 1.0, "c": 79.1, "p": 10.4, "k": 341.0, "na": 73.0, "g": 2.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "garlicpow": {"k_id": "garlicpow", "n": "大蒜粉", "cat": "调味料", "w": 6.0, "f": 0.7, "c": 72.7, "p": 16.6, "k": 331.0, "na": 60.0, "g": 2.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "orleansmix": {"k_id": "orleansmix", "n": "极美滋新奥尔良腌料浓香", "cat": "调味料", "w": 5.0, "f": 3.0, "c": 56.0, "p": 5.0, "k": 271.0, "na": 12000.0, "g": 20.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 45.0}, "pickledchili": {"k_id": "pickledchili", "n": "泡椒", "cat": "调味料", "w": 87.0, "f": 0.4, "c": 6.2, "p": 1.2, "k": 33.0, "na": 2200.0, "g": 50.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 0.0}, "drychili": {"k_id": "drychili", "n": "干辣椒", "cat": "调味料", "w": 10.0, "f": 17.0, "c": 50.0, "p": 12.0, "k": 401.0, "na": 30.0, "g": 4.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "sichuanpepper": {"k_id": "sichuanpepper", "n": "花椒", "cat": "调味料", "w": 10.0, "f": 9.0, "c": 64.0, "p": 7.0, "k": 365.0, "na": 35.0, "g": 10.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "shisanxiang": {"k_id": "shisanxiang", "n": "十三香", "cat": "调味料", "w": 10.0, "f": 7.2, "c": 62.5, "p": 10.3, "k": 356.0, "na": 60.0, "g": 0.5, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "heinz_ketchup0": {"k_id": "heinz_ketchup0", "n": "亨氏0脂番茄沙司", "cat": "调味料", "w": 85.0, "f": 0.0, "c": 8.0, "p": 2.0, "k": 40.0, "na": 950.0, "g": 10.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 0.0}, "kikkoman_sukiyaki": {"k_id": "kikkoman_sukiyaki", "n": "万字日式寿喜烧调味汁", "cat": "调味料", "w": 60.0, "f": 0.6, "c": 28.4, "p": 2.0, "k": 127.0, "na": 2600.0, "g": 10.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 24.0}, "redyeast": {"k_id": "redyeast", "n": "红曲粉", "cat": "调味料", "w": 8.0, "f": 3.0, "c": 70.0, "p": 12.0, "k": 350.0, "na": 10.0, "g": 2.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": false}, "ice": {"k_id": "ice", "n": "冰/冰水", "cat": "液体", "w": 100.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "na": 0.0, "g": 180.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "water": {"k_id": "water", "n": "清水", "cat": "液体", "w": 100.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "na": 0.0, "g": 120.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "stock": {"k_id": "stock", "n": "高汤", "cat": "液体", "w": 96.0, "f": 1.0, "c": 0.0, "p": 2.0, "k": 20.0, "na": 300.0, "g": 100.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "pickledchiliwater": {"k_id": "pickledchiliwater", "n": "泡椒水", "cat": "液体", "w": 92.0, "f": 0.0, "c": 1.5, "p": 0.2, "k": 7.0, "na": 2500.0, "g": 70.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true, "addedSugar": 0.0}, "oil": {"k_id": "oil", "n": "植物油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 899.0, "na": 0.0, "g": 15.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "rapeseedoil": {"k_id": "rapeseedoil", "n": "菜籽油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 883.0, "na": 0.0, "g": 35.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "lard": {"k_id": "lard", "n": "猪油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 902.0, "na": 0.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "butter": {"k_id": "butter", "n": "黄油", "cat": "油脂", "w": 17.0, "f": 83.0, "c": 0.5, "p": 0.6, "k": 740.0, "na": 11.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "sesameoil": {"k_id": "sesameoil", "n": "香油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 898.0, "na": 1.0, "g": 5.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "soda": {"k_id": "soda", "n": "小苏打", "cat": "添加剂", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "na": 27360.0, "g": 6.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "xiaomila": {"k_id": "xiaomila", "n": "小米辣", "cat": "调味料", "w": 88.0, "f": 0.4, "c": 7.5, "p": 1.9, "k": 38.0, "na": 8.0, "g": 10.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "lactonetofu": {"k_id": "lactonetofu", "n": "钱豆业内酯豆腐", "cat": "蛋豆乳", "w": 92.0, "f": 1.4, "c": 2.2, "p": 3.9, "k": 37.3, "na": 0.0, "g": 400.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "jinshanxuecai": {"k_id": "jinshanxuecai", "n": "津山口福雪菜", "cat": "其他蔬菜", "w": 86.0, "f": 2.3, "c": 5.2, "p": 1.2, "k": 46.4, "na": 1760.0, "g": 100.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "shaojiaojiang": {"k_id": "shaojiaojiang", "n": "烧椒酱", "cat": "调味料", "w": 65.0, "f": 18.0, "c": 9.0, "p": 2.0, "k": 206.0, "na": 2800.0, "g": 2.2, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 1.5}};
const CN_CAT_ORDER: string[] = ["肉类", "水产", "蛋豆乳", "叶菜类", "根茎类", "瓜茄类", "豆类", "菌菇类", "花菜类", "其他蔬菜", "水果", "粉与淀粉", "主食", "调味料", "液体", "油脂", "添加剂"];

// 「成品熟重」作为虚拟材料注入配方选料（key = dish:<id>，营养按每 100g 熟重）
const DISH_ING_CAT = '成品熟重';

// 中餐「牛奶」已并入「重百优选纯牛奶4.0」：旧 key 保留在库内只给老配方解析，
// 不再出现在食材库、选料弹窗和各个搜索里
const CN_HIDDEN_KEYS = new Set<string>(['milk']);

// 食材烹饪熟成率（熟重/生重，基于 USDA / FAO / 常见中餐烹饪缩水率）
const CN_ING_YIELD: Record<string, number> = {
  chickenbreast: 0.72,
  chickenleg: 0.70,
  chickenleg_skinless_bonein: 0.70,
  chickenleg_skinon_boneless: 0.69,
  chickenleg_skinon_bonein: 0.69,
  porklean: 0.78,
  porkloin: 0.78,
  porkbelly: 0.68,
  beeflean: 0.77,
  fishmeat: 0.80,
  shrimp: 0.80,
  lactonetofu: 0.88,
  tofugan: 0.95,
  egg: 0.95,
  eggwhite: 0.95,
  yolk: 0.95,
  jinshanxuecai: 0.90,
  pickledmustard: 0.90,
  cornstarch: 1.00,
  potatostarch: 1.00,
  tapioca: 1.00,
  wheatflour: 1.00,
  riceflour: 1.00,
  water: 0.85,
  stock: 0.85,
  ice: 0.85,
  oil: 0.95,
  rapeseedoil: 0.95,
  lard: 0.95,
  butter: 0.95,
  sesameoil: 0.95,
};

const CN_CAT_YIELD: Record<string, number> = {
  肉类: 0.74,
  水产: 0.80,
  蛋豆乳: 0.92,
  叶菜类: 0.72,
  根茎类: 0.88,
  瓜茄类: 0.80,
  豆类: 0.90,
  菌菇类: 0.70,
  花菜类: 0.84,
  其他蔬菜: 0.84,
  水果: 0.88,
  粉与淀粉: 1.00,
  主食: 1.00,
  调味料: 0.95,
  液体: 0.85,
  油脂: 0.95,
  添加剂: 1.00,
};

const CN_MEAT_CATS = new Set(['肉类', '水产']);
const CN_VEG_CATS = new Set(['叶菜类', '根茎类', '瓜茄类', '豆类', '菌菇类', '花菜类', '其他蔬菜']);

const getCnIngYield = (ing: CnIng): number => {
  if (CN_ING_YIELD[ing.k_id] !== undefined) return CN_ING_YIELD[ing.k_id];
  if (CN_CAT_YIELD[ing.cat] !== undefined) return CN_CAT_YIELD[ing.cat];
  return 0.85;
};
const CN_PRESETS: CnRecipe[] = [{"id":"qingchao_xilantai","createdAt":1798349057667,"name":"清炒西兰苔","tag":"少油 · 清淡 · 快手","seasonName":"炒菜","cookedW":0,"splits":1,"note":"300g 西兰苔 + 3g 油 + 2g 盐 + 5g 生抽；未填实测熟重时按「花菜类」出成率 84% 估算熟重约 261.5g。","tips":["西兰苔焯水 <b>30 秒</b> 再大火快炒，脆嫩不发黄","生抽 5g 与盐 2g 同用，盐量约 <b>1.03%</b>（按主料 300g），添加糖仅 0.23g"],"items":[{"key":"xilantai","g":300,"stage":"主料"},{"key":"oil","g":3,"stage":"油"},{"key":"salt","g":2,"stage":"调料"},{"key":"lightsoy","g":5,"stage":"调料"}],"steps":[{"time":"2 分钟","title":"处理焯水","desc":"西兰苔洗净切段，水开后焯 <b>30 秒</b> 捞出沥干（焯水用盐不计入配方）。"},{"time":"1 分钟","title":"快炒调味","desc":"热锅下 <b>3g 油</b>，大火下西兰苔快炒，淋 <b>5g 生抽</b>、撒 <b>2g 盐</b> 翻匀出锅。"}]},{"id":"chickenball","name":"鸡胸肉丸","tag":"无肥肉 · 全蛋乳化 · 水煮Q弹","seasonName":"丸滑类","cookedW":1185,"splits":3,"note":"","tips":["小苏打是嫩化核心：调 pH 让肉吸水，<b>不能省</b>","全程低温，肉糜控制在 <b>10℃ 以下</b>，打浆用冰不用水","水煮全程不沸腾，大火沸煮会煮散、口感发老","过冰水不能省，骤冷让表面收缩锁水","淀粉 4% 不建议再减，它是 Q 弹骨架","肉量大时分两批打（每批 ≤1000g），防绞肉机过热"],"items":[{"key":"chickenbreast","g":1000,"stage":"主料"},{"key":"salt","g":8,"stage":"粉料"},{"key":"sugar","g":6,"stage":"腌制"},{"key":"allulose","g":10,"stage":"腌制"},{"key":"cornstarch","g":40,"stage":"粉料"},{"key":"whitepepper","g":2,"stage":"粉料"},{"key":"soda","g":6,"stage":"粉料"},{"key":"msg","g":12,"stage":"粉料"},{"key":"onionpowder","g":3,"stage":"粉料"},{"key":"egg","g":50,"stage":"打水"},{"key":"ice","g":180,"stage":"打水"}],"steps":[{"time":"提前冷冻 30 分钟","title":"切肉冷冻","desc":"鸡胸肉切薄片平铺，冷冻至<b>表面刚硬、内部微冻</b>。"},{"time":"高速打 · 数 123 为一次","title":"第一次打浆","desc":"<b>冷冻肉片 + 全部调味粉料</b>入绞肉机，高速打至初步成糜。"},{"time":"打 10 次","title":"加全蛋液","desc":"倒入打散蛋液，高速打 <b>10 次</b>，蛋黄卵磷脂帮助乳化。"},{"time":"每次打 15 次 × 3 次","title":"分次加冰","desc":"<b>分 3 次</b>加冰，每次 1/3、每次高速打 15 次；一次性倒入会油水分离。"},{"time":"5 秒 × 8 次","title":"收尾打浆","desc":"整理缸壁，高速 <b>5 秒一次共 8 次</b>，至肉糜粘稠发白有弹性。"},{"time":"10~12 分钟","title":"水煮丸子","desc":"水烧到密集气泡（80~85℃）关火下丸子，<b>全程不沸腾</b>，煮 10~12 分钟至浮起。"},{"time":"1~2 分钟","title":"过冰水定型","desc":"捞出立即冰水浸 <b>1~2 分钟</b>，骤冷锁水更脆弹。"}]},{"id":"lunchmeat","name":"午餐肉","tag":"无肥肉 · 蒸制 · 冷藏定型","seasonName":"午餐肉灌肠","cookedW":1277,"splits":4,"note":"","tips":["打肉全程低温，升温明显时冷冻 10 分钟再打","冰水必须分次加，一次倒入会油水分离","无肥肉成品偏紧实弹牙、水润不柴","觉得偏紧可增加补偿冰水 10~20g","肉量少可缩短蒸制，以中心熟透为准","红曲粉只上色，按需可减半"],"items":[{"key":"porklean","g":1000,"stage":"主料"},{"key":"salt","g":3.3,"stage":"腌制"},{"key":"sugar","g":6,"stage":"腌制"},{"key":"potatostarch","g":10,"stage":"腌制"},{"key":"redyeast","g":1.6,"stage":"腌制"},{"key":"water","g":40,"stage":"腌制"},{"key":"salt","g":8.4,"stage":"粉料"},{"key":"sugar","g":10,"stage":"粉料"},{"key":"potatostarch","g":50,"stage":"粉料"},{"key":"redyeast","g":0.4,"stage":"粉料"},{"key":"msg","g":6,"stage":"粉料"},{"key":"chickenbouillon","g":6,"stage":"粉料"},{"key":"whitepepper","g":1,"stage":"粉料"},{"key":"blackpepper","g":2,"stage":"粉料"},{"key":"egg","g":50,"stage":"打水"},{"key":"ice","g":160,"stage":"打水"}],"steps":[{"time":"冷冻 1 小时","title":"切肉腌制","desc":"取 <b>30%</b> 瘦肉切薄片刀背拍散，加腌制料抓匀；其余切小块入冷冻 1 小时。"},{"time":"5 分钟","title":"混合粉料","desc":"盐、糖、淀粉、红曲粉、味精、鸡精、黑白胡椒混合均匀。"},{"time":"8~10 分钟","title":"打肉起胶","desc":"肉块 + 粉料 + 全蛋液高速打 5 下；<b>分 3~4 次加冰水</b>，每次打 10~12 下；打至发白起胶；最后放腌制肉片打 3 下保留颗粒。"},{"time":"蒸 40 分钟 + 焖 15 分钟","title":"装模蒸制","desc":"模具喷油，肉馅单向搅拌排气，<b>分层铺入压紧</b>；盖锡纸，上汽后最小火蒸 40 分钟，关火焖 15 分钟。"},{"time":"冷藏 4 小时以上","title":"冷却定型","desc":"完全冷却脱模，冷藏 <b>4 小时以上</b>再切片，紧实不散。"}]},{"id":"cucumberpork","name":"黄瓜木耳炒肉35g油生重","tag":"炒菜 · 家常快炒 · 约 1292 kcal（生料）","seasonName":"炒菜","cookedW":0,"splits":1,"note":"截图参考口径：生料投入总热量约 1292 kcal（碳水 47g / 蛋白 116g / 脂肪 73g）。黑木耳按干重 20g 计，提前泡发后沥干再炒；出锅称重后可在「热量」页填入实测熟重，自动核算每 100g 熟重热量与碳蛋脂。","tips":["黑木耳按<b>干重 20g</b> 入账，泡发后重量会增加约 6~8 倍，不影响热量计算","老抽 25g 与蚝油 5g 已含不少钠，咸度已按非小苏打钠折算盐当量显示","控制油脂时可按需减少菜籽油克数，整批热量与脂肪供能比会实时下降","出锅冷却称一次<b>实测熟重</b>填入输入框，每 100g 熟重碳蛋脂即准确"],"items":[{"key":"porkloin","g":500,"stage":"主料"},{"key":"cucumber","g":620,"stage":"主料"},{"key":"blackfungus","g":20,"stage":"主料"},{"key":"cornstarch","g":10,"stage":"腌料"},{"key":"oyster","g":5,"stage":"腌料"},{"key":"darksoy","g":25,"stage":"腌料"},{"key":"rapeseedoil","g":35,"stage":"油"}],"steps":[{"time":"提前泡发","title":"泡发木耳","desc":"干黑木耳 <b>20g</b> 提前泡发洗净、去根撕小朵，沥干水分备用。"},{"time":"10 分钟","title":"切配腌肉","desc":"猪通脊切片，加<b>生粉 10g、海天蚝油 5g、老抽 25g</b> 抓匀腌制 10 分钟；黄瓜切片。"},{"time":"中大火 2~3 分钟","title":"滑炒肉片","desc":"热锅下部分菜籽油（共 <b>35g</b>），滑炒肉片至变色断生后盛出备用。"},{"time":"大火 2~3 分钟","title":"合炒出锅","desc":"余油下木耳、黄瓜大火快炒断生，倒回肉片翻匀收汁即可；出锅后可称量实测熟重填入「热量」页。"}]},{"id":"steamedchicken","name":"粉蒸鸡胸肉土豆（桥头调料）","tag":"蒸菜 · 高蛋白低脂 · 桥头粉蒸肉调料实测营养表","seasonName":"蒸菜","cookedW":0,"splits":1,"note":"按包装实拍营养表录入「桥头粉蒸肉调料」（每100g：1495kJ≈357kcal / 蛋白6.9g / 脂肪7.1g / 碳水65.6g / 钠2088mg）。原帖按普通蒸肉米粉整份约512kcal；改用桥头调料50g后整份约570kcal，且调料本身已含较足钠（约1044mg），生抽老抽蚝油按原方即可不用再额外加盐。小苏打腌后已洗净沥干，不计入最终食盐摄入。","tips":["小苏打腌后已清水洗净，仅起嫩化作用，配方清单不将其钠计入","桥头粉蒸肉调料 50g 已含钠 <b>1044mg</b>，叠加生抽/老抽/蚝油后咸度足够，无需额外放盐","原图普通蒸肉米粉 50g 计 126kcal（整份约 512kcal）；桥头调料 50g 为 178.5kcal，热量略高约 52kcal","葱姜少许、葱花点缀热量极低，未单独入账；如加较多可从搜索栏补充"],"items":[{"key":"chickenbreast","g":200,"stage":"主料"},{"key":"lightsoy","g":8,"stage":"腌制"},{"key":"darksoy","g":3,"stage":"腌制"},{"key":"oyster","g":5,"stage":"腌制"},{"key":"blackpepper","g":1,"stage":"腌制"},{"key":"qiaotou_steammix","g":50,"stage":"粉料"},{"key":"potato","g":200,"stage":"后加"}],"steps":[{"time":"腌 15 分钟","title":"小苏打腌肉洗净","desc":"鸡胸肉 <b>200g</b> 切片，加适量小苏打抓匀腌 15 分钟，再用清水洗净、<b>沥干水分</b>。"},{"time":"抓匀入味","title":"调味去腥","desc":"加少许葱姜去腥，依次放入<b>生抽 8g、老抽 3g、蚝油 5g、黑胡椒粉 适量</b>，抓匀入味。"},{"time":"均匀裹粉","title":"裹蒸肉米粉","desc":"倒入<b>桥头粉蒸肉调料 50g</b>，抓拌均匀，让每片肉都裹上米粉。"},{"time":"铺盘","title":"土豆铺底","desc":"土豆 <b>200g</b>（约 1 个）切片铺在盘底，再将裹好粉的鸡胸肉均匀铺在上面。"},{"time":"水开蒸 20 分钟","title":"中大火蒸制","desc":"水开后中大火蒸 <b>20 分钟</b>至鸡肉和土豆熟透。"},{"time":"出锅","title":"撒葱花","desc":"出锅撒少许葱花点缀即可；冷却后称重可填入「热量」页实测熟重。"}]},{"id":"yuxiangchicken","name":"鱼香肉丝","tag":"炒菜 · 仅 3g 油 · 鱼香碗汁 · 含木耳 · 低脂高蛋白","seasonName":"炒菜","cookedW":0,"splits":1,"note":"已计入植物油 3g。黑木耳按干重 15g 计，提前泡发切丝后入锅。代糖暂按阿洛酮糖 5g 计；若使用 0kcal 赤藓糖醇可在参数页替换。已按丹丹郫县豆瓣酱营养表（碳16.9/蛋7.4/脂1.3，约109 kcal/100g）录入，钠可按瓶身微调。","tips":["下碗汁前务必<b>重新搅匀</b>，避免玉米淀粉沉底结块","小苏打 <b>1.5g</b> 嫩化鸡胸肉，若偏重碱味可先用清水抓洗后再调味","郫县豆瓣酱 20g 含钠约 <b>1240mg</b>，叠加两份生抽/老抽后整体偏咸口，无需另加盐","已计入 <b>植物油 3g</b>（约 27 kcal），如额外补油请在配方页调整克重"],"items":[{"key":"chickenbreast","g":375,"stage":"主料"},{"key":"carrot","g":500,"stage":"主料"},{"key":"greenpepper","g":250,"stage":"主料"},{"key":"blackfungus","g":15,"stage":"主料"},{"key":"lightsoy","g":8,"stage":"腌料"},{"key":"darksoy","g":2,"stage":"腌料"},{"key":"blackpepper","g":0.5,"stage":"腌料"},{"key":"cornstarch","g":5,"stage":"腌料"},{"key":"soda","g":1.5,"stage":"腌料"},{"key":"lightsoy","g":8,"stage":"碗汁"},{"key":"darksoy","g":4,"stage":"碗汁"},{"key":"allulose","g":5,"stage":"碗汁"},{"key":"pixiandouban","g":20,"stage":"碗汁"},{"key":"cornstarch","g":5,"stage":"碗汁"},{"key":"water","g":70,"stage":"碗汁"},{"key":"whitevinegar","g":10,"stage":"碗汁"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"腌 15 分钟","title":"鸡胸肉腌制","desc":"鸡胸肉 <b>375g（7两）</b> 切丝，加<b>生抽 8g、老抽 2g、黑胡椒粉 0.5g、玉米淀粉 5g、小苏打 1.5g</b> 抓匀腌 15 分钟。"},{"time":"提前备好","title":"调鱼香碗汁","desc":"碗中加入<b>生抽 8g、老抽 4g、代糖 5g、郫县豆瓣酱 20g、玉米淀粉 5g、清水 70g、白醋 10g</b>，搅匀备用。"},{"time":"泡发切丝","title":"处理配菜","desc":"胡萝卜 <b>500g（1斤）</b>、青椒 <b>250g（半斤）</b> 切丝；干黑木耳 <b>15g</b> 提前泡发洗净切丝。"},{"time":"中大火炒熟","title":"合炒勾芡","desc":"热锅放<b>植物油 3g</b> 先滑熟鸡丝，再下胡萝卜与木耳翻炒断生，放青椒与搅匀的碗汁大火翻炒收汁至芡亮挂匀即可。"}]},{"id":"shuihuajipian","name":"水滑鸡片","tag":"汤羹类 · 极低脂高蛋白 · 仅 3g 油 · 清爽脆嫩","seasonName":"汤羹","cookedW":0,"splits":1,"note":"高蛋白极低脂家常快手菜，仅用 3g 油。胡萝卜、青椒、黄瓜共 1000g 蔬菜配 300g 鸡胸肉；小苏打 1g 嫩化鸡片，出锅称重后可在「热量」页填入实测熟重自动核算每 100g 熟重热量与碳蛋脂。","tips":["油仅 <b>3g</b>，建议用不粘锅配合少许热水“水煎/水滑”防粘","小苏打 <b>1g</b> 嫩化效果明显，腌制时间不宜过长（10~15 分钟即可）","整体盐仅 1g + 生抽 8g（约 937mg 钠），偏清淡；重口可按需补盐或生抽","出锅冷却称一次<b>实测熟重</b>填入「热量」页，即可获得准确每 100g 熟重碳蛋脂"],"items":[{"key":"chickenbreast","g":300,"stage":"主料"},{"key":"carrot","g":500,"stage":"主料"},{"key":"greenpepper","g":250,"stage":"主料"},{"key":"cucumber","g":250,"stage":"主料"},{"key":"salt","g":1,"stage":"腌料"},{"key":"whitepepper","g":1,"stage":"腌料"},{"key":"gingerpowder","g":1,"stage":"腌料"},{"key":"soda","g":1,"stage":"腌料"},{"key":"lightsoy","g":8,"stage":"腌料"},{"key":"cornstarch","g":8,"stage":"腌料"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"腌 10~15 分钟","title":"鸡片调碗汁腌制","desc":"鸡胸肉 <b>300g</b> 切薄片，拌入碗汁料（<b>白胡椒粉 1g、生姜粉 1g、小苏打 1g、生抽 8g、玉米淀粉 8g</b>）与<b>盐 1g</b> 抓匀上浆。"},{"time":"切配焯水/炒软","title":"处理蔬菜","desc":"胡萝卜 <b>500g</b>、青椒 <b>250g</b>、黄瓜 <b>250g</b> 切片；锅内刷 <b>油 3g</b>（或加水焯烫）先将胡萝卜炒/烫至断生。"},{"time":"中火 1~2 分钟","title":"水滑鸡片","desc":"另起水锅微沸转小火，滑入腌好的鸡片定型变白后捞出（或同锅少油滑熟）。"},{"time":"大火 1 分钟","title":"合炒出锅","desc":"下青椒、黄瓜与滑好的鸡片大火快炒匀即可出锅。"}]},{"id":"shuinenjipai","name":"水嫩鸡排","tag":"煎炸类 · 高蛋白 · 小苏打+打水嫩化 · 煎/烤/空气炸通用","seasonName":"煎炸类","cookedW":0,"splits":3,"note":"1200g 鸡胸肉配 250g 清水（打水率约 20.8%）、7g 小苏打（约 5.8‰）和 90g 玉米淀粉（约 7.5%）锁水，成品鲜嫩多汁。极美滋新奥尔良腌料浓香本身含盐较高，建议长按食材库中对应材料按包装营养表微调；已计入 12g 植物油。","tips":["打水率 <b>20.8%</b>，清水建议分 2~3 次加入抓打至发粘，一次倒入难吸收","小苏打 <b>7g</b>（约 5.8‰），处于嫩化常规区间，嫩感明显","极美滋新奥尔良腌料浓香 20g 已带较多隐形钠（参考 3000mg），搭配盐 3g、味精 5g 后咸度充足","已计入 <b>植物油 12g</b>（约 108 kcal），如另刷油请再补录克重"],"items":[{"key":"chickenbreast","g":1200,"stage":"主料"},{"key":"soda","g":7,"stage":"粉料"},{"key":"onionpow","g":2,"stage":"粉料"},{"key":"garlicpow","g":2,"stage":"粉料"},{"key":"whitepepper","g":0.5,"stage":"粉料"},{"key":"msg","g":5,"stage":"粉料"},{"key":"salt","g":3,"stage":"粉料"},{"key":"orleansmix","g":20,"stage":"粉料"},{"key":"cornstarch","g":90,"stage":"粉料"},{"key":"water","g":250,"stage":"打水"},{"key":"oil","g":12,"stage":"后加"}],"steps":[{"time":"预处理","title":"切厚片/拍松","desc":"鸡胸肉 <b>1200g</b> 横片成厚度均匀的鸡排，刀背轻拍松散筋膜。"},{"time":"分次抓打","title":"打水嫩化","desc":"先将<b>小苏打 7g、盐 3g、味精 5g、白胡椒粉 0.5g、洋葱粉 2g、大蒜粉 2g、极美滋新奥尔良腌料浓香 20g</b> 与<b>清水 250g</b> 分 2~3 次抓打至鸡肉完全吸收水分。"},{"time":"锁水冷藏","title":"挂浆静置","desc":"加入<b>玉米淀粉 90g</b> 抓匀锁水，再拌入<b>植物油 12g</b> 封油，冷藏腌制 1~4 小时（过夜更入味）。"},{"time":"煎/烤/气炸","title":"熟制出锅","desc":"按需煎熟、空气炸锅 180℃ 约 12~15 分钟或烤箱烤至中心熟透（≥75℃）；冷却称重可填入「热量」页实测熟重。"}]},{"id":"suancaiyu","name":"酸菜鱼","tag":"汤羹 · 低脂高蛋白 · 仅 3g 油 · 酸辣开胃","seasonName":"汤羹","cookedW":0,"splits":2,"note":"以 500g 巴沙鱼柳配 400g 酸菜、200g 金针菇、200g 莴笋，仅用 3g 食用油。酸味与咸鲜主要来自酸菜、酸姜、泡椒、泡椒水（70g）与白醋（50g）；干辣椒 4 个按约 4g 计。出锅后可在「热量」页填入实测熟重（未填按中餐均率估算）。","tips":["干辣椒 <b>4 个</b>按常规约 <b>4g</b> 计入；花椒与干辣椒若只炝味不吃，实际摄入热量与脂肪会略低","酸菜、酸姜、泡椒与泡椒水自带较多钠，出锅前先尝咸度再决定是否另补盐","仅用 <b>3g 食用油</b>，建议用不粘锅炒香配料，避免糊底","汤汁总量较大（含 700g 水），若不喝汤，实际摄入的钠与热量会明显低于整锅数值"],"items":[{"key":"fishmeat","g":500,"stage":"主料"},{"key":"pickledmustard","g":400,"stage":"主料"},{"key":"enoki","g":200,"stage":"主料"},{"key":"celtuce","g":200,"stage":"主料"},{"key":"salt","g":2.5,"stage":"腌料"},{"key":"whitepepper","g":1,"stage":"腌料"},{"key":"eggwhite","g":27,"stage":"腌料"},{"key":"cornstarch","g":20,"stage":"腌料"},{"key":"pickledginger","g":50,"stage":"调料"},{"key":"pickledchili","g":50,"stage":"调料"},{"key":"ginger","g":20,"stage":"调料"},{"key":"garlic","g":20,"stage":"调料"},{"key":"drychili","g":4,"stage":"调料"},{"key":"sichuanpepper","g":10,"stage":"调料"},{"key":"whitevinegar","g":50,"stage":"调料"},{"key":"pickledchiliwater","g":70,"stage":"调料"},{"key":"water","g":700,"stage":"调料"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"腌 10~15 分钟","title":"鱼片上浆腌制","desc":"巴沙鱼柳 <b>500g</b>（两片）斜刀片成薄片，加入<b>食盐 2.5g、白胡椒粉 1g、蛋白 27g（约 1 个）</b>抓匀至发粘，再加<b>玉米淀粉 20g</b> 锁水腌制。"},{"time":"炒香底料","title":"煸炒酸菜与料头","desc":"锅内放<b>植物油 3g</b>（可搭配少许热水防粘），小火炒香<b>姜 20g、大蒜 20g、酸姜 50g、泡椒 50g、花椒 10g、干辣椒 4 个（≈4g）</b>，再下<b>酸菜 400g</b> 炒出酸香。"},{"time":"煮 3~5 分钟","title":"熬汤烫配菜","desc":"倒入<b>清水 700g、泡椒水 70g</b> 大火煮沸，先下<b>莴笋 200g</b> 与<b>金针菇 200g</b> 煮熟捞出垫碗底。"},{"time":"小火滑熟","title":"下鱼片与白醋","desc":"转小火滑入腌好的鱼片定型，煮约 1~2 分钟至变白断生，淋入<b>白醋 50g</b> 增酸提香，连汤带鱼倒入碗中即可。"}]},{"id":"orleanschicken","name":"奥尔良鸡胸肉","tag":"高蛋白低脂 · 仅 3ml 油 · 煎/烤/空气炸快手","seasonName":"其他","cookedW":0,"splits":1,"note":"360g 鸡胸肉配极美滋新奥尔良腌料浓香 15g、大蒜粉 6g、玉米淀粉 5g、十三香 0.5g 与 3ml 豆油（按植物油 3g 计）。出锅后可在「热量」页填入实测熟重（未填按中餐均率估算）。","tips":["截图原配料为 <b>豆油 3.0 毫升</b>，此处按植物油 <b>3g</b> 计入（实际约 2.8g，热量差不到 2 kcal）","<b>极美滋新奥尔良腌料浓香 15g</b> 已含较多钠，无需另加食盐","大蒜粉 <b>6g</b> 香气较浓，偏清淡可酌情减至 2~3g"],"items":[{"key":"chickenbreast","g":360,"stage":"主料"},{"key":"orleansmix","g":15,"stage":"腌料"},{"key":"garlicpow","g":6,"stage":"腌料"},{"key":"cornstarch","g":5,"stage":"腌料"},{"key":"shisanxiang","g":0.5,"stage":"腌料"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"预处理","title":"切块或片薄","desc":"鸡胸肉 <b>360g</b> 切块或片成厚度均匀的薄片，便于快速入味与受热均匀。"},{"time":"腌 20~30 分钟","title":"干粉腌制封油","desc":"加入<b>极美滋新奥尔良腌料浓香 15g、大蒜粉 6g、玉米淀粉 5g、十三香 0.5g</b> 抓匀，最后淋入<b>植物油（豆油）3g</b> 拌匀封油腌制。"},{"time":"煎/烤/气炸","title":"熟制出锅","desc":"不粘锅小火煎熟，或空气炸锅 180℃ 约 10~12 分钟至表面微焦、中心熟透即可。"}]},{"id":"tomatoscramble","name":"番茄炒蛋","tag":"炒菜 · 少油低卡 · 阿洛酮糖控糖 · 酸甜家常","seasonName":"炒菜","cookedW":0,"splits":1,"note":"300g 番茄配 110g 鸡蛋、仅 3g 油，并用阿洛酮糖 5g 替代白糖控糖增鲜；出锅称重后可在「热量」页填入实测熟重（未填按中餐均率估算）。","tips":["用<b>阿洛酮糖 5g</b> 替代传统白糖，大幅减少游离糖与热量","<b>亨氏0脂番茄沙司 10g</b> 为常规参考参数，不同款糖/钠差异较大，长按食材库卡片可按瓶身微调","整份盐 3g + 生抽 5g 偏咸口（约 1500mg 钠），清淡饮食可将盐减至 1.5~2g"],"items":[{"key":"egg","g":110,"stage":"主料"},{"key":"tomato_provence","g":300,"stage":"后加"},{"key":"heinz_ketchup0","g":10,"stage":"后加"},{"key":"salt","g":3,"stage":"后加"},{"key":"lightsoy","g":5,"stage":"后加"},{"key":"scallion","g":10,"stage":"后加"},{"key":"garlic","g":10,"stage":"后加"},{"key":"allulose","g":5,"stage":"后加"},{"key":"oil","g":3,"stage":"后加"}],"steps":[{"time":"切制备料","title":"处理番茄与蛋液","desc":"番茄 <b>300g</b> 切块，蒜 <b>10g</b> 切末、小葱 <b>10g</b> 切葱花；鸡蛋 <b>110g</b> 打散备用。"},{"time":"少油滑蛋","title":"炒熟鸡蛋盛出","desc":"不粘锅放少量油（整份共 <b>3g</b> 油），先滑熟蛋液至嫩滑凝固后盛出备用。"},{"time":"煸炒出汁","title":"炒软番茄调味","desc":"余油爆香蒜末与部分葱花，下番茄块与<b>盐 3g</b> 炒出沙，加入<b>亨氏0脂番茄沙司 10g、生抽 5g、阿洛酮糖 5g</b> 翻炒匀。"},{"time":"大火合炒","title":"回锅出锅","desc":"倒回鸡蛋与番茄汁快速翻拌裹匀，撒剩余葱花即可出锅。"}]},{"id":"dikashizitou","name":"低卡狮子头","tag":"丸滑类 · 嫩豆腐+燕麦控卡增嫩 · 猪通脊高蛋白","seasonName":"丸滑类","cookedW":0,"splits":4,"note":"以 500g 猪通脊配 100g 嫩豆腐与 100g 山姆高纤快熟燕麦片增嫩顶饱，加入干香菇与胡萝卜提鲜增脆；万字日式寿喜烧调味汁 10g 增甜鲜。参考截图总热量约 1376 kcal（碳 75g / 蛋白 133g / 脂 61g）。","tips":["山姆高纤快熟燕麦片 <b>100g</b> 替代部分肥肉与淀粉，吸水后口感松软且饱腹感强","本配方未另加食盐，仅靠生抽 5g 与寿喜烧汁 10g 调味，偏清淡；重口可按需补盐","若使用其他品牌嫩豆腐/燕麦片/寿喜烧汁，长按 <b>食材库</b> 卡片可按包装营养表微调"],"items":[{"key":"porkloin","g":500,"stage":"主料"},{"key":"tofu","g":100,"stage":"主料"},{"key":"egg","g":55,"stage":"主料"},{"key":"sams_oats","g":100,"stage":"粉料"},{"key":"cornstarch","g":5,"stage":"粉料"},{"key":"carrot","g":50,"stage":"后加"},{"key":"driedshiitake","g":8,"stage":"后加"},{"key":"lightsoy","g":5,"stage":"打水"},{"key":"kikkoman_sukiyaki","g":10,"stage":"打水"}],"steps":[{"time":"预处理","title":"泡发干香菇与备菜","desc":"<b>香菇(干) 8g</b> 泡发切碎，<b>胡萝卜 50g</b> 切细丁；<b>嫩豆腐 100g</b> 捏碎备用。"},{"time":"拌馅上劲","title":"肉馅与燕麦混合","desc":"<b>猪通脊 500g</b> 剁碎/绞碎，加入嫩豆腐、<b>鸡蛋 55g、山姆高纤快熟燕麦片 100g、玉米淀粉 5g</b>，调入<b>生抽 5g、万字日式寿喜烧调味汁 10g</b> 朝同一方向搅打至抱团。"},{"time":"团丸定型","title":"静置吸水后搓丸","desc":"拌入香菇碎与胡萝卜丁，静置 10 分钟让燕麦充分吸水，分成 4 颗大狮子头（或 8 颗中丸）。"},{"time":"蒸/煮/气炸","title":"熟制出锅","desc":"水开上锅蒸 20~25 分钟，或空气炸锅 180℃ 约 18~20 分钟至中心熟透；出锅称重填入「热量」页即可得精确熟重热量。"}]},{"id":"mapodofu","name":"麻婆豆腐","tag":"炒菜 · 嫩豆腐滑嫩 · 仅 2g 油 · 肉臊子提鲜","seasonName":"炒菜","cookedW":0,"splits":1,"note":"以 500g 嫩豆腐配 90g 豪华肉臊子与 2g 菜籽油，生抽 10g 调味、玉米淀粉 15g 勾芡。出锅后可在「热量」页填入实测熟重（未填按中餐均率估算）。","tips":["肉臊子本身含油与咸味，仅需 <b>菜籽油 2g</b> 与生抽 10g，无需另加盐","<b>嫩豆腐</b> 易碎，全程用勺背轻推而非翻炒，并分次勾薄芡锁住汤汁","水淀粉用清水未计入总生重；若收汁较稀，称实测熟重填入「热量」页即可精确核算每 100g 热量"],"items":[{"key":"tofu","g":500,"stage":"主料"},{"key":"meat_saozi","g":90,"stage":"主料"},{"key":"lightsoy","g":10,"stage":"调料"},{"key":"cornstarch","g":15,"stage":"碗汁"},{"key":"rapeseedoil","g":2,"stage":"油"}],"steps":[{"time":"预处理","title":"嫩豆腐切块焯水","desc":"<b>嫩豆腐 500g</b> 切小块，淡盐水轻焯 1 分钟捞出沥干，炒制不易碎。"},{"time":"煸香肉臊","title":"炒香肉臊子与调味","desc":"锅内放<b>菜籽油 2g</b>，下<b>豪华肉臊子 90g</b> 炒出香气，加入<b>生抽 10g</b> 与适量清水煮沸。"},{"time":"轻推勾芡","title":"炖煮入味收汁","desc":"轻轻推入嫩豆腐小火焖 2~3 分钟，分 2 次淋入<b>玉米淀粉 15g</b> 调成的水淀粉推匀收亮汁即可。"}]},{"id":"qingjiaorousi","name":"青椒肉丝","tag":"炒菜 · 小苏打+打水嫩化 · 2.5g 油 · 家常快手","seasonName":"炒菜","cookedW":0,"splits":1,"note":"250g 猪里脊（按猪通脊计）配 350g 青椒，打水 60g（约 24%）、小苏打 2g、淀粉 8g 锁水嫩化，已计入 2.5g 食用油。未填实测熟重时默认按「炒菜」中餐均率 85% 估算。","tips":["打水 <b>60g</b>（占肉重 24%），务必分 3 次打入至发粘不泄水","小苏打 <b>2g</b>（约 8‰）嫩化效果很强，腌制 10~15 分钟即可，避免发苦或过软","盐 3g + 生抽 10g + 老抽 5g + 蚝油 10g 整体偏重口，清淡饮食可将盐减至 1~1.5g"],"items":[{"key":"porkloin","g":250,"stage":"主料"},{"key":"greenpepper","g":350,"stage":"主料"},{"key":"soda","g":2,"stage":"腌料"},{"key":"salt","g":3,"stage":"腌料"},{"key":"sugar","g":3,"stage":"腌料"},{"key":"whitepepper","g":0.2,"stage":"腌料"},{"key":"onionpowder","g":2,"stage":"腌料"},{"key":"lightsoy","g":10,"stage":"腌料"},{"key":"darksoy","g":5,"stage":"腌料"},{"key":"oyster","g":10,"stage":"腌料"},{"key":"cornstarch","g":8,"stage":"腌料"},{"key":"water","g":60,"stage":"腌料"},{"key":"oil","g":2.5,"stage":"油"}],"steps":[{"time":"腌 10~15 分钟","title":"肉丝打水上浆","desc":"猪里脊 <b>250g</b> 切丝，加入<b>小苏打 2g、盐 3g、糖 3g、白胡椒粉 0.2g、葱姜蒜粉 2g、生抽 10g、老抽 5g、蚝油 10g</b> 抓匀；<b>清水 60g</b> 分 3 次抓打至吸收。"},{"time":"锁水封油","title":"加淀粉与油","desc":"加入<b>玉米淀粉 8g</b> 抓匀锁水，再拌入<b>植物油 2.5g</b> 封油静置。"},{"time":"大火快炒","title":"滑肉炒青椒","desc":"不粘锅烧热滑熟肉丝盛出（或推至一侧），下<b>青椒 350g</b> 切丝快炒断生，合炒匀即可出锅。"}]},{"id":"qincaidouganji","name":"芹菜豆干炒鸡胸","tag":"炒菜 · 双蛋白高饱腹 · 10g 油 · 清爽家常","seasonName":"炒菜","cookedW":0,"splits":1,"note":"220g 鸡胸肉搭配 150g 低盐非油炸豆干（双蛋白）与 200g 芹菜，用 10g 食用油。未填实测熟重时默认按「炒菜」中餐均率 85% 估算。","tips":["豆干优先选<b>低盐、非油炸款</b>；不同品牌豆干钠与脂肪差异较大，长按食材库卡片可按包装营养表微调","玉米淀粉 <b>5g</b> 为上浆锁水用，不加也可进一步减碳","豆干和生抽已有咸味，建议<b>最后尝味再补盐 1g</b>"],"items":[{"key":"chickenbreast","g":220,"stage":"主料"},{"key":"tofugan","g":150,"stage":"主料"},{"key":"celery","g":200,"stage":"主料"},{"key":"lightsoy","g":10,"stage":"腌料"},{"key":"wine","g":8,"stage":"腌料"},{"key":"cornstarch","g":5,"stage":"腌料"},{"key":"blackpepper","g":0.5,"stage":"腌料"},{"key":"garlic","g":10,"stage":"调料"},{"key":"ginger","g":5,"stage":"调料"},{"key":"salt","g":1,"stage":"调料"},{"key":"oil","g":10,"stage":"油"}],"steps":[{"time":"腌 10~15 分钟","title":"鸡胸肉上浆腌制","desc":"鸡胸肉 <b>220g</b> 去筋膜切薄片或丝，加入<b>生抽 10g（可留一半炒制调味）、料酒 8g、黑胡椒 0.5g、玉米淀粉 5g</b> 抓匀腌制。"},{"time":"切制备料","title":"处理配菜与料头","desc":"芹菜 <b>200g</b> 去老筋斜切段，豆干 <b>150g</b> 切条，大蒜 <b>10g</b>（约 3 瓣）切片，生姜 <b>5g</b> 切丝。"},{"time":"滑熟盛出","title":"先滑鸡肉","desc":"锅中放<b>植物油 10g</b> 爆香姜蒜，下鸡胸肉大火快炒至变白断生盛出。"},{"time":"合炒调味","title":"炒芹菜与豆干","desc":"下芹菜段与豆干条中大火翻炒 2 分钟至断生，倒回鸡肉与剩余生抽快速翻匀，尝味后再补入<b>盐 1g</b> 即可出锅。"}]},{"id":"apple_chicken_leg","name":"苹果焖鸡腿","tag":"一人份 · 先煎后炖 · 带皮去骨鸡腿+脆苹果","seasonName":"炒菜","cookedW":0,"splits":1,"note":"腌料（生抽10g+料酒10g+蚝油10g+白胡椒1g+淀粉3g）；料汁（生抽15g+老抽4g+蚝油10g+阿洛酮糖5g+清水120g）；收汁水淀粉（淀粉3g+清水12g）。苹果选脆富士带皮切厚片。","tips":["带皮鸡腿肉先煎出油脂再炖，更香且能锁住肉汁。","减脂版可替换为去皮去骨鸡腿肉，整份可降至约 652 kcal。"],"items":[{"key":"chickenleg_skinon_boneless","g":300,"stage":"主料"},{"key":"apple","g":200,"stage":"主料"},{"key":"onion","g":150,"stage":"主料"},{"key":"lightsoy","g":10,"stage":"腌料"},{"key":"wine","g":10,"stage":"腌料"},{"key":"oyster","g":10,"stage":"腌料"},{"key":"whitepepper","g":1,"stage":"腌料"},{"key":"cornstarch","g":3,"stage":"腌料"},{"key":"ginger","g":6,"stage":"调料"},{"key":"garlic","g":12,"stage":"调料"},{"key":"lightsoy","g":15,"stage":"碗汁"},{"key":"darksoy","g":4,"stage":"碗汁"},{"key":"oyster","g":10,"stage":"碗汁"},{"key":"allulose","g":5,"stage":"碗汁"},{"key":"cornstarch","g":3,"stage":"碗汁"},{"key":"water","g":132,"stage":"碗汁"},{"key":"oil","g":1,"stage":"油"}],"steps":[{"time":"腌制 15 分钟","title":"腌鸡腿肉","desc":"去骨带皮鸡腿肉加生抽 10g、料酒 10g、蚝油 10g、白胡椒粉 1g、玉米淀粉 3g 抓匀腌制。"},{"time":"煎至两面焦香","title":"煎出焦壳","desc":"锅刷食用油 1g，皮朝下煎出油脂与焦壳锁住肉汁，加入姜 6g、蒜 12g、洋葱 150g 炒香。"},{"time":"焖煮入味","title":"苹果焖煮","desc":"放入带皮苹果厚片 200g，倒入料汁（生抽 15g、老抽 4g、蚝油 10g、阿洛酮糖 5g、清水 120g），加盖焖煮至鸡肉熟透。"},{"time":"大火收汁","title":"勾芡出锅","desc":"淋入收汁水淀粉（淀粉 3g + 清水 12g），大火收汁至浓稠挂壁即可。"}]},{"id":"tomato_chicken_breast","name":"番茄鸡胸","tag":"两人份 · 3g少油 · 嫩滑低卡茄汁","seasonName":"炒菜","cookedW":0,"splits":2,"note":"腌料（生抽10g+白胡椒粉1g+小苏打1.5g+玉米淀粉5g）；碗汁（蚝油10g+生抽10g+玉米淀粉5g+清水50g）；小葱20g（可不放）。参考「三克油减脂实验室」两人份配方（原视频画面与标题均为鸡胸肉）。","tips":["小苏打 1.5g 配合玉米淀粉 5g 腌制，能让鸡胸肉保持嫩滑不柴。","想做滑嫩口感也可把鸡胸肉换成去皮去骨鸡腿肉。","小葱 20g 为出锅点缀，不放也可。"],"items":[{"key":"chickenbreast","g":500,"stage":"主料"},{"key":"tomato_provence","g":500,"stage":"主料"},{"key":"lightsoy","g":10,"stage":"腌料"},{"key":"whitepepper","g":1,"stage":"腌料"},{"key":"soda","g":1.5,"stage":"腌料"},{"key":"cornstarch","g":5,"stage":"腌料"},{"key":"scallion","g":20,"stage":"调料"},{"key":"oyster","g":10,"stage":"碗汁"},{"key":"lightsoy","g":10,"stage":"碗汁"},{"key":"cornstarch","g":5,"stage":"碗汁"},{"key":"water","g":50,"stage":"碗汁"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"腌制 15 分钟","title":"腌鸡胸肉","desc":"鸡胸肉 500g 切块或切条，加生抽 10g、白胡椒粉 1g、小苏打 1.5g、玉米淀粉 5g 抓匀腌制。"},{"time":"提前调匀","title":"调碗汁","desc":"碗中加入蚝油 10g、生抽 10g、玉米淀粉 5g、清水 50g，充分搅匀备用。"},{"time":"少油翻炒","title":"煎炒鸡胸与番茄","desc":"锅中放植物油 3g，下腌好的鸡胸肉炒至变色盛出；再下番茄 500g 翻炒出沙出汁。"},{"time":"勾芡收汁","title":"倒碗汁出锅","desc":"倒回鸡胸肉，淋入搅匀的碗汁大火翻炒至茄汁浓稠挂壁，出锅撒小葱 20g（可不放）。"}]},{"id":"qincaichaoxianggan","name":"芹菜炒香干","tag":"炒菜 · 低卡快手 · 5g 油 · 清香下饭","seasonName":"炒菜","cookedW":0,"splits":1,"note":"200g 香芹（约 2~3 根）配 100g 豆干/香干（约 2 块），仅用 5g 食用油。白糖取 1~2g 中间值 1.5g 提鲜；不吃辣可省去小米辣，蚝油亦可选。","tips":["豆干本身有咸度、生抽也含盐，食盐 <b>1g</b> 即可，出锅前先尝味","白糖 <b>1~2g</b> 仅作提鲜平衡咸味，吃不出甜味","小米辣 <b>10g</b>（约 1~2 个）切圈增辣，不吃辣可直接省略","香芹去老筋斜切段，大火快炒断生即可保持脆嫩"],"items":[{"key":"celery","g":200,"stage":"主料"},{"key":"tofugan","g":100,"stage":"主料"},{"key":"garlic","g":6,"stage":"调料"},{"key":"xiaomila","g":10,"stage":"调料"},{"key":"lightsoy","g":8,"stage":"调料"},{"key":"oyster","g":5,"stage":"调料"},{"key":"salt","g":1,"stage":"调料"},{"key":"sugar","g":1.5,"stage":"调料"},{"key":"oil","g":5,"stage":"油"}],"steps":[{"time":"备料","title":"切配食材与辅料","desc":"香芹 <b>200g</b>（约 2~3 根）洗净斜切段；豆干/香干 <b>100g</b>（约 2 块）切条或切片；大蒜 <b>6g</b>（约 2 瓣）切末或切片；小米辣 <b>10g</b>（约 1~2 个）切圈（不吃辣可不放）。"},{"time":"爆香","title":"蒜辣煸出香味","desc":"锅热倒入<b>食用油 5g</b>，下大蒜与小米辣小火爆香。"},{"time":"大火快炒","title":"合炒调味出锅","desc":"先下<b>豆干 100g</b> 翻炒至微香，再倒入<b>香芹 200g</b> 大火快炒断生；调入<b>生抽 8g、蚝油 5g（可选）、盐 1g、白糖 1~2g</b> 翻炒均匀即可出锅。"}]}];
const CN_SUBST: Record<string, string[]> = {"chickenbreast": ["chickenleg", "porklean", "fishmeat", "shrimp", "tofu"], "chickenleg": ["chickenbreast", "porklean", "beeflean"], "porklean": ["chickenbreast", "beeflean", "porkbelly", "fishmeat"], "porkbelly": ["porklean", "porkfat", "chickenleg"], "beeflean": ["porklean", "chickenbreast"], "porkfat": ["porkbelly", "oil", "lard"], "fishmeat": ["chickenbreast", "shrimp", "porklean"], "shrimp": ["fishmeat", "chickenbreast"], "tofu": ["chickenbreast", "fishmeat"], "egg": ["eggwhite", "milk", "yolk"], "eggwhite": ["egg", "milk"], "yolk": ["egg"], "milk": ["water", "stock"], "cornstarch": ["potatostarch", "tapioca", "wheatflour", "riceflour"], "potatostarch": ["cornstarch", "tapioca", "wheatflour"], "tapioca": ["cornstarch", "potatostarch"], "wheatflour": ["cornstarch", "riceflour", "breadcrumb"], "riceflour": ["wheatflour", "cornstarch"], "breadcrumb": ["wheatflour", "cornstarch"], "salt": ["lightsoy", "msg", "chickenbouillon"], "lightsoy": ["salt", "darksoy", "oyster"], "darksoy": ["lightsoy", "oyster"], "oyster": ["lightsoy", "darksoy"], "sugar": ["allulose", "allulose45", "erythritol", "honey"], "honey": ["sugar", "allulose"], "allulose": ["sugar", "allulose45", "erythritol"], "allulose45": ["sugar", "allulose", "erythritol"], "erythritol": ["sugar", "allulose"], "msg": ["chickenbouillon", "salt"], "chickenbouillon": ["msg", "salt"], "ice": ["water", "stock"], "water": ["ice", "stock", "milk"], "stock": ["water", "ice"], "porkloin": ["porklean", "chickenbreast", "beeflean"], "rapeseedoil": ["oil", "lard", "butter"], "oil": ["lard", "butter", "sesameoil"], "lard": ["oil", "butter"], "butter": ["oil", "lard"], "sesameoil": ["oil"], "whitepepper": ["blackpepper"], "blackpepper": ["whitepepper"], "soda": [], "shaojiaojiang": ["pixiandouban", "pickledchili", "xiaomila"]};
const TOAST_LIB_BASE: Record<string, ToastIng> = {"water": {"k_id": "water", "n": "水", "cat": "液体", "w": 100.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "g": 320.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "lactonetofu": {"k_id": "lactonetofu", "n": "绢豆腐（内酯豆腐）", "cat": "液体", "w": 92.0, "f": 1.4, "c": 2.2, "p": 3.9, "k": 37.3, "g": 150.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "breadflour": {"k_id": "breadflour", "n": "高筋面粉", "cat": "粉类", "w": 0.0, "f": 1.2, "c": 73.0, "p": 12.5, "k": 350.0, "g": 500.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "cakeflour": {"k_id": "cakeflour", "n": "低筋面粉", "cat": "粉类", "w": 0.0, "f": 0.9, "c": 77.0, "p": 8.5, "k": 352.0, "g": 500.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "wholewheat": {"k_id": "wholewheat", "n": "全麦粉", "cat": "粉类", "w": 0.0, "f": 2.5, "c": 68.0, "p": 13.5, "k": 340.0, "g": 500.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "glutflour": {"k_id": "glutflour", "n": "糯米粉", "cat": "粉类", "w": 12.5, "f": 1.0, "c": 81.0, "p": 6.5, "k": 355.0, "g": 50.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "riceflour": {"k_id": "riceflour", "n": "粘米粉", "cat": "粉类", "w": 11.5, "f": 1.0, "c": 80.0, "p": 6.5, "k": 356.0, "g": 50.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "ricepremix": {"k_id": "ricepremix", "n": "大米预拌粉", "cat": "粉类", "w": 10.0, "f": 2.6, "c": 62.7, "p": 24.8, "k": 378.0, "g": 250.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "milkpowder": {"k_id": "milkpowder", "n": "全脂奶粉", "cat": "粉类", "w": 3.0, "f": 28.0, "c": 38.3, "p": 25.2, "k": 506.0, "g": 20.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "cocoablue": {"k_id": "cocoablue", "n": "蓝黛可可粉", "cat": "粉类", "w": 5.0, "f": 10.8, "c": 53.3, "p": 25.1, "k": 414.0, "g": 20.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "milk": {"k_id": "milk", "n": "牛奶", "cat": "液体", "w": 87.7, "f": 4.5, "c": 5.5, "p": 4.0, "k": 78.5, "g": 320.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "cream": {"k_id": "cream", "n": "淡奶油", "cat": "液体", "w": 64.9, "f": 35.0, "c": 3.0, "p": 2.1, "k": 340.0, "g": 50.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "coconutmilk": {"k_id": "coconutmilk", "n": "椰浆", "cat": "液体", "w": 90.1, "f": 35.0, "c": 5.4, "p": 2.3, "k": 346.0, "g": 100.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "egg": {"k_id": "egg", "n": "全蛋液", "cat": "液体", "w": 75.2, "f": 10.0, "c": 0.7, "p": 12.6, "k": 144.0, "g": 50.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "yolk": {"k_id": "yolk", "n": "蛋黄", "cat": "液体", "w": 50.0, "f": 30.0, "c": 3.6, "p": 15.9, "k": 348.0, "g": 20.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "white": {"k_id": "white", "n": "蛋白", "cat": "液体", "w": 84.7, "f": 0.2, "c": 0.7, "p": 11.0, "k": 49.0, "g": 30.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "sugar": {"k_id": "sugar", "n": "细砂糖", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 400.0, "g": 50.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "icingsugar": {"k_id": "icingsugar", "n": "糖粉", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 400.0, "g": 50.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "honey": {"k_id": "honey", "n": "蜂蜜", "cat": "糖与甜味", "w": 20.0, "f": 0.0, "c": 80.0, "p": 0.3, "k": 321.0, "g": 40.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "lianru": {"k_id": "lianru", "n": "炼乳", "cat": "糖与甜味", "w": 26.0, "f": 8.0, "c": 56.5, "p": 7.7, "k": 328.0, "g": 24.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "maltose": {"k_id": "maltose", "n": "麦芽糖", "cat": "糖与甜味", "w": 15.0, "f": 0.0, "c": 80.0, "p": 0.2, "k": 320.0, "g": 30.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "erythritol": {"k_id": "erythritol", "n": "赤藓糖醇", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 0.0, "g": 30.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "allulose": {"k_id": "allulose", "n": "阿洛酮糖", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 98.0, "p": 0.0, "k": 40.0, "g": 50.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "allulose45": {"k_id": "allulose45", "n": "阿洛酮糖4.5倍甜", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 98.0, "p": 0.0, "k": 40.0, "g": 11.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "butter": {"k_id": "butter", "n": "黄油", "cat": "油脂", "w": 17.0, "f": 83.0, "c": 0.1, "p": 0.5, "k": 717.0, "g": 40.0, "flour": false, "liq": false, "sugar": false, "fat": true, "salt": false, "yeast": false}, "oil": {"k_id": "oil", "n": "植物油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 884.0, "g": 35.0, "flour": false, "liq": false, "sugar": false, "fat": true, "salt": false, "yeast": false}, "coconutoil": {"k_id": "coconutoil", "n": "椰子油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 892.0, "g": 35.0, "flour": false, "liq": false, "sugar": false, "fat": true, "salt": false, "yeast": false}, "salt": {"k_id": "salt", "n": "盐", "cat": "盐与酵母", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "g": 9.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": true, "yeast": false}, "yeastFresh": {"k_id": "yeastFresh", "n": "鲜酵母", "cat": "盐与酵母", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 105.0, "g": 15.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": true}, "yeastDry": {"k_id": "yeastDry", "n": "干酵母", "cat": "盐与酵母", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 105.0, "g": 5.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": true}};
// 膳食纤维 + 六种微量营养素（每 100g 可食部）：fb 纤维 g；ca 钙 / fe 铁 / zn 锌 / kp 钾 / mgo 镁 / vc 维C，单位 mg
// 取值参考《中国食物成分表》第 6 版与 USDA FoodData Central 的常见食材均值，干制品按干重、调味料按市售标签口径估算
type MicroRef = { fb: number; ca: number; fe: number; zn: number; kp: number; mgo: number; vc: number };
const MICRO_REF: Record<string, MicroRef> = {
  // —— 肉类 ——
  chickenbreast: { fb: 0, ca: 5, fe: 0.7, zn: 0.6, kp: 338, mgo: 28, vc: 0 },
  chickenleg: { fb: 0, ca: 8, fe: 1.0, zn: 1.3, kp: 250, mgo: 25, vc: 0 },
  chickenleg_skinless_bonein: { fb: 0, ca: 8, fe: 1.0, zn: 1.3, kp: 250, mgo: 25, vc: 0 },
  chickenleg_skinon_boneless: { fb: 0, ca: 9, fe: 1.1, zn: 1.2, kp: 220, mgo: 22, vc: 0 },
  chickenleg_skinon_bonein: { fb: 0, ca: 9, fe: 1.1, zn: 1.2, kp: 210, mgo: 21, vc: 0 },
  porklean: { fb: 0, ca: 6, fe: 1.0, zn: 2.0, kp: 305, mgo: 25, vc: 0 },
  porkbelly: { fb: 0, ca: 5, fe: 0.9, zn: 1.5, kp: 220, mgo: 18, vc: 0 },
  beeflean: { fb: 0, ca: 8, fe: 2.8, zn: 4.5, kp: 320, mgo: 22, vc: 0 },
  porkloin: { fb: 0, ca: 6, fe: 1.2, zn: 2.2, kp: 330, mgo: 26, vc: 0 },
  porkfat: { fb: 0, ca: 3, fe: 0.3, zn: 0.5, kp: 60, mgo: 5, vc: 0 },
  meat_saozi: { fb: 0.2, ca: 8, fe: 1.3, zn: 2.0, kp: 260, mgo: 20, vc: 0 },
  // —— 水产 ——
  fishmeat: { fb: 0, ca: 25, fe: 0.5, zn: 0.5, kp: 300, mgo: 25, vc: 0 },
  shrimp: { fb: 0, ca: 60, fe: 1.0, zn: 1.3, kp: 250, mgo: 35, vc: 0 },
  // —— 蛋豆乳 ——
  egg: { fb: 0, ca: 56, fe: 1.8, zn: 1.1, kp: 154, mgo: 10, vc: 0 },
  eggwhite: { fb: 0, ca: 9, fe: 0.1, zn: 0.03, kp: 142, mgo: 11, vc: 0 },
  white: { fb: 0, ca: 9, fe: 0.1, zn: 0.03, kp: 142, mgo: 11, vc: 0 },
  yolk: { fb: 0, ca: 129, fe: 6.0, zn: 2.5, kp: 117, mgo: 12, vc: 0 },
  milk: { fb: 0, ca: 104, fe: 0.3, zn: 0.4, kp: 109, mgo: 11, vc: 1 },
  milk40_cb: { fb: 0, ca: 120, fe: 0.3, zn: 0.4, kp: 130, mgo: 12, vc: 1 },
  tofu: { fb: 0.4, ca: 78, fe: 1.9, zn: 0.6, kp: 120, mgo: 36, vc: 0 },
  tofugan: { fb: 1.0, ca: 300, fe: 4.0, zn: 1.8, kp: 160, mgo: 60, vc: 0 },
  lactonetofu: { fb: 0.3, ca: 50, fe: 1.0, zn: 0.5, kp: 90, mgo: 25, vc: 0 },
  // —— 蔬菜 ——
  carrot: { fb: 2.8, ca: 33, fe: 0.5, zn: 0.3, kp: 190, mgo: 14, vc: 13 },
  onion: { fb: 1.7, ca: 23, fe: 0.2, zn: 0.2, kp: 146, mgo: 10, vc: 7 },
  mushroom: { fb: 3.3, ca: 2, fe: 0.3, zn: 0.7, kp: 20, mgo: 11, vc: 1 },
  scallion: { fb: 2.2, ca: 72, fe: 1.3, zn: 0.3, kp: 144, mgo: 18, vc: 17 },
  ginger: { fb: 2.7, ca: 27, fe: 1.4, zn: 0.3, kp: 415, mgo: 43, vc: 4 },
  garlic: { fb: 1.0, ca: 38, fe: 1.7, zn: 1.0, kp: 530, mgo: 25, vc: 7 },
  cucumber: { fb: 0.5, ca: 24, fe: 0.5, zn: 0.2, kp: 102, mgo: 15, vc: 9 },
  blackfungus: { fb: 29.9, ca: 247, fe: 97.4, zn: 3.2, kp: 757, mgo: 143, vc: 0 },
  potato: { fb: 1.1, ca: 8, fe: 0.8, zn: 0.4, kp: 342, mgo: 23, vc: 27 },
  greenpepper: { fb: 1.4, ca: 14, fe: 0.8, zn: 0.2, kp: 209, mgo: 15, vc: 72 },
  pickledmustard: { fb: 1.9, ca: 60, fe: 1.5, zn: 0.4, kp: 180, mgo: 15, vc: 5 },
  enoki: { fb: 2.7, ca: 1, fe: 1.4, zn: 0.4, kp: 195, mgo: 17, vc: 2 },
  celtuce: { fb: 1.0, ca: 23, fe: 0.9, zn: 0.3, kp: 212, mgo: 19, vc: 4 },
  pickledginger: { fb: 2.0, ca: 40, fe: 1.2, zn: 0.4, kp: 150, mgo: 15, vc: 3 },
  tomato_provence: { fb: 0.9, ca: 10, fe: 0.4, zn: 0.2, kp: 179, mgo: 9, vc: 19 },
  driedshiitake: { fb: 31.6, ca: 83, fe: 10.5, zn: 8.6, kp: 464, mgo: 147, vc: 5 },
  celery: { fb: 1.4, ca: 80, fe: 1.2, zn: 0.2, kp: 206, mgo: 18, vc: 22 },
  xingbaogu: { fb: 2.1, ca: 3, fe: 0.8, zn: 0.7, kp: 242, mgo: 15, vc: 0 },
  koumo: { fb: 2.0, ca: 6, fe: 1.5, zn: 0.9, kp: 318, mgo: 11, vc: 2 },
  baicai: { fb: 0.9, ca: 51, fe: 0.4, zn: 0.2, kp: 90, mgo: 11, vc: 20 },
  bocai: { fb: 3.1, ca: 66, fe: 2.6, zn: 0.5, kp: 311, mgo: 58, vc: 32 },
  shengcai: { fb: 1.3, ca: 34, fe: 0.9, zn: 0.2, kp: 170, mgo: 12, vc: 13 },
  youmaicai: { fb: 1.5, ca: 70, fe: 1.2, zn: 0.4, kp: 240, mgo: 29, vc: 20 },
  xiaobaicai: { fb: 1.4, ca: 90, fe: 1.9, zn: 0.4, kp: 274, mgo: 28, vc: 28 },
  jiucai: { fb: 1.4, ca: 42, fe: 1.6, zn: 0.4, kp: 247, mgo: 24, vc: 24 },
  kongxincai: { fb: 1.4, ca: 99, fe: 2.3, zn: 0.4, kp: 243, mgo: 29, vc: 25 },
  luobo: { fb: 1.0, ca: 36, fe: 0.5, zn: 0.3, kp: 173, mgo: 12, vc: 21 },
  lianou: { fb: 2.6, ca: 39, fe: 1.4, zn: 0.3, kp: 243, mgo: 19, vc: 44 },
  shanyao: { fb: 0.8, ca: 16, fe: 0.3, zn: 0.2, kp: 213, mgo: 20, vc: 5 },
  lipuyutou: { fb: 1.0, ca: 35, fe: 0.9, zn: 0.5, kp: 370, mgo: 22, vc: 5 },
  xihongshi: { fb: 0.5, ca: 10, fe: 0.4, zn: 0.1, kp: 163, mgo: 9, vc: 14 },
  qiezi: { fb: 1.3, ca: 24, fe: 0.5, zn: 0.2, kp: 142, mgo: 13, vc: 5 },
  donggua: { fb: 0.7, ca: 19, fe: 0.2, zn: 0.1, kp: 78, mgo: 8, vc: 18 },
  nangua: { fb: 0.8, ca: 16, fe: 0.4, zn: 0.1, kp: 145, mgo: 8, vc: 8 },
  sigua: { fb: 0.6, ca: 14, fe: 0.4, zn: 0.2, kp: 115, mgo: 11, vc: 5 },
  kugua: { fb: 1.4, ca: 14, fe: 0.7, zn: 0.3, kp: 256, mgo: 18, vc: 56 },
  doujiao: { fb: 2.1, ca: 42, fe: 1.5, zn: 0.4, kp: 145, mgo: 27, vc: 18 },
  sijidou: { fb: 2.1, ca: 42, fe: 1.5, zn: 0.3, kp: 123, mgo: 27, vc: 12 },
  wandou: { fb: 3.0, ca: 21, fe: 1.7, zn: 0.5, kp: 332, mgo: 43, vc: 14 },
  maodou: { fb: 4.0, ca: 135, fe: 3.5, zn: 0.5, kp: 478, mgo: 70, vc: 27 },
  helandou: { fb: 2.0, ca: 45, fe: 1.4, zn: 0.3, kp: 116, mgo: 26, vc: 16 },
  jiangdou: { fb: 2.0, ca: 40, fe: 1.4, zn: 0.4, kp: 137, mgo: 25, vc: 18 },
  pinggu: { fb: 2.3, ca: 5, fe: 1.0, zn: 0.6, kp: 258, mgo: 14, vc: 4 },
  muer_wet: { fb: 2.6, ca: 25, fe: 5.0, zn: 0.6, kp: 120, mgo: 20, vc: 0 },
  xilanhua: { fb: 1.6, ca: 67, fe: 1.0, zn: 0.4, kp: 316, mgo: 15, vc: 51 },
  huayecai: { fb: 1.8, ca: 24, fe: 0.8, zn: 0.3, kp: 299, mgo: 18, vc: 61 },
  jielan: { fb: 1.6, ca: 128, fe: 1.0, zn: 0.5, kp: 292, mgo: 20, vc: 51 },
  xilantai: { fb: 1.7, ca: 90, fe: 0.9, zn: 0.4, kp: 280, mgo: 18, vc: 50 },
  apple: { fb: 1.2, ca: 4, fe: 0.6, zn: 0.2, kp: 83, mgo: 4, vc: 4 },
  // —— 粉与淀粉 / 主食 ——
  cornstarch: { fb: 0, ca: 3, fe: 0.1, zn: 0.1, kp: 9, mgo: 2, vc: 0 },
  potatostarch: { fb: 0, ca: 6, fe: 0.1, zn: 0.1, kp: 9, mgo: 3, vc: 0 },
  tapioca: { fb: 0, ca: 4, fe: 0.1, zn: 0.1, kp: 6, mgo: 2, vc: 0 },
  wheatflour: { fb: 2.1, ca: 27, fe: 2.2, zn: 1.1, kp: 190, mgo: 32, vc: 0 },
  riceflour: { fb: 0.6, ca: 8, fe: 1.6, zn: 1.4, kp: 60, mgo: 11, vc: 0 },
  qiaotou_steammix: { fb: 1.5, ca: 30, fe: 1.5, zn: 1.0, kp: 150, mgo: 30, vc: 0 },
  breadcrumb: { fb: 2.7, ca: 100, fe: 2.5, zn: 1.0, kp: 200, mgo: 30, vc: 0 },
  purplepotato: { fb: 8.0, ca: 40, fe: 3.0, zn: 1.5, kp: 400, mgo: 50, vc: 5 },
  breadflour: { fb: 2.7, ca: 20, fe: 1.3, zn: 0.9, kp: 130, mgo: 22, vc: 0 },
  cakeflour: { fb: 1.5, ca: 15, fe: 0.8, zn: 0.6, kp: 100, mgo: 15, vc: 0 },
  wholewheat: { fb: 10.7, ca: 34, fe: 3.6, zn: 2.6, kp: 360, mgo: 137, vc: 0 },
  glutflour: { fb: 0.6, ca: 8, fe: 1.6, zn: 1.4, kp: 60, mgo: 11, vc: 0 },
  ricepremix: { fb: 1.0, ca: 15, fe: 1.0, zn: 1.0, kp: 100, mgo: 20, vc: 0 },
  milkpowder: { fb: 0, ca: 940, fe: 0.6, zn: 3.5, kp: 1330, mgo: 110, vc: 2 },
  multigrainrice: { fb: 3.0, ca: 20, fe: 1.5, zn: 1.2, kp: 200, mgo: 60, vc: 0 },
  sams_oats: { fb: 10.0, ca: 60, fe: 5.0, zn: 3.0, kp: 380, mgo: 140, vc: 0 },
  wuchangrice_cb: { fb: 0.6, ca: 8, fe: 0.5, zn: 1.0, kp: 60, mgo: 20, vc: 0 },
  blackrice_zyc: { fb: 3.0, ca: 15, fe: 2.5, zn: 2.0, kp: 180, mgo: 90, vc: 0 },
  oatrice_ne: { fb: 4.0, ca: 20, fe: 3.0, zn: 2.5, kp: 260, mgo: 100, vc: 0 },
  // —— 调味料 ——
  salt: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  sugar: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  icingsugar: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  honey: { fb: 0, ca: 6, fe: 0.4, zn: 0.2, kp: 50, mgo: 2, vc: 0 },
  allulose: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  allulose45: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  erythritol: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  maltose: { fb: 0, ca: 5, fe: 0.2, zn: 0.1, kp: 20, mgo: 5, vc: 0 },
  lianru: { fb: 0, ca: 290, fe: 0.2, zn: 1.1, kp: 350, mgo: 25, vc: 2 },
  msg: { fb: 0, ca: 5, fe: 0.1, zn: 0.1, kp: 8, mgo: 2, vc: 0 },
  chickenbouillon: { fb: 0.5, ca: 40, fe: 1.0, zn: 0.6, kp: 300, mgo: 25, vc: 0 },
  lightsoy: { fb: 0.2, ca: 60, fe: 1.5, zn: 0.4, kp: 320, mgo: 55, vc: 0 },
  darksoy: { fb: 0.2, ca: 70, fe: 2.0, zn: 0.5, kp: 400, mgo: 60, vc: 0 },
  oyster: { fb: 0, ca: 40, fe: 1.0, zn: 1.2, kp: 230, mgo: 25, vc: 0 },
  pixiandouban: { fb: 1.0, ca: 50, fe: 2.0, zn: 0.5, kp: 250, mgo: 40, vc: 0 },
  whitevinegar: { fb: 0, ca: 10, fe: 0.2, zn: 0.1, kp: 30, mgo: 3, vc: 0 },
  wine: { fb: 0, ca: 5, fe: 0.1, zn: 0.1, kp: 20, mgo: 3, vc: 0 },
  whitepepper: { fb: 25.0, ca: 150, fe: 6.0, zn: 1.5, kp: 400, mgo: 100, vc: 0 },
  blackpepper: { fb: 25.0, ca: 200, fe: 10.0, zn: 1.7, kp: 1300, mgo: 170, vc: 0 },
  cuminpowder: { fb: 10.0, ca: 900, fe: 66.0, zn: 4.8, kp: 1700, mgo: 360, vc: 0 },
  onionpowder: { fb: 5.0, ca: 120, fe: 2.0, zn: 1.0, kp: 800, mgo: 60, vc: 0 },
  gingerpowder: { fb: 12.0, ca: 110, fe: 12.0, zn: 3.0, kp: 1300, mgo: 180, vc: 0 },
  onionpow: { fb: 6.0, ca: 200, fe: 3.0, zn: 1.5, kp: 900, mgo: 80, vc: 0 },
  garlicpow: { fb: 8.0, ca: 150, fe: 4.0, zn: 3.0, kp: 1100, mgo: 70, vc: 0 },
  orleansmix: { fb: 1.0, ca: 80, fe: 1.5, zn: 0.5, kp: 400, mgo: 40, vc: 0 },
  pickledchili: { fb: 2.0, ca: 20, fe: 1.0, zn: 0.3, kp: 200, mgo: 15, vc: 25 },
  drychili: { fb: 41.0, ca: 148, fe: 6.0, zn: 1.6, kp: 1085, mgo: 130, vc: 0 },
  sichuanpepper: { fb: 28.7, ca: 160, fe: 8.5, zn: 1.9, kp: 2040, mgo: 110, vc: 0 },
  shisanxiang: { fb: 15.0, ca: 200, fe: 8.0, zn: 2.0, kp: 900, mgo: 100, vc: 0 },
  heinz_ketchup0: { fb: 1.0, ca: 20, fe: 0.5, zn: 0.2, kp: 360, mgo: 15, vc: 8 },
  kikkoman_sukiyaki: { fb: 0.1, ca: 20, fe: 0.5, zn: 0.2, kp: 250, mgo: 40, vc: 0 },
  redyeast: { fb: 0, ca: 20, fe: 1.0, zn: 0.5, kp: 100, mgo: 20, vc: 0 },
  xiaomila: { fb: 2.0, ca: 20, fe: 1.0, zn: 0.3, kp: 250, mgo: 20, vc: 100 },
  jinshanxuecai: { fb: 2.5, ca: 120, fe: 3.0, zn: 0.5, kp: 250, mgo: 25, vc: 10 },
  shaojiaojiang: { fb: 2.0, ca: 25, fe: 1.0, zn: 0.3, kp: 220, mgo: 18, vc: 30 },
  // —— 液体 / 油脂 / 添加 ——
  ice: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  water: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  stock: { fb: 0, ca: 5, fe: 0.2, zn: 0.2, kp: 80, mgo: 8, vc: 0 },
  pickledchiliwater: { fb: 0, ca: 10, fe: 0.3, zn: 0.1, kp: 80, mgo: 8, vc: 2 },
  oil: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  rapeseedoil: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  lard: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  butter: { fb: 0, ca: 15, fe: 0.2, zn: 0.1, kp: 20, mgo: 2, vc: 0 },
  coconutoil: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  sesameoil: { fb: 0, ca: 9, fe: 2.0, zn: 0.2, kp: 10, mgo: 3, vc: 0 },
  soda: { fb: 0, ca: 0, fe: 0, zn: 0, kp: 0, mgo: 0, vc: 0 },
  cream: { fb: 0, ca: 70, fe: 0.2, zn: 0.3, kp: 90, mgo: 7, vc: 1 },
  coconutmilk: { fb: 0, ca: 20, fe: 0.6, zn: 0.4, kp: 250, mgo: 30, vc: 1 },
  yeastFresh: { fb: 8.0, ca: 20, fe: 2.0, zn: 5.0, kp: 600, mgo: 40, vc: 0 },
  yeastDry: { fb: 26.0, ca: 30, fe: 2.2, zn: 8.0, kp: 955, mgo: 54, vc: 0 },
};
const MICRO_KEYS: (keyof MicroRef)[] = ['fb', 'ca', 'fe', 'zn', 'kp', 'mgo', 'vc'];
// 取出食材自带（自定义录入）的微量值，只保留确有数字的键
const pickMicro = (src: Partial<MicroRef> | undefined): Partial<MicroRef> => {
  const out: Partial<MicroRef> = {};
  if (!src) return out;
  MICRO_KEYS.forEach((key) => {
    const v = (src as any)[key];
    if (typeof v === 'number' && isFinite(v)) (out as any)[key] = v;
  });
  return out;
};
const TOAST_CAT_ORDER: string[] = ["粉类", "液体", "糖与甜味", "油脂", "盐与酵母", "种面"];
// 种面由「＋ 添加种面」板块管，不参与材料分组的快捷加料
const TOAST_QUICK_CATS: string[] = TOAST_CAT_ORDER.filter((c) => c !== '种面');
// 烘焙材料分组配色（与食材库大类一一对应；2026-12-30 按用户效果图取色）
const TOAST_CAT_COLOR: Record<string, string> = {
  粉类: '#EE4B37',
  液体: '#3069F1',
  糖与甜味: '#945CFA',
  油脂: '#FC9C08',
  盐与酵母: '#158F6B',
  种面: '#7A5EA8',
};
const TOAST_PRESETS: ToastRecipe[] = [{"id": "straight", "name": "直接法白吐司", "cat": "direct", "tag": "直接法", "desc": "基础高筋白吐司，操作简单", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 500.0, "note": ""}, {"key": "water", "name": "水", "cat": "液体", "g": 320.0, "note": ""}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 40.0, "note": ""}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 9.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 5.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 30.0, "note": ""}], "prefs": []}, {"id": "sticky", "name": "糯米汤种炼乳吐司", "cat": "tang", "tag": "汤种", "desc": "糯米汤种 + 炼乳，软糯保湿", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 490.0, "note": ""}, {"key": "glutflour", "name": "糯米粉", "cat": "粉类", "g": 50.0, "note": "主面另加"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 110.0, "note": "先加一部分，预留后加"}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 50.0, "note": "常温"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 50.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 24.0, "note": "雀巢鹰唛白罐"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 8.0, "note": "主面 7g + 汤种内 1g"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 5.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 40.0, "note": "室温软化"}], "prefs": [{"kind": "tang", "name": "糯米汤种", "flourKey": "glutflour", "liquidKey": "milk", "yeastKey": "", "pct": 8.4746, "hydro": 6}]}, {"id": "doublePref", "name": "烫种波兰种双种面吐司", "cat": "double", "tag": "双种面", "desc": "烫种 10% + 波兰种 20%", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 350.0, "note": ""}, {"key": "water", "name": "水", "cat": "液体", "g": 80.0, "note": "主面用，预留 10g 后加"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 60.0, "note": "后加"}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 50.0, "note": "常温"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 40.0, "note": ""}, {"key": "honey", "name": "蜂蜜", "cat": "糖与甜味", "g": 15.0, "note": "增湿防老化"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 9.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 4.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 35.0, "note": "室温软化，后油法"}], "prefs": [{"kind": "yudane", "name": "烫种", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 10, "hydro": 2}, {"kind": "pool", "name": "波兰种", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "yeastDry", "pct": 20, "hydro": 1}]}, {"id": "waterWave", "name": "水波吐司", "cat": "tang", "tag": "烫种", "desc": "烫种 20%，含水约 90%", "boxes": 1, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 200.0, "note": "主面部分"}, {"key": "milkpowder", "name": "全脂奶粉", "cat": "粉类", "g": 10.0, "note": "增香上色"}, {"key": "water", "name": "水", "cat": "液体", "g": 175.0, "note": "预留 20g 分次加（含烫种共 225g）"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 15.0, "note": "主面用，烫种里另有 5g"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 15.0, "note": "后油法，软化分次加"}], "prefs": [{"kind": "yudane", "name": "烫种", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 20, "hydro": 1, "extras": [{"key": "sugar", "g": 5}, {"key": "salt", "g": 4}]}]}, {"id": "ginza", "name": "银座牛奶汤种生吐司（烤箱外的守望者）", "cat": "tang", "tag": "汤种", "desc": "全奶汤种 + 蜂蜜炼乳淡奶油", "boxes": 1, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 230.0, "note": ""}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 90.0, "note": "冷藏后加"}, {"key": "cream", "name": "淡奶油", "cat": "液体", "g": 25.0, "note": "冷藏"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 25.0, "note": ""}, {"key": "honey", "name": "蜂蜜", "cat": "糖与甜味", "g": 15.0, "note": "银座风格用蜂蜜"}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 10.0, "note": "雀巢鹰唛白罐"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 20.0, "note": "后油法，分次加"}], "prefs": [{"kind": "tang", "name": "牛奶汤种", "flourKey": "breadflour", "liquidKey": "milk", "yeastKey": "", "pct": 8, "hydro": 5}]}, {"id": "linyuwei", "name": "林育玮绸缎质感生吐司", "cat": "direct", "tag": "直接法", "desc": "淡奶油 + 黄油，轻盈微甜", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 500.0, "note": ""}, {"key": "water", "name": "水", "cat": "液体", "g": 280.0, "note": "冰水"}, {"key": "cream", "name": "淡奶油", "cat": "液体", "g": 100.0, "note": "冷藏/冰茬"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 50.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 25.0, "note": "雀巢鹰唛白罐"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 7.5, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 5.3, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 45.0, "note": "后油法，软化后加"}], "prefs": []}, {"id": "nuomi", "name": "糯米汤种吐司（450g单盒）", "cat": "tang", "tag": "汤种", "desc": "糯米粉 28g 汤种，强保水", "boxes": 1, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 250.0, "note": ""}, {"key": "glutflour", "name": "糯米粉", "cat": "粉类", "g": 25.0, "note": "主面另加；支链淀粉高，强保水黏糯"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 30.0, "note": ""}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 28.0, "note": "常温"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 83.0, "note": "预留 20g 后加；高湿天分次加"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 2.5, "note": ""}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 4.0, "note": "主面团；汤种内另有 0.5g"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 17.0, "note": "后油法，软化后加"}], "prefs": [{"kind": "tang", "name": "糯米汤种（前一晚）", "flourKey": "glutflour", "liquidKey": "milk", "yeastKey": "", "pct": 9.24, "hydro": 5.43, "lockF": true, "fg": 28, "lockL": true, "lg": 152, "lockY": true, "yg": 0, "extras": [{"key": "salt", "g": 0.5}]}]}, {"id": "wukeji", "name": "中种 + 汤种吴克己双种面吐司", "cat": "double", "tag": "双种面", "desc": "冷藏中种 318g + 汤种 20g", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 212.0, "note": ""}, {"key": "water", "name": "冰水", "cat": "液体", "g": 100.0, "note": "主面用，冰水"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 60.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 27.0, "note": "雀巢鹰唛白罐"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 8.0, "note": "主面团；中种内另有 1g"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 1.1, "note": "≈鲜酵母 3.3g"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 27.0, "note": "后油法，软化后加"}], "prefs": [{"kind": "biga", "name": "中种面团", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "yeastDry", "pct": 57.82, "hydro": 0.57, "lockF": true, "fg": 318, "lockL": true, "lg": 180, "lockY": true, "yg": 3, "extras": [{"key": "salt", "g": 1}]}, {"kind": "tang", "name": "汤种面团", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 3.64, "hydro": 5, "lockF": true, "fg": 20, "lockL": true, "lg": 100, "lockY": true, "yg": 0}]}, {"id": "dacong", "name": "100%温泉汤种吐司（面包大聪）", "cat": "tang", "tag": "100%汤种", "desc": "60~65℃ 温泉糊化，超软拉丝", "boxes": 1, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 30.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 10.0, "note": "雀巢鹰唛白罐"}, {"key": "milkpowder", "name": "全脂奶粉", "cat": "粉类", "g": 10.0, "note": "完达山全脂"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 40.0, "note": "冷藏"}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 10.0, "note": "常温"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 20.0, "note": "后油法，软化后加"}], "prefs": [{"kind": "tang", "name": "温泉汤种（前一晚）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 89.29, "hydro": 0.56, "lockF": true, "fg": 250, "lockL": true, "lg": 140, "lockY": true, "yg": 0, "extras": [{"key": "sugar", "g": 25}, {"key": "salt", "g": 1}]}]}, {"id": "juhao", "name": "句号：棉花汤种生吐司", "cat": "tang", "tag": "汤种", "desc": "牛奶汤种，约 100% 超高水", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 400.0, "note": ""}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 40.0, "note": ""}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 7.0, "note": ""}, {"key": "cream", "name": "淡奶油", "cat": "液体", "g": 96.0, "note": "冷藏"}, {"key": "honey", "name": "蜂蜜", "cat": "糖与甜味", "g": 16.0, "note": ""}, {"key": "milkpowder", "name": "全脂奶粉", "cat": "粉类", "g": 16.0, "note": "完达山全脂"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 180.0, "note": "冷藏"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 4.3, "note": ""}, {"key": "butter", "name": "发酵黄油", "cat": "油脂", "g": 45.0, "note": "后油法，软化后加"}], "prefs": [{"kind": "tang", "name": "棉花汤种（前一晚）", "flourKey": "breadflour", "liquidKey": "milk", "yeastKey": "", "pct": 11.11, "hydro": 5.4, "lockF": true, "fg": 50, "lockL": true, "lg": 270, "lockY": true, "yg": 0}]}, {"id": "leno", "name": "LENO 95%复刻神户人生吐司", "cat": "double", "tag": "双种面", "desc": "冷藏中种 + 粘米粉烫种", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 212.0, "note": "主面部分"}, {"key": "water", "name": "水", "cat": "液体", "g": 150.0, "note": "按面粉吸水性增减，预留分次加"}, {"key": "cream", "name": "淡奶油", "cat": "液体", "g": 27.0, "note": "冷藏"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 50.0, "note": ""}, {"key": "honey", "name": "洋槐花蜜", "cat": "糖与甜味", "g": 30.0, "note": "按蜂蜜口径：含水20%/碳水80%"}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 27.0, "note": "北海道炼乳，罐身参数未明，暂按雀巢鹰唛口径：含水26%/脂8.0%/碳水56.5%"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 35.0, "note": "后油法，软化后加"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 4.0, "note": "主面团；中种 2g + 烫种 3g 另计"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 1.0, "note": "主面；中种另加 2.7g；高糖方建议耐高糖干酵母"}], "prefs": [{"kind": "biga", "name": "冷藏中种（前一晚）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "yeastDry", "pct": 53.9, "hydro": 0.566, "lockF": true, "fg": 318, "lockL": true, "lg": 180, "lockY": true, "yg": 2.7, "extras": [{"key": "salt", "g": 2}]}, {"kind": "yudane", "name": "粘米粉烫种", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 10.17, "hydro": 2.67, "lockF": true, "fg": 30, "lockL": true, "lg": 80, "lockY": true, "yg": 0, "extras": [{"key": "riceflour", "g": 30, "unverified": {"src": "USDA Rice flour / 日本食品成分库 米粉 / 法国 Ciqual 米粉均值", "na": "5~15mg", "remark": "非面筋粉（无麸质），持气性弱于高筋粉，占总粉比例不宜过高；糊化后黏糯，属隐性吸水材料。"}}, {"key": "sugar", "g": 3}, {"key": "salt", "g": 3}]}]}, {"id": "ricepremix", "name": "大米预拌粉吐司", "cat": "direct", "tag": "直接法", "desc": "大米预拌粉与高筋粉 1:1", "boxes": 2, "items": [{"key": "ricepremix", "name": "大米预拌粉", "cat": "粉类", "g": 250.0, "note": "面包专用米预拌粉，含谷朊蛋白"}, {"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 250.0, "note": ""}, {"key": "water", "name": "水", "cat": "液体", "g": 300.0, "note": "按面粉吸水性增减，预留分次加"}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 50.0, "note": "常温；一颗约 50g"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 50.0, "note": ""}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 6.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 60.0, "note": "后油法，软化后加"}], "prefs": []}, {"id": "even", "name": "even波兰种汤种95%含水量吐司", "cat": "double", "tag": "双种面", "desc": "汤种 20g + 波兰种 100g", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 400.0, "note": "原方500g已扣波兰种100g；总粉520g（含汤种20g）"}, {"key": "water", "name": "水", "cat": "液体", "g": 280.0, "note": "原方320g-波兰种100g；含后加水60g，高湿天预留约13g分次补"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 35.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 30.0, "note": "雀巢鹰唛白罐：含水26%/脂8.0%/碳水56.5%"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 30.0, "note": "后油法，软化至手指可轻松按下"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 8.0, "note": "标准下沿；建议补到10~11g（1.8~2.0%）"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 4.0, "note": ""}], "prefs": [{"kind": "tang", "name": "汤种（冷藏2h以上）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 3.85, "hydro": 5, "lockF": true, "fg": 20, "lockL": true, "lg": 100, "lockY": true, "yg": 0}, {"kind": "pool", "name": "波兰种（发至两倍大）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "yeastDry", "pct": 19.23, "hydro": 1, "lockF": true, "fg": 100, "lockL": true, "lg": 100, "lockY": true, "yg": 1}]}, {"id": "hokkaido511", "name": "100%中种北海道吐司（啊呜511）", "cat": "biga", "tag": "100%中种", "desc": "全粉冷藏中种，奶香浓郁", "boxes": 2, "items": [{"key": "milkpowder", "name": "全脂奶粉", "cat": "粉类", "g": 30.0, "note": "完达山全脂"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 75.0, "note": "主面用；中种内另有 15g"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 20.0, "note": "后油法，软化后加"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 7.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 2.0, "note": "主面；中种另有 3g；高糖方建议耐高糖干酵母"}, {"key": "white", "name": "蛋白", "cat": "液体", "g": 40.0, "note": "主面用；中种另有 35g"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 25.0, "note": "可预留调整；中种另有 200g"}], "prefs": [{"kind": "biga", "name": "中种面团（冷藏12h以上）", "flourKey": "breadflour", "liquidKey": "milk", "yeastKey": "yeastDry", "pct": 100, "hydro": 0.75, "lockF": true, "fg": 500, "lockL": true, "lg": 200, "lockY": true, "yg": 3, "extras": [{"key": "cream", "g": 140}, {"key": "white", "g": 35}, {"key": "sugar", "g": 15}]}]}, {"id": "doufutusi2", "createdAt": 1798352815859, "name": "豆腐吐司 2.0", "cat": "tang", "tag": "100%汤种", "desc": "100% 65℃ 温水汤种 + 绢豆腐分次打，软糯拉丝", "boxes": 4, "items": [{"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 25, "note": ""}, {"key": "lactonetofu", "name": "绢豆腐（内酯豆腐）", "cat": "液体", "g": 150, "note": "分三次加入，完全吸收后再加下一次；一开始像一滩泥，耐心打至成团"}, {"key": "yeastFresh", "name": "鲜酵母", "cat": "盐与酵母", "g": 12.5, "note": "≈干酵母 5g"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 25, "note": "豆腐加完、面团重新离缸后加，打至约 9.5 成筋薄而有韧性的膜"}], "prefs": [{"kind": "tang", "name": "65℃ 温水汤种（前一晚冷藏）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 100, "hydro": 0.66, "lockF": true, "fg": 500, "lockL": true, "lg": 330, "lockY": true, "yg": 0, "extras": [{"key": "sugar", "g": 35}, {"key": "salt", "g": 7.5}]}]}];
const TOAST_SUBST: Record<string, string[]> = {"lactonetofu": ["milk", "cream", "egg"], "milk": ["water", "milkpowder", "cream", "coconutmilk", "egg"], "water": ["milk", "cream", "coconutmilk", "egg"], "cream": ["milk", "butter", "coconutmilk", "coconutoil"], "coconutmilk": ["milk", "cream", "water"], "milkpowder": ["milk"], "egg": ["yolk", "white", "milk", "cream"], "yolk": ["egg", "cream"], "white": ["egg", "water"], "lianru": ["honey", "sugar", "maltose", "milkpowder"], "honey": ["lianru", "sugar", "maltose"], "sugar": ["honey", "lianru", "icingsugar", "maltose", "erythritol", "allulose", "allulose45"], "allulose": ["sugar", "allulose45", "erythritol"], "allulose45": ["sugar", "allulose"], "icingsugar": ["sugar", "honey"], "maltose": ["honey", "lianru", "sugar"], "erythritol": ["sugar", "honey"], "butter": ["oil", "coconutoil", "cream"], "oil": ["butter", "coconutoil"], "coconutoil": ["butter", "oil"], "breadflour": ["cakeflour", "wholewheat", "glutflour", "riceflour", "ricepremix"], "cakeflour": ["breadflour", "wholewheat"], "wholewheat": ["breadflour", "cakeflour"], "glutflour": ["breadflour", "cakeflour", "riceflour"], "riceflour": ["breadflour", "cakeflour", "glutflour"], "ricepremix": ["breadflour", "cakeflour", "riceflour"], "yeastFresh": ["yeastDry"], "yeastDry": ["yeastFresh"], "salt": []};
const TOAST_KIND_LABEL: Record<string, string> = {"tang": "汤种", "yudane": "烫种", "pool": "波兰种", "biga": "中种", "custom": "自定义种面"};
// 种面类型配色（2026-12-30 按用户效果图取色：文字 / 描边 / 淡底）
const TOAST_KIND_COLOR: Record<string, { c: string; b: string; bg: string }> = {
  tang: { c: '#E6570E', b: '#FBC0A0', bg: '#FFF0E9' },
  yudane: { c: '#C1610E', b: '#EECD9D', bg: '#FCF6E4' },
  pool: { c: '#0C5644', b: '#92CDCC', bg: '#E1F1F0' },
  biga: { c: '#692DCF', b: '#C6A7F4', bg: '#F0E8FC' },
  custom: { c: '#475569', b: '#CBD5E1', bg: '#F1F5F9' },
};


// ======================== HELPERS ========================

function renderRichText(raw: string): React.ReactNode {
  if (!raw) return null;
  const cleaned = raw
    .replace(/<\/?(?!b\b)[a-zA-Z][^>]*>/g, '')
    .replace(/&nbsp;/g, ' ');
  const parts = cleaned.split(/(<b>[\s\S]*?<\/b>)/gi);
  return parts.map((part, idx) => {
    const m = part.match(/^<b>([\s\S]*?)<\/b>$/i);
    if (m) {
      return (
        <strong key={idx} className="font-bold text-[#0F172A]">
          {m[1]}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part.replace(/<\/?b>/gi, '')}</React.Fragment>;
  });
}

function trunc01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 10) / 10;
}

function fmt01(v: number): string {
  const t = trunc01(v);
  const s = t.toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}

function fmtInt(v: number): string {
  if (!Number.isFinite(v)) return '0';
  return String(Math.trunc(v + (v >= 0 ? 1e-9 : -1e-9)));
}

// 克重编辑整页面板：自带数字键盘，不唤起系统输入法，顶部营养随克重实时联动
const GRAM_KEYS = ['1', '2', '3', 'del', '4', '5', '6', '+', '7', '8', '9', '-', 'blank', '0', '.', 'ok'] as const;

function GramPad(props: {
  title: string;
  name: string;
  sub?: string;
  value: string;
  onChange: (v: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
  per100?: { kcal: number; c: number; p: number; f: number } | null;
  hint?: string;
  presets?: { label: string; g: number }[];
  delta?: 'add' | 'convert';
  baseTotals?: { kcal: number; c: number; p: number; f: number } | null;
  targets?: { kcal: number; c: number; p: number; f: number } | null;
}) {
  const { title, name, sub, value, onChange, onCancel, onConfirm, per100, hint, presets, delta, baseTotals, targets } = props;
  // 临时算式：点「+ / -」后进入，键盘输入的是第二笔，第一次「完成」只结算成新克重，第二次才提交
  const [expr, setExpr] = useState<{ op: '+' | '-'; rhs: string } | null>(null);
  const num = parseFloat(value);
  const base = Number.isFinite(num) ? num : 0;
  const rhsNum = expr ? parseFloat(expr.rhs) : NaN;
  const hasRhs = !!expr && expr.rhs !== '' && Number.isFinite(rhsNum);
  const calc = expr && hasRhs ? Math.max(0, trunc01(expr.op === '+' ? base + rhsNum : base - rhsNum)) : base;
  const press = (k: string) => {
    if (k === 'del') {
      if (expr) {
        if (expr.rhs.length > 0) setExpr({ ...expr, rhs: expr.rhs.slice(0, -1) });
        else setExpr(null);
        return;
      }
      onChange(value.slice(0, -1));
      return;
    }
    if (k === '+' || k === '-') {
      if (expr && hasRhs) onChange(String(calc));
      setExpr({ op: k, rhs: '' });
      return;
    }
    if (k === '.') {
      if (expr) {
        if (expr.rhs.includes('.')) return;
        setExpr({ ...expr, rhs: expr.rhs === '' ? '0.' : `${expr.rhs}.` });
        return;
      }
      if (value.includes('.')) return;
      onChange(value === '' ? '0.' : `${value}.`);
      return;
    }
    if (expr) {
      if (expr.rhs.length >= 4) return;
      setExpr({ ...expr, rhs: expr.rhs === '0' ? k : expr.rhs + k });
      return;
    }
    if (value.length >= 6) return;
    if (value === '0') { onChange(k); return; }
    onChange(value + k);
  };
  // 「完成」两段式：有临时算式先结算成新克重，再点一次才走 onConfirm
  const finish = () => {
    if (expr) {
      if (hasRhs) onChange(String(calc));
      setExpr(null);
      return;
    }
    onConfirm();
  };
  const preview = per100 && calc > 0
    ? { kcal: Math.round((per100.kcal * calc) / 100), c: trunc01((per100.c * calc) / 100), p: trunc01((per100.p * calc) / 100), f: trunc01((per100.f * calc) / 100) }
    : null;
  // 额度条：实心段=今日已用，浅色段=这一份记入后新增的占用（分母为每日目标，封顶 100%）
  const quotaBar = (used: number, adding: number, max: number | undefined, color: string) => {
    const pctUsed = max && max > 0 ? Math.min(100, Math.max(0, (used / max) * 100)) : 0;
    const pctAll = max && max > 0 ? Math.min(100, Math.max(0, ((used + adding) / max) * 100)) : 0;
    return (
      <div className="mt-1 flex h-1 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
        <div style={{ width: `${pctUsed}%`, flex: '0 0 auto', backgroundColor: color }} />
        <div style={{ width: `${Math.max(0, pctAll - pctUsed)}%`, flex: '0 0 auto', backgroundColor: color, opacity: 0.35 }} />
      </div>
    );
  };
  const cells: Array<[string, string, string]> = [
    ['当前重量', preview ? `${fmt01(calc)} 克` : '—', 'text-[#0F172A]'],
    ['热量', preview ? `${preview.kcal} 千卡` : '—', 'text-[#059669]'],
    ['碳水化合物', preview ? `${fmt01(preview.c)} 克` : '—', 'text-[#2563EB]'],
    ['蛋白质', preview ? `${fmt01(preview.p)} 克` : '—', 'text-[#D97706]'],
    ['脂肪', preview ? `${fmt01(preview.f)} 克` : '—', 'text-[#DC2626]'],
  ];
  return (
    <div className="rm-full-overlay fixed inset-0 z-[70] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
      <div className="flex shrink-0 items-center gap-1 bg-white px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
          aria-label="返回"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1 truncate text-sm font-bold text-[#0F172A]">{title}</div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-2.5 pt-2.5">
        <div className="shrink-0 rounded-2xl bg-white p-3">
          <div className="truncate text-[13px] font-bold text-[#0F172A]">{name}</div>
          <div className="mt-0.5 truncate text-[10px] font-semibold text-[#94A3B8]">
            {sub ? `${sub} · ` : ''}
            {per100 ? `每 100g ${Math.round(per100.kcal)} kcal · 碳 ${fmt01(per100.c)} · 蛋 ${fmt01(per100.p)} · 脂 ${fmt01(per100.f)}` : '按新克重等比换算营养'}
          </div>
          <div className="mt-2.5 grid grid-cols-5 divide-x divide-[#E2E8F0] text-center">
            {cells.map(([lab, val, cls]) => (
              <div key={lab} className="px-0.5">
                <div className="text-[9px] font-semibold text-[#64748B]">{lab}</div>
                <div className={`mt-0.5 text-[11px] font-bold tabular-nums ${cls}`}>{val}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-2xl bg-white px-3 pb-4 pt-4">
          {preview && delta && (
            <div className="mb-4 w-full">
              <div className="text-center text-[10px] font-semibold text-[#94A3B8]">
                {delta === 'add' ? `按 ${fmt01(calc)}g 记入` : `按 ${fmt01(calc)}g 换算后为`}
              </div>
              {delta === 'add' && baseTotals ? (
                <div className="mx-auto mt-1.5 grid w-full max-w-[360px] grid-cols-[26px_repeat(4,minmax(0,1fr))] gap-y-0.5 rounded-xl bg-[#F8FAFC] px-2 py-1.5 text-[10px] font-semibold tabular-nums">
                  <span />
                  <span className="text-right text-[#94A3B8]">热量</span>
                  <span className="text-right text-[#94A3B8]">碳</span>
                  <span className="text-right text-[#94A3B8]">蛋</span>
                  <span className="text-right text-[#94A3B8]">脂</span>

                  <span className="text-[#94A3B8]">已有</span>
                  <span className="text-right text-[#64748B]">{Math.round(baseTotals.kcal)}</span>
                  <span className="text-right text-[#64748B]">{fmt01(baseTotals.c)}</span>
                  <span className="text-right text-[#64748B]">{fmt01(baseTotals.p)}</span>
                  <span className="text-right text-[#64748B]">{fmt01(baseTotals.f)}</span>

                  <span className="text-[#0F172A]">合计</span>
                  <span className="text-right font-bold text-[#059669]">{Math.round(baseTotals.kcal + preview.kcal)}</span>
                  <span className="text-right font-bold text-[#2563EB]">{fmt01(baseTotals.c + preview.c)}</span>
                  <span className="text-right font-bold text-[#D97706]">{fmt01(baseTotals.p + preview.p)}</span>
                  <span className="text-right font-bold text-[#DC2626]">{fmt01(baseTotals.f + preview.f)}</span>

                  <span />
                  <div className="px-0.5">{quotaBar(baseTotals.kcal, preview.kcal, targets?.kcal, '#0A84FF')}</div>
                  <div className="px-0.5">{quotaBar(baseTotals.c, preview.c, targets?.c, '#A855F7')}</div>
                  <div className="px-0.5">{quotaBar(baseTotals.p, preview.p, targets?.p, '#F5D022')}</div>
                  <div className="px-0.5">{quotaBar(baseTotals.f, preview.f, targets?.f, '#FF9F0A')}</div>
                </div>
              ) : (
                <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold">
                  <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 tabular-nums text-[#059669]">{preview.kcal} 千卡</span>
                  <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 tabular-nums text-[#2563EB]">碳 {fmt01(preview.c)}</span>
                  <span className="rounded-full bg-[#FFFBEB] px-2 py-0.5 tabular-nums text-[#D97706]">蛋 {fmt01(preview.p)}</span>
                  <span className="rounded-full bg-[#FEF2F2] px-2 py-0.5 tabular-nums text-[#DC2626]">脂 {fmt01(preview.f)}</span>
                </div>
              )}
            </div>
          )}
          <div className="flex items-end justify-center gap-1.5">
            <span className="max-w-full truncate text-[44px] font-bold leading-none tabular-nums text-[#0F172A]">{value === '' ? '0' : value}</span>
            <span className="pb-1.5 text-sm font-semibold text-[#64748B]">克</span>
            {expr && (
              <span className="pb-1 pl-0.5 text-[28px] font-bold leading-none tabular-nums text-[#2563EB]">
                {expr.op} {expr.rhs}
              </span>
            )}
          </div>
          <div className="mt-2 text-center text-[10px] text-[#94A3B8]">
            {expr
              ? hasRhs ? `= ${fmt01(calc)} 克 · 再点一次「完成」提交` : '输入要加减的克数 · ⌫ 可退出加减'
              : hint || '自带键盘 · 可精确到 0.1g'}
          </div>
          {presets && presets.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => { setExpr(null); onChange(String(p.g)); }}
                  className="rounded-lg bg-[#F1F5F9] px-2 py-1 text-[11px] font-bold text-[#475569] active:bg-[#E2E8F0] cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 bg-white pb-[env(safe-area-inset-bottom,0px)]">
        <div className="grid grid-cols-4 border-t border-[#E2E8F0] bg-white">
          {GRAM_KEYS.map((k, i) => {
            const bcls = `${i % 4 === 3 ? '' : 'border-r'} ${i >= 12 ? '' : 'border-b'} border-[#E2E8F0]`;
            const base = `flex h-14 items-center justify-center ${bcls}`;
            if (k === 'ok') {
              return (
                <button key={i} type="button" onClick={finish} className={`${base} bg-[#2563EB] text-base font-bold text-white active:brightness-95 cursor-pointer`}>完成</button>
              );
            }
            if (k === 'blank') return <div key={i} className={`${base}`} />;
            if (k === 'del' || k === '+' || k === '-') {
              const on = expr && (k === '+' || k === '-') && expr.op === k;
              return (
                <button key={i} type="button" onClick={() => press(k)} className={`${base} text-xl font-bold text-[#475569] active:bg-[#F1F5F9] cursor-pointer ${on ? 'bg-[#E2E8F0]' : ''}`}>
                  {k === 'del' ? '⌫' : k}
                </button>
              );
            }
            return (
              <button key={i} type="button" onClick={() => press(k)} className={`${base} text-xl font-bold text-[#0F172A] active:bg-[#F1F5F9] cursor-pointer`}>
                {k}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// 身体页概览底部四格围度（腰/胸/手臂/腿）默认折叠，只留一行「围度」标题，点了才展开
function CircFold(props: { open: boolean; onToggle: () => void; label: string }) {
  const { open, onToggle, label } = props;
  if (open) {
    return (
      <div className="col-span-2 flex items-center justify-end border-t border-slate-100 px-3.5 pt-2">
        <button
          type="button"
          onClick={onToggle}
          aria-label="收起围度"
          className="rounded px-1 text-[10px] font-semibold text-slate-400 cursor-pointer active:text-slate-600"
        >
          收起
        </button>
      </div>
    );
  }
  return (
    <div className="col-span-2 border-t border-slate-100 p-3.5">
      <button
        type="button"
        onClick={onToggle}
        aria-label="展开围度"
        className="flex w-full items-center justify-between gap-2 cursor-pointer"
      >
        <span className="text-xs text-slate-500">{label}</span>
        <span className="flex items-center gap-0.5 text-[11px] font-semibold text-blue-600">
          展开
          <ChevronDown className="h-3.5 w-3.5" />
        </span>
      </button>
    </div>
  );
}



// 轻量记录面板：只记当天体重（每日目标全部挪到「其他营养素」卡的「编辑」里改）
// 键盘排版与「修改克重」一致（右侧 + / - 列可做加减）
function WeightPad(props: {
  dateLabel: string;
  value: string;
  onChange: (v: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
  lastWeight: number | null;
  lastDate: string | null;
}) {
  const { dateLabel, value, onChange, onCancel, onConfirm, lastWeight, lastDate } = props;
  // 临时算式：点「+ / -」后键盘输入的是第二笔，第一次「完成」只结算成新数值，第二次才提交
  const [expr, setExpr] = useState<{ op: '+' | '-'; rhs: string } | null>(null);
  const num = parseFloat(value);
  const okW = Number.isFinite(num) && num > 0;
  const cur = value;
  const write = onChange;
  const curNum = parseFloat(cur);
  const baseNum = Number.isFinite(curNum) ? curNum : 0;
  const rhsNum = expr ? parseFloat(expr.rhs) : NaN;
  const hasRhs = !!expr && expr.rhs !== '' && Number.isFinite(rhsNum);
  const roundFor = (n: number) => Math.round(n * 100) / 100;
  const calc = expr && hasRhs ? Math.max(0, roundFor(expr.op === '+' ? baseNum + rhsNum : baseNum - rhsNum)) : baseNum;
  const canFinish = !!expr || okW;
  const press = (k: string) => {
    if (k === 'del') {
      if (expr) {
        if (expr.rhs.length > 0) setExpr({ ...expr, rhs: expr.rhs.slice(0, -1) });
        else setExpr(null);
        return;
      }
      write(cur.slice(0, -1));
      return;
    }
    if (k === '+' || k === '-') {
      if (expr && hasRhs) write(String(roundFor(calc)));
      setExpr({ op: k, rhs: '' });
      return;
    }
    if (k === '.') {
      if (expr) {
        if (expr.rhs.includes('.')) return;
        setExpr({ ...expr, rhs: expr.rhs === '' ? '0.' : `${expr.rhs}.` });
        return;
      }
      if (cur.includes('.')) return;
      write(cur === '' ? '0.' : `${cur}.`);
      return;
    }
    if (expr) {
      if (expr.rhs.length >= 4) return;
      setExpr({ ...expr, rhs: expr.rhs === '0' ? k : expr.rhs + k });
      return;
    }
    if (cur.includes('.') && cur.split('.')[1].length >= 2) return;
    if (cur.length >= 6) return;
    if (cur === '0') {
      write(k);
      return;
    }
    write(cur + k);
  };
  // 「完成」两段式：有临时算式先结算成新数值，再点一次才走 onConfirm 保存
  const finish = () => {
    if (expr) {
      if (hasRhs) write(String(roundFor(calc)));
      setExpr(null);
      return;
    }
    onConfirm();
  };
  return (
    <div className="rm-full-overlay fixed inset-0 z-[70] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
      <div className="flex shrink-0 items-center gap-1 bg-white px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
          aria-label="返回"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1 truncate text-sm font-bold text-[#0F172A]">记录体重</div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-2.5 pt-2.5">
        <div className="shrink-0 rounded-2xl bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#64748B]">体重</span>
            <span className="text-[11px] font-semibold text-[#94A3B8]">{dateLabel}</span>
          </div>
          <div className="mt-1 flex items-end justify-center gap-1.5">
            <span className="text-4xl font-bold leading-none tabular-nums text-[#0F172A]">{value === '' ? '0' : value}</span>
            <span className="pb-0.5 text-sm font-semibold text-[#94A3B8]">kg</span>
            {expr && (
              <span className="pb-0.5 pl-0.5 text-xl font-bold leading-none tabular-nums text-[#2563EB]">
                {expr.op} {expr.rhs}
              </span>
            )}
          </div>
          <div className="mt-1.5 text-center text-[10px] font-semibold text-[#94A3B8]">
            {expr
              ? hasRhs
                ? `= ${calc} kg · 再点一次「完成」提交`
                : '输入要加减的公斤数 · ⌫ 可退出加减'
              : lastWeight !== null
                ? `上次 ${lastWeight.toFixed(2)} kg${lastDate ? ` · ${lastDate.slice(5)}` : ''}`
                : '还没有历史体重记录'}
          </div>
        </div>

        <div className="min-h-0 flex-1" />
      </div>

      <div className="shrink-0 bg-white pb-[env(safe-area-inset-bottom,0px)]">
        <div className="grid grid-cols-4 border-t border-[#E2E8F0] bg-white">
          {GRAM_KEYS.map((k, i) => {
            const bcls = `${i % 4 === 3 ? '' : 'border-r'} ${i >= 12 ? '' : 'border-b'} border-[#E2E8F0]`;
            const base = `flex h-14 items-center justify-center ${bcls}`;
            if (k === 'ok') {
              return (
                <button
                  key={i}
                  type="button"
                  disabled={!canFinish}
                  onClick={finish}
                  className={`${base} text-base font-bold text-white active:brightness-95 ${canFinish ? 'bg-[#2563EB] cursor-pointer' : 'bg-[#94A3B8] cursor-not-allowed'}`}
                >
                  完成
                </button>
              );
            }
            if (k === 'blank') return <div key={i} className={`${base}`} />;
            if (k === 'del' || k === '+' || k === '-') {
              const on = expr && (k === '+' || k === '-') && expr.op === k;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => press(k)}
                  className={`${base} text-xl font-bold text-[#475569] active:bg-[#F1F5F9] cursor-pointer ${on ? 'bg-[#E2E8F0]' : ''}`}
                >
                  {k === 'del' ? '⌫' : k}
                </button>
              );
            }
            return (
              <button key={i} type="button" onClick={() => press(k)} className={`${base} text-xl font-bold text-[#0F172A] active:bg-[#F1F5F9] cursor-pointer`}>
                {k}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// 营养素目标整页编辑：和「记录 · 体重与目标」共用同一套内置数字键盘（GRAM_KEYS），不唤系统输入法
// 点哪一格键盘就改哪一格；「完成」保存，‹ 返回放弃；点 + / - 仍是两段式算式
function ExtraGoalPad(props: {
  goal: IntakeGoalDraft;
  onChange: (k: keyof IntakeGoal, v: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { goal, onChange, onCancel, onConfirm } = props;
  type GFocus = 'c' | 'p' | 'f' | 'fb' | 'sg' | 'na' | MicroKey;
  const [focus, setFocus] = useState<GFocus>('c');
  const [expr, setExpr] = useState<{ op: '+' | '-'; rhs: string } | null>(null);
  const cur = goal[focus];
  const write = (v: string) => onChange(focus, v);
  // 钠按整数 mg，其余都到 0.1
  const decMax = focus === 'na' ? 0 : 1;
  const roundFor = (n: number) => (focus === 'na' ? Math.round(n) : Math.round(n * 10) / 10);
  const curNum = parseFloat(cur);
  const baseNum = Number.isFinite(curNum) ? curNum : 0;
  const rhsNum = expr ? parseFloat(expr.rhs) : NaN;
  const hasRhs = !!expr && expr.rhs !== '' && Number.isFinite(rhsNum);
  const calc = expr && hasRhs ? Math.max(0, roundFor(expr.op === '+' ? baseNum + rhsNum : baseNum - rhsNum)) : baseNum;
  const canFinish = !!expr || Number.isFinite(curNum);
  const pick = (k: GFocus) => {
    if (focus === k) return;
    setExpr(null);
    setFocus(k);
  };
  const press = (k: string) => {
    if (k === 'del') {
      if (expr) {
        if (expr.rhs.length > 0) setExpr({ ...expr, rhs: expr.rhs.slice(0, -1) });
        else setExpr(null);
        return;
      }
      write(cur.slice(0, -1));
      return;
    }
    if (k === '+' || k === '-') {
      if (expr && hasRhs) write(String(roundFor(calc)));
      setExpr({ op: k, rhs: '' });
      return;
    }
    if (k === '.') {
      if (decMax === 0) return;
      if (expr) {
        if (expr.rhs.includes('.')) return;
        setExpr({ ...expr, rhs: expr.rhs === '' ? '0.' : `${expr.rhs}.` });
        return;
      }
      if (cur.includes('.')) return;
      write(cur === '' ? '0.' : `${cur}.`);
      return;
    }
    if (expr) {
      if (expr.rhs.length >= 4) return;
      setExpr({ ...expr, rhs: expr.rhs === '0' ? k : expr.rhs + k });
      return;
    }
    if (cur.includes('.') && cur.split('.')[1].length >= decMax) return;
    if (cur.length >= 6) return;
    if (cur === '0') {
      write(k);
      return;
    }
    write(cur + k);
  };
  // 两段式「完成」：有算式先结算成新数值，再点一次才真正保存
  const finish = () => {
    if (expr) {
      if (hasRhs) write(String(roundFor(calc)));
      setExpr(null);
      return;
    }
    onConfirm();
  };
  const macroKcalOf = (k: 'c' | 'p' | 'f') => {
    const grams = parseFloat(goal[k]) || 0;
    return Math.round(grams * (k === 'f' ? 9 : 4));
  };
  const sumKcal = macroKcalOf('c') + macroKcalOf('p') + macroKcalOf('f');
  const unitOf = (k: GFocus) => (k === 'na' || k === 'ca' || k === 'fe' || k === 'zn' || k === 'k' || k === 'mgo' || k === 'vc' ? 'mg' : 'g');
  const labelOf = (k: GFocus) => {
    if (k === 'c') return '碳水';
    if (k === 'p') return '蛋白';
    if (k === 'f') return '脂肪';
    if (k === 'fb') return '膳食纤维';
    if (k === 'sg') return '添加糖上限';
    if (k === 'na') return '钠上限';
    return MICROS.find((m) => m.key === k)?.label ?? '';
  };
  // 一个可点的小格（纤维 / 糖 / 钠 / 微量元素）
  const cell = (k: GFocus) => {
    const active = focus === k;
    return (
      <button
        key={k}
        type="button"
        onClick={() => pick(k)}
        className={`rounded-xl px-2 py-1.5 text-left transition-colors cursor-pointer ${
          active ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#2563EB]' : 'bg-[#F1F5F9]'
        }`}
      >
        <span className={`text-[10px] font-semibold ${active ? 'text-[#1D4ED8]' : 'text-[#94A3B8]'}`}>{labelOf(k)}</span>
        <span className={`mt-0.5 flex items-baseline justify-between gap-1 ${active ? 'text-[#1D4ED8]' : 'text-[#0F172A]'}`}>
          <span className="text-base font-bold leading-tight tabular-nums">
            {goal[k] === '' ? '—' : goal[k]}
            {active && expr && <span className="ml-1 text-[11px] text-[#2563EB]">{expr.op} {expr.rhs}</span>}
          </span>
          <span className="shrink-0 text-[9px] font-normal text-[#94A3B8]">{unitOf(k)}</span>
        </span>
      </button>
    );
  };
  return (
    <div className="rm-full-overlay fixed inset-0 z-[70] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
      <div className="flex shrink-0 items-center gap-1 bg-white px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
          aria-label="返回"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1 truncate text-sm font-bold text-[#0F172A]">营养素目标</div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 pb-2.5 pt-2.5">
        {/* 碳蛋脂：数值放大，每格下面直接标出对应热量 */}
        <div className="shrink-0 rounded-2xl bg-white p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#64748B]">碳蛋脂</span>
            <span className="text-[10px] font-bold tabular-nums text-[#1D4ED8]">
              合计 <b className="text-sm">{fmtInt(sumKcal)}</b> kcal
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(['c', 'p', 'f'] as const).map((k) => {
              const active = focus === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => pick(k)}
                  className={`rounded-xl px-2 py-1.5 text-left transition-colors cursor-pointer ${
                    active ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#2563EB]' : 'bg-[#F1F5F9]'
                  }`}
                >
                  <span className={`text-[10px] font-semibold ${active ? 'text-[#1D4ED8]' : 'text-[#94A3B8]'}`}>{labelOf(k)}</span>
                  <span className={`mt-0.5 flex items-baseline gap-0.5 ${active ? 'text-[#1D4ED8]' : 'text-[#0F172A]'}`}>
                    <span className="text-2xl font-bold leading-none tabular-nums">{goal[k] === '' ? '—' : goal[k]}</span>
                    <span className="text-[9px] font-normal text-[#94A3B8]">g</span>
                    {active && expr && <span className="ml-0.5 text-[11px] font-bold text-[#2563EB]">{expr.op} {expr.rhs}</span>}
                  </span>
                  <span className="mt-1 block text-[10px] font-bold tabular-nums text-[#1D4ED8]">{fmtInt(macroKcalOf(k))} kcal</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 纤维 / 添加糖 / 钠 */}
        <div className="shrink-0 rounded-2xl bg-white p-3">
          <div className="text-[11px] font-semibold text-[#64748B]">纤维 · 糖 · 钠</div>
          <div className="mt-2 grid grid-cols-3 gap-2">{cell('fb')}{cell('sg')}{cell('na')}</div>
        </div>

        {/* 微量元素 */}
        <div className="shrink-0 rounded-2xl bg-white p-3">
          <div className="text-[11px] font-semibold text-[#64748B]">微量元素（mg）</div>
          <div className="mt-2 grid grid-cols-3 gap-2">{MICROS.map((m) => cell(m.key))}</div>
        </div>

      </div>

      {expr && (
        <div className="shrink-0 border-t border-[#E2E8F0] bg-white px-3 py-1 text-center text-[10px] font-semibold tabular-nums text-[#2563EB]">
          {hasRhs ? `= ${roundFor(calc)} ${unitOf(focus)} · 再点一次「完成」提交` : '输入要加减的数 · ⌫ 可退出加减'}
        </div>
      )}

      <div className="shrink-0 bg-white pb-[env(safe-area-inset-bottom,0px)]">
        <div className="grid grid-cols-4 border-t border-[#E2E8F0] bg-white">
          {GRAM_KEYS.map((k, i) => {
            const bcls = `${i % 4 === 3 ? '' : 'border-r'} ${i >= 12 ? '' : 'border-b'} border-[#E2E8F0]`;
            const base = `flex h-14 items-center justify-center ${bcls}`;
            if (k === 'ok') {
              return (
                <button
                  key={i}
                  type="button"
                  disabled={!canFinish}
                  onClick={finish}
                  className={`${base} text-base font-bold text-white active:brightness-95 ${canFinish ? 'bg-[#2563EB] cursor-pointer' : 'bg-[#94A3B8] cursor-not-allowed'}`}
                >
                  完成
                </button>
              );
            }
            if (k === 'blank') return <div key={i} className={`${base}`} />;
            if (k === 'del' || k === '+' || k === '-') {
              const on = expr && (k === '+' || k === '-') && expr.op === k;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => press(k)}
                  className={`${base} text-xl font-bold text-[#475569] active:bg-[#F1F5F9] cursor-pointer ${on ? 'bg-[#E2E8F0]' : ''}`}
                >
                  {k === 'del' ? '⌫' : k}
                </button>
              );
            }
            return (
              <button key={i} type="button" onClick={() => press(k)} className={`${base} text-xl font-bold text-[#0F172A] active:bg-[#F1F5F9] cursor-pointer`}>
                {k}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// 全屏二级页（记进某餐 / 选料）打开时锁住背后页面滚动：
// 否则手机上会同时存在「外层页面」和「页内列表」两层可滑，拖动外层会把整页连顶栏一起推走，看着就像状态栏/时间被藏了
function useOverlayScrollLock() {
  useEffect(() => {
    const b = document.body;
    let saved: { y: number; position: string; top: string; left: string; right: string; width: string; overflow: string } | null = null;
    const lock = () => {
      if (saved) return;
      saved = {
        y: window.scrollY || 0,
        position: b.style.position,
        top: b.style.top,
        left: b.style.left,
        right: b.style.right,
        width: b.style.width,
        overflow: b.style.overflow,
      };
      b.style.position = 'fixed';
      b.style.top = `-${saved.y}px`;
      b.style.left = '0';
      b.style.right = '0';
      b.style.width = '100%';
      b.style.overflow = 'hidden';
    };
    const unlock = () => {
      if (!saved) return;
      const prev = saved;
      saved = null;
      b.style.position = prev.position;
      b.style.top = prev.top;
      b.style.left = prev.left;
      b.style.right = prev.right;
      b.style.width = prev.width;
      b.style.overflow = prev.overflow;
      window.scrollTo(0, prev.y);
    };
    const sync = () => {
      if (document.querySelector('.rm-full-overlay')) lock();
      else unlock();
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(b, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      unlock();
    };
  }, []);
}
function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDateKey(key: string, deltaDays: number): string {
  const [y, m, d] = key.split('-').map((s) => parseInt(s, 10));
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return localDateKey(dt);
}

// 补记历史日期时把 ts 落到当天 12:00，保证同日内排序稳定
function entryTsForDate(key: string): number {
  if (key === localDateKey()) return Date.now();
  const [y, m, d] = key.split('-').map((s) => parseInt(s, 10));
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0).getTime();
}

function dateLabel(key: string): string {
  const [y, m, d] = key.split('-').map((s) => parseInt(s, 10));
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getDay()];
  const today = localDateKey();
  const tag = key === today ? '今天' : key === shiftDateKey(today, -1) ? '昨天' : week;
  return `${m}月${d}日 ${tag}`;
}


function normalizeStage(raw: string, ing?: CnIng): CnStage {
  const s = (raw || '').trim();
  // 显式阶段优先：在「腌料」「碗汁」里加油 / 香油时必须留在原阶段，不能被「油脂」分类抢到「油」
  if (s === '主料') return '主料';
  if (s === '腌料' || s === '腌制' || s === '粉料') return '腌料';
  if (s === '碗汁' || s === '打水') return '碗汁';
  if (s === '油' || s === '油脂') return '油';
  // 「调料」已并入「碗汁」：旧数据/食材库默认写的「调料」「后加」统一归到碗汁，油类仍归「油」
  if (s === '调料' || s === '后加') return ing?.cat === '油脂' ? '油' : ing?.main ? '主料' : '碗汁';
  // 只有没写阶段（新建/旧数据缺字段）时，才按食材属性兜底：油脂类归「油」
  if (ing?.cat === '油脂') return '油';
  return ing?.main ? '主料' : '碗汁';
}

// 添加糖口径：返回「白砂糖甜度当量」g/100g。
// 0 卡糖也计入含糖量：赤藓糖醇 / 阿洛酮糖按 0.7 倍白砂糖甜度，阿洛酮糖 4.5 倍甜按 4.5 倍。
const SWEET_EQ_ZERO = 0.7;
const SWEET_EQ_ALLULOSE45 = 4.5;

function getAddedSugarPer100(ing: { k_id: string; n: string; c: number; sugar: boolean; addedSugar?: number } | undefined): number {
  if (!ing) return 0;
  if (typeof ing.addedSugar === 'number' && Number.isFinite(ing.addedSugar)) return ing.addedSugar;
  if (!ing.sugar) return 0;
  const base = ing.c > 0 ? ing.c : 100;
  const idLow = (ing.k_id || '').toLowerCase();
  const name = ing.n || '';
  const is45 = idLow.includes('allulose45') || name.includes('4.5');
  if (is45) return 100 * SWEET_EQ_ALLULOSE45;
  if (idLow.includes('erythritol') || idLow.includes('allulose') || name.includes('赤藓') || name.includes('阿洛酮')) {
    return 100 * SWEET_EQ_ZERO;
  }
  return base;
}

function ingKcalPer100(ing: { k: number; c: number; p: number; f: number } | undefined): number {
  if (!ing) return 0;
  return ing.k > 0 ? ing.k : ing.c * 4 + ing.p * 4 + ing.f * 9;
}

// ======================== 身体数据（body 模块 · 合并第 2 步） ========================
// 口径照搬 body-tracker：Mifflin-St Jeor 算 BMR、三点皮褶查表算体脂、
// TDEE = BMR × 活动系数 + 运动消耗、缺口 = 摄入 − TDEE（负数为缺口）。
// 只显示，不自动套用：这里算出的建议摄入区间绝不写进 intakeGoal。

interface BodyRecord {
  date: string;
  weight: number | null;
  waist: number | null;
  chest: number | null;
  arm: number | null;
  thigh: number | null;
  sfChest?: number | null;
  sfAbdomen?: number | null;
  sfThigh?: number | null;
  skinfold: number | null;
  customBf: number | null;
  intake: number | null;
  exercise?: number | null;
  note?: string | null;
  phaseMarker?: 'bulk_start' | 'bulk_end' | 'cut_start' | 'cut_end' | 'cheat' | null;
  updatedAt?: number;
}

interface BodyParams {
  height: number;
  age: number;
  activityFactor: number;
  exerciseKcal: number;
  targetBf: number;
  weeklyLossMinPct: number;
  weeklyLossMaxPct: number;
  kcalPerKgFat: number;
  includeDefaultExercise: boolean;
  mode: 'cut' | 'bulk';
  weeklyGainMinPct: number;
  weeklyGainMaxPct: number;
  bulkCapMinKg: number;
  bulkCapMaxKg: number;
  // 概览统计的起始基准日（YYYY-MM-DD）；空 = 用最早那条记录
  baseDate: string;
}

interface BodyRow extends BodyRecord {
  weekday: string;
  isSunday: boolean;
  weekNum: number;
  bodyFat: number | null;
  bfIsManual: boolean;
  sfSource: string | null;
  leanMass: number | null;
  bmi: number | null;
  ffmi: number | null;
  deltaPrevKg: number | null;
  bmr: number | null;
  exerciseUsed: number;
  tdee: number | null;
  deficit: number | null;
  weightMA7: number | null;
}

interface BodyWeek {
  weekNum: number;
  label: string;
  startDate: string;
  endDate: string;
  avgWeight: number | null;
  minWeight: number | null;
  maxWeight: number | null;
  avgIntake: number | null;
  avgDeficit: number | null;
  sundayWeight: number | null;
  avgWeightDeltaPrev: number | null;
}

interface BodyNextWeek {
  baseDate: string;
  baseWeight: number;
  bmr: number;
  baseTdee: number;
  exerciseUsed: number;
  tdee: number;
  sugDeficitMin: number;
  sugDeficitMax: number;
  sugIntakeMin: number;
  sugIntakeMax: number;
  targetLossMinKg: number;
  targetLossMaxKg: number;
}

interface BodySummary {
  count: number;
  startDate: string;
  latestDate: string;
  trackDays: number;
  startWeight: number;
  curWeight: number;
  totalLossKg: number;
  totalLossPct: number;
  avgWeeklyLossKg: number | null;
  curBf: number | null;
  curLean: number | null;
  curBmi: number | null;
  curFfmi: number | null;
  curWaist: number | null;
  curThigh: number | null;
  curBmr: number | null;
  curBaseTdee: number | null;
  curExercise: number;
  curTdee: number | null;
  targetWeight: number | null;
  remainKg: number | null;
  estWeeks: number | null;
  estDate: string | null;
  sugDeficitMin: number | null;
  sugDeficitMax: number | null;
  sugIntakeMin: number | null;
  sugIntakeMax: number | null;
  avg7Intake: number | null;
  avg7Deficit: number | null;
  avgAllDeficit: number | null;
  latestIntake: number | null;
  latestDeficit: number | null;
}

interface BodyDataset {
  rows: BodyRow[];
  weekly: BodyWeek[];
  summary: BodySummary | null;
  nextWeek: BodyNextWeek | null;
}

const BODY_WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// 记录页「显示列」配置：星期 / 周序 也做成可开关的列，且记住用户上一次的选择
const BODY_REC_COLS_KEY = 'rm_body_rec_cols';
const BODY_REC_COLS_DEFAULT = {
  weekday: true,
  weekNo: true,
  waist: true,
  skinfold: true,
  bf: true,
  thigh: false,
  lean: false,
  intake: true,
  deficit: true,
  del: false,
};
type BodyRecCols = typeof BODY_REC_COLS_DEFAULT;
type BodyRecPreset = 'compact' | 'detail';
// 两套预设的出厂列配置
const BODY_REC_PRESET_COLS: Record<BodyRecPreset, BodyRecCols> = {
  compact: { weekday: true, weekNo: false, waist: true, skinfold: true, bf: true, thigh: false, lean: false, intake: true, deficit: true, del: false },
  detail: { weekday: true, weekNo: true, waist: true, skinfold: true, bf: true, thigh: true, lean: true, intake: true, deficit: true, del: true },
};
type BodyRecColsPref = {
  cur: BodyRecCols;
  preset: BodyRecPreset | null;
  // 每个预设各自记一份「用过之后被手改成什么样」，再点回来还是那样
  mem: Partial<Record<BodyRecPreset, BodyRecCols>>;
};
const normBodyRecCols = (v: unknown): BodyRecCols => ({
  ...BODY_REC_COLS_DEFAULT,
  ...(v && typeof v === 'object' ? (v as Partial<BodyRecCols>) : {}),
});
const loadBodyRecColsPref = (): BodyRecColsPref => {
  try {
    const raw = localStorage.getItem(BODY_REC_COLS_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as (Partial<BodyRecColsPref> & Partial<BodyRecCols>) | null;
      if (saved && typeof saved === 'object') {
        // 兼容上一版直接存列配置的格式
        if (!('cur' in saved) && !('mem' in saved)) {
          return { cur: normBodyRecCols(saved), preset: null, mem: {} };
        }
        const mem: Partial<Record<BodyRecPreset, BodyRecCols>> = {};
        const savedMem = saved.mem as Partial<Record<BodyRecPreset, BodyRecCols>> | undefined;
        if (savedMem?.compact) mem.compact = normBodyRecCols(savedMem.compact);
        if (savedMem?.detail) mem.detail = normBodyRecCols(savedMem.detail);
        const preset: BodyRecPreset | null = saved.preset === 'compact' || saved.preset === 'detail' ? saved.preset : null;
        return { cur: normBodyRecCols(saved.cur), preset, mem };
      }
    }
  } catch {
    /* 读不到就用出厂配置 */
  }
  return { cur: { ...BODY_REC_COLS_DEFAULT }, preset: null, mem: {} };
};

const BODY_DEFAULT_PARAMS: BodyParams = {
  height: 1.67,
  age: 28,
  activityFactor: 1.2,
  exerciseKcal: 150,
  targetBf: 10,
  weeklyLossMinPct: 0.7,
  weeklyLossMaxPct: 1.2,
  kcalPerKgFat: 7700,
  includeDefaultExercise: true,
  mode: 'cut',
  weeklyGainMinPct: 0.25,
  weeklyGainMaxPct: 0.5,
  bulkCapMinKg: 3,
  bulkCapMaxKg: 4,
  baseDate: '',
};

// 规划页「目标模拟器」滑块值的自动保存（localStorage 独立键，退出重进沿用上次拖动结果）
const SIM_PREFS_KEY = 'recipe_master_sim_prefs_v2';
const clampSim = (v: unknown, lo: number, hi: number, dflt: number, step = 0): number => {
  const raw = Number(v);
  let out = Number.isFinite(raw) ? Math.max(lo, Math.min(hi, raw)) : dflt;
  if (step > 0) out = Math.max(lo, Math.min(hi, lo + Math.round((out - lo) / step) * step));
  return Math.round(out * 1000) / 1000;
};
function readSimPrefs(): { targetBf?: number; weeklyRate?: number; bulkGainKg?: number; bulkWeeklyRate?: number } {
  try {
    const raw = localStorage.getItem(SIM_PREFS_KEY);
    if (!raw) return {};
    const o = JSON.parse(raw);
    return o && typeof o === 'object' ? (o as Record<string, number>) : {};
  } catch {
    return {};
  }
}

// 身体页视图偏好：图表时间区间 / 区间条周期 / 每日-周均 —— 点一下就落盘，重进沿用上次选的
const BODY_VIEW_PREFS_KEY = 'recipe_master_body_view_prefs_v1';
type BodyChartRange = '7' | '14' | '30' | '90' | 'all';
type BodyBandMode = 'day' | 'week';
type BodyViewPrefs = {
  chartRange?: BodyChartRange;
  cheatCycle?: 7 | 14 | 30;
  bandMode?: BodyBandMode;
  // 曲线窗口：双指缩放出来的天数 / 长按框选出来的区间，退出后也沿用上次
  chartSpan?: number | null;
  chartBrush?: { from: string; to: string } | null;
};
function readBodyViewPrefs(): BodyViewPrefs {
  try {
    const raw = localStorage.getItem(BODY_VIEW_PREFS_KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as Record<string, unknown> | null;
    if (!o || typeof o !== 'object') return {};
    const out: BodyViewPrefs = {};
    if (o.chartRange === '7' || o.chartRange === '14' || o.chartRange === '30' || o.chartRange === '90' || o.chartRange === 'all') {
      out.chartRange = o.chartRange;
    }
    if (o.cheatCycle === 7 || o.cheatCycle === 14 || o.cheatCycle === 30) out.cheatCycle = o.cheatCycle;
    if (o.bandMode === 'day' || o.bandMode === 'week') out.bandMode = o.bandMode;
    if (typeof o.chartSpan === 'number' && Number.isFinite(o.chartSpan) && o.chartSpan >= 4) out.chartSpan = Math.round(o.chartSpan);
    const br = o.chartBrush as { from?: unknown; to?: unknown } | null | undefined;
    if (br && typeof br.from === 'string' && typeof br.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(br.from) && /^\d{4}-\d{2}-\d{2}$/.test(br.to)) {
      out.chartBrush = { from: br.from, to: br.to };
    }
    return out;
  } catch {
    return {};
  }
}

// 目标模拟器滑块 · iOS 风格（细轨道 + 左侧蓝色已选段 + 白色圆钮带投影）
const IOS_RANGE_CSS = `
.rm-ios-range{-webkit-appearance:none;appearance:none;width:100%;height:26px;background:transparent;cursor:pointer;}
.rm-ios-range:focus{outline:none;}
.rm-ios-range::-webkit-slider-runnable-track{height:4px;border-radius:999px;background:linear-gradient(to right,#2563EB 0 var(--p,50%),#DFE4EA var(--p,50%) 100%);}
.rm-ios-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:22px;height:22px;margin-top:-9px;border:none;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 2px rgba(15,23,42,0.22),0 2px 6px rgba(15,23,42,0.16);transition:transform .12s ease;}
.rm-ios-range:active::-webkit-slider-thumb{transform:scale(1.08);}
.rm-ios-range::-moz-range-track{height:4px;border-radius:999px;background:#DFE4EA;}
.rm-ios-range::-moz-range-progress{height:4px;border-radius:999px;background:#2563EB;}
.rm-ios-range::-moz-range-thumb{width:22px;height:22px;border:none;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 2px rgba(15,23,42,0.22),0 2px 6px rgba(15,23,42,0.16);}
`;

const rangeStyle = (v: number, min: number, max: number): React.CSSProperties => {
  const pct = max > min ? Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100)) : 0;
  return { ['--p']: `${pct}%` } as unknown as React.CSSProperties;
};




/** 三点皮褶总和（mm）→ 体脂率查表，20~80 mm 逐毫米 */
const BODY_SKINFOLD_TABLE: [number, number, string][] = [
  [20, 10.7, '外推'], [21, 10.9, '外推'], [22, 11.1, '外推'], [23, 11.3, '外推'], [24, 11.5, '外推'],
  [25, 11.7, '外推'], [26, 11.9, '外推'], [27, 12.1, '外推'], [28, 12.3, '外推'], [29, 12.5, '外推'],
  [30, 12.7, '原表'], [31, 12.9, '线性内插'], [32, 13.1, '线性内插'], [33, 13.3, '线性内插'], [34, 13.5, '线性内插'],
  [35, 13.7, '线性内插'], [36, 13.9, '线性内插'], [37, 14.1, '线性内插'], [38, 14.4, '线性内插'], [39, 14.8, '线性内插'],
  [40, 15.2, '线性内插'], [41, 15.5, '线性内插'], [42, 15.7, '线性内插'], [43, 15.9, '线性内插'], [44, 16.1, '线性内插'],
  [45, 16.3, '线性内插'], [46, 16.5, '线性内插'], [47, 16.7, '线性内插'], [48, 16.9, '线性内插'], [49, 17.3, '线性内插'],
  [50, 17.7, '线性内插'], [51, 18.1, '线性内插'], [52, 18.3, '线性内插'], [53, 18.5, '线性内插'], [54, 18.7, '线性内插'],
  [55, 18.9, '线性内插'], [56, 19.1, '线性内插'], [57, 19.3, '线性内插'], [58, 19.5, '线性内插'], [59, 19.7, '线性内插'],
  [60, 19.9, '线性内插'], [61, 20.1, '外推'], [62, 20.3, '外推'], [63, 20.5, '外推'], [64, 20.7, '外推'],
  [65, 20.9, '外推'], [66, 21.1, '外推'], [67, 21.3, '外推'], [68, 21.5, '外推'], [69, 21.7, '外推'],
  [70, 21.9, '外推'], [71, 22.1, '外推'], [72, 22.3, '外推'], [73, 22.5, '外推'], [74, 22.7, '外推'],
  [75, 22.9, '外推'], [76, 23.1, '外推'], [77, 23.3, '外推'], [78, 23.5, '外推'], [79, 23.7, '外推'],
  [80, 23.9, '外推'],
];

// 整日汇总类条目（一天只用一条记总量）的名字；这类条目只算摄入，不在身体表里单独建行
const INTAKE_SHEET_NAME = '当日合计';
const INTAKE_SHEET_NAME_ALIAS = '当日合计（导入）';
// 任何一天全天合计低于 600 卡都视为未填写，不计入日均 / 周均 / 缺口与统计
const INTAKE_DAY_MIN_KCAL = 600;

const bodyParseDate = (dateStr: string): Date => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const bodyFmtDate = (d: Date): string => {
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${m}-${day}`;
};

const bodyCalcBMR = (weightKg: number, heightM: number, age: number): number =>
  10 * weightKg + 6.25 * (heightM * 100) - 5 * age + 5;

const bodyLookupSkinfold = (sumMm: number | null | undefined) => {
  if (sumMm === null || sumMm === undefined || isNaN(Number(sumMm))) return null;
  const val = Number(sumMm);
  let match: [number, number, string] | null = null;
  for (const row of BODY_SKINFOLD_TABLE) {
    if (row[0] <= val) match = row;
    else break;
  }
  if (!match) return null;
  return { sum: match[0], bf: match[1], source: match[2] };
};

const bFmt = (v: number | null | undefined, digits = 1): string => {
  if (v === null || v === undefined || isNaN(Number(v))) return '—';
  return Number(v).toFixed(digits);
};

const bFmtSigned = (v: number | null | undefined, digits = 2): string => {
  if (v === null || v === undefined || isNaN(Number(v))) return '—';
  const n = Number(v);
  return (n > 0 ? '+' : '') + n.toFixed(digits);
};

const bodyCompute = (records: BodyRecord[], p: BodyParams): BodyDataset => {
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) return { rows: [], weekly: [], summary: null, nextWeek: null };

  const startDateObj = bodyParseDate(sorted[0].date);
  // 起始基准日：用户自定义（p.baseDate）时，从该日（含）之后的第一条有体重记录算起点；周序 W1 仍以最早记录为基准
  const baseDateStr = (p.baseDate || '').trim();
  const baseScope = baseDateStr ? sorted.filter((r) => r.date >= baseDateStr) : sorted;
  const baseRow =
    baseScope.find((r) => r.weight !== null && r.weight !== undefined && !isNaN(Number(r.weight))) ??
    baseScope[0] ??
    sorted.find((r) => r.weight !== null && r.weight !== undefined && !isNaN(Number(r.weight)));
  const baseDateObj = bodyParseDate((baseRow ?? sorted[0]).date);
  const startWeight = baseRow && baseRow.weight !== null && baseRow.weight !== undefined && !isNaN(Number(baseRow.weight)) ? Number(baseRow.weight) : null;
  const statsStartDate = (baseRow ?? sorted[0]).date;

  let prevWeight: number | null = null;
  const rows: BodyRow[] = sorted.map((r) => {
    const dObj = bodyParseDate(r.date);
    const daysSinceStart = Math.round((dObj.getTime() - startDateObj.getTime()) / 86400000);
    const weekNum = Math.floor(daysSinceStart / 7) + 1;

    const w = r.weight !== null && r.weight !== undefined && !isNaN(Number(r.weight)) ? Number(r.weight) : null;
    const sfLookup = bodyLookupSkinfold(r.skinfold);
    const bfIsManual = r.customBf !== null && r.customBf !== undefined && !isNaN(Number(r.customBf));
    const bf = bfIsManual ? Number(r.customBf) : sfLookup ? sfLookup.bf : null;

    const leanMass = w !== null && bf !== null ? w * (1 - bf / 100) : null;
    const bmi = w !== null && p.height > 0 ? w / (p.height * p.height) : null;
    const ffmi = leanMass !== null && p.height > 0 ? leanMass / (p.height * p.height) : null;
    const deltaPrevKg = w !== null && prevWeight !== null ? w - prevWeight : null;

    const bmr = w !== null ? bodyCalcBMR(w, p.height, p.age) : null;
    const hasCustomExercise = r.exercise !== null && r.exercise !== undefined && !isNaN(Number(r.exercise));
    const includeDefault = p.includeDefaultExercise !== false;
    const exerciseUsed = hasCustomExercise ? Number(r.exercise) : includeDefault ? p.exerciseKcal : 0;
    const tdee = bmr !== null ? bmr * p.activityFactor + exerciseUsed : null;
    const intake = r.intake !== null && r.intake !== undefined && !isNaN(Number(r.intake)) ? Number(r.intake) : null;
    const deficit = intake !== null && tdee !== null ? intake - tdee : null;

    const winStart = dObj.getTime() - 6 * 86400000;
    const winWeights = sorted
      .filter((item) => {
        const t = bodyParseDate(item.date).getTime();
        return t >= winStart && t <= dObj.getTime() && item.weight !== null && !isNaN(Number(item.weight));
      })
      .map((item) => Number(item.weight));
    const weightMA7 = winWeights.length > 0 ? winWeights.reduce((a, b) => a + b, 0) / winWeights.length : null;

    if (w !== null) prevWeight = w;

    return {
      ...r,
      weekday: BODY_WEEKDAYS[dObj.getUTCDay()],
      isSunday: dObj.getUTCDay() === 0,
      weekNum,
      weight: w,
      bodyFat: bf,
      bfIsManual,
      sfSource: sfLookup ? sfLookup.source : null,
      leanMass,
      bmi,
      ffmi,
      deltaPrevKg,
      bmr,
      exerciseUsed,
      tdee,
      intake,
      deficit,
      weightMA7,
    };
  });

  // 周统计
  const weekMap = new Map<number, { wk: BodyWeek; weights: number[]; intakes: number[]; deficits: number[] }>();
  rows.forEach((r) => {
    if (!weekMap.has(r.weekNum)) {
      weekMap.set(r.weekNum, {
        wk: {
          weekNum: r.weekNum,
          label: '',
          startDate: r.date,
          endDate: r.date,
          avgWeight: null,
          minWeight: null,
          maxWeight: null,
          avgIntake: null,
          avgDeficit: null,
          sundayWeight: null,
          avgWeightDeltaPrev: null,
        },
        weights: [],
        intakes: [],
        deficits: [],
      });
    }
    const entry = weekMap.get(r.weekNum)!;
    entry.wk.endDate = r.date;
    if (r.weight !== null) entry.weights.push(r.weight);
    if (r.intake !== null) entry.intakes.push(r.intake);
    if (r.deficit !== null) entry.deficits.push(r.deficit);
    if (r.isSunday && r.weight !== null) entry.wk.sundayWeight = r.weight;
  });
  const weekly: BodyWeek[] = Array.from(weekMap.values())
    .sort((a, b) => a.wk.weekNum - b.wk.weekNum)
    .map((e, i, arr) => {
      const wk = e.wk;
      wk.label = `第 ${wk.weekNum} 周 ${wk.startDate.slice(5)}~${wk.endDate.slice(5)}`;
      wk.avgWeight = e.weights.length > 0 ? e.weights.reduce((a, b) => a + b, 0) / e.weights.length : null;
      wk.minWeight = e.weights.length > 0 ? Math.min(...e.weights) : null;
      wk.maxWeight = e.weights.length > 0 ? Math.max(...e.weights) : null;
      wk.avgIntake = e.intakes.length > 0 ? e.intakes.reduce((a, b) => a + b, 0) / e.intakes.length : null;
      wk.avgDeficit = e.deficits.length > 0 ? e.deficits.reduce((a, b) => a + b, 0) / e.deficits.length : null;
      const prev = i > 0 ? arr[i - 1].wk : null;
      wk.avgWeightDeltaPrev = prev && wk.avgWeight !== null && prev.avgWeight !== null ? wk.avgWeight - prev.avgWeight : null;
      return wk;
    });

  // 汇总
  const latest = rows[rows.length - 1];
  const latestWithWeight = [...rows].reverse().find((r) => r.weight !== null) ?? null;
  const latestWithBf = [...rows].reverse().find((r) => r.bodyFat !== null) ?? null;
  const latestWithWaist = [...rows].reverse().find((r) => r.waist !== null && r.waist !== undefined) ?? null;
  const latestWithThigh = [...rows].reverse().find((r) => r.thigh !== null && r.thigh !== undefined) ?? null;
  const latestWithIntake = [...rows].reverse().find((r) => r.intake !== null) ?? null;

  const curWeight = latestWithWeight?.weight ?? 0;
  const startW = startWeight ?? curWeight;
  const totalLossKg = startW - curWeight;
  const totalLossPct = startW > 0 ? (totalLossKg / startW) * 100 : 0;
  const daysTracked = Math.max(0, Math.round((bodyParseDate(latest.date).getTime() - baseDateObj.getTime()) / 86400000));
  const avgWeeklyLossKg = daysTracked >= 1 ? (totalLossKg / daysTracked) * 7 : null;

  const curBf = latestWithBf?.bodyFat ?? null;
  const curLean = curBf !== null ? curWeight * (1 - curBf / 100) : null;
  const curBmi = p.height > 0 ? curWeight / (p.height * p.height) : null;
  const curFfmi = curLean !== null && p.height > 0 ? curLean / (p.height * p.height) : null;

  const curBmr = bodyCalcBMR(curWeight, p.height, p.age);
  const curBaseTdee = curBmr * p.activityFactor;
  const curExercise = latestWithWeight?.exerciseUsed ?? (p.includeDefaultExercise !== false ? p.exerciseKcal : 0);
  const curTdee = curBaseTdee + curExercise;

  const targetWeight = curLean !== null && p.targetBf < 100 ? curLean / (1 - p.targetBf / 100) : null;
  const remainKg = targetWeight !== null ? curWeight - targetWeight : null;
  // 周期方向：cut 减脂 / bulk 增肌（口径与 body-tracker 一致：增肌盈余 = 周增重 × kcalPerKgFat ÷ 7）
  const isBulk = p.mode === 'bulk';
  const gainWeekMinKg = Math.min((curWeight * p.weeklyGainMinPct) / 100, Math.max(0.02, p.bulkCapMinKg / 4.33));
  const gainWeekMaxKg = Math.min((curWeight * p.weeklyGainMaxPct) / 100, Math.max(0.02, p.bulkCapMaxKg / 4.33));
  const cutWeekMinKg = (curWeight * p.weeklyLossMinPct) / 100;
  const cutWeekMaxKg = (curWeight * p.weeklyLossMaxPct) / 100;
  const estWeeks = (() => {
    if (remainKg === null || avgWeeklyLossKg === null) return null;
    const towardGoalPerWeek = isBulk ? -avgWeeklyLossKg : avgWeeklyLossKg;
    if (Math.abs(remainKg) <= 0.05 || towardGoalPerWeek <= 0.05) return null;
    return Math.abs(remainKg) / towardGoalPerWeek;
  })();
  const estDate =
    estWeeks !== null ? bodyFmtDate(new Date(bodyParseDate(latest.date).getTime() + Math.round(estWeeks * 7) * 86400000)) : null;

  const sugDeficitMin = (isBulk ? -gainWeekMaxKg : cutWeekMinKg) * (p.kcalPerKgFat / 7);
  const sugDeficitMax = (isBulk ? -gainWeekMinKg : cutWeekMaxKg) * (p.kcalPerKgFat / 7);

  const latestMs = bodyParseDate(latest.date).getTime();
  const last7 = rows.filter((r) => bodyParseDate(r.date).getTime() > latestMs - 7 * 86400000);
  const last7Intakes = last7.filter((r) => r.intake !== null).map((r) => Number(r.intake));
  const last7Deficits = last7.filter((r) => r.deficit !== null).map((r) => Number(r.deficit));
  const allDeficits = rows.filter((r) => r.deficit !== null).map((r) => Number(r.deficit));

  const summary: BodySummary = {
    count: rows.length,
    startDate: statsStartDate,
    latestDate: latest.date,
    trackDays: daysTracked,
    startWeight: startW,
    curWeight,
    totalLossKg,
    totalLossPct,
    avgWeeklyLossKg,
    curBf,
    curLean,
    curBmi,
    curFfmi,
    curWaist: latestWithWaist?.waist ?? null,
    curThigh: latestWithThigh?.thigh ?? null,
    curBmr,
    curBaseTdee,
    curExercise,
    curTdee,
    targetWeight,
    remainKg,
    estWeeks,
    estDate,
    sugDeficitMin,
    sugDeficitMax,
    sugIntakeMin: curTdee - sugDeficitMax,
    sugIntakeMax: curTdee - sugDeficitMin,
    avg7Intake: last7Intakes.length > 0 ? last7Intakes.reduce((a, b) => a + b, 0) / last7Intakes.length : null,
    avg7Deficit: last7Deficits.length > 0 ? last7Deficits.reduce((a, b) => a + b, 0) / last7Deficits.length : null,
    avgAllDeficit: allDeficits.length > 0 ? allDeficits.reduce((a, b) => a + b, 0) / allDeficits.length : null,
    latestIntake: latestWithIntake?.intake ?? null,
    latestDeficit: latestWithIntake?.deficit ?? null,
  };

  // 下周计划：锚定最近一条周日（或最近一条有体重）的记录
  const latestSunday = [...rows].reverse().find((r) => r.isSunday && r.weight !== null) ?? latestWithWeight;
  let nextWeek: BodyNextWeek | null = null;
  if (latestSunday && latestSunday.weight !== null) {
    const bw = latestSunday.weight;
    const nBmr = bodyCalcBMR(bw, p.height, p.age);
    const nBaseTdee = nBmr * p.activityFactor;
    const nEx = p.includeDefaultExercise !== false ? p.exerciseKcal : 0;
    const nTdee = nBaseTdee + nEx;
    const nGainMinKg = Math.min((bw * p.weeklyGainMinPct) / 100, Math.max(0.02, p.bulkCapMinKg / 4.33));
    const nGainMaxKg = Math.min((bw * p.weeklyGainMaxPct) / 100, Math.max(0.02, p.bulkCapMaxKg / 4.33));
    const nLossMinKg = isBulk ? -nGainMaxKg : (bw * p.weeklyLossMinPct) / 100;
    const nLossMaxKg = isBulk ? -nGainMinKg : (bw * p.weeklyLossMaxPct) / 100;
    const nDefMin = (nLossMinKg * p.kcalPerKgFat) / 7;
    const nDefMax = (nLossMaxKg * p.kcalPerKgFat) / 7;
    nextWeek = {
      baseDate: latestSunday.date,
      baseWeight: bw,
      bmr: nBmr,
      baseTdee: nBaseTdee,
      exerciseUsed: nEx,
      tdee: nTdee,
      sugDeficitMin: nDefMin,
      sugDeficitMax: nDefMax,
      sugIntakeMin: nTdee - nDefMax,
      sugIntakeMax: nTdee - nDefMin,
      targetLossMinKg: nLossMinKg,
      targetLossMaxKg: nLossMaxKg,
    };
  }

  return { rows, weekly, summary, nextWeek };
};

interface BodyDraft {
  date: string;
  weight: string;
  intake: string;
  exercise: string;
  sfChest: string;
  sfAbdomen: string;
  sfThigh: string;
  skinfold: string;
  customBf: string;
  waist: string;
  chest: string;
  arm: string;
  thigh: string;
  note: string;
  phaseMarker: '' | 'cut_start' | 'bulk_start' | 'cheat';
}

// 新建记录时默认把体重填成最近一次更新的体重，方便用下方 ± 快速改
const emptyBodyDraft = (date: string, weight = ''): BodyDraft => ({
  date,
  weight,
  intake: '',
  exercise: '',
  sfChest: '',
  sfAbdomen: '',
  sfThigh: '',
  skinfold: '',
  customBf: '',
  waist: '',
  chest: '',
  arm: '',
  thigh: '',
  note: '',
  phaseMarker: '',
});

const bodyDraftFromRecord = (r: BodyRecord): BodyDraft => ({
  date: r.date,
  weight: r.weight !== null ? String(r.weight) : '',
  intake: r.intake !== null ? String(r.intake) : '',
  exercise: r.exercise !== null && r.exercise !== undefined ? String(r.exercise) : '',
  sfChest: r.sfChest !== null && r.sfChest !== undefined ? String(r.sfChest) : '',
  sfAbdomen: r.sfAbdomen !== null && r.sfAbdomen !== undefined ? String(r.sfAbdomen) : '',
  sfThigh: r.sfThigh !== null && r.sfThigh !== undefined ? String(r.sfThigh) : '',
  skinfold: r.skinfold !== null ? String(r.skinfold) : '',
  customBf: r.customBf !== null ? String(r.customBf) : '',
  waist: r.waist !== null ? String(r.waist) : '',
  chest: r.chest !== null ? String(r.chest) : '',
  arm: r.arm !== null ? String(r.arm) : '',
  thigh: r.thigh !== null ? String(r.thigh) : '',
  note: r.note ? String(r.note) : '',
  phaseMarker:
    r.phaseMarker === 'cut_start' || r.phaseMarker === 'bulk_start' || r.phaseMarker === 'cheat'
      ? (r.phaseMarker as 'cut_start' | 'bulk_start' | 'cheat')
      : '',
});

const bodyNumOrNull = (s: string): number | null => {
  const v = Number(String(s).trim());
  return String(s).trim() === '' || isNaN(v) ? null : v;
};

interface SavedPayload {
  cnCustom: CnRecipe[];
  toastCustom: ToastRecipe[];
  cnOverrides: Record<string, IngOverride>;
  toastOverrides: Record<string, IngOverride>;
  cnPresetEdits: Record<string, CnRecipe>;
  toastPresetEdits: Record<string, ToastRecipe>;
  cnLibCustom: CnIng[];
  toastLibCustom: ToastIng[];
  intakeLog: IntakeEntry[];
  intakeGoal: IntakeGoal;
  bodyProfile: BodyProfile;
  dishes: DishItem[];
  bodyRecords: BodyRecord[];
  bodyParams: BodyParams;
}

// 一次性迁移：将所有预设修改恢复为原始配方（保留自建配方与食材营养修改）
function resetPresetEditsOnce() {
  try {
    if (localStorage.getItem('rm_preset_reset_v7')) return;
    localStorage.setItem('rm_preset_reset_v7', '1');
    for (const key of ['rm_updated_at', 'rm_deleted_at']) {
      try {
        const obj = JSON.parse(localStorage.getItem(key) || '{}');
        Object.keys(obj || {}).forEach((k) => {
          if (k.startsWith('cnPreset:') || k.startsWith('toastPreset:')) delete obj[k];
        });
        localStorage.setItem(key, JSON.stringify(obj));
      } catch {}
    }
    try {
      const obj = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      delete obj.cnPresetEdits;
      delete obj.toastPresetEdits;
      localStorage.setItem(LS_KEY, JSON.stringify(obj));
    } catch {}
  } catch {}
}

// 一次性迁移：清除已固化进官方原始配方的本地编辑层（芹菜豆干炒鸡胸：油 5g -> 10g）
function clearOfficialPresetEditV8() {
  try {
    if (localStorage.getItem('rm_official_preset_v8')) return;
    localStorage.setItem('rm_official_preset_v8', '1');
    for (const key of ['rm_updated_at', 'rm_deleted_at']) {
      try {
        const obj = JSON.parse(localStorage.getItem(key) || '{}');
        delete obj['cnPreset:qincaidouganji'];
        localStorage.setItem(key, JSON.stringify(obj));
      } catch {}
    }
    try {
      const obj = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      if (obj.cnPresetEdits && typeof obj.cnPresetEdits === 'object') {
        delete obj.cnPresetEdits.qincaidouganji;
        localStorage.setItem(LS_KEY, JSON.stringify(obj));
      }
    } catch {}
  } catch {}
}

// ---- GitHub 云端同步：配置只存本机，不进备份文件 ----
const SYNC_CFG_KEY = 'rm_github_sync';

interface SyncCfg {
  enabled: boolean;
  autoPush: boolean;
  repo: string;
  path: string;
  branch: string;
  token: string;
}

const EMPTY_SYNC_CFG: SyncCfg = {
  enabled: false,
  autoPush: true,
  repo: '',
  path: '配方大师备份.json',
  branch: 'main',
  token: '',
};

function loadSyncCfg(): SyncCfg {
  try {
    const raw = localStorage.getItem(SYNC_CFG_KEY);
    if (!raw) return { ...EMPTY_SYNC_CFG };
    const parsed = JSON.parse(raw);
    return {
      enabled: parsed?.enabled === true,
      autoPush: parsed?.autoPush !== false,
      repo: typeof parsed?.repo === 'string' ? parsed.repo : '',
      path: typeof parsed?.path === 'string' && parsed.path ? parsed.path : EMPTY_SYNC_CFG.path,
      branch: typeof parsed?.branch === 'string' && parsed.branch ? parsed.branch : 'main',
      token: typeof parsed?.token === 'string' ? parsed.token : '',
    };
  } catch {
    return { ...EMPTY_SYNC_CFG };
  }
}

function saveSyncCfg(cfg: SyncCfg) {
  try {
    localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(cfg));
  } catch {}
}

// ---- 身体数据独立云同步：单独一个私有仓库/文件，和食谱备份各走各的 ----
const BODY_SYNC_CFG_KEY = 'rm_body_sync_repo';

interface BodySyncCfg {
  enabled: boolean;
  autoPush: boolean;
  repo: string;
  path: string;
  branch: string;
  token: string;
}

const EMPTY_BODY_SYNC_CFG: BodySyncCfg = {
  enabled: false,
  autoPush: true,
  repo: '',
  path: 'backup/body-data.json',
  branch: 'main',
  token: '',
};

function loadBodySyncCfg(): BodySyncCfg {
  try {
    const raw = localStorage.getItem(BODY_SYNC_CFG_KEY);
    if (!raw) return { ...EMPTY_BODY_SYNC_CFG };
    const parsed = JSON.parse(raw);
    return {
      enabled: parsed?.enabled === true,
      autoPush: parsed?.autoPush !== false,
      repo: typeof parsed?.repo === 'string' ? parsed.repo : '',
      path: typeof parsed?.path === 'string' && parsed.path ? parsed.path : EMPTY_BODY_SYNC_CFG.path,
      branch: typeof parsed?.branch === 'string' && parsed.branch ? parsed.branch : 'main',
      token: typeof parsed?.token === 'string' ? parsed.token : '',
    };
  } catch {
    return { ...EMPTY_BODY_SYNC_CFG };
  }
}

function saveBodySyncCfg(cfg: BodySyncCfg) {
  try {
    localStorage.setItem(BODY_SYNC_CFG_KEY, JSON.stringify(cfg));
  } catch {}
}

function b64EncodeUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function describeSyncError(e: unknown, phase: string): string {
  const raw = e instanceof Error ? e.message : String(e || '未知错误');
  const netLike = e instanceof TypeError || /Failed to fetch|NetworkError|Load failed|ERR_[A-Z_]+|network/i.test(raw);
  if (/abort|timeout/i.test(raw) || (e as { name?: string })?.name === 'TimeoutError' || (e as { name?: string })?.name === 'AbortError') {
    return `${phase}超时：12 秒内没等到 GitHub 响应。先点「测试」看看是哪一步卡住；网络差就换个时间再试。`;
  }
  if (netLike) {
    return `${phase}失败：连不上 api.github.com。先确认手机能上网（浏览器打开 github.com 试试）；若手机时间/时区不准，HTTPS 证书会被判无效，去系统设置里开一次自动对时再试。原始错误：${raw.slice(0, 80)}`;
  }
  if (/HTTP 409/.test(raw)) {
    return `${phase}冲突：云端文件刚被别的设备改过（sha 对不上）。点一下「上传」会自动取最新版本重试；还不行就先点「拉取」再上传。`;
  }
  if (/HTTP 401/.test(raw)) {
    return `${phase}失败：令牌无效或已过期，去 GitHub 重新生成后粘贴。`;
  }
  if (/HTTP 404/.test(raw)) {
    return `${phase}失败：令牌看不到这个仓库，或路径/分支写错（私库被拒时 GitHub 也报 404）。`;
  }
  return raw;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {
    /* fall through to legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'readonly');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

function b64DecodeUtf8(input: string): string {
  const bin = atob(input.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function loadSaved(): SavedPayload {
  const empty: SavedPayload = {
    cnCustom: [],
    toastCustom: [],
    cnOverrides: {},
    toastOverrides: {},
    cnPresetEdits: {},
    toastPresetEdits: {},
    cnLibCustom: [],
    toastLibCustom: [],
    intakeLog: [],
    intakeGoal: { ...EMPTY_INTAKE_GOAL },
    bodyProfile: { ...EMPTY_BODY_PROFILE },
    dishes: [],
    bodyRecords: [],
    bodyParams: { ...BODY_DEFAULT_PARAMS },
  };
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    const bodyRaw: BodyRecord[] =
      Array.isArray(parsed?.bodyRecords) && parsed.bodyRecords.length > 0
        ? (parsed.bodyRecords as BodyRecord[])
        : [];
    const intakeRaw: IntakeEntry[] = (Array.isArray(parsed?.intakeLog) ? parsed.intakeLog : []).map(
      (e: IntakeEntry) => (e && e.name === INTAKE_SHEET_NAME_ALIAS ? { ...e, name: INTAKE_SHEET_NAME } : e),
    );
    return {
      cnCustom: Array.isArray(parsed?.cnCustom) ? parsed.cnCustom : [],
      toastCustom: Array.isArray(parsed?.toastCustom) ? parsed.toastCustom : [],
      cnOverrides: parsed?.cnOverrides && typeof parsed.cnOverrides === 'object' ? parsed.cnOverrides : {},
      toastOverrides: parsed?.toastOverrides && typeof parsed.toastOverrides === 'object' ? parsed.toastOverrides : {},
      cnPresetEdits: parsed?.cnPresetEdits && typeof parsed.cnPresetEdits === 'object' ? parsed.cnPresetEdits : {},
      toastPresetEdits: parsed?.toastPresetEdits && typeof parsed.toastPresetEdits === 'object' ? parsed.toastPresetEdits : {},
      cnLibCustom: Array.isArray(parsed?.cnLibCustom) ? parsed.cnLibCustom : [],
      toastLibCustom: Array.isArray(parsed?.toastLibCustom) ? parsed.toastLibCustom : [],
      intakeLog: intakeRaw,
      dishes: Array.isArray(parsed?.dishes) ? parsed.dishes : [],
      bodyRecords: bodyRaw,
      bodyParams:
        parsed?.bodyParams && typeof parsed.bodyParams === 'object'
          ? {
              height: Number(parsed.bodyParams.height) || BODY_DEFAULT_PARAMS.height,
              age: Number(parsed.bodyParams.age) || BODY_DEFAULT_PARAMS.age,
              activityFactor: Number(parsed.bodyParams.activityFactor) || BODY_DEFAULT_PARAMS.activityFactor,
              exerciseKcal: Number(parsed.bodyParams.exerciseKcal) || 0,
              targetBf: Number(parsed.bodyParams.targetBf) || BODY_DEFAULT_PARAMS.targetBf,
              weeklyLossMinPct: Number(parsed.bodyParams.weeklyLossMinPct) || BODY_DEFAULT_PARAMS.weeklyLossMinPct,
              weeklyLossMaxPct: Number(parsed.bodyParams.weeklyLossMaxPct) || BODY_DEFAULT_PARAMS.weeklyLossMaxPct,
              kcalPerKgFat: Number(parsed.bodyParams.kcalPerKgFat) || BODY_DEFAULT_PARAMS.kcalPerKgFat,
              includeDefaultExercise: parsed.bodyParams.includeDefaultExercise !== false,
              mode: parsed.bodyParams.mode === 'bulk' ? 'bulk' : 'cut',
              weeklyGainMinPct: Number(parsed.bodyParams.weeklyGainMinPct) || BODY_DEFAULT_PARAMS.weeklyGainMinPct,
              weeklyGainMaxPct: Number(parsed.bodyParams.weeklyGainMaxPct) || BODY_DEFAULT_PARAMS.weeklyGainMaxPct,
              bulkCapMinKg: Number(parsed.bodyParams.bulkCapMinKg) || BODY_DEFAULT_PARAMS.bulkCapMinKg,
              bulkCapMaxKg: Number(parsed.bodyParams.bulkCapMaxKg) || BODY_DEFAULT_PARAMS.bulkCapMaxKg,
              baseDate: typeof parsed.bodyParams.baseDate === 'string' ? parsed.bodyParams.baseDate : '',
            }
          : { ...BODY_DEFAULT_PARAMS },
      intakeGoal:
        parsed?.intakeGoal && typeof parsed.intakeGoal === 'object'
          ? {
              kcal: Number(parsed.intakeGoal.kcal) || EMPTY_INTAKE_GOAL.kcal,
              c: Number(parsed.intakeGoal.c) || EMPTY_INTAKE_GOAL.c,
              p: Number(parsed.intakeGoal.p) || EMPTY_INTAKE_GOAL.p,
              f: Number(parsed.intakeGoal.f) || EMPTY_INTAKE_GOAL.f,
              fb: Number(parsed.intakeGoal.fb) || EMPTY_INTAKE_GOAL.fb,
              sg: Number(parsed.intakeGoal.sg) || EMPTY_INTAKE_GOAL.sg,
              na: Number(parsed.intakeGoal.na) || EMPTY_INTAKE_GOAL.na,
              ca: Number(parsed.intakeGoal.ca) || EMPTY_INTAKE_GOAL.ca,
              fe: Number(parsed.intakeGoal.fe) || EMPTY_INTAKE_GOAL.fe,
              zn: Number(parsed.intakeGoal.zn) || EMPTY_INTAKE_GOAL.zn,
              k: Number(parsed.intakeGoal.k) || EMPTY_INTAKE_GOAL.k,
              mgo: Number(parsed.intakeGoal.mgo) || EMPTY_INTAKE_GOAL.mgo,
              vc: Number(parsed.intakeGoal.vc) || EMPTY_INTAKE_GOAL.vc,
            }
          : { ...EMPTY_INTAKE_GOAL },
      bodyProfile:
        parsed?.bodyProfile && typeof parsed.bodyProfile === 'object'
          ? {
              sex: parsed.bodyProfile.sex === 'female' ? 'female' : 'male',
              age: Number(parsed.bodyProfile.age) || EMPTY_BODY_PROFILE.age,
              height: Number(parsed.bodyProfile.height) || EMPTY_BODY_PROFILE.height,
              weight: Number(parsed.bodyProfile.weight) || EMPTY_BODY_PROFILE.weight,
              bf: Number(parsed.bodyProfile.bf) || 0,
              activity:
                parsed.bodyProfile.activity === 'low' || parsed.bodyProfile.activity === 'high'
                  ? parsed.bodyProfile.activity
                  : 'mid',
              goal:
                parsed.bodyProfile.goal === 'keep' || parsed.bodyProfile.goal === 'bulk'
                  ? parsed.bodyProfile.goal
                  : 'cut',
              cutRate:
                parsed.bodyProfile.cutRate === 'slow' || parsed.bodyProfile.cutRate === 'fast'
                  ? parsed.bodyProfile.cutRate
                  : 'mid',
              auto: parsed.bodyProfile.auto !== false,
            }
          : { ...EMPTY_BODY_PROFILE },
    };
  } catch {
    return empty;
  }
}

function saveState(payload: SavedPayload) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

// ======================== SLIDE ADJUST ROW ========================

interface SlideRowProps {
  label: string;
  subtitle?: string;
  grams: number;
  badgeText: string;
  badgeColor: string;
  onChange: (g: number) => void;
  onHudChange: (hud: SlideHud | null) => void;
  onSwap?: () => void;
  onDelete?: () => void;
  onEdit: () => void;
  onSlideStart?: () => void;
  onLongPress?: () => void;
  onBadgeClick?: () => void;
  /** 低于该克重时滑动按 0.1g 微调（烘焙材料用 50，中餐保持 10） */
  fineThreshold?: number;
}

function SlideAdjustRow({
  label,
  subtitle,
  grams,
  badgeText,
  badgeColor,
  onChange,
  onHudChange,
  onSwap,
  onDelete,
  onEdit,
  onSlideStart,
  onLongPress,
  onBadgeClick,
  fineThreshold = 10,
}: SlideRowProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const slidingRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startGRef = useRef(grams);
  const nameTimerRef = useRef<number | null>(null);
  const nameLongFiredRef = useRef(false);
  const clearNameTimer = () => {
    if (nameTimerRef.current !== null) {
      window.clearTimeout(nameTimerRef.current);
      nameTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (nameTimerRef.current !== null) {
        window.clearTimeout(nameTimerRef.current);
        nameTimerRef.current = null;
      }
    };
  }, []);
  const [isSliding, setIsSliding] = useState(false);

  const clearPress = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    startGRef.current = grams;
    clearPress();
    timerRef.current = window.setTimeout(() => {
      onSlideStart?.();
      slidingRef.current = true;
      SLIDE_GATE.active = true;
      setIsSliding(true);
      const rect = rowRef.current?.getBoundingClientRect();
      onHudChange({
        visible: true,
        label,
        value: startGRef.current,
        x: rect ? rect.left + rect.width / 2 : e.clientX,
        y: rect ? Math.max(72, rect.top - 78) : Math.max(72, e.clientY - 78),
      });
    }, 260);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!slidingRef.current) {
      if (
        Math.abs(e.clientX - startXRef.current) > 10 ||
        Math.abs(e.clientY - startYRef.current) > 10
      ) {
        clearPress();
      }
      return;
    }
    const dx = e.clientX - startXRef.current;
    const isSmall = startGRef.current < fineThreshold;
    const step = isSmall ? Math.round(dx / 8) * 0.1 : Math.round(dx / 6);
    const next = Math.max(0.1, trunc01(startGRef.current + step));
    onChange(next);
    const rect = rowRef.current?.getBoundingClientRect();
    onHudChange({
      visible: true,
      label,
      value: next,
      x: rect ? rect.left + rect.width / 2 : e.clientX,
      y: rect ? Math.max(72, rect.top - 78) : Math.max(72, e.clientY - 78),
    });
  };

  const handlePointerUp = () => {
    clearPress();
    if (slidingRef.current) {
      slidingRef.current = false;
      SLIDE_GATE.active = false;
      setIsSliding(false);
      onHudChange(null);
    }
  };

  return (
    <div
      ref={rowRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        backgroundColor: isSliding ? '#DBEAFE' : 'transparent',
        touchAction: isSliding ? 'none' : 'pan-y',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className="flex items-center gap-2 rounded-md px-1 py-1 select-none transition-colors"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {onSwap ? (
            <button
              type="button"
              onPointerDown={() => {
                if (!onLongPress) return;
                nameLongFiredRef.current = false;
                clearNameTimer();
                nameTimerRef.current = window.setTimeout(() => {
                  nameTimerRef.current = null;
                  nameLongFiredRef.current = true;
                  onLongPress();
                }, 380);
              }}
              onPointerUp={clearNameTimer}
              onPointerLeave={clearNameTimer}
              onPointerCancel={clearNameTimer}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => {
                if (nameLongFiredRef.current) {
                  nameLongFiredRef.current = false;
                  return;
                }
                onSwap();
              }}
              className="truncate text-left text-[13px] font-semibold text-[#0F172A] hover:text-[#1D4ED8] transition-colors cursor-pointer select-none"
              title={onLongPress ? '点按替换食材 · 长按切换分组' : '点按替换此食材'}
            >
              {label}
            </button>
          ) : (
            <span className="truncate text-[13px] font-semibold text-[#0F172A]">{label}</span>
          )}
          {onBadgeClick ? (
            <button
              type="button"
              onClick={onBadgeClick}
              className="shrink-0 rounded-full px-1 py-0.5 text-[9px] font-bold cursor-pointer active:scale-95 transition-transform"
              style={{ color: badgeColor, backgroundColor: `${badgeColor}18` }}
              title="切换分组"
            >
              {badgeText}
            </button>
          ) : (
            <span
              className="shrink-0 rounded-full px-1 py-0.5 text-[9px] font-bold"
              style={{ color: badgeColor, backgroundColor: `${badgeColor}18` }}
            >
              {badgeText}
            </span>
          )}
        </div>
        {subtitle && <div className="mt-px text-[8.5px] text-[#475569]">{subtitle}</div>}
      </div>

      <button
        type="button"
        onClick={onEdit}
        className="shrink-0 rounded-md px-1 py-0.5 text-[12px] font-semibold text-[#2563EB] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
        title="点击直接修改克重"
      >
        {fmt01(grams)}<span className="ml-0.5 text-[10px] font-medium">g</span>
      </button>

      {onSwap && (
        <button
          type="button"
          onClick={onSwap}
          className="shrink-0 rounded-md p-1 text-[#475569] hover:bg-[#F1F5F9] hover:text-[#1D4ED8] transition-colors cursor-pointer"
          title="替换食材"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
        </button>
      )}

      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="shrink-0 rounded-md p-1 text-[#475569] hover:bg-[#fde8e3] hover:text-[#DC2626] transition-colors cursor-pointer"
          title="删除"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function SlideEditRow({
  label,
  value,
  disabled,
  onChange,
  onHudChange,
  onSlideStart,
  className = '',
  children,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (nextVal: number) => void;
  onHudChange: (hud: SlideHud) => void;
  onSlideStart?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const slidingRef = useRef(false);
  const startXRef = useRef(0);
  const startValRef = useRef(value);
  const [isSliding, setIsSliding] = useState(false);

  const clearPress = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const tag = (e.target as HTMLElement).closest('button, select, input, option');
    if (tag) return;
    startXRef.current = e.clientX;
    startValRef.current = value;
    clearPress();
    timerRef.current = window.setTimeout(() => {
      onSlideStart?.();
      slidingRef.current = true;
      SLIDE_GATE.active = true;
      setIsSliding(true);
      const rect = rowRef.current?.getBoundingClientRect();
      onHudChange({
        visible: true,
        label,
        value: startValRef.current,
        x: rect ? rect.left + rect.width / 2 : e.clientX,
        y: rect ? Math.max(72, rect.top - 78) : Math.max(72, e.clientY - 78),
      });
    }, 240);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!slidingRef.current) {
      if (Math.abs(e.clientX - startXRef.current) > 10) clearPress();
      return;
    }
    const dx = e.clientX - startXRef.current;
    const isSmall = startValRef.current < 10;
    const step = isSmall ? Math.round(dx / 8) * 0.1 : Math.round(dx / 6);
    const next = Math.max(0, trunc01(startValRef.current + step));
    onChange(next);
    const rect = rowRef.current?.getBoundingClientRect();
    onHudChange({
      visible: true,
      label,
      value: next,
      x: rect ? rect.left + rect.width / 2 : e.clientX,
      y: rect ? Math.max(72, rect.top - 78) : Math.max(72, e.clientY - 78),
    });
  };

  const handlePointerUp = () => {
    clearPress();
    if (slidingRef.current) {
      slidingRef.current = false;
      SLIDE_GATE.active = false;
      setIsSliding(false);
      onHudChange({ visible: false, label: '', value: 0, x: 0, y: 0 });
    }
  };

  return (
    <div
      ref={rowRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        backgroundColor: isSliding ? '#DBEAFE' : 'transparent',
        borderColor: isSliding ? '#2563EB' : 'transparent',
        touchAction: isSliding ? 'none' : 'pan-y',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className={`rounded-xl  px-1.5 py-1 transition-colors ${className}`}
    >
      {children}
    </div>
  );
}

// ======================== COMPACT PANTRY TILE ========================

interface PantryTileProps {
  name: string;
  kcal: number;
  c: number;
  p: number;
  f: number;
  defaultG: number;
  isEdited?: boolean;
  onAdd: () => void;
  onLongEdit: () => void;
}

function PantryTile({ name, kcal, c, p, f, defaultG, isEdited, onAdd, onLongEdit }: PantryTileProps) {
  const timerRef = useRef<number | null>(null);
  const longFiredRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const [pressing, setPressing] = useState(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPressing(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    longFiredRef.current = false;
    setPressing(true);
    timerRef.current = window.setTimeout(() => {
      longFiredRef.current = true;
      setPressing(false);
      timerRef.current = null;
      onLongEdit();
    }, 420);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (Math.abs(e.clientX - startXRef.current) > 8 || Math.abs(e.clientY - startYRef.current) > 8) {
      clearTimer();
    }
  };

  const handleClick = () => {
    if (longFiredRef.current) {
      longFiredRef.current = false;
      return;
    }
    onAdd();
  };

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onPointerLeave={clearTimer}
      onClick={handleClick}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        backgroundColor: pressing ? '#DBEAFE' : 'transparent',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className="flex flex-col items-stretch rounded-md px-1 py-1 text-left select-none transition-transform active:scale-[0.97] cursor-pointer"
      title="点按先填克重再加入配方 · 长按修改碳蛋脂/钠/默认克重"
    >
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-[13px] font-semibold text-[#0F172A] leading-tight">
          {isEdited && <span className="mr-0.5 inline-block h-1.5 w-1.5 rounded-full bg-[#2563EB] align-middle" />}
          {name}
        </span>
        <span className="shrink-0 text-[8.5px] text-[#475569] leading-none">
          {fmt01(defaultG)}g
        </span>
      </div>
      <div className="mt-px flex items-center justify-between text-[8.5px] text-[#475569] leading-none tabular-nums">
        <span className="font-semibold text-[#2563EB]">{fmtInt(kcal)}</span>
        <span className="truncate pl-1">
          {fmt01(c)}/{fmt01(p)}/{fmt01(f)}
        </span>
      </div>
    </button>
  );
}

// ======================== DISH ROW (LONG-PRESS TO EDIT) ========================
// 成品熟重一行：点按填克重记入摄入，长按改营养；删除放到编辑页左下角（卡片上不再挂图标）

interface DishRowProps {
  name: string;
  kcal: number;
  c: number;
  p: number;
  f: number;
  cookedW: number;
  onSelect: () => void;
  onEdit: () => void;
}

function DishRow({ name, kcal, c, p, f, cookedW, onSelect, onEdit }: DishRowProps) {
  const timerRef = useRef<number | null>(null);
  const longFiredRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const [pressing, setPressing] = useState(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPressing(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    longFiredRef.current = false;
    setPressing(true);
    timerRef.current = window.setTimeout(() => {
      longFiredRef.current = true;
      setPressing(false);
      timerRef.current = null;
      onEdit();
    }, 420);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (Math.abs(e.clientX - startXRef.current) > 8 || Math.abs(e.clientY - startYRef.current) > 8) {
      clearTimer();
    }
  };

  const handleClick = () => {
    if (longFiredRef.current) {
      longFiredRef.current = false;
      return;
    }
    onSelect();
  };

  return (
    <div className="flex items-center gap-2 rounded-md px-1 py-1">
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={clearTimer}
        onPointerCancel={clearTimer}
        onPointerLeave={clearTimer}
        onClick={handleClick}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          backgroundColor: pressing ? '#DBEAFE' : 'transparent',
          WebkitTouchCallout: 'none',
          WebkitUserSelect: 'none',
          userSelect: 'none',
        }}
        className="min-w-0 flex-1 select-none rounded-md text-left cursor-pointer transition-colors"
        title="点按填吃了多少克记入摄入 · 长按编辑营养"
      >
        <div className="truncate text-[13px] font-semibold leading-tight text-[#0F172A]">{name}</div>
        <div className="mt-px text-[8.5px] leading-tight tabular-nums text-[#475569]">
          <span className="font-semibold text-[#2563EB]">{fmtInt(kcal)} kcal</span>/100g · 碳 {fmt01(c)} · 蛋 {fmt01(p)} · 脂 {fmt01(f)}
          {cookedW > 0 && <span className="ml-1 text-[#94A3B8]">（熟重 {fmtInt(cookedW)}g）</span>}
        </div>
      </button>
    </div>
  );
}

// ======================== CATALOG CARD (LONG-PRESS TO EDIT) ========================

interface CatalogCardProps {
  name: string;
  catBadge: string;
  isCustom?: boolean;
  isEdited?: boolean;
  kcalPer100: number;
  lineMain: string;
  c: number;
  p: number;
  f: number;
  saltText: string;
  sugarText: string;
  accentColor: string;
  onOpen: () => void;
  onEdit: () => void;
  onDelete?: () => void;
}

function CatalogCard({
  name,
  catBadge,
  isCustom,
  isEdited,
  kcalPer100,
  lineMain,
  c,
  p,
  f,
  saltText,
  sugarText,
  accentColor,
  onOpen,
  onEdit,
  onDelete,
}: CatalogCardProps) {
  const timerRef = useRef<number | null>(null);
  const longFiredRef = useRef(false);
  const startYRef = useRef(0);
  const [pressing, setPressing] = useState(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPressing(false);
  };

  return (
    <div
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        startYRef.current = e.clientY;
        longFiredRef.current = false;
        setPressing(true);
        timerRef.current = window.setTimeout(() => {
          longFiredRef.current = true;
          setPressing(false);
          timerRef.current = null;
          onEdit();
        }, 420);
      }}
      onPointerMove={(e) => {
        if (Math.abs(e.clientY - startYRef.current) > 10) clearTimer();
      }}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onPointerLeave={clearTimer}
      onClick={() => {
        if (longFiredRef.current) {
          longFiredRef.current = false;
          return;
        }
        onOpen();
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        backgroundColor: pressing ? '#DBEAFE' : 'transparent',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className="cursor-pointer rounded-md px-1 py-1 select-none transition-colors"
      title="点按载入配方 · 长按编辑配方材料"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold text-[#0F172A]">{name}</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white"
              style={{ backgroundColor: accentColor }}
            >
              {catBadge}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span
            className="rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white"
            style={{ backgroundColor: accentColor }}
          >
            {fmtInt(kcalPer100)}<span className="ml-0.5 text-[9px] font-medium opacity-85">kcal</span>
          </span>
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="rounded-lg p-1 text-[#475569] hover:bg-[#fde8e3] hover:text-[#DC2626] cursor-pointer"
              title="删除自建配方"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Metrics row: Main weight · C/P/F · Salt · Sugar */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[8.5px] text-[#0F172A] tabular-nums">
        <span className="font-semibold text-[#475569]">{lineMain}</span>
        <span>
          <span className="font-semibold text-[#A855F7]">碳 {fmt01(c)}</span>
          <span className="mx-1 text-[#E2E8F0]">·</span>
          <span className="font-semibold text-[#A16207]">蛋 {fmt01(p)}</span>
          <span className="mx-1 text-[#E2E8F0]">·</span>
          <span className="font-semibold text-[#C2410C]">脂 {fmt01(f)}</span>
        </span>
        <span className="font-semibold text-[#8A6FB0]">{saltText}</span>
        <span className="font-semibold text-[#2563EB]">{sugarText}</span>
      </div>
    </div>
  );
}

// ======================== MAIN APP ========================

export default function App() {
  const savedInit = useMemo(() => loadSaved(), []);
  const [mode, setMode] = useState<AppMode>(() => readDefaultMode());
  const [tab, setTab] = useState<AppTab>(() => readDefaultTab());
  const [defaultTab, setDefaultTab] = useState<string>(() => readDefaultEntry().id);
  // 二级导航：配方页内「配方 / 热量」分段；「我的」页内「菜单 / 食材库」页栈
  const [recipeSub, setRecipeSub] = useState<RecipeSub>('recipe');
  const [meSub, setMeSub] = useState<'menu' | 'pantry'>('menu');
  // 食材库子分类：中餐食材 / 烘焙原料 / 成品熟重（原「成品熟重库」并入这里）
  const [pantrySub, setPantrySub] = useState<'cn' | 'toast' | 'dish'>('cn');

  // 离开「我的」时把页栈收回菜单层，滑动切页也不会停在食材库
  useEffect(() => {
    if (tab !== 'me' && meSub !== 'menu') setMeSub('menu');
  }, [tab, meSub]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [hud, setHud] = useState<SlideHud | null>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [cnUndoStack, setCnUndoStack] = useState<CnUndoSnap[]>([]);
  const [intakeUndoStack, setIntakeUndoStack] = useState<IntakeUndoSnap[]>([]);
  const [showFloatingUndo, setShowFloatingUndo] = useState<boolean>(false);
  const undoHideTimerRef = useRef<number | null>(null);
  const undoPressTimerRef = useRef<number | null>(null);
  const revealFloatingUndo = useCallback((holdMs: number = 3500) => {
    setShowFloatingUndo(true);
    if (undoHideTimerRef.current !== null) {
      window.clearTimeout(undoHideTimerRef.current);
    }
    undoHideTimerRef.current = window.setTimeout(() => {
      setShowFloatingUndo(false);
      undoHideTimerRef.current = null;
    }, holdMs);
  }, []);
  const hideFloatingUndo = useCallback(() => {
    if (undoHideTimerRef.current !== null) {
      window.clearTimeout(undoHideTimerRef.current);
      undoHideTimerRef.current = null;
    }
    if (undoPressTimerRef.current !== null) {
      window.clearTimeout(undoPressTimerRef.current);
      undoPressTimerRef.current = null;
    }
    setShowFloatingUndo(false);
  }, []);

  // ---- 身体页内三段（概览 / 记录 / 规划）：点按切换，已取消左右滑动切段 ----
  const [bodySub, setBodySub] = useState<BodySub>('overview');
  // 「建议摄入区间」落点口径：每日（逐天） / 周均（按自然周聚合）—— 选完即存，重进沿用
  const [bandMode, setBandMode] = useState<'day' | 'week'>(() => (readBodyViewPrefs().bandMode === 'week' ? 'week' : 'day'));
  // 放纵日周期：锚点之后第 N 天可安排下一顿（7 / 14 / 30 天，独立于图表区间胶囊）—— 同「建议摄入区间」的日期切换，选完即存
  const [cheatCycle, setCheatCycle] = useState<7 | 14 | 30>(() => {
    const v = readBodyViewPrefs().cheatCycle;
    return v === 14 || v === 30 ? v : 7;
  });
  // 身体参数改成整页打开（同「配方页齿轮 → 我的」的逻辑），左右滑动 / 左边缘滑返回
  const [bodyParamPage, setBodyParamPage] = useState(false);
  const bodyParamPageRef = useRef(false);
  bodyParamPageRef.current = bodyParamPage;

  // ---- 边缘滑动返回：从左边缘向内滑 = 回上一层（子页 → 概览，其他页 → 配方首页） ----
  const goBackRef = useRef<() => void>(() => {});
  goBackRef.current = () => {
    // 摄入页「记进这一餐」里再开的选料整页：先关它，退回上一页
    if (pickTabRef.current) {
      setPickTab(null);
      setIngPickQuery('');
      return;
    }
    // 摄入页「给这一餐加一样」整页：先关这一页
    if (intakeAddMealRef.current) {
      setIntakeAddMeal(null);
      setPickMeal(null);
      setPickTab(null);
      return;
    }
    // 身体参数整页：先关这一页（同「我的」那种子页返回）
    if (tab === 'body' && bodyParamPageRef.current) {
      setBodyParamPage(false);
      setBodyParamDraft(null);
      return;
    }
    // 目录编辑页 / 食材库创建页整页：先关这一页
    if (editingCatalogCnRef.current) {
      setEditingCatalogCn(null);
      setCatAddKey('');
      return;
    }
    if (editingCatalogToastRef.current) {
      setEditingCatalogToast(null);
      setCatAddKey('');
      return;
    }
    if (createIngRef.current) {
      setCreateIngTarget(null);
      return;
    }
    // 成品熟重（手动添加 / 编辑营养）整页
    if (dishDraftRef.current) {
      setDishDraft(null);
      setTab('pantry');
      setPantrySub('dish');
      return;
    }
    if (tab === 'body' && bodySub !== 'overview') {
      setBodySub('overview');
      window.scrollTo({ top: 0 });
      return;
    }
    if (tab === 'recipe' && recipeSub !== 'recipe') {
      setRecipeSub('recipe');
      window.scrollTo({ top: 0 });
      return;
    }
    if (tab === 'me' && meSub !== 'menu') {
      setMeSub('menu');
      window.scrollTo({ top: 0 });
      return;
    }
    if (tab !== 'recipe') {
      setTab('recipe');
      setRecipeSub('recipe');
      window.scrollTo({ top: 0 });
      return;
    }
    showToast('已经在配方首页了');
  };

  // ---- 安卓系统返回键 / 系统边缘返回手势：垫一层 history「守卫项」，系统返回才落回应用内，而不是直接退到桌面 ----
  // 不在配方首页时垫一个 { rmGuard:true } 的守卫项；系统返回吃掉守卫项 → popstate → 执行应用内返回；
  // 守卫被吃掉后回到首页，再按返回就不再有守卫项，交给系统退出 App。
  const atRootRef = useRef(true);
  atRootRef.current = tab === 'recipe' && recipeSub === 'recipe';

  useEffect(() => {
    if (atRootRef.current) return;
    const st = window.history.state as { rmGuard?: boolean } | null;
    if (st && st.rmGuard) return;
    try {
      window.history.pushState({ rmGuard: true }, '');
    } catch {
      /* 个别 WebView 拒绝 pushState 时静默忽略，其它返回方式不受影响 */
    }
  }, [tab, recipeSub, bodySub, meSub]);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const st = e.state as { rmGuard?: boolean } | null;
      // 落在守卫项上（浏览器的前进/后退按钮），不当作系统返回
      if (st && st.rmGuard) return;
      // 已经在首页：这次返回就是退出 App，交给系统处理
      if (atRootRef.current) return;
      goBackRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // ---- 安卓原生返回：把应用内返回逻辑挂到模块级 window 钩子（钩子本身在模块顶部注册） ----
  rmBackBridge.handle = () => {
    if (!atRootRef.current) {
      goBackRef.current();
      return;
    }
    const bridge = (window as unknown as { AndroidSystemBars?: { exitApp?: () => void } }).AndroidSystemBars;
    if (bridge && typeof bridge.exitApp === 'function') {
      bridge.exitApp();
      return;
    }
    // 兜底：浏览器里就是回到上一页
    window.history.back();
  };

  // ---- 底部导航左右滑动已取消；手势只在身体页内切换概览/记录/规划，摄入页横滑切换日期 ----
  const mainRef = useRef<HTMLElement | null>(null);
  // 分页回弹用 rAF 自己驱动（不用 CSS transition：预览/WebView 里 transition 会卡在起始帧，位移不复位）
  const swipeRafRef = useRef<number | null>(null);
  const tabRef = useRef<AppTab>(tab);
  tabRef.current = tab;
  // 摄入页横滑切日期需要读到最新日期
  const intakeDateRef = useRef<string>(localDateKey());
  // 身体页横滑切「概览 / 规划」要在手势回调里读到最新子页

  const applySwipeShift = (
    px: number,
    animate: boolean | number,
    opts?: { easing?: string },
  ) => {
    const el = mainRef.current;
    if (!el) return;
    if (swipeRafRef.current !== null) {
      window.clearTimeout(swipeRafRef.current);
      swipeRafRef.current = null;
    }
    el.style.transition = 'none';
    // 最原始分页回弹：跟手阶段直接写 transform；松手后用定时器逐帧跑弹簧曲线归位
    // （不用 CSS transition / rAF：预览与部分 WebView 里帧可能被暂停，位移会卡在起始帧不复位）
    const ms = typeof animate === 'number' ? animate : animate ? 300 : 0;
    if (!ms) {
      el.style.transform = px === 0 ? '' : `translate3d(${px}px,0,0)`;
      return;
    }
    const readX = () => {
      const m = window.getComputedStyle(el).transform;
      const hit = m && m !== 'none' ? m.match(/matrix\(([^)]+)\)/) : null;
      if (!hit) return 0;
      const v = hit[1].split(',').map((n) => parseFloat(n));
      return v.length === 6 && Number.isFinite(v[4]) ? v[4] : 0;
    };
    const from = readX();
    const to = px;
    if (Math.abs(from - to) < 0.5) {
      el.style.transform = to === 0 ? '' : `translate3d(${to}px,0,0)`;
      return;
    }
    const start = performance.now();
    // 轻微过冲的弹簧（对应原 cubic-bezier(0.34,1.45,0.64,1) 的手感）
    const ease = (t: number) => {
      const c1 = 1.45;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    };
    const step = () => {
      const p = Math.min(1, (performance.now() - start) / ms);
      const v = from + (to - from) * ease(p);
      el.style.transform = p >= 1 ? (to === 0 ? '' : `translate3d(${to}px,0,0)`) : `translate3d(${v}px,0,0)`;
      if (p < 1) {
        swipeRafRef.current = window.setTimeout(step, 16);
      } else {
        swipeRafRef.current = null;
        el.style.transition = '';
      }
    };
    swipeRafRef.current = window.setTimeout(step, 16);
  };

  const isSwipeBlocked = (start: HTMLElement | null) => {
    let node: HTMLElement | null = start;
    while (node && node !== document.body) {
      if (node.dataset && node.dataset.noSwipe === '1') return true;
      // 滑块（range）拖动本身就是横滑，不能被识别成切页/切日期/返回手势
      if (node.tagName === 'INPUT' && (node as HTMLInputElement).type === 'range') return true;
      const st = window.getComputedStyle(node);
      if (
        (st.overflowX === 'auto' || st.overflowX === 'scroll') &&
        node.scrollWidth > node.clientWidth + 4
      ) {
        return true;
      }
      node = node.parentElement;
    }
    return false;
  };

  useEffect(() => {
    const home = mainRef.current;
    if (!home) return;
    const el: Document = document;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let live = false;
    let decided = false;
    let fromTouch = false;
    let edgeBack = false;
    let intakeSwipe = false;
    let subPageSwipe = false;
    // 身体页「概览 / 规划」之间横滑切页
    // 摄入页切日期的过渡动画进行中：屏蔽新手势，避免动画被二次拖动打断
    let intakeAnim = false;

    const resetSwipe = () => {
      live = false;
      decided = false;
      lastDx = 0;
      edgeBack = false;
      intakeSwipe = false;
      subPageSwipe = false;
    };

    const beginSwipe = (x: number, y: number, target: EventTarget | null, touch: boolean) => {
      const node = target as HTMLElement | null;
      if (intakeAnim) {
        resetSwipe();
        return;
      }
      // 整页子页（身体参数 / 目录编辑 / 食材库创建 / 成品熟重）挂在 main 外面，也要能起手
      const subPageOpen = Boolean(
        bodyParamPageRef.current ||
          editingCatalogCnRef.current ||
          editingCatalogToastRef.current ||
          createIngRef.current ||
          dishDraftRef.current ||
          intakeAddMealRef.current ||
          pickTabRef.current,
      );
      if (!node || (!home.contains(node) && !subPageOpen)) {
        resetSwipe();
        return;
      }
      const blocked = isSwipeBlocked(node);
      // 屏幕左边缘（含屏幕外起手）向内滑 = 返回上一层，任意页面可用，优先于页内横滑
      const isEdge = !blocked && x <= 24;
      // 整页子页：任意方向滑一下就返回
      const isSubPage = !blocked && !isEdge && subPageOpen;
      const isIntake = !blocked && !isEdge && !isSubPage && tabRef.current === 'intake';
      // 身体页不再左右滑动切页（概览已含规划内容，详细表格靠点「当前体重」进入）
      // 只剩：边缘返回 / 整页子页返回 / 摄入页切日期
      if (!isEdge && !isSubPage && !isIntake) {
        resetSwipe();
        return;
      }
      startX = x;
      startY = y;
      lastDx = 0;
      live = true;
      decided = false;
      fromTouch = touch;
      edgeBack = isEdge;
      intakeSwipe = isIntake;
      subPageSwipe = isSubPage;
      applySwipeShift(0, false);
    };

    const moveSwipe = (x: number, y: number, ev?: Event) => {
      if (!live) return;
      if (SLIDE_GATE.active) {
        resetSwipe();
        applySwipeShift(0, false);
        return;
      }
      const dx = x - startX;
      const dy = y - startY;
      if (!decided) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) >= Math.abs(dx)) {
          resetSwipe();
          applySwipeShift(0, false);
          return;
        }
        decided = true;
      }
      if (fromTouch && ev && ev.cancelable) ev.preventDefault();
      if (edgeBack) {
        if (dx <= 0) {
          lastDx = 0;
          applySwipeShift(0, false);
          return;
        }
        lastDx = dx;
        applySwipeShift(Math.min(dx * 0.55, 120), false);
        return;
      }
      if (intakeSwipe) {
        lastDx = dx;
        // 摄入页切日期：手指近似 1:1 跟手（收 0.9），位移封顶到 42% 屏宽，不再用 0.3 的粘滞系数
        const w = mainRef.current ? mainRef.current.clientWidth : window.innerWidth;
        const cap = w * 0.42;
        const shift = Math.max(-cap, Math.min(cap, dx * 0.9));
        applySwipeShift(shift, false);
        return;
      }
      if (subPageSwipe) {
        lastDx = dx;
        applySwipeShift(dx * 0.3, false);
        return;
      }
      // 身体页其它情况不再跟随横滑位移
      lastDx = dx;
    };

    const endSwipe = () => {
      const wasLive = live;
      const wasEdge = edgeBack;
      const wasIntake = intakeSwipe;
      const wasSubPage = subPageSwipe;
      const dx = wasLive ? lastDx : 0;
      resetSwipe();
      if (!wasLive) {
        // 切日期动画进行中抬手（轻点 / 被 intakeAnim 拦下的起手）：不要动 transform，否则会把滑出动画打断成回弹
        if (!intakeAnim) applySwipeShift(0, true);
        return;
      }
      if (wasEdge) {
        applySwipeShift(0, true);
        if (dx >= 56) {
          blockClickUntil = performance.now() + 400;
          goBackRef.current();
        }
        return;
      }
      // 整页子页：左右随便哪个方向滑一下都返回上一层
      if (wasSubPage) {
        if (Math.abs(dx) >= 44) {
          blockClickUntil = performance.now() + 400;
          if (bodyParamPageRef.current) {
            setBodyParamPage(false);
            setBodyParamDraft(null);
          }
          if (editingCatalogCnRef.current) setEditingCatalogCn(null);
          if (editingCatalogToastRef.current) setEditingCatalogToast(null);
          if (createIngRef.current) setCreateIngTarget(null);
          if (dishDraftRef.current) {
            setDishDraft(null);
            setTab('pantry');
            setPantrySub('dish');
          }
          setCatAddKey('');
          applySwipeShift((dx < 0 ? -1 : 1) * 44, false);
          window.setTimeout(() => applySwipeShift(0, true), 0);
        } else {
          applySwipeShift(0, true);
        }
        return;
      }
      // 摄入页：左滑看后一天，右滑看前一天（最原始分页：松手就地换日，整页从当前位置弹性弹回）
      if (wasIntake) {
        if (Math.abs(dx) >= 44) {
          blockClickUntil = performance.now() + 400;
          const delta = dx < 0 ? 1 : -1;
          // 与顶部「›」按钮同一口径：未来最多 5 天，超出直接回弹不换日
          if (delta === 1 && intakeDateRef.current >= shiftDateKey(localDateKey(), 5)) {
            applySwipeShift(0, true);
            return;
          }
          intakeAnim = true;
          // 就地换内容（位移保持在手指位置），随后整页弹性弹回原位
          setIntakeDate((prev) => shiftDateKey(prev, delta));
          window.scrollTo({ top: 0 });
          window.setTimeout(() => applySwipeShift(0, true), 0);
          window.setTimeout(() => {
            intakeAnim = false;
          }, 300);
        } else {
          // 未过阈值：直接弹回原位
          applySwipeShift(0, true);
        }
        return;
      }
      // 身体参数整页：左右随便哪个方向滑一下都返回概览页
      if (bodyParamPageRef.current) {
        if (Math.abs(dx) >= 44) {
          blockClickUntil = performance.now() + 400;
          setBodyParamPage(false);
          setBodyParamDraft(null);
          applySwipeShift((dx < 0 ? -1 : 1) * 44, false);
          window.setTimeout(() => applySwipeShift(0, true), 0);
        } else {
          applySwipeShift(0, true);
        }
        return;
      }
      applySwipeShift(0, true);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        resetSwipe();
        return;
      }
      beginSwipe(e.touches[0].clientX, e.touches[0].clientY, e.target, true);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        resetSwipe();
        return;
      }
      moveSwipe(e.touches[0].clientX, e.touches[0].clientY, e);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      beginSwipe(e.clientX, e.clientY, e.target, false);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      moveSwipe(e.clientX, e.clientY);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      endSwipe();
    };
    // 切页成功后短暂吞掉随之而来的 click，避免滑动被当成点按
    let blockClickUntil = 0;
    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < blockClickUntil) {
        blockClickUntil = 0;
        e.stopPropagation();
        e.preventDefault();
      }
    };

    // 挂在 document 捕获阶段：避免行内/卡片 stopPropagation 把起手事件吞掉
    el.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    el.addEventListener('touchend', endSwipe, { capture: true });
    el.addEventListener('touchcancel', endSwipe, { capture: true });
    el.addEventListener('pointerdown', onPointerDown, { capture: true });
    el.addEventListener('pointermove', onPointerMove, { capture: true });
    el.addEventListener('pointerup', onPointerUp, { capture: true });
    el.addEventListener('pointercancel', onPointerUp, { capture: true });
    el.addEventListener('click', onClickCapture, { capture: true });
    return () => {
      el.removeEventListener('touchstart', onTouchStart, { capture: true });
      el.removeEventListener('touchmove', onTouchMove, { capture: true });
      el.removeEventListener('touchend', endSwipe, { capture: true });
      el.removeEventListener('touchcancel', endSwipe, { capture: true });
      el.removeEventListener('pointerdown', onPointerDown, { capture: true });
      el.removeEventListener('pointermove', onPointerMove, { capture: true });
      el.removeEventListener('pointerup', onPointerUp, { capture: true });
      el.removeEventListener('pointercancel', onPointerUp, { capture: true });
      el.removeEventListener('click', onClickCapture, { capture: true });
    };
  }, []);

  // 摄入页往下滑之后，顶部浮出一条实时碳蛋脂（热量 + 碳/蛋/脂，超目标标红）
  const [intakeFloat, setIntakeFloat] = useState(false);
  useEffect(() => {
    if (tab !== 'intake') {
      setIntakeFloat(false);
      return;
    }
    const onScroll = () => setIntakeFloat(window.scrollY > 120);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [tab]);
  useEffect(() => {
    return () => {
      if (undoHideTimerRef.current !== null) {
        window.clearTimeout(undoHideTimerRef.current);
      }
    };
  }, []);
  const cnDragBaseRef = useRef<{
    items: CnRecipeItem[];
    cookedW: number;
    idx: number;
    startG: number;
  } | null>(null);
  const [toastUndoStack, setToastUndoStack] = useState<ToastUndoSnap[]>([]);
  const toastDragBaseRef = useRef<{
    items: ToastRecipeItem[];
    prefs: ToastPref[];
    mainFlourG: number;
    bakedW: number;
    targetKey: string;
    startG: number;
  } | null>(null);
  const recipeTabTimerRef = useRef<number | null>(null);
  const recipeTabLongFiredRef = useRef(false);
  const bodyTabTimerRef = useRef<number | null>(null);
  const bodyTabLongFiredRef = useRef(false);

  // Saved recipes & ingredient nutrition overrides
  const [cnCustom, setCnCustom] = useState<CnRecipe[]>(savedInit.cnCustom);
  const [toastCustom, setToastCustom] = useState<ToastRecipe[]>(savedInit.toastCustom);
  const [cnOverrides, setCnOverrides] = useState<Record<string, IngOverride>>(savedInit.cnOverrides);
  const [cnPresetEdits, setCnPresetEdits] = useState<Record<string, CnRecipe>>(savedInit.cnPresetEdits);
  const [toastPresetEdits, setToastPresetEdits] = useState<Record<string, ToastRecipe>>(savedInit.toastPresetEdits);
  const [toastOverrides, setToastOverrides] = useState<Record<string, IngOverride>>(savedInit.toastOverrides);
  // 自定义创建的中餐食材 / 烘焙原料（食材库「创建食材」录入，持久化并随备份导出）
  const [cnLibCustom, setCnLibCustom] = useState<CnIng[]>(savedInit.cnLibCustom || []);
  const [toastLibCustom, setToastLibCustom] = useState<ToastIng[]>(savedInit.toastLibCustom || []);
  // 每日摄入记录（第 1 步：日期切换 + 手动记一笔 + 目标与进度）
  const [intakeLog, setIntakeLog] = useState<IntakeEntry[]>(savedInit.intakeLog || []);
  const [intakeGoal, setIntakeGoal] = useState<IntakeGoal>(savedInit.intakeGoal || { ...EMPTY_INTAKE_GOAL });

  const [bodyProfile, setBodyProfile] = useState<BodyProfile>(savedInit.bodyProfile || { ...EMPTY_BODY_PROFILE });
  const [intakeDate, setIntakeDate] = useState<string>(() => localDateKey());
  intakeDateRef.current = intakeDate;


  // 成品熟重库（配方页「存成品」写入，摄入页「从成品」选用）
  const [dishes, setDishes] = useState<DishItem[]>(savedInit.dishes || []);
  // 成品库手动添加 / 编辑整页
  const [dishDraft, setDishDraft] = useState<DishDraft | null>(null);
  const dishDraftRef = useRef<boolean>(false);
  dishDraftRef.current = Boolean(dishDraft);
  const [bodyRecords, setBodyRecords] = useState<BodyRecord[]>(savedInit.bodyRecords || []);
  const [bodyParams, setBodyParams] = useState<BodyParams>(savedInit.bodyParams || { ...BODY_DEFAULT_PARAMS });
  // 身体数据是否随云端同步（默认开；关掉后本机数据不变，只是不上传/不被远端覆盖）
  const [bodySyncOn, setBodySyncOn] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('rm_body_sync');
      return raw === null ? true : raw === '1';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('rm_body_sync', bodySyncOn ? '1' : '0');
    } catch {}
  }, [bodySyncOn]);
  const [bodyRecDraft, setBodyRecDraft] = useState<BodyDraft | null>(null);
  // 最近一次更新的体重（按日期取最新一条有体重的记录），新记录默认带出来
  const latestBodyWeight = (() => {
    for (let i = bodyRecords.length - 1; i >= 0; i -= 1) {
      const w = bodyRecords[i].weight;
      if (w !== null && w !== undefined) return String(w);
    }
    return bodyProfile.weight > 0 ? String(bodyProfile.weight) : '';
  })();
  const newBodyDraft = (date: string): BodyDraft => emptyBodyDraft(date, latestBodyWeight);
  const [bodyParamDraft, setBodyParamDraft] = useState<BodyParams | null>(null);
  // 记录页工具条：周次筛选 / 排序 / 只看有测量 / 只看未录摄入 / 显示列
  const [bodyRecWeek, setBodyRecWeek] = useState<number | 'all'>('all');
  // 周次筛选收成「周次」下拉：全部 / W1 / W2… 都进它的子菜单
  const [bodyRecWeekOpen, setBodyRecWeekOpen] = useState(false);
  const [bodyRecSort, setBodyRecSort] = useState<'desc' | 'asc'>('desc');
  const [bodyRecOnlyMeasured, setBodyRecOnlyMeasured] = useState(false);
  const [bodyRecOnlyMissing, setBodyRecOnlyMissing] = useState(false);
  const [bodyRecInit] = useState<BodyRecColsPref>(loadBodyRecColsPref);
  const [bodyRecCols, setBodyRecCols] = useState<BodyRecCols>(bodyRecInit.cur);
  const bodyRecPresetRef = useRef<BodyRecPreset | null>(bodyRecInit.preset);
  const bodyRecMemRef = useRef<Partial<Record<BodyRecPreset, BodyRecCols>>>(bodyRecInit.mem);
  // 选过就记住：下次打开还是上一次那一套（每个预设被手改之后的样子也各自记住）
  const persistBodyRecCols = (cols: BodyRecCols) => {
    try {
      localStorage.setItem(
        BODY_REC_COLS_KEY,
        JSON.stringify({ cur: cols, preset: bodyRecPresetRef.current, mem: bodyRecMemRef.current })
      );
    } catch {
      /* 存储写满时忽略 */
    }
  };
  const changeBodyRecCols = (next: BodyRecCols) => {
    const p = bodyRecPresetRef.current;
    if (p) bodyRecMemRef.current = { ...bodyRecMemRef.current, [p]: { ...next } };
    persistBodyRecCols(next);
    setBodyRecCols(next);
  };
  const applyBodyRecPreset = (p: BodyRecPreset) => {
    const mem = bodyRecMemRef.current[p];
    const next = mem ? { ...mem } : { ...BODY_REC_PRESET_COLS[p] };
    bodyRecPresetRef.current = p;
    bodyRecMemRef.current = { ...bodyRecMemRef.current, [p]: { ...next } };
    persistBodyRecCols(next);
    setBodyRecCols(next);
  };
  const [bodyRecColsOpen, setBodyRecColsOpen] = useState(false);
  // 概览页：图表时间区间 / 能量图模式（体重图固定双线：7 日均主曲线 + 实际体重虚线）
  // 时间区间胶囊点一下就落盘，重进沿用上次选的（默认 30 天）
  const [bodyChartRange, setBodyChartRange] = useState<BodyChartRange>(() => readBodyViewPrefs().chartRange ?? '30');
  // 概览底部四格围度（腰/胸/手臂/腿）默认折叠，点了才展开
  const [bodyCircOpen, setBodyCircOpen] = useState(false);
  // 图表全屏大视图：null = 关闭；weight/bf/circ = 当前看的页签（点哪张卡进来就默认哪一页）
  const [chartFull, setChartFull] = useState<null | 'weight' | 'bf' | 'circ'>(null);
  // 图上全屏页的横竖屏：优先真正让系统转屏（Capacitor 原生插件 → Screen Orientation API），
  // 只有系统给不了方向锁时，才退化成整页 CSS 旋转 90° 的横版长图
  const [chartLandscape, setChartLandscape] = useState(false);
  const [viewportWide, setViewportWide] = useState(() => typeof window !== 'undefined' && window.innerWidth > window.innerHeight);
  useEffect(() => {
    const syncWide = () => setViewportWide(window.innerWidth > window.innerHeight);
    window.addEventListener('resize', syncWide);
    window.addEventListener('orientationchange', syncWide);
    return () => {
      window.removeEventListener('resize', syncWide);
      window.removeEventListener('orientationchange', syncWide);
    };
  }, []);
  // 状态栏高度（CSS px）：Android WebView 里 env(safe-area-inset-top) 经常是 0，
  // 所以优先问原生桥拿状态栏高度，拿不到再退回 env() 探针，都没有才按 0 处理
  const [uiTopInset, setUiTopInset] = useState(0);
  useEffect(() => {
    const read = () => {
      let v = 0;
      try {
        const bridge = (window as any).AndroidSystemBars;
        const n = bridge && typeof bridge.getTopInset === 'function' ? bridge.getTopInset() : 0;
        if (typeof n === 'number' && n > 0) v = n;
      } catch {
        /* 没有原生桥就往下走 env() 探针 */
      }
      if (!v) {
        try {
          const probe = document.createElement('div');
          probe.style.cssText =
            'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px)';
          document.body.appendChild(probe);
          v = parseFloat(getComputedStyle(probe).paddingTop) || 0;
          document.body.removeChild(probe);
        } catch {
          v = 0;
        }
      }
      // 装着 App、又拿不到真值：给个保守值，别让标题压在状态栏底下
      if (!v && (window as any).Capacitor?.isNativePlatform?.()) v = 24;
      setUiTopInset(Math.round(v));
    };
    read();
    window.addEventListener('resize', read);
    window.addEventListener('orientationchange', read);
    return () => {
      window.removeEventListener('resize', read);
      window.removeEventListener('orientationchange', read);
    };
  }, []);
  // 图表手势：双指缩放任一段时间窗口；长按后拖出要观测的区间（松手即放大到该区间）
  // 两种窗口都落盘：重进全屏图 / 回到概览卡片，还是上次那个日期段
  const [bodyChartSpan, setBodyChartSpan] = useState<number | null>(() => readBodyViewPrefs().chartSpan ?? null);
  const [bodyChartBrush, setBodyChartBrush] = useState<{ from: string; to: string } | null>(() => readBodyViewPrefs().chartBrush ?? null);
  const [brushRect, setBrushRect] = useState<null | { f0: number; f1: number }>(null);
  const chartGestureRef = useRef<{ pointers: Record<number, number>; mode: 'none' | 'brush' | 'pinch'; timer: number | null; x0: number; f0: number; f1: number; pinchDist: number; pinchBase: number }>({
    pointers: {},
    mode: 'none',
    timer: null,
    x0: 0,
    f0: 0,
    f1: 0,
    pinchDist: 0,
    pinchBase: 0,
  });
  // 全屏图表当前窗口的文字说明（供标题行复用，不依赖数据区）
  const chartRangeLabel = bodyChartBrush
    ? `${bodyChartBrush.from.slice(5)} ~ ${bodyChartBrush.to.slice(5)}`
    : bodyChartSpan
      ? `近 ${bodyChartSpan} 天`
      : bodyChartRange === 'all'
        ? '全部'
        : `近 ${bodyChartRange} 天`;
  // 预设区间按钮的高亮：手势缩放/框选生效后不再假装预设还亮着（缩放后正好等于某个预设时仍高亮该预设）
  const chartActivePreset = bodyChartBrush ? '' : String(bodyChartSpan ?? bodyChartRange);
  // 系统真转成横屏了就不再 CSS 旋转；系统没转成才用 CSS 兜底
  const cssLandscape = chartLandscape && !viewportWide;
  // 图表高度不再写死：整页交给 flex 分配（标题/区间/图例/页签固定，图表吃掉剩余高度）
    // 真正让系统转屏：Capacitor 原生屏幕方向插件优先，退回浏览器 Screen Orientation API（须先进全屏）
  const applyChartOrientation = (next: boolean) => {
    setChartLandscape(next);
    try {
      const cap = (window as any).Capacitor;
      const nativeSO = cap?.Plugins?.ScreenOrientation;
      if (nativeSO && typeof nativeSO.lock === 'function') {
        if (next) {
          void nativeSO.lock({ orientation: 'landscape' });
        } else {
          // 退出时先强制回竖屏，再把方向控制交回系统偏好，避免设备还横握着就停在横屏
          const back = nativeSO.lock({ orientation: 'portrait' });
          if (back && typeof back.then === 'function') {
            void back.then(() => setTimeout(() => { void nativeSO.unlock(); }, 400)).catch(() => { void nativeSO.unlock(); });
          } else {
            void nativeSO.unlock();
          }
        }
        return;
      }
    } catch {
      /* 没有原生插件，继续试浏览器 API */
    }
    try {
      const so = (screen as any).orientation;
      if (so && typeof so.lock === 'function') {
        if (next) {
          const el = document.documentElement as any;
          const req = el.requestFullscreen || el.webkitRequestFullscreen;
          const d0 = document as any;
          const enteredFullscreen = !d0.fullscreenElement;
          Promise.resolve(req ? req.call(el) : null)
            .then(() => so.lock('landscape'))
            .catch(() => {
              /* 锁不住方向就交给 cssLandscape 兜底；进过全屏的要退出来，别留下黑屏全屏态 */
              if (enteredFullscreen && d0.fullscreenElement && typeof d0.exitFullscreen === 'function') {
                try {
                  void Promise.resolve(d0.exitFullscreen()).catch(() => undefined);
                } catch {
                  /* ignore */
                }
              }
            });
        } else {
          try {
            so.unlock();
          } catch {
            /* ignore */
          }
          const d = document as any;
          if (d.fullscreenElement && typeof d.exitFullscreen === 'function') {
            try {
              void Promise.resolve(d.exitFullscreen()).catch(() => undefined);
            } catch {
              /* ignore */
            }
          }
        }
      }
    } catch {
      /* 环境不支持方向锁，直接用 CSS 兜底 */
    }
  };
  // 体脂（体脂率/去脂体重）与围度（腰/胸/大腿/手臂）各自曲线的显示开关：同一张图里逐条开/关
  const [bfShow, setBfShow] = useState<{ bodyFat: boolean; leanMass: boolean }>({ bodyFat: true, leanMass: true });
  // 体脂图主线选择（像体重卡一样）：实际体脂 / 体脂 14 日均；去脂体重：实际 / 30 日均
  const [bfMain, setBfMain] = useState<'actual' | 'avg'>('avg');
  const [leanMain, setLeanMain] = useState<'actual' | 'avg'>('avg');
  const [circShow, setCircShow] = useState<{ waist: boolean; chest: boolean; thigh: boolean; arm: boolean }>({ waist: true, chest: true, thigh: true, arm: true });
  // 围度四条曲线各自的主线选择：avg = 14 日均为主（默认），actual = 实测为主
  const [circMain, setCircMain] = useState<{ waist: 'avg' | 'actual'; chest: 'avg' | 'actual'; thigh: 'avg' | 'actual'; arm: 'avg' | 'actual' }>({
    waist: 'avg',
    chest: 'avg',
    thigh: 'avg',
    arm: 'avg',
  });
  const [bodyEnergyMode, setBodyEnergyMode] = useState<'deficit' | 'intake'>('deficit');
  // 体重趋势图主线：ma7 = 7 日均为主（默认），actual = 实际体重为主；副线一律灰虚线
  const [bodyWeightMain, setBodyWeightMain] = useState<'ma7' | 'actual'>('ma7');
  // 概览：起始基准日编辑态
  const [bodyBaseEdit, setBodyBaseEdit] = useState(false);
  // 规划页 · 目标模拟器（只做推演，不写回参数/目标；滑块值自动保存，退出重进沿用）
  const [simTargetBf, setSimTargetBf] = useState<number>(() =>
    clampSim(readSimPrefs().targetBf, 7, 22, 10, 0.5),
  );
  const [simWeeklyRate, setSimWeeklyRate] = useState<number>(() => clampSim(readSimPrefs().weeklyRate, 0.4, 1.9, 0.9, 0.01));
  const [simBulkGainKg, setSimBulkGainKg] = useState<number>(() => clampSim(readSimPrefs().bulkGainKg, 1, 8, 3));
  const [simBulkWeeklyRate, setSimBulkWeeklyRate] = useState<number>(() => clampSim(readSimPrefs().bulkWeeklyRate, 0.1, 1, 0.3));
  // 目标模拟器默认折叠（只留标题行，点标题展开），不进存储、每次进页面都是收起
  const [simOpen, setSimOpen] = useState(false);
  // 模拟器滑块值随拖随存：任何一次改动立刻落盘（隐私模式写失败则静默忽略）
  useEffect(() => {
    try {
      localStorage.setItem(
        SIM_PREFS_KEY,
        JSON.stringify({
          targetBf: simTargetBf,
          weeklyRate: simWeeklyRate,
          bulkGainKg: simBulkGainKg,
          bulkWeeklyRate: simBulkWeeklyRate,
        }),
      );
    } catch {
      /* ignore */
    }
  }, [simTargetBf, simWeeklyRate, simBulkGainKg, simBulkWeeklyRate]);
  // 身体页三颗「日期/口径」切换（区间条周期、每日-周均、图表时间区间）：点一下立刻落盘，默认值就是上次的选择
  // 曲线窗口（双指跨度 / 框选区间）同样自动保存，退出图表也不用再点保存
  useEffect(() => {
    try {
      localStorage.setItem(
        BODY_VIEW_PREFS_KEY,
        JSON.stringify({
          chartRange: bodyChartRange,
          cheatCycle,
          bandMode,
          chartSpan: bodyChartSpan,
          chartBrush: bodyChartBrush,
        }),
      );
    } catch {
      /* ignore */
    }
  }, [bodyChartRange, cheatCycle, bandMode, bodyChartSpan, bodyChartBrush]);
  const bodyData = useMemo(() => bodyCompute(bodyRecords, bodyParams), [bodyRecords, bodyParams]);


  // 记录面板落到哪一天：跟随摄入页当前日期（周四的卡片就记周四），默认今天
  const [weightPadDate, setWeightPadDate] = useState<string>(() => localDateKey());
  // 打开记录面板：落在摄入页当前这一天，体重默认取该日已有值 → 该日之前最近一次 → 当前体重
  const openWeightPad = (dateKey?: string) => {
    const key = (dateKey || localDateKey()).slice(0, 10);
    setWeightPadDate(key);
    const ownRec = bodyRecords.find((r) => r.date === key && r.weight !== null && Number(r.weight) > 0);
    const beforeRec = bodyRecords
      .filter((r) => r.date < key && r.weight !== null && Number(r.weight) > 0)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const w = ownRec?.weight ?? beforeRec?.weight ?? bodyData.summary?.curWeight ?? null;
    setWeightPad(w !== null && Number.isFinite(Number(w)) && Number(w) > 0 ? String(Math.round(Number(w) * 100) / 100) : '');
  };

  // 保存当天体重：写进身体数据表（同一天已有记录就只改 weight，不动围度/摄入；目标一概不碰）
  const saveWeightPad = () => {
    const v = parseFloat(weightPad ?? '');
    if (!Number.isFinite(v) || v <= 0) return;
    const kg = Math.round(v * 100) / 100;
    const targetDate = weightPadDate || localDateKey();
    setBodyRecords((prev) => {
      const map = new Map(prev.map((r) => [r.date, r] as const));
      const cur = map.get(targetDate);
      if (cur) {
        map.set(targetDate, { ...cur, weight: kg, updatedAt: Date.now() });
      } else {
        map.set(targetDate, {
          date: targetDate,
          weight: kg,
          waist: null,
          chest: null,
          arm: null,
          thigh: null,
          skinfold: null,
          customBf: null,
          intake: null,
          updatedAt: Date.now(),
        } as BodyRecord);
      }
      return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    });
    setWeightPad(null);
    showToast(
      targetDate === localDateKey()
        ? `已记录今日体重 ${kg.toFixed(2)} kg`
        : `已记录 ${dateLabel(targetDate)} 体重 ${kg.toFixed(2)} kg`,
    );
  };
  // 「上次」提示：面板打开的那一天之前、最近一次有体重的记录
  const weightPadPrev = useMemo(() => {
    const rows = bodyRecords
      .filter((r) => r.date < weightPadDate && r.weight !== null && Number(r.weight) > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    return rows.length ? rows[rows.length - 1] : null;
  }, [bodyRecords, weightPadDate]);
  const bodyWeekNums = useMemo(() => {
    const set = new Set<number>();
    bodyData.rows.forEach((r) => set.add(r.weekNum));
    return Array.from(set).sort((a, b) => a - b);
  }, [bodyData.rows]);
  const bodyRecView = useMemo(() => {
    let rows = bodyData.rows.filter((r) => (bodyRecWeek === 'all' ? true : r.weekNum === bodyRecWeek));
    if (bodyRecOnlyMeasured) rows = rows.filter((r) => r.waist !== null || r.skinfold !== null || r.customBf !== null);
    if (bodyRecOnlyMissing) rows = rows.filter((r) => r.intake === null);
    rows = [...rows];
    if (bodyRecSort === 'desc') rows.reverse();
    return rows;
  }, [bodyData.rows, bodyRecWeek, bodyRecOnlyMeasured, bodyRecOnlyMissing, bodyRecSort]);

  const saveBodyRecord = () => {
    if (!bodyRecDraft) return;
    const d = bodyRecDraft;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) {
      showToast('日期格式不对（要 YYYY-MM-DD）');
      return;
    }
    const threeSf = [d.sfChest, d.sfAbdomen, d.sfThigh];
    const sfSum = threeSf.every((v) => String(v).trim() !== '')
      ? Number(d.sfChest) + Number(d.sfAbdomen) + Number(d.sfThigh)
      : null;
    const rec: BodyRecord = {
      date: d.date,
      weight: bodyNumOrNull(d.weight),
      waist: bodyNumOrNull(d.waist),
      chest: bodyNumOrNull(d.chest),
      arm: bodyNumOrNull(d.arm),
      thigh: bodyNumOrNull(d.thigh),
      sfChest: bodyNumOrNull(d.sfChest),
      sfAbdomen: bodyNumOrNull(d.sfAbdomen),
      sfThigh: bodyNumOrNull(d.sfThigh),
      skinfold: sfSum !== null ? sfSum : bodyNumOrNull(d.skinfold),
      customBf: bodyNumOrNull(d.customBf),
      intake: bodyNumOrNull(d.intake),
      exercise: bodyNumOrNull(d.exercise),
      note: d.note.trim() ? d.note.trim() : null,
      phaseMarker:
        d.phaseMarker === 'cut_start' || d.phaseMarker === 'bulk_start' || d.phaseMarker === 'cheat' ? d.phaseMarker : null,
      updatedAt: Date.now(),
    };
    setBodyRecords((prev) => {
      const rest = prev.filter((r) => r.date !== rec.date);
      return [...rest, rec].sort((a, b) => a.date.localeCompare(b.date));
    });
    setBodyRecDraft(null);
    showToast(`${rec.date} 的记录已保存`);
  };

  const removeBodyRecord = (date: string) => {
    setBodyRecords((prev) => prev.filter((r) => r.date !== date));
    showToast(`已删除 ${date} 的记录`);
  };

  const saveBodyParams = () => {
    if (!bodyParamDraft) return;
    setBodyParams({ ...bodyParamDraft });
    setBodyParamDraft(null);
    setBodyParamPage(false);
    showToast('身体参数已保存');
  };
  const [dishGramsTarget, setDishGramsTarget] = useState<{ dishId: string; g: string; meal?: MealId } | null>(null);

  // 从配方记一笔（选已存配方 → 填克数），中餐/烘焙共用
  const [recipeGramsTarget, setRecipeGramsTarget] = useState<{ kind: 'cn' | 'toast'; id: string; g: string; meal?: MealId } | null>(null);

  // 统一选料弹窗：成品熟重 / 配方 / 食材 三个页签，每个都带搜索框
  const [pickTab, setPickTab] = useState<'dish' | 'recipe' | 'ing' | null>(null);
  // 选料排序：默认按「最近选择」（取自摄入记录里最后一次用它的时间），可切回「添加时间」
  const [pickSort, setPickSort] = useState<'recent' | 'time'>('recent');
  const [ingPickKind, setIngPickKind] = useState<'cn' | 'toast'>('cn');
  const [ingPickQuery, setIngPickQuery] = useState('');
  const [ingGramsTarget, setIngGramsTarget] = useState<{ kind: 'cn' | 'toast'; k_id: string; g: string; meal?: MealId } | null>(null);
  // 当前正在给哪一餐加东西（六个餐框各自的按钮先设它，选完料落到对应餐）
  const [pickMeal, setPickMeal] = useState<MealId | null>(null);

  // 摄入页每餐右上角「＋」→ 整页二级页：上方三个入口（从成品 / 从配方 / 从食材），下方「最近添加」跨类型混排
  const [intakeAddMeal, setIntakeAddMeal] = useState<MealId | null>(null);
  const intakeAddMealRef = useRef<MealId | null>(null);
  intakeAddMealRef.current = intakeAddMeal;
  // 任何整页浮层（带 .rm-full-overlay）出现时锁住背后滚动，只留页内一层可滑
  useOverlayScrollLock();
  // 这一页自带全域搜索：输入即跨 成品/配方/食材 出结果
  const [intakeAddQuery, setIntakeAddQuery] = useState('');
  // 「最近添加」列表视图：按时间倒序 / 按类型分组
  const [recentSort, setRecentSort] = useState<'recent' | 'kind'>('recent');
  // 选料整页（点三个入口后打开）：单独一层，返回时先关它
  const pickTabRef = useRef<'dish' | 'recipe' | 'ing' | null>(null);
  pickTabRef.current = pickTab;

  // 上次给这个成品/配方/食材填的克数：打开克数弹窗时带出来，记入时写回
  const lastIntakeGRef = useRef<Record<string, string>>(readLastIntakeG());
  const lastIntakeG = (key: string, fallback = '100') => lastIntakeGRef.current[key] || fallback;
  const rememberIntakeG = (key: string, g: number) => {
    const v = String(Math.round(g * 10) / 10);
    if (lastIntakeGRef.current[key] === v) return;
    lastIntakeGRef.current = { ...lastIntakeGRef.current, [key]: v };
    try {
      localStorage.setItem(LAST_INTAKE_G_KEY, JSON.stringify(lastIntakeGRef.current));
    } catch {
      /* 写不进去就只在本次会话生效 */
    }
  };

  // 摄入页长按进入多选：复制到某天某餐 / 合成一份新菜谱进目录
  const [selIntake, setSelIntake] = useState<string[]>([]);
  // 摄入页「其他营养素」卡默认折叠（只显示纤维/添加糖/钠各一行，展开才看进度条与微量元素）
  const extraLongTimer = useRef<number | null>(null);
  const extraLongFired = useRef(false);
  const [extraOpen, setExtraOpen] = useState(false);
  // 「其他营养素」卡右上角「编辑」的草稿：碳蛋脂 + 纤维 / 糖 / 钠 / 微量元素（热量按碳蛋脂 4-4-9 反算，不单独改）
  const [extraGoalDraft, setExtraGoalDraft] = useState<IntakeGoalDraft | null>(null);
  const openExtraGoal = () => setExtraGoalDraft(goalDraftFromGoal(intakeGoal));
  const saveExtraGoal = () => {
    if (!extraGoalDraft) return;
    const g = extraGoalDraft;
    const num = (s: string, dflt: number) => {
      const x = parseFloat(s);
      return Number.isFinite(x) && x > 0 ? x : dflt;
    };
    setIntakeGoal((prev) => {
      const next = {
        ...prev,
        c: num(g.c, prev.c),
        p: num(g.p, prev.p),
        f: num(g.f, prev.f),
        fb: num(g.fb, prev.fb),
        sg: num(g.sg, prev.sg),
        na: num(g.na, prev.na),
        ca: num(g.ca, prev.ca),
        fe: num(g.fe, prev.fe),
        zn: num(g.zn, prev.zn),
        k: num(g.k, prev.k),
        mgo: num(g.mgo, prev.mgo),
        vc: num(g.vc, prev.vc),
      };
      // 每日热量目标＝碳水×4 + 蛋白×4 + 脂肪×9，保存时一律按新宏量重算（热量没有单独的编辑入口了）
      const k2 = parseFloat(kcalFromMacros(String(next.c), String(next.p), String(next.f)) || '');
      return Number.isFinite(k2) && k2 > 0 ? { ...next, kcal: Math.round(k2) } : next;
    });
    showToast('营养素目标已更新');
    setExtraGoalDraft(null);
  };
  // 摄入页顶部「已摄入 / 目标」卡点开 = 轻量记当前所在日期那天的体重（自带数字键盘）；null 表示未打开
  const [weightPad, setWeightPad] = useState<string | null>(null);
  const [copyPanelOpen, setCopyPanelOpen] = useState(false);
  const [copyDate, setCopyDate] = useState<string>(() => localDateKey());
  const [copyMealSel, setCopyMealSel] = useState<MealId>('lunch');
  // 用户是否手动点过餐次胶囊：没点过 = 默认「各回各餐」
  const [copyMealTouched, setCopyMealTouched] = useState(false);
  const [saveDishPanelOpen, setSaveDishPanelOpen] = useState(false);
  const [saveDishName, setSaveDishName] = useState('');
  const [saveDishKind, setSaveDishKind] = useState<'cn' | 'toast'>('cn');
  const longPressTimer = useRef<number | null>(null);
  const longPressFired = useRef(false);

  // Merged effective libraries
  const CN_LIB = useMemo<Record<string, CnIng>>(() => {
    const out: Record<string, CnIng> = {};
    const applyCnOv = (k: string, base: CnIng): CnIng => {
      const ov = cnOverrides[k];
      // 膳食纤维 / 微量：自定义食材自带值优先，其次 MICRO_REF 参考值
      const micro = { ...(MICRO_REF[k] || {}), ...pickMicro(base), ...pickMicro(ov?.micro) } as Partial<MicroRef>;
      if (!ov) return { ...base, ...micro };
      const c = ov.c ?? base.c;
      const p = ov.p ?? base.p;
      const f = ov.f ?? base.f;
      const na = ov.na ?? base.na;
      const g = ov.g ?? base.g;
      const kVal = ov.k ?? (c * 4 + p * 4 + f * 9);
      const addedSugar = ov.addedSugar ?? base.addedSugar;
      const cat = ov.cat ?? base.cat;
      return { ...base, c, p, f, na, g, k: kVal, addedSugar, cat, ...micro };
    };
    for (const [k, base] of Object.entries(CN_LIB_BASE)) {
      if (cnOverrides[k]?.cat === DISH_ING_CAT) continue;
      out[k] = applyCnOv(k, base);
    }
    cnLibCustom.forEach((base) => {
      if (!base || !base.k_id) return;
      if (cnOverrides[base.k_id]?.cat === DISH_ING_CAT) return;
      out[base.k_id] = applyCnOv(base.k_id, base);
    });
    // 成品熟重 → 可当材料选（每 100g 熟重的碳蛋脂/热量/钠与备选营养）
    // 中餐、烘焙成品都收：成品熟重是食材库里一个公共子分类，配方里两种菜谱都能选
    dishes.forEach((d) => {
      if (!d) return;
      const key = `dish:${d.id}`;
      out[key] = {
        k_id: key,
        n: d.name,
        cat: DISH_ING_CAT,
        w: 0,
        f: d.f,
        c: d.c,
        p: d.p,
        k: d.kcal > 0 ? d.kcal : d.c * 4 + d.p * 4 + d.f * 9,
        na: d.na ?? 0,
        g: 100,
        stage: '主料',
        main: true,
        salt: false,
        sugar: false,
        liq: false,
        fb: d.fb,
        ca: d.ca,
        fe: d.fe,
        zn: d.zn,
        kp: d.k,
        mgo: d.mgo,
        vc: d.vc,
      };
    });
    return out;
  }, [cnOverrides, cnLibCustom, dishes]);

  const TOAST_LIB = useMemo<Record<string, ToastIng>>(() => {
    const out: Record<string, ToastIng> = {};
    const applyToastOv = (k: string, base: ToastIng): ToastIng => {
      const ov = toastOverrides[k];
      const micro = { ...(MICRO_REF[k] || {}), ...pickMicro(base), ...pickMicro(ov?.micro) } as Partial<MicroRef>;
      if (!ov) return { ...base, ...micro };
      const c = ov.c ?? base.c;
      const p = ov.p ?? base.p;
      const f = ov.f ?? base.f;
      const g = ov.g ?? base.g;
      const kVal = ov.k ?? (c * 4 + p * 4 + f * 9);
      const addedSugar = ov.addedSugar ?? base.addedSugar;
      const cat = ov.cat ?? base.cat;
      return { ...base, c, p, f, g, k: kVal, addedSugar, cat, ...micro };
    };
    for (const [k, base] of Object.entries(TOAST_LIB_BASE)) {
      if (toastOverrides[k]?.cat === DISH_ING_CAT) continue;
      out[k] = applyToastOv(k, base);
    }
    toastLibCustom.forEach((base) => {
      if (!base || !base.k_id) return;
      if (toastOverrides[base.k_id]?.cat === DISH_ING_CAT) return;
      out[base.k_id] = applyToastOv(base.k_id, base);
    });
    // 成品熟重 → 也可当原料选（中餐、烘焙成品都收，理由同上）
    dishes.forEach((d) => {
      if (!d) return;
      const key = `dish:${d.id}`;
      out[key] = {
        k_id: key,
        n: d.name,
        cat: DISH_ING_CAT,
        w: 0,
        f: d.f,
        c: d.c,
        p: d.p,
        k: d.kcal > 0 ? d.kcal : d.c * 4 + d.p * 4 + d.f * 9,
        g: 100,
        flour: false,
        liq: false,
        sugar: false,
        fat: false,
        salt: false,
        yeast: false,
        fb: d.fb,
        ca: d.ca,
        fe: d.fe,
        zn: d.zn,
        kp: d.k,
        mgo: d.mgo,
        vc: d.vc,
      };
    });
    return out;
  }, [toastOverrides, toastLibCustom, dishes]);

  // Active CN Recipe —— 默认给空白配方（预设从「目录」载入）
  const [cnName, setCnName] = useState<string>('新建中餐配方');
  const [cnTag, setCnTag] = useState<string>('空白配方');
  const [cnItems, setCnItems] = useState<CnRecipeItem[]>([]);
  const [cnSteps, setCnSteps] = useState<CnStep[]>([]);
  const [cnNote, setCnNote] = useState<string>('');
  const [cnTips, setCnTips] = useState<string[]>([]);
  const [cnCookedW, setCnCookedW] = useState<number>(0);
  const [cnYieldText, setCnYieldText] = useState<string>('');
  const [isEditingYield, setIsEditingYield] = useState<boolean>(false);
  const [cnSplits, setCnSplits] = useState<number>(1);
  const [cnRatioLock, setCnRatioLock] = useState<boolean>(false);

  // Active Toast Recipe —— 同样默认空白
  const [toastName, setToastName] = useState<string>('新建吐司配方');
  const [toastTag, setToastTag] = useState<string>('空白配方');
  const [toastItems, setToastItems] = useState<ToastRecipeItem[]>([]);
  const [toastPrefs, setToastPrefs] = useState<ToastPref[]>([]);
  const [editingPrefIdx, setEditingPrefIdx] = useState<number | null>(null);
  const [renamingPrefIdx, setRenamingPrefIdx] = useState<number | null>(null);
  const [renamingPrefVal, setRenamingPrefVal] = useState<string>('');
  const [toastBoxes, setToastBoxes] = useState<number>(2);
  const [toastNote, setToastNote] = useState<string>('');
  const [toastBakedW, setToastBakedW] = useState<number>(0);
  const [toastYieldText, setToastYieldText] = useState<string>('88.0');
  const [isEditingToastYield, setIsEditingToastYield] = useState<boolean>(false);
  const [toastBoxSize] = useState<number>(450);
  const [toastSlices, setToastSlices] = useState<number>(19);
  const [toastRatioLock, setToastRatioLock] = useState<boolean>(false);
  const [tempCnDraft, setTempCnDraft] = useState<{
    name: string; tag: string; items: CnRecipeItem[]; steps: CnStep[]; note: string; tips: string[];
    cookedW: number; splits: number; rawW: number; kcal: number; ts: number;
  } | null>(() => {
    try { const raw = localStorage.getItem('rm_temp_cn'); return raw ? JSON.parse(raw) : null; } catch { return null; }
  });
  const [tempToastDraft, setTempToastDraft] = useState<{
    name: string; tag: string; items: ToastRecipeItem[]; prefs: ToastPref[]; note: string;
    boxes: number; boxSize: number; slices: number; bakedW: number; doughG: number; kcal: number; ts: number;
  } | null>(() => {
    try { const raw = localStorage.getItem('rm_temp_toast'); return raw ? JSON.parse(raw) : null; } catch { return null; }
  });

  // Search / filter states
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState('全部');
  const [catalogSort, setCatalogSort] = useState<'time' | 'name'>('time');
  const [catalogSortDir, setCatalogSortDir] = useState<'asc' | 'desc'>('desc');
  const [pantrySearch, setPantrySearch] = useState('');

  // Modals
  const [pickerStage, setPickerStage] = useState<CnStage | 'toast' | null>(null);
  const [pickerCat, setPickerCat] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');

  const [editGramsTarget, setEditGramsTarget] = useState<{ idx: number; label: string; value: string; onApply?: (num: number) => void } | null>(null);
  // 往配方里加材料：先弹克重面板，填完再真正加入（不再用库里的默认克重直接加）
  const [addGramsTarget, setAddGramsTarget] = useState<{
    key: string;
    kind: 'cn' | 'toast';
    stage?: CnStage;
    g: string;
    mode?: 'catCn' | 'catToast';
  } | null>(null);
  const [editIngTarget, setEditIngTarget] = useState<{
    key: string;
    name: string;
    c: string;
    p: string;
    f: string;
    na: string;
    addedSugar: string;
    g: string;
    hasNa: boolean;
    mode: 'cn' | 'toast';
    cat: string;
    catBase: string;
    // 备选营养（每 100g）的输入框文本：fb 纤维 g；ca/fe/zn/kp/mgo/vc mg
    micro: Record<string, string>;
  } | null>(null);

  const [createIngTarget, setCreateIngTarget] = useState<{
    n: string;
    cat: string;
    c: string;
    p: string;
    f: string;
    na: string;
    addedSugar: string;
    g: string;
    w: string;
    stage: CnStage;
    liq: boolean;
    salt: boolean;
    sugar: boolean;
    flour: boolean;
    fat: boolean;
    yeast: boolean;
  } | null>(null);
  // 食材库「创建食材/创建原料」整页：横滑返回用
  const createIngRef = useRef<boolean>(false);
  createIngRef.current = Boolean(createIngTarget);

  const [swapIdx, setSwapIdx] = useState<number | null>(null);
  const [moveStageTarget, setMoveStageTarget] = useState<{ idx: number; name: string; stage: CnStage } | null>(null);
  const [swapMode, setSwapMode] = useState<SwapMode>('weight');
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  // 配方页「新建配方」的类型选择弹窗（中餐 / 烘焙）
  const [showNewRecipePick, setShowNewRecipePick] = useState(false);
  const [editingCatalogCn, setEditingCatalogCn] = useState<CnRecipe | null>(null);
  const [editingCatalogToast, setEditingCatalogToast] = useState<ToastRecipe | null>(null);
  // 目录编辑页 / 食材库创建页都是整页，横滑或左边缘滑都能返回
  const editingCatalogCnRef = useRef<CnRecipe | null>(null);
  editingCatalogCnRef.current = editingCatalogCn;
  const editingCatalogToastRef = useRef<ToastRecipe | null>(null);
  editingCatalogToastRef.current = editingCatalogToast;
  const [catAddKey, setCatAddKey] = useState<string>('');
  const [showCoverModal, setShowCoverModal] = useState(false);
  const [coverTargetId, setCoverTargetId] = useState('');
  const [coverRenameOpen, setCoverRenameOpen] = useState(false);
  const [coverRenameInput, setCoverRenameInput] = useState('');
  // 摄入页「只改克重」小弹窗：base 是这一笔原来的克重，用来等比缩放营养
  const [intakeGEdit, setIntakeGEdit] = useState<{ id: string; name: string; g: string; base: number } | null>(null);
  // 摄入页顶部日期条点开：当月碳蛋脂日历（整页浮层，按月翻页，点某天回到那天）
  const [intakeCalOpen, setIntakeCalOpen] = useState(false);
  const [intakeCalMonth, setIntakeCalMonth] = useState<string>(() => intakeDate.slice(0, 7));

  useEffect(() => {
    saveState({ cnCustom, toastCustom, cnOverrides, toastOverrides, cnPresetEdits, toastPresetEdits, cnLibCustom, toastLibCustom, intakeLog, intakeGoal, bodyProfile, dishes, bodyRecords, bodyParams });
  }, [cnCustom, toastCustom, cnOverrides, toastOverrides, cnPresetEdits, toastPresetEdits, cnLibCustom, toastLibCustom, intakeLog, intakeGoal, bodyProfile, dishes, bodyRecords, bodyParams]);

  // ---- 今日摄入汇总 ----
  const intakeDayEntries = useMemo(
    () => intakeLog.filter((e) => e.date === intakeDate).sort((a, b) => a.ts - b.ts),
    [intakeLog, intakeDate]
  );
  const intakeDayTotals = useMemo(() => {
    const acc = { kcal: 0, c: 0, p: 0, f: 0, g: 0, fb: 0, sg: 0, na: 0, ca: 0, fe: 0, zn: 0, k: 0, mgo: 0, vc: 0 };
    intakeDayEntries.forEach((e) => {
      acc.kcal += e.kcal || 0;
      acc.c += e.c || 0;
      acc.p += e.p || 0;
      acc.f += e.f || 0;
      acc.g += e.g || 0;
      acc.fb += e.fb || 0;
      acc.sg += e.sg || 0;
      acc.na += e.na || 0;
      acc.ca += e.ca || 0;
      acc.fe += e.fe || 0;
      acc.zn += e.zn || 0;
      acc.k += e.k || 0;
      acc.mgo += e.mgo || 0;
      acc.vc += e.vc || 0;
    });
    return acc;
  }, [intakeDayEntries]);
  const intakeRemain = intakeGoal.kcal - intakeDayTotals.kcal;

  // ---- 逐日碳蛋脂汇总（摄入日历用）：一次遍历成表，日历按天取值不再重复过滤 ----
  const intakeByDate = useMemo(() => {
    const map = new Map<string, { kcal: number; c: number; p: number; f: number; n: number }>();
    intakeLog.forEach((e) => {
      const cur = map.get(e.date) || { kcal: 0, c: 0, p: 0, f: 0, n: 0 };
      cur.kcal += e.kcal || 0;
      cur.c += e.c || 0;
      cur.p += e.p || 0;
      cur.f += e.f || 0;
      cur.n += 1;
      map.set(e.date, cur);
    });
    return map;
  }, [intakeLog]);

  // ---- 摄入量自动同步进身体数据表 ----
  // 任何一天的摄入条目发生变化，就把该天热量总和写回 bodyRecords 对应日期的 intake（已一致则不动，避免死循环）
  useEffect(() => {
    const byDate = new Map<string, number>();
    const manualDates = new Set<string>();
    intakeLog.forEach((e) => {
      byDate.set(e.date, (byDate.get(e.date) || 0) + (e.kcal || 0));
      if (e.name !== INTAKE_SHEET_NAME && e.name !== INTAKE_SHEET_NAME_ALIAS) manualDates.add(e.date);
    });
    if (byDate.size === 0) return;
    setBodyRecords((prev) => {
      const map = new Map(prev.map((r) => [r.date, r] as const));
      let changed = false;
      byDate.forEach((kcal, date) => {
        // 全天合计不到 600 卡按「当天没记」处理：不写进身体数据，也不参与周均 / 缺口 / 7 日均
        const k = kcal >= INTAKE_DAY_MIN_KCAL ? Math.round(kcal) : null;
        const cur = map.get(date);
        if (!cur) {
          // 只有从明细表导入的日合计、没有真实体重记录的日子，不往身体记录里塞空行
          if (k === null || !manualDates.has(date)) return;
          map.set(date, {
            date,
            weight: null,
            waist: null,
            chest: null,
            arm: null,
            thigh: null,
            skinfold: null,
            customBf: null,
            intake: k,
            updatedAt: Date.now(),
          } as BodyRecord);
          changed = true;
        } else if ((cur.intake ?? null) !== k) {
          map.set(date, { ...cur, intake: k, updatedAt: Date.now() });
          changed = true;
        }
      });
      // 遗留的低值（比如导入时被剔除、但身体记录里还留着的旧数）同样按未填写清空
      map.forEach((r, date) => {
        if (r.intake !== null && r.intake !== undefined && Number(r.intake) < INTAKE_DAY_MIN_KCAL) {
          map.set(date, { ...r, intake: null, updatedAt: Date.now() });
          changed = true;
        }
      });
      if (!changed) return prev;
      return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    });
  }, [intakeLog]);

  // ---- 近 7 / 30 天趋势（按天汇总，锚点=今天） ----
  const [intakeRange] = useState<7 | 30>(7);
  const intakeTrend = useMemo(() => {
    const byDate = new Map<string, { kcal: number; c: number; p: number; f: number; na: number; n: number }>();
    intakeLog.forEach((e) => {
      const cur = byDate.get(e.date) || { kcal: 0, c: 0, p: 0, f: 0, na: 0, n: 0 };
      cur.kcal += e.kcal || 0;
      cur.c += e.c || 0;
      cur.p += e.p || 0;
      cur.f += e.f || 0;
      cur.na += e.na || 0;
      cur.n += 1;
      byDate.set(e.date, cur);
    });
    const today = new Date();
    const days: { date: string; wd: string; md: string; kcal: number; c: number; p: number; f: number; na: number; n: number }[] = [];
    for (let i = intakeRange - 1; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = localDateKey(d);
      const v = byDate.get(key) || { kcal: 0, c: 0, p: 0, f: 0, na: 0, n: 0 };
      days.push({
        date: key,
        wd: '日一二三四五六'[d.getDay()],
        md: `${d.getMonth() + 1}/${d.getDate()}`,
        kcal: v.kcal, c: v.c, p: v.p, f: v.f, na: v.na, n: v.n,
      });
    }
    const logged = days.filter((d) => d.n > 0 && d.kcal >= INTAKE_DAY_MIN_KCAL);
    const sumKcal = logged.reduce((s, d) => s + d.kcal, 0);
    const goalKcal = intakeGoal.kcal > 0 ? intakeGoal.kcal : 1;
    const peak = Math.max(goalKcal, ...days.map((d) => d.kcal), 1);
    return {
      days,
      loggedN: logged.length,
      avgKcal: logged.length ? sumKcal / logged.length : 0,
      okN: logged.filter((d) => d.kcal >= goalKcal * 0.9 && d.kcal <= goalKcal * 1.1).length,
      protN: logged.filter((d) => d.p >= intakeGoal.p).length,
      peak,
    };
  }, [intakeLog, intakeGoal, intakeRange]);

  // ---- 摄入记录导出（明细 CSV / 日汇总文本） ----
  const handleExportIntakeCsv = () => {
    const inRange = new Set(intakeTrend.days.map((d) => d.date));
    const rows = intakeLog
      .filter((e) => inRange.has(e.date))
      .slice()
      .sort((a, b) => (a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1));
    if (rows.length === 0) {
      showToast('这几天还没有记录');
      return;
    }
    const head = ['日期', '时间', '名称', '克数g', '热量kcal', '碳水g', '蛋白g', '脂肪g', '膳食纤维g', '添加糖g', '钠mg', '钙mg', '铁mg', '锌mg', '钾mg', '镁mg', '维Cmg', '来源'];
    const lines = [head.join(',')];
    rows.forEach((e) => {
      const t = new Date(e.ts);
      const hhmm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      const src = e.src === 'dish' ? '成品' : e.src === 'recipe' ? '配方' : e.src === 'ing' ? '食材' : '手动';
      const cells = [
        e.date, hhmm, e.name,
        fmt01(e.g), String(Math.round(e.kcal)), fmt01(e.c), fmt01(e.p), fmt01(e.f),
        e.fb ? fmt01(e.fb) : '', e.sg ? fmt01(e.sg) : '', e.na ? String(fmtInt(e.na)) : '',
        e.ca ? String(fmtInt(e.ca)) : '', e.fe ? fmt01(e.fe) : '', e.zn ? fmt01(e.zn) : '',
        e.k ? String(fmtInt(e.k)) : '', e.mgo ? String(fmtInt(e.mgo)) : '', e.vc ? fmt01(e.vc) : '',
        src,
      ];
      lines.push(cells.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    });
    const csv = '\uFEFF' + lines.join('\r\n');
    const fileName = `摄入明细_近${intakeRange}天_${localDateKey()}.csv`;
    try {
      const fileBridge = (
        window as unknown as { AndroidFileIO?: { saveJson?: (name: string, content: string) => string } }
      ).AndroidFileIO;
      if (fileBridge?.saveJson) {
        const res = String(fileBridge.saveJson(fileName, csv) || '');
        if (res.startsWith('OK:')) { showToast(`已导出到下载目录：${fileName}`); return; }
      }
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(`已导出：${fileName}`);
    } catch {
      showToast('导出失败，请重试');
    }
  };

  // ---- 身体记录导出（记录页用） ----
  const handleExportBodyCsv = () => {
    if (!bodyData.rows.length) {
      showToast('还没有身体记录');
      return;
    }
    const head = ['日期', '星期', '周次', '体重kg', '较上次kg', 'BMI', '体脂率%', '去脂体重kg', '皮褶mm', '腰围cm', '胸围cm', '手臂cm', '大腿cm', '摄入kcal', '缺口盈余kcal', '阶段', '备注'];
    const lines = [head.join(',')];
    bodyData.rows.forEach((r) => {
      const cells = [
        r.date,
        r.weekday,
        String(r.weekNum),
        r.weight !== null ? bFmt(r.weight, 2) : '',
        r.deltaPrevKg !== null ? bFmtSigned(r.deltaPrevKg, 2) : '',
        r.bmi !== null ? bFmt(r.bmi, 1) : '',
        r.bodyFat !== null ? bFmt(r.bodyFat, 1) : '',
        r.leanMass !== null ? bFmt(r.leanMass, 2) : '',
        r.skinfold !== null && r.skinfold !== undefined ? String(r.skinfold) : '',
        r.waist !== null ? bFmt(r.waist, 1) : '',
        r.chest !== null ? bFmt(r.chest, 1) : '',
        r.arm !== null ? bFmt(r.arm, 1) : '',
        r.thigh !== null ? bFmt(r.thigh, 1) : '',
        r.intake !== null ? bFmt(r.intake, 0) : '',
        r.deficit !== null ? bFmtSigned(r.deficit, 0) : '',
        r.phaseMarker === 'bulk_start'
          ? '增肌开始'
          : r.phaseMarker === 'cut_start'
            ? '减脂开始'
            : r.phaseMarker === 'cheat'
              ? '放纵餐'
              : '',
        r.note ? String(r.note) : '',
      ];
      lines.push(cells.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    });
    const csv = '\uFEFF' + lines.join('\r\n');
    const fileName = `身体记录_${localDateKey()}.csv`;
    try {
      const fileBridge = (
        window as unknown as { AndroidFileIO?: { saveJson?: (name: string, content: string) => string } }
      ).AndroidFileIO;
      if (fileBridge?.saveJson) {
        const res = String(fileBridge.saveJson(fileName, csv) || '');
        if (res.startsWith('OK:')) {
          showToast(`已导出到下载目录：${fileName}`);
          return;
        }
      }
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(`已导出：${fileName}`);
    } catch {
      showToast('导出失败，请重试');
    }
  };

  // Listen to scroll for sticky top summary bar
  useEffect(() => {
    const onScroll = () => {
      setShowStickyBar(window.scrollY > 96);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const id = window.setTimeout(() => setToastMsg(null), 2200);
    return () => window.clearTimeout(id);
  }, [toastMsg]);

  // ======================== STATS CALCULATIONS ========================

  const cnStats = useMemo(() => {
    let rawW = 0, mainG = 0, saltG = 0, sugarG = 0, liqG = 0, totalWaterEq = 0, sodiumMg = 0, seasonSodiumMg = 0;
    let estCookedW = 0, meatG = 0, vegG = 0;
    let totalKcal = 0, totalCarb = 0, totalProt = 0, totalFat = 0;
    let totalFb = 0, totalCa = 0, totalFe = 0, totalZn = 0, totalKp = 0, totalMgo = 0, totalVc = 0;
    const contribMap = new Map<string, { name: string; g: number; kcal: number }>();

    cnItems.forEach((it) => {
      const ing = CN_LIB[it.key];
      const g = Math.max(0, it.g);
      rawW += g;
      if (!ing) {
        estCookedW += g * 0.85;
        return;
      }
      estCookedW += g * getCnIngYield(ing);
      if (CN_MEAT_CATS.has(ing.cat)) meatG += g;
      else if (CN_VEG_CATS.has(ing.cat)) vegG += g;
      if (ing.main || it.stage === '主料') mainG += g;
      if (ing.salt) saltG += g;
      sugarG += (getAddedSugarPer100(ing) * g) / 100;
      if (ing.liq) liqG += (ing.w * g) / 100;
      totalWaterEq += (ing.w * g) / 100;
      const itemNa = (ing.na * g) / 100;
      sodiumMg += itemNa;
      // Exclude baking soda sodium from perceived salinity, matching 分支版 HTML
      if (!ing.k_id.toLowerCase().includes('soda') && !ing.n.includes('小苏打')) {
        seasonSodiumMg += itemNa;
      }
      const kcal = (ingKcalPer100(ing) * g) / 100;
      totalKcal += kcal;
      totalCarb += (ing.c * g) / 100;
      totalProt += (ing.p * g) / 100;
      totalFat += (ing.f * g) / 100;
      totalFb += ((ing.fb || 0) * g) / 100;
      totalCa += ((ing.ca || 0) * g) / 100;
      totalFe += ((ing.fe || 0) * g) / 100;
      totalZn += ((ing.zn || 0) * g) / 100;
      totalKp += ((ing.kp || 0) * g) / 100;
      totalMgo += ((ing.mgo || 0) * g) / 100;
      totalVc += ((ing.vc || 0) * g) / 100;
      const prev = contribMap.get(it.key);
      contribMap.set(it.key, { name: ing.n, g: (prev?.g || 0) + g, kcal: (prev?.kcal || 0) + kcal });
    });

    const estYieldPct = rawW > 0 ? (estCookedW * 100) / rawW : 100;
    const effCookedW = cnCookedW > 0 ? cnCookedW : (estCookedW > 0 ? estCookedW : rawW);
    const per100Kcal = effCookedW > 0 ? (totalKcal * 100) / effCookedW : 0;
    const eC = totalCarb * 4, eP = totalProt * 4, eF = totalFat * 9;
    const eSum = eC + eP + eF || 1;
    const contrib = Array.from(contribMap.entries())
      .map(([key, v]) => ({ key, ...v, pct: totalKcal > 0 ? (v.kcal * 100) / totalKcal : 0 }))
      .sort((a, b) => b.kcal - a.kcal);

    return {
      rawW,
      mainG,
      meatG,
      vegG,
      estCookedW,
      estYieldPct,
      cookedW: effCookedW,
      saltG,
      sugarG,
      liqG,
      totalWaterEq,
      sodiumMg,
      seasonSodiumMg,
      saltEqG: seasonSodiumMg / 393.4,
      yieldPct: rawW > 0 ? (effCookedW * 100) / rawW : 100,
      saltPctOnRaw: rawW > 0 ? ((seasonSodiumMg / 393.4) * 100) / rawW : 0,
      sugarPctOnMain: mainG > 0 ? (sugarG * 100) / mainG : 0,
      sugarPctOnRaw: rawW > 0 ? (sugarG * 100) / rawW : 0,
      sodiumPer100Cooked: effCookedW > 0 ? (sodiumMg * 100) / effCookedW : 0,
      sugarPer100Cooked: effCookedW > 0 ? (sugarG * 100) / effCookedW : 0,
      totalKcal,
      totalCarb,
      totalProt,
      totalFat,
      per100Kcal,
      per100Carb: effCookedW > 0 ? (totalCarb * 100) / effCookedW : 0,
      per100Prot: effCookedW > 0 ? (totalProt * 100) / effCookedW : 0,
      per100Fat: effCookedW > 0 ? (totalFat * 100) / effCookedW : 0,
      totalFb,
      totalCa,
      totalFe,
      totalZn,
      totalKp,
      totalMgo,
      totalVc,
      per100Fb: effCookedW > 0 ? (totalFb * 100) / effCookedW : 0,
      per100Ca: effCookedW > 0 ? (totalCa * 100) / effCookedW : 0,
      per100Fe: effCookedW > 0 ? (totalFe * 100) / effCookedW : 0,
      per100Zn: effCookedW > 0 ? (totalZn * 100) / effCookedW : 0,
      per100Kp: effCookedW > 0 ? (totalKp * 100) / effCookedW : 0,
      per100Mgo: effCookedW > 0 ? (totalMgo * 100) / effCookedW : 0,
      per100Vc: effCookedW > 0 ? (totalVc * 100) / effCookedW : 0,
      saltPctOnMain: mainG > 0 ? ((seasonSodiumMg / 393.4) * 100) / mainG : 0,
      carbPct: (eC * 100) / eSum,
      protPct: (eP * 100) / eSum,
      fatPct: (eF * 100) / eSum,
      contrib,
    };
  }, [cnItems, cnCookedW, CN_LIB]);

  // Keep 熟成率 % display synced only when user is not typing into it
  useEffect(() => {
    if (isEditingYield) return;
    if (cnStats.rawW > 0) {
      const pct = cnCookedW > 0 ? (cnCookedW * 100) / cnStats.rawW : cnStats.estYieldPct;
      setCnYieldText(fmt01(pct));
    } else {
      setCnYieldText('');
    }
  }, [cnCookedW, cnStats.rawW, cnStats.estYieldPct, isEditingYield]);

  const toastStats = useMemo(() => {
    let flourG = 0, mainFlourG = 0, doughG = 0, prefG = 0, waterEq = 0, fatG = 0, sugarG = 0, saltG = 0, yeastG = 0, yeastDryEqG = 0;
    let totalKcal = 0, totalCarb = 0, totalProt = 0, totalFat = 0;
    let totalFb = 0, totalCa = 0, totalFe = 0, totalZn = 0, totalKp = 0, totalMgo = 0, totalVc = 0;
    const contribMap = new Map<string, { name: string; g: number; kcal: number }>();

    const addIng = (key: string | undefined, rawG: number) => {
      if (!key || rawG <= 0) return;
      const g = Math.max(0, rawG);
      const ing = TOAST_LIB[key];
      doughG += g;
      if (!ing) return;
      if (ing.flour) flourG += g;
      waterEq += (ing.w * g) / 100;
      if (ing.fat) fatG += g;
      sugarG += (getAddedSugarPer100(ing) * g) / 100;
      if (ing.salt) saltG += g;
      if (ing.yeast) { yeastG += g; yeastDryEqG += key === 'yeastFresh' ? g / 3 : g; }
      const kcal = (ingKcalPer100(ing) * g) / 100;
      totalKcal += kcal;
      totalCarb += (ing.c * g) / 100;
      totalProt += (ing.p * g) / 100;
      totalFat += (ing.f * g) / 100;
      totalFb += ((ing.fb || 0) * g) / 100;
      totalCa += ((ing.ca || 0) * g) / 100;
      totalFe += ((ing.fe || 0) * g) / 100;
      totalZn += ((ing.zn || 0) * g) / 100;
      totalKp += ((ing.kp || 0) * g) / 100;
      totalMgo += ((ing.mgo || 0) * g) / 100;
      totalVc += ((ing.vc || 0) * g) / 100;
      const prev = contribMap.get(key);
      contribMap.set(key, { name: ing.n, g: (prev?.g || 0) + g, kcal: (prev?.kcal || 0) + kcal });
    };

    toastItems.forEach((it) => {
      const ing = TOAST_LIB[it.key];
      const g = Math.max(0, it.g);
      if (ing?.flour) mainFlourG += g;
      addIng(it.key, g);
    });

    const prefResolved = toastPrefs.map((pf) => {
      const r = resolveToastPrefAmounts(pf, mainFlourG);
      prefG += r.totalG;
      addIng(pf.flourKey, r.flourG);
      addIng(pf.liquidKey, r.liquidG);
      if (pf.yeastKey && r.yeastG > 0) addIng(pf.yeastKey, r.yeastG);
      r.extras.forEach((ex) => addIng(ex.key, ex.g));
      return r;
    });

    const effBakedW = toastBakedW > 0 ? toastBakedW : doughG * 0.88;
    const eC = totalCarb * 4, eP = totalProt * 4, eF = totalFat * 9;
    const eSum = eC + eP + eF || 1;
    const contrib = Array.from(contribMap.entries())
      .map(([key, v]) => ({ key, ...v, pct: totalKcal > 0 ? (v.kcal * 100) / totalKcal : 0 }))
      .sort((a, b) => b.kcal - a.kcal);

    return {
      flourG,
      mainFlourG,
      doughG,
      prefG,
      prefResolved,
      bakedW: effBakedW,
      saltG,
      sugarG,
      fatG,
      yeastG,
      yeastDryEqG,
      waterEq,
      bakedYieldPct: doughG > 0 ? (effBakedW * 100) / doughG : 88,
      sugarPer100Baked: effBakedW > 0 ? (sugarG * 100) / effBakedW : 0,
      hydrationPct: flourG > 0 ? (waterEq * 100) / flourG : 0,
      fatPctOnFlour: flourG > 0 ? (fatG * 100) / flourG : 0,
      sugarPctOnFlour: flourG > 0 ? (sugarG * 100) / flourG : 0,
      saltPctOnFlour: flourG > 0 ? (saltG * 100) / flourG : 0,
      yeastPctOnFlour: flourG > 0 ? (yeastDryEqG * 100) / flourG : 0,
      totalKcal,
      totalCarb,
      totalProt,
      totalFat,
      per100Kcal: effBakedW > 0 ? (totalKcal * 100) / effBakedW : 0,
      per100Carb: effBakedW > 0 ? (totalCarb * 100) / effBakedW : 0,
      per100Prot: effBakedW > 0 ? (totalProt * 100) / effBakedW : 0,
      per100Fat: effBakedW > 0 ? (totalFat * 100) / effBakedW : 0,
      totalFb,
      totalCa,
      totalFe,
      totalZn,
      totalKp,
      totalMgo,
      totalVc,
      per100Fb: effBakedW > 0 ? (totalFb * 100) / effBakedW : 0,
      per100Ca: effBakedW > 0 ? (totalCa * 100) / effBakedW : 0,
      per100Fe: effBakedW > 0 ? (totalFe * 100) / effBakedW : 0,
      per100Zn: effBakedW > 0 ? (totalZn * 100) / effBakedW : 0,
      per100Kp: effBakedW > 0 ? (totalKp * 100) / effBakedW : 0,
      per100Mgo: effBakedW > 0 ? (totalMgo * 100) / effBakedW : 0,
      per100Vc: effBakedW > 0 ? (totalVc * 100) / effBakedW : 0,
      carbPct: (eC * 100) / eSum,
      protPct: (eP * 100) / eSum,
      fatPct: (eF * 100) / eSum,
      contrib,
    };
  }, [toastItems, toastPrefs, toastBakedW, TOAST_LIB]);

  // 任意已存配方 → 每 100g 营养（「从配方 / 记入今日」共用；烘焙没有实测出炉重时按 88% 出成估算）
  const recipePer100 = useCallback(
    (kind: 'cn' | 'toast', items: { key: string; g: number }[], cookedW: number, prefs: ToastPref[] = []) => {
      let kcal = 0, carb = 0, prot = 0, fat = 0, na = 0, baseW = 0, est = false;
      let fb = 0, ca = 0, fe = 0, zn = 0, kp = 0, mgo = 0, vc = 0;
      if (kind === 'cn') {
        let estCooked = 0;
        items.forEach((it) => {
          const ing = CN_LIB[it.key];
          const g = Math.max(0, it.g);
          if (!ing) { estCooked += g * 0.85; return; }
          estCooked += g * getCnIngYield(ing);
          kcal += (ingKcalPer100(ing) * g) / 100;
          carb += (ing.c * g) / 100;
          prot += (ing.p * g) / 100;
          fat += (ing.f * g) / 100;
          na += (ing.na * g) / 100;
          fb += ((ing.fb || 0) * g) / 100;
          ca += ((ing.ca || 0) * g) / 100;
          fe += ((ing.fe || 0) * g) / 100;
          zn += ((ing.zn || 0) * g) / 100;
          kp += ((ing.kp || 0) * g) / 100;
          mgo += ((ing.mgo || 0) * g) / 100;
          vc += ((ing.vc || 0) * g) / 100;
        });
        baseW = cookedW > 0 ? cookedW : estCooked;
        est = !(cookedW > 0);
      } else {
        let mainFlourG = 0, doughG = 0;
        const addIng = (key: string | undefined, rawG: number) => {
          if (!key || !(rawG > 0)) return;
          const g = rawG;
          const ing = TOAST_LIB[key];
          doughG += g;
          if (!ing) return;
          kcal += (ingKcalPer100(ing) * g) / 100;
          carb += (ing.c * g) / 100;
          prot += (ing.p * g) / 100;
          fat += (ing.f * g) / 100;
          fb += ((ing.fb || 0) * g) / 100;
          ca += ((ing.ca || 0) * g) / 100;
          fe += ((ing.fe || 0) * g) / 100;
          zn += ((ing.zn || 0) * g) / 100;
          kp += ((ing.kp || 0) * g) / 100;
          mgo += ((ing.mgo || 0) * g) / 100;
          vc += ((ing.vc || 0) * g) / 100;
        };
        items.forEach((it) => {
          const ing = TOAST_LIB[it.key];
          if (ing?.flour) mainFlourG += Math.max(0, it.g);
          addIng(it.key, Math.max(0, it.g));
        });
        prefs.forEach((pf) => {
          const r = resolveToastPrefAmounts(pf, mainFlourG);
          addIng(pf.flourKey, r.flourG);
          addIng(pf.liquidKey, r.liquidG);
          if (pf.yeastKey && r.yeastG > 0) addIng(pf.yeastKey, r.yeastG);
          r.extras.forEach((ex) => addIng(ex.key, ex.g));
        });
        baseW = doughG * 0.88;
        est = true;
      }
      const k = baseW > 0 ? 100 / baseW : 0;
      return {
        kcal: kcal * k,
        c: carb * k,
        p: prot * k,
        f: fat * k,
        na: na * k,
        fb: fb * k,
        ca: ca * k,
        fe: fe * k,
        zn: zn * k,
        kp: kp * k,
        mgo: mgo * k,
        vc: vc * k,
        baseW,
        est,
      };
    },
    [CN_LIB, TOAST_LIB]
  );

  // 目录里的全部配方（自定义 + 官方预设，含用户改动）
  const allCnRecipeList = useMemo(
    () => [...cnCustom, ...CN_PRESETS.map((p) => cnPresetEdits[p.id] || p)],
    [cnCustom, cnPresetEdits]
  );
  const allToastRecipeList = useMemo(
    () => [...toastCustom, ...TOAST_PRESETS.map((p) => toastPresetEdits[p.id] || p)],
    [toastCustom, toastPresetEdits]
  );

  // ---- 摄入记录跟随源头：食材/成品/配方的营养在外面被改了，已记下的那几笔自动重算 ----
  // 只重算带源头的条目（src = ing / dish / recipe）；手动记的一笔、源头已删除的条目保留原快照
  useEffect(() => {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const near = (a?: number, b?: number) => Math.abs((a || 0) - (b || 0)) < 0.005;
    let changed = false;
    const next = intakeLog.map((e) => {
      let per: Record<string, number> | null = null;
      let srcName = '';
      if (e.src === 'dish' && e.dishId) {
        const d = dishes.find((x) => x.id === e.dishId);
        if (d) {
          per = {
            kcal: d.kcal || 0, c: d.c || 0, p: d.p || 0, f: d.f || 0, na: d.na || 0, fb: d.fb || 0,
            ca: d.ca || 0, fe: d.fe || 0, zn: d.zn || 0, k: d.k || 0, mgo: d.mgo || 0, vc: d.vc || 0,
          };
          srcName = d.name;
        }
      } else if (e.src === 'ing' && e.ingKey) {
        const ing = (CN_LIB[e.ingKey] || TOAST_LIB[e.ingKey]) as {
          n?: string; c?: number; p?: number; f?: number; na?: number; fb?: number; ca?: number;
          fe?: number; zn?: number; kp?: number; mgo?: number; vc?: number;
        } | undefined;
        if (ing) {
          per = {
            kcal: ingKcalPer100(ing as never), c: ing.c || 0, p: ing.p || 0, f: ing.f || 0, na: ing.na || 0,
            fb: ing.fb || 0, ca: ing.ca || 0, fe: ing.fe || 0, zn: ing.zn || 0, k: ing.kp || 0,
            mgo: ing.mgo || 0, vc: ing.vc || 0,
          };
          srcName = ing.n || '';
        }
      } else if (e.src === 'recipe' && e.recipeId) {
        const cnR = allCnRecipeList.find((r) => r.id === e.recipeId);
        const tR = cnR ? undefined : allToastRecipeList.find((r) => r.id === e.recipeId);
        const rp = cnR
          ? recipePer100('cn', (cnR.items || []) as { key: string; g: number }[], cnR.cookedW || 0, [])
          : tR
          ? recipePer100('toast', (tR.items || []) as { key: string; g: number }[], 0, tR.prefs || [])
          : null;
        if (rp) {
          per = {
            kcal: rp.kcal, c: rp.c, p: rp.p, f: rp.f, na: rp.na, fb: rp.fb, ca: rp.ca, fe: rp.fe,
            zn: rp.zn, k: rp.kp, mgo: rp.mgo, vc: rp.vc,
          };
          srcName = (cnR || tR)?.name || '';
        }
      }
      if (!per) return e;
      const ratio = Math.max(0, e.g || 0) / 100;
      const nv = {
        kcal: r2(per.kcal * ratio), c: r2(per.c * ratio), p: r2(per.p * ratio), f: r2(per.f * ratio),
        fb: r2(per.fb * ratio), na: r2(per.na * ratio), ca: r2(per.ca * ratio), fe: r2(per.fe * ratio),
        zn: r2(per.zn * ratio), k: r2(per.k * ratio), mgo: r2(per.mgo * ratio), vc: r2(per.vc * ratio),
      };
      const same =
        near(e.kcal, nv.kcal) && near(e.c, nv.c) && near(e.p, nv.p) && near(e.f, nv.f) &&
        near(e.fb, nv.fb) && near(e.na, nv.na) && near(e.ca, nv.ca) && near(e.fe, nv.fe) &&
        near(e.zn, nv.zn) && near(e.k, nv.k) && near(e.mgo, nv.mgo) && near(e.vc, nv.vc) &&
        (!srcName || srcName === e.name);
      if (same) return e;
      changed = true;
      return { ...e, ...nv, name: srcName || e.name };
    });
    if (changed) setIntakeLog(next);
  }, [intakeLog, dishes, CN_LIB, TOAST_LIB, allCnRecipeList, allToastRecipeList, recipePer100]);

  useEffect(() => {
    if (isEditingToastYield) return;
    if (toastBakedW > 0 && toastStats.doughG > 0) {
      setToastYieldText(fmt01((toastBakedW * 100) / toastStats.doughG));
    } else {
      setToastYieldText('88.0');
    }
  }, [toastBakedW, toastStats.doughG, isEditingToastYield]);

  // ======================== MUTATIONS ========================

  const pushCnUndo = useCallback((label: string) => {
    cnDragBaseRef.current = null;
    const sig = JSON.stringify([cnCookedW, cnItems]);
    let pushed = false;
    setCnUndoStack((prev) => {
      if (prev.length && prev[prev.length - 1].sig === sig) return prev;
      pushed = true;
      const next = [...prev, { label, sig, items: cnItems.map((it) => ({ ...it })), cookedW: cnCookedW }];
      return next.length > 30 ? next.slice(next.length - 30) : next;
    });
    if (pushed || cnUndoStack.length === 0 || cnUndoStack[cnUndoStack.length - 1].sig !== sig) {
      revealFloatingUndo();
    }
  }, [cnItems, cnCookedW, cnUndoStack, revealFloatingUndo]);

  const pushToastUndo = useCallback((label: string) => {
    toastDragBaseRef.current = null;
    const sig = JSON.stringify([toastBakedW, toastItems, toastPrefs]);
    setToastUndoStack((prev) => {
      if (prev.length && prev[prev.length - 1].sig === sig) return prev;
      const next = [...prev, { label, sig, items: toastItems.map((it) => ({ ...it })), prefs: cloneToastPrefs(toastPrefs), bakedW: toastBakedW }];
      return next.length > 30 ? next.slice(next.length - 30) : next;
    });
    if (toastUndoStack.length === 0 || toastUndoStack[toastUndoStack.length - 1].sig !== sig) {
      revealFloatingUndo();
    }
  }, [toastItems, toastPrefs, toastBakedW, toastUndoStack, revealFloatingUndo]);

  const performUndo = () => {
    if (mode === 'cn') {
      if (!cnUndoStack.length) return;
      const snap = cnUndoStack[cnUndoStack.length - 1];
      const next = cnUndoStack.slice(0, -1);
      setCnUndoStack(next);
      setCnItems(snap.items);
      setCnCookedW(snap.cookedW);
      showToast(`已撤销：${snap.label}`);
      if (next.length > 0) revealFloatingUndo();
      else setShowFloatingUndo(false);
    } else {
      if (!toastUndoStack.length) return;
      const snap = toastUndoStack[toastUndoStack.length - 1];
      const next = toastUndoStack.slice(0, -1);
      setToastUndoStack(next);
      setToastItems(snap.items);
      if (snap.prefs) setToastPrefs(cloneToastPrefs(snap.prefs));
      setToastBakedW(snap.bakedW);
      showToast(`已撤销：${snap.label}`);
      if (next.length > 0) revealFloatingUndo();
      else setShowFloatingUndo(false);
    }
  };

  // 摄入页撤销：记录/复制/删除/改一笔前先拍一张 intakeLog 快照
  const pushIntakeUndo = useCallback((label: string) => {
    const entries = intakeLog.map((e) => ({ ...e }));
    const sig = JSON.stringify(entries);
    setIntakeUndoStack((prev) => {
      if (prev.length && prev[prev.length - 1].sig === sig) return prev;
      const next = [...prev, { label, sig, entries }];
      return next.length > 20 ? next.slice(next.length - 20) : next;
    });
    revealFloatingUndo(10000);
  }, [intakeLog, revealFloatingUndo]);

  const performIntakeUndo = () => {
    if (!intakeUndoStack.length) return;
    const snap = intakeUndoStack[intakeUndoStack.length - 1];
    const next = intakeUndoStack.slice(0, -1);
    setIntakeUndoStack(next);
    setIntakeLog(snap.entries);
    showToast(`已撤销：${snap.label}`);
    if (next.length > 0) revealFloatingUndo(10000);
    else hideFloatingUndo();
  };

  const updateCnGrams = (idx: number, nextG: number) => {
    const safeG = Math.max(0.1, trunc01(nextG));
    const current = cnItems[idx];
    if (!current || current.g <= 0) return;
    if (cnRatioLock) {
      const existing = cnDragBaseRef.current;
      const base =
        existing && existing.idx === idx && existing.startG > 0
          ? existing
          : (cnDragBaseRef.current = {
              items: cnItems.map((it) => ({ ...it })),
              cookedW: cnCookedW,
              idx,
              startG: current.g,
            });
      const ratio = safeG / base.startG;
      setCnItems(
        base.items.map((it, i) => ({
          ...it,
          g: i === idx ? safeG : Math.max(0.1, trunc01(it.g * ratio)),
        }))
      );
      if (base.cookedW > 0) setCnCookedW(trunc01(base.cookedW * ratio));
    } else {
      cnDragBaseRef.current = null;
      setCnItems((prev) => prev.map((it, i) => (i === idx ? { ...it, g: safeG } : it)));
    }
  };

  const scaleToastPrefByRatio = (pf: ToastPref, ratio: number): ToastPref => ({
    ...pf,
    fg: typeof pf.fg === 'number' ? Math.max(0, trunc01(pf.fg * ratio)) : pf.fg,
    lg: typeof pf.lg === 'number' ? Math.max(0, trunc01(pf.lg * ratio)) : pf.lg,
    yg: typeof pf.yg === 'number' ? Math.max(0, trunc01(pf.yg * ratio)) : pf.yg,
    extras: pf.extras ? pf.extras.map((ex) => ({ ...ex, g: Math.max(0, trunc01(ex.g * ratio)) })) : [],
  });

  const getOrInitToastDragBase = (targetKey: string, startG: number) => {
    const existing = toastDragBaseRef.current;
    if (existing && existing.targetKey === targetKey && existing.startG > 0) return existing;
    const base = {
      items: toastItems.map((it) => ({ ...it })),
      prefs: cloneToastPrefs(toastPrefs),
      mainFlourG: toastStats.mainFlourG,
      bakedW: toastBakedW,
      targetKey,
      startG,
    };
    toastDragBaseRef.current = base;
    return base;
  };

  const updateToastGrams = (idx: number, nextG: number) => {
    const safeG = Math.max(0.1, trunc01(nextG));
    const current = toastItems[idx];
    if (!current || current.g <= 0) return;
    if (toastRatioLock) {
      const base = getOrInitToastDragBase(`item_${idx}`, current.g);
      const ratio = safeG / base.startG;
      setToastItems(
        base.items.map((it, i) => ({
          ...it,
          g: i === idx ? safeG : Math.max(0.1, trunc01(it.g * ratio)),
        }))
      );
      setToastPrefs(base.prefs.map((pf) => scaleToastPrefByRatio(pf, ratio)));
      if (base.bakedW > 0) setToastBakedW(trunc01(base.bakedW * ratio));
    } else {
      toastDragBaseRef.current = null;
      setToastItems((prev) => prev.map((it, i) => (i === idx ? { ...it, g: safeG } : it)));
    }
  };

  const updateToastPrefPart = (
    idx: number,
    part: 'flour' | 'liquid' | 'yeast',
    nextG: number
  ) => {
    const safeG = Math.max(0, trunc01(nextG));
    const pf = toastPrefs[idx];
    if (!pf) return;
    const resolved = toastStats.prefResolved[idx] || resolveToastPrefAmounts(pf, toastStats.mainFlourG);
    const oldG = part === 'flour' ? resolved.flourG : part === 'liquid' ? resolved.liquidG : resolved.yeastG;

    if (toastRatioLock && oldG > 0 && safeG > 0) {
      const base = getOrInitToastDragBase(`pref_${idx}_${part}`, oldG);
      const ratio = safeG / base.startG;
      setToastPrefs(
        base.prefs.map((item, i) => {
          const curR = resolveToastPrefAmounts(item, base.mainFlourG);
          if (i !== idx) {
            return {
              ...item,
              fg: Math.max(0, trunc01(curR.flourG * ratio)),
              lockF: true,
              lg: Math.max(0, trunc01(curR.liquidG * ratio)),
              lockL: true,
              yg: item.yeastKey ? Math.max(0, trunc01(curR.yeastG * ratio)) : 0,
              lockY: true,
              extras: curR.extras.map((ex) => ({ ...ex, g: Math.max(0, trunc01(ex.g * ratio)) })),
            };
          }
          return {
            ...item,
            fg: part === 'flour' ? safeG : Math.max(0, trunc01(curR.flourG * ratio)),
            lockF: true,
            lg: part === 'liquid' ? safeG : Math.max(0, trunc01(curR.liquidG * ratio)),
            lockL: true,
            yg: part === 'yeast' ? safeG : item.yeastKey ? Math.max(0, trunc01(curR.yeastG * ratio)) : 0,
            lockY: true,
            extras: curR.extras.map((ex) => ({ ...ex, g: Math.max(0, trunc01(ex.g * ratio)) })),
          };
        })
      );
      setToastItems(
        base.items.map((it) => ({ ...it, g: Math.max(0.1, trunc01(it.g * ratio)) }))
      );
      if (base.bakedW > 0) setToastBakedW(trunc01(base.bakedW * ratio));
    } else {
      toastDragBaseRef.current = null;
      setToastPrefs((prev) =>
        prev.map((item, i) => {
          if (i !== idx) return item;
          if (part === 'flour') return { ...item, fg: safeG, lockF: true };
          if (part === 'liquid') return { ...item, lg: safeG, lockL: true };
          return { ...item, yg: safeG, lockY: true };
        })
      );
    }
  };

  const addToastPref = (kind: string = 'tang') => {
    pushToastUndo(`添加${TOAST_KIND_LABEL[kind] || '种面'}`);
    const defaultHydro = kind === 'tang' ? 5 : kind === 'yudane' ? 2 : kind === 'pool' ? 1 : kind === 'biga' ? 0.6 : 1;
    const defaultYeast = kind === 'pool' || kind === 'biga' ? 'yeastDry' : '';
    const defaultPct = kind === 'tang' ? 10 : kind === 'yudane' ? 10 : kind === 'pool' ? 20 : kind === 'biga' ? 50 : 15;
    const baseFlour = toastStats.mainFlourG > 0 ? toastStats.mainFlourG : 250;
    const fg = Math.max(10, trunc01((baseFlour * defaultPct) / 100));
    const lg = Math.max(0, trunc01(fg * defaultHydro));
    const yg = defaultYeast ? Math.max(0.5, trunc01(fg * 0.01)) : 0;
    const newPf: ToastPref = {
      kind,
      name: TOAST_KIND_LABEL[kind] || '自定义种面',
      flourKey: 'breadflour',
      liquidKey: 'water',
      yeastKey: defaultYeast,
      pct: defaultPct,
      hydro: defaultHydro,
      lockF: true,
      fg,
      lockL: true,
      lg,
      lockY: true,
      yg,
      extras: [],
    };
    setToastPrefs((prev) => {
      const next = [...prev, newPf];
      setEditingPrefIdx(next.length - 1);
      syncToastTagFromPrefs(next);
      return next;
    });
    showToast(`已添加${newPf.name}`);
  };

  const syncToastTagFromPrefs = (prefs: ToastPref[]) => {
    if (prefs.length === 0) setToastTag('直接法');
    else if (prefs.length === 1) setToastTag(TOAST_KIND_LABEL[prefs[0].kind] || '种面');
    else setToastTag('双种面');
  };

  const updateToastPref = (idx: number, patch: Partial<ToastPref>) => {
    setToastPrefs((prev) => prev.map((pf, i) => (i === idx ? { ...pf, ...patch } : pf)));
  };

  const switchToastPrefKind = (idx: number, nextKind: string) => {
    const pf = toastPrefs[idx];
    if (!pf || pf.kind === nextKind) return;
    pushToastUndo(`切换种面为${TOAST_KIND_LABEL[nextKind] || nextKind}`);
    const defaultHydro =
      nextKind === 'tang' ? 5 : nextKind === 'yudane' ? 2 : nextKind === 'pool' ? 1 : nextKind === 'biga' ? 0.6 : (pf.hydro || 1);
    const defaultLabels = new Set(Object.values(TOAST_KIND_LABEL));
    const resolved = toastStats.prefResolved[idx] || resolveToastPrefAmounts(pf, toastStats.mainFlourG);
    const flourG = resolved.flourG > 0 ? resolved.flourG : Math.max(10, trunc01((toastStats.mainFlourG || 250) * 0.1));
    const nextLg = Math.max(0, trunc01(flourG * defaultHydro));
    const needsYeast = nextKind === 'pool' || nextKind === 'biga';
    const nextYeastKey = needsYeast ? (pf.yeastKey || 'yeastDry') : '';
    const nextYg = needsYeast
      ? (pf.yg && pf.yg > 0 ? pf.yg : Math.max(0.5, trunc01(flourG * 0.01)))
      : 0;
    const nextName = !pf.name || defaultLabels.has(pf.name.trim()) ? (TOAST_KIND_LABEL[nextKind] || pf.name) : pf.name;
    const nextPct = toastStats.mainFlourG > 0 ? trunc01((flourG * 100) / toastStats.mainFlourG) : pf.pct;
    setToastPrefs((prev) => {
      const next = prev.map((item, i) =>
        i === idx
          ? {
              ...item,
              kind: nextKind,
              name: nextName,
              hydro: defaultHydro,
              pct: nextPct,
              fg: item.lockF ? flourG : item.fg,
              lg: nextLg,
              lockL: true,
              yeastKey: nextYeastKey,
              yg: nextYg,
              lockY: true,
            }
          : item
      );
      syncToastTagFromPrefs(next);
      return next;
    });
    showToast(`已切换为${TOAST_KIND_LABEL[nextKind] || nextKind}并联动更新配比`);
  };

  const deleteToastPref = (idx: number) => {
    const target = toastPrefs[idx];
    pushToastUndo(`删除${target?.name || '种面'}`);
    setToastPrefs((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      syncToastTagFromPrefs(next);
      return next;
    });
    setEditingPrefIdx((cur) => (cur === idx ? null : cur !== null && cur > idx ? cur - 1 : cur));
    showToast(`已删除「${target?.name || '种面'}」`);
  };

  const addToastPrefExtra = (pfIdx: number) => {
    pushToastUndo('添加种面附加材料');
    setToastPrefs((prev) =>
      prev.map((pf, i) =>
        i === pfIdx
          ? { ...pf, extras: [...(pf.extras || []), { key: 'salt', g: 1 }] }
          : pf
      )
    );
  };

  const updateToastPrefExtra = (pfIdx: number, exIdx: number, patch: Partial<ToastPrefExtra>) => {
    setToastPrefs((prev) =>
      prev.map((pf, i) =>
        i === pfIdx
          ? {
              ...pf,
              extras: (pf.extras || []).map((ex, j) => (j === exIdx ? { ...ex, ...patch } : ex)),
            }
          : pf
      )
    );
  };

  const deleteToastPrefExtra = (pfIdx: number, exIdx: number) => {
    pushToastUndo('删除种面附加材料');
    setToastPrefs((prev) =>
      prev.map((pf, i) =>
        i === pfIdx
          ? { ...pf, extras: (pf.extras || []).filter((_, j) => j !== exIdx) }
          : pf
      )
    );
  };

  const scaleRecipe = (factor: number) => {
    if (mode === 'cn') {
      pushCnUndo(`缩放 ${factor}×`);
      setCnItems((prev) => prev.map((it) => ({ ...it, g: Math.max(0.1, trunc01(it.g * factor)) })));
      if (cnCookedW > 0) setCnCookedW((w) => trunc01(w * factor));
    } else {
      pushToastUndo(`缩放 ${factor}×`);
      setToastItems((prev) => prev.map((it) => ({ ...it, g: Math.max(0.1, trunc01(it.g * factor)) })));
      setToastPrefs((prev) =>
        prev.map((pf) => ({
          ...pf,
          fg: typeof pf.fg === 'number' ? Math.max(0, trunc01(pf.fg * factor)) : pf.fg,
          lg: typeof pf.lg === 'number' ? Math.max(0, trunc01(pf.lg * factor)) : pf.lg,
          yg: typeof pf.yg === 'number' ? Math.max(0, trunc01(pf.yg * factor)) : pf.yg,
          extras: pf.extras ? pf.extras.map((ex) => ({ ...ex, g: Math.max(0, trunc01(ex.g * factor)) })) : [],
        }))
      );
      if (toastBakedW > 0) setToastBakedW((w) => trunc01(w * factor));
    }
    showToast(`已按 ${factor}× 等比缩放`);
  };

  const openCnPicker = (stage: CnStage) => {
    setPickerStage(stage);
    setPickerCat(STAGE_DEFAULT_CAT[stage]);
    setPickerQuery('');
  };

  const openToastPicker = (cat?: string | null) => {
    setPickerStage('toast');
    setPickerCat(cat ?? null);
    setPickerQuery('');
  };

  const addCnItem = (key: string, stage: CnStage, grams: number) => {
    const ing = CN_LIB[key];
    if (!ing) return;
    const g = Math.max(0, grams);
    if (!(g > 0)) return;
    pushCnUndo(`添加${ing.n}`);
    const cnKeys = Object.keys(CN_LIB);
    setCnItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.key === key && normalizeStage(it.stage, CN_LIB[it.key]) === stage);
      if (existingIdx >= 0) {
        return prev.map((it, i) =>
          i === existingIdx ? { ...it, g: trunc01(it.g + g) } : it
        );
      }
      // 按食材库分类顺序落位：分类顺序 → 同分类内的库内顺序
      const rank = ingRank(ing.cat, key, CN_CAT_ORDER, cnKeys);
      const sameStage = prev.map((it, i) => ({ it, i })).filter((x) => normalizeStage(x.it.stage, CN_LIB[x.it.key]) === stage);
      const before = sameStage.find(({ it }) => {
        const r = ingRank(CN_LIB[it.key]?.cat, it.key, CN_CAT_ORDER, cnKeys);
        return r[0] > rank[0] || (r[0] === rank[0] && r[1] > rank[1]);
      });
      const pos = before ? before.i : sameStage.length ? sameStage[sameStage.length - 1].i + 1 : prev.length;
      return [...prev.slice(0, pos), { key, g, stage }, ...prev.slice(pos)];
    });
    showToast(`已添加「${ing.n}」到${stage}`);
  };

  const addToastItem = (key: string, grams: number) => {
    const ing = TOAST_LIB[key];
    if (!ing) return;
    const g = Math.max(0, grams);
    if (!(g > 0)) return;
    pushToastUndo(`添加${ing.n}`);
    const toastKeys = Object.keys(TOAST_LIB);
    setToastItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.key === key);
      if (existingIdx >= 0) {
        return prev.map((it, i) =>
          i === existingIdx ? { ...it, g: trunc01(it.g + g) } : it
        );
      }
      // 按食材库分类顺序落位：分类顺序 → 同分类内的库内顺序（先高筋粉、后低筋粉必定排在后面）
      const rank = ingRank(ing.cat, key, TOAST_CAT_ORDER, toastKeys);
      let pos = prev.length;
      for (let i = 0; i < prev.length; i++) {
        const r = ingRank(prev[i].cat || TOAST_LIB[prev[i].key]?.cat, prev[i].key, TOAST_CAT_ORDER, toastKeys);
        if (r[0] > rank[0] || (r[0] === rank[0] && r[1] > rank[1])) {
          pos = i;
          break;
        }
      }
      const created = { key, name: ing.n, cat: ing.cat, g, note: '' };
      return [...prev.slice(0, pos), created, ...prev.slice(pos)];
    });
    showToast(`已添加「${ing.n}」`);
  };

  const saveIngEdit = () => {
    if (!editIngTarget) return;
    const c = Math.max(0, parseFloat(editIngTarget.c) || 0);
    const p = Math.max(0, parseFloat(editIngTarget.p) || 0);
    const f = Math.max(0, parseFloat(editIngTarget.f) || 0);
    const na = Math.max(0, parseFloat(editIngTarget.na) || 0);
    const addedSugar = Math.max(0, parseFloat(editIngTarget.addedSugar) || 0);
    const g = Math.max(0.1, parseFloat(editIngTarget.g) || 10);
    const k = c * 4 + p * 4 + f * 9;

    const targetCat = editIngTarget.cat;
    // 备选营养：输入框留空 = 不覆盖（沿用参考值）；填了就按每 100g 记下来
    const microNum: Partial<MicroRef> = {};
    MICRO_KEYS.forEach((mk) => {
      const txt = (editIngTarget.micro || {})[mk];
      if (txt === undefined || String(txt).trim() === '') return;
      const v = parseFloat(txt);
      if (isFinite(v) && v >= 0) (microNum as any)[mk] = dishRound2(v);
    });
    const ov: IngOverride = editIngTarget.hasNa
      ? { c, p, f, na, addedSugar, g, k }
      : { c, p, f, addedSugar, g, k };
    if (targetCat !== editIngTarget.catBase) ov.cat = targetCat;
    if (Object.keys(microNum).length) ov.micro = microNum;

    if (targetCat === DISH_ING_CAT) {
      // 换成「成品熟重」：按当前每 100g 数值生成一份成品卡，原食材从食材库与选料里隐去
      const micro = microNum;
      const dish: DishItem = {
        id: `d_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: editIngTarget.name,
        kind: editIngTarget.mode,
        createdAt: Date.now(),
        cookedW: 100,
        kcal: Math.round(k),
        c: dishRound2(c),
        p: dishRound2(p),
        f: dishRound2(f),
        ...(editIngTarget.hasNa ? { na: Math.round(na) } : {}),
        ...(micro.fb !== undefined ? { fb: micro.fb } : {}),
        ...(micro.ca !== undefined ? { ca: micro.ca } : {}),
        ...(micro.fe !== undefined ? { fe: micro.fe } : {}),
        ...(micro.zn !== undefined ? { zn: micro.zn } : {}),
        ...(micro.kp !== undefined ? { k: micro.kp } : {}),
        ...(micro.mgo !== undefined ? { mgo: micro.mgo } : {}),
        ...(micro.vc !== undefined ? { vc: micro.vc } : {}),
        fromIng: { key: editIngTarget.key, mode: editIngTarget.mode, cat: editIngTarget.catBase },
      };
      setDishes((prev) => [dish, ...prev.filter((x) => !(x.name === dish.name && x.kind === dish.kind))]);
    }

    if (editIngTarget.hasNa) {
      setCnOverrides((prev) => ({
        ...prev,
        [editIngTarget.key]: ov,
      }));
    } else {
      setToastOverrides((prev) => ({
        ...prev,
        [editIngTarget.key]: ov,
      }));
    }
    showToast(
      targetCat === DISH_ING_CAT
        ? `已把「${editIngTarget.name}」换成成品熟重，到「成品熟重」分类里查看`
        : `已更新「${editIngTarget.name}」营养、分类与默认克重`,
    );
    setEditIngTarget(null);
  };

  // 删成品：若这张卡是从食材转来的，顺手把原食材放回原来的分类
  const deleteDish = (d: DishItem) => {
    setDishes((prev) => prev.filter((x) => x.id !== d.id));
    const from = d.fromIng;
    if (!from) {
      showToast('已删除该成品');
      return;
    }
    const dropCat = (prevOv: Record<string, IngOverride>): Record<string, IngOverride> => {
      const ov = prevOv[from.key];
      if (!ov) return prevOv;
      const nextOv: IngOverride = { ...ov };
      delete nextOv.cat;
      const next = { ...prevOv };
      if (Object.keys(nextOv).length === 0) delete next[from.key];
      else next[from.key] = nextOv;
      return next;
    };
    if (from.mode === 'cn') setCnOverrides(dropCat);
    else setToastOverrides(dropCat);
    showToast(`已删除成品，并把「${d.name}」放回「${from.cat}」`);
  };

  const resetIngOverride = () => {
    if (!editIngTarget) return;
    if (editIngTarget.hasNa) {
      setCnOverrides((prev) => {
        const next = { ...prev };
        delete next[editIngTarget.key];
        return next;
      });
    } else {
      setToastOverrides((prev) => {
        const next = { ...prev };
        delete next[editIngTarget.key];
        return next;
      });
    }
    showToast(`已恢复「${editIngTarget.name}」默认值`);
    setEditIngTarget(null);
  };

  // ===== 食材库：创建自定义食材 / 原料 =====
  const openCreateIng = () => {
    const cats = mode === 'cn' ? CN_CAT_ORDER : TOAST_CAT_ORDER;
    setCreateIngTarget({
      n: '',
      cat: cats[0] || '',
      c: '',
      p: '',
      f: '',
      na: '',
      addedSugar: '',
      g: '100',
      w: '0',
      stage: '主料',
      liq: false,
      salt: false,
      sugar: false,
      flour: false,
      fat: false,
      yeast: false,
    });
  };

  const saveCreateIng = () => {
    if (!createIngTarget) return;
    const name = createIngTarget.n.trim();
    if (!name) {
      showToast('请先填写食材名称');
      return;
    }
    const c = Math.max(0, parseFloat(createIngTarget.c) || 0);
    const p = Math.max(0, parseFloat(createIngTarget.p) || 0);
    const f = Math.max(0, parseFloat(createIngTarget.f) || 0);
    const na = Math.max(0, parseFloat(createIngTarget.na) || 0);
    const addedSugarRaw = createIngTarget.addedSugar.trim();
    const addedSugar = addedSugarRaw === '' ? undefined : Math.max(0, parseFloat(addedSugarRaw) || 0);
    const g = Math.max(0.1, parseFloat(createIngTarget.g) || 100);
    const w = Math.min(100, Math.max(0, parseFloat(createIngTarget.w) || 0));
    const k = c * 4 + p * 4 + f * 9;
    const ts = Date.now();
    if (mode === 'cn') {
      const item: CnIng = {
        k_id: `cn_lib_custom_${ts}`,
        n: name,
        cat: createIngTarget.cat,
        w,
        f,
        c,
        p,
        k,
        na,
        g,
        stage: createIngTarget.stage,
        main: createIngTarget.stage === '主料',
        salt: createIngTarget.salt,
        sugar: createIngTarget.sugar,
        liq: createIngTarget.liq,
        addedSugar,
      };
      setCnLibCustom((prev) => [...prev, item]);
    } else {
      const item: ToastIng = {
        k_id: `toast_lib_custom_${ts}`,
        n: name,
        cat: createIngTarget.cat,
        w,
        f,
        c,
        p,
        k,
        g,
        flour: createIngTarget.flour,
        liq: createIngTarget.liq,
        sugar: createIngTarget.sugar,
        fat: createIngTarget.fat,
        salt: createIngTarget.salt,
        yeast: createIngTarget.yeast,
        addedSugar,
      };
      setToastLibCustom((prev) => [...prev, item]);
    }
    showToast(`已创建「${name}」，可在食材库点按加入配方`);
    setCreateIngTarget(null);
    setPantrySearch('');
  };

  const deleteCustomIng = (key: string, name: string) => {
    if (key.startsWith('cn_lib_custom_')) {
      setCnLibCustom((prev) => prev.filter((i) => i.k_id !== key));
      setCnOverrides((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } else if (key.startsWith('toast_lib_custom_')) {
      setToastLibCustom((prev) => prev.filter((i) => i.k_id !== key));
      setToastOverrides((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } else {
      return;
    }
    showToast(`已删除「${name}」`);
    setEditIngTarget(null);
  };

  const performSwap = (toKey: string) => {
    if (swapIdx === null) return;
    if (mode === 'cn') {
      const srcItem = cnItems[swapIdx];
      const srcIng = srcItem ? CN_LIB[srcItem.key] : undefined;
      const dstIng = CN_LIB[toKey];
      if (!srcItem || !srcIng || !dstIng) return;
      let newG = srcItem.g;
      const srcK = ingKcalPer100(srcIng), dstK = ingKcalPer100(dstIng);
      const srcS = getAddedSugarPer100(srcIng), dstS = getAddedSugarPer100(dstIng);
      if (swapMode === 'kcal' && srcK > 0 && dstK > 0) newG = (srcItem.g * srcK) / dstK;
      if (swapMode === 'water' && srcIng.w > 0 && dstIng.w > 0) newG = (srcItem.g * srcIng.w) / dstIng.w;
      if (swapMode === 'fat' && srcIng.f > 0 && dstIng.f > 0) newG = (srcItem.g * srcIng.f) / dstIng.f;
      if (swapMode === 'sugar' && srcS > 0 && dstS > 0) newG = (srcItem.g * srcS) / dstS;
      else if (swapMode === 'sugar' && srcIng.c > 0 && dstIng.c > 0) newG = (srcItem.g * srcIng.c) / dstIng.c;
      pushCnUndo(`替换${srcIng.n}`);
      const safeG = Math.max(0.1, trunc01(newG));
      setCnItems((prev) =>
        prev.map((it, i) => (i === swapIdx ? { key: toKey, g: safeG, stage: it.stage } : it))
      );
      showToast(`已替换为 ${dstIng.n} (${fmt01(safeG)}g)`);
    } else {
      const srcItem = toastItems[swapIdx];
      const srcIng = srcItem ? TOAST_LIB[srcItem.key] : undefined;
      const dstIng = TOAST_LIB[toKey];
      if (!srcItem || !srcIng || !dstIng) return;
      let newG = srcItem.g;
      const srcK = ingKcalPer100(srcIng), dstK = ingKcalPer100(dstIng);
      const srcS = getAddedSugarPer100(srcIng), dstS = getAddedSugarPer100(dstIng);
      if (swapMode === 'kcal' && srcK > 0 && dstK > 0) newG = (srcItem.g * srcK) / dstK;
      if (swapMode === 'water' && srcIng.w > 0 && dstIng.w > 0) newG = (srcItem.g * srcIng.w) / dstIng.w;
      if (swapMode === 'fat' && srcIng.f > 0 && dstIng.f > 0) newG = (srcItem.g * srcIng.f) / dstIng.f;
      if (swapMode === 'sugar' && srcS > 0 && dstS > 0) newG = (srcItem.g * srcS) / dstS;
      else if (swapMode === 'sugar' && srcIng.c > 0 && dstIng.c > 0) newG = (srcItem.g * srcIng.c) / dstIng.c;
      pushToastUndo(`替换${srcIng.n}`);
      const safeG = Math.max(0.1, trunc01(newG));
      setToastItems((prev) =>
        prev.map((it, i) =>
          i === swapIdx ? { key: toKey, name: dstIng.n, cat: dstIng.cat, g: safeG, note: it.note } : it
        )
      );
      showToast(`已替换为 ${dstIng.n} (${fmt01(safeG)}g)`);
    }
    setSwapIdx(null);
  };

  const handleTempSaveRecipe = () => {
    const ts = Date.now();
    if (mode === 'cn') {
      const payload = {
        name: cnName,
        tag: cnTag,
        items: cnItems.map((it) => ({ ...it })),
        steps: cnSteps,
        note: cnNote,
        tips: cnTips,
        cookedW: cnCookedW,
        splits: cnSplits,
        rawW: cnStats.rawW,
        kcal: cnStats.totalKcal,
        ts,
      };
      setTempCnDraft(payload);
      try { localStorage.setItem('rm_temp_cn', JSON.stringify(payload)); } catch {}
    } else {
      const payload = {
        name: toastName,
        tag: toastTag,
        items: toastItems.map((it) => ({ ...it })),
        prefs: cloneToastPrefs(toastPrefs),
        note: toastNote,
        boxes: toastBoxes,
        boxSize: toastBoxSize,
        slices: toastSlices,
        bakedW: toastBakedW,
        doughG: toastStats.doughG,
        kcal: toastStats.totalKcal,
        ts,
      };
      setTempToastDraft(payload);
      try { localStorage.setItem('rm_temp_toast', JSON.stringify(payload)); } catch {}
    }
    showToast('已保存到临时配方区');
  };

  const handleLoadTempRecipe = () => {
    if (mode === 'cn' && tempCnDraft) {
      pushCnUndo('载入临时配方');
      setCnName(tempCnDraft.name);
      setCnTag(tempCnDraft.tag);
      setCnItems(tempCnDraft.items.map((it) => ({ ...it })));
      setCnSteps(tempCnDraft.steps || []);
      setCnNote(tempCnDraft.note || '');
      setCnTips(tempCnDraft.tips || []);
      setCnCookedW(tempCnDraft.cookedW || 0);
      setCnSplits(tempCnDraft.splits || 1);
      showToast(`已载入临时配方「${tempCnDraft.name}」`);
    } else if (mode === 'toast' && tempToastDraft) {
      pushToastUndo('载入临时配方');
      setToastName(tempToastDraft.name);
      setToastTag(tempToastDraft.tag);
      setToastItems(tempToastDraft.items.map((it) => ({ ...it })));
      setToastPrefs(cloneToastPrefs(tempToastDraft.prefs || []));
      setToastNote(tempToastDraft.note || '');
      setToastBoxes(tempToastDraft.boxes || 2);
      setToastSlices(tempToastDraft.slices || 19);
      setToastBakedW(tempToastDraft.bakedW || 0);
      showToast(`已载入临时配方「${tempToastDraft.name}」`);
    }
  };

  const handleClearTempRecipe = () => {
    if (mode === 'cn') {
      setTempCnDraft(null);
      try { localStorage.removeItem('rm_temp_cn'); } catch {}
    } else {
      setTempToastDraft(null);
      try { localStorage.removeItem('rm_temp_toast'); } catch {}
    }
    showToast('已清除临时配方');
  };

  const handleRestoreInitialRecipe = () => {
    if (mode === 'cn') {
      const preset = CN_PRESETS.find((p) => p.name === cnName);
      if (preset) {
        pushCnUndo('恢复初始化');
        loadCnRecipe(preset);
        showToast(`已恢复「${preset.name}」初始配方`);
        return;
      }
    } else {
      const preset = TOAST_PRESETS.find((p) => p.name === toastName);
      if (preset) {
        pushToastUndo('恢复初始化');
        loadToastRecipe(preset);
        showToast(`已恢复「${preset.name}」初始配方`);
        return;
      }
    }
    setShowResetConfirm(true);
  };

  const confirmResetBlank = () => {
    if (mode === 'cn') {
      pushCnUndo('重置空白');
      setCnName('新建中餐配方');
      setCnTag('空白配方');
      setCnItems([]);
      setCnSteps([]);
      setCnNote('');
      setCnTips([]);
      setCnCookedW(0);
      setCnSplits(1);
    } else {
      pushToastUndo('重置空白');
      setToastName('新建吐司配方');
      setToastTag('空白配方');
      setToastItems([]);
      setToastPrefs([]);
      setEditingPrefIdx(null);
      setToastNote('');
      setToastBakedW(0);
    }
    setShowResetConfirm(false);
    showToast('已重置为空白配方');
  };

  // 「新建配方」：先选类型，再直接跳进该模式的空白配方页（原草稿进撤销栈）
  const startNewRecipe = (m: AppMode) => {
    if (m === 'cn') {
      pushCnUndo('新建空白中餐');
      setCnName('新建中餐配方');
      setCnTag('空白配方');
      setCnItems([]);
      setCnSteps([]);
      setCnNote('');
      setCnTips([]);
      setCnCookedW(0);
      setCnSplits(1);
    } else {
      pushToastUndo('新建空白烘焙');
      setToastName('新建吐司配方');
      setToastTag('空白配方');
      setToastItems([]);
      setToastPrefs([]);
      setEditingPrefIdx(null);
      setToastNote('');
      setToastBakedW(0);
    }
    setPickerStage(null);
    setMode(m);
    if (pantrySub !== 'dish') setPantrySub(m);
    setCatalogFilter('全部');
    setTab('recipe');
    setRecipeSub('recipe');
    setShowNewRecipePick(false);
    window.scrollTo({ top: 0 });
    showToast(m === 'cn' ? '已新建中餐配方' : '已新建烘焙配方');
  };

  const saveRecipeAsNew = (clean: string) => {
    if (!clean) return;
    if (mode === 'cn') {
      const rec: CnRecipe = {
        id: `cn_custom_${Date.now()}`,
        name: clean,
        tag: cnTag || '自建配方',
        seasonName: '自建',
        cookedW: cnCookedW,
        splits: cnSplits,
        note: cnNote,
        tips: cnTips,
        items: cnItems.map((it) => ({ ...it })),
        steps: cnSteps,
        isCustom: true,
      };
      setCnCustom((prev) => [rec, ...prev]);
      setCnName(clean);
    } else {
      const rec: ToastRecipe = {
        id: `toast_custom_${Date.now()}`,
        name: clean,
        cat: 'custom',
        tag: '自建',
        desc: toastNote || `总粉 ${fmtInt(toastStats.flourG)}g · 含水 ${fmt01(toastStats.hydrationPct)}%`,
        boxes: toastBoxes,
        items: toastItems.map((it) => ({ ...it })),
        prefs: cloneToastPrefs(toastPrefs),
        isCustom: true,
      };
      setToastCustom((prev) => [rec, ...prev]);
      setToastName(clean);
    }
    setCatalogSort('time');
    setCatalogSortDir('desc');
  };

  // 覆盖老配方：只按「同名」匹配，不再让用户从全局列表里挑
  const startCoverOldRecipe = () => {
    const curName = (mode === 'cn' ? cnName : toastName).trim();
    if (!curName) {
      showToast('当前配方还没名字，先在标题里起个名再覆盖');
      return;
    }
    const pool =
      mode === 'cn'
        ? [...cnCustom, ...CN_PRESETS.map((p) => cnPresetEdits[p.id] || p)]
        : [...toastCustom, ...TOAST_PRESETS.map((p) => toastPresetEdits[p.id] || p)];
    const hit = pool.find((r) => (r.name || '').trim() === curName);
    if (!hit) {
      showToast(`目录里没有叫「${curName}」的配方，无法覆盖`);
      return;
    }
    setCoverTargetId(hit.id);
    setCoverRenameOpen(false);
    setCoverRenameInput(`${curName} 副本`);
    setShowCoverModal(true);
  };

  const confirmCoverOldRecipe = () => {
    const id = coverTargetId;
    if (!id) { showToast('没找到同名配方，请先在目录里建一条同名配方'); return; }
    if (mode === 'cn') {
      const base = [...cnCustom, ...CN_PRESETS.map((p) => cnPresetEdits[p.id] || p)].find((r) => r.id === id);
      if (!base) { showToast('未找到目标配方'); return; }
      const rec: CnRecipe = {
        ...base,
        cookedW: cnCookedW,
        splits: cnSplits,
        note: cnNote,
        tips: cnTips,
        items: cnItems.map((it) => ({ ...it })),
        steps: cnSteps,
      };
      if (cnCustom.some((r) => r.id === id)) setCnCustom((prev) => prev.map((r) => (r.id === id ? rec : r)));
      else setCnPresetEdits((prev) => ({ ...prev, [id]: rec }));
    } else {
      const base = [...toastCustom, ...TOAST_PRESETS.map((p) => toastPresetEdits[p.id] || p)].find((r) => r.id === id);
      if (!base) { showToast('未找到目标配方'); return; }
      const rec: ToastRecipe = {
        ...base,
        boxes: toastBoxes,
        items: toastItems.map((it) => ({ ...it })),
        prefs: cloneToastPrefs(toastPrefs),
        desc: toastNote || base.desc,
      };
      if (toastCustom.some((r) => r.id === id)) setToastCustom((prev) => prev.map((r) => (r.id === id ? rec : r)));
      else setToastPresetEdits((prev) => ({ ...prev, [id]: rec }));
    }
    setShowCoverModal(false);
    showToast('已按官方原始配方覆盖录入');
  };

  const loadCnRecipe = (r: CnRecipe) => {
    setCnName(r.name);
    setCnTag(r.tag);
    setCnItems(r.items.map((it) => ({ key: it.key, g: it.g, stage: normalizeStage(it.stage, CN_LIB[it.key]) })));
    setCnSteps(r.steps || []);
    setCnNote(r.note || '');
    setCnTips(r.tips || []);
    setCnCookedW(r.cookedW || 0);
    setCnSplits(r.splits || 3);
    setCnUndoStack([]);
    setTab('recipe');
    window.scrollTo({ top: 0 });
    showToast(`已载入「${r.name}」`);
  };

  const loadToastRecipe = (r: ToastRecipe) => {
    const clonedPrefs = cloneToastPrefs(r.prefs || []);
    let mainDough = 0;
    let mainFlour = 0;
    r.items.forEach((it) => {
      const g = Math.max(0, it.g);
      mainDough += g;
      if (TOAST_LIB[it.key]?.flour) mainFlour += g;
    });
    const prefDough = clonedPrefs.reduce((sum, pf) => sum + resolveToastPrefAmounts(pf, mainFlour).totalG, 0);
    const totalDough = mainDough + prefDough;
    const isSingleBox = totalDough > 0 && totalDough < 750;
    const nextBoxes = isSingleBox ? 1 : 2;
    const nextSlices = isSingleBox ? 9.5 : 19;

    setToastName(r.name);
    setToastTag(r.tag);
    setToastItems(r.items.map((it) => ({ ...it })));
    setToastPrefs(clonedPrefs);
    setEditingPrefIdx(null);
    setToastNote(r.desc || '');
    setToastBoxes(nextBoxes);
    setToastSlices(nextSlices);
    setToastBakedW(0);
    setToastUndoStack([]);
    setTab('recipe');
    window.scrollTo({ top: 0 });
    showToast(`已载入「${r.name}」（默认 ${nextBoxes} 盒 · ${nextSlices} 片）`);
  };

  // ======================== GROUPED CN ITEMS ========================

  const cnGrouped = useMemo(() => {
    const map: Record<CnStage, { idx: number; item: CnRecipeItem }[]> = {
      主料: [], 腌料: [], 碗汁: [], 油: [],
    };
    cnItems.forEach((item, idx) => {
      const s = normalizeStage(item.stage, CN_LIB[item.key]);
      map[s].push({ idx, item });
    });
    return map;
  }, [cnItems, CN_LIB]);

  const missingQuickStages = useMemo(
    () => CN_QUICK_STAGES.filter((sg) => cnGrouped[sg].length === 0),
    [cnGrouped]
  );

  // 烘焙材料按食材库分类分组展示
  const toastGrouped = useMemo(() => {
    const map: Record<string, { idx: number; item: ToastRecipeItem }[]> = {};
    TOAST_CAT_ORDER.forEach((cat) => {
      map[cat] = [];
    });
    toastItems.forEach((item, idx) => {
      const cat = item.cat || TOAST_LIB[item.key]?.cat || '其他';
      if (!map[cat]) map[cat] = [];
      map[cat].push({ idx, item });
    });
    const order = [...TOAST_CAT_ORDER, ...Object.keys(map).filter((c) => !TOAST_CAT_ORDER.includes(c))];
    return order.map((cat) => ({ cat, rows: map[cat] || [] })).filter((g) => g.rows.length > 0);
  }, [toastItems, TOAST_LIB]);

  const missingQuickCats = useMemo(
    () => TOAST_QUICK_CATS.filter((cat) => !toastItems.some((it) => (it.cat || TOAST_LIB[it.key]?.cat) === cat)),
    [toastItems, TOAST_LIB]
  );

  // ======================== RENDER HELPERS ========================

  const activeStats = mode === 'cn' ? cnStats : toastStats;
  const macroPieData = [
    { name: '碳水', value: Math.max(0.1, Number(activeStats.carbPct.toFixed(1))), color: '#A855F7' },
    { name: '蛋白', value: Math.max(0.1, Number(activeStats.protPct.toFixed(1))), color: '#F5D022' },
    { name: '脂肪', value: Math.max(0.1, Number(activeStats.fatPct.toFixed(1))), color: '#FF9F0A' },
  ];
  // 配方页碳蛋脂配色与摄入页统一（紫/黄/橙），浅底文字用同色系加深墨色保证可读
  const macroInk = (c: string) =>
    c === '#A855F7' ? '#7E22CE' : c === '#F5D022' ? '#A16207' : c === '#FF9F0A' ? '#C2410C' : c;
  const topContrib = activeStats.contrib.slice(0, 7).map((c) => ({
    name: c.name.length > 6 ? `${c.name.slice(0, 6)}…` : c.name,
    kcal: Math.round(c.kcal),
  }));

  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  // Track per-item modification timestamps (Last-Write-Wins merge across phone & web)
  const [metaUpdatedAt, setMetaUpdatedAt] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('rm_updated_at');
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const [metaDeletedAt, setMetaDeletedAt] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('rm_deleted_at');
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const prevSyncSnapRef = useRef<Record<string, string> | null>(null);
  const suppressMetaTrackRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem('rm_updated_at', JSON.stringify(metaUpdatedAt));
    } catch {}
  }, [metaUpdatedAt]);

  useEffect(() => {
    try {
      localStorage.setItem('rm_deleted_at', JSON.stringify(metaDeletedAt));
    } catch {}
  }, [metaDeletedAt]);

  useEffect(() => {
    const snap: Record<string, string> = {};
    cnCustom.forEach((r) => { snap[`cnCustom:${r.id}`] = JSON.stringify(r); });
    toastCustom.forEach((r) => { snap[`toastCustom:${r.id}`] = JSON.stringify(r); });
    Object.entries(cnOverrides).forEach(([k, v]) => { snap[`cnOvr:${k}`] = JSON.stringify(v); });
    Object.entries(toastOverrides).forEach(([k, v]) => { snap[`toastOvr:${k}`] = JSON.stringify(v); });
    Object.entries(cnPresetEdits).forEach(([k, v]) => { snap[`cnPreset:${k}`] = JSON.stringify(v); });
    Object.entries(toastPresetEdits).forEach(([k, v]) => { snap[`toastPreset:${k}`] = JSON.stringify(v); });
    cnLibCustom.forEach((i) => { snap[`cnLibCustom:${i.k_id}`] = JSON.stringify(i); });
    toastLibCustom.forEach((i) => { snap[`toastLibCustom:${i.k_id}`] = JSON.stringify(i); });
    intakeLog.forEach((e) => { snap[`intake:${e.id}`] = JSON.stringify(e); });
    snap.intakeGoal = JSON.stringify(intakeGoal);
    snap.bodyProfile = JSON.stringify(bodyProfile);
    dishes.forEach((d) => { snap[`dish:${d.id}`] = JSON.stringify(d); });
    bodyRecords.forEach((r) => { snap[`body:${r.date}`] = JSON.stringify(r); });
    snap.bodyParams = JSON.stringify(bodyParams);
    if (tempCnDraft) snap.tempCnDraft = JSON.stringify(tempCnDraft);
    if (tempToastDraft) snap.tempToastDraft = JSON.stringify(tempToastDraft);

    if (prevSyncSnapRef.current === null || suppressMetaTrackRef.current) {
      prevSyncSnapRef.current = snap;
      suppressMetaTrackRef.current = false;
      return;
    }

    const prev = prevSyncSnapRef.current;
    const now = Date.now();
    const updatedKeys: string[] = [];
    const deletedKeys: string[] = [];
    const allKeys = new Set([...Object.keys(prev), ...Object.keys(snap)]);
    allKeys.forEach((k) => {
      if (k in prev && !(k in snap)) {
        deletedKeys.push(k);
      } else if (prev[k] !== snap[k]) {
        updatedKeys.push(k);
      }
    });
    prevSyncSnapRef.current = snap;

    if (updatedKeys.length > 0) {
      setMetaUpdatedAt((old) => {
        const next = { ...old };
        updatedKeys.forEach((k) => { next[k] = now; });
        return next;
      });
      setMetaDeletedAt((old) => {
        let dirty = false;
        const next = { ...old };
        updatedKeys.forEach((k) => {
          if (k in next) {
            delete next[k];
            dirty = true;
          }
        });
        return dirty ? next : old;
      });
    }
    if (deletedKeys.length > 0) {
      setMetaDeletedAt((old) => {
        const next = { ...old };
        deletedKeys.forEach((k) => { next[k] = now; });
        return next;
      });
    }
  }, [cnCustom, toastCustom, cnOverrides, toastOverrides, cnPresetEdits, toastPresetEdits, cnLibCustom, toastLibCustom, intakeLog, intakeGoal, bodyProfile, bodyRecords, bodyParams, dishes, tempCnDraft, tempToastDraft]);

  const exportJsonStr = useMemo(
    () =>
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          metaUpdatedAt,
          metaDeletedAt,
          cnCustom,
          toastCustom,
          cnOverrides,
          toastOverrides,
          cnPresetEdits,
          toastPresetEdits,
          cnLibCustom,
          toastLibCustom,
          intakeLog,
          intakeGoal,
          bodyProfile,
          bodyRecords,
          bodyParams,
          dishes,
          tempCnDraft,
          tempToastDraft,
        },
        null,
        2
      ),
    [metaUpdatedAt, metaDeletedAt, cnCustom, toastCustom, cnOverrides, toastOverrides, cnPresetEdits, toastPresetEdits, cnLibCustom, toastLibCustom, intakeLog, intakeGoal, bodyProfile, bodyRecords, bodyParams, dishes, tempCnDraft, tempToastDraft]
  );

  // Merge imported backup with local data using Last-Write-Wins (with deletion tombstones)
  const applyBackupObject = (parsed: Record<string, unknown>, opts?: { forceBody?: boolean }) => {
    const forceBody = !!opts?.forceBody;
    const incomingMeta =
      parsed.metaUpdatedAt && typeof parsed.metaUpdatedAt === 'object'
        ? (parsed.metaUpdatedAt as Record<string, number>)
        : {};
    const incomingDeleted =
      parsed.metaDeletedAt && typeof parsed.metaDeletedAt === 'object'
        ? (parsed.metaDeletedAt as Record<string, number>)
        : {};
    const fallbackIncomingTs =
      typeof parsed.exportedAt === 'string' ? Date.parse(parsed.exportedAt) || 0 : 0;

    const getLocalTs = (key: string) => Number(metaUpdatedAt[key] || 0);
    const getIncomingTs = (key: string) => Number(incomingMeta[key] ?? fallbackIncomingTs ?? 0);

    const nextMeta: Record<string, number> = { ...metaUpdatedAt };
    const nextDeleted: Record<string, number> = { ...metaDeletedAt };
    Object.entries(incomingDeleted).forEach(([k, v]) => {
      const ts = Number(v || 0);
      if (ts > (nextDeleted[k] || 0)) nextDeleted[k] = ts;
    });
    let updatedCount = 0;
    let overCount = 0;
    let addedCount = 0;
    let keptLocal = 0;
    let droppedLocal = 0;
    let bodyRecTouched = 0;
    let bodyRemoteCount = 0;
    let bodyParamsApplied = false;

    const isDeletedAfter = (mk: string, itemTs: number) => Number(nextDeleted[mk] || 0) > itemTs;

    const mergeById = <T extends { id: string }>(prefix: string, localArr: T[], incArr: T[]): T[] => {
      const map = new Map<string, T>();
      localArr.forEach((item) => {
        const mk = `${prefix}:${item.id}`;
        if (!isDeletedAfter(mk, getLocalTs(mk))) {
          map.set(item.id, item);
        } else {
          updatedCount++;
          droppedLocal++;
        }
      });
      incArr.forEach((item) => {
        const mk = `${prefix}:${item.id}`;
        const incTs = getIncomingTs(mk);
        if (isDeletedAfter(mk, incTs)) return;
        if (!map.has(item.id)) {
          map.set(item.id, item);
          nextMeta[mk] = Math.max(incTs, getLocalTs(mk));
          delete nextDeleted[mk];
          updatedCount++;
          addedCount++;
        } else if (incTs >= getLocalTs(mk)) {
          map.set(item.id, item);
          nextMeta[mk] = Math.max(incTs, getLocalTs(mk));
          delete nextDeleted[mk];
          updatedCount++;
          overCount++;
        } else {
          keptLocal++;
        }
      });
      return Array.from(map.values());
    };

    const mergeLibByKey = <T extends { k_id: string }>(prefix: string, localArr: T[], incArr: T[]): T[] => {
      const map = new Map<string, T>();
      localArr.forEach((item) => {
        const mk = `${prefix}:${item.k_id}`;
        if (!isDeletedAfter(mk, getLocalTs(mk))) {
          map.set(item.k_id, item);
        } else {
          updatedCount++;
          droppedLocal++;
        }
      });
      incArr.forEach((item) => {
        const mk = `${prefix}:${item.k_id}`;
        const incTs = getIncomingTs(mk);
        if (isDeletedAfter(mk, incTs)) return;
        if (!map.has(item.k_id)) {
          map.set(item.k_id, item);
          nextMeta[mk] = Math.max(incTs, getLocalTs(mk));
          delete nextDeleted[mk];
          updatedCount++;
          addedCount++;
        } else if (incTs >= getLocalTs(mk)) {
          map.set(item.k_id, item);
          nextMeta[mk] = Math.max(incTs, getLocalTs(mk));
          delete nextDeleted[mk];
          updatedCount++;
          overCount++;
        } else {
          keptLocal++;
        }
      });
      return Array.from(map.values());
    };

    const mergeRecord = <T,>(prefix: string, localRec: Record<string, T>, incRec: Record<string, T>): Record<string, T> => {
      const out: Record<string, T> = {};
      Object.entries(localRec).forEach(([k, v]) => {
        const mk = `${prefix}:${k}`;
        if (!isDeletedAfter(mk, getLocalTs(mk))) {
          out[k] = v;
        } else {
          updatedCount++;
          droppedLocal++;
        }
      });
      Object.entries(incRec).forEach(([k, v]) => {
        const mk = `${prefix}:${k}`;
        const incTs = getIncomingTs(mk);
        if (isDeletedAfter(mk, incTs)) return;
        if (!(k in out)) {
          out[k] = v;
          nextMeta[mk] = Math.max(incTs, getLocalTs(mk));
          delete nextDeleted[mk];
          updatedCount++;
          addedCount++;
        } else if (incTs >= getLocalTs(mk)) {
          out[k] = v;
          nextMeta[mk] = Math.max(incTs, getLocalTs(mk));
          delete nextDeleted[mk];
          updatedCount++;
          overCount++;
        } else {
          keptLocal++;
        }
      });
      return out;
    };

    suppressMetaTrackRef.current = true;
    if (Array.isArray(parsed.cnCustom)) {
      setCnCustom(mergeById('cnCustom', cnCustom, parsed.cnCustom as CnRecipe[]));
    }
    if (Array.isArray(parsed.toastCustom)) {
      setToastCustom(mergeById('toastCustom', toastCustom, parsed.toastCustom as ToastRecipe[]));
    }
    if (parsed.cnOverrides && typeof parsed.cnOverrides === 'object') {
      setCnOverrides(mergeRecord('cnOvr', cnOverrides, parsed.cnOverrides as Record<string, IngOverride>));
    }
    if (parsed.toastOverrides && typeof parsed.toastOverrides === 'object') {
      setToastOverrides(mergeRecord('toastOvr', toastOverrides, parsed.toastOverrides as Record<string, IngOverride>));
    }
    if (parsed.cnPresetEdits && typeof parsed.cnPresetEdits === 'object') {
      setCnPresetEdits(mergeRecord('cnPreset', cnPresetEdits, parsed.cnPresetEdits as Record<string, CnRecipe>));
    }    if (parsed.toastPresetEdits && typeof parsed.toastPresetEdits === 'object') {
      setToastPresetEdits(mergeRecord('toastPreset', toastPresetEdits, parsed.toastPresetEdits as Record<string, ToastRecipe>));
    }
    if (Array.isArray(parsed.cnLibCustom)) {
      setCnLibCustom(mergeLibByKey('cnLibCustom', cnLibCustom, parsed.cnLibCustom as CnIng[]));
    }
    if (Array.isArray(parsed.toastLibCustom)) {
      setToastLibCustom(mergeLibByKey('toastLibCustom', toastLibCustom, parsed.toastLibCustom as ToastIng[]));
    }
    if (Array.isArray(parsed.intakeLog)) {
      setIntakeLog(mergeById('intake', intakeLog, parsed.intakeLog as IntakeEntry[]));
    }
    if (Array.isArray(parsed.dishes)) {
      setDishes(mergeById('dish', dishes, parsed.dishes as DishItem[]));
    }
    if (Array.isArray(parsed.bodyRecords) && bodySyncOn) {
      const incArr = parsed.bodyRecords as BodyRecord[];
      bodyRemoteCount = incArr.length;
      const map = new Map<string, BodyRecord>();
      bodyRecords.forEach((item) => {
        const mk = `body:${item.date}`;
        if (!isDeletedAfter(mk, item.updatedAt || 0)) map.set(item.date, item);
      });
      incArr.forEach((item) => {
        const mk = `body:${item.date}`;
        // 远端条目可能不带 updatedAt（早期数据/种子数据）：依次退回远端 meta、远端导出时间
        const incTs = item.updatedAt || getIncomingTs(mk) || fallbackIncomingTs;
        const cur = map.get(item.date);
        const curTs = cur ? cur.updatedAt || getLocalTs(mk) || 0 : -1;
        if (isDeletedAfter(mk, incTs)) return;
        if (!cur || forceBody || incTs >= curTs) {
          map.set(item.date, { ...item, updatedAt: incTs });
          nextMeta[mk] = Math.max(incTs, curTs > 0 ? curTs : 0);
          delete nextDeleted[mk];
          updatedCount++;
          bodyRecTouched++;
          if (!cur) addedCount++;
          else overCount++;
        } else {
          keptLocal++;
        }
      });
      setBodyRecords(Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date)));
    }
    if (parsed.bodyParams && typeof parsed.bodyParams === 'object' && bodySyncOn) {
      const incTs = getIncomingTs('bodyParams') || fallbackIncomingTs;
      if (!isDeletedAfter('bodyParams', incTs) && incTs < getLocalTs('bodyParams') && !forceBody) keptLocal++;
      if (!isDeletedAfter('bodyParams', incTs) && (forceBody || incTs >= getLocalTs('bodyParams'))) {
        setBodyParams({ ...BODY_DEFAULT_PARAMS, ...(parsed.bodyParams as Partial<BodyParams>) });
        nextMeta.bodyParams = Math.max(incTs, getLocalTs('bodyParams'));
        delete nextDeleted.bodyParams;
        updatedCount++;
        overCount++;
        bodyParamsApplied = true;
      }
    }
    if (parsed.intakeGoal && typeof parsed.intakeGoal === 'object') {
      const gg = parsed.intakeGoal as Record<string, unknown>;
      const incTs = getIncomingTs('intakeGoal');
      if (!isDeletedAfter('intakeGoal', incTs) && incTs < getLocalTs('intakeGoal')) keptLocal++;
      if (!isDeletedAfter('intakeGoal', incTs)) {
        setIntakeGoal({
          kcal: Number(gg.kcal) || EMPTY_INTAKE_GOAL.kcal,
          c: Number(gg.c) || EMPTY_INTAKE_GOAL.c,
          p: Number(gg.p) || EMPTY_INTAKE_GOAL.p,
          f: Number(gg.f) || EMPTY_INTAKE_GOAL.f,
          fb: Number(gg.fb) || EMPTY_INTAKE_GOAL.fb,
          sg: Number(gg.sg) || EMPTY_INTAKE_GOAL.sg,
          na: Number(gg.na) || EMPTY_INTAKE_GOAL.na,
          ca: Number(gg.ca) || EMPTY_INTAKE_GOAL.ca,
          fe: Number(gg.fe) || EMPTY_INTAKE_GOAL.fe,
          zn: Number(gg.zn) || EMPTY_INTAKE_GOAL.zn,
          k: Number(gg.k) || EMPTY_INTAKE_GOAL.k,
          mgo: Number(gg.mgo) || EMPTY_INTAKE_GOAL.mgo,
          vc: Number(gg.vc) || EMPTY_INTAKE_GOAL.vc,
        });
        nextMeta.intakeGoal = Math.max(incTs, getLocalTs('intakeGoal'));
        delete nextDeleted.intakeGoal;
        updatedCount++;
        overCount++;
      }
    }
    if (parsed.bodyProfile && typeof parsed.bodyProfile === 'object') {
      const bp = parsed.bodyProfile as Record<string, unknown>;
      const incTs = getIncomingTs('bodyProfile');
      if (!isDeletedAfter('bodyProfile', incTs) && incTs < getLocalTs('bodyProfile')) keptLocal++;
      if (!isDeletedAfter('bodyProfile', incTs) && incTs >= getLocalTs('bodyProfile')) {
        setBodyProfile({
          sex: bp.sex === 'female' ? 'female' : 'male',
          age: Number(bp.age) || EMPTY_BODY_PROFILE.age,
          height: Number(bp.height) || EMPTY_BODY_PROFILE.height,
          weight: Number(bp.weight) || EMPTY_BODY_PROFILE.weight,
          bf: Number(bp.bf) || 0,
          activity: bp.activity === 'low' || bp.activity === 'high' ? bp.activity : 'mid',
          goal: bp.goal === 'keep' || bp.goal === 'bulk' ? bp.goal : 'cut',
          cutRate: bp.cutRate === 'slow' || bp.cutRate === 'fast' ? bp.cutRate : 'mid',
          auto: bp.auto !== false,
        });
        nextMeta.bodyProfile = Math.max(incTs, getLocalTs('bodyProfile'));
        delete nextDeleted.bodyProfile;
        updatedCount++;
        overCount++;
      }
    }
    if (parsed.tempCnDraft && typeof parsed.tempCnDraft === 'object') {
      const incTs = getIncomingTs('tempCnDraft');
      if (!isDeletedAfter('tempCnDraft', incTs) && (!tempCnDraft || incTs >= getLocalTs('tempCnDraft'))) {
        setTempCnDraft(parsed.tempCnDraft as typeof tempCnDraft);
        nextMeta.tempCnDraft = Math.max(incTs, getLocalTs('tempCnDraft'));
        delete nextDeleted.tempCnDraft;
        updatedCount++;
        try { localStorage.setItem('rm_temp_cn', JSON.stringify(parsed.tempCnDraft)); } catch {}
      }
    } else if (isDeletedAfter('tempCnDraft', getLocalTs('tempCnDraft')) && tempCnDraft) {
      setTempCnDraft(null);
      updatedCount++;
      try { localStorage.removeItem('rm_temp_cn'); } catch {}
    }
    if (parsed.tempToastDraft && typeof parsed.tempToastDraft === 'object') {
      const incTs = getIncomingTs('tempToastDraft');
      if (!isDeletedAfter('tempToastDraft', incTs) && (!tempToastDraft || incTs >= getLocalTs('tempToastDraft'))) {
        setTempToastDraft(parsed.tempToastDraft as typeof tempToastDraft);
        nextMeta.tempToastDraft = Math.max(incTs, getLocalTs('tempToastDraft'));
        delete nextDeleted.tempToastDraft;
        updatedCount++;
        try { localStorage.setItem('rm_temp_toast', JSON.stringify(parsed.tempToastDraft)); } catch {}
      }
    } else if (isDeletedAfter('tempToastDraft', getLocalTs('tempToastDraft')) && tempToastDraft) {
      setTempToastDraft(null);
      updatedCount++;
      try { localStorage.removeItem('rm_temp_toast'); } catch {}
    }
    setMetaUpdatedAt(nextMeta);
    setMetaDeletedAt(nextDeleted);
    const remoteNewer = overCount + addedCount;
    const keptText = `，本机较新保留 ${keptLocal} 项`;
    const dropText = droppedLocal > 0 ? `，剔除本机已删 ${droppedLocal} 项` : '';
    showToast(
      `已按修改时间合并：云端较新 ${remoteNewer} 项（覆盖 ${overCount} / 新增 ${addedCount}）${keptText}${dropText}`
    );
    return { updatedCount, bodyRecTouched, bodyRemoteCount, bodyParamsApplied, bodySyncOn };
  };

  // ---- GitHub 云端同步 ----
  const [syncCfg, setSyncCfg] = useState<SyncCfg>(loadSyncCfg);
  const [syncDraft, setSyncDraft] = useState<SyncCfg>(loadSyncCfg);
  const [syncPanelOpen, setSyncPanelOpen] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [syncDiag, setSyncDiag] = useState('');
  const [syncState, setSyncState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'err'; text: string; at: number }>({
    kind: 'idle',
    text: '',
    at: 0,
  });
  const syncShaRef = useRef<string | null>(null);
  const syncBusyRef = useRef(false);
  const syncLastBodyRef = useRef<string>('');
  const syncPulledOnceRef = useRef(false);
  const syncAutoArmedRef = useRef(false);
  // 上传排队：正在上传时又来新改动（比如快速记好几笔摄入），存一个待推标记，上一轮结束后补推
  const syncQueuedRef = useRef(false);
  const runPushRef = useRef<((cfg: SyncCfg, silent?: boolean) => Promise<void>) | null>(null);

  // ---- 身体数据独立同步（自己的仓库/文件） ----
  const [bSyncCfg, setBSyncCfg] = useState<BodySyncCfg>(loadBodySyncCfg);
  const [bSyncDraft, setBSyncDraft] = useState<BodySyncCfg>(loadBodySyncCfg);
  const [bSyncPanelOpen, setBSyncPanelOpen] = useState(false);
  const [showBodyToken, setShowBodyToken] = useState(false);
  const [bSyncDiag, setBSyncDiag] = useState('');
  const [bSyncSha, setBSyncSha] = useState('');
  const [bSyncAt, setBSyncAt] = useState(0);
  const [bSyncState, setBSyncState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'err'; text: string; at: number }>({
    kind: 'idle',
    text: '',
    at: 0,
  });
  const bSyncBusyRef = useRef(false);
  const bSyncLastRef = useRef<string>('');
  const bSyncPulledOnceRef = useRef(false);
  const bSyncArmedRef = useRef(false);

  const backupBody = useCallback(
    () => {
      const payload: Record<string, unknown> = {
        metaUpdatedAt,
        metaDeletedAt,
        cnCustom,
        toastCustom,
        cnOverrides,
        toastOverrides,
        cnPresetEdits,
        toastPresetEdits,
        cnLibCustom,
        toastLibCustom,
        intakeLog,
        intakeGoal,
        bodyProfile,
        bodyRecords,
        bodyParams,
        dishes,
        tempCnDraft,
        tempToastDraft,
      };
      // 身体数据云同步开关：关掉时不把体重/围度/参数写进云端文件，本机数据不动
      if (!bodySyncOn) {
        delete payload.bodyRecords;
        delete payload.bodyParams;
      }
      return payload;
    },
    [
      metaUpdatedAt,
      metaDeletedAt,
      cnCustom,
      toastCustom,
      cnOverrides,
      toastOverrides,
      cnPresetEdits,
      toastPresetEdits,
      cnLibCustom,
      toastLibCustom,
      intakeLog,
      intakeGoal,
      bodyProfile,
      bodyRecords,
      bodyParams,
      bodySyncOn,
      dishes,
      tempCnDraft,
      tempToastDraft,
    ]
  );

  const syncReady = useCallback(
    (cfg: SyncCfg) => !!(cfg.repo.trim() && cfg.path.trim() && cfg.token.trim()),
    []
  );

  const ghContentsUrl = (cfg: SyncCfg) => {
    const raw = cfg.repo.trim().replace(/\.git$/, '').replace(/\/+$/, '');
    const filePath = cfg.path.trim().replace(/^\/+/, '');
    const matched = raw.match(/^(https?:\/\/[^/]+)\/(.+)$/);
    let base = 'https://api.github.com';
    let slug = raw;
    if (matched) {
      const host = matched[1];
      slug = matched[2];
      if (!/^https?:\/\/(www\.)?github\.com$/i.test(host)) base = `${host}/api/v3`;
    }
    return `${base}/repos/${slug}/contents/${encodeURI(filePath)}`;
  };

  const ghReadRemote = useCallback(async (cfg: SyncCfg): Promise<{ text: string; sha: string } | null> => {
    const res = await fetch(`${ghContentsUrl(cfg)}?ref=${encodeURIComponent(cfg.branch || 'main')}&t=${Date.now()}`, {
      headers: {
        Authorization: `Bearer ${cfg.token.trim()}`,
        Accept: 'application/vnd.github+json',
      },
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`拉取失败 HTTP ${res.status}${body ? `：${body.slice(0, 160)}` : ''}`);
    }
    const json = (await res.json()) as { content?: string; sha?: string };
    return { text: b64DecodeUtf8(String(json.content || '')), sha: String(json.sha || '') };
  }, []);

  const ghWriteRemote = useCallback(async (cfg: SyncCfg, text: string, sha: string | null): Promise<string> => {
    const res = await fetch(ghContentsUrl(cfg), {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${cfg.token.trim()}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `配方大师 ${new Date().toLocaleString('zh-CN')}`,
        content: b64EncodeUtf8(text),
        branch: cfg.branch || 'main',
        ...(sha ? { sha } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`上传失败 HTTP ${res.status}${body ? `：${body.slice(0, 160)}` : ''}`);
    }
    const json = (await res.json()) as { content?: { sha?: string } };
    return String(json?.content?.sha || '');
  }, []);

  const runPull = useCallback(
    async (cfg: SyncCfg, opts?: { forceBody?: boolean }) => {
      if (!syncReady(cfg)) {
        setSyncState({ kind: 'err', text: '先把仓库、文件路径和 Token 填全', at: Date.now() });
        return;
      }
      if (syncBusyRef.current) return;
      syncBusyRef.current = true;
      setSyncState({ kind: 'busy', text: opts?.forceBody ? '正在用云端覆盖本机身体数据…' : '正在从云端拉取…', at: Date.now() });
      try {
        const remote = await ghReadRemote(cfg);
        if (!remote) {
          syncShaRef.current = null;
          setSyncState({ kind: 'ok', text: '云端还没有备份文件，下次保存会自动创建', at: Date.now() });
          return;
        }
        syncShaRef.current = remote.sha;
        const parsed = JSON.parse(remote.text) as Record<string, unknown>;
        const sum = applyBackupObject(parsed, { forceBody: !!opts?.forceBody });
        const expAt = typeof parsed.exportedAt === 'string' ? new Date(parsed.exportedAt) : null;
        // 拉取后把远端内容记为“已和本机一致”，避免 1.8s 后无条件回推一次
        try {
          syncLastBodyRef.current = JSON.stringify(backupBody());
        } catch {}
        const bodyTextOn = sum.bodySyncOn
          ? `身体：云端 ${sum.bodyRemoteCount} 条 / 本机 ${bodyRecords.length} 条（本次更新 ${sum.bodyRecTouched} 条，参数${sum.bodyParamsApplied ? '已应用' : '未变'}）`
          : '「身体数据一起同步」已关闭，本次不合并身体数据';
        setSyncDiag(
          `${expAt && !isNaN(expAt.getTime()) ? `云端导出于 ${expAt.toLocaleString('zh-CN')} · ` : ''}合并更新 ${sum.updatedCount} 项 · ${bodyTextOn}`
        );
        setSyncState({
          kind: 'ok',
          text: opts?.forceBody ? '已用云端身体数据覆盖本机' : '已从云端拉取，按修改时间合并',
          at: Date.now(),
        });
      } catch (e) {
        setSyncState({ kind: 'err', text: describeSyncError(e, '拉取'), at: Date.now() });
      } finally {
        syncBusyRef.current = false;
      }
    },
    [applyBackupObject, backupBody, bodyRecords.length, ghReadRemote, syncReady]
  );

  const runPush = useCallback(
    async (cfg: SyncCfg, silent = false) => {
      if (!syncReady(cfg)) {
        if (!silent) setSyncState({ kind: 'err', text: '先把仓库、文件路径和 Token 填全', at: Date.now() });
        return;
      }
      if (syncBusyRef.current) {
        // 上一轮还在上传：登记一次补推，等这轮结束后自动再传一遍（避免摄入连记几笔被吞掉）
        syncQueuedRef.current = true;
        return;
      }
      syncBusyRef.current = true;
      if (!silent) setSyncState({ kind: 'busy', text: '正在上传…', at: Date.now() });
      try {
        const bodyText = JSON.stringify(backupBody());
        const payload = JSON.stringify({ exportedAt: new Date().toISOString(), ...backupBody() }, null, 2);
        // 每次都先取云端最新 sha：多设备交替上传时，缓存的 sha 一定会过期并撞 409
        const fresh = await ghReadRemote(cfg);
        let sha = fresh ? fresh.sha : null;
        let nextSha = '';
        try {
          nextSha = await ghWriteRemote(cfg, payload, sha);
        } catch (e1) {
          const msg = e1 instanceof Error ? e1.message : String(e1);
          // 409/422：刚取完 sha 又被别的设备抢先写入，再取一次并重试一轮
          if (!/HTTP (409|422)/.test(msg)) throw e1;
          const again = await ghReadRemote(cfg);
          sha = again ? again.sha : null;
          nextSha = await ghWriteRemote(cfg, payload, sha);
        }
        syncShaRef.current = nextSha || sha;
        syncLastBodyRef.current = bodyText;
        setSyncState({ kind: 'ok', text: '已上传到云端', at: Date.now() });
      } catch (e) {
        setSyncState({ kind: 'err', text: describeSyncError(e, '上传'), at: Date.now() });
      } finally {
        syncBusyRef.current = false;
        if (syncQueuedRef.current) {
          syncQueuedRef.current = false;
          window.setTimeout(() => {
            void runPushRef.current?.(cfg, true);
          }, 250);
        }
      }
    },
    [backupBody, ghReadRemote, ghWriteRemote, syncReady]
  );
  runPushRef.current = runPush;

  // 自检：一步步探明上传失败的真实原因（令牌形态 → 仓库可读性 → 分支/文件）
  const runDiag = useCallback(
    async (cfg: SyncCfg) => {
      const tok = cfg.token.trim();
      if (!syncReady(cfg)) {
        setSyncState({ kind: 'err', text: '自检：仓库、文件路径或 Token 还没填全', at: Date.now() });
        return;
      }
      if (syncBusyRef.current) {
        setSyncState({ kind: 'err', text: '正在同步中，稍等一下再点自检', at: Date.now() });
        return;
      }
      syncBusyRef.current = true;
      setSyncDiag('');
      setSyncState({ kind: 'busy', text: '正在自检…', at: Date.now() });
      const notes: string[] = [];
      try {
        const shape = /^github_pat_/.test(tok) ? 'fine-grained' : /^ghp_/.test(tok) ? 'classic' : '无法识别';
        notes.push(`令牌 ${tok.length} 字符（${shape}）`);
        if (/\s/.test(cfg.token.trim()) || tok.length < 40)
          notes.push('⚠ 令牌疑似不完整（粘贴被截断或夹了空格）');

        const raw = cfg.repo.trim().replace(/\.git$/, '').replace(/\/+$/, '');
        const matched = raw.match(/^(https?:\/\/[^/]+)\/(.+)$/);
        const base = matched && !/^https?:\/\/(www\.)?github\.com$/i.test(matched[1]) ? `${matched[1]}/api/v3` : 'https://api.github.com';
        const slug = matched ? matched[2] : raw;
        const headers = { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json' };

        const repoRes = await fetch(`${base}/repos/${slug}`, { headers });
        if (!repoRes.ok) {
          const body = await repoRes.text().catch(() => '');
          const hint =
            repoRes.status === 401
              ? '令牌无效或已过期，重新生成一个'
              : repoRes.status === 404
              ? '令牌看不到这个仓库：fine-grained 令牌要选 Only select repositories 并勾上该仓库（或仓库名拼错）'
              : repoRes.status === 403
              ? '权限不足或被限流：确认该令牌对此仓库有 Contents: Read and write'
              : `HTTP ${repoRes.status}`;
          throw new Error(`自检未通过（${notes.join(' · ')}）· 仓库检查失败：${hint}${body ? `（${body.slice(0, 120)}）` : ''}`);
        }
        const repoJson = (await repoRes.json()) as { private?: boolean; default_branch?: string; full_name?: string };
        notes.push(`仓库 ${repoJson.full_name} 可读（${repoJson.private ? '私有' : '公开'}）`);

        const fileRes = await fetch(
          `${base}/repos/${slug}/contents/${encodeURI(cfg.path.trim().replace(/^\/+/, ''))}?ref=${encodeURIComponent(cfg.branch || 'main')}&t=${Date.now()}`,
          { headers }
        );
        if (fileRes.status === 404) {
          notes.push(`分支 ${cfg.branch || 'main'} 下没有 ${cfg.path}（若分支名不对，改成 ${repoJson.default_branch || 'main'}）`);
        } else if (!fileRes.ok) {
          notes.push(`读文件失败 HTTP ${fileRes.status}`);
        } else {
          const fileJson = (await fileRes.json()) as { size?: number };
          notes.push(`文件可读 ${fileJson.size ?? 0} B`);
        }

        const bad = notes.some((n) => n.startsWith('⚠') || n.includes('失败') || n.includes('没有'));
        setSyncState({ kind: bad ? 'err' : 'ok', text: bad ? '自检发现问题，详见下方' : '自检通过', at: Date.now() });
        setSyncDiag(`${bad ? '自检结果' : '自检通过'}：${notes.join(' · ')}`);
      } catch (e) {
        const msg = describeSyncError(e, '自检');
        setSyncState({ kind: 'err', text: '自检未通过，详见下方', at: Date.now() });
        setSyncDiag(msg);      } finally {
        syncBusyRef.current = false;
      }
    },
    [syncReady]
  );

  // 开启后启动时自动拉取一次
  useEffect(() => {
    if (!syncCfg.enabled || !syncReady(syncCfg)) return;
    if (syncPulledOnceRef.current) return;
    syncPulledOnceRef.current = true;
    void runPull(syncCfg);
  }, [runPull, syncCfg, syncReady]);

  // 数据变化后自动上传（1.8s 防抖；拉取产生的变更同样会被推回，等价于双向合并）
  useEffect(() => {
    if (!syncCfg.enabled || !syncCfg.autoPush || !syncReady(syncCfg)) return;
    if (!syncAutoArmedRef.current) {
      syncAutoArmedRef.current = true;
      return;
    }
    const bodyText = JSON.stringify(backupBody());
    if (bodyText === syncLastBodyRef.current) return;
    const timer = window.setTimeout(() => {
      void runPush(syncCfg, true);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [backupBody, runPush, syncCfg, syncReady]);

  // 切后台 / 锁屏 / 退出：把还没推上去的改动立刻补传一次（手机上记完摄入直接退 App 也不会丢云端）
  useEffect(() => {
    if (!syncCfg.enabled || !syncCfg.autoPush || !syncReady(syncCfg)) return;
    const flush = () => {
      try {
        if (JSON.stringify(backupBody()) === syncLastBodyRef.current) return;
      } catch {
        return;
      }
      void runPush(syncCfg, true);
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [backupBody, runPush, syncCfg, syncReady]);

  // ===== 身体数据独立同步：只搬体重 / 围度 / 皮褶 / 身体参数 =====
  const bodySyncPayload = useCallback(
    () => ({
      app: 'recipe-master',
      kind: 'body',
      exportedAt: new Date().toISOString(),
      params: bodyParams,
      records: bodyRecords,
    }),
    [bodyParams, bodyRecords]
  );

  const bSyncReady = useCallback(
    (cfg: BodySyncCfg) => !!(cfg.repo.trim() && cfg.path.trim() && cfg.token.trim()),
    []
  );

  const runBodyPush = useCallback(
    async (cfg: BodySyncCfg, silent = false) => {
      if (!bSyncReady(cfg)) {
        if (!silent) setBSyncState({ kind: 'err', text: '先把仓库、文件路径和 Token 填全', at: Date.now() });
        return;
      }
      if (bSyncBusyRef.current) return;
      bSyncBusyRef.current = true;
      if (!silent) setBSyncState({ kind: 'busy', text: '正在上传身体数据…', at: Date.now() });
      try {
        const payload = JSON.stringify(bodySyncPayload(), null, 2);
        const fresh = await ghReadRemote(cfg);
        let sha = fresh ? fresh.sha : null;
        let nextSha = '';
        try {
          nextSha = await ghWriteRemote(cfg, payload, sha);
        } catch (e1) {
          const msg = e1 instanceof Error ? e1.message : String(e1);
          if (!/HTTP (409|422)/.test(msg)) throw e1;
          const again = await ghReadRemote(cfg);
          sha = again ? again.sha : null;
          nextSha = await ghWriteRemote(cfg, payload, sha);
        }
        setBSyncSha(nextSha || sha || '');
        setBSyncAt(Date.now());
        bSyncLastRef.current = JSON.stringify({ params: bodyParams, records: bodyRecords });
        setBSyncState({ kind: 'ok', text: '身体数据已上传', at: Date.now() });
      } catch (e) {
        setBSyncState({ kind: 'err', text: describeSyncError(e, '身体数据上传'), at: Date.now() });
      } finally {
        bSyncBusyRef.current = false;
      }
    },
    [bSyncReady, bodySyncPayload, bodyParams, bodyRecords, ghReadRemote, ghWriteRemote]
  );

  const runBodyPull = useCallback(
    async (cfg: BodySyncCfg) => {
      if (!bSyncReady(cfg)) {
        setBSyncState({ kind: 'err', text: '先把仓库、文件路径和 Token 填全', at: Date.now() });
        return;
      }
      if (bSyncBusyRef.current) return;
      bSyncBusyRef.current = true;
      setBSyncState({ kind: 'busy', text: '正在拉取身体数据…', at: Date.now() });
      try {
        const remote = await ghReadRemote(cfg);
        if (!remote) {
          setBSyncSha('');
          setBSyncState({ kind: 'ok', text: '云端还没有身体数据文件，点「上传」建一份', at: Date.now() });
          return;
        }
        setBSyncSha(remote.sha);
        setBSyncAt(Date.now());
        const parsed = JSON.parse(remote.text) as {
          exportedAt?: string;
          params?: Partial<BodyParams>;
          records?: BodyRecord[];
        };
        const fallbackTs = typeof parsed.exportedAt === 'string' ? Date.parse(parsed.exportedAt) || 0 : 0;
        const recs = Array.isArray(parsed.records) ? parsed.records : [];
        const nextMeta: Record<string, number> = { ...metaUpdatedAt };
        const nextDeleted: Record<string, number> = { ...metaDeletedAt };
        const map = new Map<string, BodyRecord>();
        bodyRecords.forEach((item) => {
          const mk = `body:${item.date}`;
          if (Number(nextDeleted[mk] || 0) <= Number(item.updatedAt || 0)) map.set(item.date, item);
        });
        let touched = 0;
        recs.forEach((item) => {
          if (!item || !item.date) return;
          const mk = `body:${item.date}`;
          const incTs = Number(item.updatedAt || 0) || Number(nextMeta[mk] || 0) || fallbackTs;
          const cur = map.get(item.date);
          const curTs = cur ? Number(cur.updatedAt || 0) || Number(nextMeta[mk] || 0) : -1;
          if (Number(nextDeleted[mk] || 0) > incTs) return;
          if (!cur || incTs >= curTs) {
            map.set(item.date, { ...item, updatedAt: incTs });
            nextMeta[mk] = Math.max(incTs, curTs > 0 ? curTs : 0);
            delete nextDeleted[mk];
            touched++;
          }
        });
        let paramsApplied = false;
        if (parsed.params && typeof parsed.params === 'object') {
          const incTs = Number(nextMeta.bodyParams || 0) || fallbackTs;
          if (Number(nextDeleted.bodyParams || 0) <= incTs && incTs >= Number(metaUpdatedAt.bodyParams || 0)) {
            setBodyParams({ ...BODY_DEFAULT_PARAMS, ...(parsed.params as Partial<BodyParams>) });
            nextMeta.bodyParams = Math.max(incTs, Number(metaUpdatedAt.bodyParams || 0));
            delete nextDeleted.bodyParams;
            paramsApplied = true;
          }
        }
        if (touched > 0) {
          setBodyRecords(Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date)));
        }
        setMetaUpdatedAt(nextMeta);
        setMetaDeletedAt(nextDeleted);
        bSyncLastRef.current = JSON.stringify({ params: bodyParams, records: bodyRecords });
        setBSyncDiag(
          `云端身体数据 ${recs.length} 条 · 本次更新 ${touched} 条 · 身体参数${paramsApplied ? '已应用' : '未变'}${
            fallbackTs ? ` · 云端导出于 ${new Date(fallbackTs).toLocaleString('zh-CN')}` : ''
          }`
        );
        setBSyncState({ kind: 'ok', text: '已从云端拉取身体数据', at: Date.now() });
      } catch (e) {
        setBSyncState({ kind: 'err', text: describeSyncError(e, '身体数据拉取'), at: Date.now() });
      } finally {
        bSyncBusyRef.current = false;
      }
    },
    [bSyncReady, ghReadRemote, metaUpdatedAt, metaDeletedAt, bodyRecords, bodyParams]
  );

  const runBodyDiag = useCallback(
    async (cfg: BodySyncCfg) => {
      const tok = cfg.token.trim();
      if (!bSyncReady(cfg)) {
        setBSyncState({ kind: 'err', text: '测试：仓库、文件路径或 Token 还没填全', at: Date.now() });
        return;
      }
      if (bSyncBusyRef.current) {
        setBSyncState({ kind: 'err', text: '正在同步中，稍等一下再测', at: Date.now() });
        return;
      }
      bSyncBusyRef.current = true;
      setBSyncState({ kind: 'busy', text: '正在测试连接…', at: Date.now() });
      setBSyncDiag('');
      const notes: string[] = [];
      try {
        const raw = cfg.repo.trim().replace(/\.git$/, '').replace(/\/+$/, '');
        const matched = raw.match(/^(https?:\/\/[^/]+)\/(.+)$/);
        const base =
          matched && !/^https?:\/\/(www\.)?github\.com$/i.test(matched[1]) ? `${matched[1]}/api/v3` : 'https://api.github.com';
        const slug = matched ? matched[2] : raw;
        const headers = { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json' };
        notes.push(
          `令牌 ${tok.length} 字符（${/^github_pat_/.test(tok) ? 'fine-grained' : /^ghp_/.test(tok) ? 'classic' : '无法识别'}）`
        );
        const repoRes = await fetch(`${base}/repos/${slug}`, { headers, signal: AbortSignal.timeout(12000) });
        if (!repoRes.ok) {
          const hint =
            repoRes.status === 401
              ? '令牌无效或已过期'
              : repoRes.status === 404
              ? '令牌看不到这个仓库（fine-grained 要勾选该仓库，仓库名别拼错）'
              : `HTTP ${repoRes.status}`;
          throw new Error(`仓库检查失败：${hint}`);
        }
        const repoJson = (await repoRes.json()) as { full_name?: string; private?: boolean; default_branch?: string };
        notes.push(`仓库 ${repoJson.full_name} 可读（${repoJson.private ? '私有' : '公开'}）`);
        const fileRes = await fetch(
          `${base}/repos/${slug}/contents/${encodeURI(cfg.path.trim().replace(/^\/+/, ''))}?ref=${encodeURIComponent(
            cfg.branch || 'main'
          )}&t=${Date.now()}`,
          { headers, signal: AbortSignal.timeout(12000) }
        );
        if (fileRes.status === 404) {
          notes.push(
            `分支 ${cfg.branch || 'main'} 下还没有 ${cfg.path}（首次「上传」会自动创建；分支名不对就改成 ${
              repoJson.default_branch || 'main'
            }）`
          );
        } else if (!fileRes.ok) {
          notes.push(`读文件失败 HTTP ${fileRes.status}`);
        } else {
          const fileJson = (await fileRes.json()) as { size?: number };
          notes.push(`文件可读 ${fileJson.size ?? 0} B`);
        }
        setBSyncState({ kind: 'ok', text: '连接正常', at: Date.now() });
        setBSyncDiag(`测试连接：${notes.join(' · ')}`);
      } catch (e) {
        setBSyncState({ kind: 'err', text: '测试连接未通过', at: Date.now() });
        setBSyncDiag(describeSyncError(e, '身体数据测试'));
      } finally {
        bSyncBusyRef.current = false;
      }
    },
    [bSyncReady]
  );

  const applyBodySyncDraft = () => {
    const next: BodySyncCfg = {
      enabled: bSyncDraft.enabled,
      autoPush: bSyncDraft.autoPush,
      repo: bSyncDraft.repo.trim(),
      path: bSyncDraft.path.trim() || EMPTY_BODY_SYNC_CFG.path,
      branch: (bSyncDraft.branch || 'main').trim(),
      token: bSyncDraft.token.trim(),
    };
    setBSyncCfg(next);
    saveBodySyncCfg(next);
    setBSyncPanelOpen(false);
    bSyncPulledOnceRef.current = false;
    bSyncArmedRef.current = false;
    bSyncLastRef.current = '';
    if (next.enabled && bSyncReady(next)) {
      setBSyncState({ kind: 'busy', text: '配置已保存，先拉取云端身体数据…', at: Date.now() });
      void runBodyPull(next);
    } else if (next.enabled) {
      setBSyncState({ kind: 'err', text: '仓库、路径、Token 还没填全', at: Date.now() });
    } else {
      setBSyncState({ kind: 'idle', text: '', at: 0 });
    }
    showToast('身体数据同步配置已保存');
  };

  // 启动时自动拉一次身体数据
  useEffect(() => {
    if (!bSyncCfg.enabled || !bSyncReady(bSyncCfg)) return;
    if (bSyncPulledOnceRef.current) return;
    bSyncPulledOnceRef.current = true;
    void runBodyPull(bSyncCfg);
  }, [runBodyPull, bSyncCfg, bSyncReady]);

  // 身体数据变化后自动上传（1.8s 防抖）
  useEffect(() => {
    if (!bSyncCfg.enabled || !bSyncCfg.autoPush || !bSyncReady(bSyncCfg)) return;
    if (!bSyncArmedRef.current) {
      bSyncArmedRef.current = true;
      return;
    }
    const text = JSON.stringify({ params: bodyParams, records: bodyRecords });
    if (text === bSyncLastRef.current) return;
    const timer = window.setTimeout(() => {
      void runBodyPush(bSyncCfg, true);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [bSyncCfg, bSyncReady, runBodyPush, bodyParams, bodyRecords]);

  const applySyncDraft = () => {
    const next: SyncCfg = {
      enabled: syncDraft.enabled,
      autoPush: syncDraft.autoPush,
      repo: syncDraft.repo.trim(),
      path: syncDraft.path.trim() || EMPTY_SYNC_CFG.path,
      branch: (syncDraft.branch || 'main').trim(),
      token: syncDraft.token.trim(),
    };
    setSyncCfg(next);
    saveSyncCfg(next);
    setSyncPanelOpen(false);
    syncShaRef.current = null;
    syncPulledOnceRef.current = false;
    syncAutoArmedRef.current = false;
    syncLastBodyRef.current = '';
    if (next.enabled && syncReady(next)) {
      setSyncState({ kind: 'busy', text: '配置已保存，先拉取云端再合并…', at: Date.now() });
      void runPull(next);
    } else if (next.enabled) {
      setSyncState({ kind: 'err', text: '仓库、路径、Token 还没填全', at: Date.now() });
    } else {
      setSyncState({ kind: 'idle', text: '', at: 0 });
    }
    showToast('云端同步配置已保存');
  };

  const handleExportBackupFile = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
    const fileName = `配方大师备份_${dateStr}.json`;
    try {
      const fileBridge = (
        window as unknown as {
          AndroidFileIO?: { saveJson?: (name: string, content: string) => string };
        }
      ).AndroidFileIO;
      if (fileBridge?.saveJson) {
        const res = String(fileBridge.saveJson(fileName, exportJsonStr) || '');
        if (res.startsWith('OK:')) {
          showToast(`已导出到下载目录：${fileName}`);
          return;
        }
        showToast(res ? `导出失败：${res}` : '导出备份文件失败，请重试');
        return;
      }

      const blob = new Blob([exportJsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(`已导出备份文件：${fileName}`);
    } catch {
      showToast('导出备份文件失败，请重试');
    }
  };

  const handleImportBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        applyBackupObject(parsed);
      } catch {
        showToast('备份文件格式有误，请选择有效的 JSON 备份');
      }
    };
    reader.onerror = () => showToast('读取备份文件失败');
    reader.readAsText(file, 'utf-8');
  };

  // Picker options list
  const pickerList = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const matchQ = (ing: { n: string; cat: string; k_id?: string }) =>
      ing.n.toLowerCase().includes(q) ||
      ing.cat.toLowerCase().includes(q) ||
      (ing.k_id ? ing.k_id.toLowerCase().includes(q) : false);
    const catRank = (order: string[], cat: string) => {
      const idx = order.indexOf(cat);
      return idx < 0 ? 999 : idx;
    };
    if (pickerStage === 'toast') {
      return Object.values(TOAST_LIB)
        .filter((ing) => (q ? matchQ(ing) : !pickerCat || ing.cat === pickerCat))
        .sort((a, b) => catRank(TOAST_CAT_ORDER, a.cat) - catRank(TOAST_CAT_ORDER, b.cat));
    }
    return Object.values(CN_LIB)
      .filter((ing) => !CN_HIDDEN_KEYS.has(ing.k_id))
      .filter((ing) => (q ? matchQ(ing) : !pickerCat || ing.cat === pickerCat))
      .sort((a, b) => catRank(CN_CAT_ORDER, a.cat) - catRank(CN_CAT_ORDER, b.cat));
  }, [pickerStage, pickerCat, pickerQuery, CN_LIB, TOAST_LIB]);

  const rawPickerCategories = pickerStage === 'toast' ? TOAST_CAT_ORDER : CN_CAT_ORDER;
  const pickerCategories = useMemo(() => {
    // 成品熟重有内容时补一个分类胶囊（放在原始食材分类之后）
    const lib = pickerStage === 'toast' ? TOAST_LIB : CN_LIB;
    const hasDish = Object.values(lib).some((i) => i.cat === DISH_ING_CAT);
    const cats = hasDish ? [...rawPickerCategories, DISH_ING_CAT] : rawPickerCategories;
    const defCat = pickerStage && pickerStage !== 'toast' ? STAGE_DEFAULT_CAT[pickerStage] : null;
    if (!defCat || !cats.includes(defCat)) return cats;
    return [defCat, ...cats.filter((c) => c !== defCat)];
  }, [rawPickerCategories, pickerStage, CN_LIB, TOAST_LIB]);

  // 食材库计数不把「成品熟重」算进原始食材（成品有独立子分类）
  const totalCnCount = Object.values(CN_LIB).filter((i) => i.cat !== DISH_ING_CAT).length;
  const totalToastCount = Object.values(TOAST_LIB).filter((i) => i.cat !== DISH_ING_CAT).length;

  const createIngKcal = createIngTarget
    ? Math.max(0, parseFloat(createIngTarget.c) || 0) * 4 +
      Math.max(0, parseFloat(createIngTarget.p) || 0) * 4 +
      Math.max(0, parseFloat(createIngTarget.f) || 0) * 9
    : 0;

  // ======================== UI ========================

  const theme =
    mode === 'cn'
      ? {
          pageBg: '#EDF1F5',
          heroBg: '#0F172A',
          heroText: '#F8FAFC',
          accent: '#2563EB',
          accentDark: '#1D4ED8',
          softBg: '#F1F5F9',
          cardBg: '#FFFFFF',
          border: '#E2E8F0',
          navBg: '#FFFFFF',
          navBorder: '#E2E8F0',
          navActive: '#2563EB',
        }
      : {
          pageBg: '#EDF1F5',
          heroBg: '#0F172A',
          heroText: '#F8FAFC',
          accent: '#2563EB',
          accentDark: '#1D4ED8',
          softBg: '#DBEAFE',
          cardBg: '#FFFFFF',
          border: '#E2E8F0',
          navBg: '#FFFFFF',
          navBorder: '#E2E8F0',
          navActive: '#2563EB',
        };

  // 模式标识（不改配色，只靠图标 + hero 微纹理区分中餐/烘焙）
  const ModeIcon = mode === 'cn' ? Soup : Croissant;
  const heroTexture =
    mode === 'cn'
      ? {
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(255,255,255,0.055) 0px, rgba(255,255,255,0.055) 1px, rgba(255,255,255,0) 1px, rgba(255,255,255,0) 6px)',
        }
      : {
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.105) 1px, rgba(255,255,255,0) 1px)',
          backgroundSize: '7px 7px',
        };

  // ---- 安卓输入法：弹窗里点开输入框时，把弹窗顶到上方，并给输入法留出空隙 ----
  useEffect(() => {
    const styleId = 'rm-kb-style';
    if (!document.getElementById(styleId)) {
      const styleEl = document.createElement('style');
      styleEl.id = styleId;
      styleEl.textContent = `
        :root { --rm-kb: 0px; }
        body.rm-kb-open .fixed.inset-0 { padding-bottom: calc(var(--rm-kb) + 14px); }
        body.rm-kb-open .fixed.inset-0.flex.items-center.justify-center {
          align-items: flex-start;
          padding-top: 5vh;
        }
      `;
      document.head.appendChild(styleEl);
    }

    const vv = window.visualViewport;
    const applyKb = () => {
      const kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      document.documentElement.style.setProperty('--rm-kb', `${kb}px`);
      document.body.classList.toggle('rm-kb-open', kb > 90);
    };
    applyKb();

    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      // 输入法弹出有动画，等它落定再算可见区
      window.setTimeout(() => {
        applyKb();
        const visibleBottom = (window.visualViewport?.height ?? window.innerHeight) - 20;
        const rect = el.getBoundingClientRect();
        if (rect.bottom > visibleBottom || rect.top < 0) {
          try {
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          } catch {
            el.scrollIntoView();
          }
        }
      }, 320);
    };

    const onFocusOut = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      window.setTimeout(applyKb, 260);
    };

    vv?.addEventListener('resize', applyKb);
    vv?.addEventListener('scroll', applyKb);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      vv?.removeEventListener('resize', applyKb);
      vv?.removeEventListener('scroll', applyKb);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // 备注框随内容自动增高（框长按实际输入文字变化）
  const noteRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = noteRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [cnNote, toastNote, mode, tab, recipeSub]);

  // Globally prevent text selection, dragging selection, and long-press copy/paste menu (works in Canvas & Android WebView)
  useEffect(() => {
    const styleId = 'rm-no-select-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      styleEl.textContent = `
        html, body, #root, #root * {
          -webkit-user-select: none !important;
          -moz-user-select: none !important;
          -ms-user-select: none !important;
          user-select: none !important;
          -webkit-touch-callout: none !important;
        }
        input, textarea, [contenteditable="true"], [data-allow-select="true"] {
          -webkit-user-select: text !important;
          -moz-user-select: text !important;
          -ms-user-select: text !important;
          user-select: text !important;
          -webkit-touch-callout: default !important;
        }
      `;
      document.head.appendChild(styleEl);
    }

    const isEditable = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(target.closest('input, textarea, [contenteditable="true"], [data-allow-select="true"]'));

    const blockEvent = (e: Event) => {
      if (!isEditable(e.target)) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', blockEvent, true);
    document.addEventListener('selectstart', blockEvent, true);
    document.addEventListener('dragstart', blockEvent, true);

    return () => {
      document.removeEventListener('contextmenu', blockEvent, true);
      document.removeEventListener('selectstart', blockEvent, true);
      document.removeEventListener('dragstart', blockEvent, true);
      styleEl?.remove();
    };
  }, []);

  // Sync status bar / theme-color with active page background & dark scroll-down sticky bar
  useEffect(() => {
    const topColor = showStickyBar ? theme.heroBg : theme.pageBg;
    document.documentElement.style.backgroundColor = theme.pageBg;
    document.body.style.backgroundColor = theme.pageBg;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', topColor);
    const bridge = (
      window as unknown as {
        AndroidSystemBars?: { setLightBars?: (isLight: boolean) => void };
      }
    ).AndroidSystemBars;
    if (bridge?.setLightBars) {
      try {
        bridge.setLightBars(!showStickyBar);
      } catch {
        // ignore native bridge errors
      }
    }
  }, [showStickyBar, theme.heroBg, theme.pageBg]);

  // 中餐 / 烘焙 切换（原来在底栏第 6 格，现收进二级页头部，逻辑不变）
  const switchMode = () => {
    const next = mode === 'cn' ? 'toast' : 'cn';
    setMode(next);
    setCatalogFilter('全部');
    setCatalogSearch('');
    setPantrySearch('');
    // 食材库页停在「中餐食材/烘焙原料」时跟模式一起切（成品熟重不受影响）
    if (pantrySub !== 'dish') setPantrySub(next);
    window.scrollTo({ top: 0 });
    showToast(next === 'toast' ? '已切换到烘焙室' : '已切换到中餐配方');
  };

  // 目录页双模式分类：点具体分类 → 切到该模式并直接进对应配方页；「全部 / 自建」只筛列表
  const pickCatalogCat = (m: AppMode, cat: string) => {
    if (mode !== m) {
      setMode(m);
      if (pantrySub !== 'dish') setPantrySub(m);
    }
    setCatalogFilter(cat);
    // 只在目录页筛下面的列表，不跳转到配方页
    const lbl =
      cat === '全部'
        ? '全部'
        : cat === '自建'
          ? '自建'
          : m === 'toast'
            ? TOAST_KIND_LABEL[cat] || cat
            : cat;
    showToast(`已筛选：${m === 'cn' ? '中餐' : '烘焙'} · ${lbl}`);
  };

  // 模式胶囊：显示当前模式，点按切换
  const renderModePill = (extra = '') => (
    <button
      type="button"
      onClick={switchMode}
      title="点按切换中餐 / 烘焙"
      className={`inline-flex shrink-0 items-center gap-1 rounded-full  bg-[#F8FAFC] px-2 py-1 text-[11px] font-bold text-[#475569] active:scale-95 transition-transform cursor-pointer ${extra}`}
    >
      {mode === 'cn' ? <Soup className="h-3.5 w-3.5" /> : <Croissant className="h-3.5 w-3.5" />}
      {mode === 'cn' ? '中餐' : '烘焙'}
      <ArrowLeftRight className="h-3 w-3 opacity-60" />
    </button>
  );

  // 「我的」入口：只放在配方页「热量」右边的方角齿轮，样式与分段切换按钮一致
  const renderGearButton = (extra = '') => (
    <button
      type="button"
      onClick={() => {
        setTab('me');
        setMeSub('menu');
        window.scrollTo({ top: 0 });
      }}
      title="我的 / 设置"
      className={`flex items-center justify-center rounded-[10px] px-2.5 py-1.5 text-[#475569] active:scale-95 transition-transform cursor-pointer ${extra}`}
    >
      <Settings className="h-3.5 w-3.5" />
    </button>
  );

  // 摄入页每一笔的通用行（六餐框内复用）；长按进入多选，选中后行首出现蓝色勾标
  const renderIntakeRow = (e: IntakeEntry) => {
    const picked = selIntake.includes(e.id);
    const multi = selIntake.length > 0;
    const toggleSel = () => {
      setSelIntake((prev) => (prev.includes(e.id) ? prev.filter((x) => x !== e.id) : [...prev, e.id]));
    };
    const clearLp = () => {
      if (longPressTimer.current) {
        window.clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
      }
    };
    return (
      <div
        key={e.id}
        className="flex items-center gap-1.5 rounded-md px-1 py-1 transition-colors select-none"
        style={{ backgroundColor: picked ? '#EFF6FF' : 'transparent' }}
        onClick={() => {
          // 长按抬手后紧跟的那一次 click 吞掉；多选态下点整行任意位置都能加入/移出
          if (longPressFired.current) { longPressFired.current = false; return; }
          if (multi) toggleSel();
        }}
        onPointerDown={() => {
          longPressFired.current = false;
          clearLp();
          longPressTimer.current = window.setTimeout(() => {
            longPressFired.current = true;
            setSelIntake((prev) => (prev.includes(e.id) ? prev : [...prev, e.id]));
          }, 480);
        }}
        onPointerUp={() => {
          clearLp();
          // 长按抬手后紧跟的那一次 click 要吞掉，但之后再点别的行不能被误吞
          window.setTimeout(() => { longPressFired.current = false; }, 350);
        }}
        onPointerLeave={clearLp}
        onPointerCancel={clearLp}
      >
        {multi && (
          <button
            type="button"
            onClick={(ev) => { ev.stopPropagation(); toggleSel(); }}
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full cursor-pointer active:scale-90 transition-transform"
            title={picked ? '移出选择' : '加入选择'}
            style={
              picked
                ? { backgroundColor: '#2563EB', color: '#FFFFFF' }
                : { border: '1.5px solid #CBD5E1', backgroundColor: 'transparent' }
            }
          >
            {picked && <Check className="h-3 w-3" />}
          </button>
        )}
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            if (longPressFired.current) { longPressFired.current = false; return; }
            if (multi) { toggleSel(); return; }
            setIntakeGEdit({ id: e.id, name: e.name, g: e.g > 0 ? fmt01(e.g) : '', base: e.g > 0 ? e.g : 0 });
          }}
          className="min-w-0 flex-1 text-left cursor-pointer"
          title={multi ? '点按加入/移出选择' : '点按修改克重（长按多选）'}
        >
          <div className="truncate text-[13px] font-semibold leading-tight text-[#0F172A]">{e.name}</div>
          <div className="mt-px text-[8.5px] leading-tight tabular-nums text-[#475569]">
            {e.g > 0 && <span>{fmt01(e.g)}g · </span>}
            <span className="font-semibold text-[#2563EB]">{Math.round(e.kcal)} kcal</span>
            <span className="ml-1.5">碳 {fmt01(e.c)} · 蛋 {fmt01(e.p)} · 脂 {fmt01(e.f)}</span>
          </div>
        </button>
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            pushIntakeUndo(`删除「${e.name}」`);
            setIntakeLog((prev) => prev.filter((x) => x.id !== e.id));
            setSelIntake((prev) => prev.filter((x) => x !== e.id));
            showToast('已删除这一笔 · 可撤销');
          }}
          className="shrink-0 rounded-lg p-1 text-[#94A3B8] cursor-pointer active:scale-95 transition-transform"
          title="删除这一笔"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  };

  // 只改克重：热量与各营养素按新旧克重比例等比缩放；这笔本来没记克重时只改重量、营养不动
  const applyIntakeG = () => {
    if (!intakeGEdit) return;
    const v = parseFloat(intakeGEdit.g);
    if (!(v > 0)) { showToast('克重要大于 0'); return; }
    const { id, name, base } = intakeGEdit;
    pushIntakeUndo(`改「${name}」克重`);
    setIntakeLog((prev) =>
      prev.map((x) => {
        if (x.id !== id) return x;
        if (!(base > 0)) return { ...x, g: v };
        const r = v / base;
        const s = (n?: number) => Math.round(((n ?? 0) * r) * 10) / 10;
        return {
          ...x,
          g: v,
          kcal: Math.round(x.kcal * r),
          c: s(x.c),
          p: s(x.p),
          f: s(x.f),
          fb: s(x.fb),
          sg: s(x.sg),
          na: s(x.na),
          ca: s(x.ca),
          fe: s(x.fe),
          zn: s(x.zn),
          k: s(x.k),
          mgo: s(x.mgo),
          vc: s(x.vc),
        };
      })
    );
    setIntakeGEdit(null);
    showToast('已按新克重换算');
  };

  // 复制所选记录到「指定日期 + 指定餐次」
  const copySelectedIntake = () => {
    const picked = intakeLog.filter((e) => selIntake.includes(e.id));
    if (picked.length === 0) { setCopyPanelOpen(false); setSelIntake([]); return; }
    const base = entryTsForDate(copyDate);
    const stamp = Date.now();
    const copies = picked.map((e, i) => ({
      ...e,
      id: `i_${stamp}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      date: copyDate,
      ts: base + i * 1000,
      meal: copyMealSel,
    }));
    pushIntakeUndo(`复制 ${copies.length} 笔到 ${dateLabel(copyDate)}`);
    setIntakeLog((prev) => [...prev, ...copies]);
    setCopyPanelOpen(false);
    setSelIntake([]);
    setIntakeDate(copyDate);
    window.scrollTo({ top: 0 });
    const mealLabel = MEAL_ORDER.find((x) => x.id === copyMealSel)?.label || '';
    showToast(`已复制 ${copies.length} 笔到 ${dateLabel(copyDate)} · ${mealLabel}`);
  };

  // 整餐复刻：把所选记录复制到「目标日期的同一餐次」（每笔保留自己原来的餐次）
  const copySelectedIntakeSameMeal = () => {
    const picked = intakeLog
      .filter((e) => selIntake.includes(e.id))
      .sort((a, b) => a.ts - b.ts);
    if (picked.length === 0) { setCopyPanelOpen(false); setSelIntake([]); return; }
    const base = entryTsForDate(copyDate);
    const [, ty, tm, td] = copyDate.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];
    const stamp = Date.now();
    const mealSet = new Set<string>();
    const copies = picked.map((e, i) => {
      const m = e.meal ?? mealFromTs(e.ts);
      mealSet.add(m);
      // 保留原记录的钟点（早餐还是 06:xx），日期换成目标日
      const orig = new Date(e.ts);
      const sameClock = ty
        ? new Date(Number(ty), Number(tm) - 1, Number(td), orig.getHours(), orig.getMinutes(), orig.getSeconds()).getTime()
        : base + i * 1000;
      return {
        ...e,
        id: `i_${stamp}_${i}_${Math.random().toString(36).slice(2, 5)}`,
        date: copyDate,
        ts: sameClock + i,
        meal: m,
      };
    });
    pushIntakeUndo(`整餐复刻 ${copies.length} 笔到 ${dateLabel(copyDate)}`);
    setIntakeLog((prev) => [...prev, ...copies]);
    setCopyPanelOpen(false);
    setSelIntake([]);
    setIntakeDate(copyDate);
    window.scrollTo({ top: 0 });
    const names = MEAL_ORDER.filter((m) => mealSet.has(m.id)).map((m) => m.label).join(' / ');
    showToast(`已整餐复刻 ${copies.length} 笔到 ${dateLabel(copyDate)}（${names}）`);
  };

  // 一键清空当天的全部摄入记录（可撤销：先把整天快照压进撤销栈）
  const clearDayIntake = () => {
    const list = intakeLog.filter((e) => e.date === intakeDate);
    if (list.length === 0) return;
    pushIntakeUndo(`清空 ${dateLabel(intakeDate)} 的 ${list.length} 笔`);
    setIntakeLog((prev) => prev.filter((e) => e.date !== intakeDate));
    setSelIntake([]);
    showToast(`已清空当天 ${list.length} 笔 · 可撤销`);
  };

  // 把所选「食材」合成一份新菜谱存进目录
  // 把一笔摄入记录映射成配方材料：普通食材直接取 ingKey；成品熟重映射成 dish:<id>
  // （成品熟重已并入食材库子分类，配方页本来就能直接选，所以这里同样可以参与合成）
  const intakeEntryAsIng = (
    e: IntakeEntry,
    kind: 'cn' | 'toast'
  ): { key: string; name: string; g: number; cat: string } | null => {
    if (!e || !(e.g > 0)) return null;
    if (e.src === 'dish' && e.dishId) {
      const d = dishes.find((x) => x.id === e.dishId);
      if (!d) return null;
      const key = `dish:${d.id}`;
      const lib = kind === 'cn' ? CN_LIB[key] : TOAST_LIB[key];
      if (!lib) return null;
      return { key, name: d.name, g: e.g, cat: (lib as any).cat || DISH_ING_CAT };
    }
    const key = e.ingKey;
    if (!key) return null;
    const lib = kind === 'cn' ? CN_LIB[key] : TOAST_LIB[key];
    if (!lib) return null;
    return { key, name: e.name || (lib as any).n, g: e.g, cat: (lib as any).cat || '' };
  };

  const saveSelectedIntakeAsRecipe = () => {
    const picked = intakeLog.filter((e) => selIntake.includes(e.id));
    const name = saveDishName.trim();
    if (!name) { showToast('先写个菜名'); return; }
    const stamp = Date.now();
    // 映射 + 同 key 合并克重（成品也会被折算成一条 dish:<id> 材料）
    const mergedMap = new Map<string, { key: string; name: string; g: number; cat: string }>();
    picked.forEach((e) => {
      const it = intakeEntryAsIng(e, saveDishKind);
      if (!it) return;
      const old = mergedMap.get(it.key);
      if (old) old.g = Math.round((old.g + it.g) * 100) / 100;
      else mergedMap.set(it.key, { ...it });
    });
    const resolved = Array.from(mergedMap.values());
    if (saveDishKind === 'cn') {
      const items = resolved.map((it) => ({ key: it.key, g: it.g, stage: '主料' }));
      if (items.length === 0) { showToast('所选里没有能识别的中餐食材或中餐成品'); return; }
      const rec: CnRecipe = {
        id: `cn_custom_${stamp}`,
        createdAt: stamp,
        name,
        tag: '自建配方',
        seasonName: '自建',
        cookedW: items.reduce((s, it) => s + it.g, 0),
        splits: 1,
        note: '来自摄入页长按多选合成',
        items,
        steps: [],
        isCustom: true,
      };
      setCnCustom((prev) => [rec, ...prev]);
      const skipped = picked.length - resolved.length;
      showToast(`已存「${name}」到目录（${items.length} 种材料${skipped > 0 ? `，跳过 ${skipped} 笔非同类型记录` : ''}）`);
    } else {
      const items = resolved.map((it) => ({
        key: it.key,
        name: it.name,
        cat: it.cat || '其他',
        g: it.g,
        note: '',
      }));
      if (items.length === 0) { showToast('所选里没有能识别的烘焙原料或烘焙成品'); return; }
      const rec: ToastRecipe = {
        id: `toast_custom_${stamp}`,
        createdAt: stamp,
        name,
        cat: 'custom',
        tag: '自建',
        desc: `摄入页多选合成 · 合计 ${fmtInt(items.reduce((s, it) => s + it.g, 0))}g`,
        boxes: 1,
        items,
        prefs: [],
        isCustom: true,
      };
      setToastCustom((prev) => [rec, ...prev]);
      const skipped = picked.length - resolved.length;
      showToast(`已存「${name}」到目录（${items.length} 种材料${skipped > 0 ? `，跳过 ${skipped} 笔非同类型记录` : ''}）`);
    }
    setSaveDishPanelOpen(false);
    setSelIntake([]);
    setCatalogSort('time');
    setCatalogSortDir('desc');
    setTab('catalog');
    window.scrollTo({ top: 0 });
  };

  return (
    <div
      style={{
        backgroundColor: theme.pageBg,
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
      className="min-h-screen text-[#0F172A] font-sans antialiased transition-colors duration-200 select-none"
    >
      <style>{IOS_RANGE_CSS}</style>
      {/* ---------------- SCROLL-DOWN STICKY TOP SUMMARY BAR ---------------- */}
      <div
        style={{
          backgroundColor: theme.heroBg,
          color: theme.heroText,
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
        className={`fixed left-0 right-0 top-0 z-30  shadow-lg transition-transform duration-200 ${
          showStickyBar && tab === 'recipe' ? 'translate-y-0' : '-translate-y-full pointer-events-none'
        }`}
      >
        <div className="mx-auto max-w-xl px-3.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-bold">
              {mode === 'cn' ? cnName : toastName}
            </span>
            <span style={{ backgroundColor: theme.accent }} className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold text-white">
              {fmtInt(activeStats.per100Kcal)} kcal/100g
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold tracking-wide text-[#F1F5F9]/90">
            <span className="text-[#A855F7]">碳 {fmt01(activeStats.per100Carb)}g</span>
            <span className="text-white/30">|</span>
            <span className="text-[#F5D022]">蛋 {fmt01(activeStats.per100Prot)}g</span>
            <span className="text-white/30">|</span>
            <span className="text-[#FF9F0A]">脂 {fmt01(activeStats.per100Fat)}g</span>
            {mode === 'toast' && (
              <>
                <span className="text-white/30">|</span>
                <span className="text-teal-200">入模 {fmtInt(toastStats.doughG / Math.max(1, toastBoxes))}g</span>
                <span className="text-white/30">|</span>
                <span className="text-cyan-200">水 {fmt01(toastStats.hydrationPct)}%</span>
              </>
            )}
            <span className="text-white/30">|</span>
            <span className="text-[#8A6FB0]">
              盐 {mode === 'cn' ? fmt01(cnStats.saltPctOnMain) : fmt01(toastStats.saltPctOnFlour)}%
            </span>
            <span className="text-white/30">|</span>
            <span className="text-[#2563EB]">
              糖 {mode === 'cn' ? fmt01(cnStats.sugarPctOnMain) : fmt01(toastStats.sugarPctOnFlour)}%
            </span>
          </div>
        </div>
      </div>

      <div
        style={{
          backgroundColor: theme.pageBg,
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))',
        }}
        className="mx-auto flex min-h-screen max-w-xl flex-col transition-colors duration-200"
      >
        {/* Scrollable Content */}
        <main ref={mainRef} className="flex-1 space-y-2.5 p-2.5">
          {/* ---------------- 配方页二级头：配方 / 热量 分段 + 模式胶囊 ---------------- */}
          {tab === 'recipe' && (
            <div className="flex items-center gap-2">
              <div className="flex rounded-xl  bg-[#F8FAFC] p-0.5">
                {(
                  [
                    { id: 'recipe' as const, label: '配方' },
                    { id: 'kcal' as const, label: '热量' },
                  ]
                ).map(({ id, label }) => {
                  const on = recipeSub === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setRecipeSub(id);
                        window.scrollTo({ top: 0 });
                      }}
                      className={`rounded-[10px] px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                        on ? 'bg-[#1D4ED8] text-white' : 'text-[#475569]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
                <span className="mx-0.5 my-1 w-px shrink-0 bg-[#E2E8F0]" />
                {renderGearButton()}
              </div>
              <div className="ml-auto flex items-center">{renderModePill()}</div>
            </div>
          )}

          {/* ---------------- TAB: RECIPE ---------------- */}
          {tab === 'recipe' && recipeSub === 'recipe' && (
            <>
              {/* Hero Card */}
              <div style={{ backgroundColor: theme.heroBg, color: theme.heroText, ...heroTexture }} className="rounded-2xl p-4 shadow-sm transition-colors duration-200">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium tracking-wide text-[#F1F5F9]/70">
                    <ModeIcon className="h-3.5 w-3.5" />
                    {mode === 'cn' ? '配方大师 · 中餐' : '配方大师 · 烘焙'}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const isCn = mode === 'cn';
                      const baseW = isCn ? cnStats.cookedW : toastStats.bakedW;
                      if (!(baseW > 0) || !(activeStats.per100Kcal > 0)) {
                        showToast('先把食材加进配方，并填好' + (isCn ? '熟重' : '烤重'));
                        return;
                      }
                      setRecipeGramsTarget({
                        kind: isCn ? 'cn' : 'toast',
                        id: '__current__',
                        g: String(Math.round((baseW > 0 ? baseW : 100) * 10) / 10),
                        meal: pickMeal ?? mealFromTs(Date.now()),
                      });
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-bold text-[#F1F5F9] ring-1 ring-white/25 active:scale-95 transition-transform cursor-pointer"
                    title="把这一份整份预填进「今日摄入」，克数可在弹窗里改"
                  >
                    <ClipboardList className="h-3 w-3" />
                    记入今日
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const isCn = mode === 'cn';
                      const cooked = isCn ? cnCookedW : toastBakedW;
                      const rawTotal = isCn ? cnStats.rawW : toastStats.doughG;
                      if (!(rawTotal > 0)) {
                        showToast('先把食材加进配方');
                        return;
                      }
                      if (!(cooked > 0)) {
                        showToast(`先在「热量」填实际${isCn ? '熟重' : '烤重'}再存成品`);
                        return;
                      }
                      const name = ((isCn ? cnName : toastName) || '').trim() || (isCn ? '未命名中餐' : '未命名吐司');
                      const nextItem: DishItem = {
                        id: `d_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        name,
                        kind: isCn ? 'cn' : 'toast',
                        createdAt: Date.now(),
                        cookedW: cooked,
                        kcal: activeStats.per100Kcal,
                        c: activeStats.per100Carb,
                        p: activeStats.per100Prot,
                        f: activeStats.per100Fat,
                        na: isCn ? cnStats.sodiumPer100Cooked : 0,
                        fb: activeStats.per100Fb,
                        ca: activeStats.per100Ca,
                        fe: activeStats.per100Fe,
                        zn: activeStats.per100Zn,
                        k: activeStats.per100Kp,
                        mgo: activeStats.per100Mgo,
                        vc: activeStats.per100Vc,
                      };
                      setDishes((prev) => {
                        const idx = prev.findIndex((d) => d.name === name);
                        if (idx >= 0) {
                          const next = [...prev];
                          next[idx] = { ...nextItem, id: prev[idx].id, createdAt: prev[idx].createdAt };
                          return next;
                        }
                        return [...prev, nextItem];
                      });
                      showToast(`已存成品「${name}」${fmtInt(nextItem.kcal)} kcal/100g`);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-bold text-[#F1F5F9] ring-1 ring-white/25 active:scale-95 transition-transform cursor-pointer"
                    title="按当前实际熟重把成品存进「成品库」，供摄入页记一笔直接选用"
                  >
                    <Save className="h-3 w-3" />
                    存成品
                  </button>
                  </div>
                </div>
                <h1 className="mt-1 text-xl font-bold tracking-tight">
                  {mode === 'cn' ? cnName : toastName}
                </h1>
                <p className="mt-1 text-xs text-[#F1F5F9]/85">
                  {mode === 'cn'
                    ? `主料 ${fmtInt(cnStats.mainG)}g · 生料 ${fmtInt(cnStats.rawW)}g · 熟重 ${fmtInt(cnStats.cookedW)}g · ${fmtInt(cnStats.per100Kcal)} kcal/100g`
                    : `总粉 ${fmtInt(toastStats.flourG)}g · 总面团 ${fmtInt(toastStats.doughG)}g · 每盒入模 ${fmtInt(toastStats.doughG / Math.max(1, toastBoxes))}g · 含水 ${fmt01(toastStats.hydrationPct)}% · ${fmtInt(toastStats.per100Kcal)} kcal/100g`}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
                  <span className="text-[#A855F7]">碳 {fmt01(activeStats.per100Carb)}g</span>
                  <span className="text-[#F5D022]">蛋 {fmt01(activeStats.per100Prot)}g</span>
                  <span className="text-[#FF9F0A]">脂 {fmt01(activeStats.per100Fat)}g</span>
                  <span className="text-[#8A6FB0]">
                    盐 {mode === 'cn' ? fmt01(cnStats.saltPctOnMain) : fmt01(toastStats.saltPctOnFlour)}%
                  </span>
                  <span className="text-[#2563EB]">
                    糖 {mode === 'cn' ? fmt01(cnStats.sugarPctOnMain) : fmt01(toastStats.sugarPctOnFlour)}%
                  </span>
                </div>
              </div>

              {/* Toolbar: Quick Scale + Save / Reset */}
              <div className="rounded-2xl  bg-[#F8FAFC] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={startCoverOldRecipe}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full  bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                  title="覆盖老配方：按同名配方覆盖，同名不存在会提示你"
                >
                  <BookmarkPlus className="h-3 w-3" />
                  覆盖老配方
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewRecipePick(true)}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#2563EB] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                  title="新建配方：可选新建中餐或烘焙空白配方"
                >
                  <Plus className="h-3 w-3" />
                  新建配方
                </button>
                <div className="ml-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleRestoreInitialRecipe}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-full  bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                    title="恢复当前配方为初始数值"
                  >
                    <RotateCcw className="h-3 w-3" />
                    恢复初始
                  </button>
                  <button
                    type="button"
                    onClick={handleTempSaveRecipe}
                    className="inline-flex items-center justify-center rounded-full bg-[#1D4ED8] p-2 text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                    title="临时保存当前修改"
                    aria-label="临时保存"
                  >
                    <Save className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              </div>

              {/* Weight & Key Ratio KPI Strip */}
              {mode === 'cn' ? (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="rounded-xl bg-[#F1F5F9] px-1.5 py-1 text-center">
                      <div className="text-[9.5px] leading-none text-[#475569]">盐当量 (对主料)</div>
                      <div className="mt-0.5 text-[13px] font-bold leading-tight text-[#0F172A]">{fmt01(cnStats.saltPctOnMain)}%</div>
                    </div>
                    <div className="rounded-xl bg-[#F1F5F9] px-1.5 py-1 text-center">
                      <div className="text-[9.5px] leading-none text-[#475569]">钠总量</div>
                      <div className="mt-0.5 text-[13px] font-bold leading-tight text-[#0F172A]">{fmtInt(cnStats.sodiumMg)} mg</div>
                    </div>
                  </div>

                  {tempCnDraft && (
                    <div className="flex items-center justify-between gap-2 rounded-2xl  bg-[#F8FAFC] px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-[#1D4ED8] px-1.5 py-0.5 text-[9px] font-bold text-white">临时配方</span>
                          <span className="truncate text-xs font-bold text-[#1E3A8A]">{tempCnDraft.name}</span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#1D4ED8]">
                          生重 {fmtInt(tempCnDraft.rawW)}g · 约 {fmtInt(tempCnDraft.kcal)} kcal · {new Date(tempCnDraft.ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={handleLoadTempRecipe}
                          className="rounded-lg bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          载入
                        </button>
                        <button
                          type="button"
                          onClick={handleClearTempRecipe}
                          className="rounded-lg p-1 text-[#475569] hover:bg-white/70 hover:text-[#DC2626] cursor-pointer"
                          title="清除临时配方"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl  bg-[#F8FAFC] p-2.5 space-y-1.5">
                    <div className="grid grid-cols-4 gap-1.5 items-center">
                      <label className="block">
                        <span className="text-[9.5px] font-medium text-[#475569]">熟成率 %</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={cnYieldText}
                          placeholder={fmt01(cnStats.estYieldPct)}
                          onFocus={() => setIsEditingYield(true)}
                          onBlur={() => {
                            setIsEditingYield(false);
                            const val = parseFloat(cnYieldText);
                            if (!Number.isFinite(val) || val <= 0) {
                              setCnCookedW(0);
                              setCnYieldText('');
                            } else if (cnStats.rawW > 0) {
                              setCnCookedW(trunc01((cnStats.rawW * val) / 100));
                              setCnYieldText(fmt01(val));
                            }
                          }}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setCnYieldText(raw);
                            const val = parseFloat(raw);
                            if (Number.isFinite(val) && val > 0 && cnStats.rawW > 0) {
                              setCnCookedW(trunc01((cnStats.rawW * val) / 100));
                            } else if (raw.trim() === '') {
                              setCnCookedW(0);
                            }
                          }}
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-[13px] font-semibold focus:border-[#2563EB] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9.5px] font-medium text-[#475569]">熟重 g</span>
                        <input
                          type="number"
                          value={cnCookedW > 0 ? cnCookedW : cnStats.estCookedW > 0 ? trunc01(cnStats.estCookedW) : ''}
                          placeholder={fmtInt(cnStats.estCookedW)}
                          onChange={(e) => setCnCookedW(Math.max(0, Number(e.target.value) || 0))}
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-[13px] font-semibold focus:border-[#2563EB] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9.5px] font-medium text-[#475569]">分装份数</span>
                        <input
                          type="number"
                          min={1}
                          value={cnSplits}
                          onChange={(e) => setCnSplits(Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-[13px] font-semibold focus:border-[#2563EB] focus:outline-none"
                        />
                      </label>
                      <div className="text-right">
                        <div className="text-[9.5px] text-[#475569]">每份约</div>
                        <div className="text-xs font-bold text-[#1D4ED8]">
                          {fmtInt(cnStats.totalKcal / cnSplits)}<span className="text-[9px] font-normal"> kcal</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2  pt-1.5 text-[10px] text-[#475569]">
                      <span>
                        预估熟成 <b className="text-[#1D4ED8]">{fmt01(cnStats.estYieldPct)}%</b>（约 <b className="text-[#0F172A]">{fmtInt(cnStats.estCookedW)}g</b>）
                        {(cnStats.meatG > 0 || cnStats.vegG > 0) && (
                          <span className="ml-1.5 text-[#64748B]">
                            肉/水产 {fmtInt(cnStats.meatG)}g · 素菜 {fmtInt(cnStats.vegG)}g
                          </span>
                        )}
                      </span>
                      {cnCookedW > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCnCookedW(0);
                            setCnYieldText('');
                          }}
                          className="shrink-0 rounded-md bg-[#F1F5F9] px-2 py-0.5 font-medium text-[#1D4ED8] active:scale-95"
                        >
                          恢复预估
                        </button>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-1.5">
                    <div className="rounded-xl bg-[#F1F5F9] px-1 py-1 text-center">
                      <div className="text-[9.5px] leading-none text-[#475569]">含水率</div>
                      <div className="mt-0.5 text-[13px] font-bold leading-tight text-[#0F172A]">{fmt01(toastStats.hydrationPct)}%</div>
                    </div>
                    <div className="rounded-xl bg-[#F1F5F9] px-1 py-1 text-center">
                      <div className="text-[9.5px] leading-none text-[#475569]">糖比例</div>
                      <div className="mt-0.5 text-[13px] font-bold leading-tight text-[#0F172A]">{fmt01(toastStats.sugarPctOnFlour)}%</div>
                    </div>
                    <div className="rounded-xl bg-[#F1F5F9] px-1 py-1 text-center">
                      <div className="text-[9.5px] leading-none text-[#475569]">油脂比例</div>
                      <div className="mt-0.5 text-[13px] font-bold leading-tight text-[#0F172A]">{fmt01(toastStats.fatPctOnFlour)}%</div>
                    </div>
                    <div className="rounded-xl bg-[#F1F5F9] px-1 py-1 text-center">
                      <div className="text-[9.5px] leading-none text-[#475569]">盐比例</div>
                      <div className="mt-0.5 text-[13px] font-bold leading-tight text-[#0F172A]">{fmt01(toastStats.saltPctOnFlour)}%</div>
                    </div>
                  </div>

                  {tempToastDraft && (
                    <div className="flex items-center justify-between gap-2 rounded-2xl  bg-[#F8FAFC] px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-[#1D4ED8] px-1.5 py-0.5 text-[9px] font-bold text-white">临时配方</span>
                          <span className="truncate text-xs font-bold text-[#1E3A8A]">{tempToastDraft.name}</span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#1D4ED8]">
                          生重 {fmtInt(tempToastDraft.doughG)}g · 约 {fmtInt(tempToastDraft.kcal)} kcal · {new Date(tempToastDraft.ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={handleLoadTempRecipe}
                          className="rounded-lg bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          载入
                        </button>
                        <button
                          type="button"
                          onClick={handleClearTempRecipe}
                          className="rounded-lg p-1 text-[#475569] hover:bg-white/70 hover:text-[#DC2626] cursor-pointer"
                          title="清除临时配方"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Toast Baking Yield / Baked Weight / Boxes & Total Slices Editor */}
                  <div className="rounded-2xl  bg-[#F8FAFC] p-2.5 space-y-1.5">
                    <div className="grid grid-cols-4 gap-1.5 items-center">
                      <label className="block">
                        <span className="text-[9.5px] font-medium text-[#475569]">烘烤得率 %</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={toastYieldText}
                          placeholder="88"
                          onFocus={() => setIsEditingToastYield(true)}
                          onBlur={() => {
                            setIsEditingToastYield(false);
                            const val = parseFloat(toastYieldText);
                            if (!Number.isFinite(val) || val <= 0) {
                              setToastBakedW(0);
                              setToastYieldText('88.0');
                            } else if (toastStats.doughG > 0) {
                              setToastBakedW(trunc01((toastStats.doughG * val) / 100));
                              setToastYieldText(fmt01(val));
                            }
                          }}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setToastYieldText(raw);
                            const val = parseFloat(raw);
                            if (Number.isFinite(val) && val > 0 && toastStats.doughG > 0) {
                              setToastBakedW(trunc01((toastStats.doughG * val) / 100));
                            } else if (raw.trim() === '') {
                              setToastBakedW(0);
                            }
                          }}
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-[13px] font-semibold focus:border-[#1D4ED8] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9.5px] font-medium text-[#475569]">熟重 g</span>
                        <input
                          type="number"
                          value={toastBakedW > 0 ? toastBakedW : toastStats.doughG > 0 ? trunc01(toastStats.doughG * 0.88) : ''}
                          placeholder={fmtInt(toastStats.doughG * 0.88)}
                          onChange={(e) => setToastBakedW(Math.max(0, Number(e.target.value) || 0))}
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-[13px] font-semibold focus:border-[#1D4ED8] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9.5px] font-medium text-[#475569]">盒数</span>
                        <input
                          type="number"
                          min={1}
                          value={toastBoxes}
                          onChange={(e) => setToastBoxes(Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-[13px] font-semibold focus:border-[#1D4ED8] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9.5px] font-medium text-[#475569]">总片数</span>
                        <input
                          type="number"
                          min={0.5}
                          step={0.5}
                          value={toastSlices}
                          onChange={(e) => setToastSlices(Math.max(0.5, parseFloat(e.target.value) || 0.5))}
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-[13px] font-semibold focus:border-[#1D4ED8] focus:outline-none"
                        />
                      </label>
                    </div>

                    {(() => {
                      const safeBoxes = Math.max(1, toastBoxes);
                      const totalSlices = Math.max(1, toastSlices);
                      const perSliceKcal = toastStats.totalKcal / totalSlices;
                      const perSliceG = toastStats.bakedW / totalSlices;
                      const perBoxDough = toastStats.doughG / safeBoxes;
                      return (
                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F1F5F9] px-2.5 py-2 text-center">
                          <div>
                            <div className="text-[9px] text-[#475569]">每盒入模量（{safeBoxes}盒）</div>
                            <div className="text-xs font-bold text-[#0F172A]">{fmtInt(perBoxDough)} g</div>
                          </div>
                          <div>
                            <div className="text-[9px] text-[#475569]">单片熟重（共{Number.isInteger(totalSlices) ? totalSlices : fmt01(totalSlices)}片）</div>
                            <div className="text-xs font-bold text-[#0F172A]">{fmt01(perSliceG)} g/片</div>
                          </div>
                          <div>
                            <div className="text-[9px] text-[#475569]">每片热量</div>
                            <div className="text-xs font-bold text-[#1D4ED8]">{fmtInt(perSliceKcal)} kcal</div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </>
              )}

              {/* Toast Preferment section (display + full inline editing) */}
              {mode === 'toast' && (() => {
                const flourOpts = Object.values(TOAST_LIB).filter((x) => x.flour || x.cat === '粉类');
                const liquidOpts = Object.values(TOAST_LIB).filter((x) => x.liq || x.cat === '液体');
                const yeastOpts = Object.values(TOAST_LIB).filter((x) => x.yeast || x.cat === '盐与酵母');
                const allToastOpts = Object.values(TOAST_LIB);
                return (
                  <div className="rounded-2xl  bg-[#F8FAFC] p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="h-3.5 w-1 rounded-full bg-[#1D4ED8]" />
                        <h3 className="text-xs font-bold text-[#1E3A8A]">种面配比</h3>
                        {toastPrefs.length > 0 && (
                          <span className="rounded-full bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-bold text-[#1E3A8A]">
                            {toastPrefs.length} 种 · 共 {fmt01(toastStats.prefG)}g
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => addToastPref('tang')}
                        style={{ backgroundColor: '#2962EA', boxShadow: '0 4px 10px rgba(41,98,234,0.28)' }}
                        className="rounded-full px-4 py-1.5 text-xs font-bold text-white transition-transform active:scale-95 cursor-pointer"
                        title="添加种面"
                      >
                        ＋ 添加种面
                      </button>
                    </div>

                    {toastPrefs.length === 0 ? (
                      <div className="rounded-xl  border-[#DBEAFE] bg-[#F1F5F9]/60 p-3 text-center">
                        <p className="text-[11px] text-[#475569]">当前为直接法（无种面），可一键添加：</p>
                        <div className="mt-2 flex flex-wrap justify-center gap-2">
                          {(['tang', 'yudane', 'pool', 'biga'] as const).map((k) => {
                            const kc = TOAST_KIND_COLOR[k];
                            return (
                              <button
                                key={k}
                                type="button"
                                onClick={() => addToastPref(k)}
                                style={{ color: kc.c, borderColor: kc.b, backgroundColor: kc.bg }}
                                className="rounded-full border px-4 py-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
                              >
                                ＋ {TOAST_KIND_LABEL[k]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {toastPrefs.map((pf, i) => {
                          const r = toastStats.prefResolved[i] || resolveToastPrefAmounts(pf, toastStats.mainFlourG);
                          const isEditing = editingPrefIdx === i;
                          const flourIng = pf.flourKey ? TOAST_LIB[pf.flourKey] : undefined;
                          const liqIng = pf.liquidKey ? TOAST_LIB[pf.liquidKey] : undefined;
                          const yeastIng = pf.yeastKey ? TOAST_LIB[pf.yeastKey] : undefined;
                          const flourSharePct = toastStats.flourG > 0 ? (r.flourG * 100) / toastStats.flourG : 0;

                          return (
                            <div
                              key={i}
                              className={`rounded-xl  p-2.5 transition-colors ${
                                isEditing
                                  ? 'border-[#1D4ED8] bg-white'
                                  : 'border-[#E2E8F0] bg-[#F1F5F9]/60'
                              }`}
                            >
                              {/* Header Row */}
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                  <span className="shrink-0 rounded bg-[#DBEAFE] px-1.5 py-0.5 text-[10px] font-bold text-[#1E3A8A]">
                                    {TOAST_KIND_LABEL[pf.kind] || pf.kind}
                                  </span>
                                  {renamingPrefIdx === i ? (
                                    <input
                                      type="text"
                                      autoFocus
                                      value={renamingPrefVal}
                                      onChange={(e) => setRenamingPrefVal(e.target.value)}
                                      onBlur={() => {
                                        const trimmed = renamingPrefVal.trim();
                                        if (trimmed && trimmed !== pf.name) {
                                          pushToastUndo(`重命名${pf.name || '种面'}`);
                                          updateToastPref(i, { name: trimmed });
                                        }
                                        setRenamingPrefIdx(null);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          (e.currentTarget as HTMLInputElement).blur();
                                        } else if (e.key === 'Escape') {
                                          setRenamingPrefIdx(null);
                                        }
                                      }}
                                      placeholder="输入种面名称"
                                      className="min-w-0 flex-1 rounded-md  bg-[#F1F5F9] px-1.5 py-0.5 text-xs font-bold text-[#0F172A] focus:outline-none"
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingPrefIdx(i);
                                        setRenamingPrefVal(pf.name || '');
                                      }}
                                      className="flex min-w-0 items-center gap-1 truncate text-left text-xs font-bold text-[#0F172A] hover:text-[#1D4ED8] transition-colors cursor-pointer"
                                      title="点击修改种面名称"
                                    >
                                      <span className="truncate">{pf.name || '未命名种面'}</span>
                                      <Pencil className="h-3 w-3 shrink-0 text-[#475569]" />
                                    </button>
                                  )}
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <span className="text-[11px] font-bold text-[#1D4ED8]">
                                    {fmt01(r.totalG)}g
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!isEditing) pushToastUndo(`编辑${pf.name || '种面'}`);
                                      setEditingPrefIdx(isEditing ? null : i);
                                    }}
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                                      isEditing
                                        ? 'bg-[#1D4ED8] text-white'
                                        : 'bg-[#F1F5F9] text-[#1D4ED8]'
                                    }`}
                                  >
                                    {isEditing ? '完成' : '编辑'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteToastPref(i)}
                                    className="rounded-md p-1 text-[#DC2626] hover:bg-[#FADAD4]/50 cursor-pointer"
                                    title="删除此种面"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Read-only summary using full-size SlideAdjustRow (same as main ingredient list) */}
                              {!isEditing && (
                                <div className="mt-2 space-y-1.5">
                                  <SlideAdjustRow
                                    label={flourIng?.n || pf.flourKey || '种面粉'}
                                    subtitle={`种面粉 · 占总粉 ${fmt01(flourSharePct)}%${flourIng ? ` · 约 ${fmtInt((ingKcalPer100(flourIng) * r.flourG) / 100)} kcal` : ''}`}
                                    grams={r.flourG}
                                    badgeText="粉类"
                                    badgeColor={TOAST_CAT_COLOR['粉类']}
                                    onChange={(g) => updateToastPrefPart(i, 'flour', g)}
                                    onHudChange={setHud}
                                    onSlideStart={() => pushToastUndo(`调整${pf.name || '种面'}粉重`)}
                                    onEdit={() =>
                                      setEditGramsTarget({
                                        idx: -1,
                                        label: `${pf.name || '种面'} · ${flourIng?.n || pf.flourKey || '粉'}`,
                                        value: fmt01(r.flourG),
                                        onApply: (num) => {
                                          pushToastUndo(`修改${pf.name || '种面'}粉重`);
                                          updateToastPrefPart(i, 'flour', num);
                                        },
                                      })
                                    }
                                  />
                                  <SlideAdjustRow
                                    label={liqIng?.n || pf.liquidKey || '种面液'}
                                    subtitle={`种面液 · 水合 ${fmt01(r.actualHydroPct)}%${liqIng ? ` · 约 ${fmtInt((ingKcalPer100(liqIng) * r.liquidG) / 100)} kcal` : ''}`}
                                    grams={r.liquidG}
                                    badgeText="液体"
                                    badgeColor={TOAST_CAT_COLOR['液体']}
                                    onChange={(g) => updateToastPrefPart(i, 'liquid', g)}
                                    onHudChange={setHud}
                                    onSlideStart={() => pushToastUndo(`调整${pf.name || '种面'}液重`)}
                                    onEdit={() =>
                                      setEditGramsTarget({
                                        idx: -1,
                                        label: `${pf.name || '种面'} · ${liqIng?.n || pf.liquidKey || '液'}`,
                                        value: fmt01(r.liquidG),
                                        onApply: (num) => {
                                          pushToastUndo(`修改${pf.name || '种面'}液重`);
                                          updateToastPrefPart(i, 'liquid', num);
                                        },
                                      })
                                    }
                                  />
                                  {pf.yeastKey && (
                                    <SlideAdjustRow
                                      label={yeastIng?.n || pf.yeastKey}
                                      subtitle={`种面酵母 · 占种面粉 ${r.flourG > 0 ? fmt01((r.yeastG * 100) / r.flourG) : '0.0'}%`}
                                      grams={r.yeastG}
                                      badgeText="酵母"
                                      badgeColor={TOAST_CAT_COLOR['盐与酵母']}
                                      onChange={(g) => updateToastPrefPart(i, 'yeast', g)}
                                      onHudChange={setHud}
                                      onSlideStart={() => pushToastUndo(`调整${pf.name || '种面'}酵母`)}
                                      onEdit={() =>
                                        setEditGramsTarget({
                                          idx: -1,
                                          label: `${pf.name || '种面'} · ${yeastIng?.n || pf.yeastKey}`,
                                          value: fmt01(r.yeastG),
                                          onApply: (num) => {
                                            pushToastUndo(`修改${pf.name || '种面'}酵母`);
                                            updateToastPrefPart(i, 'yeast', num);
                                          },
                                        })
                                      }
                                    />
                                  )}
                                  {r.extras.map((ex, j) => {
                                    const exIng = TOAST_LIB[ex.key];
                                    const exPct = toastStats.flourG > 0 ? (ex.g * 100) / toastStats.flourG : 0;
                                    return (
                                      <SlideAdjustRow
                                        key={`${ex.key}_${j}`}
                                        label={exIng?.n || ex.key}
                                        subtitle={`种面附加 · 烘焙百分比 ${fmt01(exPct)}%${exIng && ingKcalPer100(exIng) > 0 ? ` · 约 ${fmtInt((ingKcalPer100(exIng) * ex.g) / 100)} kcal` : ''}`}
                                        grams={ex.g}
                                        badgeText={exIng?.cat || '附加'}
                                        badgeColor={exIng?.cat ? (TOAST_CAT_COLOR[exIng.cat] || TOAST_CAT_COLOR['种面']) : TOAST_CAT_COLOR['种面']}
                                        onChange={(g) => updateToastPrefExtra(i, j, { g })}
                                        onHudChange={setHud}
                                        onSlideStart={() => pushToastUndo(`调整${pf.name || '种面'}${exIng?.n || ex.key}`)}
                                        onDelete={() => deleteToastPrefExtra(i, j)}
                                        onEdit={() =>
                                          setEditGramsTarget({
                                            idx: -1,
                                            label: `${pf.name || '种面'} · ${exIng?.n || ex.key}`,
                                            value: fmt01(ex.g),
                                            onApply: (num) => {
                                              pushToastUndo(`修改${pf.name || '种面'}${exIng?.n || ex.key}`);
                                              updateToastPrefExtra(i, j, { g: trunc01(num) });
                                            },
                                          })
                                        }
                                      />
                                    );
                                  })}
                                  <div className="flex items-center gap-3 px-1 pt-0.5 text-[10px] text-[#475569]">
                                    <span>占总粉 <strong className="text-[#1D4ED8]">{fmt01(flourSharePct)}%</strong></span>
                                    <span>水合率 <strong className="text-[#1D4ED8]">{fmt01(r.actualHydroPct)}%</strong></span>
                                    <span className="ml-auto text-[10px]">
                                      {pf.lockF ? '固定克重' : '按主粉比例'} · 长按左右滑调克数
                                    </span>
                                  </div>
                                </div>
                              )}

                              {/* Inline Editor */}
                              {isEditing && (
                                <div className="mt-2.5 space-y-2.5  pt-2.5 text-xs">
                                  <div className="grid grid-cols-3 gap-2">
                                    <label className="col-span-2 block">
                                      <span className="text-[10px] text-[#475569]">种面名称</span>
                                      <input
                                        type="text"
                                        value={pf.name}
                                        onChange={(e) => updateToastPref(i, { name: e.target.value })}
                                        className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1 text-xs font-medium focus:border-[#1D4ED8] focus:outline-none"
                                      />
                                    </label>
                                    <label className="block">
                                      <span className="text-[10px] text-[#475569]">类型</span>
                                      <select
                                        value={pf.kind}
                                        onChange={(e) => switchToastPrefKind(i, e.target.value)}
                                        className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-xs font-medium focus:border-[#1D4ED8] focus:outline-none"
                                      >
                                        {Object.entries(TOAST_KIND_LABEL).map(([k, lbl]) => (
                                          <option key={k} value={k}>{lbl}</option>
                                        ))}
                                      </select>
                                    </label>
                                  </div>

                                  <div className="text-[10px] text-[#475569]">长按各行空白或标签左右滑动可直接调克数</div>
                                  {/* Flour */}
                                  <SlideEditRow
                                    label={`${pf.name || '种面'} · ${flourIng?.n || '粉重'}`}
                                    value={r.flourG}
                                    onChange={(g) => updateToastPrefPart(i, 'flour', g)}
                                    onHudChange={setHud}
                                    onSlideStart={() => pushToastUndo(`调整${pf.name || '种面'}粉重`)}
                                    className="grid grid-cols-12 items-end gap-1.5"
                                  >
                                    <label className="col-span-5 block">
                                      <span className="text-[10px] text-[#475569]">粉类</span>
                                      <select
                                        value={pf.flourKey || 'breadflour'}
                                        onChange={(e) => updateToastPref(i, { flourKey: e.target.value })}
                                        className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-xs focus:border-[#1D4ED8] focus:outline-none"
                                      >
                                        {flourOpts.map((opt) => (
                                          <option key={opt.k_id} value={opt.k_id}>{opt.n}</option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="col-span-4 block">
                                      <span className="text-[10px] text-[#475569]">
                                        {pf.lockF ? '粉重 g' : '占主粉 %'}
                                      </span>
                                      {pf.lockF ? (
                                        <input
                                          type="number"
                                          step="0.1"
                                          min="0"
                                          value={pf.fg ?? r.flourG}
                                          onChange={(e) => {
                                            const v = Math.max(0, Number(e.target.value) || 0);
                                            updateToastPrefPart(i, 'flour', v);
                                          }}
                                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1 text-xs font-bold focus:border-[#1D4ED8] focus:outline-none"
                                        />
                                      ) : (
                                        <input
                                          type="number"
                                          step="0.5"
                                          min="0"
                                          value={pf.pct ?? 0}
                                          onChange={(e) => {
                                            const v = Math.max(0, Number(e.target.value) || 0);
                                            updateToastPref(i, { pct: v, lockF: false });
                                          }}
                                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1 text-xs font-bold focus:border-[#1D4ED8] focus:outline-none"
                                        />
                                      )}
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateToastPref(
                                          i,
                                          pf.lockF
                                            ? { lockF: false, pct: toastStats.mainFlourG > 0 ? trunc01((r.flourG * 100) / toastStats.mainFlourG) : pf.pct || 10 }
                                            : { lockF: true, fg: trunc01(r.flourG) }
                                        )
                                      }
                                      className="col-span-3 rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-[10px] font-bold text-[#1D4ED8] cursor-pointer"
                                    >
                                      {pf.lockF ? '固定g' : '按比例%'}
                                    </button>
                                  </SlideEditRow>

                                  {/* Liquid */}
                                  <SlideEditRow
                                    label={`${pf.name || '种面'} · ${liqIng?.n || '液重'}`}
                                    value={r.liquidG}
                                    onChange={(g) => updateToastPrefPart(i, 'liquid', g)}
                                    onHudChange={setHud}
                                    onSlideStart={() => pushToastUndo(`调整${pf.name || '种面'}液重`)}
                                    className="grid grid-cols-12 items-end gap-1.5"
                                  >
                                    <label className="col-span-5 block">
                                      <span className="text-[10px] text-[#475569]">液体</span>
                                      <select
                                        value={pf.liquidKey || 'water'}
                                        onChange={(e) => updateToastPref(i, { liquidKey: e.target.value })}
                                        className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-xs focus:border-[#1D4ED8] focus:outline-none"
                                      >
                                        {liquidOpts.map((opt) => (
                                          <option key={opt.k_id} value={opt.k_id}>{opt.n}</option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="col-span-4 block">
                                      <span className="text-[10px] text-[#475569]">
                                        {pf.lockL ? '液重 g' : '液/粉倍率'}
                                      </span>
                                      {pf.lockL ? (
                                        <input
                                          type="number"
                                          step="0.1"
                                          min="0"
                                          value={pf.lg ?? r.liquidG}
                                          onChange={(e) => {
                                            const v = Math.max(0, Number(e.target.value) || 0);
                                            updateToastPrefPart(i, 'liquid', v);
                                          }}
                                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1 text-xs font-bold focus:border-[#1D4ED8] focus:outline-none"
                                        />
                                      ) : (
                                        <input
                                          type="number"
                                          step="0.1"
                                          min="0"
                                          value={pf.hydro ?? 1}
                                          onChange={(e) => {
                                            const v = Math.max(0, Number(e.target.value) || 0);
                                            updateToastPref(i, { hydro: v, lockL: false });
                                          }}
                                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1 text-xs font-bold focus:border-[#1D4ED8] focus:outline-none"
                                        />
                                      )}
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateToastPref(
                                          i,
                                          pf.lockL
                                            ? { lockL: false, hydro: r.flourG > 0 ? Math.round((r.liquidG / r.flourG) * 100) / 100 : pf.hydro || 1 }
                                            : { lockL: true, lg: trunc01(r.liquidG) }
                                        )
                                      }
                                      className="col-span-3 rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-[10px] font-bold text-[#1D4ED8] cursor-pointer"
                                    >
                                      {pf.lockL ? '固定g' : '按倍率'}
                                    </button>
                                  </SlideEditRow>

                                  {/* Yeast */}
                                  <SlideEditRow
                                    label={`${pf.name || '种面'} · ${yeastIng?.n || '酵母'}`}
                                    value={pf.yeastKey ? (pf.yg ?? 0) : 0}
                                    disabled={!pf.yeastKey}
                                    onChange={(g) => updateToastPrefPart(i, 'yeast', g)}
                                    onHudChange={setHud}
                                    onSlideStart={() => pushToastUndo(`调整${pf.name || '种面'}酵母`)}
                                    className="grid grid-cols-12 items-end gap-1.5"
                                  >
                                    <label className="col-span-5 block">
                                      <span className="text-[10px] text-[#475569]">酵母</span>
                                      <select
                                        value={pf.yeastKey || ''}
                                        onChange={(e) => {
                                          const yk = e.target.value;
                                          updateToastPref(i, {
                                            yeastKey: yk,
                                            yg: yk ? (pf.yg && pf.yg > 0 ? pf.yg : 1) : 0,
                                            lockY: true,
                                          });
                                        }}
                                        className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-xs focus:border-[#1D4ED8] focus:outline-none"
                                      >
                                        <option value="">无酵母</option>
                                        {yeastOpts.map((opt) => (
                                          <option key={opt.k_id} value={opt.k_id}>{opt.n}</option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="col-span-4 block">
                                      <span className="text-[10px] text-[#475569]">酵母 g</span>
                                      <input
                                        type="number"
                                        step="0.1"
                                        min="0"
                                        disabled={!pf.yeastKey}
                                        value={pf.yeastKey ? (pf.yg ?? 0) : 0}
                                        onChange={(e) => {
                                          const v = Math.max(0, Number(e.target.value) || 0);
                                          updateToastPrefPart(i, 'yeast', v);
                                        }}
                                        className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1 text-xs font-bold disabled:bg-[#F1F5F9] disabled:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                                      />
                                    </label>
                                    <div className="col-span-3 pb-1 text-right text-[10px] text-[#475569]">
                                      水合 {fmt01(r.actualHydroPct)}%
                                    </div>
                                  </SlideEditRow>

                                  {/* Extras */}
                                  <div className="space-y-1.5  border-[#E2E8F0] pt-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] font-bold text-[#475569]">
                                        附加材料（糖、盐、奶油等）
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => addToastPrefExtra(i)}
                                        className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8] cursor-pointer"
                                      >
                                        ＋ 添加
                                      </button>
                                    </div>
                                    {(pf.extras || []).length === 0 ? (
                                      <div className="text-[10px] text-[#94A3B8]">暂无附加材料</div>
                                    ) : (
                                      (pf.extras || []).map((ex, j) => (
                                        <SlideEditRow
                                          key={j}
                                          label={`${pf.name || '种面'} · ${TOAST_LIB[ex.key]?.n || ex.key}`}
                                          value={ex.g}
                                          onChange={(g) => updateToastPrefExtra(i, j, { g })}
                                          onHudChange={setHud}
                                          onSlideStart={() => pushToastUndo(`调整${pf.name || '种面'}${TOAST_LIB[ex.key]?.n || ex.key}`)}
                                          className="flex items-center gap-1.5"
                                        >
                                          <select
                                            value={ex.key}
                                            onChange={(e) => updateToastPrefExtra(i, j, { key: e.target.value })}
                                            className="min-w-0 flex-1 rounded-lg  bg-[#F1F5F9] px-1.5 py-1 text-xs focus:border-[#1D4ED8] focus:outline-none"
                                          >
                                            {allToastOpts.map((opt) => (
                                              <option key={opt.k_id} value={opt.k_id}>{opt.n}</option>
                                            ))}
                                          </select>
                                          <input
                                            type="number"
                                            step="0.1"
                                            min="0"
                                            value={ex.g}
                                            onChange={(e) =>
                                              updateToastPrefExtra(i, j, { g: Math.max(0, Number(e.target.value) || 0) })
                                            }
                                            className="w-20 rounded-lg  bg-[#F1F5F9] px-2 py-1 text-xs font-bold focus:border-[#1D4ED8] focus:outline-none"
                                          />
                                          <span className="text-[10px] text-[#475569]">g</span>
                                          <button
                                            type="button"
                                            onClick={() => deleteToastPrefExtra(i, j)}
                                            className="rounded p-1 text-[#DC2626] hover:bg-[#FADAD4]/50 cursor-pointer"
                                            title="移除附加材料"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </button>
                                        </SlideEditRow>
                                      ))
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Ingredients Hint */}
              <div className="flex items-center gap-1 px-1">
                <ModeIcon className="h-3 w-3 text-[#0F172A]" />
                <h2 className="text-sm font-bold text-[#0F172A]">食材清单</h2>
              </div>

              {/* 快捷倍率 + 撤销：挪到食材清单标题下面 */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[0.5, 1.5, 2].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => scaleRecipe(f)}
                    className="rounded-lg  bg-[#F1F5F9] px-2.5 py-1 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                  >
                    {f}×
                  </button>
                ))}
                <button
                  type="button"
                  disabled={(mode === 'cn' ? cnUndoStack.length : toastUndoStack.length) === 0}
                  onClick={performUndo}
                  className={`inline-flex items-center gap-1 rounded-lg  px-2.5 py-1 text-xs font-semibold transition-colors ${
                    (mode === 'cn' ? cnUndoStack.length : toastUndoStack.length) > 0
                      ? 'border-[#2563EB]/50 bg-[#DBEAFE] text-[#1D4ED8] hover:bg-[#DBEAFE] cursor-pointer'
                      : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]/50 cursor-not-allowed'
                  }`}
                  title="撤销上一步修改"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  {(mode === 'cn' ? cnUndoStack.length : toastUndoStack.length) > 0
                    ? `撤销 (${mode === 'cn' ? cnUndoStack.length : toastUndoStack.length})`
                    : '撤销'}
                </button>
                {/* 比例锁：跟在撤销右边，样式与这一行按钮一致，只留锁图标 */}
                <button
                  type="button"
                  onClick={() =>
                    mode === 'cn'
                      ? setCnRatioLock((v) => !v)
                      : setToastRatioLock((v) => !v)
                  }
                  className={`inline-flex items-center justify-center rounded-lg  px-2.5 py-1 transition-colors cursor-pointer ${
                    (mode === 'cn' ? cnRatioLock : toastRatioLock)
                      ? 'border-[#2563EB]/50 bg-[#DBEAFE] text-[#1D4ED8] hover:bg-[#DBEAFE]'
                      : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569] hover:bg-[#F1F5F9]'
                  }`}
                  title={`点按开关比例锁（当前${(mode === 'cn' ? cnRatioLock : toastRatioLock) ? '开' : '关'}）：开启后改任一材料克重，全部材料等比跟着变`}
                  aria-label="比例锁"
                >
                  {(mode === 'cn' ? cnRatioLock : toastRatioLock) ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {/* CN Grouped Ingredient List */}
              {mode === 'cn' ? (
                cnItems.length === 0 ? (
                  <div className="rounded-2xl  bg-white p-6 text-center">
                    <p className="text-sm font-medium text-[#475569]">当前配方还没有食材</p>
                    <div className="mt-3 grid grid-cols-4 gap-1.5">
                      {CN_QUICK_STAGES.map((sg) => {
                        const c = STAGE_COLOR[sg];
                        return (
                          <button
                            key={sg}
                            type="button"
                            onClick={() => openCnPicker(sg)}
                            className="inline-flex items-center justify-center gap-1 rounded-full px-1 py-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
                            style={{ color: c, backgroundColor: `${c}18` }}
                          >
                            <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                            {sg}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {CN_STAGES.map((sg) => {
                      const rows = cnGrouped[sg];
                      if (rows.length === 0) return null;
                      const c = STAGE_COLOR[sg];
                      const sumG = rows.reduce((acc, r) => acc + r.item.g, 0);
                      return (
                        <div
                          key={sg}
                          className="space-y-1 rounded-2xl  p-2.5"
                          style={{ backgroundColor: theme.cardBg }}
                        >
                          <div className="flex items-center justify-between px-0.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-3.5 w-1 rounded-full"
                                style={{ backgroundColor: c }}
                              />
                              <span className="text-xs font-bold" style={{ color: c }}>
                                {sg}
                              </span>
                              <span className="text-[11px] text-[#475569]">{fmt01(sumG)}g</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openCnPicker(sg)}
                              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full  bg-[#EFF6FF] text-[#2563EB] transition-transform active:scale-95"
                              title={`向${sg}添加材料`}
                            >
                              <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                            </button>
                          </div>
                          {rows.map(({ idx, item }) => {
                            const ing = CN_LIB[item.key];
                            const kcal = (ingKcalPer100(ing) * item.g) / 100;
                            return (
                              <SlideAdjustRow
                                key={`${item.key}_${idx}`}
                                label={ing?.n || item.key}
                                subtitle={kcal > 0 ? `约 ${fmtInt(kcal)} kcal` : undefined}
                                grams={item.g}
                                badgeText={sg}
                                badgeColor={c}
                                onChange={(g) => updateCnGrams(idx, g)}
                                onHudChange={setHud}
                                onSwap={() => {
                                  setSwapIdx(idx);
                                  setSwapMode('weight');
                                }}
                                onSlideStart={() => pushCnUndo(`调整${ing?.n || item.key}`)}
                                onLongPress={() => setMoveStageTarget({ idx, name: ing?.n || item.key, stage: sg })}
                                onBadgeClick={() => setMoveStageTarget({ idx, name: ing?.n || item.key, stage: sg })}
                                onDelete={() => { pushCnUndo(`删除${ing?.n || item.key}`); setCnItems((prev) => prev.filter((_, i) => i !== idx)); }}
                                onEdit={() =>
                                  setEditGramsTarget({
                                    idx,
                                    label: ing?.n || item.key,
                                    value: fmt01(item.g),
                                  })
                                }
                              />
                            );
                          })}
                        </div>
                      );
                    })}

                    {/* Auto-hiding bottom quick-add bar: keeps 主料 whenever missing! */}
                    {missingQuickStages.length > 0 && (
                      <div className="flex flex-wrap justify-center gap-2 rounded-2xl  bg-white p-3">
                        {missingQuickStages.map((sg) => {
                          return (
                            <button
                              key={sg}
                              type="button"
                              onClick={() => openCnPicker(sg)}
                              className="inline-flex items-center gap-1 rounded-full  bg-[#EFF6FF] px-3 py-1.5 text-xs font-bold text-[#2563EB] transition-transform active:scale-95 cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                              {sg}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )
              ) : (
                /* Toast Ingredient List —— 按食材库分类分组展示 */
                <div className="space-y-1.5">
                  {toastItems.length === 0 ? (
                    <div className="rounded-2xl  bg-white p-6 text-center">
                      <p className="text-sm font-medium text-[#475569]">当前烘焙配方还没有材料</p>
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        {TOAST_QUICK_CATS.map((cat) => {
                          const c = TOAST_CAT_COLOR[cat] || '#3069F1';
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => openToastPicker(cat)}
                              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
                              style={{ color: c, backgroundColor: `${c}18` }}
                              title={`向${cat}添加材料`}
                            >
                              <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                              {cat}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    toastGrouped.map(({ cat, rows }) => {
                      const c = TOAST_CAT_COLOR[cat] || '#1D4ED8';
                      const sumG = rows.reduce((acc, r) => acc + r.item.g, 0);
                      return (
                        <div
                          key={cat}
                          className="space-y-1 rounded-2xl  p-2.5"
                          style={{ backgroundColor: theme.cardBg }}
                        >
                          <div className="flex items-center justify-between px-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="h-3.5 w-1 rounded-full" style={{ backgroundColor: c }} />
                              <span className="text-xs font-bold" style={{ color: c }}>
                                {cat}
                              </span>
                              <span className="text-[11px] text-[#475569]">{fmt01(sumG)}g</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openToastPicker(cat)}
                              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full  bg-[#EFF6FF] text-[#2563EB] transition-transform active:scale-95"
                              title={`向${cat}添加材料`}
                            >
                              <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                            </button>
                          </div>
                          {rows.map(({ idx, item }) => {
                            const ing = TOAST_LIB[item.key];
                            const kcal = (ingKcalPer100(ing) * item.g) / 100;
                            const pctOnFlour = toastStats.flourG > 0 ? (item.g * 100) / toastStats.flourG : 0;
                            return (
                              <SlideAdjustRow
                                key={`${item.key}_${idx}`}
                                label={item.name || ing?.n || item.key}
                                subtitle={`烘焙百分比 ${fmt01(pctOnFlour)}%${kcal > 0 ? ` · 约 ${fmtInt(kcal)} kcal` : ''}${item.note ? ` · ${item.note}` : ''}`}
                                grams={item.g}
                                badgeText={item.cat || ing?.cat || cat}
                                badgeColor={c}
                                fineThreshold={50}
                                onChange={(g) => updateToastGrams(idx, g)}
                                onHudChange={setHud}
                                onSwap={() => {
                                  setSwapIdx(idx);
                                  setSwapMode('weight');
                                }}
                                onSlideStart={() => pushToastUndo(`调整${item.name || ing?.n || item.key}`)}
                                onDelete={() => { pushToastUndo(`删除${item.name || ing?.n || item.key}`); setToastItems((prev) => prev.filter((_, i) => i !== idx)); }}
                                onEdit={() =>
                                  setEditGramsTarget({
                                    idx,
                                    label: item.name || ing?.n || item.key,
                                    value: fmt01(item.g),
                                  })
                                }
                              />
                            );
                          })}
                        </div>
                      );
                    })
                  )}

                  {toastItems.length > 0 && missingQuickCats.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-2 rounded-2xl  bg-white p-3">
                      {missingQuickCats.map((cat) => {
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => openToastPicker(cat)}
                            className="inline-flex items-center gap-1 rounded-full  bg-[#EFF6FF] px-3 py-1.5 text-xs font-bold text-[#2563EB] transition-transform active:scale-95 cursor-pointer"
                            title={`向${cat}添加材料`}
                          >
                            <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 备注（中餐/烘焙统一，最下方单层编辑框） */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm font-bold text-[#0F172A]">备注</h2>
                </div>
                <textarea
                  ref={noteRef}
                  rows={1}
                  value={mode === 'cn' ? cnNote : toastNote}
                  onChange={(e) => (mode === 'cn' ? setCnNote(e.target.value) : setToastNote(e.target.value))}
                  placeholder={
                    mode === 'cn'
                      ? '记录火候、调料替换或口味微调...'
                      : (TOAST_PRESETS.find((p) => p.name === toastName)?.desc || '记录揉面温度、发酵时间、烤温及风味要点...')
                  }
                  className="min-h-[44px] w-full resize-none overflow-hidden rounded-2xl  bg-[#F8FAFC] px-3 py-2.5 text-[11px] leading-relaxed text-[#334155] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            </>
          )}

          {/* ---------------- TAB: CATALOG ---------------- */}
          {/* ---------------- TAB: CATALOG（目录） ---------------- */}
          {/* 食材库已升为一级页签（底栏「目录」右边），目录页不再挂二级胶囊 */}


          {tab === 'catalog' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#475569]">
                  目录 · {mode === 'cn' ? '中餐配方' : '烘焙配方'}
                </span>
                {renderModePill()}
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-2 h-4 w-4 text-[#475569]" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder={mode === 'cn' ? '搜索中餐配方、分类或标签...' : '搜索吐司配方或工艺...'}
                  className="w-full rounded-xl  bg-[#F8FAFC] py-1.5 pl-9 pr-3 text-sm focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              {/* 中餐 / 烘焙 双模式分类同时显示：点具体分类直接进对应配方页 */}
              <div className="space-y-1">
                {([
                  {
                    m: 'cn' as AppMode,
                    label: '中餐',
                    icon: <Soup className="h-3 w-3" />,
                    cats: [
                      '全部',
                      '自建',
                      ...Array.from(
                        new Set(
                          [...cnCustom, ...CN_PRESETS.map((p) => cnPresetEdits[p.id] || p)].map((p) => p.seasonName || '其他')
                        )
                      ).filter((c) => c !== '自建'),
                    ],
                  },
                  {
                    m: 'toast' as AppMode,
                    label: '烘焙',
                    icon: <Croissant className="h-3 w-3" />,
                    cats: ['全部', '自建', 'direct', 'tang', 'yudane', 'pool', 'biga'],
                  },
                ]).map((g) => (
                  <div key={g.m} className="flex items-center gap-1">
                    {/* 「中餐全部 / 烘焙全部」同时充当这一组的组标：带模式图标、比旁边分类略大 */}
                    <div className="flex gap-1 overflow-x-auto pb-0.5">
                      {g.cats.map((cat) => {
                        const isAll = cat === '全部';
                        const lbl =
                          g.m === 'toast'
                            ? cat === 'direct'
                              ? '直接法'
                              : isAll
                                ? `${g.label}全部`
                                : cat === '自建'
                                  ? cat
                                  : TOAST_KIND_LABEL[cat] || cat
                            : isAll
                              ? `${g.label}全部`
                              : cat;
                        const active = mode === g.m && catalogFilter === cat;
                        return (
                          <button
                            key={`${g.m}-${cat}`}
                            type="button"
                            onClick={() => pickCatalogCat(g.m, cat)}
                            title={isAll ? `当前${mode === g.m ? '正显示' : '未显示'}这一组分类` : undefined}
                            className={`shrink-0 rounded-full font-semibold transition-colors cursor-pointer ${
                              isAll
                                ? 'inline-flex items-center gap-1 px-2 py-1 text-[11px]'
                                : 'px-2 py-0.5 text-[10.5px]'
                            } ${active ? 'bg-[#0F172A] text-[#F1F5F9]' : 'bg-[#F1F5F9] text-[#475569]'}`}
                          >
                            {isAll && g.icon}
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              {/* Sort bar */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#475569]">
                  <ArrowUpDown className="h-3 w-3" /> 排序
                </span>
                {(
                  [
                    ['time', '添加时间'],
                    ['name', '名称排序'],
                  ] as const
                ).map(([sKey, sLbl]) => {
                  const active = catalogSort === sKey;
                  const arrow = active ? (catalogSortDir === 'asc' ? ' ↑' : ' ↓') : '';
                  return (
                    <button
                      key={sKey}
                      type="button"
                      onClick={() => {
                        if (catalogSort === sKey) {
                          setCatalogSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                        } else {
                          setCatalogSort(sKey);
                          setCatalogSortDir(sKey === 'name' ? 'asc' : 'desc');
                        }
                      }}
                      className={`shrink-0 rounded-lg px-2.5 py-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-[#F8FAFC] text-[#475569] '
                      }`}
                      title="再次点击可切换正序/倒序"
                    >
                      {sLbl}{arrow}
                    </button>
                  );
                })}
              </div>

              {mode === 'cn' ? (
                <div className="space-y-1.5">
                  {[...cnCustom, ...CN_PRESETS.map((p) => cnPresetEdits[p.id] || p)]
                    .map((r) => {
                      let rawW = 0, mainG = 0, seasonNa = 0, sugarG = 0, kcal = 0, c = 0, p = 0, f = 0;
                      r.items.forEach((it) => {
                        const ing = CN_LIB[it.key];
                        const g = Math.max(0, it.g);
                        rawW += g;
                        if (!ing) return;
                        if (ing.main || normalizeStage(it.stage, ing) === '主料') mainG += g;
                        if (!ing.k_id.toLowerCase().includes('soda') && !ing.n.includes('小苏打')) seasonNa += (ing.na * g) / 100;
                        sugarG += (getAddedSugarPer100(ing) * g) / 100;
                        kcal += (ingKcalPer100(ing) * g) / 100;
                        c += (ing.c * g) / 100;
                        p += (ing.p * g) / 100;
                        f += (ing.f * g) / 100;
                      });
                      const cw = r.cookedW > 0 ? r.cookedW : rawW;
                      const per100Kcal = cw > 0 ? (kcal * 100) / cw : 0;
                      const per100C = cw > 0 ? (c * 100) / cw : 0;
                      const per100P = cw > 0 ? (p * 100) / cw : 0;
                      const per100F = cw > 0 ? (f * 100) / cw : 0;
                      const saltPct = mainG > 0 ? ((seasonNa / 393.4) * 100) / mainG : 0;
                      return { r, mainG, per100Kcal, per100C, per100P, per100F, saltPct, sugarG };
                    })
                    .filter(({ r }) => {
                      const q = catalogSearch.trim().toLowerCase();
                      const qOk =
                        !q ||
                        r.name.toLowerCase().includes(q) ||
                        (r.tag || '').toLowerCase().includes(q) ||
                        (r.seasonName || '').toLowerCase().includes(q);
                      const fOk =
                        catalogFilter === '全部' ||
                        (catalogFilter === '自建' ? r.isCustom : (r.seasonName || '其他') === catalogFilter);
                      return qOk && fOk;
                    })
                    .map((item, origIdx) => ({ ...item, origIdx }))
                    .sort((a, b) => {
                      if (catalogSort === 'name') {
                        const cmp = a.r.name.localeCompare(b.r.name, 'zh-Hans-CN');
                        return catalogSortDir === 'asc' ? cmp : -cmp;
                      }
                      // time sort: origIdx 0 is newest; desc = newest first, asc = oldest first
                      const tsA = Number(a.r.createdAt) || Number(String(a.r.id || '').split('_').pop()) || 0, tsB = Number(b.r.createdAt) || Number(String(b.r.id || '').split('_').pop()) || 0;
                      if (tsA !== tsB) return catalogSortDir === 'desc' ? tsB - tsA : tsA - tsB;
                      return catalogSortDir === 'desc' ? a.origIdx - b.origIdx : b.origIdx - a.origIdx;
                    })
                    .map(({ r, mainG, per100Kcal, per100C, per100P, per100F, saltPct, sugarG }) => (
                      <CatalogCard
                        key={r.id}
                        name={r.name}
                        catBadge={r.seasonName || '其他'}
                        isCustom={r.isCustom}
                        isEdited={Boolean(cnPresetEdits[r.id])}
                        kcalPer100={per100Kcal}
                        lineMain={`主料 ${fmtInt(mainG)}g`}
                        c={per100C}
                        p={per100P}
                        f={per100F}
                        saltText={`盐 ${fmt01(saltPct)}%`}
                        sugarText={`糖 ${fmt01(sugarG)}g`}
                        accentColor="#2563EB"
                        onOpen={() => loadCnRecipe(r)}
                        onEdit={() => {
                          setCatAddKey('');
                          setEditingCatalogCn({
                            ...r,
                            items: r.items.map((it) => ({ ...it })),
                          });
                        }}
                      />
                    ))}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {[...toastCustom, ...TOAST_PRESETS.map((p) => toastPresetEdits[p.id] || p)]
                    .map((r) => {
                      let flourG = 0, doughG = 0, waterEq = 0, saltG = 0, sugarG = 0, kcal = 0, c = 0, p = 0, f = 0;
                      r.items.forEach((it) => {
                        const ing = TOAST_LIB[it.key];
                        const g = Math.max(0, it.g);
                        doughG += g;
                        if (!ing) return;
                        if (ing.flour) flourG += g;
                        waterEq += (ing.w * g) / 100;
                        if (ing.salt) saltG += g;
                        sugarG += (getAddedSugarPer100(ing) * g) / 100;
                        kcal += (ingKcalPer100(ing) * g) / 100;
                        c += (ing.c * g) / 100;
                        p += (ing.p * g) / 100;
                        f += (ing.f * g) / 100;
                      });
                      const bw = doughG * 0.88;
                      const per100Kcal = bw > 0 ? (kcal * 100) / bw : 0;
                      const per100C = bw > 0 ? (c * 100) / bw : 0;
                      const per100P = bw > 0 ? (p * 100) / bw : 0;
                      const per100F = bw > 0 ? (f * 100) / bw : 0;
                      const saltPct = flourG > 0 ? (saltG * 100) / flourG : 0;
                      const sugarPct = flourG > 0 ? (sugarG * 100) / flourG : 0;
                      const hydro = flourG > 0 ? (waterEq * 100) / flourG : 0;
                      return { r, flourG, hydro, per100Kcal, per100C, per100P, per100F, saltPct, sugarPct };
                    })
                    .filter(({ r }) => {
                      const q = catalogSearch.trim().toLowerCase();
                      const qOk = !q || r.name.toLowerCase().includes(q) || (r.tag || '').toLowerCase().includes(q);
                      const fOk =
                        catalogFilter === '全部' ||
                        (catalogFilter === '自建' ? r.isCustom : r.cat === catalogFilter);
                      return qOk && fOk;
                    })
                    .map((item, origIdx) => ({ ...item, origIdx }))
                    .sort((a, b) => {
                      if (catalogSort === 'name') {
                        const cmp = a.r.name.localeCompare(b.r.name, 'zh-Hans-CN');
                        return catalogSortDir === 'asc' ? cmp : -cmp;
                      }
                      // time sort: origIdx 0 is newest; desc = newest first, asc = oldest first
                      const tsA = Number(a.r.createdAt) || Number(String(a.r.id || '').split('_').pop()) || 0, tsB = Number(b.r.createdAt) || Number(String(b.r.id || '').split('_').pop()) || 0;
                      if (tsA !== tsB) return catalogSortDir === 'desc' ? tsB - tsA : tsA - tsB;
                      return catalogSortDir === 'desc' ? a.origIdx - b.origIdx : b.origIdx - a.origIdx;
                    })
                    .map(({ r, flourG, hydro, per100Kcal, per100C, per100P, per100F, saltPct, sugarPct }) => (
                      <CatalogCard
                        key={r.id}
                        name={r.name}
                        catBadge={r.tag || '吐司'}
                        isCustom={r.isCustom}
                        isEdited={Boolean(toastPresetEdits[r.id])}
                        kcalPer100={per100Kcal}
                        lineMain={`粉 ${fmtInt(flourG)}g · 水 ${fmt01(hydro)}%`}
                        c={per100C}
                        p={per100P}
                        f={per100F}
                        saltText={`盐 ${fmt01(saltPct)}%`}
                        sugarText={`糖 ${fmt01(sugarPct)}%`}
                        accentColor="#2563EB"
                        onOpen={() => loadToastRecipe(r)}
                        onEdit={() => {
                          setCatAddKey('');
                          setEditingCatalogToast({
                            ...r,
                            items: r.items.map((it) => ({ ...it })),
                          });
                        }}
                      />
                    ))}
                </div>
              )}

              <div className="flex items-center justify-center gap-1.5 pt-1 text-[10px] text-[#CBD5E1]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    syncState.kind === 'ok' ? 'bg-[#3E7B5A]' : syncState.kind === 'err' ? 'bg-[#DC2626]' : 'bg-[#CBD5E1]'
                  }`}
                />
                {syncState.kind === 'ok'
                  ? `数据已同步 · ${new Date(syncState.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
                  : syncState.kind === 'busy'
                  ? '同步中…'
                  : syncState.kind === 'err'
                  ? `同步失败 · ${syncState.text || '看我的 → 云同步'}`
                  : syncCfg.enabled
                  ? '云同步已开启 · 待同步'
                  : '仅本地保存 · 未开云同步'}
              </div>

            </div>
          )}
          {tab === 'body' && (
            <div className="space-y-3 text-slate-900">


              {bodySub === 'overview' && (
                <div className="space-y-3">
                  {bodyData.rows.length === 0 ? (
                    <div className="rounded-2xl  bg-white p-8 text-center text-xs text-slate-400">
                      暂无记录，点上方那张概览卡就能录第一条。
                    </div>
                  ) : (
                    (() => {
                      const rows = bodyData.rows;
                      const s = bodyData.summary!;
                      const isBulk = bodyParams.mode === 'bulk';
                      const latest = rows[rows.length - 1];
                      const latestWaistRow = [...rows].reverse().find((r) => r.waist !== null) ?? null;
                      const latestChestRow = [...rows].reverse().find((r) => r.chest !== null) ?? null;
                      const latestArmRow = [...rows].reverse().find((r) => r.arm !== null) ?? null;
                      const latestThighRow = [...rows].reverse().find((r) => r.thigh !== null) ?? null;

                      // 时间区间：以最后一条记录为锚点
                      const anchorMs = bodyParseDate(latest.date).getTime();
                      // 时间窗口：框选区间（bodyChartBrush）覆盖一切；手势缩放天数（bodyChartSpan，锚点仍是最后一条记录）优先于预设
                      const presetDays = bodyChartRange === 'all' ? null : Number(bodyChartRange);
                      const effDays = bodyChartBrush
                        ? Math.max(1, Math.round((bodyParseDate(bodyChartBrush.to).getTime() - bodyParseDate(bodyChartBrush.from).getTime()) / 86400000) + 1)
                        : (bodyChartSpan ?? presetDays);
                      const rangeDays = effDays;
                      const chartRowsRaw = bodyChartBrush
                        ? rows.filter((r) => r.date >= bodyChartBrush.from && r.date <= bodyChartBrush.to)
                        : rangeDays
                          ? rows.filter((r) => bodyParseDate(r.date).getTime() > anchorMs - rangeDays * 86400000)
                          : rows;
                      // 框选后万一区间里一条记录都没有，就退回全部，别把图整成空白
                      const chartRows = chartRowsRaw.length ? chartRowsRaw : rows;
                      // 手势：双指外张 = 跨度变短（放大），内收 = 跨度变长（缩小）；长按 380ms 后在图上拖出黄框，松手放大到该区间
                      const totalSpanDays = Math.max(1, Math.round((anchorMs - bodyParseDate(rows[0].date).getTime()) / 86400000) + 1);
                      const winStart = chartRows.length ? chartRows[0].date : rows[0].date;
                      const winEnd = chartRows.length ? chartRows[chartRows.length - 1].date : latest.date;
                      const fracToDate = (f: number) => {
                        const t0 = bodyParseDate(winStart).getTime();
                        const t1 = bodyParseDate(winEnd).getTime();
                        const d = new Date(t0 + (t1 - t0) * Math.min(1, Math.max(0, f)));
                        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                      };
                      const gz = chartGestureRef.current;
                      const chartPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
                        gz.pointers[e.pointerId] = e.clientX;
                        if (Object.keys(gz.pointers).length >= 2) {
                          if (gz.timer !== null) {
                            window.clearTimeout(gz.timer);
                            gz.timer = null;
                          }
                          const xs = Object.values(gz.pointers);
                          gz.mode = 'pinch';
                          gz.pinchDist = Math.max(1, Math.abs(xs[0] - xs[1]));
                          gz.pinchBase = effDays ?? totalSpanDays;
                          setBrushRect(null);
                          return;
                        }
                        const box = e.currentTarget.getBoundingClientRect();
                        gz.x0 = Math.min(1, Math.max(0, (e.clientX - box.left) / Math.max(1, box.width)));
                        gz.f0 = gz.x0;
                        gz.f1 = gz.x0;
                        gz.mode = 'none';
                        if (gz.timer !== null) window.clearTimeout(gz.timer);
                        gz.timer = window.setTimeout(() => {
                          gz.mode = 'brush';
                          gz.f1 = gz.f0;
                          setBrushRect({ f0: gz.f0, f1: gz.f0 });
                          try {
                            (navigator as any).vibrate?.(8);
                          } catch {
                            /* ignore */
                          }
                        }, 380);
                      };
                      const chartPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
                        if (gz.pointers[e.pointerId] === undefined) return;
                        gz.pointers[e.pointerId] = e.clientX;
                        if (gz.mode === 'pinch') {
                          const xs = Object.values(gz.pointers);
                          if (xs.length < 2) return;
                          const dist = Math.max(1, Math.abs(xs[0] - xs[1]));
                          const next = Math.max(4, Math.min(totalSpanDays, Math.round((gz.pinchBase * gz.pinchDist) / dist)));
                          if (next !== (effDays ?? -1)) {
                            setBodyChartBrush(null);
                            setBodyChartSpan(next >= totalSpanDays ? null : next);
                          }
                          return;
                        }
                        if (gz.mode !== 'brush') return;
                        const box = e.currentTarget.getBoundingClientRect();
                        const f = Math.min(1, Math.max(0, (e.clientX - box.left) / Math.max(1, box.width)));
                        gz.f0 = Math.min(gz.x0, f);
                        gz.f1 = Math.max(gz.x0, f);
                        setBrushRect({ f0: gz.f0, f1: gz.f1 });
                      };
                      const chartPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
                        delete gz.pointers[e.pointerId];
                        if (gz.timer !== null) {
                          window.clearTimeout(gz.timer);
                          gz.timer = null;
                        }
                        if (gz.mode === 'brush' && gz.f1 - gz.f0 > 0.02) {
                          const from = fracToDate(gz.f0);
                          const to = fracToDate(gz.f1);
                          if (rows.filter((r) => r.date >= from && r.date <= to).length >= 2) {
                            setBodyChartSpan(null);
                            setBodyChartBrush({ from, to });
                          }
                        }
                        if (Object.keys(gz.pointers).length === 0) gz.mode = 'none';
                        setBrushRect(null);
                      };
                      // 连续相同的体重值视为同一条，曲线上不重复出点
                      let lastW: number | null = null;
                      // 体脂率 / 去脂体重 / 围度同理：连续相同值不重复出点
                      const lastV: Record<string, number | null> = { bodyFat: null, leanMass: null, waist: null, chest: null, thigh: null, arm: null };
                      const chartData = chartRows.map((r) => {
                        const wChanged = r.weight !== null && (lastW === null || Number(r.weight) !== lastW);
                        if (r.weight !== null) lastW = Number(r.weight);
                        const chg: Record<string, boolean> = {};
                        Object.keys(lastV).forEach((k) => {
                          const v = (r as any)[k];
                          const ok = v !== null && v !== undefined && Number.isFinite(Number(v));
                          chg[k] = ok && (lastV[k] === null || Number(v) !== lastV[k]);
                          if (ok) lastV[k] = Number(v);
                        });
                        return {
                        date: r.date,
                        label: r.date.slice(5),
                        // x 轴改用真实时间戳：缺记录的日期在轴上按天数等距留空，避免曲线在稀疏段被压缩成突变
                        ts: bodyParseDate(r.date).getTime(),
                        weight: r.weight,
                        wChanged,
                        chg,
                        weightMA7: r.weightMA7,
                        bodyFat: r.bodyFat,
                        leanMass: r.leanMass,
                        waist: r.waist,
                        chest: r.chest,
                        arm: r.arm,
                        thigh: r.thigh,
                        intake: r.intake,
                        tdee: r.tdee,
                        deficit: r.deficit,
                        isSunday: r.isSunday,
                        };
                      });

                      // ── 曲线用数据（按天铺满）：连续 ≥14 天没有数据就不连线，缺的日期按天等比留空
                      // 缺 13 天以内按线性补点连上（等价于原来 connectNulls 的连线效果），连续缺失 ≥14 天才断开
                      const GAP_BREAK_DAYS = 14;
                      const LINE_KEYS = ['weight', 'weightMA7', 'bodyFat', 'leanMass', 'waist', 'chest', 'thigh', 'arm'] as const;
                      const lineData = (() => {
                        const emptyRow = (key: string, tsMs: number) => ({
                          date: key,
                          label: key.slice(5),
                          ts: tsMs,
                          weight: null as number | null,
                          wChanged: false,
                          chg: {} as Record<string, boolean>,
                          weightMA7: null as number | null,
                          bodyFat: null as number | null,
                          leanMass: null as number | null,
                          waist: null as number | null,
                          chest: null as number | null,
                          arm: null as number | null,
                          thigh: null as number | null,
                          intake: null as number | null,
                          tdee: null as number | null,
                          deficit: null as number | null,
                          isSunday: false,
                          _synKeys: [] as string[],
                        });
                        if (chartData.length === 0) return [] as any[];
                        const byDate: Record<string, any> = {};
                        chartData.forEach((d) => {
                          byDate[d.date] = { ...d, _synKeys: [] as string[] };
                        });
                        const startTs = chartData[0].ts;
                        const endTs = chartData[chartData.length - 1].ts;
                        const spanDays = Math.max(0, Math.round((endTs - startTs) / 86400000));
                        const grid: any[] = [];
                        for (let i = 0; i <= spanDays; i++) {
                          const tsMs = startTs + i * 86400000;
                          const dt = new Date(tsMs);
                          const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                          grid.push(byDate[key] ?? emptyRow(key, tsMs));
                        }
                        // 逐条曲线判断缺口：中间连续缺失 <14 天 → 线性补点；连续缺失 ≥14 天则留 null 让线断开
                        LINE_KEYS.forEach((k) => {
                          let prev = -1;
                          for (let i = 0; i < grid.length; i++) {
                            const v = (grid[i] as any)[k];
                            if (v === null || v === undefined) continue;
                            if (prev >= 0) {
                              const step = i - prev;
                              if (step > 1 && step - 1 < GAP_BREAK_DAYS) {
                                const v0 = Number((grid[prev] as any)[k]);
                                const v1 = Number((grid[i] as any)[k]);
                                for (let j = prev + 1; j < i; j++) {
                                  (grid[j] as any)[k] = v0 + ((v1 - v0) * (j - prev)) / step;
                                  (grid[j] as any)._synKeys.push(k);
                                }
                              }
                            }
                            prev = i;
                          }
                        });
                        // 体脂 14 日均 / 去脂体重 30 日均：在「按天铺好的曲线值」上做尾部窗口均值（含线性补点，窗口才连续不跳）
                        // 窗口内至少 2 个有效日才出值；连续缺失 ≥14 天的长空档没有值（补点没做），曲线自然断开
                        const rollAvg = (key: string, i: number, days: number) => {
                          let sum = 0;
                          let n = 0;
                          for (let j = Math.max(0, i - days + 1); j <= i; j++) {
                            const v = (grid[j] as any)[key];
                            if (v === null || v === undefined) continue;
                            sum += Number(v);
                            n++;
                          }
                          return n >= 2 ? sum / n : null;
                        };
                        for (let i = 0; i < grid.length; i++) {
                          (grid[i] as any).bfTrend14 = rollAvg('bodyFat', i, 14);
                          (grid[i] as any).leanAvg30 = rollAvg('leanMass', i, 30);
                          (grid[i] as any).waistAvg14 = rollAvg('waist', i, 14);
                          (grid[i] as any).chestAvg14 = rollAvg('chest', i, 14);
                          (grid[i] as any).thighAvg14 = rollAvg('thigh', i, 14);
                          (grid[i] as any).armAvg14 = rollAvg('arm', i, 14);
                        }
                        return grid;
                      })();

                      // 体成分 / 围度：同一张图里每条曲线一个显示开关（图例胶囊），点一下只看/隐藏该曲线
                      const BF_SERIES = [
                        { key: 'bodyFat', name: '体脂率', color: '#6366F1' },
                        { key: 'leanMass', name: '去脂体重', color: '#10B981' },
                      ];
                      const CIRC_SERIES = [
                        { key: 'waist', avgKey: 'waistAvg14', name: '腰围', short: '腰', color: '#F59E0B' },
                        { key: 'chest', avgKey: 'chestAvg14', name: '胸围', short: '胸', color: '#3B82F6' },
                        { key: 'thigh', avgKey: 'thighAvg14', name: '大腿', short: '腿', color: '#8B5CF6' },
                        { key: 'arm', avgKey: 'armAvg14', name: '手臂', short: '臂', color: '#10B981' },
                      ];
                      // 围度单条曲线的主/副两线：主线满色加粗（实测为主时才点实测点），副线同色淡虚线
                      const renderCircLines = (cfg: any, main: 'avg' | 'actual', wMain: number) => {
                        const mainKey = main === 'actual' ? cfg.key : cfg.avgKey;
                        const subKey = main === 'actual' ? cfg.avgKey : cfg.key;
                        return (
                          <>
                            <Line type="monotone" dataKey={subKey} name={`${cfg.name} 副线`} stroke={cfg.color} strokeOpacity={0.35} strokeWidth={Math.max(1.2, wMain - 1.2)} strokeDasharray="4 2" dot={false} isAnimationActive={false} />
                            <Line
                              type="monotone"
                              dataKey={mainKey}
                              name={cfg.name}
                              stroke={cfg.color}
                              strokeWidth={wMain}
                              dot={(p: any) => (main === 'actual' && p.payload?.chg?.[cfg.key] ? <circle key={p.key} cx={p.cx} cy={p.cy} r={wMain > 2.4 ? 3.2 : 2.5} fill={cfg.color} /> : <g key={p.key} />)}
                              isAnimationActive={false}
                            />
                          </>
                        );
                      };
                      // 至少保留一条曲线，避免把图点成全空
                      const toggleSeriesShow = (show: any, setShow: any, key: string) => {
                        const next: any = { ...show, [key]: show[key] === false };
                        if (Object.keys(next).every((k) => next[k] === false)) return;
                        setShow(next);
                      };
                      // 单条曲线的显示开关胶囊（带色点 + 名字，关掉的变灰底删除线）
                      const renderSeriesChip = (s: any, on: boolean, onToggle: () => void, fs: number, label?: string, tight = false) => (
                        <button
                          key={s.key}
                          type="button"
                          onClick={onToggle}
                          className={`flex shrink-0 items-center rounded-md font-semibold transition cursor-pointer ${
                            tight ? 'gap-0.5 px-0.5 py-0.5' : 'gap-1 border px-1.5 py-0.5'
                          } ${tight ? '' : on ? 'border-slate-200 bg-white text-slate-600' : 'border-transparent bg-[#F1F5F9] text-slate-400'} ${
                            tight ? (on ? 'text-slate-600' : 'text-slate-400') : ''
                          }`}
                          style={{ fontSize: fs }}
                        >
                          <i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: on ? s.color : '#CBD5E1' }} />
                          <span className={on ? '' : 'line-through'}>{label ?? s.name}</span>
                        </button>
                      );
                      // 主线选择胶囊（同体重卡那排「7 日均 / 实际体重」）：点按时阻止冒泡，避免误触整卡进全屏
                      // color = 该指标自身的曲线色，选中态底色跟着走
                      const renderSegToggle = (opts: { id: string; label: string; title?: string }[], value: string, setValue: (v: any) => void, fs: number, color = '#0F172A', tight = false) => (
                        <div className="inline-flex shrink-0 rounded-md bg-[#F1F5F9] p-0.5" onClick={(e) => e.stopPropagation()} style={{ fontSize: fs }}>
                          {opts.map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              title={o.title}
                              onClick={() => setValue(o.id)}
                              className={`rounded font-semibold transition cursor-pointer ${tight ? 'px-0.5 py-0.5' : 'px-1.5 py-0.5'} ${
                                value === o.id ? 'text-white' : 'text-slate-500 hover:bg-slate-100'
                              }`}
                              style={value === o.id ? { background: color } : undefined}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      );

                      // 时间轴刻度格式化（MM-DD）；跨年长区间改用 年/月/日，避免两个「04-xx」分不清年份
                      const xSpanDays = chartData.length ? (chartData[chartData.length - 1].ts - chartData[0].ts) / 86400000 : 0;
                      const tsTick = (v: any) => {
                        const d = new Date(Number(v));
                        if (Number.isNaN(d.getTime())) return '';
                        const p = (n: number) => String(n).padStart(2, '0');
                        return xSpanDays > 330
                          ? `${String(d.getFullYear()).slice(2)}/${p(d.getMonth() + 1)}/${p(d.getDate())}`
                          : `${p(d.getMonth() + 1)}-${p(d.getDate())}`;
                      };
                      // 数值轴上柱宽需显式给，按区间密度粗调
                      const barW = rangeDays && rangeDays <= 14 ? 12 : rangeDays && rangeDays <= 30 ? 7 : rangeDays ? 4 : 3;
                      // Tooltip 标题用完整日期（时间戳不能直接露出来）
                      const tsFull = (v: any) => {
                        const d = new Date(Number(v));
                        if (Number.isNaN(d.getTime())) return '';
                        const p = (n: number) => String(n).padStart(2, '0');
                        return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`;
                      };
                      // 全屏大图的横轴刻度：按当前窗口的实际天数，用「整步长 + 以最后一条记录对齐」排一串日期，
                      // 竖屏 6 个、横屏 12 个，跨度越大步长越粗（1/2/3/5/7/10/14/21/30/45/60/90/120 天）
                      const xTicks = (() => {
                        const t0 = bodyParseDate(winStart).getTime();
                        const t1 = bodyParseDate(winEnd).getTime();
                        const spanDays = Math.max(0, (t1 - t0) / 86400000);
                        const want = cssLandscape || viewportWide ? 12 : 8;
                        const steps = [1, 2, 3, 5, 7, 10, 14, 21, 30, 45, 60, 90, 120, 180];
                        let step = steps[steps.length - 1];
                        for (const st of steps) {
                          if (spanDays / st <= want - 1) {
                            step = st;
                            break;
                          }
                        }
                        const out: number[] = [];
                        for (let t = t1; t >= t0; t -= step * 86400000) out.push(t);
                        out.reverse();
                        if (out.length && (out[0] - t0) / 86400000 > step * 0.6) out.unshift(t0);
                        if (out.length < 2) return [t0, t1];
                        return out;
                      })();

                      // 本周 vs 上周
                      const curWk = bodyData.weekly[bodyData.weekly.length - 1];
                      const prevWk = bodyData.weekly[bodyData.weekly.length - 2];
                      const startMs = bodyParseDate(curWk.startDate).getTime();
                      const curWkRows = rows.filter((r) => bodyParseDate(r.date).getTime() >= startMs);
                      const missingIntakeDays = curWkRows.filter((r) => r.intake === null).length;
                      const woWDelta = curWk && prevWk && curWk.avgWeight !== null && prevWk.avgWeight !== null ? curWk.avgWeight - prevWk.avgWeight : null;

                      // 提醒：平台期 / 掉重偏快（增肌期反过来看涨得慢/涨太快）
                      const alerts: { tone: 'amber' | 'rose' | 'blue'; title: string; desc: string }[] = [];
                      const last7Rows = rows.filter((r) => bodyParseDate(r.date).getTime() > anchorMs - 7 * 86400000);
                      const last7W = last7Rows.filter((r) => r.weight !== null).map((r) => Number(r.weight));
                      if (last7W.length >= 3) {
                        const spike = Math.max(...last7W) - Math.min(...last7W);
                        if (!isBulk && spike < 0.25) {
                          alerts.push({
                            tone: 'amber',
                            title: '体重停滞',
                            desc: `近 7 天体重波动只有 ${bFmt(spike, 2)} kg，可能缺口不足或水分持平；先看周均缺口是否落在 ${bFmt(Math.abs(s.sugDeficitMin ?? 0), 0)}~${bFmt(Math.abs(s.sugDeficitMax ?? 0), 0)} kcal。`,
                          });
                        }
                      }
                      // 缺口偏大：与「建议缺口上限」（周降幅上界对应的缺口）比，不是与下限比
                      if (s.avg7Deficit !== null && !isBulk && s.sugDeficitMax !== null) {
                        if (Math.abs(s.avg7Deficit) > Math.abs(s.sugDeficitMax) + 250) {
                          alerts.push({
                            tone: 'rose',
                            title: '缺口偏大',
                            desc: `近 7 日均缺口 ${bFmtSigned(s.avg7Deficit, 0)} kcal，超过建议上限 ${bFmt(Math.abs(s.sugDeficitMax), 0)} kcal；掉重可能偏快、掉肌肉风险上升。`,
                          });
                        }
                      }
                      // 缺口偏小：低于「建议缺口下限」（周降幅下界对应的缺口）
                      if (s.avg7Deficit !== null && !isBulk && s.sugDeficitMin !== null) {
                        if (Math.abs(s.avg7Deficit) < Math.abs(s.sugDeficitMin) - 250) {
                          alerts.push({
                            tone: 'amber',
                            title: '缺口偏小',
                            desc: `近 7 日均缺口只有 ${bFmtSigned(s.avg7Deficit, 0)} kcal，低于建议下限 ${bFmt(Math.abs(s.sugDeficitMin), 0)} kcal；掉重会明显变慢，可适度减量或加有氧。`,
                          });
                        }
                      }
                      if (isBulk && s.avg7Deficit !== null && s.sugDeficitMax !== null) {
                        if (s.avg7Deficit > s.sugDeficitMax + 150) {
                          alerts.push({
                            tone: 'rose',
                            title: '盈余偏大',
                            desc: `近 7 日均盈余 ${bFmtSigned(s.avg7Deficit, 0)} kcal，高于建议上限；脂肪增长速度可能超过肌肉。`,
                          });
                        }
                      }
                      // 无异常时不再补「节奏正常」提示（用户要求删掉这一块）

                      // 增肌轮次
                      const bulkMarker = [...rows].reverse().find((r) => r.phaseMarker === 'bulk_start');
                      const bulkStart = bulkMarker ?? rows[0];
                      const bulkStartWeight = bulkStart.weight ?? s.curWeight;
                      const bulkGained = s.curWeight - bulkStartWeight;
                      const bulkCapMinW = bulkStartWeight + bodyParams.bulkCapMinKg;
                      const bulkCapMaxW = bulkStartWeight + bodyParams.bulkCapMaxKg;
                      const nextGainMin = Math.min((s.curWeight * bodyParams.weeklyGainMinPct) / 100, Math.max(0.02, bodyParams.bulkCapMinKg / 4.33));
                      const nextGainMax = Math.min((s.curWeight * bodyParams.weeklyGainMaxPct) / 100, Math.max(0.02, bodyParams.bulkCapMaxKg / 4.33));

                      // 起始基准日（可自定义）：取「基准日（含）之后第一条有该字段值」的记录做对比起点
                      const baseDateKey = (bodyParams.baseDate || '').trim();
                      const baseRows = baseDateKey ? rows.filter((r) => r.date >= baseDateKey) : rows;
                      const baseVal = (key: 'weight' | 'leanMass' | 'bodyFat' | 'waist' | 'chest' | 'arm' | 'thigh') => {
                        const hit = baseRows.find((r) => r[key] !== null && r[key] !== undefined && !isNaN(Number(r[key])));
                        return hit ? Number(hit[key]) : null;
                      };
                      const diffOf = (key: 'weight' | 'leanMass' | 'bodyFat' | 'waist' | 'chest' | 'arm' | 'thigh', cur: number | null) => {
                        const b = baseVal(key);
                        return b !== null && cur !== null && !isNaN(Number(cur)) ? Number(cur) - b : null;
                      };
                      const baseLabel = baseDateKey ? '较基准' : '较首条';
                      const diffText = (d: number | null, unit: string, digits = 1) => (d === null ? undefined : `${baseLabel} ${bFmtSigned(d, digits)} ${unit}`);

                      // 皮褶总和（体脂率格内展示）：最新一次 + 相对基准的变化
                      const skLast = rows.reduce<number | null>(
                        (acc, r) => (r.skinfold !== null && r.skinfold !== undefined ? Number(r.skinfold) : acc),
                        null
                      );
                      const skFirst = (() => {
                        const hit = baseRows.find((r) => r.skinfold !== null && r.skinfold !== undefined && !isNaN(Number(r.skinfold)));
                        return hit ? Number(hit.skinfold) : skLast;
                      })();
                      const skDiff = skLast !== null && skFirst !== null ? skLast - skFirst : null;

                      const kicker = (k: string, v: string, s2?: string, cls = 'text-slate-900') => (
                        <div className="flex items-center justify-between gap-2 py-2">
                          <div className="min-w-0">
                            <div className="text-xs text-slate-600">{k}</div>
                            {s2 && <div className="text-[10px] text-slate-400">{s2}</div>}
                          </div>
                          <div className={`shrink-0 text-right text-xs font-semibold tabular-nums ${cls}`}>{v}</div>
                        </div>
                      );

                      // 今日摄入（概览第一屏用）：直接按今天的 intakeLog 汇总热量
                      const todayKeyStr = localDateKey(new Date());
                      const todayIntakeKcal = intakeLog
                        .filter((e) => e.date === todayKeyStr)
                        .reduce((a, e) => a + (e.kcal || 0), 0);

                      return (
                        <>
                          {/* 体重那一格可点：进入详细表格 / 图表页 */}
                          <div className="overflow-hidden rounded-2xl  bg-white">
                            <div className="grid grid-cols-2">
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => {
                                  setBodySub('records');
                                  window.scrollTo({ top: 0 });
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setBodySub('records');
                                    window.scrollTo({ top: 0 });
                                  }
                                }}
                                className="cursor-pointer p-3.5 transition hover:bg-slate-50/70 active:scale-[0.997]"
                              >
                                <div className="mb-1 flex items-center justify-between">
                                  {/* 与「当前体脂率」保持同一行高：两侧都只放 12px 文字，不再放胶囊 */}
                                  <span className="text-xs text-slate-500">当前体重</span>
                                  <span className="text-[11px] leading-none text-slate-400">详细 ›</span>
                                </div>
                                <div className="flex items-baseline gap-1.5">
                                  <span className="text-xl font-bold tabular-nums text-slate-900">{bFmt(s.curWeight, 2)}</span>
                                  <span className="text-xs text-slate-400">kg</span>
                                </div>
                                <div className="mt-2 flex items-center gap-1.5 text-[11px] tabular-nums">
                                  <span
                                    className={`rounded-full px-2 py-0.5 font-medium ${
                                      s.totalLossKg >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                                    }`}
                                  >
                                    {s.totalLossKg >= 0 ? '已减' : '已增'} {bFmt(Math.abs(s.totalLossKg), 2)} kg
                                  </span>
                                  <span className="text-slate-400">{bFmt(Math.abs(s.totalLossPct), 1)}%</span>
                                </div>
                                <div
                                  className="mt-1.5 text-[11px] leading-none text-slate-400"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {bodyBaseEdit ? (
                                    <span className="inline-flex flex-wrap items-center gap-1">
                                      <input
                                        type="date"
                                        value={bodyParams.baseDate || ''}
                                        onChange={(e) => setBodyParams({ ...bodyParams, baseDate: e.target.value })}
                                        className="w-[108px] rounded-md  bg-[#F1F5F9] px-1.5 py-1 text-[10px] tabular-nums text-slate-700 outline-none"
                                      />
                                      <button type="button" onClick={() => setBodyBaseEdit(false)} className="font-medium text-blue-600 cursor-pointer">
                                        完成
                                      </button>
                                      {bodyParams.baseDate ? (
                                        <button
                                          type="button"
                                          onClick={() => setBodyParams({ ...bodyParams, baseDate: '' })}
                                          className="text-slate-400 underline decoration-dotted cursor-pointer"
                                        >
                                          默认
                                        </button>
                                      ) : null}
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setBodyBaseEdit(true)}
                                      className="cursor-pointer tabular-nums hover:text-blue-600"
                                    >
                                      基准 {s.startDate.replace(/-/g, '/')}
                                      {bodyParams.baseDate ? ' · 自定义' : ''} · 改
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className=" p-3.5">
                                <div className="mb-1 flex items-center justify-between">
                                  <span className="text-xs text-slate-500">当前体脂率</span>
                                </div>
                                <div className="flex items-baseline gap-1.5">
                                  <span className="text-xl font-bold tabular-nums text-indigo-700">{bFmt(s.curBf, 1)}</span>
                                  <span className="text-xs text-slate-400">%</span>
                                </div>
                                <div className="mt-2 text-[11px] tabular-nums text-slate-500">
                                  去脂体重 <span className="font-semibold text-slate-800">{bFmt(s.curLean, 2)} kg</span>
                                </div>
                                <div className="mt-1 text-[11px] tabular-nums text-slate-500">
                                  皮褶总和{' '}
                                  <span className="font-semibold text-slate-800">
                                    {skLast === null ? '—' : `${bFmt(skLast, 0)} mm`}
                                  </span>
                                  {skDiff !== null && (
                                    <span className={`ml-1 font-medium ${skDiff < 0 ? 'text-emerald-600' : skDiff > 0 ? 'text-amber-600' : 'text-slate-500'}`}>
                                      {bFmtSigned(skDiff, 0)} mm
                                    </span>
                                  )}
                                  {skFirst !== null && (
                                    <span className="font-normal text-slate-400">
                                      （{baseDateKey ? '基准' : '首条'} {bFmt(skFirst, 0)}）
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className=" p-3.5">
                                <div className="mb-1 flex items-center justify-between">
                                  <span className="text-xs text-slate-500">今日摄入</span>
                                  <span className="text-[11px] text-slate-400">{localDateKey(new Date()).slice(5)}</span>
                                </div>
                                <div className="flex items-baseline gap-1.5">
                                  <span className="text-xl font-bold tabular-nums text-slate-900">{bFmt(todayIntakeKcal, 0)}</span>
                                  <span className="text-xs text-slate-400">kcal</span>
                                </div>
                                <div className="mt-2 text-[11px] tabular-nums text-slate-500">
                                  目标 <span className="font-semibold text-slate-800">{bFmt(intakeGoal.kcal, 0)} kcal</span>
                                </div>
                              </div>

                              <div className=" p-3.5">
                                <div className="mb-1 text-xs text-slate-500">BMI</div>
                                <div className="flex items-baseline gap-1.5">
                                  <span className="text-xl font-bold tabular-nums text-slate-900">{bFmt(s.curBmi, 1)}</span>
                                </div>
                                <div className="mt-2 text-[11px] tabular-nums text-slate-500">
                                  FFMI <span className="font-semibold text-slate-800">{bFmt(s.curFfmi, 1)}</span>
                                </div>
                              </div>

                              <div className=" p-3.5">
                                <div className="mb-1 text-xs text-slate-500">近 7 日均{isBulk ? '盈余' : '缺口'}</div>
                                <div className="flex items-baseline gap-1.5">
                                  <span className={`text-xl font-bold tabular-nums ${(s.avg7Deficit ?? 0) <= 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                                    {bFmtSigned(s.avg7Deficit, 0)}
                                  </span>
                                  <span className="text-xs text-slate-400">kcal</span>
                                </div>
                                <div className="mt-2 text-[11px] tabular-nums text-slate-500">
                                  7日均摄入 <span className="font-semibold text-slate-800">{bFmt(s.avg7Intake, 0)} kcal</span>
                                </div>
                              </div>

                              <div className=" border-slate-100 p-3.5">
                                {(() => {
                                  // 正常速度区间：当前体重 ×（减脂 0.7~1.3 %/周 / 增肌 0.25~0.5 %/周）
                                  const spd = Math.abs(s.avgWeeklyLossKg ?? 0);
                                  const baseW = s.curWeight ?? 0;
                                  const pMin = isBulk ? bodyParams.weeklyGainMinPct : bodyParams.weeklyLossMinPct;
                                  const pMax = isBulk ? bodyParams.weeklyGainMaxPct : bodyParams.weeklyLossMaxPct;
                                  const lo = (baseW * pMin) / 100;
                                  const hi = (baseW * pMax) / 100;
                                  const fast = spd > hi + 0.02;
                                  const slow = spd < lo - 0.02;
                                  const tone = fast ? 'text-amber-600' : slow ? 'text-sky-600' : 'text-emerald-600';
                                  const tip = fast
                                    ? isBulk
                                      ? '偏快 · 增重过快，多长脂肪'
                                      : '偏快 · 当心掉肌肉'
                                    : slow
                                      ? isBulk
                                        ? '偏慢 · 可适当加餐'
                                        : '偏慢 · 可再收紧一点'
                                      : isBulk
                                        ? '正常 · 匀速增肌'
                                        : '正常 · 匀速掉秤';
                                  return (
                                    <>
                                      <div className="mb-1 flex items-center justify-between">
                                        <span className="text-xs text-slate-500">累计周均速度</span>
                                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${isBulk ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-700'}`}>
                                          {isBulk ? '增肌期' : '减脂期'}
                                        </span>
                                      </div>
                                      <div className="flex items-baseline gap-1.5">
                                        <span className="text-xl font-bold tabular-nums text-slate-900">{bFmt(spd, 2)}</span>
                                        <span className="text-xs text-slate-400">kg/周</span>
                                      </div>
                                      <div className={`mt-2 flex items-center gap-1 text-[11px] font-medium ${tone}`}>
                                        {fast ? (
                                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                        ) : slow ? (
                                          <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                                        ) : (
                                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                        )}
                                        <span className="tabular-nums">{tip}</span>
                                      </div>
                                      <div className="mt-1 text-[11px] tabular-nums text-slate-500">
                                        正常 {bFmt(lo, 2)}~{bFmt(hi, 2)} kg/周
                                        <span className="text-slate-400">
                                          （{pMin}~{pMax}% × {bFmt(baseW, 1)}kg）
                                        </span>
                                      </div>
                                      <div className="mt-1 text-[11px] tabular-nums text-slate-400">
                                        共 {s.count} 条 · {s.trackDays} 天
                                      </div>
                                    </>
                                  );
                                })()}
                              </div>

                            {/* 围度四项：默认折叠成一行，点「展开」才显示（皮褶总和已并入上方「当前体脂率」格） */}
                            {bodyCircOpen && [
                              { key: 'waist' as const, label: '腰围', unit: 'cm', d: 1 },
                                { key: 'chest' as const, label: '胸围', unit: 'cm', d: 1 },
                                { key: 'arm' as const, label: '手臂围', unit: 'cm', d: 1 },
                                { key: 'thigh' as const, label: '大腿围', unit: 'cm', d: 1 },
                              ].map((mf) => {
                                const vals = rows.filter((r) => r[mf.key] !== null && r[mf.key] !== undefined);
                                if (vals.length === 0) {
                                  return (
                                    <div key={mf.key} className="p-3.5">
                                      <div className="text-xs text-slate-500">{mf.label}</div>
                                      <div className="mt-1 text-[11px] text-slate-400">暂无数据</div>
                                    </div>
                                  );
                                }
                                const first = Number((baseRows.filter((r) => r[mf.key] !== null && r[mf.key] !== undefined)[0] ?? vals[0])[mf.key]);
                                const last = Number(vals[vals.length - 1][mf.key]);
                                const diff = last - first;
                                return (
                                  <div key={mf.key} className="p-3.5 tabular-nums">
                                    <div className="mb-1 text-xs text-slate-500">{mf.label}</div>
                                    <div className="flex items-baseline gap-1.5">
                                      <span className="text-xl font-bold text-slate-900">{bFmt(last, mf.d)}</span>
                                      <span className="text-xs text-slate-400">{mf.unit}</span>
                                    </div>
                                    <div className={`mt-2 text-[11px] font-medium ${diff < 0 ? 'text-emerald-600' : diff > 0 ? 'text-amber-600' : 'text-slate-500'}`}>
                                      {bFmtSigned(diff, mf.d)} {mf.unit}
                                      <span className="font-normal text-slate-400">
                                        （{baseDateKey ? '基准' : '首条'} {bFmt(first, mf.d)}）
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            <CircFold open={bodyCircOpen} onToggle={() => setBodyCircOpen((v) => !v)} label="围度（腰围 / 胸围 / 手臂围 / 大腿围）" />
                            </div>
                          </div>

                          {/* 本周 vs 上周 */}
                          <div className="rounded-2xl  bg-white p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs font-semibold text-slate-900">本周 vs 上周</div>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                                  woWDelta === null ? 'bg-slate-100 text-slate-500' : woWDelta <= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {woWDelta === null ? '暂无对比' : `${bFmtSigned(woWDelta, 2)} kg`}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-slate-500">
                              <span>
                                本周均重 <b className="text-slate-800">{bFmt(curWk.avgWeight, 2)}</b>
                                {prevWk && <> · 上周 <b className="text-slate-800">{bFmt(prevWk.avgWeight, 2)}</b></>}
                              </span>
                              <span>周均摄入 <b className="text-slate-800">{bFmt(curWk.avgIntake, 0)}</b></span>
                              <span>
                                周均{isBulk ? '盈余' : '缺口'}{' '}
                                <b className={(curWk.avgDeficit ?? 0) <= 0 ? 'text-emerald-600' : 'text-amber-600'}>{bFmtSigned(curWk.avgDeficit, 0)}</b>
                              </span>
                              {missingIntakeDays > 0 && <span className="text-amber-600">缺 {missingIntakeDays} 天摄入</span>}
                            </div>
                          </div>

                          {/* 建议每日摄入区间：实心条 + 每日/周均落点 + 放纵日额度 */}
                          {(() => {
                            const sMin = s.sugIntakeMin;
                            const sMax = s.sugIntakeMax;
                            if (sMin === null || sMax === null) return null;
                            // 区间条窗口由卡片上那颗「周期」胶囊决定（7/14/30 天），与图表的时间区间互不影响
                            const todayK = localDateKey();
                            const bandFrom = shiftDateKey(todayK, -(cheatCycle - 1));
                            const raw = rows
                              .filter((r) => r.date >= bandFrom && r.date <= todayK)
                              .filter((r) => r.intake !== null && Number.isFinite(Number(r.intake)))
                              .map((r) => ({
                                date: r.date,
                                v: Number(r.intake),
                                tdee: r.tdee === null || r.tdee === undefined ? null : Number(r.tdee),
                              }));
                            // 自然周（周一起）聚合：周均 = 该周有记录天的平均摄入
                            const weekKeyOf = (d: string) => {
                              const dt = new Date(`${d}T00:00:00`);
                              const dow = (dt.getDay() + 6) % 7;
                              dt.setDate(dt.getDate() - dow);
                              return `${dt.getMonth() + 1}/${dt.getDate()}`;
                            };
                            const dayPts = raw.map((p) => ({ key: p.date, v: p.v, tdee: p.tdee, cnt: 1 }));
                            const wMap: Record<string, { sum: number; tdeeSum: number; tdeeCnt: number; cnt: number }> = {};
                            raw.forEach((p) => {
                              const k = weekKeyOf(p.date);
                              if (!wMap[k]) wMap[k] = { sum: 0, tdeeSum: 0, tdeeCnt: 0, cnt: 0 };
                              wMap[k].sum += p.v;
                              wMap[k].cnt += 1;
                              if (p.tdee !== null) {
                                wMap[k].tdeeSum += p.tdee;
                                wMap[k].tdeeCnt += 1;
                              }
                            });
                            const weekPts = Object.keys(wMap).map((k) => {
                              const g = wMap[k];
                              return {
                                key: k,
                                v: g.sum / Math.max(1, g.cnt),
                                tdee: g.tdeeCnt ? g.tdeeSum / g.tdeeCnt : null,
                                cnt: g.cnt,
                              };
                            });
                            const weekly = bandMode === 'week';
                            const pts = weekly ? weekPts : dayPts;
                            const unit = weekly ? '周' : '天';
                            const span = Math.max(sMax - sMin, 150);
                            const dataMin = pts.length ? Math.min(...pts.map((p) => p.v)) : sMin;
                            const dataMax = pts.length ? Math.max(...pts.map((p) => p.v)) : sMax;
                            const lo = Math.min(sMin - span * 0.9, dataMin - span * 0.15);
                            const hi = Math.max(sMax + span * 0.9, dataMax + span * 0.15);
                            const pct = (v: number) => Math.max(1.5, Math.min(98.5, ((v - lo) / (hi - lo)) * 100));
                            const inCnt = pts.filter((p) => p.v >= sMin && p.v <= sMax).length;
                            const lowCnt = pts.filter((p) => p.v < sMin).length;
                            const highCnt = pts.filter((p) => p.v > sMax).length;
                            // 红点：减脂期 = 摄入突破 TDEE（周均时比周均 TDEE）；增肌期 = 超过建议上限
                            const overCnt = isBulk
                              ? pts.filter((p) => p.v > sMax).length
                              : pts.filter((p) => p.tdee !== null && p.v > p.tdee).length;
                            const focusK = weekly ? weekKeyOf(todayK) : todayK;
                            const focusDate = pts.some((p) => p.key === focusK)
                              ? focusK
                              : pts.length
                                ? pts[pts.length - 1].key
                                : null;
                            const bandL = pct(sMin);
                            const bandW = Math.max(2, pct(sMax) - bandL);
                            const avgV = pts.length ? pts.reduce((a, b) => a + b.v, 0) / pts.length : null;
                            const dayAvg = dayPts.length ? dayPts.reduce((a, b) => a + b.v, 0) / dayPts.length : null;
                            const rangeLabel = `近 ${cheatCycle} 天`;
                            // 放纵日额度：最基础的滚动算法——周期预算（日常上限 × 周期天数）减掉其余天数按滚动日均吃掉的量
                            // 不做「结余 × 系数」，不设上限封顶，也不回头惩罚上一顿吃超的部分
                            // 周期由卡片上的 7/14/30 蓝色胶囊独立控制（不再跟图表区间走）
                            const keepV = dayAvg;
                            const nwSim = bodyData.nextWeek;
                            const kcalPerKgSim = Number(bodyParams.kcalPerKgFat) || 7700;
                            const simIntake = nwSim
                              ? bodyParams.mode === 'bulk'
                                ? nwSim.tdee + ((nwSim.baseWeight * Number(simBulkWeeklyRate || 0) * kcalPerKgSim) / 100 / 7)
                                : nwSim.tdee - ((nwSim.baseWeight * Number(simWeeklyRate || 0) * kcalPerKgSim) / 100 / 7)
                              : null;
                            const capDaily = simIntake ?? sMax;
                            const cycleN = cheatCycle;
                            const cycleBudget = capDaily * cycleN;
                            const dayGap = (a: string, b: string) => {
                              const [y1, m1, d1] = a.split('-').map((s) => parseInt(s, 10));
                              const [y2, m2, d2] = b.split('-').map((s) => parseInt(s, 10));
                              return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
                            };
                            // 锚点：最近一次标了「放纵餐」的记录，只用来定「下一顿是哪天」
                            const cheatAnchor = bodyRecords
                              .filter((r) => r.phaseMarker === 'cheat' && r.date <= todayK)
                              .sort((a, b) => a.date.localeCompare(b.date))
                              .pop() ?? null;
                            const nextCheatKey = cheatAnchor ? shiftDateKey(cheatAnchor.date, cycleN) : null;
                            const nextCheatGap = nextCheatKey ? dayGap(todayK, nextCheatKey) : null;
                            // 那天吃得不高于日常上限，就不算放纵餐：按「无放纵餐」显示，不给下一顿日期
                            const cheatIsReal =
                              cheatAnchor !== null && cheatAnchor.intake !== null && Number(cheatAnchor.intake) > capDaily;
                            const anchorEff = cheatIsReal ? cheatAnchor : null;
                            // 额度 = 周期预算 −（周期 − 1）天 × 滚动日均
                            const cheatCap = keepV === null ? null : cycleBudget - (cycleN - 1) * keepV;
                            // 当前起算公式下的日均热量缺口：同一窗口（近 cheatCycle 天）日均 TDEE − 日均摄入，负数为缺口
                            const tdeeV = (() => {
                              const arr = dayPts.filter((p) => p.tdee !== null);
                              return arr.length ? arr.reduce((a, b) => a + (b.tdee as number), 0) / arr.length : null;
                            })();
                            const dayDeficit = keepV === null || tdeeV === null ? null : keepV - tdeeV;
                            // 目标口径：把模拟器的每日上限（capDaily）当「按目标该吃的量」，换算成同一符号的应有缺口/盈余
                            // 负=缺口，与上面的 dayDeficit 同号，可直接相减看偏差
                            const targetDef = tdeeV === null ? null : capDaily - tdeeV;
                            const defDiff = dayDeficit === null || targetDef === null ? null : dayDeficit - targetDef;
                            return (
                              <div className="rounded-2xl  bg-white p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-xs font-semibold text-slate-900">建议每日摄入区间</div>
                                  <div className="flex items-center gap-1.5">
                                    <div className="inline-flex rounded-lg bg-[#F1F5F9] p-0.5">
                                      {(
                                        [
                                          ['day', '每日'],
                                          ['week', '周均'],
                                        ] as const
                                      ).map(([k, l]) => (
                                        <button
                                          key={k}
                                          type="button"
                                          onClick={() => setBandMode(k)}
                                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                                            bandMode === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                                          }`}
                                        >
                                          {l}
                                        </button>
                                      ))}
                                    </div>
                                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-blue-700">
                                      {bFmt(sMin, 0)} ~ {bFmt(sMax, 0)} kcal
                                    </span>
                                  </div>
                                </div>

                                <div className="relative mt-3">
                                  <div className="relative h-[26px]">
                                    {(() => {
                                      // 两条轨道交替排点：数值挤在一起时不重叠
                                      const laneLast = [-999, -999];
                                      return pts.map((p, i) => {
                                        const x = pct(p.v);
                                        const lane = Math.abs(x - laneLast[0]) >= Math.abs(x - laneLast[1]) ? 0 : 1;
                                        laneLast[lane] = x;
                                        const isFocus = p.key === focusDate;
                                        // 仅减脂期把「破 TDEE」当红；增肌期吃超 TDEE 属正常甚至仍偏低，不能标红
                                        const isOverTdee = !isBulk && p.tdee !== null && p.v > p.tdee;
                                        const isOverMax = p.v > sMax;
                                        const isRed = isBulk ? isOverMax : isOverTdee;
                                        const fill = isFocus
                                          ? '#2563EB'
                                          : isRed
                                            ? '#EF4444'
                                            : isOverMax
                                              ? '#F59E0B'
                                              : p.v < sMin
                                                ? '#38BDF8'
                                                : '#10B981';
                                        const overTag = isBulk
                                          ? isOverMax
                                            ? ' · 超过建议上限'
                                            : ''
                                          : isOverTdee
                                            ? ' · 突破 TDEE'
                                            : isOverMax
                                              ? ' · 高于建议区间'
                                              : '';
                                        const tipFull = weekly
                                          ? `${p.key} 起的一周 · 周均 ${bFmt(p.v, 0)} kcal（${p.cnt} 天记录）${p.tdee !== null ? ` / TDEE ${bFmt(p.tdee, 0)}` : ''}${overTag}`
                                          : `${p.key} · ${bFmt(p.v, 0)} kcal${p.tdee !== null ? ` / TDEE ${bFmt(p.tdee, 0)}` : ''}${overTag}`;
                                        const tipShort = weekly
                                          ? `${p.key} 起 · 周均 ${bFmt(p.v, 0)}${overTag}`
                                          : `${p.key.slice(5)} · ${bFmt(p.v, 0)} kcal${overTag}`;
                                        // 贴边时把气泡往内收，避免溢出卡片
                                        const tipShift = x < 22 ? -8 : x > 78 ? -92 : -50;
                                        return (
                                          <button
                                            key={`${p.key}-${i}`}
                                            type="button"
                                            aria-label={tipFull}
                                            className="group absolute flex -translate-x-1/2 items-center justify-center border-0 bg-transparent p-1 cursor-pointer"
                                            style={{
                                              left: `${x}%`,
                                              top: isFocus ? -1 : lane === 0 ? 0 : 13,
                                              zIndex: isFocus ? 4 : 2,
                                            }}
                                          >
                                            <span
                                              className={`block rounded-full ${isFocus ? 'h-[11px] w-[11px]' : 'h-[7px] w-[7px]'}`}
                                              style={{
                                                backgroundColor: fill,
                                                boxShadow: isFocus
                                                  ? '0 0 0 2px #fff, 0 0 7px 2px rgba(37,99,235,0.45)'
                                                  : '0 0 0 2px #fff',
                                              }}
                                            />
                                            <span
                                              className="pointer-events-none absolute bottom-full left-1/2 mb-0.5 hidden whitespace-nowrap rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white shadow-sm group-hover:block group-focus:block"
                                              style={{ transform: `translateX(${tipShift}%)` }}
                                            >
                                              {tipShort}
                                            </span>
                                          </button>
                                        );
                                      });
                                    })()}
                                  </div>
                                  {/* 区间条：实心色块 + 两端实线边界，不做模糊/发光 */}
                                  <div className="relative h-3.5 rounded-full bg-[#E7EDF3]">
                                    <div
                                      className="absolute inset-y-0 rounded-[3px] bg-emerald-400"
                                      style={{ left: `${bandL}%`, width: `${bandW}%` }}
                                    />
                                    <span
                                      className="absolute -bottom-[2px] -top-[2px] w-[2px] rounded-full bg-emerald-600"
                                      style={{ left: `${bandL}%` }}
                                    />
                                    <span
                                      className="absolute -bottom-[2px] -top-[2px] w-[2px] -translate-x-full rounded-full bg-emerald-600"
                                      style={{ left: `${bandL + bandW}%` }}
                                    />
                                  </div>
                                </div>

                                <div className="mt-1 flex items-center justify-between text-[10px] tabular-nums text-slate-400">
                                  <span>{bFmt(lo, 0)}</span>
                                  <span className="font-medium text-emerald-600">
                                    建议 {bFmt(sMin, 0)}–{bFmt(sMax, 0)}
                                  </span>
                                  <span>{bFmt(hi, 0)}</span>
                                </div>

                                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-slate-500">
                                  <span>
                                    {rangeLabel} <b className="text-slate-800">{pts.length}</b> {unit}有摄入
                                  </span>
                                  <span className="text-emerald-600">
                                    在区间 {inCnt} {unit}
                                  </span>
                                  {lowCnt > 0 && (
                                    <span className="text-sky-600">
                                      偏低 {lowCnt} {unit}
                                    </span>
                                  )}
                                  {!isBulk && highCnt > 0 && (
                                    <span className="text-amber-600">
                                      偏高 {highCnt} {unit}
                                    </span>
                                  )}
                                  {overCnt > 0 && (
                                    <span className="text-rose-600">
                                      {isBulk ? `超上限 ${overCnt} ${unit}` : `破 TDEE ${overCnt} ${unit}`}
                                    </span>
                                  )}
                                  {avgV !== null && (
                                    <span>
                                      {weekly ? '周均' : '日均'} <b className="text-slate-800">{bFmt(avgV, 0)}</b>
                                    </span>
                                  )}
                                </div>

                                {/* 周期：卡片内独立控件，既管上方区间条的窗口（7/14/30 天），也管下一顿放纵餐的周期；图表的时间区间单独切换，互不影响 */}
                                <div className="mt-2 flex items-center justify-between gap-2">
                                  <span className="text-[11px] text-slate-400">周期</span>
                                  <div className="inline-flex rounded-lg bg-[#F1F5F9] p-0.5">
                                    {([7, 14, 30] as const).map((n) => (
                                      <button
                                        key={n}
                                        type="button"
                                        onClick={() => setCheatCycle(n)}
                                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold tabular-nums transition-colors cursor-pointer ${
                                          cheatCycle === n ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-200/60'
                                        }`}
                                      >
                                        {n} 天
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                {/* 下一顿放纵餐：锚点 + 周期天数给出日期与当日额度 */}
                                <div className="mt-1.5 rounded-xl bg-[#F1F5F9] px-2.5 py-2 text-[11px] tabular-nums text-slate-500">
                                  <div className="flex items-baseline gap-1.5">
                                    {cheatCap === null ? (
                                      <span className="text-[10.5px] text-slate-400">先记一天摄入，再在身体录入里标「放纵餐」</span>
                                    ) : anchorEff ? (
                                      <>
                                        <span className="shrink-0 text-[10.5px] text-slate-400">下一顿放纵餐</span>
                                        <b className="text-[15px] leading-none text-slate-900">{nextCheatKey ? nextCheatKey.slice(5) : '—'}</b>
                                        {nextCheatGap !== null && nextCheatGap > 0 ? (
                                          <span className="text-[10.5px] text-slate-400">还有 {nextCheatGap} 天</span>
                                        ) : nextCheatGap === 0 ? (
                                          <span className="text-[10.5px] font-semibold text-slate-400">今天 · 已到期</span>
                                        ) : (
                                          <span className="text-[10.5px] font-semibold text-slate-400">已到期 {Math.abs(nextCheatGap ?? 0)} 天</span>
                                        )}
                                        <span className="ml-auto whitespace-nowrap">
                                          ≤ <b className="text-[15px] leading-none text-slate-900">{bFmt(cheatCap, 0)}</b> kcal
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <span className="shrink-0 text-[10.5px] text-slate-400">{cheatAnchor ? '无放纵餐' : '放纵日额度'}</span>
                                        <span className="ml-auto whitespace-nowrap">
                                          ≤ <b className="text-[15px] leading-none text-slate-900">{bFmt(cheatCap, 0)}</b> kcal
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <div className="mt-1 text-[10.5px] leading-relaxed text-slate-400">
                                    {cheatCap === null ? (
                                      <span>记完一天摄入后，在身体录入的「阶段标记」里选「放纵餐」，这里会给下一顿的日期和额度</span>
                                    ) : cheatCap <= 0 ? (
                                      <span className="text-rose-500">
                                        这周期没有额度：{cycleN} 天预算 {bFmt(cycleBudget, 0)} 已被 {cycleN - 1} 天日均 {bFmt(keepV ?? 0, 0)} 吃光，先把日均吃回区间内
                                      </span>
                                    ) : anchorEff ? (
                                      <span>
                                        锚点 {anchorEff.date.slice(5)} · {cycleN} 天预算 {bFmt(cycleBudget, 0)} − {cycleN - 1} 天日均 {bFmt(keepV ?? 0, 0)}
                                        {` = ${bFmt(cheatCap ?? 0, 0)}`}
                                      </span>
                                    ) : cheatAnchor ? (
                                      <span>
                                        {cheatAnchor.date.slice(5)} 只吃了 {bFmt(Number(cheatAnchor.intake ?? 0), 0)} kcal，没超过日常 {bFmt(capDaily, 0)}，不算放纵餐 · 额度按{rangeLabel}日均 {bFmt(keepV ?? 0, 0)} 估
                                      </span>
                                    ) : (
                                      <span>还没标放纵餐，先按{rangeLabel}日均 {bFmt(keepV ?? 0, 0)} 估：{cycleN} 天预算 {bFmt(cycleBudget, 0)} − {cycleN - 1} 天 {bFmt((cycleN - 1) * (keepV ?? 0), 0)}</span>
                                    )}
                                  </div>
                                  {/* 缺口口径：实际（历史记录算出来）vs 目标（模拟器速率隐含），同号可直接比 */}
                                  {dayDeficit !== null && (
                                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] leading-relaxed tabular-nums text-slate-400">
                                      <span>
                                        实际{isBulk ? '盈余' : '缺口'}{' '}
                                        <b className={`font-semibold ${dayDeficit <= 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                                          {bFmtSigned(dayDeficit, 0)}
                                        </b>
                                      </span>
                                      {targetDef !== null && (
                                        <span>
                                          目标{isBulk ? '盈余' : '缺口'}{' '}
                                          <b className={`font-semibold ${targetDef <= 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                                            {bFmtSigned(targetDef, 0)}
                                          </b>
                                        </span>
                                      )}
                                      {defDiff !== null && Math.abs(defDiff) >= 1 && (
                                        <span className="text-slate-500">
                                          {isBulk
                                            ? defDiff > 0
                                              ? `比目标多盈余 ${bFmt(defDiff, 0)}`
                                              : `比目标少盈余 ${bFmt(Math.abs(defDiff), 0)}`
                                            : defDiff < 0
                                              ? `比目标多缺 ${bFmt(Math.abs(defDiff), 0)}`
                                              : `比目标少缺 ${bFmt(defDiff, 0)}`}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })()}


                          {/* 提醒 */}
                          {alerts.map((a) => (
                            <div
                              key={a.title}
                              className={`rounded-2xl  p-3 ${
                                a.tone === 'rose' ? 'border-rose-200 bg-rose-50' : a.tone === 'amber' ? 'border-amber-200 bg-amber-50' : 'border-blue-200 bg-blue-50'
                              }`}
                            >
                              <div
                                className={`text-xs font-semibold ${
                                  a.tone === 'rose' ? 'text-rose-700' : a.tone === 'amber' ? 'text-amber-800' : 'text-blue-700'
                                }`}
                              >
                                {a.title}
                              </div>
                              <p className={`mt-0.5 text-[11px] leading-relaxed ${a.tone === 'rose' ? 'text-rose-700/80' : a.tone === 'amber' ? 'text-amber-800/80' : 'text-blue-700/80'}`}>
                                {a.desc}
                              </p>
                            </div>
                          ))}

                          {bodyData.nextWeek ? (
                            <div className="rounded-2xl  bg-white p-4 sm:p-5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h3 className="text-sm font-semibold text-slate-900">{bodyParams.mode === 'bulk' ? '下周增肌规划' : '下周热量与减脂规划'}</h3>
                                  <p className="mt-0.5 text-xs text-slate-500">
                                    计算基准（最新周日 {bodyData.nextWeek.baseDate.replace(/-/g, '/')}）：体重{' '}
                                    <b className="tabular-nums text-blue-700">{bFmt(bodyData.nextWeek.baseWeight, 2)} kg</b>
                                  </p>
                                </div>
                                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                  {bodyParams.mode === 'bulk'
                                    ? `${bFmt(bodyParams.weeklyGainMinPct, 2)}%~${bFmt(bodyParams.weeklyGainMaxPct, 2)}%/周`
                                    : `${bFmt(bodyParams.weeklyLossMinPct, 1)}%~${bFmt(bodyParams.weeklyLossMaxPct, 1)}%/周`}
                                </span>
                              </div>
                              <div className="mt-3 rounded-xl  bg-slate-50 p-3 tabular-nums">
                                <div className="text-[11px] text-slate-500">
                                  {bodyParams.mode === 'bulk' ? '建议每日摄入（含盈余）' : '建议每日摄入'}
                                </div>
                                <div className="mt-0.5 text-base font-bold tabular-nums text-blue-700">
                                  {bFmt(bodyData.nextWeek.sugIntakeMin, 0)}~{bFmt(bodyData.nextWeek.sugIntakeMax, 0)}{' '}
                                  <span className="text-xs font-normal text-slate-400">kcal</span>
                                </div>
                                <div className="mt-1 text-[10px] text-slate-400">
                                  {bodyParams.mode === 'bulk'
                                    ? `日盈余 ${bFmt(Math.abs(bodyData.nextWeek.sugDeficitMin), 0)}~${bFmt(Math.abs(bodyData.nextWeek.sugDeficitMax), 0)}`
                                    : `日缺口 ${bFmt(bodyData.nextWeek.sugDeficitMin, 0)}~${bFmt(bodyData.nextWeek.sugDeficitMax, 0)}`}
                                </div>
                              </div>

                              {/* 下周区间体重：区间条 + 蓝点（今日体重） */}
                              {(() => {
                                const nw = bodyData.nextWeek;
                                const lossMode = bodyParams.mode !== 'bulk';
                                const wA = nw.baseWeight - nw.targetLossMinKg;
                                const wB = nw.baseWeight - nw.targetLossMaxKg;
                                const bandMin = Math.min(wA, wB);
                                const bandMax = Math.max(wA, wB);
                                const curW = bodyData.summary?.curWeight ?? nw.baseWeight;
                                const pad = Math.max(0.12, (bandMax - bandMin) * 0.8);
                                const lo = Math.min(bandMin, curW) - pad;
                                const hi = Math.max(bandMax, curW) + pad;
                                const pct = (v: number) => ((v - lo) / (hi - lo)) * 100;
                                const bandL = pct(bandMin);
                                const bandW = Math.max(1.5, pct(bandMax) - bandL);
                                const curPct = Math.max(1, Math.min(99, pct(curW)));
                                const labelShift = curPct < 18 ? '0%' : curPct > 82 ? '-100%' : '-50%';
                                return (
                                  <div className="mt-2 rounded-xl  bg-slate-50 p-3">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <span className="text-[11px] text-slate-500">下周区间体重</span>
                                      <span className="text-base font-bold tabular-nums text-blue-700">
                                        {bFmt(bandMin, 2)}~{bFmt(bandMax, 2)}{' '}
                                        <span className="text-xs font-normal text-slate-400">kg</span>
                                      </span>
                                    </div>
                                    <div className="relative mt-4 h-3.5 rounded-full bg-[#E7EDF3]">
                                      <div
                                        className="absolute inset-y-0 rounded-[3px] bg-blue-300"
                                        style={{ left: `${bandL}%`, width: `${bandW}%` }}
                                      />
                                      <span
                                        className="absolute -bottom-[2px] -top-[2px] w-[2px] rounded-full bg-blue-600"
                                        style={{ left: `${bandL}%` }}
                                      />
                                      <span
                                        className="absolute -bottom-[2px] -top-[2px] w-[2px] -translate-x-full rounded-full bg-blue-600"
                                        style={{ left: `${bandL + bandW}%` }}
                                      />
                                      {/* 蓝点 = 当日体重 */}
                                      <span
                                        className="absolute -top-[5px] h-[11px] w-[11px] -translate-x-1/2 rounded-full bg-blue-600"
                                        style={{ left: `${curPct}%`, boxShadow: '0 0 0 2px #fff' }}
                                      />
                                      <span
                                        className="pointer-events-none absolute -top-[19px] whitespace-nowrap text-[10px] font-semibold tabular-nums text-blue-700"
                                        style={{ left: `${curPct}%`, transform: `translateX(${labelShift})` }}
                                      >
                                        今日 {bFmt(curW, 2)}
                                      </span>
                                    </div>
                                    <div className="mt-1 flex items-center justify-between text-[10px] tabular-nums text-slate-400">
                                      <span>{bFmt(lo, 1)}</span>
                                      <span className="font-medium text-blue-700">
                                        区间 {bFmt(bandMin, 2)}–{bFmt(bandMax, 2)} kg
                                      </span>
                                      <span>{bFmt(hi, 1)}</span>
                                    </div>
                                    <div className="mt-1 text-[10px] tabular-nums text-slate-400">
                                      {lossMode
                                        ? `周减 ${bFmt(nw.targetLossMinKg, 2)}~${bFmt(nw.targetLossMaxKg, 2)} kg`
                                        : `周增 ${bFmt(Math.abs(nw.targetLossMaxKg), 2)}~${bFmt(Math.abs(nw.targetLossMinKg), 2)} kg`}
                                    </div>
                                  </div>
                                );
                              })()}
                              <div className="mt-3 flex flex-wrap items-center gap-2  pt-2.5 text-[11px] text-slate-500 tabular-nums">
                                <span>
                                  {bodyParams.mode === 'bulk' ? '目标增重' : '目标掉重'}{' '}
                                  <b className="text-slate-800">
                                    {bodyParams.mode === 'bulk'
                                      ? `${bFmt(Math.abs(bodyData.nextWeek.targetLossMaxKg), 2)}~${bFmt(Math.abs(bodyData.nextWeek.targetLossMinKg), 2)} kg`
                                      : `${bFmt(bodyData.nextWeek.targetLossMinKg, 2)}~${bFmt(bodyData.nextWeek.targetLossMaxKg, 2)} kg`}
                                  </b>
                                </span>
                                <span>·</span>
                                <span>
                                  剩余 <b className="text-slate-800">{bFmt(bodyData.summary?.remainKg !== null && bodyData.summary?.remainKg !== undefined ? Math.abs(bodyData.summary.remainKg) : null, 1)} kg</b>
                                </span>
                                <span>·</span>
                                <span>预计 <b className="text-slate-800">{bodyData.summary?.estDate ?? '—'}</b></span>
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-2xl  bg-white p-8 text-center text-xs text-slate-400">先记录一条带体重的数据，才会生成下周计划</div>
                          )}

                          {/* 时间区间 */}
                          <div className="flex items-center justify-end gap-2">
                            <div className="inline-flex rounded-lg  bg-[#F1F5F9] p-0.5">
                              {([
                                { id: '7', label: '7 天' },
                                { id: '14', label: '14 天' },
                                { id: '30', label: '30 天' },
                                { id: '90', label: '90 天' },
                                { id: 'all', label: '全部' },
                              ] as const).map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => {
                                    setBodyChartRange(r.id);
                                    setBodyChartSpan(null);
                                    setBodyChartBrush(null);
                                  }}
                                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                                    chartActivePreset === r.id ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-100'
                                  }`}
                                >
                                  {r.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* 体重趋势 + 能量 */}
                          <div
                            className="rounded-2xl  bg-white p-4 cursor-pointer"
                            title="点按看全屏大图"
                            onClick={() => setChartFull('weight')}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <h3 className="text-sm font-semibold text-slate-900">体重趋势 (kg)</h3>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <Maximize2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <div className="shrink-0 inline-flex rounded-lg  bg-[#F1F5F9] p-0.5">
                                {([
                                  { id: 'ma7', label: '7 日均' },
                                  { id: 'actual', label: '实际体重' },
                                ] as const).map((m) => (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setBodyWeightMain(m.id);
                                    }}
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                                      bodyWeightMain === m.id ? 'text-white' : 'text-slate-500 hover:bg-slate-100'
                                    }`}
                                    style={bodyWeightMain === m.id ? { background: '#2563EB' } : undefined}
                                  >
                                    {m.label}
                                  </button>
                                ))}
                              </div>
                              </div>
                            </div>
                            {chartData.filter((d) => d.weight !== null).length < 2 ? (
                              <div className="mt-3 rounded-xl bg-slate-50 px-3 py-8 text-center text-[11px] text-slate-400">至少 2 条带体重的记录才会画出趋势</div>
                            ) : (
                              <div className="mt-2 h-56 w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                  <ComposedChart data={lineData} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                                    <defs>
                                      <linearGradient id="rmWeightFill" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#2563EB" stopOpacity={0.16} />
                                        <stop offset="100%" stopColor="#2563EB" stopOpacity={0.01} />
                                      </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                                    <XAxis
                                      dataKey="ts"
                                      type="number"
                                      domain={['dataMin', 'dataMax']}
                                      tickFormatter={tsTick}
                                      tick={{ fontSize: 10, fill: '#64748b' }}
                                      tickLine={false}
                                      axisLine={false}
                                      tickCount={6}
                                      minTickGap={18}
                                    />
                                    <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} domain={['auto', 'auto']} width={38} />
                                    <Tooltip
                                      cursor={{ stroke: '#CBD5E1', strokeDasharray: '3 3' }}
                                      content={(props: any) => {
                                        const { active, payload, label } = props;
                                        if (!active || !payload || !payload.length) return null;
                                        const row: any = payload[0]?.payload || {};
                                        const w = row.weight;
                                        const ma = row.weightMA7;
                                        // 补点连线的日期没有真实记录，hover 时显示「—」，不把插值当实测
                                        const syn = (k: string) => Array.isArray(row._synKeys) && row._synKeys.includes(k);
                                        const fmt2 = (v: any, k: string) => (syn(k) || v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : `${Number(v).toFixed(2)} kg`);
                                        return (
                                          <div className="rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5 shadow-lg">
                                            <div className="mb-1 text-[10px] font-semibold text-slate-500">{row.date ? row.date.replace(/-/g, '/') : ''}</div>
                                            <div className="flex items-center justify-between gap-4 text-[11px] leading-relaxed">
                                              <span className="text-slate-500">实际体重</span>
                                              <span className="font-semibold text-slate-900">{fmt2(w, 'weight')}</span>
                                            </div>
                                            <div className="flex items-center justify-between gap-4 text-[11px] leading-relaxed">
                                              <span className="text-slate-500">7 日均</span>
                                              <span className="font-semibold text-[#2563EB]">{fmt2(ma, 'weightMA7')}</span>
                                            </div>
                                          </div>
                                        );
                                      }}
                                    />
                                    <Area type="monotone" dataKey={bodyWeightMain === 'ma7' ? 'weightMA7' : 'weight'} name="主线" stroke="none" fill="url(#rmWeightFill)" isAnimationActive={false} tooltipType="none" />
                                    <Line
                                      type="monotone"
                                      dataKey={bodyWeightMain === 'ma7' ? 'weight' : 'weightMA7'}
                                      name={bodyWeightMain === 'ma7' ? '实际体重' : '7 日均'}
                                      stroke="#94A3B8"
                                      strokeWidth={1.2}
                                      strokeDasharray="4 3"
                                      dot={false}
                                      isAnimationActive={false}
                                    />
                                    <Line
                                      type="monotone"
                                      dataKey={bodyWeightMain === 'ma7' ? 'weightMA7' : 'weight'}
                                      name={bodyWeightMain === 'ma7' ? '7 日均' : '实际体重'}
                                      stroke="#2563EB"
                                      strokeWidth={2.4}
                                      dot={false}
                                      isAnimationActive={false}
                                    />
                                    {s.targetWeight !== null && (
                                      <ReferenceLine y={s.targetWeight} stroke="#10B981" strokeDasharray="5 4" label={{ value: `目标 ${bFmt(s.targetWeight, 1)}`, position: 'insideTopRight', fontSize: 9, fill: '#10B981' }} />
                                    )}
                                  </ComposedChart>
                                </ResponsiveContainer>
                              </div>
                            )}
                          </div>

                          {/* 体成分 + 围度 */}
                          <div className="grid grid-cols-2 gap-3">
                            <div
                              className="min-w-0 rounded-2xl  bg-white p-3 sm:p-4 cursor-pointer"
                              title="点按看全屏大图"
                              onClick={() => setChartFull('bf')}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <h3 className="text-[13px] font-semibold leading-snug text-slate-900 sm:text-sm">体脂率 (%) 与 去脂体重 (kg)</h3>
                                <Maximize2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                              </div>
                              <div className="mt-1.5 h-44 w-full sm:h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                  <ComposedChart data={lineData} margin={{ top: 8, right: 2, left: 0, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                                    <XAxis
                                      dataKey="ts"
                                      type="number"
                                      domain={['dataMin', 'dataMax']}
                                      tickFormatter={tsTick}
                                      tick={{ fontSize: 9, fill: '#64748b' }}
                                      tickLine={false}
                                      axisLine={false}
                                      tickCount={4}
                                      minTickGap={26}
                                    />
                                    {bfShow.bodyFat && <YAxis yAxisId="l" tick={{ fontSize: 9, fill: '#6366f1' }} tickLine={false} axisLine={false} width={26} domain={['auto', 'auto']} tickFormatter={(v: any) => Number(v).toFixed(1)} />}
                                    {bfShow.leanMass && <YAxis yAxisId="r" orientation={bfShow.bodyFat ? 'right' : 'left'} tick={{ fontSize: 9, fill: '#10b981' }} tickLine={false} axisLine={false} width={32} domain={['auto', 'auto']} tickFormatter={(v: any) => Number(v).toFixed(2)} />}
                                    <Tooltip
                                      contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 11 }}
                                      labelFormatter={(v: any) => tsFull(v)}
                                      formatter={(v: any, n: any, item: any) => {
                                        const syn = Array.isArray(item?.payload?._synKeys) && item.payload._synKeys.includes(item?.dataKey);
                                        if (syn || v === null || v === undefined || Number.isNaN(Number(v))) return ['—', n];
                                        return String(n).includes('去脂体重') ? [`${Number(v).toFixed(2)} kg`, n] : [`${Number(v).toFixed(1)} %`, n];
                                      }}
                                    />
                                    {bfShow.bodyFat && <Line yAxisId="l" type="monotone" dataKey={bfMain === 'actual' ? 'bfTrend14' : 'bodyFat'} name={bfMain === 'actual' ? '体脂 14 日均' : '体脂实测'} stroke="#6366F1" strokeOpacity={0.4} strokeWidth={1.3} strokeDasharray="4 2" dot={false} isAnimationActive={false} />}
                                    {bfShow.bodyFat && <Line yAxisId="l" type="monotone" dataKey={bfMain === 'actual' ? 'bodyFat' : 'bfTrend14'} name={bfMain === 'actual' ? '体脂率 %' : '体脂率 14 日均'} stroke="#6366F1" strokeWidth={2.4} dot={(p: any) => (bfMain === 'actual' && p.payload?.chg?.bodyFat ? <circle key={p.key} cx={p.cx} cy={p.cy} r={2.5} fill="#6366F1" /> : <g key={p.key} />)} isAnimationActive={false} />}
                                    {bfShow.leanMass && <Line yAxisId="r" type="monotone" dataKey={leanMain === 'actual' ? 'leanAvg30' : 'leanMass'} name={leanMain === 'actual' ? '去脂体重 30 日均' : '去脂体重 实测'} stroke="#10B981" strokeOpacity={0.4} strokeWidth={1.3} strokeDasharray="4 2" dot={false} isAnimationActive={false} />}
                                    {bfShow.leanMass && <Line yAxisId="r" type="monotone" dataKey={leanMain === 'actual' ? 'leanMass' : 'leanAvg30'} name={leanMain === 'actual' ? '去脂体重 kg' : '去脂体重 30 日均'} stroke="#10B981" strokeWidth={2.4} dot={(p: any) => (leanMain === 'actual' && p.payload?.chg?.leanMass ? <circle key={p.key} cx={p.cx} cy={p.cy} r={2.5} fill="#10B981" /> : <g key={p.key} />)} isAnimationActive={false} />}
                                  </ComposedChart>
                                </ResponsiveContainer>
                              </div>
                            </div>

                            <div
                              className="min-w-0 rounded-2xl  bg-white p-3 sm:p-4 cursor-pointer"
                              title="点按看全屏大图"
                              onClick={() => setChartFull('circ')}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <h3 className="text-[13px] font-semibold leading-snug text-slate-900 sm:text-sm">围度变化 (cm)</h3>
                                <Maximize2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                              </div>
                              <div className="mt-1.5 h-44 w-full sm:h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                  <ComposedChart data={lineData} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                                    <XAxis
                                      dataKey="ts"
                                      type="number"
                                      domain={['dataMin', 'dataMax']}
                                      tickFormatter={tsTick}
                                      tick={{ fontSize: 9, fill: '#64748b' }}
                                      tickLine={false}
                                      axisLine={false}
                                      tickCount={4}
                                      minTickGap={26}
                                    />
                                    <YAxis tick={{ fontSize: 9, fill: '#64748b' }} tickLine={false} axisLine={false} width={26} domain={['dataMin - 2', 'dataMax + 2']} />
                                    <Tooltip
                                      contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 11 }}
                                      labelFormatter={(v: any) => tsFull(v)}
                                      formatter={(v: any, n: any, item: any) => {
                                        const syn = Array.isArray(item?.payload?._synKeys) && item.payload._synKeys.includes(item?.dataKey);
                                        if (syn || v === null || v === undefined || Number.isNaN(Number(v))) return ['—', n];
                                        return [`${Number(v).toFixed(1)} cm`, n];
                                      }}
                                    />
                                    {CIRC_SERIES.map((s) => circShow[s.key as keyof typeof circShow] && <React.Fragment key={s.key}>{renderCircLines(s, circMain[s.key as keyof typeof circMain], 2)}</React.Fragment>)}
                                  </ComposedChart>
                                </ResponsiveContainer>
                              </div>
                            </div>
                          </div>

                          {/* 图表全屏大视图：点体重 / 体脂 / 围度任一卡进来，左侧三个小页签切换（点哪张卡进来就默认哪一页） */}
                          {chartFull !== null && (
                            <div
                              className="rm-full-overlay fixed flex flex-col bg-white"
                              style={
                                cssLandscape
                                  ? {
                                      top: 0,
                                      left: 0,
                                      width: '100vh',
                                      height: '100vw',
                                      transform: 'rotate(90deg) translateY(-100%)',
                                      transformOrigin: 'top left',
                                      zIndex: 68,
                                      marginTop: 0,
                                    }
                                  : { top: 0, left: 0, right: 0, bottom: 0, zIndex: 68, marginTop: 0 }
                              }
                            >
                              <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5" style={{ paddingTop: cssLandscape ? 10 : uiTopInset + 8 }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChartFull(null);
                                    applyChartOrientation(false);
                                  }}
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] text-slate-600 transition active:scale-95"
                                  title="返回概览"
                                >
                                  <ChevronLeft className="h-4 w-4" />
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-sm font-semibold text-slate-900">
                                    {chartFull === 'weight' ? '体重趋势' : chartFull === 'bf' ? '体脂率 / 去脂体重' : '围度变化'}
                                  </div>
                                  <div className="truncate text-[10px] tabular-nums text-slate-500">
                                    {chartFull === 'weight'
                                      ? `当前 ${bFmt(s.curWeight, 2)} kg${s.targetWeight !== null ? ` · 目标 ${bFmt(s.targetWeight, 1)} kg` : ''}`
                                      : chartFull === 'bf'
                                        ? `体脂率 % · 去脂体重 kg · ${chartRangeLabel}`
                                        : `腰围 · 胸围 · 大腿 · 手臂（cm）`}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => applyChartOrientation(!chartLandscape)}
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${
                                    chartLandscape ? 'bg-[#DBEAFE] text-[#1D4ED8]' : 'bg-[#F1F5F9] text-slate-600'
                                  }`}
                                  title={chartLandscape ? '切回竖屏（系统转回竖屏）' : '切换横屏（让系统转成横屏）'}
                                >
                                  <Smartphone className={`h-4 w-4 transition-transform ${chartLandscape ? 'rotate-90' : ''}`} />
                                </button>
                              </div>
                              {/* 时间区间：全屏页里直接切 7/14/30/90/全部，三个页签共用 */}
                              <div className="flex items-center gap-2 border-b border-slate-100 px-3 pb-2">
                                <span className="text-[10px] text-slate-400">时间区间</span>
                                <div className="ml-auto inline-flex rounded-lg bg-[#F1F5F9] p-0.5">
                                  {([
                                    { id: '7', label: '7 天' },
                                    { id: '14', label: '14 天' },
                                    { id: '30', label: '30 天' },
                                    { id: '90', label: '90 天' },
                                    { id: 'all', label: '全部' },
                                  ] as const).map((r) => (
                                    <button
                                      key={r.id}
                                      type="button"
                                      onClick={() => {
                                        setBodyChartRange(r.id);
                                        setBodyChartSpan(null);
                                        setBodyChartBrush(null);
                                      }}
                                      className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                                        chartActivePreset === r.id ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-100'
                                      }`}
                                    >
                                      {r.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div className="flex min-h-0 flex-1">
                                <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-3 py-2">
                                  {chartFull === 'weight' && (
                                    <>
                                      <div className="mb-2 flex items-center justify-between gap-2">
                                        <div className="truncate text-[11px] text-slate-500">
                                          蓝实线 = {bodyWeightMain === 'ma7' ? '7 日均' : '实际体重'} · 灰虚线 = {bodyWeightMain === 'ma7' ? '实际体重' : '7 日均'} · 绿虚线 = 目标
                                        </div>
                                        <div className="shrink-0 inline-flex rounded-lg bg-[#F1F5F9] p-0.5">
                                          {([
                                            { id: 'ma7', label: '7 日均' },
                                            { id: 'actual', label: '实际体重' },
                                          ] as const).map((m) => (
                                            <button
                                              key={m.id}
                                              type="button"
                                              onClick={() => setBodyWeightMain(m.id)}
                                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                                                bodyWeightMain === m.id ? 'text-white' : 'text-slate-500 hover:bg-slate-100'
                                              }`}
                                              style={bodyWeightMain === m.id ? { background: '#2563EB' } : undefined}
                                            >
                                              {m.label}
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                      <div
                                        className="relative min-h-0 w-full flex-1"
                                        style={{ touchAction: 'none' }}
                                        title="双指缩放时间跨度 · 长按拖出观测区间"
                                        onPointerDown={chartPointerDown}
                                        onPointerMove={chartPointerMove}
                                        onPointerUp={chartPointerUp}
                                        onPointerCancel={chartPointerUp}
                                        onPointerLeave={chartPointerUp}
                                      >
                                        {brushRect && (
                                          <div
                                            className="pointer-events-none absolute inset-y-0 z-10 border-y-2 border-[#F59E0B] bg-[#F59E0B]/15"
                                            style={{
                                              left: `${Math.min(brushRect.f0, brushRect.f1) * 100}%`,
                                              width: `${Math.abs(brushRect.f1 - brushRect.f0) * 100}%`,
                                            }}
                                          >
                                            <span className="absolute left-0 top-0 rounded-br bg-[#F59E0B] px-1 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                                              {fracToDate(Math.min(brushRect.f0, brushRect.f1)).slice(5)} ~ {fracToDate(Math.max(brushRect.f0, brushRect.f1)).slice(5)}
                                            </span>
                                          </div>
                                        )}
                                        <ResponsiveContainer width="100%" height="100%">
                                          <ComposedChart data={lineData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                            <defs>
                                              <linearGradient id="rmWeightFillBig" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="0%" stopColor="#2563EB" stopOpacity={0.16} />
                                                <stop offset="100%" stopColor="#2563EB" stopOpacity={0.01} />
                                              </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                                            <XAxis
                                              dataKey="ts"
                                              type="number"
                                              domain={['dataMin', 'dataMax']}
                                              tickFormatter={tsTick}
                                              tick={{ fontSize: 11, fill: '#64748b' }}
                                              tickLine={false}
                                              axisLine={false}
                                              ticks={xTicks}
                                              minTickGap={6}
                                            />
                                            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} domain={['auto', 'auto']} width={46} tickFormatter={(v: any) => Number(v).toFixed(1)} />
                                            <Tooltip
                                              cursor={{ stroke: '#CBD5E1', strokeDasharray: '3 3' }}
                                              content={(props: any) => {
                                                const { active, payload } = props;
                                                if (!active || !payload || !payload.length) return null;
                                                const row: any = payload[0]?.payload || {};
                                                const syn = (k: string) => Array.isArray(row._synKeys) && row._synKeys.includes(k);
                                                const fmt2 = (v: any, k: string) =>
                                                  syn(k) || v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : `${Number(v).toFixed(2)} kg`;
                                                return (
                                                  <div className="rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5 shadow-lg">
                                                    <div className="mb-1 text-[10px] font-semibold text-slate-500">{row.date ? row.date.replace(/-/g, '/') : ''}</div>
                                                    <div className="flex items-center justify-between gap-4 text-[11px] leading-relaxed">
                                                      <span className="text-slate-500">实际体重</span>
                                                      <span className="font-semibold text-slate-900">{fmt2(row.weight, 'weight')}</span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-4 text-[11px] leading-relaxed">
                                                      <span className="text-slate-500">7 日均</span>
                                                      <span className="font-semibold text-[#2563EB]">{fmt2(row.weightMA7, 'weightMA7')}</span>
                                                    </div>
                                                  </div>
                                                );
                                              }}
                                            />
                                            <Area type="monotone" dataKey={bodyWeightMain === 'ma7' ? 'weightMA7' : 'weight'} stroke="none" fill="url(#rmWeightFillBig)" isAnimationActive={false} tooltipType="none" />
                                            <Line
                                              type="monotone"
                                              dataKey={bodyWeightMain === 'ma7' ? 'weight' : 'weightMA7'}
                                              stroke="#94A3B8"
                                              strokeWidth={1.4}
                                              strokeDasharray="4 3"
                                              dot={false}
                                              isAnimationActive={false}
                                            />
                                            <Line
                                              type="monotone"
                                              dataKey={bodyWeightMain === 'ma7' ? 'weightMA7' : 'weight'}
                                              stroke="#2563EB"
                                              strokeWidth={2.8}
                                              dot={false}
                                              isAnimationActive={false}
                                            />
                                            {s.targetWeight !== null && (
                                              <ReferenceLine
                                                y={s.targetWeight}
                                                stroke="#10B981"
                                                strokeDasharray="5 4"
                                                label={{ value: `目标 ${bFmt(s.targetWeight, 1)}`, position: 'insideTopRight', fontSize: 11, fill: '#10B981' }}
                                              />
                                            )}
                                          </ComposedChart>
                                        </ResponsiveContainer>
                                      </div>
                                    </>
                                  )}
                                  {chartFull === 'bf' && (
                                    <>
                                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                        <div className="min-w-0 truncate text-[11px] text-slate-500">
                                          实线 = 主线（体脂率 % 左轴 / 去脂体重 kg 右轴）· 淡色虚线 = 同指标另一口径
                                        </div>
                                        <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1">
                                          <div className="inline-flex items-center gap-1">
                                            {renderSeriesChip(BF_SERIES[0], bfShow.bodyFat, () => toggleSeriesShow(bfShow, setBfShow, 'bodyFat'), 11)}
                                            {renderSegToggle([{ id: 'avg', label: '14 日均' }, { id: 'actual', label: '实际' }], bfMain, setBfMain, 11, '#6366F1')}
                                          </div>
                                          <div className="inline-flex items-center gap-1">
                                            {renderSeriesChip(BF_SERIES[1], bfShow.leanMass, () => toggleSeriesShow(bfShow, setBfShow, 'leanMass'), 11)}
                                            {renderSegToggle([{ id: 'avg', label: '30 日均' }, { id: 'actual', label: '实际' }], leanMain, setLeanMain, 11, '#10B981')}
                                          </div>
                                        </div>
                                      </div>
                                      <div
                                        className="relative min-h-0 w-full flex-1"
                                        style={{ touchAction: 'none' }}
                                        title="双指缩放时间跨度 · 长按拖出观测区间"
                                        onPointerDown={chartPointerDown}
                                        onPointerMove={chartPointerMove}
                                        onPointerUp={chartPointerUp}
                                        onPointerCancel={chartPointerUp}
                                        onPointerLeave={chartPointerUp}
                                      >
                                        {brushRect && (
                                          <div
                                            className="pointer-events-none absolute inset-y-0 z-10 border-y-2 border-[#F59E0B] bg-[#F59E0B]/15"
                                            style={{
                                              left: `${Math.min(brushRect.f0, brushRect.f1) * 100}%`,
                                              width: `${Math.abs(brushRect.f1 - brushRect.f0) * 100}%`,
                                            }}
                                          >
                                            <span className="absolute left-0 top-0 rounded-br bg-[#F59E0B] px-1 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                                              {fracToDate(Math.min(brushRect.f0, brushRect.f1)).slice(5)} ~ {fracToDate(Math.max(brushRect.f0, brushRect.f1)).slice(5)}
                                            </span>
                                          </div>
                                        )}
                                        <ResponsiveContainer width="100%" height="100%">
                                          <ComposedChart data={lineData} margin={{ top: 10, right: 6, left: 0, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                                            <XAxis
                                              dataKey="ts"
                                              type="number"
                                              domain={['dataMin', 'dataMax']}
                                              tickFormatter={tsTick}
                                              tick={{ fontSize: 11, fill: '#64748b' }}
                                              tickLine={false}
                                              axisLine={false}
                                              ticks={xTicks}
                                              minTickGap={6}
                                            />
                                            {bfShow.bodyFat && <YAxis yAxisId="l" tick={{ fontSize: 11, fill: '#6366f1' }} tickLine={false} axisLine={false} width={40} domain={['auto', 'auto']} tickFormatter={(v: any) => Number(v).toFixed(1)} />}
                                            {bfShow.leanMass && <YAxis yAxisId="r" orientation={bfShow.bodyFat ? 'right' : 'left'} tick={{ fontSize: 11, fill: '#10b981' }} tickLine={false} axisLine={false} width={48} domain={['auto', 'auto']} tickFormatter={(v: any) => Number(v).toFixed(2)} />}
                                            <Tooltip
                                              contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 12 }}
                                              labelFormatter={(v: any) => tsFull(v)}
                                              formatter={(v: any, n: any, item: any) => {
                                                const syn = Array.isArray(item?.payload?._synKeys) && item.payload._synKeys.includes(item?.dataKey);
                                                if (syn || v === null || v === undefined || Number.isNaN(Number(v))) return ['—', n];
                                                return String(n).includes('去脂体重') ? [`${Number(v).toFixed(2)} kg`, n] : [`${Number(v).toFixed(1)} %`, n];
                                              }}
                                            />
                                            {bfShow.bodyFat && <Line yAxisId="l" type="monotone" dataKey={bfMain === 'actual' ? 'bfTrend14' : 'bodyFat'} name={bfMain === 'actual' ? '体脂 14 日均' : '体脂实测'} stroke="#6366F1" strokeOpacity={0.4} strokeWidth={1.6} strokeDasharray="4 2" dot={false} isAnimationActive={false} />}
                                            {bfShow.bodyFat && <Line yAxisId="l" type="monotone" dataKey={bfMain === 'actual' ? 'bodyFat' : 'bfTrend14'} name={bfMain === 'actual' ? '体脂率 %' : '体脂率 14 日均'} stroke="#6366F1" strokeWidth={2.8} dot={(p: any) => (bfMain === 'actual' && p.payload?.chg?.bodyFat ? <circle key={p.key} cx={p.cx} cy={p.cy} r={3.2} fill="#6366F1" /> : <g key={p.key} />)} isAnimationActive={false} />}
                                            {bfShow.leanMass && <Line yAxisId="r" type="monotone" dataKey={leanMain === 'actual' ? 'leanAvg30' : 'leanMass'} name={leanMain === 'actual' ? '去脂体重 30 日均' : '去脂体重 实测'} stroke="#10B981" strokeOpacity={0.4} strokeWidth={1.6} strokeDasharray="4 2" dot={false} isAnimationActive={false} />}
                                            {bfShow.leanMass && <Line yAxisId="r" type="monotone" dataKey={leanMain === 'actual' ? 'leanMass' : 'leanAvg30'} name={leanMain === 'actual' ? '去脂体重 kg' : '去脂体重 30 日均'} stroke="#10B981" strokeWidth={2.8} dot={(p: any) => (leanMain === 'actual' && p.payload?.chg?.leanMass ? <circle key={p.key} cx={p.cx} cy={p.cy} r={3.2} fill="#10B981" /> : <g key={p.key} />)} isAnimationActive={false} />}
                                          </ComposedChart>
                                        </ResponsiveContainer>
                                      </div>
                                    </>
                                  )}
                                  {chartFull === 'circ' && (
                                    <>
                                      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                        <div className="min-w-0 truncate text-[11px] text-slate-500">实线 = 主线（各自曲线的 14 日均或实测）· 淡色虚线 = 同指标另一口径</div>
                                        <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1">
                                          {CIRC_SERIES.map((s) => (
                                            <div key={s.key} className="inline-flex items-center gap-1">
                                              {renderSeriesChip(s, circShow[s.key as keyof typeof circShow], () => toggleSeriesShow(circShow, setCircShow, s.key), 11)}
                                              {renderSegToggle([{ id: 'avg', label: '14 日均' }, { id: 'actual', label: '实际' }], circMain[s.key as keyof typeof circMain], (v: any) => setCircMain((m) => ({ ...m, [s.key]: v })), 10, s.color)}
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                      <div
                                        className="relative min-h-0 w-full flex-1"
                                        style={{ touchAction: 'none' }}
                                        title="双指缩放时间跨度 · 长按拖出观测区间"
                                        onPointerDown={chartPointerDown}
                                        onPointerMove={chartPointerMove}
                                        onPointerUp={chartPointerUp}
                                        onPointerCancel={chartPointerUp}
                                        onPointerLeave={chartPointerUp}
                                      >
                                        {brushRect && (
                                          <div
                                            className="pointer-events-none absolute inset-y-0 z-10 border-y-2 border-[#F59E0B] bg-[#F59E0B]/15"
                                            style={{
                                              left: `${Math.min(brushRect.f0, brushRect.f1) * 100}%`,
                                              width: `${Math.abs(brushRect.f1 - brushRect.f0) * 100}%`,
                                            }}
                                          >
                                            <span className="absolute left-0 top-0 rounded-br bg-[#F59E0B] px-1 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                                              {fracToDate(Math.min(brushRect.f0, brushRect.f1)).slice(5)} ~ {fracToDate(Math.max(brushRect.f0, brushRect.f1)).slice(5)}
                                            </span>
                                          </div>
                                        )}
                                        <ResponsiveContainer width="100%" height="100%">
                                          <ComposedChart data={lineData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                                            <XAxis
                                              dataKey="ts"
                                              type="number"
                                              domain={['dataMin', 'dataMax']}
                                              tickFormatter={tsTick}
                                              tick={{ fontSize: 11, fill: '#64748b' }}
                                              tickLine={false}
                                              axisLine={false}
                                              ticks={xTicks}
                                              minTickGap={6}
                                            />
                                            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} width={40} domain={['dataMin - 2', 'dataMax + 2']} />
                                            <Tooltip
                                              contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 12 }}
                                              labelFormatter={(v: any) => tsFull(v)}
                                              formatter={(v: any, n: any, item: any) => {
                                                const syn = Array.isArray(item?.payload?._synKeys) && item.payload._synKeys.includes(item?.dataKey);
                                                if (syn || v === null || v === undefined || Number.isNaN(Number(v))) return ['—', n];
                                                return [`${Number(v).toFixed(1)} cm`, n];
                                              }}
                                            />
                                            {CIRC_SERIES.map((s) => circShow[s.key as keyof typeof circShow] && <React.Fragment key={s.key}>{renderCircLines(s, circMain[s.key as keyof typeof circMain], 2.6)}</React.Fragment>)}
                                          </ComposedChart>
                                        </ResponsiveContainer>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                              {/* 图上三页签：从左侧竖排移到下方，样式对齐页面主 tab（图标浅蓝底 + 文字） */}
                              <div
                                className="grid shrink-0 grid-cols-3 border-t border-slate-100 bg-white"
                                style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
                              >
                                {([
                                  { id: 'weight' as const, label: '体重', Icon: Activity },
                                  { id: 'bf' as const, label: '体脂', Icon: Eye },
                                  { id: 'circ' as const, label: '围度', Icon: Ruler },
                                ]).map(({ id, label, Icon }) => {
                                  const active = chartFull === id;
                                  return (
                                    <button
                                      key={id}
                                      type="button"
                                      onClick={() => setChartFull(id)}
                                      className="flex cursor-pointer flex-col items-center justify-center gap-1 py-1.5 select-none"
                                    >
                                      <span className={`rounded-xl px-3.5 py-0.5 transition-colors ${active ? 'bg-[#DBEAFE] text-[#1D4ED8]' : 'text-[#475569]'}`}>
                                        <Icon className="h-5 w-5" />
                                      </span>
                                      <span className={`text-[11px] leading-none ${active ? 'font-bold text-[#1D4ED8]' : 'font-semibold text-[#475569]'}`}>{label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="rounded-2xl  bg-white p-4">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <h3 className="truncate text-sm font-semibold text-slate-900">{bodyEnergyMode === 'deficit' ? (isBulk ? '缺口 / 盈余' : '缺口/盈余') : '摄入 vs 消耗'}</h3>
                              </div>
                              <div className="shrink-0 inline-flex rounded-lg  bg-[#F1F5F9] p-0.5">
                                {([
                                  { id: 'deficit', label: '缺口/盈余' },
                                  { id: 'intake', label: '摄入/消耗' },
                                ] as const).map((m) => (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => setBodyEnergyMode(m.id)}
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                                      bodyEnergyMode === m.id ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'
                                    }`}
                                  >
                                    {m.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="mt-2 h-52 w-full">
                              <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={chartData} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                                  <XAxis
                                    dataKey="ts"
                                    type="number"
                                    domain={['dataMin', 'dataMax']}
                                    tickFormatter={tsTick}
                                    tick={{ fontSize: 10, fill: '#64748b' }}
                                    tickLine={false}
                                    axisLine={false}
                                    tickCount={6}
                                    minTickGap={18}
                                  />
                                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} width={42} />
                                  <Tooltip
                                    contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 11 }}
                                    labelFormatter={(v: any) => tsFull(v)}
                                    formatter={(v: any, n: any) => [v === null || v === undefined ? '—' : `${Math.round(Number(v))} kcal`, n]}
                                  />
                                  <ReferenceLine y={0} stroke="#CBD5E1" />
                                  {bodyEnergyMode === 'deficit' ? (
                                    <>
                                      {s.sugDeficitMin !== null && (
                                        <ReferenceLine y={s.sugDeficitMin} stroke="#94A3B8" strokeDasharray="4 3" />
                                      )}
                                      {s.sugDeficitMax !== null && (
                                        <ReferenceLine y={s.sugDeficitMax} stroke="#94A3B8" strokeDasharray="4 3" />
                                      )}
                                      <Bar dataKey="deficit" name={isBulk ? '盈余' : '缺口'} barSize={barW} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                                        {chartData.map((d) => (
                                          <Cell key={d.date} fill={d.deficit === null ? '#E2E8F0' : d.deficit <= 0 ? '#10B981' : '#F59E0B'} />
                                        ))}
                                      </Bar>
                                    </>
                                  ) : (
                                    <>
                                      {s.sugIntakeMin !== null && <ReferenceLine y={s.sugIntakeMin} stroke="#94A3B8" strokeDasharray="4 3" />}
                                      {s.sugIntakeMax !== null && <ReferenceLine y={s.sugIntakeMax} stroke="#94A3B8" strokeDasharray="4 3" />}
                                      <Bar dataKey="intake" name="实际摄入" barSize={barW} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                                        {chartData.map((d) => (
                                          <Cell
                                            key={d.date}
                                            fill={
                                              d.intake === null
                                                ? '#E2E8F0'
                                                : d.tdee !== null && Number(d.intake) > Number(d.tdee)
                                                  ? '#EF4444'
                                                  : s.sugIntakeMax !== null && Number(d.intake) > s.sugIntakeMax
                                                    ? '#F59E0B'
                                                    : '#2563EB'
                                            }
                                          />
                                        ))}
                                      </Bar>
                                      <Line type="monotone" dataKey="tdee" name="TDEE" stroke="#64748B" strokeWidth={1.4} strokeDasharray="4 3" dot={false} connectNulls isAnimationActive={false} />
                                    </>
                                  )}
                                </ComposedChart>
                              </ResponsiveContainer>
                            </div>
                          </div>

                          {/* 每周统计汇总：卡内上下滑动看全部周（表头吸顶）；点卡不再跳记录页（记录页从「当前体重」进） */}
                          <div className="rounded-2xl  bg-white p-4">
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <h3 className="text-sm font-semibold text-slate-900">每周统计汇总</h3>
                              <span className="text-[10px] text-slate-500">共 {bodyData.weekly.length} 周</span>
                            </div>
                            <div className="max-h-[176px] overflow-y-auto overflow-x-auto overscroll-contain [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                              <table className="w-full border-collapse text-left text-[11px] tabular-nums">
                                <thead>
                                  <tr className=" bg-slate-50 font-semibold text-slate-600">
                                    <th className="sticky left-0 top-0 z-30 h-8 w-[52px] min-w-[52px] whitespace-nowrap bg-slate-50 px-1 py-1 shadow-[inset_-1px_0_0_0_#E2E8F0]">周次</th>
                                    <th className="sticky top-0 z-20 h-8 whitespace-nowrap bg-slate-50 px-0.5 py-1 text-right">均重</th>
                                    <th className="sticky top-0 z-20 h-8 whitespace-nowrap bg-slate-50 px-0.5 py-1 text-right">较上</th>
                                    <th className="sticky top-0 z-20 h-8 whitespace-nowrap bg-slate-50 px-0.5 py-1 text-right">低/高</th>
                                    <th className="sticky top-0 z-20 h-8 whitespace-nowrap bg-slate-50 px-0.5 py-1 text-right">摄入</th>
                                    <th className="sticky top-0 z-20 h-8 whitespace-nowrap bg-slate-50 px-0.5 py-1 text-right">缺口</th>
                                    <th className="sticky top-0 z-20 h-8 whitespace-nowrap bg-slate-50 px-0.5 py-1 text-right">基准</th>
                                  </tr>
                                </thead>
                                <tbody className="">
                                  {[...bodyData.weekly].reverse().map((w) => {
                                    const wkRows = rows.filter((r) => r.weekNum === w.weekNum);
                                    const missing = wkRows.filter((r) => r.intake === null).length;
                                    return (
                                      <tr key={w.weekNum} className="group hover:bg-slate-50">
                                        <td className="sticky left-0 z-10 h-9 w-[52px] min-w-[52px] whitespace-nowrap bg-white px-1 py-0.5 font-medium text-slate-700 shadow-[inset_-1px_0_0_0_#E2E8F0] group-hover:bg-slate-50">
                                          <div className="flex items-baseline gap-0.5 leading-tight">
                                            <span>W{w.weekNum}</span>
                                            {missing > 0 && <span className="rounded bg-amber-50 px-0.5 text-[9px] font-normal text-amber-600">缺{missing}</span>}
                                          </div>
                                          <div className="text-[9px] font-normal leading-tight text-slate-400">
                                            {w.startDate.slice(5)}~{w.endDate.slice(5)}
                                          </div>
                                        </td>
                                        <td className="h-9 whitespace-nowrap px-0.5 py-0.5 text-right font-semibold text-slate-900">{bFmt(w.avgWeight, 2)}</td>
                                        <td className={`h-9 whitespace-nowrap px-0.5 py-0.5 text-right ${w.avgWeightDeltaPrev === null ? 'text-slate-400' : w.avgWeightDeltaPrev <= 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                                          {bFmtSigned(w.avgWeightDeltaPrev, 2)}
                                        </td>
                                        <td className="h-9 whitespace-nowrap px-0.5 py-0.5 text-right leading-tight text-slate-600">
                                          <div>{bFmt(w.minWeight, 2)}</div>
                                          <div className="text-slate-400">{bFmt(w.maxWeight, 2)}</div>
                                        </td>
                                        <td className="h-9 whitespace-nowrap px-0.5 py-0.5 text-right text-slate-700">{bFmt(w.avgIntake, 0)}</td>
                                        <td className={`h-9 whitespace-nowrap px-0.5 py-0.5 text-right font-medium ${w.avgDeficit === null ? 'text-slate-400' : w.avgDeficit <= 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                                          {bFmtSigned(w.avgDeficit, 0)}
                                        </td>
                                        <td className="h-9 whitespace-nowrap px-0.5 py-0.5 text-right font-medium text-blue-700">{bFmt(w.sundayWeight, 2)}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* 三块明细 */}
                          <div className="grid grid-cols-1 gap-3">
                            <div className="rounded-2xl  bg-white p-4">
                              <h3 className="mb-1 flex items-center justify-between  pb-2 text-sm font-semibold text-slate-900">
                                <span>{isBulk ? '增肌进度' : '减脂进度'}</span>
                                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${isBulk ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-700'}`}>
                                  {isBulk ? '增肌期' : '减脂期'}
                                </span>
                              </h3>
                              <dl className=" text-xs">
                                {isBulk ? (
                                  <>
                                    {kicker('本轮增肌起始', `${bFmt(bulkStartWeight, 2)} kg`, `${bulkStart.date.replace(/-/g, '/')}${bulkMarker ? ' · 已标记' : ' · 按首条'}`)}
                                    {kicker('本轮已增重', bFmtSigned(bulkGained, 2) + ' kg', undefined, bulkGained >= 0 ? 'text-amber-700' : 'text-slate-600')}
                                    {kicker(`本轮体重上限 (+${bodyParams.bulkCapMinKg}~${bodyParams.bulkCapMaxKg}kg)`, `${bFmt(bulkCapMinW, 1)} ~ ${bFmt(bulkCapMaxW, 1)} kg`)}
                                    {kicker('距上限还差', `${bFmt(Math.max(0, bulkCapMinW - s.curWeight), 1)} ~ ${bFmt(Math.max(0, bulkCapMaxW - s.curWeight), 1)} kg`, undefined, bulkGained >= bodyParams.bulkCapMinKg ? 'text-rose-600' : 'text-slate-900')}
                                    {kicker('下周理想体重', `${bFmt(s.curWeight + nextGainMin, 1)} ~ ${bFmt(s.curWeight + nextGainMax, 1)} kg`, `最佳周增 ${bodyParams.weeklyGainMinPct}% ~ ${bodyParams.weeklyGainMaxPct}%`, 'text-amber-700')}
                                    {kicker('本月增肌参考区间', `${bFmt(bulkCapMinW, 1)} ~ ${bFmt(bulkCapMaxW, 1)} kg`, '按 4 周估算')}
                                  </>
                                ) : (
                                  <>
                                    {kicker('起始体重', `${bFmt(s.startWeight, 2)} kg`, s.startDate.replace(/-/g, '/'))}
                                    {kicker('跟踪天数', `${s.trackDays} 天`, `${(s.trackDays / 7).toFixed(1)} 周`)}
                                    {kicker('目标体脂率', `${bFmt(bodyParams.targetBf, 1)}%`)}
                                    {kicker('目标体重', s.targetWeight !== null ? `${bFmt(s.targetWeight, 2)} kg` : '—', '假设去脂体重不变')}
                                    {kicker('距目标还差', s.remainKg !== null ? `${bFmt(Math.abs(s.remainKg), 2)} kg` : '—', undefined, s.remainKg !== null && s.remainKg > 0 ? 'text-amber-700' : 'text-emerald-700')}
                                    {kicker('预计达标', s.estDate ? `${s.estDate.replace(/-/g, '/')}（约 ${bFmt(s.estWeeks, 1)} 周）` : '—')}
                                  </>
                                )}
                              </dl>
                            </div>

                            <div className="rounded-2xl  bg-white p-4">
                              <h3 className="mb-1  pb-2 text-sm font-semibold text-slate-900">热量与摄入区间</h3>
                              <dl className=" text-xs">
                                {kicker('基础代谢 BMR', `${bFmt(s.curBmr, 0)} kcal`)}
                                {kicker('日常活动 TDEE', `${bFmt(s.curBaseTdee, 0)} kcal`, `BMR × ${bFmt(bodyParams.activityFactor, 2)} 倍（不含运动）`)}
                                {kicker(
                                  '含运动总消耗',
                                  `${bFmt(s.curTdee, 0)} kcal`,
                                  `当日/默认运动 ${bFmt(s.curExercise, 0)} kcal · ${bodyParams.includeDefaultExercise ? `默认 +${bFmt(bodyParams.exerciseKcal, 0)} kcal/日` : '已关闭默认运动叠加'}`
                                )}
                                {kicker(
                                  isBulk ? '建议日盈余区间' : '建议日缺口区间',
                                  isBulk
                                    ? `+${bFmt(Math.abs(s.sugDeficitMin ?? 0), 0)} ~ +${bFmt(Math.abs(s.sugDeficitMax ?? 0), 0)} kcal`
                                    : `${bFmt(s.sugDeficitMin, 0)} ~ ${bFmt(s.sugDeficitMax, 0)} kcal`,
                                  isBulk
                                    ? `每周增幅 ${bodyParams.weeklyGainMinPct}% ~ ${bodyParams.weeklyGainMaxPct}%`
                                    : `每周降幅 ${bodyParams.weeklyLossMinPct}% ~ ${bodyParams.weeklyLossMaxPct}%`
                                )}
                                {kicker('建议每日摄入', `${bFmt(s.sugIntakeMin, 0)} ~ ${bFmt(s.sugIntakeMax, 0)} kcal`, isBulk ? '含运动总消耗 + 盈余区间' : '含运动总消耗 − 缺口区间', 'text-blue-700')}
                                {kicker(
                                  `最新一日摄入 / ${isBulk ? '盈余' : '缺口'}`,
                                  `${s.latestIntake !== null ? bFmt(s.latestIntake, 0) : '未录'} / ${bFmtSigned(s.latestDeficit, 0)} kcal`,
                                  undefined,
                                  (s.latestDeficit ?? 0) <= 0 ? 'text-emerald-600' : 'text-amber-600'
                                )}
                              </dl>
                            </div>
                          </div>


                        </>
                      );
                    })()
                  )}
                          {/* 规划内容（原「规划」子页整体搬到概览底部） */}
                <div className="space-y-4">
                  {/* 身体参数（从「我的」搬来）：身高、年龄、活动系数、目标体脂、周掉重区间 */}
                  <button
                    type="button"
                    onClick={() => {
                      setBodyParamDraft({ ...bodyParams });
                      setBodyParamPage(true);
                    }}
                    className="flex w-full items-center gap-3 rounded-2xl  bg-white px-4 py-3 text-left transition active:bg-slate-50 cursor-pointer"
                  >
                    <Activity className="h-4 w-4 shrink-0 text-blue-600" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900">身体参数</div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  </button>


                  {/* 目标模拟器（只做推演，不写回参数） */}
                  {(() => {
                    const nw = bodyData.nextWeek;
                    if (!nw) return null;
                    const isBulkP = bodyParams.mode === 'bulk';
                    const kcalPerKg = Number(bodyParams.kcalPerKgFat) || 7700;
                    const curLean = bodyData.summary?.curLean ?? null;
                    const etaOf = (weeks: number) =>
                      bodyFmtDate(new Date(bodyParseDate(nw.baseDate).getTime() + Math.round(weeks * 7) * 86400000));
                    let targetW = nw.baseWeight;
                    let targetNote = '';
                    let intake = nw.tdee;
                    let intakeNote = '';
                    let etaText = '—';
                    let etaNote = '';
                    if (isBulkP) {
                      const weeklyGainKg = (nw.baseWeight * Number(simBulkWeeklyRate || 0)) / 100;
                      const dailySurplus = (weeklyGainKg * kcalPerKg) / 7;
                      targetW = nw.baseWeight + Number(simBulkGainKg || 0);
                      targetNote = `计划增重 +${bFmt(simBulkGainKg, 1)} kg`;
                      intake = nw.tdee + dailySurplus;
                      intakeNote = `日盈余 +${bFmt(dailySurplus, 0)} kcal`;
                      const weeks = weeklyGainKg > 0 ? Number(simBulkGainKg || 0) / weeklyGainKg : 0;
                      etaText = weeks > 0 ? etaOf(weeks) : '—';
                      etaNote = weeks > 0 ? `约 ${bFmt(weeks, 1)} 周` : '把增肌速率调大一点才有周期';
                    } else {
                      const weeklyLossKg = (nw.baseWeight * Number(simWeeklyRate || 0)) / 100;
                      const dailyDeficit = (weeklyLossKg * kcalPerKg) / 7;
                      const tW = curLean !== null ? curLean / (1 - Number(simTargetBf || 0) / 100) : nw.baseWeight;
                      targetW = tW;
                      const lossNeeded = nw.baseWeight - tW;
                      targetNote =
                        lossNeeded > 0
                          ? `还需减 ${bFmt(lossNeeded, 2)} kg`
                          : `已低于目标体重 ${bFmt(Math.abs(lossNeeded), 2)} kg`;
                      intake = nw.tdee - dailyDeficit;
                      intakeNote = `日缺口 −${bFmt(dailyDeficit, 0)} kcal`;
                      const weeks = lossNeeded > 0 && weeklyLossKg > 0 ? lossNeeded / weeklyLossKg : 0;
                      if (weeks > 0) {
                        etaText = etaOf(weeks);
                        etaNote = `约 ${bFmt(weeks, 0)} 周`;
                      } else {
                        etaText = '已达成';
                        etaNote = lossNeeded <= 0 ? '目标体脂率已经达到或低于当前' : '把减重速率调大一点才有周期';
                      }
                    }
                    const simCards = [
                      {
                        label: `计算基准（最新周日 ${nw.baseDate.replace(/-/g, '/')}）`,
                        value: `${bFmt(nw.baseWeight, 2)} kg`,
                        note: `含运动总消耗 ${bFmt(nw.tdee, 0)} kcal`,
                        blue: false,
                      },
                      { label: isBulkP ? '预计目标体重' : '预计目标体重', value: `${bFmt(targetW, 2)} kg`, note: targetNote, blue: true },
                      { label: '模拟每日摄入', value: `${bFmt(intake, 0)} kcal`, note: intakeNote, blue: true },
                      { label: '预计达标时间', value: etaText, note: etaNote, blue: false },
                    ];
                    return (
                      <div className="rounded-2xl  bg-white p-4">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setSimOpen((v) => !v)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSimOpen((v) => !v);
                            }
                          }}
                          className="flex cursor-pointer flex-wrap items-start justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <h3 className="text-sm font-semibold text-slate-900">
                              {isBulkP ? '增肌目标模拟器' : '目标模拟器'}（基于最新周日体重）
                            </h3>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {simOpen && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isBulkP) {
                                    setSimBulkGainKg(3);
                                    setSimBulkWeeklyRate(0.3);
                                  } else {
                                    setSimTargetBf(10);
                                    setSimWeeklyRate(0.9);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg  bg-[#F1F5F9] px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                复位滑块
                              </button>
                            )}
                            <ChevronRight
                              className={`h-4 w-4 text-slate-300 transition-transform ${simOpen ? 'rotate-90' : ''}`}
                            />
                          </div>
                        </div>

                        {simOpen && (
                          <>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          {isBulkP ? (
                            <>
                              <label className="rounded-xl  bg-slate-50 p-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] text-slate-500">本轮目标增重</span>
                                  <span className="text-xs font-bold tabular-nums text-slate-900">+{bFmt(simBulkGainKg, 1)} kg</span>
                                </div>
                                <input
                                  type="range"
                                  min="1"
                                  max="8"
                                  step="0.5"
                                  value={simBulkGainKg}
                                  onChange={(e) => setSimBulkGainKg(Number(e.target.value))}
                                  style={rangeStyle(simBulkGainKg, 1, 8)}
                                  className="rm-ios-range mt-2 w-full"
                                />
                                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-400">
                                  <span>1</span>
                                  <span>8 kg</span>
                                </div>
                              </label>
                              <label className="rounded-xl  bg-slate-50 p-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] text-slate-500">每周增肌速率</span>
                                  <span className="text-xs font-bold tabular-nums text-slate-900">{bFmt(simBulkWeeklyRate, 2)} %/周</span>
                                </div>
                                <input
                                  type="range"
                                  min="0.1"
                                  max="1"
                                  step="0.01"
                                  value={simBulkWeeklyRate}
                                  onChange={(e) => setSimBulkWeeklyRate(Number(e.target.value))}
                                  style={rangeStyle(simBulkWeeklyRate, 0.1, 1)}
                                  className="rm-ios-range mt-2 w-full"
                                />
                                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-400">
                                  <span>0.1</span>
                                  <span>1.0 %/周</span>
                                </div>
                              </label>
                            </>
                          ) : (
                            <>
                              <label className="rounded-xl  bg-slate-50 p-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] text-slate-500">目标体脂率</span>
                                  <span className="text-xs font-bold tabular-nums text-slate-900">{bFmt(simTargetBf, 1)} %</span>
                                </div>
                                <input
                                  type="range"
                                  min="7"
                                  max="22"
                                  step="0.5"
                                  value={simTargetBf}
                                  onChange={(e) => setSimTargetBf(Number(e.target.value))}
                                  style={rangeStyle(simTargetBf, 7, 22)}
                                  className="rm-ios-range mt-2 w-full"
                                />
                                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-400">
                                  <span>7%</span>
                                  <span>22%</span>
                                </div>
                              </label>
                              <label className="rounded-xl  bg-slate-50 p-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] text-slate-500">每周减重速率</span>
                                  <span className="text-xs font-bold tabular-nums text-slate-900">{bFmt(simWeeklyRate, 2)} %/周</span>
                                </div>
                                <input
                                  type="range"
                                  min="0.4"
                                  max="1.9"
                                  step="0.01"
                                  value={simWeeklyRate}
                                  onChange={(e) => setSimWeeklyRate(Number(e.target.value))}
                                  style={rangeStyle(simWeeklyRate, 0.4, 1.9)}
                                  className="rm-ios-range mt-2 w-full"
                                />
                                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-400">
                                  <span>0.4</span>
                                  <span>1.9 %/周</span>
                                </div>
                              </label>
                            </>
                          )}
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-3 tabular-nums">
                          {simCards.map((it) => (
                            <div key={it.label} className="rounded-xl  bg-slate-50 p-3">
                              <div className="text-[11px] text-slate-500">{it.label}</div>
                              <div className={`mt-0.5 text-base font-bold ${it.blue ? 'text-blue-700' : 'text-slate-900'}`}>{it.value}</div>
                              <div className="mt-1 text-[10px] leading-relaxed text-slate-400">{it.note}</div>
                            </div>
                          ))}
                        </div>
                        <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
                          模拟器只做推演：不会改动上面的每周比例，也不会覆盖「摄入 → 改目标」里的手填目标。
                        </p>
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>
                </div>
              )}

              {bodySub === 'records' && (
                <div className="space-y-2">
                  {/* 数据录入移到卡片外面，卡内头部只留统计与导出 */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setBodySub('overview');
                        window.scrollTo({ top: 0 });
                      }}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                    >
                      <ChevronRight className="h-3.5 w-3.5 rotate-180" />
                      概览
                    </button>
                    <button
                      type="button"
                      onClick={() => setBodyRecDraft(newBodyDraft(localDateKey()))}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      数据录入
                    </button>
                    </div>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      共 {bodyRecords.length} 条
                      {bodyRecView.length !== bodyRecords.length ? ` · 筛出 ${bodyRecView.length} 条` : ''}
                    </span>
                  </div>
                <div className="rounded-2xl  bg-white p-3">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 tabular-nums">已记录 {bodyData.summary?.trackDays ?? 0} 天</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportBodyCsv}
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg  bg-[#F1F5F9] px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50"
                      >
                        <Download className="h-3 w-3" />
                        身体 CSV
                      </button>
                      <button
                        type="button"
                        onClick={handleExportIntakeCsv}
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg  bg-[#F1F5F9] px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50"
                      >
                        <Download className="h-3 w-3" />
                        摄入 CSV
                      </button>
                    </div>
                  </div>

                  <div className="mb-2 space-y-1.5">
                    <div className="relative flex flex-wrap items-center gap-1.5">
                      <div className="relative inline-flex">
                      <button
                        type="button"
                        onClick={() => setBodyRecWeekOpen(!bodyRecWeekOpen)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${
                          bodyRecWeekOpen ? 'bg-slate-900 text-white' : ' bg-[#F1F5F9] text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        周次
                        <span
                          className={`tabular-nums ${
                            bodyRecWeekOpen
                              ? 'text-white'
                              : bodyRecWeek === 'all'
                                ? 'font-semibold text-slate-800'
                                : 'font-semibold text-blue-600'
                          }`}
                        >
                          {bodyRecWeek === 'all' ? '全部' : `W${bodyRecWeek}`}
                        </span>
                        <ChevronRight
                          className={`h-3 w-3 rotate-90 transition ${bodyRecWeekOpen ? 'text-white' : 'text-slate-400'}`}
                        />
                      </button>
                      {bodyRecWeekOpen && (
                        <div className="absolute left-0 top-full z-30 mt-1 w-24 rounded-xl  bg-[#F1F5F9] p-1 shadow-xl">
                          {(['all', ...bodyWeekNums] as (number | 'all')[]).map((w) => (
                            <button
                              key={String(w)}
                              type="button"
                              onClick={() => {
                                setBodyRecWeek(w);
                                setBodyRecWeekOpen(false);
                              }}
                              className={`flex w-full items-center rounded-lg px-2 py-1 text-[11px] font-medium tabular-nums transition ${
                                bodyRecWeek === w ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'
                              }`}
                            >
                              {w === 'all' ? '全部' : `W${w}`}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="mx-0.5 h-3.5 w-px bg-slate-200" />
                    <button
                      type="button"
                      onClick={() => setBodyRecSort(bodyRecSort === 'desc' ? 'asc' : 'desc')}
                      className="inline-flex items-center gap-1 rounded-lg  bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50"
                    >
                      <ArrowUpDown className="h-3 w-3" />
                      {bodyRecSort === 'desc' ? '最新在前' : '最早在前'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBodyRecOnlyMeasured(!bodyRecOnlyMeasured)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${
                        bodyRecOnlyMeasured ? 'bg-indigo-600 text-white' : ' bg-[#F1F5F9] text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Ruler className="h-3 w-3" />
                      只看有测量
                    </button>
                    <button
                      type="button"
                      onClick={() => setBodyRecOnlyMissing(!bodyRecOnlyMissing)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${
                        bodyRecOnlyMissing ? 'bg-amber-500 text-white' : ' bg-[#F1F5F9] text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <AlertCircle className="h-3 w-3" />
                      只看未录摄入
                    </button>
                    </div>
                    {/* 显示列 + 两个视图预设单独一行，别和筛选挤在一起 */}
                    <div className="relative flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBodyRecColsOpen(!bodyRecColsOpen)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${
                        bodyRecColsOpen ? 'bg-slate-900 text-white' : ' bg-[#F1F5F9] text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Columns3 className="h-3 w-3" />
                      显示列
                    </button>
                    <span className="mx-0.5 h-3.5 w-px bg-slate-200" />
                    <button
                      type="button"
                      onClick={() => applyBodyRecPreset('compact')}
                      className="inline-flex items-center gap-1 rounded-lg  bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50"
                    >
                      精简视图
                    </button>
                    <button
                      type="button"
                      onClick={() => applyBodyRecPreset('detail')}
                      className="inline-flex items-center gap-1 rounded-lg  bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50"
                    >
                      详细视图
                    </button>
                    {bodyRecColsOpen && (
                      <div className="absolute left-0 top-full z-30 mt-1 w-56 rounded-xl  bg-[#F1F5F9] p-2.5 shadow-xl">
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-700">显示列</span>
                          <button type="button" onClick={() => setBodyRecColsOpen(false)} className="rounded p-0.5 text-slate-400 hover:bg-slate-100">
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                        {([
                          { key: 'weekday', label: '星期' },
                          { key: 'weekNo', label: '周序' },
                          { key: 'waist', label: '腰围' },
                          { key: 'skinfold', label: '皮褶' },
                          { key: 'bf', label: '体脂率' },
                          { key: 'thigh', label: '大腿' },
                          { key: 'lean', label: '去脂体重' },
                          { key: 'intake', label: '摄入' },
                          { key: 'deficit', label: '缺口/盈余' },
                          { key: 'del', label: '行内删除' },
                        ] as const).map((c) => (
                          <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                            <input
                              type="checkbox"
                              checked={bodyRecCols[c.key]}
                              onChange={(e) => changeBodyRecCols({ ...bodyRecCols, [c.key]: e.target.checked })}
                              className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600"
                            />
                            {c.label}
                          </label>
                        ))}
                        <p className="mt-1  pt-1 text-[10px] leading-relaxed text-slate-400">
                          列开多了表格会横向滚动，默认只留最常用的几列
                        </p>
                      </div>
                    )}
                    </div>
                  </div>

                  {/* 不再限制行数：整表随页面滚动，只保留横向滚动（列多时）与日期列黏左 */}
                  <div className="overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                    <table className="w-full border-collapse text-left text-xs tabular-nums">
                      <thead>
                        <tr className="font-semibold text-slate-600">
                          <th className="sticky left-0 z-20 w-[86px] min-w-[86px] whitespace-nowrap bg-slate-50 px-1.5 py-2.5 shadow-[inset_-1px_0_0_0_#E2E8F0]">日期</th>
                          {bodyRecCols.weekday && <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5">星期</th>}
                          {bodyRecCols.weekNo && <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-center">周序</th>}
                          <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-right">
                            体重
                            <br />
                            <span className="font-normal text-slate-400">(kg)</span>
                          </th>
                          <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-right">
                            较上次
                            <br />
                            <span className="font-normal text-slate-400">(kg)</span>
                          </th>
                          {bodyRecCols.waist && (
                            <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-right">
                              腰围
                              <br />
                              <span className="font-normal text-slate-400">(cm)</span>
                            </th>
                          )}
                          {bodyRecCols.skinfold && (
                            <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-right">
                              皮褶
                              <br />
                              <span className="font-normal text-slate-400">(mm)</span>
                            </th>
                          )}
                          {bodyRecCols.bf && (
                            <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-right">
                              体脂率
                              <br />
                              <span className="font-normal text-slate-400">(%)</span>
                            </th>
                          )}
                          {bodyRecCols.thigh && (
                            <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-right">
                              大腿
                              <br />
                              <span className="font-normal text-slate-400">(cm)</span>
                            </th>
                          )}
                          {bodyRecCols.lean && (
                            <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-right">
                              去脂
                              <br />
                              <span className="font-normal text-slate-400">(kg)</span>
                            </th>
                          )}
                          {bodyRecCols.intake && (
                            <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-right">
                              摄入
                              <br />
                              <span className="font-normal text-slate-400">(kcal)</span>
                            </th>
                          )}
                          {bodyRecCols.deficit && (
                            <th className=" whitespace-nowrap bg-slate-50 px-2 py-2.5 text-right">
                              缺口/盈余
                              <br />
                              <span className="font-normal text-slate-400">(kcal)</span>
                            </th>
                          )}
                          {bodyRecCols.del && <th className=" w-8 bg-slate-50 px-1 py-2.5" />}
                        </tr>
                      </thead>
                      <tbody className="">
                        {bodyRecView.length === 0 && (
                          <tr>
                            <td
                              colSpan={
                                3 +
                                [
                                  bodyRecCols.weekday,
                                  bodyRecCols.weekNo,
                                  bodyRecCols.waist,
                                  bodyRecCols.skinfold,
                                  bodyRecCols.bf,
                                  bodyRecCols.thigh,
                                  bodyRecCols.lean,
                                  bodyRecCols.intake,
                                  bodyRecCols.deficit,
                                  bodyRecCols.del,
                                ].filter(Boolean).length
                              }
                              className="py-10 text-center text-slate-400"
                            >
                              {bodyRecords.length === 0 ? '无记录，点「数据录入」开始' : '当前筛选条件下没有记录'}
                            </td>
                          </tr>
                        )}
                        {bodyRecView.map((r) => (
                          <tr
                            key={r.date}
                            onClick={() => {
                              const src = bodyRecords.find((x) => x.date === r.date);
                              setBodyRecDraft(src ? bodyDraftFromRecord(src) : newBodyDraft(r.date));
                            }}
                            className={`group cursor-pointer transition-colors ${r.isSunday ? 'bg-blue-50 hover:bg-blue-100/70' : 'hover:bg-slate-50'}`}
                          >
                            <td
                              className={`sticky left-0 z-10 w-[86px] min-w-[86px] whitespace-nowrap px-1.5 py-2 font-medium text-slate-900 shadow-[inset_-1px_0_0_0_#E2E8F0] ${
                                r.isSunday ? 'bg-blue-50 group-hover:bg-blue-100/70' : 'bg-white group-hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[11px]">{r.date}</span>
                                {r.phaseMarker === 'cut_start' && (
                                  <span className="rounded  bg-blue-100 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-blue-700">减脂开始</span>
                                )}
                                {r.phaseMarker === 'bulk_start' && (
                                  <span className="rounded  bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-amber-700">增肌开始</span>
                                )}
                                {r.phaseMarker === 'cheat' && (
                                  <span className="rounded  bg-rose-100 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-rose-700">放纵餐</span>
                                )}
                              </div>
                              {r.note && (
                                <div className="mt-0.5 block w-full truncate rounded  bg-indigo-50 px-1.5 py-0.5 text-[10px] font-normal text-indigo-700">
                                  {r.note}
                                </div>
                              )}
                            </td>
                            {bodyRecCols.weekday && (
                              <td className={`whitespace-nowrap px-2 py-2 ${r.isSunday ? 'font-semibold text-blue-700' : 'text-slate-500'}`}>{r.weekday}</td>
                            )}
                            {bodyRecCols.weekNo && <td className="whitespace-nowrap px-2 py-2 text-center text-slate-500">W{r.weekNum}</td>}
                            <td className="whitespace-nowrap px-2 py-2 text-right font-semibold text-slate-900">{bFmt(r.weight, 2)}</td>
                            <td
                              className={`whitespace-nowrap px-2 py-2 text-right ${
                                r.deltaPrevKg === null ? 'text-slate-400' : r.deltaPrevKg <= 0 ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              {bFmtSigned(r.deltaPrevKg, 2)}
                            </td>
                            {bodyRecCols.waist && <td className="whitespace-nowrap px-2 py-2 text-right text-slate-700">{r.waist !== null ? bFmt(r.waist, 1) : '—'}</td>}
                            {bodyRecCols.skinfold && <td className="whitespace-nowrap px-2 py-2 text-right text-slate-700">{r.skinfold !== null ? bFmt(r.skinfold, 0) : '—'}</td>}
                            {bodyRecCols.bf && (
                              <td className="whitespace-nowrap px-2 py-2 text-right font-medium text-indigo-700">
                                {r.bodyFat !== null ? `${bFmt(r.bodyFat, 1)}${r.bfIsManual ? '*' : ''}` : '—'}
                              </td>
                            )}
                            {bodyRecCols.thigh && <td className="whitespace-nowrap px-2 py-2 text-right text-slate-700">{r.thigh !== null ? bFmt(r.thigh, 1) : '—'}</td>}
                            {bodyRecCols.lean && <td className="whitespace-nowrap px-2 py-2 text-right text-slate-700">{r.leanMass !== null ? bFmt(r.leanMass, 2) : '—'}</td>}
                            {bodyRecCols.intake && (
                              <td className="whitespace-nowrap px-2 py-2 text-right text-slate-800">
                                {r.intake !== null ? (
                                  bFmt(r.intake, 0)
                                ) : (
                                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-normal text-amber-600">未录</span>
                                )}
                              </td>
                            )}
                            {bodyRecCols.deficit && (
                              <td
                                className={`whitespace-nowrap px-2 py-2 text-right font-semibold ${
                                  r.deficit === null ? 'text-slate-400' : r.deficit <= 0 ? 'text-emerald-600' : 'text-rose-600'
                                }`}
                              >
                                {r.deficit !== null ? bFmtSigned(r.deficit, 0) : '—'}
                              </td>
                            )}
                            {bodyRecCols.del && (
                              <td className="px-1 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeBodyRecord(r.date);
                                  }}
                                  className="rounded p-1 text-slate-300 transition hover:bg-slate-100 hover:text-rose-500"
                                  aria-label={`删除 ${r.date}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                </div>
              )}
            </div>
          )}

          {/* ---------------- 身体记录录入整页 ---------------- */}
          {bodyRecDraft && (
            <div className="rm-full-overlay fixed inset-0 z-[60] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
              <div className="flex shrink-0 items-center gap-1.5  bg-white px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
                <button
                  type="button"
                  onClick={() => setBodyRecDraft(null)}
                  className="inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
                  aria-label="返回"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#0F172A]">身体数据录入</div>
                  <p className="mt-0.5 text-[10px] text-[#64748B]">三点皮褶填全自动求和；自定义体脂会覆盖查表值</p>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto bg-white px-4 pb-6 pt-3">

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-700">日期</span>
                    <input
                      type="date"
                      value={bodyRecDraft.date}
                      onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, date: e.target.value })}
                      className="w-full rounded-lg  px-2 py-1.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-700">体重 (kg) *</span>
                    <input
                      type="number"
                      step="0.01"
                      value={bodyRecDraft.weight}
                      onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, weight: e.target.value })}
                      placeholder="58.6"
                      className="w-full rounded-lg  px-2 py-1.5 text-xs tabular-nums"
                    />
                  </label>
                  <div className="col-span-2 -mt-0.5 flex items-center gap-1">
                    {[-0.1, -0.05, 0.05, 0.1].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          const cur = Number(bodyRecDraft.weight);
                          const base = isNaN(cur) || bodyRecDraft.weight === '' ? 0 : cur;
                          setBodyRecDraft({ ...bodyRecDraft, weight: String(Math.round((base + d) * 100) / 100) });
                        }}
                        className="flex-1 rounded bg-slate-100 py-0.5 text-[10px] font-medium tabular-nums text-slate-700 transition hover:bg-slate-200"
                      >
                        {d > 0 ? `+${d}` : d}
                      </button>
                    ))}
                  </div>
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-700">热量摄入 (kcal)</span>
                    <input
                      type="number"
                      step="1"
                      value={bodyRecDraft.intake}
                      onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, intake: e.target.value })}
                      placeholder="1350"
                      className="w-full rounded-lg  px-2 py-1.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-700">运动消耗 (kcal)</span>
                    <input
                      type="number"
                      step="1"
                      value={bodyRecDraft.exercise}
                      onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, exercise: e.target.value })}
                      placeholder={bodyParams.includeDefaultExercise ? `默认 ${bodyParams.exerciseKcal}` : '默认 0'}
                      className="w-full rounded-lg  px-2 py-1.5 text-xs tabular-nums"
                    />
                  </label>
                </div>

                <div className="mt-2 space-y-1 rounded-lg  bg-slate-50 p-2">
                  <div className="text-[11px] font-medium text-slate-700">三点皮褶（mm，自动求和）</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      placeholder="胸"
                      value={bodyRecDraft.sfChest}
                      onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, sfChest: e.target.value })}
                      className="rounded-md  bg-[#F1F5F9] px-1.5 py-1 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      step="0.5"
                      placeholder="腹"
                      value={bodyRecDraft.sfAbdomen}
                      onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, sfAbdomen: e.target.value })}
                      className="rounded-md  bg-[#F1F5F9] px-1.5 py-1 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      step="0.5"
                      placeholder="腿"
                      value={bodyRecDraft.sfThigh}
                      onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, sfThigh: e.target.value })}
                      className="rounded-md  bg-[#F1F5F9] px-1.5 py-1 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      step="1"
                      placeholder="总和"
                      value={bodyRecDraft.skinfold}
                      onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, skinfold: e.target.value })}
                      className="rounded-md  bg-indigo-50 px-1.5 py-1 text-xs font-semibold tabular-nums text-indigo-800"
                    />
                  </div>
                  {(() => {
                    const three = [bodyRecDraft.sfChest, bodyRecDraft.sfAbdomen, bodyRecDraft.sfThigh];
                    const full = three.every((v) => String(v).trim() !== '');
                    const sum = full ? Number(bodyRecDraft.sfChest) + Number(bodyRecDraft.sfAbdomen) + Number(bodyRecDraft.sfThigh) : null;
                    const look = bodyLookupSkinfold(sum);
                    return (
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 tabular-nums">
                        <span>
                          三项合计 <b className="text-slate-800">{sum !== null ? sum : '—'}</b> mm
                        </span>
                        <span>
                          换算体脂 <b className="text-indigo-700">{look ? `${look.bf.toFixed(1)}%` : '—'}</b>
                        </span>
                        <span className="rounded-full bg-slate-100 px-1.5 py-0.5">{look ? look.source : '超出 20–80 范围'}</span>
                      </div>
                    );
                  })()}
                </div>

                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {([
                    { key: 'customBf', label: '自定义体脂%', ph: '覆盖皮褶' },
                    { key: 'waist', label: '腰围 cm', ph: '选填' },
                    { key: 'chest', label: '胸围 cm', ph: '选填' },
                    { key: 'arm', label: '手臂 cm', ph: '选填' },
                    { key: 'thigh', label: '大腿 cm', ph: '选填' },
                    { key: 'skinfold', label: '皮褶总和 mm', ph: '手填' },
                  ] as const).map((f) => (
                    <label key={f.key} className="block">
                      <span className="mb-0.5 block text-[10px] text-slate-600">{f.label}</span>
                      <input
                        type="number"
                        step="0.1"
                        placeholder={f.ph}
                        value={(bodyRecDraft as unknown as Record<string, string>)[f.key]}
                        onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, [f.key]: e.target.value } as BodyDraft)}
                        className="w-full rounded-lg  px-2 py-1.5 text-xs tabular-nums"
                      />
                    </label>
                  ))}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-slate-600">阶段标记</span>
                  {([
                    { v: '' as const, label: '无' },
                    { v: 'cut_start' as const, label: '减脂开始' },
                    { v: 'bulk_start' as const, label: '增肌开始' },
                    { v: 'cheat' as const, label: '放纵餐' },
                  ]).map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      onClick={() => setBodyRecDraft({ ...bodyRecDraft, phaseMarker: o.v })}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                        bodyRecDraft.phaseMarker === o.v
                          ? o.v === 'cut_start'
                            ? 'bg-blue-600 text-white'
                            : o.v === 'bulk_start'
                              ? 'bg-amber-500 text-white'
                              : o.v === 'cheat'
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-800 text-white'
                          : ' bg-[#F1F5F9] text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>

                <label className="mt-2 block">
                  <span className="mb-0.5 block text-[10px] text-slate-600">备注</span>
                  <input
                    type="text"
                    value={bodyRecDraft.note}
                    onChange={(e) => setBodyRecDraft({ ...bodyRecDraft, note: e.target.value })}
                    placeholder="选填，例如 聚餐 / 有氧 40 分钟"
                    className="w-full rounded-lg  px-2 py-1.5 text-xs"
                  />
                </label>

                <div className="sticky bottom-0 -mx-4 mt-4 flex items-center gap-2 bg-white px-4 py-3 shadow-[0_-8px_16px_-14px_rgba(15,23,42,0.4)]">
                  <button type="button" onClick={saveBodyRecord} className="flex-1 rounded-lg bg-blue-600 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700">
                    保存
                  </button>
                  {bodyRecords.some((x) => x.date === bodyRecDraft.date) && (
                    <button
                      type="button"
                      onClick={() => {
                        removeBodyRecord(bodyRecDraft.date);
                        setBodyRecDraft(null);
                      }}
                      className="rounded-lg bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100"
                    >
                      删除这条
                    </button>
                  )}
                  <button type="button" onClick={() => setBodyRecDraft(null)} className="rounded-lg bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200">
                    取消
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- 身体参数整页（从「身体 → 规划」进入，同「我的」那种子页：左右滑动 / 左边缘滑返回） ---------------- */}
          {bodyParamDraft && bodyParamPage && (
            <div className="rm-full-overlay fixed inset-0 z-[60] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
              <div className="flex shrink-0 items-center gap-1.5  bg-white px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
                <button
                  type="button"
                  onClick={() => {
                    setBodyParamPage(false);
                    setBodyParamDraft(null);
                  }}
                  className="inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
                  aria-label="返回概览"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#0F172A]">身体参数</div>
                  <p className="mt-0.5 text-[10px] text-[#64748B]">改完实时重算全站 BMR、TDEE 与建议摄入区间，不影响每日目标</p>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden bg-white px-4 pb-2 pt-3" data-param-noscroll="1">
                <div className="mb-2 rounded-xl  bg-slate-50 p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-700">训练周期</span>
                    <div className="inline-flex gap-1 rounded-lg bg-white p-0.5">
                      {([
                        { v: 'cut' as const, label: '减脂期', on: 'bg-blue-600 text-white' },
                        { v: 'bulk' as const, label: '增肌期', on: 'bg-[#28255a] text-white' },
                      ]).map((o) => (
                        <button
                          key={o.v}
                          type="button"
                          onClick={() => setBodyParamDraft({ ...bodyParamDraft, mode: o.v })}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            bodyParamDraft.mode === o.v ? o.on : 'text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
                    保存后全站 BMR、TDEE、建议摄入与本周规划立刻按新周期重算 · {bodyParamDraft.mode === 'bulk' ? '建议摄入 = TDEE + 增重盈余' : '建议摄入 = TDEE − 减脂缺口'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {([
                    { key: 'height', label: '身高 (m)', step: '0.01' },
                    { key: 'age', label: '年龄 (岁)', step: '1' },
                    { key: 'activityFactor', label: '活动系数', step: '0.05' },
                    { key: 'exerciseKcal', label: '默认运动 (kcal/日)', step: '10' },
                    { key: 'targetBf', label: '目标体脂率 (%)', step: '0.5' },
                    { key: 'kcalPerKgFat', label: '每kg脂肪 (kcal)', step: '100' },
                    ...(bodyParamDraft.mode === 'bulk'
                      ? ([
                          { key: 'weeklyGainMinPct', label: '周增重下限 (%)', step: '0.05' },
                          { key: 'weeklyGainMaxPct', label: '周增重上限 (%)', step: '0.05' },
                          { key: 'bulkCapMinKg', label: '每月增重上限下限 (kg)', step: '0.1' },
                          { key: 'bulkCapMaxKg', label: '每月增重上限上限 (kg)', step: '0.1' },
                        ] as const)
                      : ([
                          { key: 'weeklyLossMinPct', label: '周降幅下限 (%)', step: '0.1' },
                          { key: 'weeklyLossMaxPct', label: '周降幅上限 (%)', step: '0.1' },
                        ] as const)),
                  ] as const).map((f) => (
                    <label key={f.key} className="block">
                      <span className="mb-1 block text-[11px] text-slate-600">{f.label}</span>
                      <input
                        type="number"
                        step={f.step}
                        value={String(bodyParamDraft[f.key as keyof BodyParams])}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setBodyParamDraft({ ...bodyParamDraft, [f.key]: isNaN(v) ? 0 : v } as BodyParams);
                        }}
                        className="w-full rounded-lg  bg-[#F1F5F9] px-3 py-1.5 text-sm tabular-nums"
                      />
                    </label>
                  ))}
                </div>
                <div className="mt-2 rounded-xl  bg-slate-50 p-2.5">
                  <div className="text-[11px] font-medium text-slate-700">活动系数（1.2 久坐 / 1.375 轻活动 / 1.55 中等 / 1.725 高）</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[
                      { v: 1.2, label: '1.2' },
                      { v: 1.375, label: '1.375' },
                      { v: 1.55, label: '1.55' },
                      { v: 1.725, label: '1.725' },
                    ].map((o) => (
                      <button
                        key={o.v}
                        type="button"
                        onClick={() => setBodyParamDraft({ ...bodyParamDraft, activityFactor: o.v })}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          Math.abs(bodyParamDraft.activityFactor - o.v) < 0.001 ? 'bg-blue-600 text-white' : ' bg-[#F1F5F9] text-slate-600'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      checked={bodyParamDraft.includeDefaultExercise}
                      onChange={(e) => setBodyParamDraft({ ...bodyParamDraft, includeDefaultExercise: e.target.checked })}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600"
                    />
                    当日未填运动消耗时，自动计入默认运动消耗（{bodyParamDraft.exerciseKcal} kcal/日）
                  </label>
                </div>
                {(() => {
                  const p = bodyParamDraft;
                  const curW = bodyData.summary?.curWeight ?? null;
                  const curLean = bodyData.summary?.curLean ?? null;
                  if (curW === null) {
                    return (
                      <div className="mt-2 rounded-xl  bg-slate-50 p-2.5 text-[11px] text-slate-400">
                        先记一条带体重的数据，这里才会实时预览换算结果
                      </div>
                    );
                  }
                  const bmr = bodyCalcBMR(curW, p.height, p.age);
                  const baseTdee = bmr * p.activityFactor;
                  const ex = p.includeDefaultExercise ? p.exerciseKcal : 0;
                  const tdee = baseTdee + ex;
                  const targetW = curLean !== null && p.targetBf < 100 ? curLean / (1 - p.targetBf / 100) : null;
                  const isBulkDraft = p.mode === 'bulk';
                  const kgMin = isBulkDraft
                    ? Math.min((curW * p.weeklyGainMinPct) / 100, Math.max(0.02, p.bulkCapMinKg / 4.33))
                    : (curW * p.weeklyLossMinPct) / 100;
                  const kgMax = isBulkDraft
                    ? Math.min((curW * p.weeklyGainMaxPct) / 100, Math.max(0.02, p.bulkCapMaxKg / 4.33))
                    : (curW * p.weeklyLossMaxPct) / 100;
                  const defMin = (kgMin * p.kcalPerKgFat) / 7;
                  const defMax = (kgMax * p.kcalPerKgFat) / 7;
                  const intakeLo = isBulkDraft ? tdee + defMin : tdee - defMax;
                  const intakeHi = isBulkDraft ? tdee + defMax : tdee - defMin;
                  return (
                    <div className="mt-2 rounded-xl  bg-slate-50 p-2.5">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-700">
                          实时换算预览 · {isBulkDraft ? '增肌期' : '减脂期'}
                        </span>
                        <span className="text-[10px] text-slate-400">按当前体重 {bFmt(curW, 2)} kg</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
                        <div className="rounded-lg bg-white px-2 py-1.5">
                          <span className="text-slate-500">BMR</span>
                          <b className="ml-1 text-slate-900">{bFmt(bmr, 0)}</b>
                          <span className="text-slate-400"> kcal</span>
                        </div>
                        <div className="rounded-lg bg-white px-2 py-1.5">
                          <span className="text-slate-500">TDEE</span>
                          <b className="ml-1 text-slate-900">{bFmt(tdee, 0)}</b>
                          <span className="text-slate-400"> kcal</span>
                        </div>
                        <div className="rounded-lg bg-white px-2 py-1.5">
                          <span className="text-slate-500">建议摄入</span>
                          <b className="ml-1 text-blue-700">
                            {bFmt(intakeLo, 0)}~{bFmt(intakeHi, 0)}
                          </b>
                          <span className="text-slate-400"> kcal</span>
                        </div>
                        <div className="rounded-lg bg-white px-2 py-1.5">
                          <span className="text-slate-500">目标体重</span>
                          <b className="ml-1 text-slate-900">{targetW !== null ? bFmt(targetW, 1) : '—'}</b>
                          <span className="text-slate-400"> kg</span>
                        </div>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-400">
                        {isBulkDraft ? '日盈余' : '日缺口'} {bFmt(defMin, 0)}~{bFmt(defMax, 0)} kcal ·{' '}
                        {isBulkDraft ? `周增 ${bFmt(kgMin, 2)}~${bFmt(kgMax, 2)} kg` : `周减 ${bFmt(kgMin, 2)}~${bFmt(kgMax, 2)} kg`} · 只显示，不自动改每日目标
                      </div>
                    </div>
                  );
                })()}
              </div>
              <div className="flex shrink-0 items-center gap-2  bg-white px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))]">
                <button type="button" onClick={saveBodyParams} className="flex-1 rounded-lg bg-blue-600 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700">
                  保存参数
                </button>
                <button
                  type="button"
                  onClick={() => setBodyParamDraft({ ...BODY_DEFAULT_PARAMS })}
                  className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
                >
                  恢复默认
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBodyParamPage(false);
                    setBodyParamDraft(null);
                  }}
                  className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {/* ---------------- TAB: ME（我的） ---------------- */}
          {tab === 'me' && meSub === 'menu' && (
            <div className="space-y-3">
              {/* 设置页页头：不再显示「配方大师」品牌块，改成与新整页一致的返回条 */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => goBackRef.current()}
                  className="inline-flex shrink-0 items-center rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
                  aria-label="返回配方"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-[#0F172A]">设置</div>
                  <p className="mt-0.5 truncate text-[10px] text-[#64748B]">备份与恢复 · 云端同步</p>
                </div>
                {renderModePill('border-[#E2E8F0] bg-white text-[#0F172A]')}
              </div>

              {/* 启动默认页面：打开 App 先显示哪个页签（只存本机） */}
              <div className="rounded-2xl  bg-[#F8FAFC] p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-3.5 w-1 rounded-full bg-[#1D4ED8]" />
                  <h3 className="text-xs font-bold text-[#0F172A]">启动默认页面</h3>
                </div>
                <p className="text-[11px] text-[#475569]">打开 App 时先显示哪个页签，配方可指定默认进中餐还是烘焙。只记在本机，不参与云端同步。</p>
                <div className="grid grid-cols-3 gap-1">
                  {DEFAULT_TAB_OPTIONS.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        setDefaultTab(o.id);
                        try {
                          localStorage.setItem(DEFAULT_TAB_KEY, o.id);
                        } catch {
                          /* 忽略 */
                        }
                      }}
                      className={`rounded-lg  py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                        defaultTab === o.id
                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                          : 'border-[#E2E8F0] bg-white text-[#475569]'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 每日目标已并入「摄入 → 改目标」；身体参数搬到「身体 → 规划」，这里不再重复入口 */}
              <div className="rounded-2xl  bg-[#F8FAFC] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="h-3.5 w-1 rounded-full bg-[#1D4ED8]" />
                    <h3 className="text-xs font-bold text-[#0F172A]">数据备份与恢复</h3>
                  </div>

                </div>
                <p className="text-[11px] text-[#475569]">
                  含配方（中餐 {cnCustom.length} / 吐司 {toastCustom.length}）、官方配方改动（{Object.keys(cnPresetEdits).length + Object.keys(toastPresetEdits).length}）、素材营养（{Object.keys(cnOverrides).length + Object.keys(toastOverrides).length}）、食材（中餐 {cnLibCustom.length} / 烘焙 {toastLibCustom.length}）、成品（{dishes.length}）、摄入（{intakeLog.length} 笔）、身体记录（{bodyRecords.length} 天）与身体参数。
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleExportBackupFile}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    导出备份 JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    导入备份文件
                  </button>
                </div>
                <div className="mt-1 rounded-xl  bg-[#F8FAFC] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <CloudUpload className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      <span className="text-[11px] font-bold text-[#0F172A]">云端同步 · GitHub 私有仓库</span>
                    </div>
                    <span className="rounded-full bg-[#E2E8F0] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                      {!syncCfg.enabled
                        ? '未开启'
                        : syncState.kind === 'busy'
                        ? '同步中'
                        : syncState.kind === 'err'
                        ? '同步失败'
                        : syncState.kind === 'ok'
                        ? '已同步'
                        : '已开启'}
                    </span>
                  </div>
                  <p className="text-[10px] leading-relaxed text-[#475569]">
                    {syncState.text
                      ? `${syncState.text}${syncState.at ? ` · ${new Date(syncState.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}` : ''}`
                      : '配方、食材库、成品熟重、摄入记录都写进同一个备份文件，改动后约 2 秒自动上传（切后台也会补传一次）；换个手机装 App 后填同样配置，拉取一次就能恢复。Token 只存在本机，不会写进备份文件。'}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {[
                      `配方 ${cnCustom.length + toastCustom.length}`,
                      `食材 ${cnLibCustom.length + toastLibCustom.length}`,
                      `成品 ${dishes.length}`,
                      `摄入 ${intakeLog.length} 笔`,
                      bodySyncOn ? `身体 ${bodyRecords.length} 天` : '身体 未同步',
                    ].map((t) => (
                      <span
                        key={t}
                        className="rounded-md  bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#475569]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg  bg-[#F1F5F9]/70 px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={bodySyncOn}
                      onChange={(e) => setBodySyncOn(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                    />
                    <span className="text-[10px] leading-relaxed text-[#475569]">
                      <b className="text-[#0F172A]">身体数据一起同步</b>
                      <br />
                      {bodySyncOn
                        ? '体重、围度、皮褶与身体参数会写进云端文件；换设备拉取即可恢复。'
                        : '当前不上传身体数据，也不会被远端覆盖；本机记录照常保存。'}
                    </span>
                  </label>
                  {syncDiag && (
                    <p className="rounded-lg  bg-[#F1F5F9]/70 px-2 py-1.5 text-[10px] leading-relaxed text-[#2563EB]">
                      {syncDiag}
                    </p>
                  )}
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSyncDraft(syncCfg);
                        setSyncDiag('');
                        setSyncPanelOpen((v) => !v);
                      }}
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg  bg-[#F8FAFC] py-2 text-[10px] font-bold text-[#1D4ED8] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                      配置
                    </button>
                    <button
                      type="button"
                      onClick={() => void runDiag(syncCfg)}
                      title="按顺序检查令牌、仓库、分支与文件，把失败原因说清楚"
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg  bg-[#F1F5F9] py-2 text-[10px] font-bold text-[#1D4ED8] cursor-pointer"
                    >
                      <Search className="h-3 w-3" />
                      自检
                    </button>
                    <button
                      type="button"
                      onClick={() => void runPull(syncCfg)}
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg bg-[#1D4ED8] py-2 text-[10px] font-bold text-white cursor-pointer"
                    >
                      <CloudDownload className="h-3 w-3" />
                      拉取
                    </button>
                    <button
                      type="button"
                      onClick={() => void runPush(syncCfg)}
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg bg-[#2563EB] py-2 text-[10px] font-bold text-white cursor-pointer"
                    >
                      <CloudUpload className="h-3 w-3" />
                      上传
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!bodySyncOn}
                    onClick={() => {
                      if (!window.confirm('会把云端文件里的体重、围度、皮褶与身体参数整份搬到本机（同名日期直接覆盖）。本机还没上传过的改动会丢，确定？')) return;
                      void runPull(syncCfg, { forceBody: true });
                    }}
                    title="拉取时忽略时间戳比较，云端身体数据直接覆盖本机"
                    className={`inline-flex w-full items-center justify-center gap-1 rounded-lg  py-2 text-[10px] font-bold ${
                      bodySyncOn
                        ? 'border-[#94A3B8] bg-white text-[#1D4ED8] cursor-pointer'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] cursor-not-allowed'
                    }`}
                  >
                    <RefreshCw className="h-3 w-3" />
                    用云端身体数据覆盖本机
                  </button>
                  {syncPanelOpen && (
                    <div className="space-y-1.5 rounded-lg  bg-[#F8FAFC] p-2">
                      <p className="text-[10px] font-bold text-[#475569]">仓库（owner/repo）</p>
                      <input
                        type="text"
                        value={syncDraft.repo}
                        onChange={(e) => setSyncDraft({ ...syncDraft, repo: e.target.value })}
                        placeholder="kagamiQAQ/recipe-data"
                        className="w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[11px] focus:border-[#2563EB] focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <p className="text-[10px] font-bold text-[#475569]">文件路径</p>
                          <input
                            type="text"
                            value={syncDraft.path}
                            onChange={(e) => setSyncDraft({ ...syncDraft, path: e.target.value })}
                            placeholder="配方大师备份.json"
                            className="w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[11px] focus:border-[#2563EB] focus:outline-none"
                          />
                        </div>
                        <div>
                          <p className="text-[10px] font-bold text-[#475569]">分支</p>
                          <input
                            type="text"
                            value={syncDraft.branch}
                            onChange={(e) => setSyncDraft({ ...syncDraft, branch: e.target.value })}
                            placeholder="main"
                            className="w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[11px] focus:border-[#2563EB] focus:outline-none"
                          />
                        </div>
                      </div>
                      <p className="text-[10px] font-bold text-[#475569]">Token（私有仓库需 repo 权限）</p>
                      <div className="flex items-center gap-1.5">
                        <input
                          type={showToken ? 'text' : 'password'}
                          value={syncDraft.token}
                          onChange={(e) => setSyncDraft({ ...syncDraft, token: e.target.value })}
                          placeholder="ghp_..."
                          autoComplete="off"
                          className="min-w-0 flex-1 rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[11px] focus:border-[#2563EB] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowToken((v) => !v)}
                          title={showToken ? '隐藏令牌' : '显示令牌'}
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[10px] font-bold text-[#475569] cursor-pointer"
                        >
                          {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          {showToken ? '隐藏' : '显示'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const tok = syncDraft.token.trim();
                            if (!tok) {
                              setSyncState({ kind: 'err', text: '还没填令牌', at: Date.now() });
                              return;
                            }
                            const ok = await copyTextToClipboard(tok);
                            setSyncState({
                              kind: ok ? 'ok' : 'err',
                              text: ok ? `令牌已复制（${tok.length} 字符）` : '复制失败，请点「显示」后手动选中复制',
                              at: Date.now(),
                            });
                            if (ok) setShowToken(true);
                          }}
                          title="复制令牌"
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[10px] font-bold text-[#475569] cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          复制
                        </button>
                      </div>
                      <div className="flex items-center gap-3 pt-0.5 text-[10px] font-bold text-[#475569]">
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={syncDraft.enabled}
                            onChange={(e) => setSyncDraft({ ...syncDraft, enabled: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#1D4ED8]"
                          />
                          开启云端同步
                        </label>
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={syncDraft.autoPush}
                            onChange={(e) => setSyncDraft({ ...syncDraft, autoPush: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#1D4ED8]"
                          />
                          保存即上传
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={applySyncDraft}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#1D4ED8] py-2 text-[11px] font-bold text-white cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          保存配置
                        </button>
                        <button
                          type="button"
                          onClick={() => setSyncPanelOpen(false)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg  bg-[#F8FAFC] py-2 text-[11px] font-bold text-[#475569] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          取消
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                <div className="mt-1 rounded-xl  bg-[#F8FAFC] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Activity className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      <span className="text-[11px] font-bold text-[#0F172A]">身体数据同步 · 独立仓库</span>
                    </div>
                    <span className="rounded-full bg-[#E2E8F0] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                      {!bSyncCfg.enabled
                        ? '未开启'
                        : bSyncState.kind === 'busy'
                        ? '同步中'
                        : bSyncState.kind === 'err'
                        ? '同步失败'
                        : bSyncState.kind === 'ok'
                        ? '已同步'
                        : '已开启'}
                    </span>
                  </div>
                  <p className="text-[10px] leading-relaxed text-[#475569]">
                    体重、围度、皮褶与身体参数写进这个仓库的文件，和食谱备份各走各的；换设备填同样配置，拉取一次就能恢复。
                  </p>
                  <div className="flex items-center gap-3 text-[10px] font-bold text-[#475569]">
                    <label className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={bSyncCfg.enabled}
                        onChange={(e) => {
                          const next = { ...bSyncCfg, enabled: e.target.checked };
                          setBSyncCfg(next);
                          saveBodySyncCfg(next);
                          bSyncPulledOnceRef.current = false;
                          bSyncArmedRef.current = false;
                          if (e.target.checked && bSyncReady(next)) void runBodyPull(next);
                        }}
                        className="h-3.5 w-3.5 accent-[#1D4ED8]"
                      />
                      启用
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={bSyncCfg.autoPush}
                        onChange={(e) => {
                          const next = { ...bSyncCfg, autoPush: e.target.checked };
                          setBSyncCfg(next);
                          saveBodySyncCfg(next);
                        }}
                        className="h-3.5 w-3.5 accent-[#1D4ED8]"
                      />
                      保存即上传
                    </label>
                    <span className="ml-auto truncate text-[9px] font-semibold text-[#94A3B8]">
                      {bSyncCfg.repo ? `${bSyncCfg.repo}/${bSyncCfg.path}` : '还没填仓库'}
                    </span>
                  </div>
                  <p className="text-[10px] leading-relaxed text-[#475569]">
                    {bSyncState.text
                      ? `${bSyncState.text}${
                          bSyncState.at
                            ? ` · ${new Date(bSyncState.at).toLocaleTimeString('zh-CN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : ''
                        }`
                      : '默认文件 backup/body-data.json；Token 只存本机，不写进任何备份。'}
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setBSyncDraft(bSyncCfg);
                        setBSyncDiag('');
                        setBSyncPanelOpen((v) => !v);
                      }}
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg  bg-[#F8FAFC] py-2 text-[10px] font-bold text-[#1D4ED8] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                      配置
                    </button>
                    <button
                      type="button"
                      onClick={() => void runBodyDiag(bSyncCfg)}
                      title="检查令牌、仓库、分支与文件是否可读"
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg  bg-[#F1F5F9] py-2 text-[10px] font-bold text-[#1D4ED8] cursor-pointer"
                    >
                      <Search className="h-3 w-3" />
                      测试
                    </button>
                    <button
                      type="button"
                      onClick={() => void runBodyPush(bSyncCfg)}
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg bg-[#2563EB] py-2 text-[10px] font-bold text-white cursor-pointer"
                    >
                      <CloudUpload className="h-3 w-3" />
                      上传
                    </button>
                    <button
                      type="button"
                      onClick={() => void runBodyPull(bSyncCfg)}
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg bg-[#1D4ED8] py-2 text-[10px] font-bold text-white cursor-pointer"
                    >
                      <CloudDownload className="h-3 w-3" />
                      拉取
                    </button>
                  </div>
                  {bSyncDiag && (
                    <p className="rounded-lg  bg-[#F1F5F9]/70 px-2 py-1.5 text-[10px] leading-relaxed text-[#2563EB]">
                      {bSyncDiag}
                    </p>
                  )}
                  {bSyncAt > 0 && (
                    <p className="text-[9px] tabular-nums text-[#94A3B8]">
                      上次同步 {new Date(bSyncAt).toLocaleString('zh-CN')}
                      {bSyncSha ? ` · sha ${bSyncSha.slice(0, 8)}` : ''}
                    </p>
                  )}
                  {bSyncPanelOpen && (
                    <div className="space-y-1.5 rounded-lg  bg-[#F8FAFC] p-2">
                      <p className="text-[10px] font-bold text-[#475569]">仓库（owner/repo）</p>
                      <input
                        type="text"
                        value={bSyncDraft.repo}
                        onChange={(e) => setBSyncDraft({ ...bSyncDraft, repo: e.target.value })}
                        placeholder="kagamiQAQ/wonton-body-data"
                        className="w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[11px] focus:border-[#2563EB] focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <p className="text-[10px] font-bold text-[#475569]">文件路径</p>
                          <input
                            type="text"
                            value={bSyncDraft.path}
                            onChange={(e) => setBSyncDraft({ ...bSyncDraft, path: e.target.value })}
                            placeholder="backup/body-data.json"
                            className="w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[11px] focus:border-[#2563EB] focus:outline-none"
                          />
                        </div>
                        <div>
                          <p className="text-[10px] font-bold text-[#475569]">分支</p>
                          <input
                            type="text"
                            value={bSyncDraft.branch}
                            onChange={(e) => setBSyncDraft({ ...bSyncDraft, branch: e.target.value })}
                            placeholder="main"
                            className="w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[11px] focus:border-[#2563EB] focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-bold text-[#475569]">访问令牌 Token</p>
                        <button
                          type="button"
                          onClick={() => {
                            if (!syncCfg.token.trim()) {
                              setBSyncState({ kind: 'err', text: '上面食谱同步里还没有令牌，先去填一个', at: Date.now() });
                              return;
                            }
                            setBSyncDraft({ ...bSyncDraft, token: syncCfg.token, branch: bSyncDraft.branch || 'main' });
                            setBSyncState({ kind: 'ok', text: `已填入上面那份令牌（${syncCfg.token.trim().length} 字符）`, at: Date.now() });
                          }}
                          className="inline-flex items-center gap-0.5 rounded-md  bg-[#F1F5F9] px-1.5 py-0.5 text-[9px] font-bold text-[#1D4ED8] cursor-pointer"
                        >
                          <Copy className="h-2.5 w-2.5" />
                          沿用上面的令牌
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type={showBodyToken ? 'text' : 'password'}
                          value={bSyncDraft.token}
                          onChange={(e) => setBSyncDraft({ ...bSyncDraft, token: e.target.value })}
                          placeholder="github_pat_... / ghp_..."
                          autoComplete="off"
                          className="min-w-0 flex-1 rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[11px] focus:border-[#2563EB] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowBodyToken((v) => !v)}
                          title={showBodyToken ? '隐藏令牌' : '显示令牌'}
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-[10px] font-bold text-[#475569] cursor-pointer"
                        >
                          {showBodyToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          {showBodyToken ? '隐藏' : '显示'}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={applyBodySyncDraft}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#1D4ED8] py-2 text-[11px] font-bold text-white cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          保存配置
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBSyncDraft({ ...bSyncDraft, token: '', enabled: false });
                            setBSyncState({ kind: 'idle', text: '已清空令牌草稿，点「保存配置」才生效', at: Date.now() });
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-lg  bg-[#EFF5FF] py-2 text-[11px] font-bold text-[#1D4ED8] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          清除令牌
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportBackupFile}
                  className="hidden"
                />
              </div>
            </div>
          )}

          {/* ---------------- TAB: PANTRY（食材库，一级页签） ---------------- */}
          {tab === 'pantry' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#475569]">
                  食材库 · {pantrySub === 'dish' ? '成品熟重' : mode === 'cn' ? '中餐食材' : '烘焙原料'}
                </span>
                {renderModePill()}
              </div>
              {/* 子分类：中餐食材 / 烘焙原料 / 成品熟重 */}
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'cn' as const, label: '中餐食材' },
                  { id: 'toast' as const, label: '烘焙原料' },
                  { id: 'dish' as const, label: '成品熟重' },
                ]).map((c) => {
                  const on = pantrySub === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setPantrySub(c.id);
                        if (c.id !== 'dish') setMode(c.id);
                      }}
                      className={`flex items-center justify-center gap-1 rounded-xl  py-2 text-xs font-bold transition cursor-pointer active:scale-[0.98] ${
                        on ? 'border-[#0F172A] bg-[#0F172A] text-white' : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                      }`}
                    >
                      {c.label}
                      {c.id === 'dish' && dishes.length > 0 && (
                        <span className={`rounded-full px-1 text-[9px] font-bold ${on ? 'bg-white/25' : 'bg-[#E2E8F0] text-[#1D4ED8]'}`}>
                          {dishes.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-2 h-4 w-4 text-[#475569]" />
                <input
                  type="text"
                  value={pantrySearch}
                  onChange={(e) => setPantrySearch(e.target.value)}
                  placeholder={
                    pantrySub === 'dish'
                      ? `搜索 ${dishes.length} 份成品熟重...`
                      : pantrySub === 'toast'
                        ? `搜索 ${totalToastCount} 种烘焙原料...`
                        : `搜索 ${totalCnCount} 种中餐食材...`
                  }
                  className="w-full rounded-xl  bg-[#F8FAFC] py-1.5 pl-9 pr-3 text-sm focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              {pantrySub === 'dish' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setDishDraft(emptyDishDraft())}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl  border-[#2563EB] bg-[#DBEAFE] py-2 text-sm font-bold text-[#2563EB] active:scale-[0.99] transition-transform cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    手动添加成品
                  </button>
                  {(() => {
                    const q = pantrySearch.trim().toLowerCase();
                    const groups = ([
                      ['cn', '中餐'],
                      ['toast', '烘焙'],
                    ] as const).map(([k, label]) => ({
                      key: k,
                      label,
                      list: dishes
                        .filter((d) => d.kind === k && (!q || d.name.toLowerCase().includes(q)))
                        .slice()
                        .sort((a, b) => b.createdAt - a.createdAt),
                    }));
                    const hit = groups.reduce((n, g) => n + g.list.length, 0);
                    if (hit === 0) {
                      return (
                        <div className="rounded-xl  border-[#E2E8F0] bg-[#F1F5F9] px-3 py-7 text-center">
                          <p className="text-xs font-semibold text-[#475569]">{dishes.length === 0 ? '成品库还是空的' : '没搜到匹配的成品'}</p>
                          <p className="mt-1 text-[10px] text-[#94A3B8]">去配方页填好熟重后点「存成品」，或用上方「手动添加成品」手填每 100g 营养</p>
                        </div>
                      );
                    }
                    return groups.map((g) =>
                      g.list.length === 0 ? null : (
                        <div key={g.key} className="space-y-1.5">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-xs font-bold text-[#1D4ED8]">{g.label}</span>
                            <span className="text-[11px] text-[#475569]">{g.list.length} 项</span>
                          </div>
                          <div className="space-y-1.5">
                            {g.list.map((d) => (
                              <DishRow
                                key={d.id}
                                name={d.name}
                                kcal={d.kcal}
                                c={d.c}
                                p={d.p}
                                f={d.f}
                                cookedW={d.cookedW || 0}
                                onSelect={() => setDishGramsTarget({ dishId: d.id, g: lastIntakeG(`dish:${d.id}`), meal: pickMeal ?? undefined })}
                                onEdit={() => setDishDraft(dishDraftFrom(d))}
                              />
                            ))}
                          </div>
                        </div>
                      )
                    );
                  })()}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={openCreateIng}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl  border-[#2563EB] bg-[#DBEAFE] py-2 text-sm font-bold text-[#2563EB] active:scale-[0.99] transition-transform cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    {pantrySub === 'cn' ? '创建食材' : '创建原料'}
                  </button>

                  {(pantrySub === 'cn' ? CN_CAT_ORDER : TOAST_CAT_ORDER)
                    .map((cat) => {
                      const q = pantrySearch.trim().toLowerCase();
                      const list =
                        pantrySub === 'cn'
                          ? Object.values(CN_LIB).filter(
                              (i) =>
                                !CN_HIDDEN_KEYS.has(i.k_id) &&
                                i.cat === cat && (!q || i.n.toLowerCase().includes(q) || cat.includes(q))
                            )
                          : Object.values(TOAST_LIB).filter(
                              (i) => i.cat === cat && (!q || i.n.toLowerCase().includes(q) || cat.includes(q))
                            );
                      if (list.length === 0) return null;
                      return (
                        <div key={cat} className="space-y-1.5">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-xs font-bold text-[#1D4ED8]">{cat}</span>
                            <span className="text-[11px] text-[#475569]">{list.length} 项</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {list.map((ing) => (
                              <PantryTile
                                key={ing.k_id}
                                name={ing.n}
                                kcal={ingKcalPer100(ing)}
                                c={ing.c}
                                p={ing.p}
                                f={ing.f}
                                defaultG={ing.g}
                                isEdited={pantrySub === 'cn' ? Boolean(cnOverrides[ing.k_id]) : Boolean(toastOverrides[ing.k_id])}
                                onAdd={() =>
                                  setAddGramsTarget({
                                    key: ing.k_id,
                                    kind: pantrySub === 'cn' ? 'cn' : 'toast',
                                    stage: pantrySub === 'cn' ? normalizeStage((ing as CnIng).stage, ing as CnIng) : undefined,
                                    g: '',
                                  })
                                }
                                onLongEdit={() =>
                                  setEditIngTarget({
                                    key: ing.k_id,
                                    name: ing.n,
                                    c: fmt01(ing.c),
                                    p: fmt01(ing.p),
                                    f: fmt01(ing.f),
                                    na: pantrySub === 'cn' ? fmtInt((ing as CnIng).na) : '0',
                                    addedSugar: fmt01(getAddedSugarPer100(ing)),
                                    g: fmt01(ing.g),
                                    hasNa: pantrySub === 'cn',
                                    mode: pantrySub === 'cn' ? 'cn' : 'toast',
                                    cat: ing.cat,
                                    catBase: ing.cat,
                                    micro: (() => {
                                      const m = pickMicro(ing) as Record<string, number | undefined>;
                                      const outM: Record<string, string> = {};
                                      MICRO_KEYS.forEach((mk) => {
                                        const v = m[mk];
                                        if (typeof v === 'number' && isFinite(v)) outM[mk] = fmt01(v);
                                      });
                                      return outM;
                                    })(),
                                  })
                                }
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                </>
              )}
            </div>
          )}

          {/* ---------------- 配方页 二级：热量 ---------------- */}
          {tab === 'recipe' && recipeSub === 'kcal' && (
            <div className="space-y-3">
              {/* Calories Header + Editable Cooked/Baked Weight Input */}
              <div className="rounded-2xl bg-[#0F172A] p-4 text-[#F1F5F9] space-y-3" style={heroTexture}>
                <div className="inline-flex items-center gap-1 text-xs text-[#F1F5F9]/75">
                  <ModeIcon className="h-3.5 w-3.5" />
                  {mode === 'cn' ? '熟重热量与宏量营养' : '烘烤后热量与宏量营养'}
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-bold tracking-tight">{fmtInt(activeStats.per100Kcal)}</span>
                  <span className="text-sm text-[#F1F5F9]/80">kcal / 100g</span>
                </div>
              </div>

              {/* 营养成分表（每 100g，样式对标营养标签，底色与页面一致） */}
              <div>
                <h2 className="inline-flex items-center gap-1 px-1 pb-1.5 text-sm font-bold text-[#0F172A]">
                  <ModeIcon className="h-4 w-4 text-[#475569]" />
                  营养成分表（每 100g）
                </h2>
                <div
                  className="overflow-hidden rounded-xl  text-[#0F172A]"
                  style={{ backgroundColor: theme.cardBg }}
                >
                  <div
                    className="border-b px-3 py-1.5 text-xs font-bold"
                    style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8 }}
                  >
                    <span>项目</span>
                    <span className="text-right">每 100g</span>
                    <span className="whitespace-nowrap text-right">营养素参考值%</span>
                  </div>
                  {[
                    {
                      label: '能量',
                      val: `${fmtInt(activeStats.per100Kcal * 4.184)} 千焦`,
                      nrv: `${fmtInt((activeStats.per100Kcal * 4.184 * 100) / 8400)}%`,
                    },
                    {
                      label: '蛋白质',
                      val: `${fmt01(activeStats.per100Prot)} 克`,
                      nrv: `${fmtInt((activeStats.per100Prot * 100) / 60)}%`,
                    },
                    {
                      label: '脂肪',
                      val: `${fmt01(activeStats.per100Fat)} 克`,
                      nrv: `${fmtInt((activeStats.per100Fat * 100) / 60)}%`,
                    },
                    {
                      label: '碳水化合物',
                      val: `${fmt01(activeStats.per100Carb)} 克`,
                      nrv: `${fmtInt((activeStats.per100Carb * 100) / 300)}%`,
                    },
                    ...(mode === 'cn'
                      ? [
                          {
                            label: '钠',
                            val: `${fmtInt(cnStats.sodiumPer100Cooked)} 毫克`,
                            nrv: `${fmtInt((cnStats.sodiumPer100Cooked * 100) / 2000)}%`,
                          },
                        ]
                      : []),
                  ].map((row, idx, arr) => (
                    <div
                      key={row.label}
                      className={`px-3 py-1.5 text-xs tabular-nums ${idx < arr.length - 1 ? 'border-b' : ''}`}
                      style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8 }}
                    >
                      <span className="font-bold">{row.label}</span>
                      <span className="text-right font-semibold">{row.val}</span>
                      <span className="whitespace-nowrap text-right">{row.nrv}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 输入熟重 / 烤重：单层白卡（与配方页模块同为白底描边，不再套灰框） */}
              <div className="flex items-center gap-2 rounded-2xl  bg-white p-3">
                <div className="flex-1">
                  <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569]">
                    <ModeIcon className="h-3 w-3" />
                    {mode === 'cn' ? '输入熟重 (g)' : '输入烤重 (g)'}
                  </div>
                  <div className="text-[10px] text-[#475569]">
                    {mode === 'cn'
                      ? `生料 ${fmtInt(cnStats.rawW)}g · 留空按预估熟成 ${fmt01(cnStats.estYieldPct)}%（约 ${fmtInt(cnStats.estCookedW)}g）`
                      : `面团 ${fmtInt(toastStats.doughG)}g · 留空按 88% 计`}
                  </div>
                </div>
                <input
                  type="number"
                  value={mode === 'cn' ? (cnCookedW > 0 ? cnCookedW : '') : (toastBakedW > 0 ? toastBakedW : '')}
                  placeholder={mode === 'cn' ? fmtInt(cnStats.estCookedW) : fmtInt(toastStats.doughG * 0.88)}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    if (mode === 'cn') setCnCookedW(val);
                    else setToastBakedW(val);
                  }}
                  className="w-28 rounded-lg  bg-[#F1F5F9] px-3 py-1.5 text-right text-base font-bold text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              {/* RESTORED: 深度测算仪表盘 (含糖/咸度/钠并入成分占比区间表) */}
              {mode === 'cn' && (() => {
                const naLevel = cnStats.sodiumPer100Cooked < 300 ? '偏低' : cnStats.sodiumPer100Cooked <= 600 ? '适中' : '偏高';

                const ranges = [
                  { name: '脂肪供能比', val: cnStats.fatPct, min: 15, max: 30, scaleMax: 60, unit: '%', color: '#FF9F0A', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '蛋白供能比', val: cnStats.protPct, min: 25, max: 55, scaleMax: 80, unit: '%', color: '#F5D022', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '碳水供能比', val: cnStats.carbPct, min: 15, max: 50, scaleMax: 80, unit: '%', color: '#A855F7', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '咸度 (盐/主料)', val: cnStats.saltPctOnMain, min: 0.8, max: 1.5, scaleMax: 3.0, unit: '%', color: '#8A6FB0', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '含糖 (糖/主料)', val: cnStats.sugarPctOnMain, min: 0, max: 4, scaleMax: 6.0, unit: '%', color: '#2563EB', hiColor: '#DC2626', hiLabel: '偏高' },
                ];

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between px-1 pt-1">
                      <h2 className="inline-flex items-center gap-1 text-sm font-bold text-[#0F172A]">
                        <ModeIcon className="h-4 w-4 text-[#475569]" />
                        深度测算仪表盘
                      </h2>
                      <span className="text-[10px] font-semibold tracking-wider text-[#475569]">LIVE DASHBOARD</span>
                    </div>


                    {/* ③ 成分占比 vs 合理区间 */}
                    <div className="rounded-2xl  bg-white p-3.5 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0F172A]">
                          <ModeIcon className="h-3.5 w-3.5 text-[#475569]" />
                          成分占比 vs 合理区间
                        </span>
                        <span className="text-[10px] text-[#475569]">阴影为推荐区间</span>
                      </div>
                      <p className="text-[10px] leading-relaxed text-[#475569]/85">
                        总盐当量 <b className="text-[#0F172A]">{fmt01(cnStats.saltEqG)}g</b>（食盐 {fmt01(cnStats.saltG)}g）· 熟重钠 <b className="text-[#0F172A]">{fmtInt(cnStats.sodiumPer100Cooked)}mg/100g</b>（{naLevel}）· 添加糖 <b className="text-[#0F172A]">{fmt01(cnStats.sugarG)}g</b> · 熟重含糖 <b className="text-[#0F172A]">{fmt01(cnStats.sugarPer100Cooked)}g/100g</b>
                      </p>
                      <div className="space-y-2">
                        {ranges.map((item) => {
                          const status = item.val < item.min ? '偏低' : item.val > item.max ? '偏高' : '合理';
                          const statusColor = status === '合理' ? '#6C7D47' : status === '偏高' ? item.hiColor : '#2563EB';
                          return (
                            <div key={item.name} className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-[#0F172A]">{item.name}</span>
                                <span className="tabular-nums">
                                  <b style={{ color: macroInk(item.color) }}>{fmt01(item.val)}{item.unit}</b>
                                  <span className="ml-1.5 text-[10px] text-[#475569]">
                                    ({item.min}–{item.max}{item.unit})
                                  </span>
                                  <span
                                    className="ml-1.5 rounded px-1 py-0.5 text-[9px] font-bold text-white"
                                    style={{ backgroundColor: statusColor }}
                                  >
                                    {status === '偏高' ? item.hiLabel : status}
                                  </span>
                                </span>
                              </div>
                              <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                                <div
                                  className="absolute top-0 bottom-0 rounded-full bg-[#6C7D47]/30"
                                  style={{
                                    left: `${(item.min / item.scaleMax) * 100}%`,
                                    width: `${((item.max - item.min) / item.scaleMax) * 100}%`,
                                  }}
                                />
                                <div
                                  className="absolute top-0 bottom-0 w-2 rounded-full -translate-x-1/2"
                                  style={{
                                    backgroundColor: item.color,
                                    left: `${Math.min(98, Math.max(2, (item.val / item.scaleMax) * 100))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* TOAST: 深度测算仪表盘 (含水率与出成 / 含糖咸度并入成分占比区间表) */}
              {mode === 'toast' && (() => {
                const hydroLevel = toastStats.hydrationPct < 60 ? '偏干筋强' : toastStats.hydrationPct <= 75 ? '适中柔软' : '高含水湿润';
                const ts = toastStats;
                const gAt = (pct: number) => (pct * ts.flourG) / 100;
                const tips: string[] = [];
                if (ts.flourG <= 0) {
                  tips.push('录入面粉与配料后，这里会按吐司标准算出该加减多少克。');
                } else {
                  if (ts.hydrationPct < 65) {
                    tips.push(`含水率 ${fmt01(ts.hydrationPct)}% 低于吐司常规 65%–80%，面团偏硬、组织易紧：后加水约 ${fmtInt(Math.max(0, gAt(65) - ts.waterEq))}g 补到 65%，主面团液体按 68% 起步更稳。`);
                  } else if (ts.hydrationPct > 100) {
                    tips.push(`含水率 ${fmt01(ts.hydrationPct)}% 属超高水（吐司常规 65%–80%）：主面团水先留 10%–15% 分次后加，配折叠/翻面建面筋，酵母减 10%–20%，整形用刮板少手粉。`);
                  } else if (ts.hydrationPct > 80) {
                    tips.push(`含水率 ${fmt01(ts.hydrationPct)}% 高于常规 80%，属高含水吐司：发酵按标准方 ×0.8–0.9，出缸面团控 24–26℃，后段整形补少量手粉。`);
                  }
                  if (ts.fatPctOnFlour < 8) {
                    tips.push(`油脂 ${fmt01(ts.fatPctOnFlour)}% 低于吐司 8%–12%，口感偏干实、老化快：黄油加到 8% 约再加 ${fmtInt(Math.max(0, gAt(8) - ts.fatG))}g（后油法，面筋形成后再加）。`);
                  } else if (ts.fatPctOnFlour > 18) {
                    tips.push(`油脂 ${fmt01(ts.fatPctOnFlour)}% 属极高油脂（>18%），面筋易软塌：盐提到 2.0% 稳面筋，发酵温度压到 24℃ 以下。`);
                  } else if (ts.fatPctOnFlour > 12) {
                    tips.push(`油脂 ${fmt01(ts.fatPctOnFlour)}% 高于标准 8%–12%，更柔软（接近生吐司口感）：总水量可减 2%–3%，避免油水打架。`);
                  }
                  if (ts.sugarPctOnFlour > 12) {
                    tips.push(`添加糖 ${fmt01(ts.sugarPctOnFlour)}% 高于吐司常规 5%–12%：必须用耐高糖酵母，出缸温度压到 24℃，基础发酵缩短约 20%。`);
                  } else if (ts.sugarG > 0.1 && ts.sugarPctOnFlour < 5) {
                    tips.push(`添加糖 ${fmt01(ts.sugarPctOnFlour)}% 低于主食吐司 5%–8%，属低糖配方：发酵时间延长 10%–20%，上色偏浅可炉温升 5℃ 或表面刷蛋液。`);
                  }
                  if (ts.saltG > 0.05 && ts.saltPctOnFlour > 2.2) {
                    tips.push(`盐 ${fmt01(ts.saltPctOnFlour)}% 超 2.2%，抑制酵母且偏咸：减盐约 ${fmtInt(Math.max(0, ts.saltG - gAt(2.0)))}g 回到 2.0%（最佳 1.8%–2.0%）。`);
                  } else if (ts.saltG > 0.05 && ts.saltPctOnFlour < 1.5) {
                    tips.push(`盐 ${fmt01(ts.saltPctOnFlour)}% 低于 1.5%，面筋松散、风味寡淡：加到 1.8% 约再加 ${fmtInt(Math.max(0, gAt(1.8) - ts.saltG))}g。`);
                  }
                  if (ts.yeastDryEqG > 0 && ts.yeastPctOnFlour > 1.5) {
                    tips.push(`酵母（干当量）${fmt01(ts.yeastPctOnFlour)}% 超 1.5%，发酵过快易产酸：降到 1.2% ≈ 干酵母 ${fmt01(gAt(1.2))}g（鲜酵母 ×3），或改冷藏中种拉长发酵。`);
                  } else if (ts.yeastDryEqG > 0 && ts.yeastPctOnFlour < 0.8) {
                    tips.push(`酵母（干当量）${fmt01(ts.yeastPctOnFlour)}% 低于 0.8%，发酵偏慢：提到 1% ≈ 干酵母 ${fmt01(gAt(1))}g，或延长基础发酵 20%–30%。`);
                  }
                  if (tips.length === 0) tips.push('含水率、油脂、添加糖、盐、酵母都落在吐司常规区间内，按现有工艺直接做即可。');
                }

                const ranges = [
                  { name: '含水率 (水/粉)', val: toastStats.hydrationPct, min: 65, max: 80, scaleMax: 120, unit: '%', color: '#3F6E82', hiColor: '#B45309', hiLabel: '高含水' },
                  { name: '油脂 (油/粉)', val: toastStats.fatPctOnFlour, min: 8, max: 12, scaleMax: 25, unit: '%', color: '#FF9F0A', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '添加糖 (糖/粉)', val: toastStats.sugarPctOnFlour, min: 5, max: 12, scaleMax: 25, unit: '%', color: '#2563EB', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '盐 (盐/粉)', val: toastStats.saltPctOnFlour, min: 1.5, max: 2.2, scaleMax: 3, unit: '%', color: '#8A6FB0', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '酵母 (干酵母/粉)', val: toastStats.yeastPctOnFlour, min: 0.8, max: 1.5, scaleMax: 3, unit: '%', color: '#6C7D47', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '脂肪供能比', val: toastStats.fatPct, min: 15, max: 28, scaleMax: 45, unit: '%', color: '#FF9F0A', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '蛋白供能比', val: toastStats.protPct, min: 10, max: 16, scaleMax: 30, unit: '%', color: '#F5D022', hiColor: '#DC2626', hiLabel: '偏高' },
                  { name: '碳水供能比', val: toastStats.carbPct, min: 55, max: 75, scaleMax: 90, unit: '%', color: '#A855F7', hiColor: '#DC2626', hiLabel: '偏高' },
                ];

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between px-1 pt-1">
                      <h2 className="inline-flex items-center gap-1 text-sm font-bold text-[#0F172A]">
                        <ModeIcon className="h-4 w-4 text-[#475569]" />
                        深度测算仪表盘
                      </h2>
                      <span className="text-[10px] font-semibold tracking-wider text-[#475569]">LIVE DASHBOARD</span>
                    </div>


                    {/* ③ 含水率与出成 */}
                    <div className="rounded-2xl  bg-white p-3.5 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F172A]">含水率与出成</span>
                        <span className="text-[11px] font-bold text-[#3F6E82]">
                          含水率 {fmt01(toastStats.hydrationPct)}% · {hydroLevel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#475569]">
                        水当量 <b className="text-[#0F172A]">{fmt01(toastStats.waterEq)}g</b> ÷ 总粉 <b className="text-[#0F172A]">{fmtInt(toastStats.flourG)}g</b> · 烤重 <b className="text-[#0F172A]">{fmtInt(toastStats.bakedW)}g</b>（出成率 <b className="text-[#0F172A]">{fmt01(toastStats.bakedYieldPct)}%</b>）
                      </p>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                        <div
                          className="absolute top-0 bottom-0 bg-[#3F6E82]/25"
                          style={{ left: `${(60 / 100) * 100}%`, width: `${((75 - 60) / 100) * 100}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-1.5 rounded-full bg-[#3F6E82] -translate-x-1/2"
                          style={{ left: `${Math.min(98, Math.max(2, toastStats.hydrationPct))}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[9px] text-[#475569]">
                        <span>0%</span><span>参考区间 60%–75%</span><span>100%</span>
                      </div>
                    </div>

                    {/* ④ 成分占比 vs 合理区间 */}
                    <div className="rounded-2xl  bg-white p-3.5 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0F172A]">
                          <ModeIcon className="h-3.5 w-3.5 text-[#475569]" />
                          成分占比 vs 合理区间
                        </span>
                        <span className="text-[10px] text-[#475569]">阴影为烘焙参考区间</span>
                      </div>
                      <p className="text-[10px] leading-relaxed text-[#475569]/85">
                        总粉 <b className="text-[#0F172A]">{fmtInt(toastStats.flourG)}g</b> · 食盐 <b className="text-[#0F172A]">{fmt01(toastStats.saltG)}g</b> · 油脂 <b className="text-[#0F172A]">{fmt01(toastStats.fatG)}g</b> · 添加糖 <b className="text-[#0F172A]">{fmt01(toastStats.sugarG)}g</b> · 酵母（干当量）<b className="text-[#0F172A]">{fmt01(toastStats.yeastDryEqG)}g</b> · 烤重含糖 <b className="text-[#0F172A]">{fmt01(toastStats.sugarPer100Baked)}g/100g</b>
                      </p>
                      <div className="space-y-2">
                        {ranges.map((item) => {
                          const status = item.val < item.min ? '偏低' : item.val > item.max ? '偏高' : '合理';
                          const statusColor = status === '合理' ? '#6C7D47' : status === '偏高' ? item.hiColor : '#2563EB';
                          return (
                            <div key={item.name} className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-[#0F172A]">{item.name}</span>
                                <span className="tabular-nums">
                                  <b style={{ color: macroInk(item.color) }}>{fmt01(item.val)}{item.unit}</b>
                                  <span className="ml-1.5 text-[10px] text-[#475569]">
                                    ({item.min}–{item.max}{item.unit})
                                  </span>
                                  <span
                                    className="ml-1.5 rounded px-1 py-0.5 text-[9px] font-bold text-white"
                                    style={{ backgroundColor: statusColor }}
                                  >
                                    {status === '偏高' ? item.hiLabel : status}
                                  </span>
                                </span>
                              </div>
                              <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                                <div
                                  className="absolute top-0 bottom-0 rounded-full bg-[#6C7D47]/30"
                                  style={{
                                    left: `${(item.min / item.scaleMax) * 100}%`,
                                    width: `${((item.max - item.min) / item.scaleMax) * 100}%`,
                                  }}
                                />
                                <div
                                  className="absolute top-0 bottom-0 w-2 rounded-full -translate-x-1/2"
                                  style={{
                                    backgroundColor: item.color,
                                    left: `${Math.min(98, Math.max(2, (item.val / item.scaleMax) * 100))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* ⑤ 吐司标准建议（按当前配方实时给） */}
                    <div className="rounded-2xl  bg-white p-3.5 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0F172A]">
                          <ModeIcon className="h-3.5 w-3.5 text-[#475569]" />
                          吐司标准建议
                        </span>
                        <span className="text-[10px] text-[#475569]">按当前配方实时计算</span>
                      </div>
                      {tips.map((t, i) => (
                        <p key={i} className="text-[11px] leading-relaxed text-[#475569]">
                          <span className="mr-1 font-bold text-[#2563EB]">·</span>{t}
                        </p>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Macro Energy Pie Chart */}
              <div className="rounded-2xl  bg-white p-4">
                <h2 className="inline-flex items-center gap-1 text-sm font-bold text-[#0F172A]">
                  <ModeIcon className="h-4 w-4 text-[#475569]" />
                  供能结构（三大营养素供能比）
                </h2>
                <div className="relative h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={macroPieData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={52}
                        outerRadius={78}
                        paddingAngle={3}
                      >
                        {macroPieData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: number) => `${val}%`} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex justify-center gap-4 text-xs font-semibold">
                  {macroPieData.map((m) => (
                    <div key={m.name} className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                      <span>{m.name} {m.value}%</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Top Contributors Bar Chart */}
              {topContrib.length > 0 && (
                <div className="rounded-2xl  bg-white p-4">
                  <h2 className="mb-2 inline-flex items-center gap-1 text-sm font-bold text-[#0F172A]">
                    <ModeIcon className="h-4 w-4 text-[#475569]" />
                    主要热量来源 (kcal)
                  </h2>
                  <div className="relative h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={topContrib} layout="vertical" margin={{ left: 10, right: 16 }}>
                        <XAxis type="number" fontSize={11} />
                        <YAxis type="category" dataKey="name" width={68} fontSize={11} />
                        <Tooltip formatter={(val: number) => `${val} kcal`} />
                        <Bar dataKey="kcal" fill="#2563EB" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------------- TAB: INTAKE (每日摄入记录) ---------------- */}
          {tab === 'intake' && (() => {
            const goal = intakeGoal;
            const pctRaw = goal.kcal > 0 ? intakeDayTotals.kcal / goal.kcal : 0;
            const pct = Math.min(1, pctRaw);
            const over = intakeDayTotals.kcal > goal.kcal;
            // 超出目标的那一段用斜线阴影画在环上（封顶 35%，避免超标太多时整圈变成斜纹看不清颜色）
            const overPct = over ? Math.min(0.35, pctRaw - 1) : 0;
            const RING_LEN = 163.36;
            const isToday = intakeDate === localDateKey();
            // 允许提前记到后五天
            const canGoNext = intakeDate < shiftDateKey(localDateKey(), 5);
            const macroRows = [
              { label: '碳水', val: intakeDayTotals.c, max: goal.c, color: '#A855F7', dark: '#6B21A8' },
              { label: '蛋白', val: intakeDayTotals.p, max: goal.p, color: '#F5D022', dark: '#A16207' },
              { label: '脂肪', val: intakeDayTotals.f, max: goal.f, color: '#FF9F0A', dark: '#C2410C' },
            ];
            const extraRows = [
              { label: '膳食纤维', val: intakeDayTotals.fb, max: goal.fb, unit: 'g', cap: false, color: '#6E8B3D', dark: '#4B5E24', dp: 1 },
              { label: '添加糖', val: intakeDayTotals.sg, max: goal.sg, unit: 'g', cap: true, color: '#2563EB', dark: '#1E3A8A', dp: 1 },
              { label: '钠', val: intakeDayTotals.na, max: goal.na, unit: 'mg', cap: true, color: '#8A6FB0', dark: '#5B4478', dp: 0 },
            ];
            // 浮条是深色底：上面那三个色值直接压在深底上偏沉，标签文字统一提亮一档（条身仍用原色，和主界面一致）
            const floatExtraTone: Record<string, string> = {
              膳食纤维: '#A6C56F',
              添加糖: '#6EA0F5',
              钠: '#B29CD6',
            };
            return (
              <div className="space-y-3">
                {/* 下滑后浮出的实时碳蛋脂条：热量胶囊 + 碳/蛋/脂 三条明显进度条，超目标转红 */}
                {intakeFloat && (
                  <div
                    style={{ paddingTop: 'env(safe-area-inset-top, 0px)', backgroundColor: theme.heroBg, color: theme.heroText }}
                    className="fixed inset-x-0 top-0 z-30  shadow-lg"
                  >
                    <div className="mx-auto max-w-xl px-3 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums"
                          style={{ backgroundColor: '#0A84FF' }}
                        >
                          {Math.round(intakeDayTotals.kcal)}
                          <span className="font-normal" style={{ color: 'rgba(255,255,255,0.62)' }}> / {fmtInt(goal.kcal)}</span>
                        </span>
                        <span className="ml-auto shrink-0 text-[10px] font-semibold tabular-nums opacity-80">
                          {over
                            ? `超出 ${fmtInt(intakeDayTotals.kcal - goal.kcal)} kcal`
                            : `还剩 ${fmtInt(Math.max(0, goal.kcal - intakeDayTotals.kcal))} kcal`}
                        </span>
                      </div>
                      <div className="mt-1 grid grid-cols-3 gap-2">
                        {macroRows.map((mr) => {
                          const raw = mr.max > 0 ? mr.val / mr.max : 0;
                          const ratio = Math.min(1, raw);
                          const isOver = mr.max > 0 && mr.val > mr.max;
                          const tone = mr.label === '碳水' ? '#A855F7' : mr.label === '蛋白' ? '#F5D022' : '#FF9F0A';
                          const overDark = mr.label === '碳水' ? '#6B21A8' : mr.label === '蛋白' ? '#A16207' : '#C2410C'; // 本色系加深，与主图超出层同一套
                          const overPct = isOver ? Math.min(0.35, raw - 1) : 0;
                          return (
                            <div key={mr.label} className="min-w-0">
                              <div className="flex items-baseline justify-between gap-1 text-[10px] font-semibold leading-tight tabular-nums">
                                <span className="shrink-0" style={{ color: tone }}>
                                  {mr.label}
                                </span>
                                <span className="font-bold opacity-95">
                                  {fmt01(mr.val)}<span className="opacity-60">/{fmt01(mr.max)}</span>
                                </span>
                              </div>
                              <div
                                className="relative mt-1 h-1.5 w-full overflow-hidden rounded-full"
                                style={{ backgroundColor: 'rgba(255,255,255,0.2)' }}
                              >
                                <div
                                  className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300"
                                  style={{
                                    width: `${ratio > 0 ? Math.max(4, ratio * 100) : 0}%`,
                                    backgroundColor: tone,
                                  }}
                                />
                                {isOver && overPct > 0 && (
                                  <div
                                  className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300"
                                    style={{
                                      width: `${Math.max(3, overPct * 100)}%`,
                                      backgroundColor: overDark,
                                      backgroundImage:
                                        'repeating-linear-gradient(45deg, rgba(255,255,255,0.85) 0 1px, rgba(255,255,255,0) 1px 3px)',
                                    }}
                                  />
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {/* 其他营养素也跟着浮出来：纤维 / 添加糖 / 钠，口径与主界面「其他营养素」一致 */}
                      <div className="mt-1 grid grid-cols-3 gap-2">
                        {extraRows.map((er) => {
                          const raw = er.max > 0 ? er.val / er.max : 0;
                          const ratio = Math.min(1, raw);
                          const isOver = er.cap && er.max > 0 && er.val > er.max;
                          const overPct = isOver ? Math.min(0.35, raw - 1) : 0;
                          return (
                            <div key={er.label} className="min-w-0">
                              <div className="flex items-baseline justify-between gap-1 text-[10px] font-semibold leading-tight tabular-nums">
                                <span className="shrink-0" style={{ color: floatExtraTone[er.label] ?? er.color }}>
                                  {er.label}
                                </span>
                                <span className="font-bold opacity-95">
                                  {er.dp === 0 ? fmtInt(er.val) : fmt01(er.val)}
                                  <span className="opacity-60">/{er.dp === 0 ? fmtInt(er.max) : fmt01(er.max)}</span>
                                </span>
                              </div>
                              <div
                                className="relative mt-1 h-1.5 w-full overflow-hidden rounded-full"
                                style={{ backgroundColor: 'rgba(255,255,255,0.2)' }}
                              >
                                <div
                                  className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300"
                                  style={{
                                    width: `${ratio > 0 ? Math.max(4, ratio * 100) : 0}%`,
                                    backgroundColor: er.color,
                                  }}
                                />
                                {isOver && overPct > 0 && (
                                  <div
                                    className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300"
                                    style={{
                                      width: `${Math.max(3, overPct * 100)}%`,
                                      backgroundColor: er.dark,
                                      backgroundImage:
                                        'repeating-linear-gradient(45deg, rgba(255,255,255,0.85) 0 1px, rgba(255,255,255,0) 1px 3px)',
                                    }}
                                  />
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
                {/* 日期条 */}
                <div
                  className="flex items-center justify-between rounded-2xl  px-2 py-1.5"
                  style={{ backgroundColor: theme.cardBg }}
                >
                  <button
                    type="button"
                    onClick={() => setIntakeDate((d) => shiftDateKey(d, -1))}
                    className="rounded-xl px-3 py-1.5 text-lg font-bold text-[#475569] cursor-pointer active:scale-95 transition-transform"
                    title="前一天"
                  >
                    ‹
                  </button>
                  {/* 点日期这一块进当月日历：整月每天的碳蛋脂一览；「回到今天」单独拦一下 */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setIntakeCalMonth(intakeDate.slice(0, 7));
                      setIntakeCalOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setIntakeCalMonth(intakeDate.slice(0, 7));
                        setIntakeCalOpen(true);
                      }
                    }}
                    className="min-w-0 flex-1 cursor-pointer text-center active:scale-[0.99] transition-transform"
                    title="打开当月摄入日历"
                  >
                    <div className="inline-flex items-center gap-0.5 text-sm font-bold text-[#0F172A]">
                      {dateLabel(intakeDate)}
                      <ChevronDown className="h-3.5 w-3.5 text-[#94A3B8]" />
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIntakeDate(localDateKey());
                        }}
                        className="text-[10px] font-semibold cursor-pointer"
                        style={{ color: isToday ? '#94A3B8' : theme.accent }}
                        disabled={isToday}
                      >
                        {isToday ? '正在记录今天' : '回到今天'}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { if (canGoNext) setIntakeDate((d) => shiftDateKey(d, 1)); }}
                    className={`rounded-xl px-3 py-1.5 text-lg font-bold cursor-pointer active:scale-95 transition-transform ${canGoNext ? 'text-[#475569]' : 'text-[#CBD5E1]'}`}
                    title={canGoNext ? '后一天（可提前记到后五天）' : '最多只能记到后五天'}
                  >
                    ›
                  </button>
                </div>

                {/* 非今日：整块内容压一层淡透明，和「今日」一眼区分（日期条保持清晰，方便点「回到今天」） */}
                <div
                  style={{ opacity: isToday ? 1 : 0.62 }}
                  className="space-y-3"
                  data-intake-dim={isToday ? 'today' : 'other'}
                >
                {/* 总热量 + 环形进度；整卡可点：直接进轻量体重录入（自带键盘），改目标按钮单独拦一下 */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => openWeightPad(intakeDate)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openWeightPad(intakeDate);
                    }
                  }}
                  className="cursor-pointer rounded-2xl p-4 active:scale-[0.998] transition-transform"
                  style={{ backgroundColor: theme.heroBg, color: theme.heroText }}
                >
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] opacity-75">已摄入 / 目标 · 点按记体重</span>
                      </div>
                      <div className="mt-0.5 flex items-baseline gap-1.5">
                        <span className="text-3xl font-bold tracking-tight tabular-nums">{Math.round(intakeDayTotals.kcal)}</span>
                        <span className="text-sm opacity-80 tabular-nums">/ {fmtInt(goal.kcal)} kcal</span>
                      </div>
                      <div className="mt-1 text-[11px] font-semibold">
                        {over ? (
                          <span>超出 {Math.round(intakeDayTotals.kcal - goal.kcal)} kcal</span>
                        ) : (
                          <span>还可吃 {Math.round(intakeRemain)} kcal</span>
                        )}
                        <span className="ml-2 opacity-70">共 {intakeDayEntries.length} 笔</span>
                      </div>
                    </div>
                    <div className="relative h-[76px] w-[76px] shrink-0">
                      <svg viewBox="0 0 60 60" className="h-[76px] w-[76px] -rotate-90">
                        <defs>
                          {/* 超出目标：斜线阴影；斜纹间距/线宽与下面碳蛋脂条的 3px 周期、1px 线对齐（viewBox 60 → 76px，故 3px≈2.4 单位） */}
                          <pattern
                            id="intakeOverHatch"
                            width="2.4"
                            height="2.4"
                            patternUnits="userSpaceOnUse"
                            patternTransform="rotate(45)"
                          >
                            <line x1="0" y1="0" x2="0" y2="2.4" stroke="#FFFFFF" strokeWidth="0.8" strokeOpacity="0.85" />
                          </pattern>
                        </defs>
                        <circle cx="30" cy="30" r="26" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="6" />
                        <circle
                          cx="30"
                          cy="30"
                          r="26"
                          fill="none"
                          stroke="#0A84FF"
                          strokeWidth="6"
                          strokeLinecap={over ? 'butt' : 'round'}
                          strokeDasharray={`${(pct * RING_LEN).toFixed(1)} ${RING_LEN}`}
                        />
                        {over && overPct > 0 && (
                          <>
                            {/* 超出段底色加深（与碳蛋脂条同一套：先深色底，再盖白斜纹） */}
                            <circle
                              cx="30"
                              cy="30"
                              r="26"
                              fill="none"
                              stroke="#1D4ED8"
                              strokeWidth="6"
                              strokeLinecap="butt"
                              strokeDasharray={`${(Math.max(0.03, overPct) * RING_LEN).toFixed(1)} ${RING_LEN}`}
                            />
                            <circle
                              cx="30"
                              cy="30"
                              r="26"
                              fill="none"
                              stroke="url(#intakeOverHatch)"
                              strokeWidth="6"
                              strokeLinecap="butt"
                              strokeDasharray={`${(Math.max(0.03, overPct) * RING_LEN).toFixed(1)} ${RING_LEN}`}
                            />
                          </>
                        )}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-[16px] font-bold leading-none tabular-nums">{Math.round(pctRaw * 100)}%</span>


                      </div>
                    </div>
                  </div>

                  {/* 三大宏量进度 */}
                  <div className="mt-3 space-y-2">
                    {macroRows.map((m) => {
                      const mRaw = m.max > 0 ? m.val / m.max : 0;
                      const mp = Math.min(1, mRaw);
                      const mOver = m.max > 0 && m.val > m.max;
                      const mOverPct = mOver ? Math.min(0.35, mRaw - 1) : 0;
                      return (
                        <div key={m.label}>
                          <div className="flex items-baseline justify-between text-[11px]">
                            <span className="font-semibold opacity-80">{m.label}</span>
                            <span className="tabular-nums opacity-90">
                              {fmt01(m.val)} / {fmtInt(m.max)} g
                              {mOver && <span className="ml-1 font-bold">超 {fmt01(m.val - m.max)}</span>}
                            </span>
                          </div>
                          <div className="relative mt-1 h-1.5 overflow-hidden rounded-full bg-white/15">
                            <div
                              className="absolute inset-y-0 left-0 rounded-full"
                              style={{ width: `${mp * 100}%`, backgroundColor: m.color }}
                            />
                            {mOver && mOverPct > 0 && (
                              <div
                                className="absolute inset-y-0 left-0 rounded-full"
                                style={{
                                  width: `${Math.max(3, mOverPct * 100)}%`,
                                  backgroundColor: m.dark,
                                  backgroundImage:
                                    'repeating-linear-gradient(45deg, rgba(255,255,255,0.85) 0 1px, rgba(255,255,255,0) 1px 3px)',
                                }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 其余营养素：折叠态只有一行（纤维 / 添加糖 / 钠），点按展开看明细与微量元素，长按直接进编辑 */}
                <div
                  role="button"
                  tabIndex={0}
                  title="点按展开 / 收起其他营养素 · 长按编辑目标"
                  onClick={() => {
                    if (extraLongFired.current) {
                      extraLongFired.current = false;
                      return;
                    }
                    setExtraOpen((v) => !v);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExtraOpen((v) => !v);
                    }
                  }}
                  onPointerDown={() => {
                    extraLongFired.current = false;
                    if (extraLongTimer.current) window.clearTimeout(extraLongTimer.current);
                    extraLongTimer.current = window.setTimeout(() => {
                      extraLongFired.current = true;
                      openExtraGoal();
                    }, 480);
                  }}
                  onPointerUp={() => {
                    if (extraLongTimer.current) {
                      window.clearTimeout(extraLongTimer.current);
                      extraLongTimer.current = null;
                    }
                    window.setTimeout(() => {
                      extraLongFired.current = false;
                    }, 350);
                  }}
                  onPointerLeave={() => {
                    if (extraLongTimer.current) {
                      window.clearTimeout(extraLongTimer.current);
                      extraLongTimer.current = null;
                    }
                  }}
                  onPointerCancel={() => {
                    if (extraLongTimer.current) {
                      window.clearTimeout(extraLongTimer.current);
                      extraLongTimer.current = null;
                    }
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  className="space-y-2.5 rounded-2xl px-3 py-2.5 select-none"
                  style={{ backgroundColor: theme.cardBg }}
                >
                  {/* 折叠态：不套外壳、不加深色底，直接在卡内白底上排成三列（标签上色 + 细进度条） */}
                  {!extraOpen && (
                    <div className="grid grid-cols-3 gap-2">
                      {extraRows.map((er) => {
                        const raw = er.max > 0 ? er.val / er.max : 0;
                        const ratio = Math.min(1, raw);
                        const isOver = er.cap && er.max > 0 && er.val > er.max;
                        const overPct = isOver ? Math.min(0.35, raw - 1) : 0;
                        return (
                          <div key={er.label} className="min-w-0">
                            <div className="flex items-baseline justify-between gap-1 text-[10px] font-semibold leading-tight tabular-nums">
                              <span className="shrink-0" style={{ color: er.color }}>
                                {er.label}
                              </span>
                              <span className="font-bold text-[#0F172A]">
                                {er.dp === 0 ? fmtInt(er.val) : fmt01(er.val)}
                                <span className="font-normal text-[#94A3B8]">/{er.dp === 0 ? fmtInt(er.max) : fmt01(er.max)}</span>
                              </span>
                            </div>
                            <div className="relative mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                              <div
                                className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300"
                                style={{
                                  width: `${ratio > 0 ? Math.max(4, ratio * 100) : 0}%`,
                                  backgroundColor: er.color,
                                }}
                              />
                              {isOver && overPct > 0 && (
                                <div
                                  className="absolute inset-y-0 left-0 rounded-full"
                                  style={{
                                    width: `${Math.max(3, overPct * 100)}%`,
                                    backgroundColor: er.dark,
                                    backgroundImage:
                                      'repeating-linear-gradient(45deg, rgba(255,255,255,0.85) 0 1px, rgba(255,255,255,0) 1px 3px)',
                                  }}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {/* 展开态：白底三行（名称 + 数值 + 进度条） */}
                  {extraOpen &&
                    extraRows.map((r) => {
                      const rp = r.max > 0 ? Math.min(1, r.val / r.max) : 0;
                      const isOver = r.cap && r.max > 0 && r.val > r.max;
                      return (
                        <div key={r.label}>
                          <div className="flex items-baseline justify-between text-[11px]">
                            <span className="font-semibold text-[#475569]">
                              {r.label}
                              {r.cap && <span className="ml-1 text-[9px] text-[#94A3B8]">上限</span>}
                            </span>
                            <span className="tabular-nums text-[#334155]">
                              {r.dp === 0 ? fmtInt(r.val) : fmt01(r.val)} / {r.dp === 0 ? fmtInt(r.max) : fmt01(r.max)} {r.unit}
                              {isOver && <span className="ml-1">超 {r.dp === 0 ? fmtInt(r.val - r.max) : fmt01(r.val - r.max)}</span>}
                            </span>
                          </div>
                          <div className="relative mt-1 h-1.5 overflow-hidden rounded-full bg-[#E2E8F0]">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ width: `${rp * 100}%`, backgroundColor: r.color }}
                            />
                            {isOver && r.max > 0 && (
                              <div
                                className="absolute inset-y-0 left-0 rounded-full transition-all"
                                style={{
                                  width: `${Math.max(3, Math.min(1, r.val / r.max - 1) * 100)}%`,
                                  backgroundColor: r.dark,
                                  backgroundImage:
                                    'repeating-linear-gradient(45deg, rgba(255,255,255,0.85) 0 1px, rgba(255,255,255,0) 1px 3px)',
                                }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  {/* 微量元素：随卡片展开一起显示，本身不再默认折叠 */}
                  {extraOpen && (
                    <div className="pt-0.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#475569]">
                        <span>微量元素（mg）</span>
                        <span className="text-[10px] font-semibold text-[#94A3B8]">6 项</span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                        {MICROS.map((m) => {
                          const val = intakeDayTotals[m.key] || 0;
                          const max = goal[m.key] || 0;
                          const mp = max > 0 ? Math.min(1, val / max) : 0;
                          return (
                            <div key={m.key} className="rounded-xl bg-[#F1F5F9] px-2 py-1.5">
                              <div className="flex items-baseline justify-between text-[10px] font-semibold text-[#475569]">
                                <span>{m.label}</span>
                                <span className="tabular-nums">{Math.round(mp * 100)}%</span>
                              </div>
                              <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#E2E8F0]">
                                <div className="h-full rounded-full bg-[#6E8B3D]" style={{ width: `${mp * 100}%` }} />
                              </div>
                              <div className="mt-1 text-[9px] tabular-nums text-[#94A3B8]">
                                {fmtInt(val)} / {fmtInt(max)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 当日清单 · 六餐分框，每餐自带 从成品 / 从配方 / 从食材 */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <h2 className="text-sm font-bold text-[#0F172A]">
                      {isToday ? '今日记录 · 六餐' : `${dateLabel(intakeDate)} 记录 · 六餐`}
                    </h2>
                    <div className="flex items-center gap-2">
                      {/* 清空：一键把当天全部记录清掉，走撤销栈可还原 */}
                      <button
                        type="button"
                        disabled={intakeDayEntries.length === 0}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          clearDayIntake();
                        }}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg  px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                          intakeDayEntries.length > 0
                            ? 'border-[#BFD3F2] bg-[#EFF5FF] text-[#1D4ED8] cursor-pointer'
                            : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]/50 cursor-not-allowed'
                        }`}
                        title="清空当天全部记录（可撤销）"
                      >
                        <Trash2 className="h-3 w-3" />
                        清空
                      </button>
                    </div>
                  </div>
                  {/* 多选态：左上方总全选框（这一天的全部记录） */}
                  {selIntake.length > 0 && intakeDayEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const allIds = intakeDayEntries.map((e) => e.id);
                        const allOn = allIds.every((id) => selIntake.includes(id));
                        setSelIntake(allOn ? [] : allIds);
                      }}
                      className="flex cursor-pointer items-center gap-2 px-1 py-0.5 text-left"
                      title="全选这一天的全部记录"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                          intakeDayEntries.every((e) => selIntake.includes(e.id))
                            ? 'border-[#2563EB] bg-[#2563EB] text-white'
                            : 'border-[#94A3B8] bg-transparent text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={3.5} />
                      </span>
                      <span className="text-xs font-bold text-[#475569]">全选</span>
                    </button>
                  )}
                  {MEAL_ORDER.map((m) => {
                    const list = intakeDayEntries.filter((e) => (e.meal ?? mealFromTs(e.ts)) === m.id);
                    const mealKcal = list.reduce((s, e) => s + (e.kcal || 0), 0);
                    return (
                      <div
                        key={m.id}
                        className="rounded-2xl  p-2.5"
                        style={{ backgroundColor: theme.cardBg }}
                      >
                        <div className="flex items-center justify-between gap-2 px-0.5">
                          <span className="flex items-center gap-1.5">
                            {selIntake.length > 0 && list.length > 0 && (() => {
                              const ids = list.map((e) => e.id);
                              const allOn = ids.every((id) => selIntake.includes(id));
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelIntake((prev) =>
                                      allOn
                                        ? prev.filter((id) => !ids.includes(id))
                                        : Array.from(new Set([...prev, ...ids]))
                                    )
                                  }
                                  className="shrink-0 cursor-pointer"
                                  title={`全选「${m.label}」这一餐`}
                                >
                                  <span
                                    className={`flex h-4 w-4 items-center justify-center rounded-full border-2 ${
                                      allOn
                                        ? 'border-[#2563EB] bg-[#2563EB] text-white'
                                        : 'border-[#94A3B8] bg-transparent text-transparent'
                                    }`}
                                  >
                                    <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
                                  </span>
                                </button>
                              );
                            })()}
                            <span className="text-xs font-bold text-[#0F172A]">{m.label}</span>
                            <span className="rounded-full bg-[#F1F5F9] px-1.5 py-px text-[9px] font-bold tabular-nums text-[#475569]">
                              {list.length}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span className="text-[11px] font-bold tabular-nums text-[#2563EB]">{fmtInt(mealKcal)} kcal</span>
                            {/* 每餐只留一个「＋」：点开整页二级页，再从成品 / 配方 / 食材里挑 */}
                            <button
                              type="button"
                              onClick={() => {
                                setIntakeAddMeal(m.id);
                                setIntakeAddQuery('');
                                setPickMeal(m.id);
                                setPickTab(null);
                                setIngPickQuery('');
                              }}
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full  bg-[#EFF6FF] text-[#2563EB] transition-transform active:scale-95"
                              title={`给${m.label}加一样（成品 / 配方 / 食材）`}
                            >
                              <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                            </button>
                          </span>
                        </div>
                        {list.length > 0 && (
                          <div className="mt-1 space-y-1">{list.map((e) => renderIntakeRow(e))}</div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* 摄入量自动同步进身体数据表（不再需要手动「同步到身体」按钮） */}

                {/* 长按多选后的浮动操作条：复制 / 保存食谱 */}
                {selIntake.length > 0 && (() => {
                  const picked = intakeDayEntries.filter((e) => selIntake.includes(e.id));
                  return (
                    <div
                      className="fixed left-0 right-0 z-40 px-3"
                      style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom, 0px))' }}
                    >
                      <div
                        className="mx-auto flex max-w-xl items-center gap-2 rounded-2xl px-2.5 py-2 shadow-xl"
                        style={{ backgroundColor: theme.heroBg, color: theme.heroText }}
                      >
                        <span className="shrink-0 whitespace-nowrap text-[11px] font-bold">已选 {selIntake.length}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const first = picked[0];
                            setCopyDate(localDateKey());
                            setCopyMealSel(first ? (first.meal ?? mealFromTs(first.ts)) : 'lunch');
                            setCopyMealTouched(false);
                            setCopyPanelOpen(true);
                          }}
                          className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl bg-white/15 py-1.5 text-xs font-bold text-[#F8FAFC] active:scale-[0.98] transition-transform"
                          title="把所选记录复制到指定日期、指定餐次"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          复制
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const cnHits = picked.filter((e) => intakeEntryAsIng(e, 'cn')).length;
                            const toastHits = picked.filter((e) => intakeEntryAsIng(e, 'toast')).length;
                            setSaveDishKind(toastHits > cnHits ? 'toast' : 'cn');
                            const [, m, d] = intakeDate.split('-');
                            setSaveDishName(`${Number(m)}月${Number(d)}日 组合餐`);
                            setSaveDishPanelOpen(true);
                          }}
                          className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl py-1.5 text-xs font-bold text-white active:scale-[0.98] transition-transform"
                          style={{ backgroundColor: theme.accent }}
                          title="把所选食材合成一份新菜谱存进目录"
                        >
                          <BookmarkPlus className="h-3.5 w-3.5" />
                          保存食谱
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelIntake([])}
                          className="shrink-0 cursor-pointer px-1 text-[#CBD5E1]"
                          title="退出多选"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })()}
                </div>
              </div>
            );
          })()}
        </main>

        {/* ---------------- SOLID OPAQUE SYMMETRIC 5-COLUMN BOTTOM NAV ---------------- */}
        <nav
          style={{
            backgroundColor: theme.navBg,
            borderColor: theme.navBorder,
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          }}
          className="fixed bottom-0 left-0 right-0 z-30 border-t shadow-[0_-4px_16px_rgba(74,52,16,0.08)] transition-colors duration-200"
        >
          <div className="mx-auto grid max-w-xl grid-cols-5 h-16">
            {(
              [
                { id: 'recipe', label: '配方', icon: UtensilsCrossed },
                { id: 'catalog', label: '目录', icon: BookOpen },
                { id: 'pantry', label: '食材库', icon: Package },
                { id: 'intake', label: '摄入', icon: ClipboardList },
                { id: 'body', label: '身体', icon: Activity },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              const isRecipeBtn = id === 'recipe';
              const isBodyBtn = id === 'body';
              const isLocked = mode === 'cn' ? cnRatioLock : toastRatioLock;
              return (
                <button
                  key={id}
                  type="button"
                  onPointerDown={() => {
                    if (isRecipeBtn) {
                      recipeTabLongFiredRef.current = false;
                      if (recipeTabTimerRef.current !== null) {
                        window.clearTimeout(recipeTabTimerRef.current);
                      }
                      recipeTabTimerRef.current = window.setTimeout(() => {
                        recipeTabLongFiredRef.current = true;
                        recipeTabTimerRef.current = null;
                        if (mode === 'cn') {
                          setCnRatioLock((v) => {
                            showToast(!v ? '已开启比例锁（等比联动）' : '已关闭比例锁（单独修改）');
                            return !v;
                          });
                        } else {
                          setToastRatioLock((v) => {
                            showToast(!v ? '已开启比例锁（等比联动）' : '已关闭比例锁（单独修改）');
                            return !v;
                          });
                        }
                      }, 420);
                    }
                    if (isBodyBtn) {
                      bodyTabLongFiredRef.current = false;
                      if (bodyTabTimerRef.current !== null) {
                        window.clearTimeout(bodyTabTimerRef.current);
                      }
                      bodyTabTimerRef.current = window.setTimeout(() => {
                        bodyTabLongFiredRef.current = true;
                        bodyTabTimerRef.current = null;
                        setBodyRecDraft(newBodyDraft(localDateKey()));
                        showToast('已打开身体数据录入');
                      }, 420);
                    }
                  }}
                  onPointerUp={() => {
                    if (recipeTabTimerRef.current !== null) {
                      window.clearTimeout(recipeTabTimerRef.current);
                      recipeTabTimerRef.current = null;
                    }
                    if (bodyTabTimerRef.current !== null) {
                      window.clearTimeout(bodyTabTimerRef.current);
                      bodyTabTimerRef.current = null;
                    }
                  }}
                  onPointerLeave={() => {
                    if (recipeTabTimerRef.current !== null) {
                      window.clearTimeout(recipeTabTimerRef.current);
                      recipeTabTimerRef.current = null;
                    }
                    if (bodyTabTimerRef.current !== null) {
                      window.clearTimeout(bodyTabTimerRef.current);
                      bodyTabTimerRef.current = null;
                    }
                  }}
                  onClick={() => {
                    if (isRecipeBtn && recipeTabLongFiredRef.current) {
                      recipeTabLongFiredRef.current = false;
                      return;
                    }
                    if (isBodyBtn && bodyTabLongFiredRef.current) {
                      bodyTabLongFiredRef.current = false;
                      return;
                    }
                    setTab(id);
                    if (id === 'recipe') setRecipeSub('recipe');
                    // 进食材库默认落在当前模式的食材表（成品熟重仍可手动切）
                    if (id === 'pantry') setPantrySub(mode);
                    window.scrollTo({ top: 0 });
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
                  className="relative flex flex-col items-center justify-center gap-1 py-1.5 select-none cursor-pointer"
                  title={
                    isRecipeBtn
                      ? '点按回到配方 · 长按切换比例锁'
                      : isBodyBtn
                      ? '点按进入身体页 · 长按直接录入今天的数据'
                      : label
                  }
                >
                  {isRecipeBtn && (
                    <span
                      style={{
                        backgroundColor: '#2563EB',
                        opacity: isLocked ? 1 : 0,
                        transform: isLocked ? 'scale(1)' : 'scale(0.6)',
                      }}
                      className="pointer-events-none absolute top-1 right-[calc(50%-20px)] h-3.5 w-3.5 rounded-full text-center text-[8px] font-black leading-[14px] text-white shadow-sm transition-all duration-150"
                      aria-hidden="true"
                    >
                      锁
                    </span>
                  )}
                  <span
                    className={`rounded-xl px-3.5 py-0.5 transition-colors ${
                      active ? 'bg-[#DBEAFE] text-[#1D4ED8]' : 'text-[#475569]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span
                    className={`text-[11px] leading-none ${
                      active ? 'font-bold text-[#1D4ED8]' : 'font-semibold text-[#475569]'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}

          </div>
        </nav>

        {/* ---------------- FLOATING SLIDE HUD ---------------- */}
        {hud && hud.visible && (
          <div
            style={{ left: `${hud.x}px`, top: `${hud.y}px` }}
            className="pointer-events-none fixed z-50 -translate-x-1/2 rounded-xl bg-[#0F172A] px-4 py-2 text-center text-[#F1F5F9] shadow-xl"
          >
            <div className="text-[10px] text-[#F1F5F9]/70">{hud.label}</div>
            <div className="text-xl font-bold">
              {fmt01(hud.value)}
              <span className="ml-0.5 text-xs font-medium">g</span>
            </div>
          </div>
        )}

        {/* ---------------- FLOATING BOTTOM UNDO BUTTON ---------------- */}
        {tab === 'recipe' && showFloatingUndo && (mode === 'cn' ? cnUndoStack.length : toastUndoStack.length) > 0 && (
          <button
            type="button"
            onClick={performUndo}
            style={{ backgroundColor: theme.heroBg, color: theme.heroText }} className="fixed bottom-20 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold shadow-xl ring-1 ring-white/15 active:scale-95 transition-transform cursor-pointer"
            title="撤销上一步配方修改"
          >
            <Undo2 className="h-4 w-4 text-amber-300" />
            撤销 ({mode === 'cn' ? cnUndoStack.length : toastUndoStack.length})
          </button>
        )}

        {/* 摄入页撤销提示：右下角一块可撤销提示，10 秒后自动收起；只有右侧「撤销」按钮能撤销，长按整块可提前隐藏 */}
        {tab === 'intake' && showFloatingUndo && intakeUndoStack.length > 0 && (
          <div
            className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3"
            style={{ bottom: selIntake.length > 0 ? 'calc(8.5rem + env(safe-area-inset-bottom, 0px))' : 'calc(4.8rem + env(safe-area-inset-bottom, 0px))' }}
          >
            <div
              role="status"
              onPointerDown={() => {
                if (undoPressTimerRef.current !== null) window.clearTimeout(undoPressTimerRef.current);
                undoPressTimerRef.current = window.setTimeout(() => {
                  undoPressTimerRef.current = null;
                  hideFloatingUndo();
                }, 450);
              }}
              onPointerUp={() => {
                if (undoPressTimerRef.current !== null) {
                  window.clearTimeout(undoPressTimerRef.current);
                  undoPressTimerRef.current = null;
                }
              }}
              onPointerCancel={() => {
                if (undoPressTimerRef.current !== null) {
                  window.clearTimeout(undoPressTimerRef.current);
                  undoPressTimerRef.current = null;
                }
              }}
              onPointerLeave={() => {
                if (undoPressTimerRef.current !== null) {
                  window.clearTimeout(undoPressTimerRef.current);
                  undoPressTimerRef.current = null;
                }
              }}
              style={{ backgroundColor: theme.heroBg, color: theme.heroText }}
              className="pointer-events-auto inline-flex max-w-full select-none items-center gap-2 rounded-2xl px-3 py-2 shadow-xl ring-1 ring-white/15"
              title="长按可提前收起"
            >
              <Undo2 className="h-4 w-4 shrink-0 text-amber-300" />
              <span className="min-w-0 truncate text-[11px] font-semibold opacity-90">
                {intakeUndoStack[intakeUndoStack.length - 1].label}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  performIntakeUndo();
                }}
                className="shrink-0 cursor-pointer rounded-lg bg-[#2563EB] px-2.5 py-1 text-[11px] font-bold text-white active:scale-95 transition-transform"
                title="撤销上一步摄入记录操作"
              >
                撤销
              </button>
            </div>
          </div>
        )}

        {/* ---------------- TOAST SNACKBAR ---------------- */}
        {toastMsg && (
          <div className="pointer-events-none fixed bottom-32 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0F172A] px-4 py-2 text-xs font-semibold text-[#F1F5F9] shadow-lg">
            {toastMsg}
          </div>
        )}

        {/* 成品库已并入「我的 → 食材库 → 成品熟重」子分类，不再单独弹窗 */}

        {/* ---------------- PAGE: INTAKE ADD (给这一餐加一样：三入口 + 最近添加混排) ---------------- */}
        {intakeAddMeal && (() => {
          const addMealLabel = MEAL_ORDER.find((m) => m.id === intakeAddMeal)?.label ?? '';
          const closeAdd = () => {
            setIntakeAddMeal(null);
            setIntakeAddQuery('');
            setPickMeal(null);
            setPickTab(null);
            setIngPickQuery('');
          };
          type RecentAdd = {
            key: string;
            kind: 'dish' | 'recipe' | 'ing';
            name: string;
            g: number;
            kcal: number;
            ts: number;
            dishId?: string;
            recipeId?: string;
            recipeKind?: 'cn' | 'toast';
            k_id?: string;
            ingKind?: 'cn' | 'toast';
          };
          // 最近添加：摄入记录里 成品/配方/食材 混排去重，同一样只留最后一次
          const seenAdd = new Map<string, RecentAdd>();
          intakeLog
            .slice()
            .sort((a, b) => b.ts - a.ts)
            .forEach((e) => {
              if (e.src === 'dish' && e.dishId) {
                const k = `dish:${e.dishId}`;
                if (seenAdd.has(k) || !dishes.some((d) => d.id === e.dishId)) return;
                seenAdd.set(k, { key: k, kind: 'dish', name: e.name, g: e.g, kcal: e.kcal, ts: e.ts, dishId: e.dishId });
                return;
              }
              if (e.src === 'recipe' && e.recipeId) {
                const k = `recipe:${e.recipeId}`;
                if (seenAdd.has(k)) return;
                const rk = allCnRecipeList.some((r) => r.id === e.recipeId)
                  ? ('cn' as const)
                  : allToastRecipeList.some((r) => r.id === e.recipeId)
                    ? ('toast' as const)
                    : null;
                if (!rk) return;
                seenAdd.set(k, {
                  key: k,
                  kind: 'recipe',
                  name: e.name,
                  g: e.g,
                  kcal: e.kcal,
                  ts: e.ts,
                  recipeId: e.recipeId,
                  recipeKind: rk,
                });
                return;
              }
              if (e.ingKey) {
                const k = `ing:${e.ingKey}`;
                if (seenAdd.has(k)) return;
                const ik = CN_LIB[e.ingKey] ? ('cn' as const) : TOAST_LIB[e.ingKey] ? ('toast' as const) : null;
                if (!ik) return;
                seenAdd.set(k, {
                  key: k,
                  kind: 'ing',
                  name: e.name,
                  g: e.g,
                  kcal: e.kcal,
                  ts: e.ts,
                  k_id: e.ingKey,
                  ingKind: ik,
                });
              }
            });
          // 新建的食材 / 成品也要进「最近添加」：id 末尾带毫秒时间戳，按它参与排序
          const tsFromId = (raw: string) => {
            const m = String(raw).match(/(\d{12,})/);
            return m ? Number(m[1]) : 0;
          };
          const pushLibIng = (kind: 'cn' | 'toast', k_id: string, n: string, c: number, p: number, f: number) => {
            const k = `ing:${k_id}`;
            if (seenAdd.has(k)) return;
            seenAdd.set(k, {
              key: k,
              kind: 'ing',
              name: n,
              g: 100,
              kcal: Math.round(c * 4 + p * 4 + f * 9),
              ts: tsFromId(k_id),
              k_id,
              ingKind: kind,
            });
          };
          cnLibCustom.forEach((i) => pushLibIng('cn', i.k_id, i.n, i.c, i.p, i.f));
          toastLibCustom.forEach((i) => pushLibIng('toast', i.k_id, i.n, i.c, i.p, i.f));
          dishes.forEach((d) => {
            const k = `dish:${d.id}`;
            if (seenAdd.has(k)) return;
            seenAdd.set(k, {
              key: k,
              kind: 'dish',
              name: d.name,
              g: 100,
              kcal: Math.round(d.kcal),
              ts: d.createdAt || tsFromId(d.id),
              dishId: d.id,
            });
          });
          const recentAdds = Array.from(seenAdd.values()).sort((a, b) => b.ts - a.ts).slice(0, 50);
          const openAdd = (r: RecentAdd) => {
            if (r.kind === 'dish' && r.dishId) {
              setDishGramsTarget({
                dishId: r.dishId,
                g: lastIntakeG(`dish:${r.dishId}`, String(r.g || 100)),
                meal: intakeAddMeal,
              });
              return;
            }
            if (r.kind === 'recipe' && r.recipeId && r.recipeKind) {
              setRecipeGramsTarget({
                kind: r.recipeKind,
                id: r.recipeId,
                g: lastIntakeG(`recipe:${r.recipeKind}:${r.recipeId}`, String(r.g || 100)),
                meal: intakeAddMeal,
              });
              return;
            }
            if (r.kind === 'ing' && r.k_id && r.ingKind) {
              setIngPickKind(r.ingKind);
              setIngGramsTarget({
                kind: r.ingKind,
                k_id: r.k_id,
                g: lastIntakeG(`ing:${r.ingKind}:${r.k_id}`, String(r.g || 100)),
                meal: intakeAddMeal,
              });
            }
          };
          const addEntries = [
            {
              id: 'dish' as const,
              label: '从成品',
              sub: '成品熟重',
              n: dishes.length,
              icon: <UtensilsCrossed className="h-6 w-6" />,
            },
            {
              id: 'recipe' as const,
              label: '从配方',
              sub: '已存配方',
              n: allCnRecipeList.length + allToastRecipeList.length,
              icon: <BookOpen className="h-6 w-6" />,
            },
            {
              id: 'ing' as const,
              label: '从食材',
              sub: '食材库',
              n: Object.keys(CN_LIB).length + Object.keys(TOAST_LIB).length,
              icon: <Package className="h-6 w-6" />,
            },
          ];
          // 这一页自带全域搜索：一次搜遍 成品熟重 / 配方 / 中餐食材 / 烘焙原料
          const aq = intakeAddQuery.trim().toLowerCase();
          const searchingAll = aq.length > 0;
          const hitDishes = searchingAll
            ? dishes.filter((d) => String(d.name || '').toLowerCase().includes(aq)).slice(0, 20)
            : [];
          const hitRecipes = searchingAll
            ? [
                ...allCnRecipeList
                  .filter((r) => String(r.name || '').toLowerCase().includes(aq))
                  .map((r) => ({ r, kind: 'cn' as const, kindLabel: '中餐' })),
                ...allToastRecipeList
                  .filter((r) => String(r.name || '').toLowerCase().includes(aq))
                  .map((r) => ({ r, kind: 'toast' as const, kindLabel: '烘焙' })),
              ].slice(0, 20)
            : [];
          const hitIngs = searchingAll
            ? [
                ...Object.values(CN_LIB as Record<string, any>)
                  .filter(
                    (ing: any) =>
                      ing.cat !== DISH_ING_CAT &&
                      !CN_HIDDEN_KEYS.has(ing.k_id) &&
                      (String(ing.n || '').toLowerCase().includes(aq) ||
                        String(ing.cat || '').toLowerCase().includes(aq))
                  )
                  .map((ing: any) => ({ ing, kind: 'cn' as const, kindLabel: '中餐食材' })),
                ...Object.values(TOAST_LIB as Record<string, any>)
                  .filter(
                    (ing: any) =>
                      ing.cat !== DISH_ING_CAT &&
                      (String(ing.n || '').toLowerCase().includes(aq) ||
                        String(ing.cat || '').toLowerCase().includes(aq))
                  )
                  .map((ing: any) => ({ ing, kind: 'toast' as const, kindLabel: '烘焙原料' })),
              ].slice(0, 30)
            : [];
          const hitTotal = hitDishes.length + hitRecipes.length + hitIngs.length;
          const openHitDish = (d: any) =>
            setDishGramsTarget({ dishId: d.id, g: lastIntakeG(`dish:${d.id}`), meal: intakeAddMeal });
          const openHitRecipe = (kind: 'cn' | 'toast', r: any) =>
            setRecipeGramsTarget({ kind, id: r.id, g: lastIntakeG(`recipe:${kind}:${r.id}`), meal: intakeAddMeal });
          const openHitIng = (kind: 'cn' | 'toast', ing: any) => {
            setIngPickKind(kind);
            setIngGramsTarget({ kind, k_id: ing.k_id, g: lastIntakeG(`ing:${kind}:${ing.k_id}`), meal: intakeAddMeal });
          };
          return (
            <div className="rm-full-overlay fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[#F8FAFC]">
              <div className="flex shrink-0 items-center gap-1  bg-white px-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
                <button
                  type="button"
                  onClick={closeAdd}
                  className="inline-flex shrink-0 cursor-pointer items-center rounded-lg px-1.5 py-1 text-[#0F172A] transition-transform active:scale-95"
                  aria-label="返回摄入页"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-[#0F172A]">记进{addMealLabel}</div>
                </div>
              </div>
              <div className="shrink-0 px-3 pb-1 pt-2">
                <div className="flex items-center gap-1.5 rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5">
                  <Search className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                  <input
                    type="text"
                    value={intakeAddQuery}
                    onChange={(e) => setIntakeAddQuery(e.target.value)}
                    placeholder="全域搜索：成品、配方、食材一起搜"
                    className="min-w-0 flex-1 bg-transparent text-sm text-[#0F172A] focus:outline-none"
                    title="不用先进某个库，直接搜名字"
                  />
                  {intakeAddQuery.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIntakeAddQuery('')}
                      className="shrink-0 cursor-pointer text-[#94A3B8]"
                      title="清空搜索"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="shrink-0 px-3 pb-0 pt-1">
                <div className="grid grid-cols-3 gap-2">
                  {addEntries.map((en) => (
                    <button
                      key={en.id}
                      type="button"
                      onClick={() => {
                        setPickMeal(intakeAddMeal);
                        setPickTab(en.id);
                        setIngPickQuery('');
                      }}
                      className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl  bg-white px-2 py-3 text-center shadow-sm transition-transform active:scale-[0.98]"
                      title={`从${en.sub}挑一样记进${addMealLabel}`}
                    >
                      <span className="text-[#2563EB]">{en.icon}</span>
                      <span className="text-xs font-bold text-[#0F172A]">{en.label}</span>
                      <span className="text-[10px] font-semibold tabular-nums text-[#94A3B8]">{en.n}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="shrink-0 px-3 pt-1">
                <div className="flex items-center justify-between gap-2 rounded-t-2xl bg-white px-3.5 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[#0F172A]">
                      {searchingAll ? '全域搜索' : '最近添加'}
                    </div>

                  </div>
                  <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-[#F1F5F9] p-0.5">
                    {([
                      { id: 'recent' as const, label: '最近添加' },
                      { id: 'kind' as const, label: '类型排序' },
                    ]).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRecentSort(opt.id)}
                        className={`cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-bold transition-colors ${
                          recentSort === opt.id
                            ? 'bg-white text-[#0F172A] shadow-sm'
                            : 'text-[#94A3B8]'
                        }`}
                        title={opt.id === 'recent' ? '按最近一次记录排序' : '按 成品 / 配方 / 食材 分组'}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6 pt-0">

                {searchingAll && (
                  <div className="overflow-hidden rounded-b-2xl  bg-white">
                    {hitTotal === 0 && (
                      <p className="px-3.5 py-6 text-center text-[11px] text-[#94A3B8]">
                        三个库都没找到「{intakeAddQuery.trim()}」
                      </p>
                    )}
                    {recentSort === 'kind' && hitDishes.length > 0 && (
                      <div className="bg-[#F8FAFC] px-3.5 py-1 text-[10px] font-bold text-[#64748B]">
                        成品 {hitDishes.length}
                      </div>
                    )}
                    {hitDishes.map((d) => (
                      <div key={`sd_${d.id}`} className="flex items-center gap-2.5  px-3.5 py-2.5">
                        <button type="button" onClick={() => openHitDish(d)} className="min-w-0 flex-1 cursor-pointer text-left">
                          <span className="flex min-w-0 items-center gap-1">
                            <span className="shrink-0 rounded bg-[#E2E8F0] px-1 text-[9px] font-bold text-[#475569]">成品</span>
                            <span className="truncate text-sm font-bold text-[#0F172A]">{d.name}</span>
                          </span>
                          <span className="mt-0.5 block text-[11px] font-semibold tabular-nums text-[#94A3B8]">
                            {fmtInt(d.kcal)} kcal / 100g
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openHitDish(d)}
                          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB] transition-transform active:scale-95"
                          title={`把「${d.name}」记进${addMealLabel}`}
                        >
                          <Plus className="h-4 w-4" strokeWidth={3} />
                        </button>
                      </div>
                    ))}
                    {recentSort === 'kind' && hitRecipes.length > 0 && (
                      <div className="bg-[#F8FAFC] px-3.5 py-1 text-[10px] font-bold text-[#64748B]">
                        配方 {hitRecipes.length}
                      </div>
                    )}
                    {hitRecipes.map(({ r, kind, kindLabel }) => {
                      const per = recipePer100(
                        kind,
                        ((r as any).items || []) as { key: string; g: number }[],
                        kind === 'cn' ? ((r as any).cookedW || 0) : 0,
                        kind === 'toast' ? ((r as any).prefs || []) : []
                      );
                      return (
                        <div key={`sr_${kind}_${r.id}`} className="flex items-center gap-2.5  px-3.5 py-2.5">
                          <button type="button" onClick={() => openHitRecipe(kind, r)} className="min-w-0 flex-1 cursor-pointer text-left">
                            <span className="flex min-w-0 items-center gap-1">
                              <span className="shrink-0 rounded bg-[#DBEAFE] px-1 text-[9px] font-bold text-[#2563EB]">配方</span>
                              <span className="truncate text-sm font-bold text-[#0F172A]">{r.name}</span>
                            </span>
                            <span className="mt-0.5 block text-[11px] font-semibold tabular-nums text-[#94A3B8]">
                              {kindLabel} · {fmtInt(per.kcal)} kcal / 100g
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openHitRecipe(kind, r)}
                            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB] transition-transform active:scale-95"
                            title={`把「${r.name}」记进${addMealLabel}`}
                          >
                            <Plus className="h-4 w-4" strokeWidth={3} />
                          </button>
                        </div>
                      );
                    })}
                    {recentSort === 'kind' && hitIngs.length > 0 && (
                      <div className="bg-[#F8FAFC] px-3.5 py-1 text-[10px] font-bold text-[#64748B]">
                        食材 {hitIngs.length}
                      </div>
                    )}
                    {hitIngs.map(({ ing, kind, kindLabel }) => (
                      <div key={`si_${kind}_${ing.k_id}`} className="flex items-center gap-2.5  px-3.5 py-2.5">
                        <button type="button" onClick={() => openHitIng(kind, ing)} className="min-w-0 flex-1 cursor-pointer text-left">
                          <span className="flex min-w-0 items-center gap-1">
                            <span className="shrink-0 rounded bg-[#F1F5F9] px-1 text-[9px] font-bold text-[#475569]">食材</span>
                            <span className="truncate text-sm font-bold text-[#0F172A]">{ing.n}</span>
                          </span>
                          <span className="mt-0.5 block text-[11px] font-semibold tabular-nums text-[#94A3B8]">
                            {kindLabel} · {fmtInt(ingKcalPer100(ing))} kcal / 100g
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openHitIng(kind, ing)}
                          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#E6F0FF] text-[#2563EB] transition-transform active:scale-95"
                          title={`把「${ing.n}」记进${addMealLabel}`}
                        >
                          <Plus className="h-4 w-4" strokeWidth={3} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {!searchingAll && (
                <div className="overflow-hidden rounded-b-2xl  bg-white">
                  {recentAdds.length === 0 ? (
                    <p className="px-3.5 py-6 text-center text-[11px] text-[#94A3B8]">还没有记录，先从上面挑一样试试</p>
                  ) : (
                    (() => {
                      const row = (r: RecentAdd) => (
                        <div
                          key={r.key}
                          className="flex items-center gap-2 px-3.5 py-1.5 last:border-b-0"
                        >
                          <button type="button" onClick={() => openAdd(r)} className="min-w-0 flex-1 cursor-pointer text-left">
                            <span className="block truncate text-[13px] font-semibold text-[#0F172A]">{r.name}</span>
                            <span className="mt-px block text-[8.5px] font-semibold tabular-nums text-[#475569]">
                              {fmtInt(r.kcal)} kcal / {fmt01(r.g)} g
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdd(r)}
                            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB] transition-transform active:scale-95"
                            title={`把「${r.name}」记进${addMealLabel}`}
                          >
                            <Plus className="h-4 w-4" strokeWidth={3} />
                          </button>
                        </div>
                      );
                      if (recentSort === 'kind') {
                        return (['dish', 'recipe', 'ing'] as const).map((gk) => {
                          const rows = recentAdds.filter((r) => r.kind === gk);
                          if (rows.length === 0) return null;
                          const label = gk === 'dish' ? '成品' : gk === 'recipe' ? '配方' : '食材';
                          return (
                            <div key={gk}>
                              <div className="bg-[#F8FAFC] px-3.5 py-1 text-[10px] font-bold text-[#64748B]">{label}</div>
                              {rows.map(row)}
                            </div>
                          );
                        });
                      }
                      return recentAdds.map(row);
                    })()
                  )}
                </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* ---------------- MODAL: DISH CUSTOM (成品库手动添加 / 编辑营养) ---------------- */}
        {dishDraft &&
          (() => {
            const num = (s: string) => {
              const v = parseFloat(s);
              return Number.isFinite(v) && v > 0 ? v : 0;
            };
            const dC = num(dishDraft.c);
            const dP = num(dishDraft.p);
            const dF = num(dishDraft.f);
            // 填了总熟重就按「整份」口径输入：输入的碳蛋脂/热量 ÷ (熟重/100) 才是每 100g
            const baseW = num(dishDraft.cookedW);
            const usePortion = baseW > 0;
            const divisor = usePortion ? baseW / 100 : 1;
            const kcalIn = num(dishDraft.kcal);
            const estKcal = Math.round((dC * 4 + dP * 4 + dF * 9) * 10) / 10; // 当前口径（整份）下的估算
            const per100 = {
              kcal: Math.round(((kcalIn > 0 ? kcalIn : estKcal) / divisor) * 10) / 10,
              c: Math.round((dC / divisor) * 10) / 10,
              p: Math.round((dP / divisor) * 10) / 10,
              f: Math.round((dF / divisor) * 10) / 10,
            };
            const isEdit = !!dishDraft.id;
            const closeDraft = () => {
              setDishDraft(null);
              // 从选料弹窗里新建成品就留在选料弹窗，别把底下的页签跳到食材库
              if (!pickTab) {
                setTab('pantry');
                setPantrySub('dish');
              }
            };
            const mainFields = [
              { key: 'kcal' as const, label: '热量', unit: 'kcal' },
              { key: 'c' as const, label: '碳水', unit: 'g' },
              { key: 'p' as const, label: '蛋白', unit: 'g' },
              { key: 'f' as const, label: '脂肪', unit: 'g' },
            ];
            const extraFields = [
              { key: 'na' as const, label: '钠', unit: 'mg' },
              { key: 'fb' as const, label: '膳食纤维', unit: 'g' },
              { key: 'ca' as const, label: '钙', unit: 'mg' },
              { key: 'fe' as const, label: '铁', unit: 'mg' },
              { key: 'zn' as const, label: '锌', unit: 'mg' },
              { key: 'k' as const, label: '钾', unit: 'mg' },
              { key: 'mgo' as const, label: '镁', unit: 'mg' },
              { key: 'vc' as const, label: '维C', unit: 'mg' },
            ];
            return (
              <div className="rm-full-overlay fixed inset-0 z-[68] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
                <div className="flex shrink-0 items-center gap-1  bg-white px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
                  <button
                    type="button"
                    onClick={closeDraft}
                    className="inline-flex shrink-0 items-center rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
                    aria-label="返回食材库"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-[#0F172A]">{isEdit ? '编辑成品营养' : '手动添加成品'}</div>
                    <p className="mt-0.5 truncate text-[10px] text-[#64748B]">{dishDraft.name.trim() || '成品熟重 · 每 100g 营养'}</p>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-2.5">
                <div className="space-y-2.5">
                  <p className="text-[10px] leading-snug text-[#94A3B8]">
                    {usePortion
                      ? `先填总熟重，再按整份（${fmt01(baseW)}g）填热量和碳蛋脂，下面自动折成每 100g；钠、纤维与微量元素同样按整份填。`
                      : '按每 100g 熟重填。热量与碳蛋脂至少填一项：热量留空时按 4/4/9 自动估算；也可以先填下面的总熟重，改成按整份填。'}
                  </p>
                  <label className="block">
                    <span className="text-[10px] font-semibold text-[#475569]">成品名 *</span>
                    <input
                      type="text"
                      value={dishDraft.name}
                      onChange={(e) => setDishDraft({ ...dishDraft, name: e.target.value })}
                      placeholder="例如：自制鸡胸肉丸"
                      className="mt-0.5 w-full rounded-xl  bg-[#F1F5F9] px-3 py-2 text-sm font-bold text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </label>
                  <div>
                    <span className="text-[10px] font-semibold text-[#475569]">类型</span>
                    <div className="mt-1 inline-flex rounded-lg  bg-[#F1F5F9] p-0.5">
                      {([
                        { v: 'cn' as const, label: '中餐', on: 'bg-[#2563EB] text-white' },
                        { v: 'toast' as const, label: '烘焙', on: 'bg-[#1D4ED8] text-white' },
                      ]).map((o) => (
                        <button
                          key={o.v}
                          type="button"
                          onClick={() => setDishDraft({ ...dishDraft, kind: o.v })}
                          className={`rounded-md px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                            dishDraft.kind === o.v ? o.on : 'text-[#475569] hover:bg-[#F1F5F9]'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-bold text-[#475569]">{usePortion ? `整份 ${fmt01(baseW)}g 的营养` : '每 100g 的营养'}</span>
                    {usePortion && <span className="text-[9px] font-bold text-[#2563EB]">保存时自动折成每 100g</span>}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {mainFields.map((f) => (
                      <label key={f.key} className="block">
                        <span className="block text-[10px] font-semibold text-[#475569]">{f.label}</span>
                        <input
                          type="number"
                          step="0.1"
                          inputMode="decimal"
                          value={dishDraft[f.key]}
                          onChange={(e) => setDishDraft({ ...dishDraft, [f.key]: e.target.value })}
                          placeholder={f.key === 'kcal' ? '自动' : '0'}
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1.5 text-right text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                        />
                        <span className="mt-0.5 block text-right text-[9px] font-semibold text-[#94A3B8]">{f.unit}</span>
                      </label>
                    ))}
                  </div>
                  <p className="text-[10px] leading-snug tabular-nums text-[#475569]">
                    {usePortion ? (
                      <>
                        折算每 100g：<b className="text-[#0F172A]">{fmt01(per100.kcal)} kcal</b> · 碳 {fmt01(per100.c)} · 蛋 {fmt01(per100.p)} · 脂 {fmt01(per100.f)}
                        {kcalIn > 0 ? '（用你手填的热量）' : '（热量留空，按 4/4/9 估算）'}
                      </>
                    ) : (
                      <>
                        按 4/4/9 估算：<b className="text-[#0F172A]">{fmt01(estKcal)} kcal/100g</b>
                        {kcalIn > 0 ? ` · 手填热量优先（${fmt01(kcalIn)}）` : ' · 热量留空即用这个值'}
                      </>
                    )}
                  </p>
                  <label className="block">
                    <span className="text-[10px] font-semibold text-[#475569]">整份总熟重 g（填了就按整份填营养，自动折每 100g）</span>
                    <input
                      type="number"
                      step="1"
                      inputMode="decimal"
                      value={dishDraft.cookedW}
                      onChange={(e) => setDishDraft({ ...dishDraft, cookedW: e.target.value })}
                      placeholder="例如：1185"
                      className="mt-0.5 w-full rounded-xl  bg-[#F1F5F9] px-3 py-1.5 text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </label>
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-bold text-[#475569]">备选营养数据{usePortion ? '（按整份填）' : '（每 100g）'}</span>
                      <span className="text-[9px] font-semibold text-[#94A3B8]">选填</span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {extraFields.map((f) => (
                        <label key={f.key} className="block">
                          <span className="block text-[10px] font-semibold text-[#475569]">{f.label} ({f.unit})</span>
                          <input
                            type="number"
                            step="0.1"
                            inputMode="decimal"
                            value={dishDraft[f.key]}
                            onChange={(e) => setDishDraft({ ...dishDraft, [f.key]: e.target.value })}
                            placeholder="0"
                            className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1 text-right text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
                </div>
                <div className="flex shrink-0 items-center gap-2  bg-white px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))]">
                    {isEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = dishes.find((x) => x.id === dishDraft.id);
                          if (target) deleteDish(target);
                          setDishDraft(null);
                          if (!pickTab) {
                            setTab('pantry');
                            setPantrySub('dish');
                          }
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg  bg-[#FEE2E2] px-3 py-1.5 text-xs font-bold text-[#B91C1C] active:scale-95 transition-transform cursor-pointer"
                        title="删除这个成品"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        删除
                      </button>
                    )}
                    <div className="flex-1" />
                    <button
                      type="button"
                      onClick={closeDraft}
                      className="rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const name = dishDraft.name.trim();
                        if (!name) {
                          showToast('先填成品名');
                          return;
                        }
                        if (per100.kcal <= 0 && dC + dP + dF <= 0) {
                          showToast('热量或碳蛋脂至少填一项');
                          return;
                        }
                        const item: DishItem = {
                          id: dishDraft.id || `d_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          name,
                          kind: dishDraft.kind,
                          createdAt: dishDraft.createdAt || Date.now(),
                          cookedW: Math.round(num(dishDraft.cookedW) * 10) / 10,
                          kcal: per100.kcal,
                          c: per100.c,
                          p: per100.p,
                          f: per100.f,
                        };
                        // 备选营养同样按当前口径输入，统一折成每 100g
                        const na = num(dishDraft.na) / divisor;
                        const fb = num(dishDraft.fb) / divisor;
                        const ca = num(dishDraft.ca) / divisor;
                        const fe = num(dishDraft.fe) / divisor;
                        const zn = num(dishDraft.zn) / divisor;
                        const kk = num(dishDraft.k) / divisor;
                        const mgo = num(dishDraft.mgo) / divisor;
                        const vc = num(dishDraft.vc) / divisor;
                        if (na) item.na = dishRound2(na);
                        if (fb) item.fb = dishRound2(fb);
                        if (ca) item.ca = dishRound2(ca);
                        if (fe) item.fe = dishRound2(fe);
                        if (zn) item.zn = dishRound2(zn);
                        if (kk) item.k = dishRound2(kk);
                        if (mgo) item.mgo = dishRound2(mgo);
                        if (vc) item.vc = dishRound2(vc);
                        setDishes((prev) => (dishDraft.id ? prev.map((x) => (x.id === dishDraft.id ? item : x)) : [item, ...prev]));
                        setDishDraft(null);
                        // 保存后停在「食材库 → 成品熟重」；从选料弹窗进来的就留在弹窗里接着挑
                        if (!pickTab) {
                          setTab('pantry');
                          setPantrySub('dish');
                        }
                        showToast(
                          isEdit
                            ? '已更新成品营养'
                            : usePortion
                              ? `已添加「${name}」：整份 ${fmt01(baseW)}g 折成 ${fmt01(per100.kcal)} kcal/100g`
                              : `已添加成品「${name}」`
                        );
                      }}
                      className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                    >
                      保存
                    </button>
                </div>
              </div>
            );
          })()}

        {/* ---------------- MODAL: DISH GRAMS (填实际摄入量) ---------------- */}
        {dishGramsTarget && (() => {
          const dish = dishes.find((d) => d.id === dishGramsTarget.dishId);
          if (!dish) return null;
          const t = dishGramsTarget;
          const g = Math.max(0, parseFloat(t.g) || 0);
          const ratio = g / 100;
          const mealLabel = t.meal ? MEAL_ORDER.find((x) => x.id === t.meal)?.label || '' : '';
          return (
            <GramPad
              title="记入"
              name={dish.name}
              sub={`${dish.kind === 'cn' ? '中餐' : '烘焙'}${mealLabel ? ` · ${mealLabel}` : ''}`}
              value={t.g}
              onChange={(v) => setDishGramsTarget({ ...t, g: v })}
              onCancel={() => { setDishGramsTarget(null); setPickMeal(null); }}
              onConfirm={() => {
                if (!(g > 0)) { showToast('先填克数'); return; }
                const entry: IntakeEntry = {
                  id: `i_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  date: intakeDate,
                  ts: entryTsForDate(intakeDate),
                  name: dish.name,
                  g,
                  kcal: dish.kcal * ratio,
                  c: dish.c * ratio,
                  p: dish.p * ratio,
                  f: dish.f * ratio,
                  na: (dish.na || 0) * ratio,
                  fb: (dish.fb || 0) * ratio,
                  ca: (dish.ca || 0) * ratio,
                  fe: (dish.fe || 0) * ratio,
                  zn: (dish.zn || 0) * ratio,
                  k: (dish.k || 0) * ratio,
                  mgo: (dish.mgo || 0) * ratio,
                  vc: (dish.vc || 0) * ratio,
                  src: 'dish',
                  dishId: dish.id,
                  meal: t.meal,
                };
                pushIntakeUndo(`记入「${dish.name} ${fmt01(g)}g」`);
                setIntakeLog((prev) => [...prev, entry]);
                rememberIntakeG(`dish:${dish.id}`, g);
                setDishGramsTarget(null);
                setPickMeal(null);
                setIntakeAddMeal(null);
                if (tab === 'me' || tab === 'catalog') setTab('intake');
                showToast(`已记入${mealLabel} ${dish.name} ${fmt01(g)}g`);
              }}
              per100={{ kcal: dish.kcal, c: dish.c, p: dish.p, f: dish.f }}
              delta="add"
              baseTotals={intakeDayTotals}
              targets={intakeGoal}
              hint={mealLabel ? `记入${mealLabel}` : undefined}
            />
          );
        })()}

        {/* ---------------- MODAL: UNIFIED PICKER (成品熟重 / 配方 / 食材 三页签 + 各带搜索) ---------------- */}
        {pickTab && (() => {
          const q = ingPickQuery.trim().toLowerCase();
          const closePick = () => { setPickTab(null); setPickMeal(null); setIngPickQuery(''); };
          const mealLabel = MEAL_ORDER.find((m) => m.id === pickMeal)?.label ?? '';
          // 最近选择：取摄入记录里最后一次用它的时间（成品 dish:<id> / 配方 recipe:<id> / 食材 ing:<key>）
          const recentMap: Record<string, number> = {};
          intakeLog.forEach((e) => {
            const k =
              e.src === 'dish' && e.dishId
                ? `dish:${e.dishId}`
                : e.src === 'recipe' && e.recipeId
                  ? `recipe:${e.recipeId}`
                  : e.ingKey
                    ? `ing:${e.ingKey}`
                    : '';
            if (!k) return;
            if (!recentMap[k] || e.ts > recentMap[k]) recentMap[k] = e.ts;
          });
          // 排序口径：recent = 最近选择优先，没用过的按添加时间；time = 纯添加时间倒序
          const cmpPick = (aKey: string, aTime: number, bKey: string, bTime: number) => {
            if (pickSort === 'recent') {
              const d = (recentMap[bKey] || 0) - (recentMap[aKey] || 0);
              if (d !== 0) return d;
            }
            return bTime - aTime;
          };
          const dishGroups = ([
            ['cn', '中餐'],
            ['toast', '烘焙'],
          ] as const).map(([k, label]) => ({
            key: k,
            label,
            list: dishes
              .filter((d) => d.kind === k && (!q || d.name.toLowerCase().includes(q)))
              .slice()
              .sort((a, b) => cmpPick(`dish:${a.id}`, a.createdAt, `dish:${b.id}`, b.createdAt)),
          }));
          const dishHit = dishGroups.reduce((n, g) => n + g.list.length, 0);
          const recipeGroups = [
            { kind: 'cn' as const, label: '中餐', list: allCnRecipeList as (CnRecipe | ToastRecipe)[] },
            { kind: 'toast' as const, label: '烘焙', list: allToastRecipeList as (CnRecipe | ToastRecipe)[] },
          ]
            .map((g) => ({
              ...g,
              list: g.list
                .filter((r) => !q || String(r.name || '').toLowerCase().includes(q))
                .slice()
                .sort((a, b) =>
                  cmpPick(`recipe:${a.id}`, (a as any).createdAt || 0, `recipe:${b.id}`, (b as any).createdAt || 0)
                ),
            }))
            .filter((g) => g.list.length > 0);
          const recipeHit = recipeGroups.reduce((n, g) => n + g.list.length, 0);
          const lib = (ingPickKind === 'cn' ? CN_LIB : TOAST_LIB) as Record<string, any>;
          const order: string[] = ingPickKind === 'cn' ? CN_CAT_ORDER : TOAST_CAT_ORDER;
          const ingAll = Object.values(lib).filter(
            (ing: any) =>
              (ingPickKind !== 'cn' || !CN_HIDDEN_KEYS.has(ing.k_id)) &&
              (!q ||
                String(ing.n || '').toLowerCase().includes(q) ||
                String(ing.cat || '').toLowerCase().includes(q))
          );
          const sortIngs = (list: any[]) =>
            pickSort === 'recent'
              ? list
                  .slice()
                  .sort(
                    (a, b) => (recentMap[`ing:${b.k_id}`] || 0) - (recentMap[`ing:${a.k_id}`] || 0)
                  )
              : list;
          const ingGroups: { cat: string; list: any[] }[] = order
            .map((cat) => ({ cat, list: sortIngs(ingAll.filter((ing: any) => ing.cat === cat)) }))
            .filter((gp) => gp.list.length > 0);
          const ingExtra = sortIngs(ingAll.filter((ing: any) => !order.includes(ing.cat)));
          if (ingExtra.length > 0) ingGroups.push({ cat: '其他', list: ingExtra });
          const searching = q.length > 0;
          // 全域搜索：输入关键词就一次搜遍 成品熟重 / 配方 / 中餐食材 / 烘焙原料，不用先选页签
          const searchDishes = searching
            ? dishGroups.flatMap((g) => g.list.map((d) => ({ d, kind: g.key, kindLabel: g.label })))
            : [];
          const searchRecipes = searching
            ? recipeGroups.flatMap((g) => g.list.map((r) => ({ r, kind: g.kind, kindLabel: g.label })))
            : [];
          const searchIngs = searching
            ? (
                [
                  { kind: 'cn' as const, kindLabel: '中餐食材', lib: CN_LIB as Record<string, any> },
                  { kind: 'toast' as const, kindLabel: '烘焙原料', lib: TOAST_LIB as Record<string, any> },
                ] as const
              ).flatMap((g2) =>
                Object.values(g2.lib as Record<string, any>)
                  .filter(
                    (ing: any) =>
                      // 成品熟重已并入食材库子分类，全域搜索里由「成品熟重」那一组负责，这里不重复列
                      ing.cat !== DISH_ING_CAT &&
                      (g2.kind !== 'cn' || !CN_HIDDEN_KEYS.has(ing.k_id)) &&
                      (!q ||
                        String(ing.n || '').toLowerCase().includes(q) ||
                        String(ing.cat || '').toLowerCase().includes(q))
                  )
                  .map((ing: any) => ({ ing, kind: g2.kind, kindLabel: g2.kindLabel }))
              )
            : [];
          const searchTotal = searchDishes.length + searchRecipes.length + searchIngs.length;
          const tabs = [
            { id: 'dish' as const, label: '成品熟重', n: dishes.length },
            { id: 'recipe' as const, label: '配方', n: allCnRecipeList.length + allToastRecipeList.length },
            { id: 'ing' as const, label: '食材', n: Object.keys(CN_LIB).length + Object.keys(TOAST_LIB).length },
          ];
          return (
            <div className="rm-full-overlay fixed inset-0 z-[65] flex flex-col bg-[#F8FAFC]">
              <div className="mx-auto flex h-full min-h-0 w-full max-w-xl flex-col px-3 pb-4 pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
                <div className="flex shrink-0 items-center gap-1 pb-1">
                  <button
                    type="button"
                    onClick={closePick}
                    className="inline-flex shrink-0 cursor-pointer items-center rounded-lg px-1.5 py-1 text-[#0F172A] transition-transform active:scale-95"
                    aria-label="关闭选料"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-[#0F172A]">
                      选一样{mealLabel ? `记进${mealLabel}` : '记入摄入'}
                    </div>
                    <p className="mt-0.5 truncate text-[10px] text-[#64748B]">成品熟重 / 配方 / 食材，可跨库挑</p>
                  </div>
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {tabs.map((tb) => (
                    <button
                      key={tb.id}
                      type="button"
                      onClick={() => { setPickTab(tb.id); setIngPickQuery(''); }}
                      className={`cursor-pointer rounded-xl px-2 py-1.5 text-xs font-bold ${
                        pickTab === tb.id ? 'bg-[#0F172A] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                      }`}
                      title={`切到${tb.label}（可跨库挑，不用退出弹窗）`}
                    >
                      {tb.label}{' '}
                      <span className="text-[10px] font-semibold opacity-70">{tb.n}</span>
                    </button>
                  ))}
                </div>
                {pickTab === 'ing' && (
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {([
                      ['cn', '中餐食材'],
                      ['toast', '烘焙原料'],
                    ] as const).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setIngPickKind(k)}
                        className={`cursor-pointer rounded-xl px-2 py-1 text-[11px] font-bold ${
                          ingPickKind === k ? 'bg-[#2563EB] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                        }`}
                        title={`食材库切到${label}`}
                      >
                        {label}{' '}
                        <span className="text-[10px] font-semibold opacity-70">
                          {Object.keys(k === 'cn' ? CN_LIB : TOAST_LIB).length}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-2 flex shrink-0 items-center gap-1.5">
                  <input
                    type="text"
                    value={ingPickQuery}
                    onChange={(e) => setIngPickQuery(e.target.value)}
                    placeholder="全域搜索：名称或分类..."
                    className="min-w-0 flex-1 rounded-xl  bg-[#F1F5F9] px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                    title="一次搜成品熟重、配方、中餐食材与烘焙原料"
                  />
                  <button
                    type="button"
                    onClick={() => setPickSort((s) => (s === 'recent' ? 'time' : 'recent'))}
                    className={`flex shrink-0 items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold transition cursor-pointer active:scale-[0.98] ${
                      pickSort === 'recent'
                        ? 'bg-[#0F172A] text-white'
                        : 'bg-[#DBEAFE] text-[#1D4ED8]'
                    }`}
                    title="点一下切换排序：最近选择 / 添加时间"
                  >
                    <ArrowUpDown className="h-3.5 w-3.5" />
                    {pickSort === 'recent' ? '最近选择' : '添加时间'}
                  </button>
                </div>
                <div className="mt-2 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                  {searching && (
                    <>
                      <div className="flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5 shadow-sm">
                        <Search className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                        <span className="text-[10px] font-bold text-[#475569]">全域搜索</span>
                        <span className="ml-auto text-[9px] font-semibold tabular-nums text-[#94A3B8]">
                          成品 {searchDishes.length} · 配方 {searchRecipes.length} · 食材 {searchIngs.length}
                        </span>
                      </div>
                      {searchTotal === 0 && (
                        <p className="py-6 text-center text-[11px] text-[#94A3B8]">
                          三个库都没找到「{ingPickQuery.trim()}」；也可以点上面的页签只翻某一类
                        </p>
                      )}
                      {searchDishes.length > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 px-0.5">
                            <span className="text-[10px] font-bold text-[#475569]">成品熟重</span>
                            <span className="text-[9px] font-semibold text-[#94A3B8]">{searchDishes.length}</span>
                            <div className="h-px flex-1 bg-[#E2E8F0]" />
                          </div>
                          {searchDishes.map(({ d, kindLabel }) => (
                            <button
                              key={`s_dish_${d.id}`}
                              type="button"
                              onClick={() => {
                                setDishGramsTarget({ dishId: d.id, g: lastIntakeG(`dish:${d.id}`), meal: pickMeal ?? undefined });
                                setPickTab(null);
                              }}
                              className="w-full cursor-pointer rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5 text-left active:scale-[0.99] transition-transform"
                              title="选这个成品，填实际吃了多少克"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex min-w-0 items-center gap-1">
                                  <span className="shrink-0 rounded bg-[#E2E8F0] px-1 text-[9px] font-bold text-[#475569]">成品</span>
                                  <span className="min-w-0 truncate text-xs font-bold text-[#0F172A]">{d.name}</span>
                                </span>
                                <span className="shrink-0 text-[10px] font-bold tabular-nums text-[#2563EB]">{fmtInt(d.kcal)} kcal</span>
                              </div>
                              <div className="text-[10px] font-semibold tabular-nums text-[#475569]">
                                {kindLabel} · 每 100g 碳 {fmt01(d.c)} · 蛋 {fmt01(d.p)} · 脂 {fmt01(d.f)}
                                {d.cookedW > 0 && <span className="ml-1 text-[#94A3B8]">熟重 {fmtInt(d.cookedW)}g</span>}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchRecipes.length > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 px-0.5">
                            <span className="text-[10px] font-bold text-[#475569]">配方</span>
                            <span className="text-[9px] font-semibold text-[#94A3B8]">{searchRecipes.length}</span>
                            <div className="h-px flex-1 bg-[#E2E8F0]" />
                          </div>
                          {searchRecipes.map(({ r, kind, kindLabel }) => {
                            const per = recipePer100(
                              kind,
                              (r.items || []) as { key: string; g: number }[],
                              kind === 'cn' ? ((r as CnRecipe).cookedW || 0) : 0,
                              kind === 'toast' ? ((r as ToastRecipe).prefs || []) : []
                            );
                            return (
                              <button
                                key={`s_recipe_${kind}_${r.id}`}
                                type="button"
                                onClick={() => {
                                  setRecipeGramsTarget({ kind, id: r.id, g: lastIntakeG(`recipe:${kind}:${r.id}`), meal: pickMeal ?? undefined });
                                  setPickTab(null);
                                }}
                                className="w-full cursor-pointer rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5 text-left active:scale-[0.99] transition-transform"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex min-w-0 items-center gap-1">
                                    <span className="shrink-0 rounded bg-[#DBEAFE] px-1 text-[9px] font-bold text-[#2563EB]">配方</span>
                                    <span className="min-w-0 truncate text-xs font-bold text-[#0F172A]">{r.name}</span>
                                  </span>
                                  <span className="shrink-0 text-[10px] font-bold tabular-nums text-[#2563EB]">{fmtInt(per.kcal)} kcal</span>
                                </div>
                                <div className="text-[10px] font-semibold tabular-nums text-[#475569]">
                                  {kindLabel} · 每 100g 碳 {fmt01(per.c)} · 蛋 {fmt01(per.p)} · 脂 {fmt01(per.f)} · 整份 {fmtInt(per.baseW)}g
                                  {per.est ? (kind === 'cn' ? '（按出成率估熟重）' : '（按 88% 出成估算）') : ''}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {searchIngs.length > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 px-0.5">
                            <span className="text-[10px] font-bold text-[#475569]">食材</span>
                            <span className="text-[9px] font-semibold text-[#94A3B8]">{searchIngs.length}</span>
                            <div className="h-px flex-1 bg-[#E2E8F0]" />
                          </div>
                          {searchIngs.map(({ ing, kind, kindLabel }) => (
                            <button
                              key={`s_ing_${kind}_${ing.k_id}`}
                              type="button"
                              onClick={() => {
                                setIngPickKind(kind);
                                setIngGramsTarget({ kind, k_id: ing.k_id, g: lastIntakeG(`ing:${kind}:${ing.k_id}`), meal: pickMeal ?? undefined });
                                setPickTab(null);
                              }}
                              className="w-full cursor-pointer rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5 text-left active:scale-[0.99] transition-transform"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex min-w-0 items-center gap-1">
                                  <span className="shrink-0 rounded bg-[#F1F5F9] px-1 text-[9px] font-bold text-[#475569]">食材</span>
                                  <span className="min-w-0 truncate text-xs font-bold text-[#0F172A]">{ing.n}</span>
                                </span>
                                <span className="shrink-0 text-[10px] font-bold tabular-nums text-[#2563EB]">{fmtInt(ingKcalPer100(ing))} kcal</span>
                              </div>
                              <div className="text-[10px] font-semibold tabular-nums text-[#475569]">
                                {kindLabel}
                                {ing.cat ? ` · ${ing.cat}` : ''} · 每 100g 碳 {fmt01(ing.c || 0)} · 蛋 {fmt01(ing.p || 0)} · 脂 {fmt01(ing.f || 0)}
                                {(ing.na || 0) > 0 && <span className="ml-1 text-[#94A3B8]">钠 {fmtInt(ing.na)}mg</span>}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  {!searching && pickTab === 'dish' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDishDraft(emptyDishDraft())}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl  border-[#2563EB] bg-[#DBEAFE] py-2 text-sm font-bold text-[#2563EB] active:scale-[0.99] transition-transform cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        手动添加成品
                      </button>
                      {dishHit === 0 && (
                        <p className="py-6 text-center text-[11px] text-[#94A3B8]">
                          {dishes.length === 0 ? '成品库还是空的，先用「手动添加成品」存一个' : '没找到匹配的成品熟重'}
                        </p>
                      )}
                      {dishGroups.map((g) =>
                        g.list.length === 0 ? null : (
                          <div key={g.key} className="space-y-1">
                            <div className="flex items-center gap-1.5 px-0.5">
                              <span className="text-[10px] font-bold text-[#475569]">{g.label}</span>
                              <span className="text-[9px] font-semibold text-[#94A3B8]">{g.list.length}</span>
                              <div className="h-px flex-1 bg-[#E2E8F0]" />
                            </div>
                            {g.list.map((d) => (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => {
                                  setDishGramsTarget({ dishId: d.id, g: lastIntakeG(`dish:${d.id}`), meal: pickMeal ?? undefined });
                                  setPickTab(null);
                                }}
                                className="w-full cursor-pointer rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5 text-left active:scale-[0.99] transition-transform"
                                title="选这个成品，填实际吃了多少克"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="min-w-0 truncate text-xs font-bold text-[#0F172A]">{d.name}</span>
                                  <span className="shrink-0 text-[10px] font-bold tabular-nums text-[#2563EB]">{fmtInt(d.kcal)} kcal</span>
                                </div>
                                <div className="text-[10px] font-semibold tabular-nums text-[#475569]">
                                  每 100g · 碳 {fmt01(d.c)} · 蛋 {fmt01(d.p)} · 脂 {fmt01(d.f)}
                                  {d.cookedW > 0 && <span className="ml-1 text-[#94A3B8]">熟重 {fmtInt(d.cookedW)}g</span>}
                                </div>
                              </button>
                            ))}
                          </div>
                        )
                      )}
                    </>
                  )}

                  {!searching && pickTab === 'recipe' && (
                    <>
                      {recipeHit === 0 && (
                        <p className="py-6 text-center text-[11px] text-[#94A3B8]">
                          {allCnRecipeList.length + allToastRecipeList.length === 0 ? '还没有已存配方' : '没找到匹配的配方'}
                        </p>
                      )}
                      {recipeGroups.map((grp) => (
                        <div key={grp.kind} className="space-y-1">
                          <div className="flex items-center gap-1.5 px-0.5">
                            <span className="text-[10px] font-bold text-[#475569]">{grp.label}</span>
                            <span className="text-[9px] font-semibold text-[#94A3B8]">{grp.list.length}</span>
                            <div className="h-px flex-1 bg-[#E2E8F0]" />
                          </div>
                          {grp.list.map((r) => {
                            const per = recipePer100(
                              grp.kind,
                              (r.items || []) as { key: string; g: number }[],
                              grp.kind === 'cn' ? ((r as CnRecipe).cookedW || 0) : 0,
                              grp.kind === 'toast' ? ((r as ToastRecipe).prefs || []) : []
                            );
                            return (
                              <button
                                key={`${grp.kind}_${r.id}`}
                                type="button"
                                onClick={() => {
                                  setRecipeGramsTarget({ kind: grp.kind, id: r.id, g: lastIntakeG(`recipe:${grp.kind}:${r.id}`), meal: pickMeal ?? undefined });
                                  setPickTab(null);
                                }}
                                className="w-full cursor-pointer rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5 text-left active:scale-[0.99] transition-transform"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="min-w-0 truncate text-xs font-bold text-[#0F172A]">{r.name}</span>
                                  <span className="shrink-0 text-[10px] font-bold tabular-nums text-[#2563EB]">{fmtInt(per.kcal)} kcal</span>
                                </div>
                                <div className="text-[10px] font-semibold tabular-nums text-[#475569]">
                                  每 100g · 碳 {fmt01(per.c)} · 蛋 {fmt01(per.p)} · 脂 {fmt01(per.f)} · 整份 {fmtInt(per.baseW)}g
                                  {per.est ? (grp.kind === 'cn' ? '（按食材出成率估熟重）' : '（按 88% 出成估算）') : ''}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </>
                  )}

                  {!searching && pickTab === 'ing' && (
                    <>
                      {ingGroups.length === 0 && (
                        <p className="py-6 text-center text-[11px] text-[#94A3B8]">没找到匹配的食材</p>
                      )}
                      {ingGroups.map((gp) => (
                        <div key={gp.cat} className="space-y-1">
                          <div className="flex items-center gap-1.5 px-0.5">
                            <span className="text-[10px] font-bold text-[#475569]">{gp.cat}</span>
                            <span className="text-[9px] font-semibold text-[#94A3B8]">{gp.list.length}</span>
                            <div className="h-px flex-1 bg-[#E2E8F0]" />
                          </div>
                          {gp.list.map((ing: any) => (
                            <button
                              key={`${ingPickKind}_${ing.k_id}`}
                              type="button"
                              onClick={() => {
                                setIngGramsTarget({ kind: ingPickKind, k_id: ing.k_id, g: lastIntakeG(`ing:${ingPickKind}:${ing.k_id}`), meal: pickMeal ?? undefined });
                                setPickTab(null);
                              }}
                              className="w-full cursor-pointer rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5 text-left active:scale-[0.99] transition-transform"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="min-w-0 truncate text-xs font-bold text-[#0F172A]">{ing.n}</span>
                                <span className="shrink-0 text-[10px] font-bold tabular-nums text-[#2563EB]">{fmtInt(ingKcalPer100(ing))} kcal</span>
                              </div>
                              <div className="text-[10px] font-semibold tabular-nums text-[#475569]">
                                每 100g · 碳 {fmt01(ing.c || 0)} · 蛋 {fmt01(ing.p || 0)} · 脂 {fmt01(ing.f || 0)}
                                {(ing.na || 0) > 0 && <span className="ml-1 text-[#94A3B8]">钠 {fmtInt(ing.na)}mg</span>}
                              </div>
                            </button>
                          ))}
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* ---------------- MODAL: INGREDIENT GRAMS (从食材 填克数) ---------------- */}
        {ingGramsTarget && (() => {
          const t = ingGramsTarget;
          const lib = (t.kind === 'cn' ? CN_LIB : TOAST_LIB) as Record<string, any>;
          const ing: any = lib[t.k_id];
          if (!ing) return null;
          const per = {
            kcal: ing.k || 0,
            c: ing.c || 0,
            p: ing.p || 0,
            f: ing.f || 0,
            na: ing.na || 0,
            fb: ing.fb || 0,
            sg: ing.addedSugar || 0,
            ca: ing.ca || 0,
            fe: ing.fe || 0,
            zn: ing.zn || 0,
            kp: ing.kp || 0,
            mgo: ing.mgo || 0,
            vc: ing.vc || 0,
            defG: ing.g || 100,
          };
          const g = Math.max(0, parseFloat(t.g) || 0);
          const ratio = g / 100;
          const mealLabel = t.meal ? MEAL_ORDER.find((x) => x.id === t.meal)?.label || '' : '';
          return (
            <GramPad
              title="记入"
              name={ing.n}
              sub={`${t.kind === 'cn' ? '中餐' : '烘焙'}${mealLabel ? ` · ${mealLabel}` : ''}`}
              value={t.g}
              onChange={(v) => setIngGramsTarget({ ...t, g: v })}
              onCancel={() => { setIngGramsTarget(null); setPickMeal(null); }}
              onConfirm={() => {
                if (!(g > 0)) { showToast('先填克数'); return; }
                const entry: IntakeEntry = {
                  id: `i_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  date: intakeDate,
                  ts: entryTsForDate(intakeDate),
                  name: ing.n,
                  g,
                  kcal: per.kcal * ratio,
                  c: per.c * ratio,
                  p: per.p * ratio,
                  f: per.f * ratio,
                  na: per.na * ratio,
                  fb: per.fb * ratio,
                  sg: per.sg * ratio,
                  ca: per.ca * ratio,
                  fe: per.fe * ratio,
                  zn: per.zn * ratio,
                  k: per.kp * ratio,
                  mgo: per.mgo * ratio,
                  vc: per.vc * ratio,
                  src: 'ing',
                  ingKey: t.k_id,
                  meal: t.meal,
                };
                pushIntakeUndo(`记入「${ing.n} ${fmt01(g)}g」`);
                setIntakeLog((prev) => [...prev, entry]);
                rememberIntakeG(`ing:${t.kind}:${t.k_id}`, g);
                setIngGramsTarget(null);
                setPickMeal(null);
                setIntakeAddMeal(null);
                showToast(`已记入${mealLabel} ${ing.n} ${fmt01(g)}g`);
              }}
              per100={{ kcal: per.kcal, c: per.c, p: per.p, f: per.f }}
              delta="add"
              baseTotals={intakeDayTotals}
              targets={intakeGoal}
              hint={mealLabel ? `记入${mealLabel}` : undefined}
            />
          );
        })()}

        {/* ---------------- MODAL: RECIPE GRAMS (从配方 / 记入今日 填克数) ---------------- */}
        {recipeGramsTarget && (() => {
          const t = recipeGramsTarget;
          const isCur = t.id === '__current__';
          const isCn = t.kind === 'cn';
          const rec = isCur
            ? null
            : isCn
              ? (allCnRecipeList.find((r) => r.id === t.id) as CnRecipe | undefined)
              : (allToastRecipeList.find((r) => r.id === t.id) as ToastRecipe | undefined);
          if (!isCur && !rec) return null;
          const name = isCur
            ? (((isCn ? cnName : toastName) || '').trim() || (isCn ? '未命名中餐' : '未命名吐司'))
            : (rec as any).name;
          const per = isCur
            ? {
                kcal: activeStats.per100Kcal,
                c: activeStats.per100Carb,
                p: activeStats.per100Prot,
                f: activeStats.per100Fat,
                na: isCn ? cnStats.sodiumPer100Cooked : 0,
                fb: activeStats.per100Fb,
                ca: activeStats.per100Ca,
                fe: activeStats.per100Fe,
                zn: activeStats.per100Zn,
                kp: activeStats.per100Kp,
                mgo: activeStats.per100Mgo,
                vc: activeStats.per100Vc,
                baseW: isCn ? cnStats.cookedW : toastStats.bakedW,
                est: false,
              }
            : recipePer100(
                t.kind,
                (((rec as any).items || []) as { key: string; g: number }[]),
                isCn ? ((rec as CnRecipe).cookedW || 0) : 0,
                !isCn ? ((rec as ToastRecipe).prefs || []) : []
              );
          const g = Math.max(0, parseFloat(t.g) || 0);
          const ratio = g / 100;
          const mealLabel = t.meal ? MEAL_ORDER.find((x) => x.id === t.meal)?.label || '' : '';
          const subBits = [isCn ? '中餐' : '烘焙'];
          if (mealLabel) subBits.push(mealLabel);
          if (per.est) subBits.push(isCn ? '熟重按出成估算' : '熟重按 88% 估算');
          return (
            <GramPad
              title="记入"
              name={name}
              sub={subBits.join(' · ')}
              value={t.g}
              onChange={(v) => setRecipeGramsTarget({ ...t, g: v })}
              onCancel={() => { setRecipeGramsTarget(null); setPickMeal(null); }}
              onConfirm={() => {
                if (!(g > 0)) { showToast('先填克数'); return; }
                const entry: IntakeEntry = {
                  id: `i_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  date: intakeDate,
                  ts: entryTsForDate(intakeDate),
                  name,
                  g,
                  kcal: per.kcal * ratio,
                  c: per.c * ratio,
                  p: per.p * ratio,
                  f: per.f * ratio,
                  na: per.na * ratio,
                  fb: (per.fb || 0) * ratio,
                  ca: (per.ca || 0) * ratio,
                  fe: (per.fe || 0) * ratio,
                  zn: (per.zn || 0) * ratio,
                  k: (per.kp || 0) * ratio,
                  mgo: (per.mgo || 0) * ratio,
                  vc: (per.vc || 0) * ratio,
                  src: 'recipe',
                  recipeId: isCur ? undefined : t.id,
                  meal: t.meal,
                };
                pushIntakeUndo(`记入「${name} ${fmt01(g)}g」`);
                setIntakeLog((prev) => [...prev, entry]);
                if (!isCur) rememberIntakeG(`recipe:${t.kind}:${t.id}`, g);
                setRecipeGramsTarget(null);
                setPickMeal(null);
                setIntakeAddMeal(null);
                showToast(`已记入${mealLabel} ${name} ${fmt01(g)}g`);
              }}
              per100={{ kcal: per.kcal, c: per.c, p: per.p, f: per.f }}
              delta="add"
              baseTotals={intakeDayTotals}
              targets={intakeGoal}
              hint={mealLabel ? `记入${mealLabel}` : undefined}
            />
          );
        })()}

        {/* ---------------- MODAL: COPY INTAKE (复制所选到某天某餐) ---------------- */}
        {copyPanelOpen && (() => {
          const picked = intakeLog.filter((e) => selIntake.includes(e.id));
          const totalKcal = picked.reduce((s, e) => s + (e.kcal || 0), 0);
          const pickedMeals = Array.from(new Set(picked.map((e) => e.meal ?? mealFromTs(e.ts))));
          const mixedMeals = pickedMeals.length > 1;
          const copyMealLabel = MEAL_ORDER.find((m) => m.id === copyMealSel)?.label || '';
          // 跨餐混选且没手动指定餐次时，默认「各回各餐」，避免全套掉进同一个餐里
          const keepMeals = mixedMeals && !copyMealTouched;
          const today = localDateKey();
          const dayOpts = [-3, -2, -1, 0, 1, 2, 3, 4, 5].map((i) => {
            const key = shiftDateKey(today, i);
            const [, mm, dd] = key.split('-');
            const md = `${Number(mm)}月${Number(dd)}日`;
            const label =
              i === 0 ? '今天' : i === 1 ? '明天' : i === 2 ? '后天' : i === -1 ? '昨天' : i === -2 ? '前天' : md;
            const sub = i === 0 ? `${Number(mm)}/${Number(dd)}` : i > 0 ? `+${i} 天` : `${i} 天`;
            return { key, label, sub };
          });
          return (
            <div
              onClick={(e) => { if (e.target === e.currentTarget) setCopyPanelOpen(false); }}
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
            >
              <div className="w-full max-w-sm rounded-2xl bg-[#F8FAFC] p-4 shadow-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0F172A]">复制到…</h3>
                  <button type="button" onClick={() => setCopyPanelOpen(false)} className="cursor-pointer text-[#94A3B8]">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-[10px] text-[#94A3B8]">
                  已选 {picked.length} 笔 · 合计 {fmtInt(totalKcal)} kcal，选好日期后点上面的按钮完成复制
                </p>
                <div className="flex flex-wrap gap-1">
                  {picked.slice(0, 6).map((e) => (
                    <span key={e.id} className="rounded-lg bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#1D4ED8]">
                      {e.name}
                    </span>
                  ))}
                  {picked.length > 6 && <span className="px-1 py-0.5 text-[10px] text-[#94A3B8]">+{picked.length - 6}</span>}
                </div>

                <div>
                  <span className="text-[10px] font-semibold text-[#475569]">复制到哪一天</span>
                  <div className="mt-1 grid grid-cols-3 gap-1.5">
                    {dayOpts.map((d) => {
                      const on = copyDate === d.key;
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => setCopyDate(d.key)}
                          className={`cursor-pointer rounded-xl px-1 py-1.5 text-[11px] font-bold ${
                            on ? 'bg-[#0F172A] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                          }`}
                        >
                          {d.label}
                          <span className={`ml-1 text-[9px] font-semibold ${on ? 'text-white/70' : 'text-[#94A3B8]'}`}>{d.sub}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={copySelectedIntakeSameMeal}
                    className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl  bg-[#EFF6FF] px-2 py-2.5 active:scale-[0.99] transition-transform"
                    title="把所选记录原样复刻到目标日期的各自原餐次"
                  >
                    <Copy className="h-4 w-4 text-[#1D4ED8]" />
                    <span className="text-[11px] font-bold text-[#1D4ED8]">复制到相同餐</span>
                  </button>
                  <button
                    type="button"
                    onClick={keepMeals ? copySelectedIntakeSameMeal : copySelectedIntake}
                    className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl  bg-[#EFF6FF] px-2 py-2.5 active:scale-[0.99] transition-transform"
                    title={keepMeals ? '每笔回到它原来的那一餐' : `把所选记录全部复制到「${copyMealLabel}」`}
                  >
                    <Columns3 className="h-4 w-4 text-[#1D4ED8]" />
                    <span className="text-[11px] font-bold text-[#1D4ED8]">
                      {keepMeals ? '复制到各自餐次' : `复制到「${copyMealLabel}」`}
                    </span>
                  </button>
                </div>

                <div>
                  <span className="text-[10px] font-semibold text-[#475569]">复制到哪一餐</span>
                  <div className="mt-1 grid grid-cols-3 gap-1.5">
                    {MEAL_ORDER.map((m) => {
                      const on = copyMealSel === m.id && !keepMeals;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => { setCopyMealSel(m.id); setCopyMealTouched(true); }}
                          className={`cursor-pointer rounded-xl px-1 py-1.5 text-[11px] font-bold ${
                            on ? 'bg-[#2563EB] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>


                <div className="flex justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setCopyPanelOpen(false)}
                    className="cursor-pointer rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569]"
                  >
                    取消
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ---------------- MODAL: SAVE AS RECIPE (多选合成新菜谱) ---------------- */}
        {saveDishPanelOpen && (() => {
          const picked = intakeLog.filter((e) => selIntake.includes(e.id));
          const mapped = picked
            .map((e) => {
              const it = intakeEntryAsIng(e, saveDishKind);
              return it ? { id: e.id, name: it.name, g: it.g, isDish: e.src === 'dish' } : null;
            })
            .filter((x): x is { id: string; name: string; g: number; isDish: boolean } => !!x);
          const skipped = picked.length - mapped.length;
          return (
            <div
              onClick={(e) => { if (e.target === e.currentTarget) setSaveDishPanelOpen(false); }}
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
            >
              <div className="w-full max-w-sm rounded-2xl bg-[#F8FAFC] p-4 shadow-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0F172A]">保存成新菜谱</h3>
                  <button type="button" onClick={() => setSaveDishPanelOpen(false)} className="cursor-pointer text-[#94A3B8]">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  autoFocus
                  value={saveDishName}
                  onChange={(e) => setSaveDishName(e.target.value)}
                  placeholder="菜名（如：芹菜豆干炒鸡胸）"
                  className="w-full rounded-xl  bg-[#F1F5F9] px-3 py-2 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    ['cn', '中餐菜谱'],
                    ['toast', '烘焙配方'],
                  ] as const).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setSaveDishKind(k)}
                      className={`cursor-pointer rounded-xl px-2 py-1.5 text-xs font-bold ${
                        saveDishKind === k ? 'bg-[#0F172A] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="rounded-xl bg-[#F1F5F9] px-2.5 py-2 space-y-1">
                  {mapped.length === 0 ? (
                    <p className="text-[10px] font-semibold text-[#DC2626]">所选里没有能进这类菜谱的食材</p>
                  ) : (
                    mapped.map((e) => (
                      <div key={e.id} className="flex items-center justify-between text-[10px] tabular-nums">
                        <span className="min-w-0 truncate font-semibold text-[#0F172A]">
                          {e.isDish && <span className="mr-1 rounded bg-[#E2E8F0] px-1 text-[9px] font-bold text-[#475569]">成品</span>}
                          {e.name}
                        </span>
                        <span className="shrink-0 text-[#475569]">{fmt01(e.g)} g</span>
                      </div>
                    ))
                  )}
                </div>
                <p className="text-[9px] leading-relaxed text-[#94A3B8]">
                  成品熟重的条目会按每 100g 熟重折成一条材料（就是食材库里的「成品熟重」子分类）一起参与合成，中餐成品、烘焙成品都能进这两类菜谱。来自「从配方」的记录暂时没有原料来源，会跳过{skipped > 0 ? `（本次跳过 ${skipped} 笔）` : ''}；存好后会出现在目录页。
                </p>
                <div className="flex justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setSaveDishPanelOpen(false)}
                    className="cursor-pointer rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={saveSelectedIntakeAsRecipe}
                    className="cursor-pointer rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white"
                  >
                    保存到目录
                  </button>
                </div>
              </div>
            </div>
          );
        })()}


        {/* ---------------- PAGE: 记录体重（摄入页顶部卡点开，自带数字键盘；目标都在「其他营养素 · 编辑」） ---------------- */}
        {weightPad !== null && (
          <WeightPad
            dateLabel={dateLabel(weightPadDate)}
            value={weightPad}
            onChange={setWeightPad}
            onCancel={() => setWeightPad(null)}
            onConfirm={saveWeightPad}
            lastWeight={weightPadPrev?.weight ?? null}
            lastDate={weightPadPrev?.date ?? null}
          />
        )}

        {/* ---------------- PAGE: INTAKE WEIGHT ONLY (摄入页整页改克重，自带数字键盘) ---------------- */}
        {intakeGEdit && (() => {
          const ent = intakeLog.find((x) => x.id === intakeGEdit.id);
          const base = intakeGEdit.base;
          const per100 = ent && base > 0
            ? {
                kcal: (ent.kcal / base) * 100,
                c: ((ent.c || 0) / base) * 100,
                p: ((ent.p || 0) / base) * 100,
                f: ((ent.f || 0) / base) * 100,
              }
            : null;
          return (
            <GramPad
              title="修改克重"
              name={intakeGEdit.name}
              value={intakeGEdit.g}
              onChange={(v) => setIntakeGEdit({ ...intakeGEdit, g: v })}
              onCancel={() => setIntakeGEdit(null)}
              onConfirm={applyIntakeG}
              per100={per100}
              delta="convert"
              hint={ent && !(base > 0) ? '这笔没有记过克重，只改重量、营养数字不变' : undefined}
            />
          );
        })()}

        {/* ---------------- PAGE: 营养素目标（碳蛋脂 / 纤维 / 糖 / 钠 / 微量元素，整页 + 自带数字键盘） ---------------- */}
        {extraGoalDraft && (
          <ExtraGoalPad
            goal={extraGoalDraft}
            onChange={(k, v) => setExtraGoalDraft((d) => (d ? { ...d, [k]: v } : d))}
            onCancel={() => setExtraGoalDraft(null)}
            onConfirm={saveExtraGoal}
          />
        )}
        {moveStageTarget && (
          <div
            onClick={(e) => { if (e.target === e.currentTarget) setMoveStageTarget(null); }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
          >
            <div className="w-full max-w-xs rounded-2xl bg-[#FFFFFF] p-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  移动「{moveStageTarget.name}」到
                </h3>
                <button
                  type="button"
                  onClick={() => setMoveStageTarget(null)}
                  className="rounded-lg p-1 text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {CN_STAGES.map((sg) => {
                  const isCurrent = moveStageTarget.stage === sg;
                  const c = STAGE_COLOR[sg] || '#2563EB';
                  return (
                    <button
                      key={sg}
                      type="button"
                      onClick={() => {
                        if (isCurrent) {
                          setMoveStageTarget(null);
                          return;
                        }
                        const targetIdx = moveStageTarget.idx;
                        const moving = cnItems[targetIdx];
                        if (moving) {
                          pushCnUndo(`移动${moveStageTarget.name}到${sg}`);
                          setCnItems((prev) => {
                            const existingIdx = prev.findIndex(
                              (it, i) => i !== targetIdx && it.key === moving.key && normalizeStage(it.stage, CN_LIB[it.key]) === sg
                            );
                            if (existingIdx >= 0) {
                              return prev
                                .map((it, i) =>
                                  i === existingIdx ? { ...it, g: trunc01(it.g + moving.g) } : it
                                )
                                .filter((_, i) => i !== targetIdx);
                            }
                            return prev.map((it, i) => (i === targetIdx ? { ...it, stage: sg } : it));
                          });
                          showToast(`已移至「${sg}」`);
                        }
                        setMoveStageTarget(null);
                      }}
                      style={{
                        backgroundColor: isCurrent ? c : `${c}18`,
                        color: isCurrent ? '#FFFFFF' : c,
                        borderColor: isCurrent ? c : `${c}40`,
                      }}
                      className="rounded-xl  py-2.5 text-xs font-bold active:scale-95 transition-transform cursor-pointer"
                    >
                      {sg}{isCurrent ? ' ✓' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ---------------- MODAL: ADD MATERIAL GRAMS（先填克重再加进配方） ---------------- */}
        {addGramsTarget && (() => {
          const t = addGramsTarget;
          const lib = (t.kind === 'toast' ? TOAST_LIB : CN_LIB) as Record<string, any>;
          const ing: any = lib[t.key];
          if (!ing) return null;
          const g = Math.max(0, parseFloat(t.g) || 0);
          const stageLabel = t.mode ? '此配方' : t.kind === 'toast' ? '烘焙配方' : `${t.stage}`;
          return (
            <GramPad
              title="添加材料"
              name={ing.n}
              sub={`加入${stageLabel}`}
              value={t.g}
              onChange={(v) => setAddGramsTarget({ ...t, g: v })}
              onCancel={() => setAddGramsTarget(null)}
              onConfirm={() => {
                if (!(g > 0)) { showToast('先填克数'); return; }
                if (t.mode === 'catCn' && editingCatalogCn) {
                  const cn = CN_LIB[t.key];
                  setEditingCatalogCn({
                    ...editingCatalogCn,
                    items: [...editingCatalogCn.items, { key: t.key, g, stage: normalizeStage(cn.stage, cn) }],
                  });
                  setCatAddKey('');
                } else if (t.mode === 'catToast' && editingCatalogToast) {
                  const tg = TOAST_LIB[t.key];
                  setEditingCatalogToast({
                    ...editingCatalogToast,
                    items: [...editingCatalogToast.items, { key: t.key, name: tg.n, cat: tg.cat, g, note: '' }],
                  });
                  setCatAddKey('');
                } else if (t.kind === 'toast') {
                  addToastItem(t.key, g);
                } else if (t.stage) {
                  addCnItem(t.key, t.stage, g);
                }
                setAddGramsTarget(null);
              }}
              per100={{ kcal: ingKcalPer100(ing), c: ing.c || 0, p: ing.p || 0, f: ing.f || 0 }}
              hint={`记入${stageLabel}`}
            />
          );
        })()}

        {/* ---------------- MODAL: INGREDIENT PICKER ---------------- */}
        {pickerStage && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setPickerStage(null); }} className="fixed inset-0 z-40 flex flex-col justify-stretch bg-black/40 p-0 sm:items-center sm:justify-center sm:p-4">
            <div
              style={{
                backgroundColor: theme.cardBg,
                paddingTop: 'max(1rem, env(safe-area-inset-top, 0px))',
                paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))',
              }}
              className="flex h-full w-full max-w-lg flex-col px-4 shadow-xl sm:h-[88vh] sm:rounded-3xl"
            >
              <div className="flex shrink-0 items-center justify-between pb-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-[#0F172A]">
                    {pickerStage === 'toast' ? '添加烘焙原料' : `添加到「${pickerStage}」`}
                  </h3>
                  {pickerQuery.trim() && (
                    <span
                      style={{ backgroundColor: theme.softBg, color: theme.accentDark }}
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                    >
                      全局搜索 · {pickerList.length} 项
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPickerStage(null)}
                  className="rounded-lg p-1 text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <input
                type="text"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="全局搜索全部材料名或分类..."
                className="mb-2 w-full shrink-0 rounded-xl  bg-[#F1F5F9] px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
              />
              {!pickerQuery.trim() && (
                <div className="mb-2 flex shrink-0 items-center gap-1.5 overflow-x-auto pb-1.5">
                  <button
                    type="button"
                    onClick={() => setPickerCat(null)}
                    className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold leading-none cursor-pointer ${
                      pickerCat === null ? 'bg-[#2563EB] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                    }`}
                  >
                    全部
                  </button>
                  {pickerCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPickerCat(pickerCat === cat ? null : cat)}
                      className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold leading-none cursor-pointer ${
                        pickerCat === cat ? 'bg-[#2563EB] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
                {pickerList.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#475569]">未找到匹配的材料</div>
                ) : pickerList.map((ing) => {
                  const existingG =
                    pickerStage === 'toast'
                      ? toastItems.filter((it) => it.key === ing.k_id).reduce((s, it) => s + it.g, 0)
                      : cnItems
                          .filter((it) => it.key === ing.k_id && normalizeStage(it.stage, CN_LIB[it.key]) === pickerStage)
                          .reduce((s, it) => s + it.g, 0);
                  return (
                    <button
                      key={ing.k_id}
                      type="button"
                      onClick={() => {
                        setAddGramsTarget({
                          key: ing.k_id,
                          kind: pickerStage === 'toast' ? 'toast' : 'cn',
                          stage: pickerStage === 'toast' ? undefined : pickerStage,
                          g: '',
                        });
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left hover:bg-[#DBEAFE] active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#0F172A]">{ing.n}</span>
                          {existingG > 0 && (
                            <span
                              style={{ backgroundColor: theme.accent }}
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                            >
                              已加 {fmt01(existingG)}g
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#475569]">
                          {ing.cat} · {fmtInt(ingKcalPer100(ing))} kcal/100g
                        </div>
                      </div>
                      <Plus className="h-4 w-4 shrink-0" style={{ color: theme.accent }} />
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 shrink-0  pt-2.5">
                <button
                  type="button"
                  onClick={() => setPickerStage(null)}
                  style={{ backgroundColor: theme.accent }}
                  className="w-full rounded-xl py-2.5 text-sm font-bold text-white shadow-xs active:scale-[0.99] transition-transform cursor-pointer"
                >
                  完成
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- 摄入日历（整页）：日期条点开，按月看每天的碳水 / 蛋白 / 脂肪 ---------------- */}
        {intakeCalOpen && (() => {
          const [cy, cm] = intakeCalMonth.split('-').map((s) => parseInt(s, 10));
          const dim = new Date(cy, cm, 0).getDate();
          const firstDow = new Date(cy, cm - 1, 1).getDay();
          const todayKey = localDateKey();
          const dayKey = (d: number) => `${intakeCalMonth}-${String(d).padStart(2, '0')}`;
          let sumC = 0;
          let sumP = 0;
          let sumF = 0;
          let sumKcal = 0;
          let loggedDays = 0;
          let maxC = 0;
          let maxP = 0;
          let maxF = 0;
          let maxKcal = 0;
          for (let d = 1; d <= dim; d += 1) {
            const v = intakeByDate.get(dayKey(d));
            if (!v) continue;
            loggedDays += 1;
            sumC += v.c;
            sumP += v.p;
            sumF += v.f;
            sumKcal += v.kcal;
            if (v.c > maxC) maxC = v.c;
            if (v.p > maxP) maxP = v.p;
            if (v.f > maxF) maxF = v.f;
            if (v.kcal > maxKcal) maxKcal = v.kcal;
          }
          // 四条长度都按「本月最大值」归一，只比相对高低，不在窄格里塞第二套目标线
          // 格内文字浅灰常规；汇总卡标签色与条身完全一致
          const calMacros = [
            { key: 'kcal' as const, name: '热量', unit: 'kcal', bar: '#0A84FF', ink: '#0A84FF', scale: maxKcal > 0 ? maxKcal : 1, sum: sumKcal },
            { key: 'c' as const, name: '碳水', unit: 'g', bar: '#A855F7', ink: '#A855F7', scale: maxC > 0 ? maxC : 1, sum: sumC },
            { key: 'p' as const, name: '蛋白', unit: 'g', bar: '#F5D022', ink: '#F5D022', scale: maxP > 0 ? maxP : 1, sum: sumP },
            { key: 'f' as const, name: '脂肪', unit: 'g', bar: '#FF9F0A', ink: '#FF9F0A', scale: maxF > 0 ? maxF : 1, sum: sumF },
          ];
          // 当月摄入榜：同名单品合并次数与总克数，按总克数从高到低
          const monthAgg = new Map<string, { n: number; g: number }>();
          intakeLog.forEach((e) => {
            if (!e.date.startsWith(intakeCalMonth)) return;
            const cur = monthAgg.get(e.name) || { n: 0, g: 0 };
            cur.n += 1;
            cur.g += e.g || 0;
            monthAgg.set(e.name, cur);
          });
          const monthTop = Array.from(monthAgg.entries())
            .map(([name, v]) => ({ name, n: v.n, g: v.g }))
            .sort((a, b) => b.g - a.g)
            .slice(0, 10);
          const cells: (number | null)[] = [];
          for (let i = 0; i < firstDow; i += 1) cells.push(null);
          for (let d = 1; d <= dim; d += 1) cells.push(d);
          while (cells.length % 7 !== 0) cells.push(null);
          const shiftMonth = (delta: number) => {
            const dt = new Date(cy, cm - 1 + delta, 1);
            setIntakeCalMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
          };
          return (
            <div className="rm-full-overlay fixed inset-0 z-[62] flex flex-col bg-[#F8FAFC]" data-intake-cal="1">
              <div className="flex shrink-0 items-center bg-white px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
                <button
                  type="button"
                  onClick={() => setIntakeCalOpen(false)}
                  aria-label="返回摄入"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="min-w-0 flex-1 text-center text-sm font-bold text-[#0F172A] tabular-nums">
                  {cy}年{cm}月
                </div>
                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    title="上个月"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475569] active:scale-95 transition-transform cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    title="下个月"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#475569] active:scale-95 transition-transform cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-8 pt-2">
                <div className="grid grid-cols-7 gap-[3px]">
                  {['日', '一', '二', '三', '四', '五', '六'].map((w) => (
                    <div key={w} className="pb-1 text-center text-[10px] font-bold text-[#475569]">
                      {w}
                    </div>
                  ))}
                  {cells.map((d, i) => {
                    if (d === null) return <div key={`cal-empty-${i}`} />;
                    const key = dayKey(d);
                    const v = intakeByDate.get(key);
                    const isTodayCell = key === todayKey;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setIntakeDate(key);
                          setIntakeCalOpen(false);
                        }}
                        className="min-w-0 min-h-[58px] rounded-xl bg-white px-1 pb-1 pt-0.5 text-left active:scale-[0.97] transition-transform cursor-pointer"
                        title={`${cm}月${d}日`}
                      >
                        <div
                          className={`text-[11px] font-bold leading-none tabular-nums ${isTodayCell ? 'text-[#2563EB]' : 'text-[#0F172A]'}`}
                        >
                          {d}
                        </div>
                        {v && (
                        <div className="mt-[3px] space-y-[2px]">
                          {calMacros.map((m) => {
                            const val = v ? (m.key === 'kcal' ? v.kcal : m.key === 'c' ? v.c : m.key === 'p' ? v.p : v.f) : 0;
                            const wPct = val > 0 ? Math.max(8, Math.min(100, (val / m.scale) * 100)) : 0;
                            return (
                              <div key={m.key} className="flex items-center gap-[3px]">
                                <div
                                  className="h-[3px] min-w-0 flex-1 overflow-hidden rounded-full"
                                  style={{ backgroundColor: '#EEF2F7' }}
                                >
                                  <div className="h-full rounded-full" style={{ width: `${wPct}%`, backgroundColor: m.bar }} />
                                </div>
                                <span
                                  className="shrink-0 text-[9px] leading-none tabular-nums text-[#94A3B8]"
                                  style={{ minWidth: '2.4em', textAlign: 'right' }}
                                >
                                  {val > 0 ? Math.round(val) : ''}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 rounded-2xl bg-white p-3" data-intake-cal-sum="1">
                  <div className="grid grid-cols-4 gap-1.5">
                    {calMacros.map((m) => (
                      <div key={m.key} className="min-w-0">
                        <div className="text-[10px] font-bold" style={{ color: m.ink }}>
                          {m.name}
                        </div>
                        <div className="mt-0.5 flex items-baseline gap-0.5">
                          <span className="text-lg font-bold leading-none tabular-nums text-[#0F172A]">
                            {loggedDays > 0 ? Math.round(m.sum / loggedDays) : 0}
                          </span>
                          <span className="text-[10px] font-semibold text-[#475569]">{m.unit}/日</span>
                        </div>
                        <div className="mt-0.5 text-[10px] font-semibold tabular-nums text-[#475569]">共 {Math.round(m.sum)}{m.unit}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 text-[11px] font-bold text-[#0F172A]">本月记录 {loggedDays} 天</div>
                </div>
                {monthTop.length > 0 && (
                  <div className="mt-3 rounded-2xl bg-white p-3" data-intake-cal-top="1">
                    <div className="text-[11px] font-bold text-[#0F172A]">{cm}月摄入榜</div>
                    <div className="mt-1">
                      {monthTop.map((it, idx) => {
                        const rankBg = idx === 0 ? '#FCE7F3' : idx === 1 ? '#EDE9FE' : idx === 2 ? '#ECFCCB' : 'transparent';
                        const rankTone = idx === 0 ? '#BE185D' : idx === 1 ? '#6D28D9' : idx === 2 ? '#4D7C0F' : '#94A3B8';
                        return (
                          <div
                            key={it.name}
                            className="flex items-center gap-2 rounded-lg px-2 py-1"
                            style={{ backgroundColor: rankBg }}
                          >
                            <span className="w-3.5 shrink-0 text-[11px] font-bold tabular-nums" style={{ color: rankTone }}>
                              {idx + 1}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[#0F172A]">{it.name}</span>
                            <span className="shrink-0 text-[10px] font-semibold tabular-nums text-[#475569]">{it.n}次</span>
                            <span className="shrink-0 text-[10px] font-bold tabular-nums text-[#0F172A]">{Math.round(it.g)}克</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* ---------------- PAGE: CREATE CUSTOM INGREDIENT（整页，同身体参数逻辑） ---------------- */}
        {createIngTarget && (
          <div className="rm-full-overlay fixed inset-0 z-[60] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
            <div className="flex shrink-0 items-center gap-1  bg-white px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
              <button
                type="button"
                onClick={() => setCreateIngTarget(null)}
                className="inline-flex shrink-0 items-center rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
                aria-label="返回食材库"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-[#0F172A]">{mode === 'cn' ? '创建食材' : '创建原料'}</div>
                <p className="mt-0.5 truncate text-[10px] text-[#64748B]">录入每 100g 营养，保存后即可在食材库点按加入配方</p>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-2.5">
              <div className="space-y-3">

              <label className="block">
                <span className="text-[11px] font-semibold text-[#475569]">名称</span>
                <input
                  type="text"
                  value={createIngTarget.n}
                  onChange={(e) => setCreateIngTarget({ ...createIngTarget, n: e.target.value })}
                  placeholder={mode === 'cn' ? '如：自制鸡胸肉肠' : '如：椰子花糖'}
                  className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-[#475569]">分类</span>
                <select
                  value={createIngTarget.cat}
                  onChange={(e) => setCreateIngTarget({ ...createIngTarget, cat: e.target.value })}
                  className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                >
                  {(mode === 'cn' ? CN_CAT_ORDER : TOAST_CAT_ORDER).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#A855F7]">碳水 (g/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.c}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, c: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#A16207]">蛋白质 (g/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.p}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, p: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#C2410C]">脂肪 (g/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.f}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, f: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
                {mode === 'cn' && (
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[#8A6FB0]">钠 (mg/100g)</span>
                    <input
                      type="number"
                      value={createIngTarget.na}
                      onChange={(e) => setCreateIngTarget({ ...createIngTarget, na: e.target.value })}
                      className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                    />
                  </label>
                )}
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#2563EB]">添加糖 (g/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.addedSugar}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, addedSugar: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#475569]">含水率 (%/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.w}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, w: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#475569]">默认添加克重 (g)</span>
                  <input
                    type="number"
                    value={createIngTarget.g}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, g: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
              </div>

              <div className="rounded-lg bg-[#F1F5F9] px-2.5 py-1.5 text-[11px] font-semibold text-[#475569]">
                按 4/9/4 估算：约 {fmtInt(createIngKcal)} kcal / 100g
              </div>

              {mode === 'cn' && (
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#475569]">默认阶段</span>
                  <select
                    value={createIngTarget.stage}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, stage: e.target.value as CnStage })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-sm font-bold focus:border-[#2563EB] focus:outline-none"
                  >
                    {CN_STAGES.map((sg) => (
                      <option key={sg} value={sg}>
                        {sg}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div>
                <span className="text-[11px] font-semibold text-[#475569]">属性标记</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {mode === 'cn' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, liq: !createIngTarget.liq })}
                        className={`rounded-full  px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.liq ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'}`}
                      >
                        液体（计入含水量）
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, salt: !createIngTarget.salt })}
                        className={`rounded-full  px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.salt ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'}`}
                      >
                        含盐调味料
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, sugar: !createIngTarget.sugar })}
                        className={`rounded-full  px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.sugar ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'}`}
                      >
                        含糖材料
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, flour: !createIngTarget.flour })}
                        className={`rounded-full  px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.flour ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'}`}
                      >
                        面粉
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, liq: !createIngTarget.liq })}
                        className={`rounded-full  px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.liq ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'}`}
                      >
                        液体
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, sugar: !createIngTarget.sugar })}
                        className={`rounded-full  px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.sugar ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'}`}
                      >
                        糖
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, fat: !createIngTarget.fat })}
                        className={`rounded-full  px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.fat ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'}`}
                      >
                        脂肪
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, salt: !createIngTarget.salt })}
                        className={`rounded-full  px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.salt ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'}`}
                      >
                        盐
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, yeast: !createIngTarget.yeast })}
                        className={`rounded-full  px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.yeast ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'}`}
                      >
                        酵母
                      </button>
                    </>
                  )}
                </div>
              </div>

              </div>
            </div>
            <div className="flex shrink-0 items-center justify-end gap-2  bg-white px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))]">
                <button
                  type="button"
                  onClick={() => setCreateIngTarget(null)}
                  className="rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={saveCreateIng}
                  className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  保存并入库
                </button>
            </div>
          </div>
        )}

        {/* ---------------- PAGE: EDIT PANTRY NUTRITION（整页版式，对齐成品熟重编辑器） ---------------- */}
        {editIngTarget && (() => {
          const t = editIngTarget;
          const isCustomIng = t.key.startsWith('cn_lib_custom_') || t.key.startsWith('toast_lib_custom_');
          const closeEdit = () => setEditIngTarget(null);
          const kcalAuto =
            Math.round(((parseFloat(t.c) || 0) * 4 + (parseFloat(t.p) || 0) * 4 + (parseFloat(t.f) || 0) * 9) * 10) / 10;
          const macroCells = [
            { key: 'c' as const, label: '碳水' },
            { key: 'p' as const, label: '蛋白' },
            { key: 'f' as const, label: '脂肪' },
          ];
          const microCells = [
            { key: 'fb' as const, label: '膳食纤维', unit: 'g' },
            { key: 'ca' as const, label: '钙', unit: 'mg' },
            { key: 'fe' as const, label: '铁', unit: 'mg' },
            { key: 'zn' as const, label: '锌', unit: 'mg' },
            { key: 'kp' as const, label: '钾', unit: 'mg' },
            { key: 'mgo' as const, label: '镁', unit: 'mg' },
            { key: 'vc' as const, label: '维C', unit: 'mg' },
          ];
          return (
            <div className="rm-full-overlay fixed inset-0 z-[68] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
              <div className="flex shrink-0 items-center gap-1  bg-white px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
                <button
                  type="button"
                  onClick={closeEdit}
                  className="inline-flex shrink-0 items-center rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
                  aria-label="返回食材库"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-[#0F172A]">{t.mode === 'cn' ? '编辑食材' : '编辑原料'}</div>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-2.5">
                <div className="space-y-2.5">
                  <div>
                    <span className="text-[10px] font-semibold text-[#475569]">分类</span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {(t.mode === 'cn' ? CN_CAT_ORDER : TOAST_CAT_ORDER).concat(DISH_ING_CAT).map((cat) => {
                        const on = t.cat === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setEditIngTarget({ ...t, cat })}
                            className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                              on ? 'bg-[#0F172A] text-white' : 'bg-white text-[#475569] ring-1 ring-[#E2E8F0]'
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                    {t.cat === DISH_ING_CAT && t.catBase !== DISH_ING_CAT && (
                      <p className="mt-1 text-[10px] leading-tight text-[#B45309]">保存后该食材会按当前数值生成一份成品（每 100g 熟重），并从食材库隐去</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-bold text-[#475569]">每 100g 的营养</span>
                    <span className="text-[9px] font-bold tabular-nums text-[#2563EB]">合计 {fmt01(kcalAuto)} kcal</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <div className="block">
                      <span className="block text-[10px] font-semibold text-[#475569]">热量</span>
                      <div className="mt-0.5 w-full rounded-lg  bg-[#DBEAFE] px-1.5 py-1.5 text-right text-sm font-bold tabular-nums text-[#2563EB]">
                        {fmt01(kcalAuto)}
                      </div>
                      <span className="mt-0.5 block text-right text-[9px] font-semibold text-[#94A3B8]">kcal</span>
                    </div>
                    {macroCells.map((f) => (
                      <label key={f.key} className="block">
                        <span className="block text-[10px] font-semibold text-[#475569]">{f.label}</span>
                        <input
                          type="number"
                          step="0.1"
                          inputMode="decimal"
                          value={t[f.key]}
                          onChange={(e) => setEditIngTarget({ ...t, [f.key]: e.target.value })}
                          placeholder="0"
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-1.5 py-1.5 text-right text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                        />
                        <span className="mt-0.5 block text-right text-[9px] font-semibold text-[#94A3B8]">g</span>
                      </label>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block">
                      <span className="block text-[10px] font-semibold text-[#475569]">添加糖</span>
                      <input
                        type="number"
                        step="0.1"
                        inputMode="decimal"
                        value={t.addedSugar}
                        onChange={(e) => setEditIngTarget({ ...t, addedSugar: e.target.value })}
                        placeholder="0"
                        className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-right text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                      />
                      <span className="mt-0.5 block text-right text-[9px] font-semibold text-[#94A3B8]">g</span>
                    </label>
                    {t.hasNa ? (
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-[#475569]">钠</span>
                        <input
                          type="number"
                          step="1"
                          inputMode="decimal"
                          value={t.na}
                          onChange={(e) => setEditIngTarget({ ...t, na: e.target.value })}
                          placeholder="0"
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-right text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                        />
                        <span className="mt-0.5 block text-right text-[9px] font-semibold text-[#94A3B8]">mg</span>
                      </label>
                    ) : (
                      <label className="block">
                        <span className="block text-[10px] font-semibold text-[#475569]">默认添加克重</span>
                        <input
                          type="number"
                          step="1"
                          inputMode="decimal"
                          value={t.g}
                          onChange={(e) => setEditIngTarget({ ...t, g: e.target.value })}
                          placeholder="0"
                          className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-right text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                        />
                        <span className="mt-0.5 block text-right text-[9px] font-semibold text-[#94A3B8]">g</span>
                      </label>
                    )}
                  </div>
                  {t.hasNa && (
                    <label className="block">
                      <span className="block text-[10px] font-semibold text-[#475569]">默认添加克重</span>
                      <input
                        type="number"
                        step="1"
                        inputMode="decimal"
                        value={t.g}
                        onChange={(e) => setEditIngTarget({ ...t, g: e.target.value })}
                        placeholder="0"
                        className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-right text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                      />
                      <span className="mt-0.5 block text-right text-[9px] font-semibold text-[#94A3B8]">g</span>
                    </label>
                  )}
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-bold text-[#475569]">微量元素（每 100g）</span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {microCells.map((f) => (
                        <label key={f.key} className="block">
                          <span className="block text-[10px] font-semibold text-[#475569]">
                            {f.label} ({f.unit})
                          </span>
                          <input
                            type="number"
                            step="0.1"
                            inputMode="decimal"
                            value={(t.micro || {})[f.key] ?? ''}
                            onChange={(e) => setEditIngTarget({ ...t, micro: { ...(t.micro || {}), [f.key]: e.target.value } })}
                            placeholder="0"
                            className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2 py-1 text-right text-sm font-bold tabular-nums text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2  bg-white px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))]">
                {isCustomIng ? (
                  <button
                    type="button"
                    onClick={() => deleteCustomIng(t.key, t.name)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg  bg-[#FEE2E2] px-3 py-1.5 text-xs font-bold text-[#B91C1C] active:scale-95 transition-transform cursor-pointer"
                    title="删除这个自建食材"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resetIngOverride}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg  bg-[#F1F5F9] px-3 py-1.5 text-xs font-bold text-[#475569] active:scale-95 transition-transform cursor-pointer"
                    title="把这行食材恢复成库里的参考值"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    恢复默认
                  </button>
                )}
                <div className="flex-1" />
                <button
                  type="button"
                  onClick={closeEdit}
                  className="rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={saveIngEdit}
                  className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  保存修改
                </button>
              </div>
            </div>
          );
        })()}
        {/* ---------------- PAGE: DIRECT GRAMS EDIT (整页改材料克重，自带数字键盘) ---------------- */}
        {editGramsTarget && (() => {
          const t = editGramsTarget;
          let per100: { kcal: number; c: number; p: number; f: number } | null = null;
          if (mode === 'cn') {
            const it = cnItems[t.idx];
            const lib = it ? CN_LIB[it.key] : undefined;
            if (lib) per100 = { kcal: lib.k, c: lib.c, p: lib.p, f: lib.f };
          } else {
            const it = toastItems[t.idx];
            const lib = it ? TOAST_LIB[it.key] : undefined;
            if (lib) per100 = { kcal: lib.k, c: lib.c, p: lib.p, f: lib.f };
          }
          return (
            <GramPad
              title="修改克重"
              name={t.label}
              value={t.value}
              onChange={(v) => setEditGramsTarget({ ...t, value: v })}
              onCancel={() => setEditGramsTarget(null)}
              onConfirm={() => {
                const num = parseFloat(t.value);
                if (Number.isFinite(num) && num > 0) {
                  if (t.onApply) {
                    t.onApply(num);
                  } else if (mode === 'cn') { pushCnUndo(`修改${t.label}`); updateCnGrams(t.idx, num); }
                  else { pushToastUndo(`修改${t.label}`); updateToastGrams(t.idx, num); }
                }
                setEditGramsTarget(null);
              }}
              per100={per100}
            />
          );
        })()}

        {/* ---------------- MODAL: SWAP INGREDIENT ---------------- */}
        {swapIdx !== null && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setSwapIdx(null); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="flex max-h-[80vh] w-full max-w-sm flex-col rounded-2xl bg-[#F8FAFC] p-4 shadow-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  替换「{mode === 'cn' ? CN_LIB[cnItems[swapIdx]?.key]?.n : toastItems[swapIdx]?.name}」
                </h3>
                <button type="button" onClick={() => setSwapIdx(null)} className="cursor-pointer">
                  <X className="h-4 w-4 text-[#475569]" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['weight', '同克重'],
                    ['kcal', '同热量'],
                    ['sugar', '同糖'],
                    ['water', '同水'],
                    ['fat', '同脂'],
                  ] as const
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSwapMode(m)}
                    className={`rounded-full px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      swapMode === m ? 'bg-[#1D4ED8] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                {(() => {
                  const srcItem = mode === 'cn' ? cnItems[swapIdx] : toastItems[swapIdx];
                  const srcKey = srcItem?.key || '';
                  const srcG = srcItem?.g || 0;
                  const srcIng = mode === 'cn' ? CN_LIB[srcKey] : TOAST_LIB[srcKey];
                  if (!srcIng) return null;
                  const srcKcal = (ingKcalPer100(srcIng) * srcG) / 100;
                  const srcWater = (srcIng.w * srcG) / 100;
                  const srcFat = (srcIng.f * srcG) / 100;
                  const srcSugar = (getAddedSugarPer100(srcIng) * srcG) / 100;
                  const cands =
                    mode === 'cn'
                      ? (CN_SUBST[srcKey] || Object.keys(CN_LIB).filter((k) => k !== srcKey).slice(0, 12))
                      : (TOAST_SUBST[srcKey] || Object.keys(TOAST_LIB).filter((k) => k !== srcKey).slice(0, 12));
                  return cands
                    .map((k) => (mode === 'cn' ? CN_LIB[k] : TOAST_LIB[k]))
                    .filter(Boolean)
                    .map((ing) => {
                      let newG = srcG;
                      const srcK100 = ingKcalPer100(srcIng), dstK100 = ingKcalPer100(ing);
                      const srcS100 = getAddedSugarPer100(srcIng), dstS100 = getAddedSugarPer100(ing);
                      if (swapMode === 'kcal' && srcK100 > 0 && dstK100 > 0) newG = (srcG * srcK100) / dstK100;
                      if (swapMode === 'water' && srcIng.w > 0 && ing.w > 0) newG = (srcG * srcIng.w) / ing.w;
                      if (swapMode === 'fat' && srcIng.f > 0 && ing.f > 0) newG = (srcG * srcIng.f) / ing.f;
                      if (swapMode === 'sugar' && srcS100 > 0 && dstS100 > 0) newG = (srcG * srcS100) / dstS100;
                      else if (swapMode === 'sugar' && srcIng.c > 0 && ing.c > 0) newG = (srcG * srcIng.c) / ing.c;
                      const safeG = Math.max(0.1, trunc01(newG));
                      const dKcal = (dstK100 * safeG) / 100 - srcKcal;
                      const dWater = (ing.w * safeG) / 100 - srcWater;
                      const dFat = (ing.f * safeG) / 100 - srcFat;
                      const dSugar = (dstS100 * safeG) / 100 - srcSugar;
                      const fmtD = (v: number, unit: string) =>
                        Math.abs(v) < 0.05 ? null : `${v > 0 ? '+' : ''}${fmt01(v)}${unit}`;
                      const diffs = [
                        { lbl: '热量', val: Math.abs(dKcal) < 1 ? null : `${dKcal > 0 ? '+' : ''}${fmtInt(dKcal)}kcal`, num: dKcal },
                        { lbl: '水', val: fmtD(dWater, 'g'), num: dWater },
                        { lbl: '脂', val: fmtD(dFat, 'g'), num: dFat },
                        { lbl: '糖', val: fmtD(dSugar, 'g'), num: dSugar },
                      ].filter((d) => d.val !== null);

                      return (
                        <button
                          key={ing.k_id}
                          type="button"
                          onClick={() => performSwap(ing.k_id)}
                          className="w-full rounded-xl  bg-[#F1F5F9] px-3 py-2 text-left hover:border-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors cursor-pointer space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-[#0F172A]">{ing.n}</span>
                            <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-xs font-bold text-[#1D4ED8]">
                              {fmt01(safeG)}g
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px]">
                            <span className="text-[#475569]">{ing.cat}</span>
                            {diffs.length === 0 ? (
                              <span className="text-[#1D4ED8] font-medium">与原配方基本一致</span>
                            ) : (
                              diffs.map((d) => (
                                <span
                                  key={d.lbl}
                                  className={`font-semibold ${
                                    d.num > 0 ? 'text-[#2563EB]' : 'text-[#1D4ED8]'
                                  }`}
                                >
                                  {d.lbl} {d.val}
                                </span>
                              ))
                            )}
                          </div>
                        </button>
                      );
                    });
                })()}
              </div>
            </div>
          </div>
        )}

        {/* ---------------- MODAL: COVER OLD RECIPE (SAME NAME ONLY) ---------------- */}
        {showCoverModal && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setShowCoverModal(false); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#F8FAFC] p-4 shadow-xl space-y-3">
              <h3 className="text-sm font-bold text-[#0F172A]">目录里已有同名配方</h3>
              <p className="text-[11px] leading-relaxed text-[#475569]">
                当前配方名「<span className="font-bold text-[#2563EB]">{mode === 'cn' ? cnName : toastName}</span>」和目录里的配方重名。要覆盖它，还是改个名字另存一份？
              </p>
              {coverRenameOpen ? (
                <>
                  <input
                    type="text"
                    value={coverRenameInput}
                    onChange={(e) => setCoverRenameInput(e.target.value)}
                    placeholder="新名字"
                    className="w-full rounded-xl  bg-[#F1F5F9] px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCoverRenameOpen(false)}
                      className="rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
                    >
                      返回
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const clean = coverRenameInput.trim();
                        if (!clean) { showToast('新名字不能为空'); return; }
                        saveRecipeAsNew(clean);
                        setShowCoverModal(false);
                        setCoverRenameOpen(false);
                        showToast(`已另存为「${clean}」`);
                      }}
                      className="rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                    >
                      另存为新配方
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        confirmCoverOldRecipe();
                        setShowCoverModal(false);
                      }}
                      className="w-full rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white cursor-pointer"
                    >
                      覆盖这条同名配方
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoverRenameOpen(true)}
                      className="w-full rounded-xl  bg-[#F8FAFC] py-2.5 text-xs font-bold text-[#1D4ED8] cursor-pointer"
                    >
                      改个名字，另存为新配方
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCoverModal(false)}
                      className="w-full rounded-xl bg-[#F1F5F9] py-2 text-xs font-semibold text-[#475569] cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ---------------- MODAL: NEW RECIPE TYPE PICKER ---------------- */}
        {showNewRecipePick && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowNewRecipePick(false);
            }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
          >
            <div className="w-full max-w-xs rounded-2xl bg-white p-4 shadow-xl space-y-2.5">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">新建配方</h3>
                <p className="mt-1 text-[11px] leading-tight text-[#475569]">
                  选一个类型，直接进入该模式的空白配方页；当前草稿会清空（可撤销），目录里的已存配方不受影响。
                </p>
              </div>
              {([
                {
                  m: 'cn' as AppMode,
                  label: '中餐配方',
                  desc: '主料 / 腌料 / 碗汁 / 油',
                  icon: <Soup className="h-4 w-4" />,
                },
                {
                  m: 'toast' as AppMode,
                  label: '烘焙配方',
                  desc: '粉类 / 液体 / 糖与甜味 / 种面',
                  icon: <Croissant className="h-4 w-4" />,
                },
              ]).map((o) => (
                <button
                  key={o.m}
                  type="button"
                  onClick={() => startNewRecipe(o.m)}
                  className="flex w-full items-center gap-2 rounded-xl  bg-[#F8FAFC] px-3 py-2.5 text-left transition-colors hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <span className="shrink-0 text-[#475569]">{o.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-[#0F172A]">{o.label}</span>
                    <span className="block text-[10px] text-[#475569]">{o.desc}</span>
                  </span>
                  <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowNewRecipePick(false)}
                className="w-full rounded-lg bg-[#F1F5F9] py-2 text-xs font-semibold text-[#475569] cursor-pointer"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* ---------------- MODAL: RESET CONFIRM ---------------- */}
        {showResetConfirm && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setShowResetConfirm(false); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#F8FAFC] p-4 shadow-xl space-y-3">
              <h3 className="text-sm font-bold text-[#0F172A]">重置为空白配方？</h3>
              <p className="text-xs text-[#475569]">当前未保存的修改将被清空，目录中的已存配方不受影响。</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(false)}
                  className="rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={confirmResetBlank}
                  className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  确认重置
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- PAGE: EDIT CN CATALOG RECIPE（整页，同身体参数逻辑） ---------------- */}
        {editingCatalogCn && (
          <div className="rm-full-overlay fixed inset-0 z-[60] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
            <div className="flex shrink-0 items-center gap-1  bg-white px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
              <button
                type="button"
                onClick={() => {
                  setEditingCatalogCn(null);
                  setCatAddKey('');
                }}
                className="inline-flex shrink-0 items-center rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
                aria-label="返回目录"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-[#0F172A]">编辑中餐配方材料</div>
                <p className="mt-0.5 truncate text-[10px] text-[#64748B]">{editingCatalogCn.name || '未命名配方'}</p>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-2.5">
              <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] font-semibold text-[#475569]">菜名</span>
                  <input
                    type="text"
                    value={editingCatalogCn.name}
                    onChange={(e) => setEditingCatalogCn({ ...editingCatalogCn, name: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-xs font-bold focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-semibold text-[#475569]">分类</span>
                  <input
                    type="text"
                    value={editingCatalogCn.seasonName}
                    onChange={(e) => setEditingCatalogCn({ ...editingCatalogCn, seasonName: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-xs font-bold focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
              </div>
              <div className="flex gap-1.5">
                <select
                  value={catAddKey}
                  onChange={(e) => setCatAddKey(e.target.value)}
                  className="flex-1 rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-xs"
                >
                  <option value="">＋ 选择材料添加到此配方...</option>
                  {Object.values(CN_LIB).filter((ing) => !CN_HIDDEN_KEYS.has(ing.k_id)).map((ing) => (
                    <option key={ing.k_id} value={ing.k_id}>{ing.n}（{ing.cat}）</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!catAddKey || !CN_LIB[catAddKey]) return;
                    setAddGramsTarget({ key: catAddKey, kind: 'cn', g: '', mode: 'catCn' });
                  }}
                  className="rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  添加
                </button>
              </div>
              <div className="space-y-1.5 pr-1">
                {editingCatalogCn.items.map((it, idx) => {
                  const ing = CN_LIB[it.key];
                  return (
                    <div key={`${it.key}_${idx}`} className="flex items-center gap-2 rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5">
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[#0F172A]">{ing?.n || it.key}</span>
                      <select
                        value={normalizeStage(it.stage, ing)}
                        onChange={(e) => {
                          const next = [...editingCatalogCn.items];
                          next[idx] = { ...it, stage: e.target.value };
                          setEditingCatalogCn({ ...editingCatalogCn, items: next });
                        }}
                        className="rounded  bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-bold"
                      >
                        {CN_STAGES.map((sg) => <option key={sg} value={sg}>{sg}</option>)}
                      </select>
                      <input
                        type="number"
                        value={it.g}
                        onChange={(e) => {
                          const next = [...editingCatalogCn.items];
                          next[idx] = { ...it, g: Math.max(0.1, Number(e.target.value) || 0.1) };
                          setEditingCatalogCn({ ...editingCatalogCn, items: next });
                        }}
                        className="w-16 rounded  px-1.5 py-0.5 text-right text-xs font-bold"
                      />
                      <span className="text-[10px] text-[#475569]">g</span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingCatalogCn({
                            ...editingCatalogCn,
                            items: editingCatalogCn.items.filter((_, i) => i !== idx),
                          })
                        }
                        className="rounded p-1 text-[#475569] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2  bg-white px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))]">
                  {/* 自建配方删除：放在底栏最左，与保存同行 */}
                  {editingCatalogCn.isCustom && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`删除自建配方「${editingCatalogCn.name || '未命名'}」？`)) return;
                        setCnCustom((prev) => prev.filter((x) => x.id !== editingCatalogCn.id));
                        setEditingCatalogCn(null);
                        setCatAddKey('');
                        showToast('已删除自建配方');
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg  bg-[#FEE2E2] px-3 py-1.5 text-xs font-bold text-[#B91C1C] active:scale-95 transition-transform cursor-pointer"
                      title="删除这个自建配方"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </button>
                  )}
                  <div className="flex-1" />
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCatalogCn(null);
                      setCatAddKey('');
                    }}
                    className="rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (editingCatalogCn.isCustom) {
                        setCnCustom((prev) => prev.map((x) => (x.id === editingCatalogCn.id ? editingCatalogCn : x)));
                      } else {
                        setCnPresetEdits((prev) => ({ ...prev, [editingCatalogCn.id]: editingCatalogCn }));
                      }
                      showToast(`已按官方原始配方录入「${editingCatalogCn.name}」`);
                      setEditingCatalogCn(null);
                      setCatAddKey('');
                    }}
                    className="rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    保存
                  </button>
            </div>
          </div>
        )}

        {/* ---------------- PAGE: EDIT TOAST CATALOG RECIPE（整页，同身体参数逻辑） ---------------- */}
        {editingCatalogToast && (
          <div className="rm-full-overlay fixed inset-0 z-[60] flex flex-col bg-[#F8FAFC]" style={{ marginTop: 0 }}>
            <div className="flex shrink-0 items-center gap-1  bg-white px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-top,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
              <button
                type="button"
                onClick={() => {
                  setEditingCatalogToast(null);
                  setCatAddKey('');
                }}
                className="inline-flex shrink-0 items-center rounded-lg px-1.5 py-1 text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
                aria-label="返回目录"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-[#0F172A]">编辑吐司配方材料</div>
                <p className="mt-0.5 truncate text-[10px] text-[#64748B]">{editingCatalogToast.name || '未命名配方'}</p>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-2.5">
              <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] font-semibold text-[#475569]">名称</span>
                  <input
                    type="text"
                    value={editingCatalogToast.name}
                    onChange={(e) => setEditingCatalogToast({ ...editingCatalogToast, name: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-xs font-bold focus:border-[#1D4ED8] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-semibold text-[#475569]">工艺标签</span>
                  <input
                    type="text"
                    value={editingCatalogToast.tag}
                    onChange={(e) => setEditingCatalogToast({ ...editingCatalogToast, tag: e.target.value })}
                    className="mt-0.5 w-full rounded-lg  bg-[#F1F5F9] px-2.5 py-1.5 text-xs font-bold focus:border-[#1D4ED8] focus:outline-none"
                  />
                </label>
              </div>
              <div className="flex gap-1.5">
                <select
                  value={catAddKey}
                  onChange={(e) => setCatAddKey(e.target.value)}
                  className="flex-1 rounded-lg  bg-[#F1F5F9] px-2 py-1.5 text-xs"
                >
                  <option value="">＋ 选择原料添加到此配方...</option>
                  {Object.values(TOAST_LIB).map((ing) => (
                    <option key={ing.k_id} value={ing.k_id}>{ing.n}（{ing.cat}）</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!catAddKey || !TOAST_LIB[catAddKey]) return;
                    setAddGramsTarget({ key: catAddKey, kind: 'toast', g: '', mode: 'catToast' });
                  }}
                  className="rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  添加
                </button>
              </div>
              <div className="space-y-1.5 pr-1">
                {editingCatalogToast.items.map((it, idx) => (
                  <div key={`${it.key}_${idx}`} className="flex items-center gap-2 rounded-xl  bg-[#F1F5F9] px-2.5 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[#0F172A]">{it.name || TOAST_LIB[it.key]?.n || it.key}</span>
                    <input
                      type="number"
                      value={it.g}
                      onChange={(e) => {
                        const next = [...editingCatalogToast.items];
                        next[idx] = { ...it, g: Math.max(0.1, Number(e.target.value) || 0.1) };
                        setEditingCatalogToast({ ...editingCatalogToast, items: next });
                      }}
                      className="w-16 rounded  px-1.5 py-0.5 text-right text-xs font-bold"
                    />
                    <span className="text-[10px] text-[#475569]">g</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingCatalogToast({
                          ...editingCatalogToast,
                          items: editingCatalogToast.items.filter((_, i) => i !== idx),
                        })
                      }
                      className="rounded p-1 text-[#475569] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2  bg-white px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))]">
                  {/* 自建配方删除：放在底栏最左，与保存同行 */}
                  {editingCatalogToast.isCustom && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`删除自建配方「${editingCatalogToast.name || '未命名'}」？`)) return;
                        setToastCustom((prev) => prev.filter((x) => x.id !== editingCatalogToast.id));
                        setEditingCatalogToast(null);
                        setCatAddKey('');
                        showToast('已删除自建配方');
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg  bg-[#FEE2E2] px-3 py-1.5 text-xs font-bold text-[#B91C1C] active:scale-95 transition-transform cursor-pointer"
                      title="删除这个自建配方"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </button>
                  )}
                  <div className="flex-1" />
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCatalogToast(null);
                      setCatAddKey('');
                    }}
                    className="rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#475569] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (editingCatalogToast.isCustom) {
                        setToastCustom((prev) => prev.map((x) => (x.id === editingCatalogToast.id ? editingCatalogToast : x)));
                      } else {
                        setToastPresetEdits((prev) => ({ ...prev, [editingCatalogToast.id]: editingCatalogToast }));
                      }
                      showToast(`已按官方原始配方录入「${editingCatalogToast.name}」`);
                      setEditingCatalogToast(null);
                      setCatAddKey('');
                    }}
                    className="rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    保存
                  </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
