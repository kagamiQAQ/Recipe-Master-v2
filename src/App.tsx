import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  UtensilsCrossed,
  BookOpen,
  Package,
  Flame,
  Croissant,
  Soup,
  Lock,
  Unlock,
  Plus,
  BookmarkPlus,
  RotateCcw,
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
} from 'recharts';

// ======================== TYPES ========================

type AppMode = 'cn' | 'toast';
type AppTab = 'recipe' | 'catalog' | 'pantry' | 'kcal';
const TAB_ORDER: AppTab[] = ['recipe', 'catalog', 'pantry', 'kcal'];
// 行内长按滑调克重时置位，滑动切页据此让位
const SLIDE_GATE = { active: false };
type CnStage = '主料' | '腌料' | '调料' | '碗汁' | '油';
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

interface IngOverride {
  c?: number;
  p?: number;
  f?: number;
  na?: number;
  g?: number;
  k?: number;
  addedSugar?: number;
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

// ======================== CONSTANTS & DATA ========================

const CN_STAGES: CnStage[] = ['主料', '腌料', '调料', '碗汁', '油'];
const CN_QUICK_STAGES: CnStage[] = ['主料', '腌料', '碗汁', '油'];

const STAGE_COLOR: Record<CnStage, string> = {
  主料: '#A8452E',
  腌料: '#B86B27',
  调料: '#8C3D1C',
  碗汁: '#3F6E82',
  油: '#6C7D47',
};

const STAGE_DEFAULT_CAT: Record<CnStage, string | null> = {
  主料: '肉类',
  腌料: '调味料',
  调料: null,
  碗汁: '调味料',
  油: '油脂',
};

const LS_KEY = 'recipe_master_react_v2_2_state';

const CN_LIB_BASE: Record<string, CnIng> = {"chickenbreast": {"k_id": "chickenbreast", "n": "鸡胸肉", "cat": "肉类", "w": 74.0, "f": 2.5, "c": 0.0, "p": 22.5, "k": 112.5, "na": 45.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "chickenleg": {"k_id": "chickenleg", "n": "鸡腿肉（去皮去骨）", "cat": "肉类", "w": 73.0, "f": 5.7, "c": 0.0, "p": 20.0, "k": 132.0, "na": 65.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "chickenleg_skinless_bonein": {"k_id": "chickenleg_skinless_bonein", "n": "鸡腿肉（去皮带骨）", "cat": "肉类", "w": 54.8, "f": 4.3, "c": 0.0, "p": 15.0, "k": 99.0, "na": 49.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "chickenleg_skinon_boneless": {"k_id": "chickenleg_skinon_boneless", "n": "鸡腿肉（带皮去骨）", "cat": "肉类", "w": 66.0, "f": 14.5, "c": 0.0, "p": 18.0, "k": 203.0, "na": 62.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "chickenleg_skinon_bonein": {"k_id": "chickenleg_skinon_bonein", "n": "鸡腿肉（带皮带骨）", "cat": "肉类", "w": 49.5, "f": 10.9, "c": 0.0, "p": 13.5, "k": 152.0, "na": 47.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "porklean": {"k_id": "porklean", "n": "猪瘦肉", "cat": "肉类", "w": 71.0, "f": 6.2, "c": 1.0, "p": 20.3, "k": 143.0, "na": 57.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "porkbelly": {"k_id": "porkbelly", "n": "五花肉", "cat": "肉类", "w": 55.0, "f": 30.8, "c": 0.0, "p": 14.1, "k": 333.0, "na": 55.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "beeflean": {"k_id": "beeflean", "n": "牛瘦肉", "cat": "肉类", "w": 68.0, "f": 5.5, "c": 1.2, "p": 21.3, "k": 145.0, "na": 58.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "porkloin": {"k_id": "porkloin", "n": "猪通脊", "cat": "肉类", "w": 71.0, "f": 7.9, "c": 0.0, "p": 20.2, "k": 154.0, "na": 45.0, "g": 500.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "porkfat": {"k_id": "porkfat", "n": "猪肥膘", "cat": "肉类", "w": 12.0, "f": 88.0, "c": 0.0, "p": 2.4, "k": 800.0, "na": 20.0, "g": 150.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": false}, "meat_saozi": {"k_id": "meat_saozi", "n": "豪华肉臊子", "cat": "肉类", "w": 55.0, "f": 16.9, "c": 11.4, "p": 15.4, "k": 255.0, "na": 1200.0, "g": 90.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "fishmeat": {"k_id": "fishmeat", "n": "鱼肉(巴沙/草鱼)", "cat": "水产", "w": 78.0, "f": 4.3, "c": 0.0, "p": 17.7, "k": 110.0, "na": 60.0, "g": 250.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "shrimp": {"k_id": "shrimp", "n": "虾仁", "cat": "水产", "w": 77.0, "f": 1.4, "c": 1.5, "p": 18.6, "k": 93.0, "na": 165.0, "g": 500.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "egg": {"k_id": "egg", "n": "鸡蛋", "cat": "蛋豆乳", "w": 75.2, "f": 10.0, "c": 0.7, "p": 12.6, "k": 144.0, "na": 131.0, "g": 50.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "eggwhite": {"k_id": "eggwhite", "n": "蛋白", "cat": "蛋豆乳", "w": 84.7, "f": 0.2, "c": 0.7, "p": 11.0, "k": 49.0, "na": 166.0, "g": 50.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "yolk": {"k_id": "yolk", "n": "蛋黄", "cat": "蛋豆乳", "w": 50.0, "f": 30.0, "c": 3.6, "p": 15.9, "k": 348.0, "na": 50.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "milk": {"k_id": "milk", "n": "牛奶", "cat": "蛋豆乳", "w": 87.7, "f": 4.5, "c": 5.5, "p": 4.0, "k": 78.5, "na": 44.0, "g": 100.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "milk40_cb": {"k_id": "milk40_cb", "n": "重百优选纯牛奶4.0", "cat": "蛋豆乳", "w": 86.0, "f": 4.5, "c": 5.5, "p": 4.0, "k": 78.0, "na": 55.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": true}, "tofu": {"k_id": "tofu", "n": "嫩豆腐", "cat": "蛋豆乳", "w": 89.0, "f": 4.5, "c": 2.4, "p": 4.0, "k": 66.1, "na": 7.0, "g": 300.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "tofugan": {"k_id": "tofugan", "n": "厚豆干", "cat": "蛋豆乳", "w": 67.0, "f": 7.4, "c": 8.3, "p": 15.8, "k": 163.5, "na": 126.0, "g": 150.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "carrot": {"k_id": "carrot", "n": "胡萝卜", "cat": "根茎类", "w": 88.2, "f": 0.2, "c": 8.8, "p": 1.0, "k": 39.0, "na": 69.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "onion": {"k_id": "onion", "n": "洋葱", "cat": "根茎类", "w": 89.0, "f": 0.2, "c": 9.0, "p": 1.1, "k": 40.0, "na": 4.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "mushroom": {"k_id": "mushroom", "n": "香菇(鲜)", "cat": "菌菇类", "w": 92.0, "f": 0.3, "c": 5.2, "p": 2.2, "k": 26.0, "na": 1.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "scallion": {"k_id": "scallion", "n": "小葱", "cat": "叶菜类", "w": 90.0, "f": 0.3, "c": 6.0, "p": 1.8, "k": 30.0, "na": 10.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "ginger": {"k_id": "ginger", "n": "姜", "cat": "调味料", "w": 87.0, "f": 0.8, "c": 8.0, "p": 1.3, "k": 41.0, "na": 14.0, "g": 15.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "garlic": {"k_id": "garlic", "n": "蒜", "cat": "调味料", "w": 63.0, "f": 0.2, "c": 27.0, "p": 4.5, "k": 128.0, "na": 17.0, "g": 15.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "cucumber": {"k_id": "cucumber", "n": "黄瓜", "cat": "瓜茄类", "w": 95.8, "f": 0.2, "c": 2.9, "p": 0.8, "k": 15.0, "na": 5.0, "g": 300.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "blackfungus": {"k_id": "blackfungus", "n": "黑木耳(干)", "cat": "菌菇类", "w": 10.7, "f": 1.5, "c": 65.7, "p": 12.1, "k": 335.0, "na": 49.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "potato": {"k_id": "potato", "n": "土豆", "cat": "根茎类", "w": 81.8, "f": 0.2, "c": 15.2, "p": 2.0, "k": 69.0, "na": 6.0, "g": 200.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "greenpepper": {"k_id": "greenpepper", "n": "青椒", "cat": "瓜茄类", "w": 93.0, "f": 0.2, "c": 5.4, "p": 1.0, "k": 22.0, "na": 3.0, "g": 250.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "pickledmustard": {"k_id": "pickledmustard", "n": "酸菜", "cat": "其他蔬菜", "w": 90.0, "f": 0.5, "c": 3.8, "p": 1.7, "k": 27.0, "na": 1800.0, "g": 400.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "enoki": {"k_id": "enoki", "n": "金针菇", "cat": "菌菇类", "w": 90.0, "f": 0.4, "c": 6.0, "p": 2.4, "k": 37.0, "na": 4.0, "g": 200.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "celtuce": {"k_id": "celtuce", "n": "莴笋", "cat": "根茎类", "w": 95.5, "f": 0.1, "c": 2.8, "p": 1.0, "k": 16.0, "na": 37.0, "g": 200.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "pickledginger": {"k_id": "pickledginger", "n": "酸姜", "cat": "其他蔬菜", "w": 88.0, "f": 0.2, "c": 6.5, "p": 1.0, "k": 32.0, "na": 1200.0, "g": 50.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "tomato_provence": {"k_id": "tomato_provence", "n": "普罗旺斯番茄", "cat": "瓜茄类", "w": 94.5, "f": 0.2, "c": 3.9, "p": 0.9, "k": 21.0, "na": 5.0, "g": 300.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "driedshiitake": {"k_id": "driedshiitake", "n": "香菇(干)", "cat": "菌菇类", "w": 13.0, "f": 1.8, "c": 50.0, "p": 20.0, "k": 275.0, "na": 11.0, "g": 8.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "celery": {"k_id": "celery", "n": "芹菜", "cat": "叶菜类", "w": 95.0, "f": 0.1, "c": 3.0, "p": 0.8, "k": 16.0, "na": 159.0, "g": 200.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "xingbaogu": {"k_id": "xingbaogu", "n": "杏鲍菇", "cat": "菌菇类", "w": 88.5, "f": 0.1, "c": 8.3, "p": 1.3, "k": 31.0, "na": 2.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "koumo": {"k_id": "koumo", "n": "口蘑", "cat": "菌菇类", "w": 91.2, "f": 0.2, "c": 4.5, "p": 2.9, "k": 24.0, "na": 5.0, "g": 100.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "baicai": {"k_id": "baicai", "n": "白菜", "cat": "叶菜类", "w": 95.0, "f": 0.2, "c": 3.2, "p": 1.5, "k": 18.0, "na": 58.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "bocai": {"k_id": "bocai", "n": "菠菜", "cat": "叶菜类", "w": 91.2, "f": 0.3, "c": 4.5, "p": 2.6, "k": 28.0, "na": 85.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "shengcai": {"k_id": "shengcai", "n": "生菜", "cat": "叶菜类", "w": 95.7, "f": 0.3, "c": 2.0, "p": 1.3, "k": 15.0, "na": 33.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "youmaicai": {"k_id": "youmaicai", "n": "油麦菜", "cat": "叶菜类", "w": 95.0, "f": 0.4, "c": 2.1, "p": 1.4, "k": 15.0, "na": 40.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "xiaobaicai": {"k_id": "xiaobaicai", "n": "小白菜", "cat": "叶菜类", "w": 94.5, "f": 0.3, "c": 2.7, "p": 1.5, "k": 17.0, "na": 74.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "jiucai": {"k_id": "jiucai", "n": "韭菜", "cat": "叶菜类", "w": 92.0, "f": 0.4, "c": 4.6, "p": 2.4, "k": 26.0, "na": 8.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "kongxincai": {"k_id": "kongxincai", "n": "空心菜", "cat": "叶菜类", "w": 92.7, "f": 0.3, "c": 3.6, "p": 2.2, "k": 20.0, "na": 94.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "luobo": {"k_id": "luobo", "n": "萝卜", "cat": "根茎类", "w": 93.0, "f": 0.1, "c": 4.5, "p": 0.9, "k": 21.0, "na": 62.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "lianou": {"k_id": "lianou", "n": "莲藕", "cat": "根茎类", "w": 77.9, "f": 0.2, "c": 16.4, "p": 1.9, "k": 73.0, "na": 44.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "shanyao": {"k_id": "shanyao", "n": "山药", "cat": "根茎类", "w": 84.8, "f": 0.2, "c": 12.4, "p": 1.9, "k": 57.0, "na": 18.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "yutou": {"k_id": "yutou", "n": "芋头", "cat": "根茎类", "w": 78.9, "f": 0.2, "c": 18.1, "p": 2.2, "k": 81.0, "na": 33.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "lipuyutou": {"k_id": "lipuyutou", "n": "去皮荔浦芋头", "cat": "根茎类", "w": 79.0, "f": 0.2, "c": 18.5, "p": 2.2, "k": 82.0, "na": 25.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "xihongshi": {"k_id": "xihongshi", "n": "西红柿", "cat": "瓜茄类", "w": 94.4, "f": 0.2, "c": 3.9, "p": 0.9, "k": 20.0, "na": 5.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "qiezi": {"k_id": "qiezi", "n": "茄子", "cat": "瓜茄类", "w": 93.4, "f": 0.2, "c": 4.9, "p": 1.1, "k": 23.0, "na": 5.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "donggua": {"k_id": "donggua", "n": "冬瓜", "cat": "瓜茄类", "w": 96.6, "f": 0.2, "c": 2.6, "p": 0.4, "k": 12.0, "na": 2.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "nangua": {"k_id": "nangua", "n": "南瓜", "cat": "瓜茄类", "w": 93.5, "f": 0.1, "c": 5.3, "p": 0.7, "k": 23.0, "na": 1.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "sigua": {"k_id": "sigua", "n": "丝瓜", "cat": "瓜茄类", "w": 94.3, "f": 0.2, "c": 4.2, "p": 1.0, "k": 20.0, "na": 3.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "kugua": {"k_id": "kugua", "n": "苦瓜", "cat": "瓜茄类", "w": 93.4, "f": 0.1, "c": 4.9, "p": 1.0, "k": 22.0, "na": 3.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "doujiao": {"k_id": "doujiao", "n": "豆角", "cat": "豆类", "w": 89.0, "f": 0.2, "c": 6.7, "p": 2.4, "k": 34.0, "na": 4.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "sijidou": {"k_id": "sijidou", "n": "四季豆", "cat": "豆类", "w": 90.3, "f": 0.4, "c": 5.7, "p": 2.0, "k": 30.0, "na": 8.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "wandou": {"k_id": "wandou", "n": "豌豆", "cat": "豆类", "w": 72.0, "f": 0.3, "c": 21.2, "p": 7.4, "k": 111.0, "na": 2.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "maodou": {"k_id": "maodou", "n": "毛豆", "cat": "豆类", "w": 67.5, "f": 5.0, "c": 10.5, "p": 13.1, "k": 131.0, "na": 3.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "helandou": {"k_id": "helandou", "n": "荷兰豆", "cat": "豆类", "w": 89.0, "f": 0.2, "c": 6.9, "p": 2.5, "k": 30.0, "na": 6.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "jiangdou": {"k_id": "jiangdou", "n": "豇豆", "cat": "豆类", "w": 89.2, "f": 0.2, "c": 6.7, "p": 2.5, "k": 34.0, "na": 3.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "pinggu": {"k_id": "pinggu", "n": "平菇", "cat": "菌菇类", "w": 93.1, "f": 0.3, "c": 4.6, "p": 1.9, "k": 24.0, "na": 6.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "muer_wet": {"k_id": "muer_wet", "n": "木耳(鲜/泡发)", "cat": "菌菇类", "w": 89.5, "f": 0.2, "c": 6.0, "p": 1.5, "k": 27.0, "na": 5.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "xilanhua": {"k_id": "xilanhua", "n": "西兰花", "cat": "花菜类", "w": 89.3, "f": 0.6, "c": 4.3, "p": 4.1, "k": 36.0, "na": 19.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "huayecai": {"k_id": "huayecai", "n": "花椰菜", "cat": "花菜类", "w": 92.1, "f": 0.2, "c": 4.6, "p": 2.1, "k": 26.0, "na": 32.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "jielan": {"k_id": "jielan", "n": "芥蓝", "cat": "花菜类", "w": 91.8, "f": 0.4, "c": 3.6, "p": 2.8, "k": 25.0, "na": 50.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "xilantai": {"k_id": "xilantai", "n": "西兰苔", "cat": "花菜类", "w": 89.0, "f": 0.4, "c": 5.5, "p": 3.0, "k": 33.0, "na": 20.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "apple": {"k_id": "apple", "n": "苹果", "cat": "水果", "w": 85.6, "f": 0.2, "c": 13.8, "p": 0.3, "k": 52.0, "na": 1.0, "g": 200.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "cornstarch": {"k_id": "cornstarch", "n": "玉米淀粉", "cat": "粉与淀粉", "w": 13.0, "f": 0.1, "c": 85.0, "p": 0.3, "k": 345.0, "na": 2.0, "g": 40.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "potatostarch": {"k_id": "potatostarch", "n": "土豆淀粉", "cat": "粉与淀粉", "w": 18.0, "f": 0.1, "c": 80.0, "p": 0.4, "k": 327.0, "na": 6.0, "g": 50.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "tapioca": {"k_id": "tapioca", "n": "木薯淀粉", "cat": "粉与淀粉", "w": 13.0, "f": 0.1, "c": 87.0, "p": 0.1, "k": 350.0, "na": 1.0, "g": 40.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "wheatflour": {"k_id": "wheatflour", "n": "中筋面粉", "cat": "粉与淀粉", "w": 12.0, "f": 1.5, "c": 73.0, "p": 10.5, "k": 350.0, "na": 2.0, "g": 50.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "riceflour": {"k_id": "riceflour", "n": "糯米粉", "cat": "粉与淀粉", "w": 11.5, "f": 1.0, "c": 80.0, "p": 6.5, "k": 356.0, "na": 1.0, "g": 50.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "qiaotou_steammix": {"k_id": "qiaotou_steammix", "n": "桥头粉蒸肉调料", "cat": "粉与淀粉", "w": 15.0, "f": 7.1, "c": 65.6, "p": 6.9, "k": 357.0, "na": 2088.0, "g": 50.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "breadcrumb": {"k_id": "breadcrumb", "n": "面包糠", "cat": "粉与淀粉", "w": 5.0, "f": 5.0, "c": 75.0, "p": 12.0, "k": 395.0, "na": 500.0, "g": 30.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "purplepotato": {"k_id": "purplepotato", "n": "紫薯粉", "cat": "粉与淀粉", "w": 6.5, "f": 0.7, "c": 82.0, "p": 4.5, "k": 353.0, "na": 30.0, "g": 30.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "multigrainrice": {"k_id": "multigrainrice", "n": "杂粮饭", "cat": "主食", "w": 54.0, "f": 1.6, "c": 40.0, "p": 4.2, "k": 191.2, "na": 5.0, "g": 150.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "sams_oats": {"k_id": "sams_oats", "n": "山姆高纤快熟燕麦片", "cat": "主食", "w": 9.0, "f": 13.6, "c": 54.7, "p": 12.2, "k": 390.0, "na": 10.0, "g": 100.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "wuchangrice_cb": {"k_id": "wuchangrice_cb", "n": "重百优选五常大米", "cat": "主食", "w": 13.5, "f": 0.9, "c": 78.3, "p": 6.1, "k": 351.0, "na": 2.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "blackrice_zyc": {"k_id": "blackrice_zyc", "n": "邹有才东北黑米", "cat": "主食", "w": 12.0, "f": 2.9, "c": 75.6, "p": 7.7, "k": 364.0, "na": 4.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "oatrice_ne": {"k_id": "oatrice_ne", "n": "东北燕麦米", "cat": "主食", "w": 11.5, "f": 7.8, "c": 65.9, "p": 12.0, "k": 385.0, "na": 5.0, "g": 100.0, "stage": "主料", "main": true, "salt": false, "sugar": false, "liq": false}, "salt": {"k_id": "salt", "n": "食盐", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "na": 39300.0, "g": 9.0, "stage": "粉料", "main": false, "salt": true, "sugar": false, "liq": false}, "sugar": {"k_id": "sugar", "n": "白砂糖", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 400.0, "na": 1.0, "g": 6.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 100.0}, "honey": {"k_id": "honey", "n": "蜂蜜", "cat": "调味料", "w": 20.0, "f": 0.0, "c": 80.0, "p": 0.3, "k": 321.0, "na": 5.0, "g": 20.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 80.0}, "allulose": {"k_id": "allulose", "n": "阿洛酮糖", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 40.0, "na": 0.0, "g": 10.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 0.0}, "allulose45": {"k_id": "allulose45", "n": "阿洛酮糖4.5倍甜", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 40.0, "na": 0.0, "g": 3.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 0.0}, "erythritol": {"k_id": "erythritol", "n": "赤藓糖醇", "cat": "调味料", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 0.0, "na": 0.0, "g": 6.0, "stage": "腌制", "main": false, "salt": false, "sugar": true, "liq": false, "addedSugar": 0.0}, "msg": {"k_id": "msg", "n": "味精", "cat": "调味料", "w": 0.5, "f": 0.0, "c": 25.0, "p": 40.0, "k": 150.0, "na": 8160.0, "g": 12.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "chickenbouillon": {"k_id": "chickenbouillon", "n": "鸡精", "cat": "调味料", "w": 3.0, "f": 1.2, "c": 45.0, "p": 10.0, "k": 230.0, "na": 20000.0, "g": 6.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 5.0}, "lightsoy": {"k_id": "lightsoy", "n": "李锦记味极鲜生抽", "cat": "调味料", "w": 72.0, "f": 0.0, "c": 6.0, "p": 10.0, "k": 64.0, "na": 7510.0, "g": 20.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": true, "addedSugar": 4.5}, "darksoy": {"k_id": "darksoy", "n": "味达美冰糖老抽", "cat": "调味料", "w": 52.0, "f": 0.0, "c": 28.7, "p": 9.3, "k": 152.0, "na": 6667.0, "g": 10.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": true, "addedSugar": 25.0}, "oyster": {"k_id": "oyster", "n": "海天上等蚝油", "cat": "调味料", "w": 72.0, "f": 0.0, "c": 15.3, "p": 3.3, "k": 74.4, "na": 4280.0, "g": 15.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": true, "addedSugar": 11.0}, "pixiandouban": {"k_id": "pixiandouban", "n": "丹丹郫县豆瓣酱", "cat": "调味料", "w": 55.0, "f": 1.3, "c": 16.9, "p": 7.4, "k": 109.0, "na": 6200.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 2.0}, "whitevinegar": {"k_id": "whitevinegar", "n": "白醋", "cat": "调味料", "w": 95.0, "f": 0.0, "c": 1.0, "p": 0.0, "k": 18.0, "na": 10.0, "g": 10.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "wine": {"k_id": "wine", "n": "料酒", "cat": "调味料", "w": 92.0, "f": 0.0, "c": 4.0, "p": 0.5, "k": 30.0, "na": 1000.0, "g": 15.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": true}, "whitepepper": {"k_id": "whitepepper", "n": "白胡椒粉", "cat": "调味料", "w": 10.0, "f": 2.0, "c": 60.0, "p": 10.0, "k": 300.0, "na": 30.0, "g": 2.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "blackpepper": {"k_id": "blackpepper", "n": "黑胡椒粉", "cat": "调味料", "w": 9.0, "f": 3.0, "c": 60.0, "p": 10.0, "k": 310.0, "na": 20.0, "g": 2.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "cuminpowder": {"k_id": "cuminpowder", "n": "孜然粉", "cat": "调味料", "w": 8.1, "f": 22.3, "c": 44.2, "p": 17.8, "k": 375.0, "na": 168.0, "g": 2.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "onionpowder": {"k_id": "onionpowder", "n": "葱姜蒜粉", "cat": "调味料", "w": 8.0, "f": 2.0, "c": 60.0, "p": 10.0, "k": 300.0, "na": 40.0, "g": 3.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "gingerpowder": {"k_id": "gingerpowder", "n": "生姜粉", "cat": "调味料", "w": 10.0, "f": 4.2, "c": 71.6, "p": 9.0, "k": 335.0, "na": 27.0, "g": 1.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "onionpow": {"k_id": "onionpow", "n": "洋葱粉", "cat": "调味料", "w": 5.0, "f": 1.0, "c": 79.1, "p": 10.4, "k": 341.0, "na": 73.0, "g": 2.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "garlicpow": {"k_id": "garlicpow", "n": "大蒜粉", "cat": "调味料", "w": 6.0, "f": 0.7, "c": 72.7, "p": 16.6, "k": 331.0, "na": 60.0, "g": 2.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "orleansmix": {"k_id": "orleansmix", "n": "极美滋新奥尔良腌料浓香", "cat": "调味料", "w": 5.0, "f": 3.0, "c": 56.0, "p": 5.0, "k": 271.0, "na": 12000.0, "g": 20.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 45.0}, "pickledchili": {"k_id": "pickledchili", "n": "泡椒", "cat": "调味料", "w": 87.0, "f": 0.4, "c": 6.2, "p": 1.2, "k": 33.0, "na": 2200.0, "g": 50.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 0.0}, "drychili": {"k_id": "drychili", "n": "干辣椒", "cat": "调味料", "w": 10.0, "f": 17.0, "c": 50.0, "p": 12.0, "k": 401.0, "na": 30.0, "g": 4.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "sichuanpepper": {"k_id": "sichuanpepper", "n": "花椒", "cat": "调味料", "w": 10.0, "f": 9.0, "c": 64.0, "p": 7.0, "k": 365.0, "na": 35.0, "g": 10.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "shisanxiang": {"k_id": "shisanxiang", "n": "十三香", "cat": "调味料", "w": 10.0, "f": 7.2, "c": 62.5, "p": 10.3, "k": 356.0, "na": 60.0, "g": 0.5, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "heinz_ketchup0": {"k_id": "heinz_ketchup0", "n": "亨氏0脂番茄沙司", "cat": "调味料", "w": 85.0, "f": 0.0, "c": 8.0, "p": 2.0, "k": 40.0, "na": 950.0, "g": 10.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 0.0}, "kikkoman_sukiyaki": {"k_id": "kikkoman_sukiyaki", "n": "万字日式寿喜烧调味汁", "cat": "调味料", "w": 60.0, "f": 0.6, "c": 28.4, "p": 2.0, "k": 127.0, "na": 2600.0, "g": 10.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 24.0}, "redyeast": {"k_id": "redyeast", "n": "红曲粉", "cat": "调味料", "w": 8.0, "f": 3.0, "c": 70.0, "p": 12.0, "k": 350.0, "na": 10.0, "g": 2.0, "stage": "腌制", "main": false, "salt": false, "sugar": false, "liq": false}, "ice": {"k_id": "ice", "n": "冰/冰水", "cat": "液体", "w": 100.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "na": 0.0, "g": 180.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "water": {"k_id": "water", "n": "清水", "cat": "液体", "w": 100.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "na": 0.0, "g": 120.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "stock": {"k_id": "stock", "n": "高汤", "cat": "液体", "w": 96.0, "f": 1.0, "c": 0.0, "p": 2.0, "k": 20.0, "na": 300.0, "g": 100.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true}, "pickledchiliwater": {"k_id": "pickledchiliwater", "n": "泡椒水", "cat": "液体", "w": 92.0, "f": 0.0, "c": 1.5, "p": 0.2, "k": 7.0, "na": 2500.0, "g": 70.0, "stage": "打水", "main": false, "salt": false, "sugar": false, "liq": true, "addedSugar": 0.0}, "oil": {"k_id": "oil", "n": "植物油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 899.0, "na": 0.0, "g": 15.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "rapeseedoil": {"k_id": "rapeseedoil", "n": "菜籽油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 883.0, "na": 0.0, "g": 35.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "lard": {"k_id": "lard", "n": "猪油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 902.0, "na": 0.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "butter": {"k_id": "butter", "n": "黄油", "cat": "油脂", "w": 17.0, "f": 83.0, "c": 0.5, "p": 0.6, "k": 740.0, "na": 11.0, "g": 20.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "sesameoil": {"k_id": "sesameoil", "n": "香油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 898.0, "na": 1.0, "g": 5.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "soda": {"k_id": "soda", "n": "小苏打", "cat": "添加剂", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "na": 27360.0, "g": 6.0, "stage": "粉料", "main": false, "salt": false, "sugar": false, "liq": false}, "xiaomila": {"k_id": "xiaomila", "n": "小米辣", "cat": "调味料", "w": 88.0, "f": 0.4, "c": 7.5, "p": 1.9, "k": 38.0, "na": 8.0, "g": 10.0, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false}, "lactonetofu": {"k_id": "lactonetofu", "n": "钱豆业内酯豆腐", "cat": "蛋豆乳", "w": 92.0, "f": 1.4, "c": 2.2, "p": 3.9, "k": 37.3, "na": 0.0, "g": 400.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "jinshanxuecai": {"k_id": "jinshanxuecai", "n": "津山口福雪菜", "cat": "其他蔬菜", "w": 86.0, "f": 2.3, "c": 5.2, "p": 1.2, "k": 46.4, "na": 1760.0, "g": 100.0, "stage": "主料", "main": false, "salt": false, "sugar": false, "liq": false}, "shaojiaojiang": {"k_id": "shaojiaojiang", "n": "烧椒酱", "cat": "调味料", "w": 65.0, "f": 18.0, "c": 9.0, "p": 2.0, "k": 206.0, "na": 2800.0, "g": 2.2, "stage": "调料", "main": false, "salt": false, "sugar": false, "liq": false, "addedSugar": 1.5}};
const CN_CAT_ORDER: string[] = ["肉类", "水产", "蛋豆乳", "叶菜类", "根茎类", "瓜茄类", "豆类", "菌菇类", "花菜类", "其他蔬菜", "水果", "粉与淀粉", "主食", "调味料", "液体", "油脂", "添加剂"];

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
const CN_PRESETS: CnRecipe[] = [{"id":"qingchao_xilantai","createdAt":1798349057667,"name":"清炒西兰苔","tag":"少油 · 清淡 · 快手","seasonName":"炒菜","cookedW":0,"splits":1,"note":"300g 西兰苔 + 3g 油 + 2g 盐 + 5g 生抽；未填实测熟重时按「花菜类」出成率 84% 估算熟重约 261.5g。","tips":["西兰苔焯水 <b>30 秒</b> 再大火快炒，脆嫩不发黄","生抽 5g 与盐 2g 同用，盐量约 <b>1.03%</b>（按主料 300g），添加糖仅 0.23g"],"items":[{"key":"xilantai","g":300,"stage":"主料"},{"key":"oil","g":3,"stage":"油"},{"key":"salt","g":2,"stage":"调料"},{"key":"lightsoy","g":5,"stage":"调料"}],"steps":[{"time":"2 分钟","title":"处理焯水","desc":"西兰苔洗净切段，水开后焯 <b>30 秒</b> 捞出沥干（焯水用盐不计入配方）。"},{"time":"1 分钟","title":"快炒调味","desc":"热锅下 <b>3g 油</b>，大火下西兰苔快炒，淋 <b>5g 生抽</b>、撒 <b>2g 盐</b> 翻匀出锅。"}]},{"id":"chickenball","name":"鸡胸肉丸","tag":"无肥肉 · 全蛋乳化 · 水煮Q弹","seasonName":"丸滑类","cookedW":1185,"splits":3,"note":"","tips":["小苏打是嫩化核心：调 pH 让肉吸水，<b>不能省</b>","全程低温，肉糜控制在 <b>10℃ 以下</b>，打浆用冰不用水","水煮全程不沸腾，大火沸煮会煮散、口感发老","过冰水不能省，骤冷让表面收缩锁水","淀粉 4% 不建议再减，它是 Q 弹骨架","肉量大时分两批打（每批 ≤1000g），防绞肉机过热"],"items":[{"key":"chickenbreast","g":1000,"stage":"主料"},{"key":"salt","g":8,"stage":"粉料"},{"key":"sugar","g":6,"stage":"腌制"},{"key":"allulose","g":10,"stage":"腌制"},{"key":"cornstarch","g":40,"stage":"粉料"},{"key":"whitepepper","g":2,"stage":"粉料"},{"key":"soda","g":6,"stage":"粉料"},{"key":"msg","g":12,"stage":"粉料"},{"key":"onionpowder","g":3,"stage":"粉料"},{"key":"egg","g":50,"stage":"打水"},{"key":"ice","g":180,"stage":"打水"}],"steps":[{"time":"提前冷冻 30 分钟","title":"切肉冷冻","desc":"鸡胸肉切薄片平铺，冷冻至<b>表面刚硬、内部微冻</b>。"},{"time":"高速打 · 数 123 为一次","title":"第一次打浆","desc":"<b>冷冻肉片 + 全部调味粉料</b>入绞肉机，高速打至初步成糜。"},{"time":"打 10 次","title":"加全蛋液","desc":"倒入打散蛋液，高速打 <b>10 次</b>，蛋黄卵磷脂帮助乳化。"},{"time":"每次打 15 次 × 3 次","title":"分次加冰","desc":"<b>分 3 次</b>加冰，每次 1/3、每次高速打 15 次；一次性倒入会油水分离。"},{"time":"5 秒 × 8 次","title":"收尾打浆","desc":"整理缸壁，高速 <b>5 秒一次共 8 次</b>，至肉糜粘稠发白有弹性。"},{"time":"10~12 分钟","title":"水煮丸子","desc":"水烧到密集气泡（80~85℃）关火下丸子，<b>全程不沸腾</b>，煮 10~12 分钟至浮起。"},{"time":"1~2 分钟","title":"过冰水定型","desc":"捞出立即冰水浸 <b>1~2 分钟</b>，骤冷锁水更脆弹。"}]},{"id":"lunchmeat","name":"午餐肉","tag":"无肥肉 · 蒸制 · 冷藏定型","seasonName":"午餐肉灌肠","cookedW":1277,"splits":4,"note":"","tips":["打肉全程低温，升温明显时冷冻 10 分钟再打","冰水必须分次加，一次倒入会油水分离","无肥肉成品偏紧实弹牙、水润不柴","觉得偏紧可增加补偿冰水 10~20g","肉量少可缩短蒸制，以中心熟透为准","红曲粉只上色，按需可减半"],"items":[{"key":"porklean","g":1000,"stage":"主料"},{"key":"salt","g":3.3,"stage":"腌制"},{"key":"sugar","g":6,"stage":"腌制"},{"key":"potatostarch","g":10,"stage":"腌制"},{"key":"redyeast","g":1.6,"stage":"腌制"},{"key":"water","g":40,"stage":"腌制"},{"key":"salt","g":8.4,"stage":"粉料"},{"key":"sugar","g":10,"stage":"粉料"},{"key":"potatostarch","g":50,"stage":"粉料"},{"key":"redyeast","g":0.4,"stage":"粉料"},{"key":"msg","g":6,"stage":"粉料"},{"key":"chickenbouillon","g":6,"stage":"粉料"},{"key":"whitepepper","g":1,"stage":"粉料"},{"key":"blackpepper","g":2,"stage":"粉料"},{"key":"egg","g":50,"stage":"打水"},{"key":"ice","g":160,"stage":"打水"}],"steps":[{"time":"冷冻 1 小时","title":"切肉腌制","desc":"取 <b>30%</b> 瘦肉切薄片刀背拍散，加腌制料抓匀；其余切小块入冷冻 1 小时。"},{"time":"5 分钟","title":"混合粉料","desc":"盐、糖、淀粉、红曲粉、味精、鸡精、黑白胡椒混合均匀。"},{"time":"8~10 分钟","title":"打肉起胶","desc":"肉块 + 粉料 + 全蛋液高速打 5 下；<b>分 3~4 次加冰水</b>，每次打 10~12 下；打至发白起胶；最后放腌制肉片打 3 下保留颗粒。"},{"time":"蒸 40 分钟 + 焖 15 分钟","title":"装模蒸制","desc":"模具喷油，肉馅单向搅拌排气，<b>分层铺入压紧</b>；盖锡纸，上汽后最小火蒸 40 分钟，关火焖 15 分钟。"},{"time":"冷藏 4 小时以上","title":"冷却定型","desc":"完全冷却脱模，冷藏 <b>4 小时以上</b>再切片，紧实不散。"}]},{"id":"cucumberpork","name":"黄瓜木耳炒肉35g油生重","tag":"炒菜 · 家常快炒 · 约 1292 kcal（生料）","seasonName":"炒菜","cookedW":0,"splits":1,"note":"截图参考口径：生料投入总热量约 1292 kcal（碳水 47g / 蛋白 116g / 脂肪 73g）。黑木耳按干重 20g 计，提前泡发后沥干再炒；出锅称重后可在「热量」页填入实测熟重，自动核算每 100g 熟重热量与碳蛋脂。","tips":["黑木耳按<b>干重 20g</b> 入账，泡发后重量会增加约 6~8 倍，不影响热量计算","老抽 25g 与蚝油 5g 已含不少钠，咸度已按非小苏打钠折算盐当量显示","控制油脂时可按需减少菜籽油克数，整批热量与脂肪供能比会实时下降","出锅冷却称一次<b>实测熟重</b>填入输入框，每 100g 熟重碳蛋脂即准确"],"items":[{"key":"porkloin","g":500,"stage":"主料"},{"key":"cucumber","g":620,"stage":"主料"},{"key":"blackfungus","g":20,"stage":"主料"},{"key":"cornstarch","g":10,"stage":"腌料"},{"key":"oyster","g":5,"stage":"腌料"},{"key":"darksoy","g":25,"stage":"腌料"},{"key":"rapeseedoil","g":35,"stage":"油"}],"steps":[{"time":"提前泡发","title":"泡发木耳","desc":"干黑木耳 <b>20g</b> 提前泡发洗净、去根撕小朵，沥干水分备用。"},{"time":"10 分钟","title":"切配腌肉","desc":"猪通脊切片，加<b>生粉 10g、海天蚝油 5g、老抽 25g</b> 抓匀腌制 10 分钟；黄瓜切片。"},{"time":"中大火 2~3 分钟","title":"滑炒肉片","desc":"热锅下部分菜籽油（共 <b>35g</b>），滑炒肉片至变色断生后盛出备用。"},{"time":"大火 2~3 分钟","title":"合炒出锅","desc":"余油下木耳、黄瓜大火快炒断生，倒回肉片翻匀收汁即可；出锅后可称量实测熟重填入「热量」页。"}]},{"id":"steamedchicken","name":"粉蒸鸡胸肉土豆（桥头调料）","tag":"蒸菜 · 高蛋白低脂 · 桥头粉蒸肉调料实测营养表","seasonName":"蒸菜","cookedW":0,"splits":1,"note":"按包装实拍营养表录入「桥头粉蒸肉调料」（每100g：1495kJ≈357kcal / 蛋白6.9g / 脂肪7.1g / 碳水65.6g / 钠2088mg）。原帖按普通蒸肉米粉整份约512kcal；改用桥头调料50g后整份约570kcal，且调料本身已含较足钠（约1044mg），生抽老抽蚝油按原方即可不用再额外加盐。小苏打腌后已洗净沥干，不计入最终食盐摄入。","tips":["小苏打腌后已清水洗净，仅起嫩化作用，配方清单不将其钠计入","桥头粉蒸肉调料 50g 已含钠 <b>1044mg</b>，叠加生抽/老抽/蚝油后咸度足够，无需额外放盐","原图普通蒸肉米粉 50g 计 126kcal（整份约 512kcal）；桥头调料 50g 为 178.5kcal，热量略高约 52kcal","葱姜少许、葱花点缀热量极低，未单独入账；如加较多可从搜索栏补充"],"items":[{"key":"chickenbreast","g":200,"stage":"主料"},{"key":"lightsoy","g":8,"stage":"腌制"},{"key":"darksoy","g":3,"stage":"腌制"},{"key":"oyster","g":5,"stage":"腌制"},{"key":"blackpepper","g":1,"stage":"腌制"},{"key":"qiaotou_steammix","g":50,"stage":"粉料"},{"key":"potato","g":200,"stage":"后加"}],"steps":[{"time":"腌 15 分钟","title":"小苏打腌肉洗净","desc":"鸡胸肉 <b>200g</b> 切片，加适量小苏打抓匀腌 15 分钟，再用清水洗净、<b>沥干水分</b>。"},{"time":"抓匀入味","title":"调味去腥","desc":"加少许葱姜去腥，依次放入<b>生抽 8g、老抽 3g、蚝油 5g、黑胡椒粉 适量</b>，抓匀入味。"},{"time":"均匀裹粉","title":"裹蒸肉米粉","desc":"倒入<b>桥头粉蒸肉调料 50g</b>，抓拌均匀，让每片肉都裹上米粉。"},{"time":"铺盘","title":"土豆铺底","desc":"土豆 <b>200g</b>（约 1 个）切片铺在盘底，再将裹好粉的鸡胸肉均匀铺在上面。"},{"time":"水开蒸 20 分钟","title":"中大火蒸制","desc":"水开后中大火蒸 <b>20 分钟</b>至鸡肉和土豆熟透。"},{"time":"出锅","title":"撒葱花","desc":"出锅撒少许葱花点缀即可；冷却后称重可填入「热量」页实测熟重。"}]},{"id":"yuxiangchicken","name":"鱼香肉丝","tag":"炒菜 · 仅 3g 油 · 鱼香碗汁 · 含木耳 · 低脂高蛋白","seasonName":"炒菜","cookedW":0,"splits":1,"note":"已计入植物油 3g。黑木耳按干重 15g 计，提前泡发切丝后入锅。代糖暂按阿洛酮糖 5g 计；若使用 0kcal 赤藓糖醇可在参数页替换。已按丹丹郫县豆瓣酱营养表（碳16.9/蛋7.4/脂1.3，约109 kcal/100g）录入，钠可按瓶身微调。","tips":["下碗汁前务必<b>重新搅匀</b>，避免玉米淀粉沉底结块","小苏打 <b>1.5g</b> 嫩化鸡胸肉，若偏重碱味可先用清水抓洗后再调味","郫县豆瓣酱 20g 含钠约 <b>1240mg</b>，叠加两份生抽/老抽后整体偏咸口，无需另加盐","已计入 <b>植物油 3g</b>（约 27 kcal），如额外补油请在配方页调整克重"],"items":[{"key":"chickenbreast","g":375,"stage":"主料"},{"key":"carrot","g":500,"stage":"主料"},{"key":"greenpepper","g":250,"stage":"主料"},{"key":"blackfungus","g":15,"stage":"主料"},{"key":"lightsoy","g":8,"stage":"腌料"},{"key":"darksoy","g":2,"stage":"腌料"},{"key":"blackpepper","g":0.5,"stage":"腌料"},{"key":"cornstarch","g":5,"stage":"腌料"},{"key":"soda","g":1.5,"stage":"腌料"},{"key":"lightsoy","g":8,"stage":"碗汁"},{"key":"darksoy","g":4,"stage":"碗汁"},{"key":"allulose","g":5,"stage":"碗汁"},{"key":"pixiandouban","g":20,"stage":"碗汁"},{"key":"cornstarch","g":5,"stage":"碗汁"},{"key":"water","g":70,"stage":"碗汁"},{"key":"whitevinegar","g":10,"stage":"碗汁"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"腌 15 分钟","title":"鸡胸肉腌制","desc":"鸡胸肉 <b>375g（7两）</b> 切丝，加<b>生抽 8g、老抽 2g、黑胡椒粉 0.5g、玉米淀粉 5g、小苏打 1.5g</b> 抓匀腌 15 分钟。"},{"time":"提前备好","title":"调鱼香碗汁","desc":"碗中加入<b>生抽 8g、老抽 4g、代糖 5g、郫县豆瓣酱 20g、玉米淀粉 5g、清水 70g、白醋 10g</b>，搅匀备用。"},{"time":"泡发切丝","title":"处理配菜","desc":"胡萝卜 <b>500g（1斤）</b>、青椒 <b>250g（半斤）</b> 切丝；干黑木耳 <b>15g</b> 提前泡发洗净切丝。"},{"time":"中大火炒熟","title":"合炒勾芡","desc":"热锅放<b>植物油 3g</b> 先滑熟鸡丝，再下胡萝卜与木耳翻炒断生，放青椒与搅匀的碗汁大火翻炒收汁至芡亮挂匀即可。"}]},{"id":"shuihuajipian","name":"水滑鸡片","tag":"汤羹类 · 极低脂高蛋白 · 仅 3g 油 · 清爽脆嫩","seasonName":"汤羹类","cookedW":0,"splits":1,"note":"高蛋白极低脂家常快手菜，仅用 3g 油。胡萝卜、青椒、黄瓜共 1000g 蔬菜配 300g 鸡胸肉；小苏打 1g 嫩化鸡片，出锅称重后可在「热量」页填入实测熟重自动核算每 100g 熟重热量与碳蛋脂。","tips":["油仅 <b>3g</b>，建议用不粘锅配合少许热水“水煎/水滑”防粘","小苏打 <b>1g</b> 嫩化效果明显，腌制时间不宜过长（10~15 分钟即可）","整体盐仅 1g + 生抽 8g（约 937mg 钠），偏清淡；重口可按需补盐或生抽","出锅冷却称一次<b>实测熟重</b>填入「热量」页，即可获得准确每 100g 熟重碳蛋脂"],"items":[{"key":"chickenbreast","g":300,"stage":"主料"},{"key":"carrot","g":500,"stage":"主料"},{"key":"greenpepper","g":250,"stage":"主料"},{"key":"cucumber","g":250,"stage":"主料"},{"key":"salt","g":1,"stage":"腌料"},{"key":"whitepepper","g":1,"stage":"腌料"},{"key":"gingerpowder","g":1,"stage":"腌料"},{"key":"soda","g":1,"stage":"腌料"},{"key":"lightsoy","g":8,"stage":"腌料"},{"key":"cornstarch","g":8,"stage":"腌料"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"腌 10~15 分钟","title":"鸡片调碗汁腌制","desc":"鸡胸肉 <b>300g</b> 切薄片，拌入碗汁料（<b>白胡椒粉 1g、生姜粉 1g、小苏打 1g、生抽 8g、玉米淀粉 8g</b>）与<b>盐 1g</b> 抓匀上浆。"},{"time":"切配焯水/炒软","title":"处理蔬菜","desc":"胡萝卜 <b>500g</b>、青椒 <b>250g</b>、黄瓜 <b>250g</b> 切片；锅内刷 <b>油 3g</b>（或加水焯烫）先将胡萝卜炒/烫至断生。"},{"time":"中火 1~2 分钟","title":"水滑鸡片","desc":"另起水锅微沸转小火，滑入腌好的鸡片定型变白后捞出（或同锅少油滑熟）。"},{"time":"大火 1 分钟","title":"合炒出锅","desc":"下青椒、黄瓜与滑好的鸡片大火快炒匀即可出锅。"}]},{"id":"shuinenjipai","name":"水嫩鸡排","tag":"煎炸类 · 高蛋白 · 小苏打+打水嫩化 · 煎/烤/空气炸通用","seasonName":"煎炸类","cookedW":0,"splits":3,"note":"1200g 鸡胸肉配 250g 清水（打水率约 20.8%）、7g 小苏打（约 5.8‰）和 90g 玉米淀粉（约 7.5%）锁水，成品鲜嫩多汁。极美滋新奥尔良腌料浓香本身含盐较高，建议长按素材库中对应材料按包装营养表微调；已计入 12g 植物油。","tips":["打水率 <b>20.8%</b>，清水建议分 2~3 次加入抓打至发粘，一次倒入难吸收","小苏打 <b>7g</b>（约 5.8‰），处于嫩化常规区间，嫩感明显","极美滋新奥尔良腌料浓香 20g 已带较多隐形钠（参考 3000mg），搭配盐 3g、味精 5g 后咸度充足","已计入 <b>植物油 12g</b>（约 108 kcal），如另刷油请再补录克重"],"items":[{"key":"chickenbreast","g":1200,"stage":"主料"},{"key":"soda","g":7,"stage":"粉料"},{"key":"onionpow","g":2,"stage":"粉料"},{"key":"garlicpow","g":2,"stage":"粉料"},{"key":"whitepepper","g":0.5,"stage":"粉料"},{"key":"msg","g":5,"stage":"粉料"},{"key":"salt","g":3,"stage":"粉料"},{"key":"orleansmix","g":20,"stage":"粉料"},{"key":"cornstarch","g":90,"stage":"粉料"},{"key":"water","g":250,"stage":"打水"},{"key":"oil","g":12,"stage":"后加"}],"steps":[{"time":"预处理","title":"切厚片/拍松","desc":"鸡胸肉 <b>1200g</b> 横片成厚度均匀的鸡排，刀背轻拍松散筋膜。"},{"time":"分次抓打","title":"打水嫩化","desc":"先将<b>小苏打 7g、盐 3g、味精 5g、白胡椒粉 0.5g、洋葱粉 2g、大蒜粉 2g、极美滋新奥尔良腌料浓香 20g</b> 与<b>清水 250g</b> 分 2~3 次抓打至鸡肉完全吸收水分。"},{"time":"锁水冷藏","title":"挂浆静置","desc":"加入<b>玉米淀粉 90g</b> 抓匀锁水，再拌入<b>植物油 12g</b> 封油，冷藏腌制 1~4 小时（过夜更入味）。"},{"time":"煎/烤/气炸","title":"熟制出锅","desc":"按需煎熟、空气炸锅 180℃ 约 12~15 分钟或烤箱烤至中心熟透（≥75℃）；冷却称重可填入「热量」页实测熟重。"}]},{"id":"suancaiyu","name":"酸菜鱼","tag":"汤羹 · 低脂高蛋白 · 仅 3g 油 · 酸辣开胃","seasonName":"汤羹","cookedW":0,"splits":2,"note":"以 500g 巴沙鱼柳配 400g 酸菜、200g 金针菇、200g 莴笋，仅用 3g 食用油。酸味与咸鲜主要来自酸菜、酸姜、泡椒、泡椒水（70g）与白醋（50g）；干辣椒 4 个按约 4g 计。出锅后可在「热量」页填入实测熟重（未填按中餐均率估算）。","tips":["干辣椒 <b>4 个</b>按常规约 <b>4g</b> 计入；花椒与干辣椒若只炝味不吃，实际摄入热量与脂肪会略低","酸菜、酸姜、泡椒与泡椒水自带较多钠，出锅前先尝咸度再决定是否另补盐","仅用 <b>3g 食用油</b>，建议用不粘锅炒香配料，避免糊底","汤汁总量较大（含 700g 水），若不喝汤，实际摄入的钠与热量会明显低于整锅数值"],"items":[{"key":"fishmeat","g":500,"stage":"主料"},{"key":"pickledmustard","g":400,"stage":"主料"},{"key":"enoki","g":200,"stage":"主料"},{"key":"celtuce","g":200,"stage":"主料"},{"key":"salt","g":2.5,"stage":"腌料"},{"key":"whitepepper","g":1,"stage":"腌料"},{"key":"eggwhite","g":27,"stage":"腌料"},{"key":"cornstarch","g":20,"stage":"腌料"},{"key":"pickledginger","g":50,"stage":"调料"},{"key":"pickledchili","g":50,"stage":"调料"},{"key":"ginger","g":20,"stage":"调料"},{"key":"garlic","g":20,"stage":"调料"},{"key":"drychili","g":4,"stage":"调料"},{"key":"sichuanpepper","g":10,"stage":"调料"},{"key":"whitevinegar","g":50,"stage":"调料"},{"key":"pickledchiliwater","g":70,"stage":"调料"},{"key":"water","g":700,"stage":"调料"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"腌 10~15 分钟","title":"鱼片上浆腌制","desc":"巴沙鱼柳 <b>500g</b>（两片）斜刀片成薄片，加入<b>食盐 2.5g、白胡椒粉 1g、蛋白 27g（约 1 个）</b>抓匀至发粘，再加<b>玉米淀粉 20g</b> 锁水腌制。"},{"time":"炒香底料","title":"煸炒酸菜与料头","desc":"锅内放<b>植物油 3g</b>（可搭配少许热水防粘），小火炒香<b>姜 20g、大蒜 20g、酸姜 50g、泡椒 50g、花椒 10g、干辣椒 4 个（≈4g）</b>，再下<b>酸菜 400g</b> 炒出酸香。"},{"time":"煮 3~5 分钟","title":"熬汤烫配菜","desc":"倒入<b>清水 700g、泡椒水 70g</b> 大火煮沸，先下<b>莴笋 200g</b> 与<b>金针菇 200g</b> 煮熟捞出垫碗底。"},{"time":"小火滑熟","title":"下鱼片与白醋","desc":"转小火滑入腌好的鱼片定型，煮约 1~2 分钟至变白断生，淋入<b>白醋 50g</b> 增酸提香，连汤带鱼倒入碗中即可。"}]},{"id":"orleanschicken","name":"奥尔良鸡胸肉","tag":"高蛋白低脂 · 仅 3ml 油 · 煎/烤/空气炸快手","seasonName":"其他","cookedW":0,"splits":1,"note":"360g 鸡胸肉配极美滋新奥尔良腌料浓香 15g、大蒜粉 6g、玉米淀粉 5g、十三香 0.5g 与 3ml 豆油（按植物油 3g 计）。出锅后可在「热量」页填入实测熟重（未填按中餐均率估算）。","tips":["截图原配料为 <b>豆油 3.0 毫升</b>，此处按植物油 <b>3g</b> 计入（实际约 2.8g，热量差不到 2 kcal）","<b>极美滋新奥尔良腌料浓香 15g</b> 已含较多钠，无需另加食盐","大蒜粉 <b>6g</b> 香气较浓，偏清淡可酌情减至 2~3g"],"items":[{"key":"chickenbreast","g":360,"stage":"主料"},{"key":"orleansmix","g":15,"stage":"腌料"},{"key":"garlicpow","g":6,"stage":"腌料"},{"key":"cornstarch","g":5,"stage":"腌料"},{"key":"shisanxiang","g":0.5,"stage":"腌料"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"预处理","title":"切块或片薄","desc":"鸡胸肉 <b>360g</b> 切块或片成厚度均匀的薄片，便于快速入味与受热均匀。"},{"time":"腌 20~30 分钟","title":"干粉腌制封油","desc":"加入<b>极美滋新奥尔良腌料浓香 15g、大蒜粉 6g、玉米淀粉 5g、十三香 0.5g</b> 抓匀，最后淋入<b>植物油（豆油）3g</b> 拌匀封油腌制。"},{"time":"煎/烤/气炸","title":"熟制出锅","desc":"不粘锅小火煎熟，或空气炸锅 180℃ 约 10~12 分钟至表面微焦、中心熟透即可。"}]},{"id":"tomatoscramble","name":"番茄炒蛋","tag":"炒菜 · 少油低卡 · 阿洛酮糖控糖 · 酸甜家常","seasonName":"炒菜","cookedW":0,"splits":1,"note":"300g 番茄配 110g 鸡蛋、仅 3g 油，并用阿洛酮糖 5g 替代白糖控糖增鲜；出锅称重后可在「热量」页填入实测熟重（未填按中餐均率估算）。","tips":["用<b>阿洛酮糖 5g</b> 替代传统白糖，大幅减少游离糖与热量","<b>亨氏0脂番茄沙司 10g</b> 为常规参考参数，不同款糖/钠差异较大，长按素材库卡片可按瓶身微调","整份盐 3g + 生抽 5g 偏咸口（约 1500mg 钠），清淡饮食可将盐减至 1.5~2g"],"items":[{"key":"egg","g":110,"stage":"主料"},{"key":"tomato_provence","g":300,"stage":"后加"},{"key":"heinz_ketchup0","g":10,"stage":"后加"},{"key":"salt","g":3,"stage":"后加"},{"key":"lightsoy","g":5,"stage":"后加"},{"key":"scallion","g":10,"stage":"后加"},{"key":"garlic","g":10,"stage":"后加"},{"key":"allulose","g":5,"stage":"后加"},{"key":"oil","g":3,"stage":"后加"}],"steps":[{"time":"切制备料","title":"处理番茄与蛋液","desc":"番茄 <b>300g</b> 切块，蒜 <b>10g</b> 切末、小葱 <b>10g</b> 切葱花；鸡蛋 <b>110g</b> 打散备用。"},{"time":"少油滑蛋","title":"炒熟鸡蛋盛出","desc":"不粘锅放少量油（整份共 <b>3g</b> 油），先滑熟蛋液至嫩滑凝固后盛出备用。"},{"time":"煸炒出汁","title":"炒软番茄调味","desc":"余油爆香蒜末与部分葱花，下番茄块与<b>盐 3g</b> 炒出沙，加入<b>亨氏0脂番茄沙司 10g、生抽 5g、阿洛酮糖 5g</b> 翻炒匀。"},{"time":"大火合炒","title":"回锅出锅","desc":"倒回鸡蛋与番茄汁快速翻拌裹匀，撒剩余葱花即可出锅。"}]},{"id":"dikashizitou","name":"低卡狮子头","tag":"丸滑类 · 嫩豆腐+燕麦控卡增嫩 · 猪通脊高蛋白","seasonName":"丸滑类","cookedW":0,"splits":4,"note":"以 500g 猪通脊配 100g 嫩豆腐与 100g 山姆高纤快熟燕麦片增嫩顶饱，加入干香菇与胡萝卜提鲜增脆；万字日式寿喜烧调味汁 10g 增甜鲜。参考截图总热量约 1376 kcal（碳 75g / 蛋白 133g / 脂 61g）。","tips":["山姆高纤快熟燕麦片 <b>100g</b> 替代部分肥肉与淀粉，吸水后口感松软且饱腹感强","本配方未另加食盐，仅靠生抽 5g 与寿喜烧汁 10g 调味，偏清淡；重口可按需补盐","若使用其他品牌嫩豆腐/燕麦片/寿喜烧汁，长按 <b>素材库</b> 卡片可按包装营养表微调"],"items":[{"key":"porkloin","g":500,"stage":"主料"},{"key":"tofu","g":100,"stage":"主料"},{"key":"egg","g":55,"stage":"主料"},{"key":"sams_oats","g":100,"stage":"粉料"},{"key":"cornstarch","g":5,"stage":"粉料"},{"key":"carrot","g":50,"stage":"后加"},{"key":"driedshiitake","g":8,"stage":"后加"},{"key":"lightsoy","g":5,"stage":"打水"},{"key":"kikkoman_sukiyaki","g":10,"stage":"打水"}],"steps":[{"time":"预处理","title":"泡发干香菇与备菜","desc":"<b>香菇(干) 8g</b> 泡发切碎，<b>胡萝卜 50g</b> 切细丁；<b>嫩豆腐 100g</b> 捏碎备用。"},{"time":"拌馅上劲","title":"肉馅与燕麦混合","desc":"<b>猪通脊 500g</b> 剁碎/绞碎，加入嫩豆腐、<b>鸡蛋 55g、山姆高纤快熟燕麦片 100g、玉米淀粉 5g</b>，调入<b>生抽 5g、万字日式寿喜烧调味汁 10g</b> 朝同一方向搅打至抱团。"},{"time":"团丸定型","title":"静置吸水后搓丸","desc":"拌入香菇碎与胡萝卜丁，静置 10 分钟让燕麦充分吸水，分成 4 颗大狮子头（或 8 颗中丸）。"},{"time":"蒸/煮/气炸","title":"熟制出锅","desc":"水开上锅蒸 20~25 分钟，或空气炸锅 180℃ 约 18~20 分钟至中心熟透；出锅称重填入「热量」页即可得精确熟重热量。"}]},{"id":"mapodofu","name":"麻婆豆腐","tag":"炒菜 · 嫩豆腐滑嫩 · 仅 2g 油 · 肉臊子提鲜","seasonName":"炒菜","cookedW":0,"splits":1,"note":"以 500g 嫩豆腐配 90g 豪华肉臊子与 2g 菜籽油，生抽 10g 调味、玉米淀粉 15g 勾芡。出锅后可在「热量」页填入实测熟重（未填按中餐均率估算）。","tips":["肉臊子本身含油与咸味，仅需 <b>菜籽油 2g</b> 与生抽 10g，无需另加盐","<b>嫩豆腐</b> 易碎，全程用勺背轻推而非翻炒，并分次勾薄芡锁住汤汁","水淀粉用清水未计入总生重；若收汁较稀，称实测熟重填入「热量」页即可精确核算每 100g 热量"],"items":[{"key":"tofu","g":500,"stage":"主料"},{"key":"meat_saozi","g":90,"stage":"主料"},{"key":"lightsoy","g":10,"stage":"调料"},{"key":"cornstarch","g":15,"stage":"碗汁"},{"key":"rapeseedoil","g":2,"stage":"油"}],"steps":[{"time":"预处理","title":"嫩豆腐切块焯水","desc":"<b>嫩豆腐 500g</b> 切小块，淡盐水轻焯 1 分钟捞出沥干，炒制不易碎。"},{"time":"煸香肉臊","title":"炒香肉臊子与调味","desc":"锅内放<b>菜籽油 2g</b>，下<b>豪华肉臊子 90g</b> 炒出香气，加入<b>生抽 10g</b> 与适量清水煮沸。"},{"time":"轻推勾芡","title":"炖煮入味收汁","desc":"轻轻推入嫩豆腐小火焖 2~3 分钟，分 2 次淋入<b>玉米淀粉 15g</b> 调成的水淀粉推匀收亮汁即可。"}]},{"id":"qingjiaorousi","name":"青椒肉丝","tag":"炒菜 · 小苏打+打水嫩化 · 2.5g 油 · 家常快手","seasonName":"炒菜","cookedW":0,"splits":1,"note":"250g 猪里脊（按猪通脊计）配 350g 青椒，打水 60g（约 24%）、小苏打 2g、淀粉 8g 锁水嫩化，已计入 2.5g 食用油。未填实测熟重时默认按「炒菜」中餐均率 85% 估算。","tips":["打水 <b>60g</b>（占肉重 24%），务必分 3 次打入至发粘不泄水","小苏打 <b>2g</b>（约 8‰）嫩化效果很强，腌制 10~15 分钟即可，避免发苦或过软","盐 3g + 生抽 10g + 老抽 5g + 蚝油 10g 整体偏重口，清淡饮食可将盐减至 1~1.5g"],"items":[{"key":"porkloin","g":250,"stage":"主料"},{"key":"greenpepper","g":350,"stage":"主料"},{"key":"soda","g":2,"stage":"腌料"},{"key":"salt","g":3,"stage":"腌料"},{"key":"sugar","g":3,"stage":"腌料"},{"key":"whitepepper","g":0.2,"stage":"腌料"},{"key":"onionpowder","g":2,"stage":"腌料"},{"key":"lightsoy","g":10,"stage":"腌料"},{"key":"darksoy","g":5,"stage":"腌料"},{"key":"oyster","g":10,"stage":"腌料"},{"key":"cornstarch","g":8,"stage":"腌料"},{"key":"water","g":60,"stage":"腌料"},{"key":"oil","g":2.5,"stage":"油"}],"steps":[{"time":"腌 10~15 分钟","title":"肉丝打水上浆","desc":"猪里脊 <b>250g</b> 切丝，加入<b>小苏打 2g、盐 3g、糖 3g、白胡椒粉 0.2g、葱姜蒜粉 2g、生抽 10g、老抽 5g、蚝油 10g</b> 抓匀；<b>清水 60g</b> 分 3 次抓打至吸收。"},{"time":"锁水封油","title":"加淀粉与油","desc":"加入<b>玉米淀粉 8g</b> 抓匀锁水，再拌入<b>植物油 2.5g</b> 封油静置。"},{"time":"大火快炒","title":"滑肉炒青椒","desc":"不粘锅烧热滑熟肉丝盛出（或推至一侧），下<b>青椒 350g</b> 切丝快炒断生，合炒匀即可出锅。"}]},{"id":"qincaidouganji","name":"芹菜豆干炒鸡胸","tag":"炒菜 · 双蛋白高饱腹 · 10g 油 · 清爽家常","seasonName":"炒菜","cookedW":0,"splits":1,"note":"220g 鸡胸肉搭配 150g 低盐非油炸豆干（双蛋白）与 200g 芹菜，用 10g 食用油。未填实测熟重时默认按「炒菜」中餐均率 85% 估算。","tips":["豆干优先选<b>低盐、非油炸款</b>；不同品牌豆干钠与脂肪差异较大，长按素材库卡片可按包装营养表微调","玉米淀粉 <b>5g</b> 为上浆锁水用，不加也可进一步减碳","豆干和生抽已有咸味，建议<b>最后尝味再补盐 1g</b>"],"items":[{"key":"chickenbreast","g":220,"stage":"主料"},{"key":"tofugan","g":150,"stage":"主料"},{"key":"celery","g":200,"stage":"主料"},{"key":"lightsoy","g":10,"stage":"腌料"},{"key":"wine","g":8,"stage":"腌料"},{"key":"cornstarch","g":5,"stage":"腌料"},{"key":"blackpepper","g":0.5,"stage":"腌料"},{"key":"garlic","g":10,"stage":"调料"},{"key":"ginger","g":5,"stage":"调料"},{"key":"salt","g":1,"stage":"调料"},{"key":"oil","g":10,"stage":"油"}],"steps":[{"time":"腌 10~15 分钟","title":"鸡胸肉上浆腌制","desc":"鸡胸肉 <b>220g</b> 去筋膜切薄片或丝，加入<b>生抽 10g（可留一半炒制调味）、料酒 8g、黑胡椒 0.5g、玉米淀粉 5g</b> 抓匀腌制。"},{"time":"切制备料","title":"处理配菜与料头","desc":"芹菜 <b>200g</b> 去老筋斜切段，豆干 <b>150g</b> 切条，大蒜 <b>10g</b>（约 3 瓣）切片，生姜 <b>5g</b> 切丝。"},{"time":"滑熟盛出","title":"先滑鸡肉","desc":"锅中放<b>植物油 10g</b> 爆香姜蒜，下鸡胸肉大火快炒至变白断生盛出。"},{"time":"合炒调味","title":"炒芹菜与豆干","desc":"下芹菜段与豆干条中大火翻炒 2 分钟至断生，倒回鸡肉与剩余生抽快速翻匀，尝味后再补入<b>盐 1g</b> 即可出锅。"}]},{"id":"apple_chicken_leg","name":"苹果焖鸡腿","tag":"一人份 · 先煎后炖 · 带皮去骨鸡腿+脆苹果","seasonName":"炒菜","cookedW":0,"splits":1,"note":"腌料（生抽10g+料酒10g+蚝油10g+白胡椒1g+淀粉3g）；料汁（生抽15g+老抽4g+蚝油10g+阿洛酮糖5g+清水120g）；收汁水淀粉（淀粉3g+清水12g）。苹果选脆富士带皮切厚片。","tips":["带皮鸡腿肉先煎出油脂再炖，更香且能锁住肉汁。","减脂版可替换为去皮去骨鸡腿肉，整份可降至约 652 kcal。"],"items":[{"key":"chickenleg_skinon_boneless","g":300,"stage":"主料"},{"key":"apple","g":200,"stage":"主料"},{"key":"onion","g":150,"stage":"主料"},{"key":"lightsoy","g":10,"stage":"腌料"},{"key":"wine","g":10,"stage":"腌料"},{"key":"oyster","g":10,"stage":"腌料"},{"key":"whitepepper","g":1,"stage":"腌料"},{"key":"cornstarch","g":3,"stage":"腌料"},{"key":"ginger","g":6,"stage":"调料"},{"key":"garlic","g":12,"stage":"调料"},{"key":"lightsoy","g":15,"stage":"碗汁"},{"key":"darksoy","g":4,"stage":"碗汁"},{"key":"oyster","g":10,"stage":"碗汁"},{"key":"allulose","g":5,"stage":"碗汁"},{"key":"cornstarch","g":3,"stage":"碗汁"},{"key":"water","g":132,"stage":"碗汁"},{"key":"oil","g":1,"stage":"油"}],"steps":[{"time":"腌制 15 分钟","title":"腌鸡腿肉","desc":"去骨带皮鸡腿肉加生抽 10g、料酒 10g、蚝油 10g、白胡椒粉 1g、玉米淀粉 3g 抓匀腌制。"},{"time":"煎至两面焦香","title":"煎出焦壳","desc":"锅刷食用油 1g，皮朝下煎出油脂与焦壳锁住肉汁，加入姜 6g、蒜 12g、洋葱 150g 炒香。"},{"time":"焖煮入味","title":"苹果焖煮","desc":"放入带皮苹果厚片 200g，倒入料汁（生抽 15g、老抽 4g、蚝油 10g、阿洛酮糖 5g、清水 120g），加盖焖煮至鸡肉熟透。"},{"time":"大火收汁","title":"勾芡出锅","desc":"淋入收汁水淀粉（淀粉 3g + 清水 12g），大火收汁至浓稠挂壁即可。"}]},{"id":"tomato_chicken_breast","name":"番茄鸡胸","tag":"两人份 · 3g少油 · 嫩滑低卡茄汁","seasonName":"炒菜","cookedW":0,"splits":2,"note":"腌料（生抽10g+白胡椒粉1g+小苏打1.5g+玉米淀粉5g）；碗汁（蚝油10g+生抽10g+玉米淀粉5g+清水50g）；小葱20g（可不放）。参考「三克油减脂实验室」两人份配方（原视频画面与标题均为鸡胸肉）。","tips":["小苏打 1.5g 配合玉米淀粉 5g 腌制，能让鸡胸肉保持嫩滑不柴。","想做滑嫩口感也可把鸡胸肉换成去皮去骨鸡腿肉。","小葱 20g 为出锅点缀，不放也可。"],"items":[{"key":"chickenbreast","g":500,"stage":"主料"},{"key":"tomato_provence","g":500,"stage":"主料"},{"key":"lightsoy","g":10,"stage":"腌料"},{"key":"whitepepper","g":1,"stage":"腌料"},{"key":"soda","g":1.5,"stage":"腌料"},{"key":"cornstarch","g":5,"stage":"腌料"},{"key":"scallion","g":20,"stage":"调料"},{"key":"oyster","g":10,"stage":"碗汁"},{"key":"lightsoy","g":10,"stage":"碗汁"},{"key":"cornstarch","g":5,"stage":"碗汁"},{"key":"water","g":50,"stage":"碗汁"},{"key":"oil","g":3,"stage":"油"}],"steps":[{"time":"腌制 15 分钟","title":"腌鸡胸肉","desc":"鸡胸肉 500g 切块或切条，加生抽 10g、白胡椒粉 1g、小苏打 1.5g、玉米淀粉 5g 抓匀腌制。"},{"time":"提前调匀","title":"调碗汁","desc":"碗中加入蚝油 10g、生抽 10g、玉米淀粉 5g、清水 50g，充分搅匀备用。"},{"time":"少油翻炒","title":"煎炒鸡胸与番茄","desc":"锅中放植物油 3g，下腌好的鸡胸肉炒至变色盛出；再下番茄 500g 翻炒出沙出汁。"},{"time":"勾芡收汁","title":"倒碗汁出锅","desc":"倒回鸡胸肉，淋入搅匀的碗汁大火翻炒至茄汁浓稠挂壁，出锅撒小葱 20g（可不放）。"}]},{"id":"qincaichaoxianggan","name":"芹菜炒香干","tag":"炒菜 · 低卡快手 · 5g 油 · 清香下饭","seasonName":"炒菜","cookedW":0,"splits":1,"note":"200g 香芹（约 2~3 根）配 100g 豆干/香干（约 2 块），仅用 5g 食用油。白糖取 1~2g 中间值 1.5g 提鲜；不吃辣可省去小米辣，蚝油亦可选。","tips":["豆干本身有咸度、生抽也含盐，食盐 <b>1g</b> 即可，出锅前先尝味","白糖 <b>1~2g</b> 仅作提鲜平衡咸味，吃不出甜味","小米辣 <b>10g</b>（约 1~2 个）切圈增辣，不吃辣可直接省略","香芹去老筋斜切段，大火快炒断生即可保持脆嫩"],"items":[{"key":"celery","g":200,"stage":"主料"},{"key":"tofugan","g":100,"stage":"主料"},{"key":"garlic","g":6,"stage":"调料"},{"key":"xiaomila","g":10,"stage":"调料"},{"key":"lightsoy","g":8,"stage":"调料"},{"key":"oyster","g":5,"stage":"调料"},{"key":"salt","g":1,"stage":"调料"},{"key":"sugar","g":1.5,"stage":"调料"},{"key":"oil","g":5,"stage":"油"}],"steps":[{"time":"备料","title":"切配食材与辅料","desc":"香芹 <b>200g</b>（约 2~3 根）洗净斜切段；豆干/香干 <b>100g</b>（约 2 块）切条或切片；大蒜 <b>6g</b>（约 2 瓣）切末或切片；小米辣 <b>10g</b>（约 1~2 个）切圈（不吃辣可不放）。"},{"time":"爆香","title":"蒜辣煸出香味","desc":"锅热倒入<b>食用油 5g</b>，下大蒜与小米辣小火爆香。"},{"time":"大火快炒","title":"合炒调味出锅","desc":"先下<b>豆干 100g</b> 翻炒至微香，再倒入<b>香芹 200g</b> 大火快炒断生；调入<b>生抽 8g、蚝油 5g（可选）、盐 1g、白糖 1~2g</b> 翻炒均匀即可出锅。"}]}];
const CN_SUBST: Record<string, string[]> = {"chickenbreast": ["chickenleg", "porklean", "fishmeat", "shrimp", "tofu"], "chickenleg": ["chickenbreast", "porklean", "beeflean"], "porklean": ["chickenbreast", "beeflean", "porkbelly", "fishmeat"], "porkbelly": ["porklean", "porkfat", "chickenleg"], "beeflean": ["porklean", "chickenbreast"], "porkfat": ["porkbelly", "oil", "lard"], "fishmeat": ["chickenbreast", "shrimp", "porklean"], "shrimp": ["fishmeat", "chickenbreast"], "tofu": ["chickenbreast", "fishmeat"], "egg": ["eggwhite", "milk", "yolk"], "eggwhite": ["egg", "milk"], "yolk": ["egg"], "milk": ["water", "stock"], "cornstarch": ["potatostarch", "tapioca", "wheatflour", "riceflour"], "potatostarch": ["cornstarch", "tapioca", "wheatflour"], "tapioca": ["cornstarch", "potatostarch"], "wheatflour": ["cornstarch", "riceflour", "breadcrumb"], "riceflour": ["wheatflour", "cornstarch"], "breadcrumb": ["wheatflour", "cornstarch"], "salt": ["lightsoy", "msg", "chickenbouillon"], "lightsoy": ["salt", "darksoy", "oyster"], "darksoy": ["lightsoy", "oyster"], "oyster": ["lightsoy", "darksoy"], "sugar": ["allulose", "allulose45", "erythritol", "honey"], "honey": ["sugar", "allulose"], "allulose": ["sugar", "allulose45", "erythritol"], "allulose45": ["sugar", "allulose", "erythritol"], "erythritol": ["sugar", "allulose"], "msg": ["chickenbouillon", "salt"], "chickenbouillon": ["msg", "salt"], "ice": ["water", "stock"], "water": ["ice", "stock", "milk"], "stock": ["water", "ice"], "porkloin": ["porklean", "chickenbreast", "beeflean"], "rapeseedoil": ["oil", "lard", "butter"], "oil": ["lard", "butter", "sesameoil"], "lard": ["oil", "butter"], "butter": ["oil", "lard"], "sesameoil": ["oil"], "whitepepper": ["blackpepper"], "blackpepper": ["whitepepper"], "soda": [], "shaojiaojiang": ["pixiandouban", "pickledchili", "xiaomila"]};
const TOAST_LIB_BASE: Record<string, ToastIng> = {"water": {"k_id": "water", "n": "水", "cat": "液体", "w": 100.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "g": 320.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "lactonetofu": {"k_id": "lactonetofu", "n": "绢豆腐（内酯豆腐）", "cat": "液体", "w": 92.0, "f": 1.4, "c": 2.2, "p": 3.9, "k": 37.3, "g": 150.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "breadflour": {"k_id": "breadflour", "n": "高筋面粉", "cat": "粉类", "w": 0.0, "f": 1.2, "c": 73.0, "p": 12.5, "k": 350.0, "g": 500.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "cakeflour": {"k_id": "cakeflour", "n": "低筋面粉", "cat": "粉类", "w": 0.0, "f": 0.9, "c": 77.0, "p": 8.5, "k": 352.0, "g": 500.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "wholewheat": {"k_id": "wholewheat", "n": "全麦粉", "cat": "粉类", "w": 0.0, "f": 2.5, "c": 68.0, "p": 13.5, "k": 340.0, "g": 500.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "glutflour": {"k_id": "glutflour", "n": "糯米粉", "cat": "粉类", "w": 12.5, "f": 1.0, "c": 81.0, "p": 6.5, "k": 355.0, "g": 50.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "riceflour": {"k_id": "riceflour", "n": "粘米粉", "cat": "粉类", "w": 11.5, "f": 1.0, "c": 80.0, "p": 6.5, "k": 356.0, "g": 50.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "ricepremix": {"k_id": "ricepremix", "n": "大米预拌粉", "cat": "粉类", "w": 10.0, "f": 2.6, "c": 62.7, "p": 24.8, "k": 378.0, "g": 250.0, "flour": true, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "milkpowder": {"k_id": "milkpowder", "n": "全脂奶粉", "cat": "粉类", "w": 3.0, "f": 28.0, "c": 38.3, "p": 25.2, "k": 506.0, "g": 20.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "milk": {"k_id": "milk", "n": "牛奶", "cat": "液体", "w": 87.7, "f": 4.5, "c": 5.5, "p": 4.0, "k": 78.5, "g": 320.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "cream": {"k_id": "cream", "n": "淡奶油", "cat": "液体", "w": 64.9, "f": 35.0, "c": 3.0, "p": 2.1, "k": 340.0, "g": 50.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "coconutmilk": {"k_id": "coconutmilk", "n": "椰浆", "cat": "液体", "w": 90.1, "f": 35.0, "c": 5.4, "p": 2.3, "k": 346.0, "g": 100.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "egg": {"k_id": "egg", "n": "全蛋液", "cat": "液体", "w": 75.2, "f": 10.0, "c": 0.7, "p": 12.6, "k": 144.0, "g": 50.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "yolk": {"k_id": "yolk", "n": "蛋黄", "cat": "液体", "w": 50.0, "f": 30.0, "c": 3.6, "p": 15.9, "k": 348.0, "g": 20.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": false}, "white": {"k_id": "white", "n": "蛋白", "cat": "液体", "w": 84.7, "f": 0.2, "c": 0.7, "p": 11.0, "k": 49.0, "g": 30.0, "flour": false, "liq": true, "sugar": false, "fat": false, "salt": false, "yeast": false}, "sugar": {"k_id": "sugar", "n": "细砂糖", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 400.0, "g": 50.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "icingsugar": {"k_id": "icingsugar", "n": "糖粉", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 400.0, "g": 50.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "honey": {"k_id": "honey", "n": "蜂蜜", "cat": "糖与甜味", "w": 20.0, "f": 0.0, "c": 80.0, "p": 0.3, "k": 321.0, "g": 40.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "lianru": {"k_id": "lianru", "n": "炼乳", "cat": "糖与甜味", "w": 26.0, "f": 8.0, "c": 56.5, "p": 7.7, "k": 328.0, "g": 24.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "maltose": {"k_id": "maltose", "n": "麦芽糖", "cat": "糖与甜味", "w": 15.0, "f": 0.0, "c": 80.0, "p": 0.2, "k": 320.0, "g": 30.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "erythritol": {"k_id": "erythritol", "n": "赤藓糖醇", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 100.0, "p": 0.0, "k": 0.0, "g": 30.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "allulose": {"k_id": "allulose", "n": "阿洛酮糖", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 98.0, "p": 0.0, "k": 40.0, "g": 50.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "allulose45": {"k_id": "allulose45", "n": "阿洛酮糖4.5倍甜", "cat": "糖与甜味", "w": 0.0, "f": 0.0, "c": 98.0, "p": 0.0, "k": 40.0, "g": 11.0, "flour": false, "liq": false, "sugar": true, "fat": false, "salt": false, "yeast": false}, "butter": {"k_id": "butter", "n": "黄油", "cat": "油脂", "w": 17.0, "f": 83.0, "c": 0.1, "p": 0.5, "k": 717.0, "g": 40.0, "flour": false, "liq": false, "sugar": false, "fat": true, "salt": false, "yeast": false}, "oil": {"k_id": "oil", "n": "植物油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 884.0, "g": 35.0, "flour": false, "liq": false, "sugar": false, "fat": true, "salt": false, "yeast": false}, "coconutoil": {"k_id": "coconutoil", "n": "椰子油", "cat": "油脂", "w": 0.0, "f": 100.0, "c": 0.0, "p": 0.0, "k": 892.0, "g": 35.0, "flour": false, "liq": false, "sugar": false, "fat": true, "salt": false, "yeast": false}, "salt": {"k_id": "salt", "n": "盐", "cat": "盐与酵母", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 0.0, "g": 9.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": true, "yeast": false}, "yeastFresh": {"k_id": "yeastFresh", "n": "鲜酵母", "cat": "盐与酵母", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 105.0, "g": 15.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": true}, "yeastDry": {"k_id": "yeastDry", "n": "干酵母", "cat": "盐与酵母", "w": 0.0, "f": 0.0, "c": 0.0, "p": 0.0, "k": 105.0, "g": 5.0, "flour": false, "liq": false, "sugar": false, "fat": false, "salt": false, "yeast": true}};
const TOAST_CAT_ORDER: string[] = ["粉类", "液体", "糖与甜味", "油脂", "盐与酵母", "种面"];
const TOAST_PRESETS: ToastRecipe[] = [{"id": "straight", "name": "直接法白吐司", "cat": "direct", "tag": "直接法", "desc": "基础高筋白吐司，操作简单", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 500.0, "note": ""}, {"key": "water", "name": "水", "cat": "液体", "g": 320.0, "note": ""}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 40.0, "note": ""}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 9.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 5.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 30.0, "note": ""}], "prefs": []}, {"id": "sticky", "name": "糯米汤种炼乳吐司", "cat": "tang", "tag": "汤种", "desc": "糯米汤种 + 炼乳，软糯保湿", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 490.0, "note": ""}, {"key": "glutflour", "name": "糯米粉", "cat": "粉类", "g": 50.0, "note": "主面另加"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 110.0, "note": "先加一部分，预留后加"}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 50.0, "note": "常温"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 50.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 24.0, "note": "雀巢鹰唛白罐"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 8.0, "note": "主面 7g + 汤种内 1g"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 5.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 40.0, "note": "室温软化"}], "prefs": [{"kind": "tang", "name": "糯米汤种", "flourKey": "glutflour", "liquidKey": "milk", "yeastKey": "", "pct": 8.4746, "hydro": 6}]}, {"id": "doublePref", "name": "烫种波兰种双种面吐司", "cat": "double", "tag": "双种面", "desc": "烫种 10% + 波兰种 20%", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 350.0, "note": ""}, {"key": "water", "name": "水", "cat": "液体", "g": 80.0, "note": "主面用，预留 10g 后加"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 60.0, "note": "后加"}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 50.0, "note": "常温"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 40.0, "note": ""}, {"key": "honey", "name": "蜂蜜", "cat": "糖与甜味", "g": 15.0, "note": "增湿防老化"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 9.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 4.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 35.0, "note": "室温软化，后油法"}], "prefs": [{"kind": "yudane", "name": "烫种", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 10, "hydro": 2}, {"kind": "pool", "name": "波兰种", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "yeastDry", "pct": 20, "hydro": 1}]}, {"id": "waterWave", "name": "水波吐司", "cat": "tang", "tag": "烫种", "desc": "烫种 20%，含水约 90%", "boxes": 1, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 200.0, "note": "主面部分"}, {"key": "milkpowder", "name": "全脂奶粉", "cat": "粉类", "g": 10.0, "note": "增香上色"}, {"key": "water", "name": "水", "cat": "液体", "g": 175.0, "note": "预留 20g 分次加（含烫种共 225g）"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 15.0, "note": "主面用，烫种里另有 5g"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 15.0, "note": "后油法，软化分次加"}], "prefs": [{"kind": "yudane", "name": "烫种", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 20, "hydro": 1, "extras": [{"key": "sugar", "g": 5}, {"key": "salt", "g": 4}]}]}, {"id": "ginza", "name": "银座牛奶汤种生吐司（烤箱外的守望者）", "cat": "tang", "tag": "汤种", "desc": "全奶汤种 + 蜂蜜炼乳淡奶油", "boxes": 1, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 230.0, "note": ""}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 90.0, "note": "冷藏后加"}, {"key": "cream", "name": "淡奶油", "cat": "液体", "g": 25.0, "note": "冷藏"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 25.0, "note": ""}, {"key": "honey", "name": "蜂蜜", "cat": "糖与甜味", "g": 15.0, "note": "银座风格用蜂蜜"}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 10.0, "note": "雀巢鹰唛白罐"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 20.0, "note": "后油法，分次加"}], "prefs": [{"kind": "tang", "name": "牛奶汤种", "flourKey": "breadflour", "liquidKey": "milk", "yeastKey": "", "pct": 8, "hydro": 5}]}, {"id": "linyuwei", "name": "林育玮绸缎质感生吐司", "cat": "direct", "tag": "直接法", "desc": "淡奶油 + 黄油，轻盈微甜", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 500.0, "note": ""}, {"key": "water", "name": "水", "cat": "液体", "g": 280.0, "note": "冰水"}, {"key": "cream", "name": "淡奶油", "cat": "液体", "g": 100.0, "note": "冷藏/冰茬"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 50.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 25.0, "note": "雀巢鹰唛白罐"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 7.5, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 5.3, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 45.0, "note": "后油法，软化后加"}], "prefs": []}, {"id": "nuomi", "name": "糯米汤种吐司（450g单盒）", "cat": "tang", "tag": "汤种", "desc": "糯米粉 28g 汤种，强保水", "boxes": 1, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 250.0, "note": ""}, {"key": "glutflour", "name": "糯米粉", "cat": "粉类", "g": 25.0, "note": "主面另加；支链淀粉高，强保水黏糯"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 30.0, "note": ""}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 28.0, "note": "常温"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 83.0, "note": "预留 20g 后加；高湿天分次加"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 2.5, "note": ""}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 4.0, "note": "主面团；汤种内另有 0.5g"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 17.0, "note": "后油法，软化后加"}], "prefs": [{"kind": "tang", "name": "糯米汤种（前一晚）", "flourKey": "glutflour", "liquidKey": "milk", "yeastKey": "", "pct": 9.24, "hydro": 5.43, "lockF": true, "fg": 28, "lockL": true, "lg": 152, "lockY": true, "yg": 0, "extras": [{"key": "salt", "g": 0.5}]}]}, {"id": "wukeji", "name": "中种 + 汤种吴克己双种面吐司", "cat": "double", "tag": "双种面", "desc": "冷藏中种 318g + 汤种 20g", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 212.0, "note": ""}, {"key": "water", "name": "冰水", "cat": "液体", "g": 100.0, "note": "主面用，冰水"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 60.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 27.0, "note": "雀巢鹰唛白罐"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 8.0, "note": "主面团；中种内另有 1g"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 1.1, "note": "≈鲜酵母 3.3g"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 27.0, "note": "后油法，软化后加"}], "prefs": [{"kind": "biga", "name": "中种面团", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "yeastDry", "pct": 57.82, "hydro": 0.57, "lockF": true, "fg": 318, "lockL": true, "lg": 180, "lockY": true, "yg": 3, "extras": [{"key": "salt", "g": 1}]}, {"kind": "tang", "name": "汤种面团", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 3.64, "hydro": 5, "lockF": true, "fg": 20, "lockL": true, "lg": 100, "lockY": true, "yg": 0}]}, {"id": "dacong", "name": "100%温泉汤种吐司（面包大聪）", "cat": "tang", "tag": "100%汤种", "desc": "60~65℃ 温泉糊化，超软拉丝", "boxes": 1, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 30.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 10.0, "note": "雀巢鹰唛白罐"}, {"key": "milkpowder", "name": "全脂奶粉", "cat": "粉类", "g": 10.0, "note": "完达山全脂"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 40.0, "note": "冷藏"}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 10.0, "note": "常温"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 20.0, "note": "后油法，软化后加"}], "prefs": [{"kind": "tang", "name": "温泉汤种（前一晚）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 89.29, "hydro": 0.56, "lockF": true, "fg": 250, "lockL": true, "lg": 140, "lockY": true, "yg": 0, "extras": [{"key": "sugar", "g": 25}, {"key": "salt", "g": 1}]}]}, {"id": "juhao", "name": "句号：棉花汤种生吐司", "cat": "tang", "tag": "汤种", "desc": "牛奶汤种，约 100% 超高水", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 400.0, "note": ""}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 40.0, "note": ""}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 7.0, "note": ""}, {"key": "cream", "name": "淡奶油", "cat": "液体", "g": 96.0, "note": "冷藏"}, {"key": "honey", "name": "蜂蜜", "cat": "糖与甜味", "g": 16.0, "note": ""}, {"key": "milkpowder", "name": "全脂奶粉", "cat": "粉类", "g": 16.0, "note": "完达山全脂"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 180.0, "note": "冷藏"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 4.3, "note": ""}, {"key": "butter", "name": "发酵黄油", "cat": "油脂", "g": 45.0, "note": "后油法，软化后加"}], "prefs": [{"kind": "tang", "name": "棉花汤种（前一晚）", "flourKey": "breadflour", "liquidKey": "milk", "yeastKey": "", "pct": 11.11, "hydro": 5.4, "lockF": true, "fg": 50, "lockL": true, "lg": 270, "lockY": true, "yg": 0}]}, {"id": "leno", "name": "LENO 95%复刻神户人生吐司", "cat": "double", "tag": "双种面", "desc": "冷藏中种 + 粘米粉烫种", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 212.0, "note": "主面部分"}, {"key": "water", "name": "水", "cat": "液体", "g": 150.0, "note": "按面粉吸水性增减，预留分次加"}, {"key": "cream", "name": "淡奶油", "cat": "液体", "g": 27.0, "note": "冷藏"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 50.0, "note": ""}, {"key": "honey", "name": "洋槐花蜜", "cat": "糖与甜味", "g": 30.0, "note": "按蜂蜜口径：含水20%/碳水80%"}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 27.0, "note": "北海道炼乳，罐身参数未明，暂按雀巢鹰唛口径：含水26%/脂8.0%/碳水56.5%"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 35.0, "note": "后油法，软化后加"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 4.0, "note": "主面团；中种 2g + 烫种 3g 另计"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 1.0, "note": "主面；中种另加 2.7g；高糖方建议耐高糖干酵母"}], "prefs": [{"kind": "biga", "name": "冷藏中种（前一晚）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "yeastDry", "pct": 53.9, "hydro": 0.566, "lockF": true, "fg": 318, "lockL": true, "lg": 180, "lockY": true, "yg": 2.7, "extras": [{"key": "salt", "g": 2}]}, {"kind": "yudane", "name": "粘米粉烫种", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 10.17, "hydro": 2.67, "lockF": true, "fg": 30, "lockL": true, "lg": 80, "lockY": true, "yg": 0, "extras": [{"key": "riceflour", "g": 30, "unverified": {"src": "USDA Rice flour / 日本食品成分库 米粉 / 法国 Ciqual 米粉均值", "na": "5~15mg", "remark": "非面筋粉（无麸质），持气性弱于高筋粉，占总粉比例不宜过高；糊化后黏糯，属隐性吸水材料。"}}, {"key": "sugar", "g": 3}, {"key": "salt", "g": 3}]}]}, {"id": "ricepremix", "name": "大米预拌粉吐司", "cat": "direct", "tag": "直接法", "desc": "大米预拌粉与高筋粉 1:1", "boxes": 2, "items": [{"key": "ricepremix", "name": "大米预拌粉", "cat": "粉类", "g": 250.0, "note": "面包专用米预拌粉，含谷朊蛋白"}, {"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 250.0, "note": ""}, {"key": "water", "name": "水", "cat": "液体", "g": 300.0, "note": "按面粉吸水性增减，预留分次加"}, {"key": "egg", "name": "全蛋液", "cat": "液体", "g": 50.0, "note": "常温；一颗约 50g"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 50.0, "note": ""}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 3.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 6.0, "note": ""}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 60.0, "note": "后油法，软化后加"}], "prefs": []}, {"id": "even", "name": "even波兰种汤种95%含水量吐司", "cat": "double", "tag": "双种面", "desc": "汤种 20g + 波兰种 100g", "boxes": 2, "items": [{"key": "breadflour", "name": "高筋面粉", "cat": "粉类", "g": 400.0, "note": "原方500g已扣波兰种100g；总粉520g（含汤种20g）"}, {"key": "water", "name": "水", "cat": "液体", "g": 280.0, "note": "原方320g-波兰种100g；含后加水60g，高湿天预留约13g分次补"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 35.0, "note": ""}, {"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 30.0, "note": "雀巢鹰唛白罐：含水26%/脂8.0%/碳水56.5%"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 30.0, "note": "后油法，软化至手指可轻松按下"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 8.0, "note": "标准下沿；建议补到10~11g（1.8~2.0%）"}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 4.0, "note": ""}], "prefs": [{"kind": "tang", "name": "汤种（冷藏2h以上）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 3.85, "hydro": 5, "lockF": true, "fg": 20, "lockL": true, "lg": 100, "lockY": true, "yg": 0}, {"kind": "pool", "name": "波兰种（发至两倍大）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "yeastDry", "pct": 19.23, "hydro": 1, "lockF": true, "fg": 100, "lockL": true, "lg": 100, "lockY": true, "yg": 1}]}, {"id": "hokkaido511", "name": "100%中种北海道吐司（啊呜511）", "cat": "biga", "tag": "100%中种", "desc": "全粉冷藏中种，奶香浓郁", "boxes": 2, "items": [{"key": "milkpowder", "name": "全脂奶粉", "cat": "粉类", "g": 30.0, "note": "完达山全脂"}, {"key": "sugar", "name": "细砂糖", "cat": "糖与甜味", "g": 75.0, "note": "主面用；中种内另有 15g"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 20.0, "note": "后油法，软化后加"}, {"key": "salt", "name": "盐", "cat": "盐与酵母", "g": 7.0, "note": ""}, {"key": "yeastDry", "name": "干酵母", "cat": "盐与酵母", "g": 2.0, "note": "主面；中种另有 3g；高糖方建议耐高糖干酵母"}, {"key": "white", "name": "蛋白", "cat": "液体", "g": 40.0, "note": "主面用；中种另有 35g"}, {"key": "milk", "name": "牛奶", "cat": "液体", "g": 25.0, "note": "可预留调整；中种另有 200g"}], "prefs": [{"kind": "biga", "name": "中种面团（冷藏12h以上）", "flourKey": "breadflour", "liquidKey": "milk", "yeastKey": "yeastDry", "pct": 100, "hydro": 0.75, "lockF": true, "fg": 500, "lockL": true, "lg": 200, "lockY": true, "yg": 3, "extras": [{"key": "cream", "g": 140}, {"key": "white", "g": 35}, {"key": "sugar", "g": 15}]}]}, {"id": "doufutusi2", "createdAt": 1798352815859, "name": "豆腐吐司 2.0", "cat": "tang", "tag": "100%汤种", "desc": "100% 65℃ 温水汤种 + 绢豆腐分次打，软糯拉丝", "boxes": 4, "items": [{"key": "lianru", "name": "炼乳", "cat": "糖与甜味", "g": 25, "note": ""}, {"key": "lactonetofu", "name": "绢豆腐（内酯豆腐）", "cat": "液体", "g": 150, "note": "分三次加入，完全吸收后再加下一次；一开始像一滩泥，耐心打至成团"}, {"key": "yeastFresh", "name": "鲜酵母", "cat": "盐与酵母", "g": 12.5, "note": "≈干酵母 5g"}, {"key": "butter", "name": "黄油", "cat": "油脂", "g": 25, "note": "豆腐加完、面团重新离缸后加，打至约 9.5 成筋薄而有韧性的膜"}], "prefs": [{"kind": "tang", "name": "65℃ 温水汤种（前一晚冷藏）", "flourKey": "breadflour", "liquidKey": "water", "yeastKey": "", "pct": 100, "hydro": 0.66, "lockF": true, "fg": 500, "lockL": true, "lg": 330, "lockY": true, "yg": 0, "extras": [{"key": "sugar", "g": 35}, {"key": "salt", "g": 7.5}]}]}];
const TOAST_SUBST: Record<string, string[]> = {"lactonetofu": ["milk", "cream", "egg"], "milk": ["water", "milkpowder", "cream", "coconutmilk", "egg"], "water": ["milk", "cream", "coconutmilk", "egg"], "cream": ["milk", "butter", "coconutmilk", "coconutoil"], "coconutmilk": ["milk", "cream", "water"], "milkpowder": ["milk"], "egg": ["yolk", "white", "milk", "cream"], "yolk": ["egg", "cream"], "white": ["egg", "water"], "lianru": ["honey", "sugar", "maltose", "milkpowder"], "honey": ["lianru", "sugar", "maltose"], "sugar": ["honey", "lianru", "icingsugar", "maltose", "erythritol", "allulose", "allulose45"], "allulose": ["sugar", "allulose45", "erythritol"], "allulose45": ["sugar", "allulose"], "icingsugar": ["sugar", "honey"], "maltose": ["honey", "lianru", "sugar"], "erythritol": ["sugar", "honey"], "butter": ["oil", "coconutoil", "cream"], "oil": ["butter", "coconutoil"], "coconutoil": ["butter", "oil"], "breadflour": ["cakeflour", "wholewheat", "glutflour", "riceflour", "ricepremix"], "cakeflour": ["breadflour", "wholewheat"], "wholewheat": ["breadflour", "cakeflour"], "glutflour": ["breadflour", "cakeflour", "riceflour"], "riceflour": ["breadflour", "cakeflour", "glutflour"], "ricepremix": ["breadflour", "cakeflour", "riceflour"], "yeastFresh": ["yeastDry"], "yeastDry": ["yeastFresh"], "salt": []};
const TOAST_KIND_LABEL: Record<string, string> = {"tang": "汤种", "yudane": "烫种", "pool": "波兰种", "biga": "中种", "custom": "自定义种面"};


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
        <strong key={idx} className="font-bold text-[#2E2821]">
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

function normalizeStage(raw: string, ing?: CnIng): CnStage {
  if (ing?.cat === '油脂') return '油';
  const s = (raw || '').trim();
  if (s === '主料') return '主料';
  if (s === '腌料' || s === '腌制' || s === '粉料') return '腌料';
  if (s === '碗汁' || s === '打水') return '碗汁';
  if (s === '油' || s === '油脂') return '油';
  if (s === '调料' || s === '后加' || !s) return ing?.main ? '主料' : '调料';
  return ing?.main ? '主料' : '调料';
}

function getAddedSugarPer100(ing: { k_id: string; n: string; c: number; sugar: boolean; addedSugar?: number } | undefined): number {
  if (!ing) return 0;
  if (typeof ing.addedSugar === 'number' && Number.isFinite(ing.addedSugar)) return ing.addedSugar;
  if (!ing.sugar) return 0;
  // Zero-sugar sweeteners contribute 0g added sugar by default
  const idLow = ing.k_id.toLowerCase();
  if (idLow.includes('erythritol') || idLow.includes('allulose') || ing.n.includes('赤藓') || ing.n.includes('阿洛酮')) {
    return 0;
  }
  return ing.c > 0 ? ing.c : 100;
}

function ingKcalPer100(ing: { k: number; c: number; p: number; f: number } | undefined): number {
  if (!ing) return 0;
  return ing.k > 0 ? ing.k : ing.c * 4 + ing.p * 4 + ing.f * 9;
}

function copyTextSafe(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface SavedPayload {
  cnCustom: CnRecipe[];
  toastCustom: ToastRecipe[];
  cnOverrides: Record<string, IngOverride>;
  toastOverrides: Record<string, IngOverride>;
  cnPresetEdits: Record<string, CnRecipe>;
  toastPresetEdits: Record<string, ToastRecipe>;
  cnLibCustom: CnIng[];
  toastLibCustom: ToastIng[];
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

function b64EncodeUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function describeSyncError(e: unknown, phase: string): string {
  const raw = e instanceof Error ? e.message : String(e || '未知错误');
  const netLike = e instanceof TypeError || /Failed to fetch|NetworkError|Load failed|ERR_[A-Z_]+|network/i.test(raw);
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
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { cnCustom: [], toastCustom: [], cnOverrides: {}, toastOverrides: {}, cnPresetEdits: {}, toastPresetEdits: {}, cnLibCustom: [], toastLibCustom: [] };
    const parsed = JSON.parse(raw);
    return {
      cnCustom: Array.isArray(parsed?.cnCustom) ? parsed.cnCustom : [],
      toastCustom: Array.isArray(parsed?.toastCustom) ? parsed.toastCustom : [],
      cnOverrides: parsed?.cnOverrides && typeof parsed.cnOverrides === 'object' ? parsed.cnOverrides : {},
      toastOverrides: parsed?.toastOverrides && typeof parsed.toastOverrides === 'object' ? parsed.toastOverrides : {},
      cnPresetEdits: parsed?.cnPresetEdits && typeof parsed.cnPresetEdits === 'object' ? parsed.cnPresetEdits : {},
      toastPresetEdits: parsed?.toastPresetEdits && typeof parsed.toastPresetEdits === 'object' ? parsed.toastPresetEdits : {},
      cnLibCustom: Array.isArray(parsed?.cnLibCustom) ? parsed.cnLibCustom : [],
      toastLibCustom: Array.isArray(parsed?.toastLibCustom) ? parsed.toastLibCustom : [],
    };
  } catch {
    return { cnCustom: [], toastCustom: [], cnOverrides: {}, toastOverrides: {}, cnPresetEdits: {}, toastPresetEdits: {}, cnLibCustom: [], toastLibCustom: [] };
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
    const isSmall = startGRef.current < 10;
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
        backgroundColor: isSliding ? '#FFF3DC' : '#FFFCF4',
        borderColor: isSliding ? '#B0552E' : '#E4DAC3',
        touchAction: isSliding ? 'none' : 'pan-y',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className="flex items-center gap-2 rounded-xl border px-3 py-2.5 select-none transition-colors shadow-xs"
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
              className="truncate text-left text-sm font-semibold text-[#2E2821] underline decoration-dotted decoration-[#B0552E]/50 underline-offset-4 hover:text-[#9E6B06] transition-colors cursor-pointer select-none"
              title={onLongPress ? '点按替换食材 · 长按切换分组' : '点按替换此食材'}
            >
              {label}
            </button>
          ) : (
            <span className="truncate text-sm font-semibold text-[#2E2821]">{label}</span>
          )}
          {onBadgeClick ? (
            <button
              type="button"
              onClick={onBadgeClick}
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold cursor-pointer active:scale-95 transition-transform"
              style={{ color: badgeColor, backgroundColor: `${badgeColor}18` }}
              title="切换分组"
            >
              {badgeText}
            </button>
          ) : (
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
              style={{ color: badgeColor, backgroundColor: `${badgeColor}18` }}
            >
              {badgeText}
            </span>
          )}
        </div>
        {subtitle && <div className="mt-0.5 text-[11px] text-[#7A6A58]">{subtitle}</div>}
      </div>

      <button
        type="button"
        onClick={onEdit}
        className="shrink-0 rounded-lg bg-[#F0E6D1] px-2.5 py-1 text-sm font-bold text-[#8C3D1C] hover:bg-[#e7d8bb] transition-colors cursor-pointer"
        title="点击直接修改克重"
      >
        {fmt01(grams)}<span className="ml-0.5 text-[11px] font-medium">g</span>
      </button>

      {onSwap && (
        <button
          type="button"
          onClick={onSwap}
          className="shrink-0 rounded-lg p-1.5 text-[#7A6A58] hover:bg-[#F0E6D1] hover:text-[#9E6B06] transition-colors cursor-pointer"
          title="替换食材"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
        </button>
      )}

      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="shrink-0 rounded-lg p-1.5 text-[#7A6A58] hover:bg-[#fde8e3] hover:text-[#A83A24] transition-colors cursor-pointer"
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
        backgroundColor: isSliding ? '#FFF3DC' : 'transparent',
        borderColor: isSliding ? '#B0552E' : 'transparent',
        touchAction: isSliding ? 'none' : 'pan-y',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className={`rounded-xl border px-1.5 py-1 transition-colors ${className}`}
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
        backgroundColor: pressing ? '#FFF3DC' : '#FFFCF4',
        borderColor: pressing ? '#B0552E' : isEdited ? '#B0552E88' : '#E4DAC3',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className="flex flex-col items-stretch rounded-xl border px-2 py-1.5 text-left select-none transition-transform active:scale-[0.97] cursor-pointer"
      title="点按加入配方 · 长按修改碳蛋脂/钠/默认克重"
    >
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-[12px] font-bold text-[#2E2821] leading-tight">
          {isEdited && <span className="mr-0.5 inline-block h-1.5 w-1.5 rounded-full bg-[#B0552E] align-middle" />}
          {name}
        </span>
        <span className="shrink-0 rounded bg-[#F0E6D1] px-1 py-0.5 text-[9.5px] font-bold text-[#6B5B49] leading-none">
          {fmt01(defaultG)}g
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between text-[9.5px] text-[#7A6A58] leading-none tabular-nums">
        <span className="font-semibold text-[#8C3D1C]">{fmtInt(kcal)}</span>
        <span className="truncate pl-1">
          {fmt01(c)}/{fmt01(p)}/{fmt01(f)}
        </span>
      </div>
    </button>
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
        backgroundColor: pressing ? '#FFF3DC' : '#FFFCF4',
        borderColor: pressing ? accentColor : '#E4DAC3',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className="cursor-pointer rounded-2xl border p-2.5 select-none transition-colors shadow-xs"
      title="点按载入配方 · 长按编辑配方材料"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-bold text-[#2E2821]">{name}</span>
            <span
              className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
              style={{ color: accentColor, backgroundColor: `${accentColor}18` }}
            >
              {catBadge}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span
            className="rounded-lg px-2 py-0.5 text-xs font-bold text-white"
            style={{ backgroundColor: accentColor }}
          >
            {fmtInt(kcalPer100)}<span className="ml-0.5 text-[9px] font-medium opacity-85">kcal</span>
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            className="rounded-lg p-1 text-[#7A6A58] hover:bg-[#F0E6D1] hover:text-[#8C3D1C] cursor-pointer"
            title="编辑配方与材料"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="rounded-lg p-1 text-[#7A6A58] hover:bg-[#fde8e3] hover:text-[#A83A24] cursor-pointer"
              title="删除自建配方"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Metrics row: Main weight · C/P/F · Salt · Sugar */}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-[#E4DAC3]/60 pt-1.5 text-[11px] text-[#2E2821] tabular-nums">
        <span className="font-semibold text-[#6B5B49]">{lineMain}</span>
        <span>
          <span className="font-bold text-[#D97706]">碳 {fmt01(c)}</span>
          <span className="mx-1 text-[#E4DAC3]">·</span>
          <span className="font-bold text-[#3F6E82]">蛋 {fmt01(p)}</span>
          <span className="mx-1 text-[#E4DAC3]">·</span>
          <span className="font-bold text-[#A8452E]">脂 {fmt01(f)}</span>
        </span>
        <span className="text-[#7A6A58]">{saltText}</span>
        <span className="text-[#7A6A58]">{sugarText}</span>
      </div>
    </div>
  );
}

// ======================== MAIN APP ========================

export default function App() {
  const savedInit = useMemo(() => loadSaved(), []);
  const [mode, setMode] = useState<AppMode>('cn');
  const [tab, setTab] = useState<AppTab>('recipe');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [hud, setHud] = useState<SlideHud | null>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [cnUndoStack, setCnUndoStack] = useState<CnUndoSnap[]>([]);
  const [showFloatingUndo, setShowFloatingUndo] = useState<boolean>(false);
  const undoHideTimerRef = useRef<number | null>(null);
  const revealFloatingUndo = useCallback(() => {
    setShowFloatingUndo(true);
    if (undoHideTimerRef.current !== null) {
      window.clearTimeout(undoHideTimerRef.current);
    }
    undoHideTimerRef.current = window.setTimeout(() => {
      setShowFloatingUndo(false);
      undoHideTimerRef.current = null;
    }, 3500);
  }, []);

  // ---- 底部 4 列左右滑动切换（原生触摸/鼠标手势，不打断纵向滚动与行内滑动调克数） ----
  const mainRef = useRef<HTMLElement | null>(null);
  const tabRef = useRef<AppTab>(tab);
  tabRef.current = tab;

  const applySwipeShift = (px: number, animate: boolean) => {
    const el = mainRef.current;
    if (!el) return;
    el.style.transition = animate ? 'transform 240ms cubic-bezier(0.22,0.61,0.36,1)' : 'none';
    el.style.transform = px === 0 ? '' : `translate3d(${px}px,0,0)`;
  };

  const isSwipeBlocked = (start: HTMLElement | null) => {
    let node: HTMLElement | null = start;
    while (node && node !== document.body) {
      if (node.dataset && node.dataset.noSwipe === '1') return true;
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

    const resetSwipe = () => {
      live = false;
      decided = false;
      lastDx = 0;
    };

    const beginSwipe = (x: number, y: number, target: EventTarget | null, touch: boolean) => {
      const node = target as HTMLElement | null;
      if (!node || !home.contains(node) || isSwipeBlocked(node)) {
        resetSwipe();
        return;
      }
      startX = x;
      startY = y;
      lastDx = 0;
      live = true;
      decided = false;
      fromTouch = touch;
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
      const idx = TAB_ORDER.indexOf(tabRef.current);
      const atEdge = (dx > 0 && idx <= 0) || (dx < 0 && idx >= TAB_ORDER.length - 1);
      lastDx = dx;
      applySwipeShift(atEdge ? dx * 0.25 : dx * 0.8, false);
    };

    const endSwipe = () => {
      const wasLive = live;
      const dx = wasLive ? lastDx : 0;
      resetSwipe();
      if (!wasLive) {
        applySwipeShift(0, true);
        return;
      }
      const idx = TAB_ORDER.indexOf(tabRef.current);
      const dir = dx < 0 ? 1 : -1;
      const next = TAB_ORDER[idx + dir];
      if (Math.abs(dx) >= 44 && next) {
        blockClickUntil = performance.now() + 400;
        setTab(next);
        window.scrollTo({ top: 0 });
        applySwipeShift(dir * 44, false);
        window.requestAnimationFrame(() => applySwipeShift(0, true));
      } else {
        applySwipeShift(0, true);
      }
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

  // Saved recipes & ingredient nutrition overrides
  const [cnCustom, setCnCustom] = useState<CnRecipe[]>(savedInit.cnCustom);
  const [toastCustom, setToastCustom] = useState<ToastRecipe[]>(savedInit.toastCustom);
  const [cnOverrides, setCnOverrides] = useState<Record<string, IngOverride>>(savedInit.cnOverrides);
  const [cnPresetEdits, setCnPresetEdits] = useState<Record<string, CnRecipe>>(savedInit.cnPresetEdits);
  const [toastPresetEdits, setToastPresetEdits] = useState<Record<string, ToastRecipe>>(savedInit.toastPresetEdits);
  const [toastOverrides, setToastOverrides] = useState<Record<string, IngOverride>>(savedInit.toastOverrides);
  // 自定义创建的中餐食材 / 烘焙原料（素材库「创建食材」录入，持久化并随备份导出）
  const [cnLibCustom, setCnLibCustom] = useState<CnIng[]>(savedInit.cnLibCustom || []);
  const [toastLibCustom, setToastLibCustom] = useState<ToastIng[]>(savedInit.toastLibCustom || []);

  // Merged effective libraries
  const CN_LIB = useMemo<Record<string, CnIng>>(() => {
    const out: Record<string, CnIng> = {};
    const applyCnOv = (k: string, base: CnIng): CnIng => {
      const ov = cnOverrides[k];
      if (!ov) return base;
      const c = ov.c ?? base.c;
      const p = ov.p ?? base.p;
      const f = ov.f ?? base.f;
      const na = ov.na ?? base.na;
      const g = ov.g ?? base.g;
      const kVal = ov.k ?? (c * 4 + p * 4 + f * 9);
      const addedSugar = ov.addedSugar ?? base.addedSugar;
      return { ...base, c, p, f, na, g, k: kVal, addedSugar };
    };
    for (const [k, base] of Object.entries(CN_LIB_BASE)) {
      out[k] = applyCnOv(k, base);
    }
    cnLibCustom.forEach((base) => {
      if (!base || !base.k_id) return;
      out[base.k_id] = applyCnOv(base.k_id, base);
    });
    return out;
  }, [cnOverrides, cnLibCustom]);

  const TOAST_LIB = useMemo<Record<string, ToastIng>>(() => {
    const out: Record<string, ToastIng> = {};
    const applyToastOv = (k: string, base: ToastIng): ToastIng => {
      const ov = toastOverrides[k];
      if (!ov) return base;
      const c = ov.c ?? base.c;
      const p = ov.p ?? base.p;
      const f = ov.f ?? base.f;
      const g = ov.g ?? base.g;
      const kVal = ov.k ?? (c * 4 + p * 4 + f * 9);
      const addedSugar = ov.addedSugar ?? base.addedSugar;
      return { ...base, c, p, f, g, k: kVal, addedSugar };
    };
    for (const [k, base] of Object.entries(TOAST_LIB_BASE)) {
      out[k] = applyToastOv(k, base);
    }
    toastLibCustom.forEach((base) => {
      if (!base || !base.k_id) return;
      out[base.k_id] = applyToastOv(base.k_id, base);
    });
    return out;
  }, [toastOverrides, toastLibCustom]);

  // Active CN Recipe
  const cnDefault = CN_PRESETS.find((r) => r.id === 'qingjiaorousi') || CN_PRESETS[0];
  const [cnName, setCnName] = useState<string>(cnDefault?.name || '新建中餐配方');
  const [cnTag, setCnTag] = useState<string>(cnDefault?.tag || '');
  const [cnItems, setCnItems] = useState<CnRecipeItem[]>(() =>
    (cnDefault?.items || []).map((r) => ({
      key: r.key,
      g: r.g,
      stage: normalizeStage(r.stage, CN_LIB_BASE[r.key]),
    }))
  );
  const [cnSteps, setCnSteps] = useState<CnStep[]>(cnDefault?.steps || []);
  const [cnNote, setCnNote] = useState<string>(cnDefault?.note || '');
  const [cnTips, setCnTips] = useState<string[]>(cnDefault?.tips || []);
  const [isEditingCnNote, setIsEditingCnNote] = useState<boolean>(false);
  const [cnCookedW, setCnCookedW] = useState<number>(cnDefault?.cookedW || 0);
  const [cnYieldText, setCnYieldText] = useState<string>('');
  const [isEditingYield, setIsEditingYield] = useState<boolean>(false);
  const [cnSplits, setCnSplits] = useState<number>(cnDefault?.splits || 3);
  const [cnRatioLock, setCnRatioLock] = useState<boolean>(true);

  // Active Toast Recipe
  const [toastName, setToastName] = useState<string>(TOAST_PRESETS[0]?.name || '新建吐司配方');
  const [toastTag, setToastTag] = useState<string>(TOAST_PRESETS[0]?.tag || '直接法');
  const [toastItems, setToastItems] = useState<ToastRecipeItem[]>(TOAST_PRESETS[0]?.items || []);
  const [toastPrefs, setToastPrefs] = useState<ToastPref[]>(() => cloneToastPrefs(TOAST_PRESETS[0]?.prefs || []));
  const [editingPrefIdx, setEditingPrefIdx] = useState<number | null>(null);
  const [renamingPrefIdx, setRenamingPrefIdx] = useState<number | null>(null);
  const [renamingPrefVal, setRenamingPrefVal] = useState<string>('');
  const [toastBoxes, setToastBoxes] = useState<number>(2);
  const [toastNote, setToastNote] = useState<string>(TOAST_PRESETS[0]?.desc || '');
  const [isEditingToastNote, setIsEditingToastNote] = useState<boolean>(false);
  const [toastBakedW, setToastBakedW] = useState<number>(0);
  const [toastYieldText, setToastYieldText] = useState<string>('88.0');
  const [isEditingToastYield, setIsEditingToastYield] = useState<boolean>(false);
  const [toastBoxSize, setToastBoxSize] = useState<number>(450);
  const [toastSlices, setToastSlices] = useState<number>(19);
  const [toastRatioLock, setToastRatioLock] = useState<boolean>(true);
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

  const [swapIdx, setSwapIdx] = useState<number | null>(null);
  const [moveStageTarget, setMoveStageTarget] = useState<{ idx: number; name: string; stage: CnStage } | null>(null);
  const [swapMode, setSwapMode] = useState<SwapMode>('weight');
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveNameInput, setSaveNameInput] = useState('');
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [editingCatalogCn, setEditingCatalogCn] = useState<CnRecipe | null>(null);
  const [editingCatalogToast, setEditingCatalogToast] = useState<ToastRecipe | null>(null);
  const [catAddKey, setCatAddKey] = useState<string>('');
  const [importText, setImportText] = useState('');
  const [showCoverModal, setShowCoverModal] = useState(false);
  const [coverTargetId, setCoverTargetId] = useState('');
  const [coverRenameOpen, setCoverRenameOpen] = useState(false);
  const [coverRenameInput, setCoverRenameInput] = useState('');

  useEffect(() => {
    saveState({ cnCustom, toastCustom, cnOverrides, toastOverrides, cnPresetEdits, toastPresetEdits, cnLibCustom, toastLibCustom });
  }, [cnCustom, toastCustom, cnOverrides, toastOverrides, cnPresetEdits, toastPresetEdits, cnLibCustom, toastLibCustom]);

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
    if (cnStats.rawW > 0 && cnCookedW > 0) {
      setCnYieldText(fmt01((cnCookedW * 100) / cnStats.rawW));
    } else {
      setCnYieldText('');
    }
  }, [cnCookedW, cnStats.rawW, isEditingYield]);

  const toastStats = useMemo(() => {
    let flourG = 0, mainFlourG = 0, doughG = 0, prefG = 0, waterEq = 0, fatG = 0, sugarG = 0, saltG = 0, yeastG = 0;
    let totalKcal = 0, totalCarb = 0, totalProt = 0, totalFat = 0;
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
      if (ing.yeast) yeastG += g;
      const kcal = (ingKcalPer100(ing) * g) / 100;
      totalKcal += kcal;
      totalCarb += (ing.c * g) / 100;
      totalProt += (ing.p * g) / 100;
      totalFat += (ing.f * g) / 100;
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
      waterEq,
      bakedYieldPct: doughG > 0 ? (effBakedW * 100) / doughG : 88,
      sugarPer100Baked: effBakedW > 0 ? (sugarG * 100) / effBakedW : 0,
      hydrationPct: flourG > 0 ? (waterEq * 100) / flourG : 0,
      fatPctOnFlour: flourG > 0 ? (fatG * 100) / flourG : 0,
      sugarPctOnFlour: flourG > 0 ? (sugarG * 100) / flourG : 0,
      saltPctOnFlour: flourG > 0 ? (saltG * 100) / flourG : 0,
      totalKcal,
      totalCarb,
      totalProt,
      totalFat,
      per100Kcal: effBakedW > 0 ? (totalKcal * 100) / effBakedW : 0,
      per100Carb: effBakedW > 0 ? (totalCarb * 100) / effBakedW : 0,
      per100Prot: effBakedW > 0 ? (totalProt * 100) / effBakedW : 0,
      per100Fat: effBakedW > 0 ? (totalFat * 100) / effBakedW : 0,
      carbPct: (eC * 100) / eSum,
      protPct: (eP * 100) / eSum,
      fatPct: (eF * 100) / eSum,
      contrib,
    };
  }, [toastItems, toastPrefs, toastBakedW, TOAST_LIB]);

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

  const addCnItem = (key: string, stage: CnStage) => {
    const ing = CN_LIB[key];
    if (!ing) return;
    pushCnUndo(`添加${ing.n}`);
    setCnItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.key === key && it.stage === stage);
      if (existingIdx >= 0) {
        return prev.map((it, i) =>
          i === existingIdx ? { ...it, g: trunc01(it.g + (ing.g || 10)) } : it
        );
      }
      return [...prev, { key, g: ing.g || 10, stage }];
    });
    showToast(`已添加「${ing.n}」到${stage}`);
  };

  const addToastItem = (key: string) => {
    const ing = TOAST_LIB[key];
    if (!ing) return;
    pushToastUndo(`添加${ing.n}`);
    setToastItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.key === key);
      if (existingIdx >= 0) {
        return prev.map((it, i) =>
          i === existingIdx ? { ...it, g: trunc01(it.g + (ing.g || 10)) } : it
        );
      }
      return [...prev, { key, name: ing.n, cat: ing.cat, g: ing.g || 10, note: '' }];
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

    if (editIngTarget.hasNa) {
      setCnOverrides((prev) => ({
        ...prev,
        [editIngTarget.key]: { c, p, f, na, addedSugar, g, k },
      }));
    } else {
      setToastOverrides((prev) => ({
        ...prev,
        [editIngTarget.key]: { c, p, f, addedSugar, g, k },
      }));
    }
    showToast(`已更新「${editIngTarget.name}」营养与默认克重`);
    setEditIngTarget(null);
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

  // ===== 素材库：创建自定义食材 / 原料 =====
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
    showToast(`已创建「${name}」，可在素材库点按加入配方`);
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

  const confirmSaveRecipe = () => {
    const clean = saveNameInput.trim();
    if (!clean) return;
    saveRecipeAsNew(clean);
    setShowSaveModal(false);
    showToast(`已保存「${clean}」到目录`);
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
      showToast(`目录里没有叫「${curName}」的配方；要另存就用「存新配方」`);
      return;
    }
    setCoverTargetId(hit.id);
    setCoverRenameOpen(false);
    setCoverRenameInput(`${curName} 副本`);
    setShowCoverModal(true);
  };

  const confirmCoverOldRecipe = () => {
    const id = coverTargetId;
    if (!id) { showToast('没找到同名配方，可改用「存新配方」'); return; }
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
    setIsEditingCnNote(false);
    setCnCookedW(r.cookedW || 0);
    setCnSplits(r.splits || 3);
    setCnUndoStack([]);
    setTab('recipe');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    setIsEditingToastNote(false);
    setToastBoxes(nextBoxes);
    setToastSlices(nextSlices);
    setToastBakedW(0);
    setToastUndoStack([]);
    setTab('recipe');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`已载入「${r.name}」（默认 ${nextBoxes} 盒 · ${nextSlices} 片）`);
  };

  // ======================== GROUPED CN ITEMS ========================

  const cnGrouped = useMemo(() => {
    const map: Record<CnStage, { idx: number; item: CnRecipeItem }[]> = {
      主料: [], 腌料: [], 调料: [], 碗汁: [], 油: [],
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

  // ======================== RENDER HELPERS ========================

  const activeStats = mode === 'cn' ? cnStats : toastStats;
  const macroPieData = [
    { name: '碳水', value: Math.max(0.1, Number(activeStats.carbPct.toFixed(1))), color: '#D97706' },
    { name: '蛋白', value: Math.max(0.1, Number(activeStats.protPct.toFixed(1))), color: '#3F6E82' },
    { name: '脂肪', value: Math.max(0.1, Number(activeStats.fatPct.toFixed(1))), color: '#A8452E' },
  ];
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
  }, [cnCustom, toastCustom, cnOverrides, toastOverrides, cnPresetEdits, toastPresetEdits, cnLibCustom, toastLibCustom, tempCnDraft, tempToastDraft]);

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
          tempCnDraft,
          tempToastDraft,
        },
        null,
        2
      ),
    [metaUpdatedAt, metaDeletedAt, cnCustom, toastCustom, cnOverrides, toastOverrides, cnPresetEdits, toastPresetEdits, cnLibCustom, toastLibCustom, tempCnDraft, tempToastDraft]
  );

  // Merge imported backup with local data using Last-Write-Wins (with deletion tombstones)
  const applyBackupObject = (parsed: Record<string, unknown>) => {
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

    const isDeletedAfter = (mk: string, itemTs: number) => Number(nextDeleted[mk] || 0) > itemTs;

    const mergeById = <T extends { id: string }>(prefix: string, localArr: T[], incArr: T[]): T[] => {
      const map = new Map<string, T>();
      localArr.forEach((item) => {
        const mk = `${prefix}:${item.id}`;
        if (!isDeletedAfter(mk, getLocalTs(mk))) {
          map.set(item.id, item);
        } else {
          updatedCount++;
        }
      });
      incArr.forEach((item) => {
        const mk = `${prefix}:${item.id}`;
        const incTs = getIncomingTs(mk);
        if (isDeletedAfter(mk, incTs)) return;
        if (!map.has(item.id) || incTs >= getLocalTs(mk)) {
          map.set(item.id, item);
          nextMeta[mk] = Math.max(incTs, getLocalTs(mk));
          delete nextDeleted[mk];
          updatedCount++;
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
        }
      });
      incArr.forEach((item) => {
        const mk = `${prefix}:${item.k_id}`;
        const incTs = getIncomingTs(mk);
        if (isDeletedAfter(mk, incTs)) return;
        if (!map.has(item.k_id) || incTs >= getLocalTs(mk)) {
          map.set(item.k_id, item);
          nextMeta[mk] = Math.max(incTs, getLocalTs(mk));
          delete nextDeleted[mk];
          updatedCount++;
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
        }
      });
      Object.entries(incRec).forEach(([k, v]) => {
        const mk = `${prefix}:${k}`;
        const incTs = getIncomingTs(mk);
        if (isDeletedAfter(mk, incTs)) return;
        if (!(k in out) || incTs >= getLocalTs(mk)) {
          out[k] = v;
          nextMeta[mk] = Math.max(incTs, getLocalTs(mk));
          delete nextDeleted[mk];
          updatedCount++;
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
    showToast(`已按修改时间合并（更新 ${updatedCount} 项）`);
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

  const backupBody = useCallback(
    () => ({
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
      tempCnDraft,
      tempToastDraft,
    }),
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
    async (cfg: SyncCfg) => {
      if (!syncReady(cfg)) {
        setSyncState({ kind: 'err', text: '先把仓库、文件路径和 Token 填全', at: Date.now() });
        return;
      }
      if (syncBusyRef.current) return;
      syncBusyRef.current = true;
      setSyncState({ kind: 'busy', text: '正在从云端拉取…', at: Date.now() });
      try {
        const remote = await ghReadRemote(cfg);
        if (!remote) {
          syncShaRef.current = null;
          setSyncState({ kind: 'ok', text: '云端还没有备份文件，下次保存会自动创建', at: Date.now() });
          return;
        }
        syncShaRef.current = remote.sha;
        applyBackupObject(JSON.parse(remote.text) as Record<string, unknown>);
        setSyncState({ kind: 'ok', text: '已从云端拉取，按修改时间合并', at: Date.now() });
      } catch (e) {
        setSyncState({ kind: 'err', text: describeSyncError(e, '拉取'), at: Date.now() });
      } finally {
        syncBusyRef.current = false;
      }
    },
    [applyBackupObject, ghReadRemote, syncReady]
  );

  const runPush = useCallback(
    async (cfg: SyncCfg, silent = false) => {
      if (!syncReady(cfg)) {
        if (!silent) setSyncState({ kind: 'err', text: '先把仓库、文件路径和 Token 填全', at: Date.now() });
        return;
      }
      if (syncBusyRef.current) return;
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
      }
    },
    [backupBody, ghReadRemote, ghWriteRemote, syncReady]
  );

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
    const dateStr = new Date().toISOString().slice(0, 10);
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

  const handleImportBackup = () => {
    try {
      const parsed = JSON.parse(importText);
      applyBackupObject(parsed);
      setImportText('');
      setShowBackupModal(false);
      showToast('备份已成功导入');
    } catch {
      showToast('JSON 格式有误，请检查后重试');
    }
  };

  // Picker options list
  const pickerList = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const matchQ = (ing: { n: string; cat: string; k_id?: string }) =>
      ing.n.toLowerCase().includes(q) ||
      ing.cat.toLowerCase().includes(q) ||
      (ing.k_id ? ing.k_id.toLowerCase().includes(q) : false);
    if (pickerStage === 'toast') {
      return Object.values(TOAST_LIB)
        .filter((ing) => (q ? matchQ(ing) : !pickerCat || ing.cat === pickerCat))
        .sort((a, b) => (TOAST_CAT_ORDER.indexOf(a.cat) + 99) - (TOAST_CAT_ORDER.indexOf(b.cat) + 99));
    }
    return Object.values(CN_LIB)
      .filter((ing) => (q ? matchQ(ing) : !pickerCat || ing.cat === pickerCat))
      .sort((a, b) => (CN_CAT_ORDER.indexOf(a.cat) + 99) - (CN_CAT_ORDER.indexOf(b.cat) + 99));
  }, [pickerStage, pickerCat, pickerQuery, CN_LIB, TOAST_LIB]);

  const rawPickerCategories = pickerStage === 'toast' ? TOAST_CAT_ORDER : CN_CAT_ORDER;
  const pickerCategories = useMemo(() => {
    const defCat = pickerStage && pickerStage !== 'toast' ? STAGE_DEFAULT_CAT[pickerStage] : null;
    if (!defCat || !rawPickerCategories.includes(defCat)) return rawPickerCategories;
    return [defCat, ...rawPickerCategories.filter((c) => c !== defCat)];
  }, [rawPickerCategories, pickerStage]);

  const totalCnCount = Object.keys(CN_LIB).length;
  const totalToastCount = Object.keys(TOAST_LIB).length;

  const createIngKcal = createIngTarget
    ? Math.max(0, parseFloat(createIngTarget.c) || 0) * 4 +
      Math.max(0, parseFloat(createIngTarget.p) || 0) * 4 +
      Math.max(0, parseFloat(createIngTarget.f) || 0) * 9
    : 0;

  // ======================== UI ========================

  const theme =
    mode === 'cn'
      ? {
          pageBg: '#FAF7F2',
          heroBg: '#262320',
          heroText: '#FAF7F2',
          accent: '#B0552E',
          accentDark: '#8C3D1C',
          softBg: '#F3EFE8',
          cardBg: '#FFFDFA',
          border: '#E7E0D5',
          navBg: '#FFFDFA',
          navBorder: '#E7E0D5',
          navActive: '#B0552E',
        }
      : {
          pageBg: '#FFF8E1',
          heroBg: '#4A3410',
          heroText: '#FFFDF5',
          accent: '#D4940A',
          accentDark: '#9E6B06',
          softBg: '#FCEFC7',
          cardBg: '#FFFDF7',
          border: '#EFDCA3',
          navBg: '#FFFBF0',
          navBorder: '#EFDCA3',
          navActive: '#D4940A',
        };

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

  return (
    <div
      style={{
        backgroundColor: theme.pageBg,
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
      className="min-h-screen text-[#2E2821] font-sans antialiased transition-colors duration-200 select-none"
    >
      {/* ---------------- SCROLL-DOWN STICKY TOP SUMMARY BAR ---------------- */}
      <div
        style={{
          backgroundColor: theme.heroBg,
          color: theme.heroText,
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
        className={`fixed left-0 right-0 top-0 z-30 border-b border-white/10 shadow-lg transition-transform duration-200 ${
          showStickyBar ? 'translate-y-0' : '-translate-y-full pointer-events-none'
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
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold tracking-wide text-[#F4EADA]/90">
            <span className="text-amber-300">碳 {fmt01(activeStats.per100Carb)}g</span>
            <span className="text-white/30">|</span>
            <span className="text-sky-300">蛋 {fmt01(activeStats.per100Prot)}g</span>
            <span className="text-white/30">|</span>
            <span className="text-rose-300">脂 {fmt01(activeStats.per100Fat)}g</span>
            {mode === 'toast' && (
              <>
                <span className="text-white/30">|</span>
                <span className="text-teal-200">入模 {fmtInt(toastStats.doughG / Math.max(1, toastBoxes))}g</span>
                <span className="text-white/30">|</span>
                <span className="text-cyan-200">水 {fmt01(toastStats.hydrationPct)}%</span>
              </>
            )}
            <span className="text-white/30">|</span>
            <span className="text-orange-200">
              盐 {mode === 'cn' ? fmt01(cnStats.saltPctOnMain) : fmt01(toastStats.saltPctOnFlour)}%
            </span>
            <span className="text-white/30">|</span>
            <span className="text-yellow-200">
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
          {/* ---------------- TAB: RECIPE ---------------- */}
          {tab === 'recipe' && (
            <>
              {/* Hero Card */}
              <div style={{ backgroundColor: theme.heroBg, color: theme.heroText }} className="rounded-2xl p-4 shadow-sm transition-colors duration-200">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium tracking-wide text-[#F4EADA]/70">
                    {mode === 'cn' ? '配方大师 · 中餐' : '配方大师 · 烘焙'}
                  </span>

                </div>
                <h1 className="mt-1 text-xl font-bold tracking-tight">
                  {mode === 'cn' ? cnName : toastName}
                </h1>
                <p className="mt-1 text-xs text-[#F4EADA]/85">
                  {mode === 'cn'
                    ? `主料 ${fmtInt(cnStats.mainG)}g · 生料 ${fmtInt(cnStats.rawW)}g · 熟重 ${fmtInt(cnStats.cookedW)}g · ${fmtInt(cnStats.per100Kcal)} kcal/100g`
                    : `总粉 ${fmtInt(toastStats.flourG)}g · 总面团 ${fmtInt(toastStats.doughG)}g · 每盒入模 ${fmtInt(toastStats.doughG / Math.max(1, toastBoxes))}g · 含水 ${fmt01(toastStats.hydrationPct)}% · ${fmtInt(toastStats.per100Kcal)} kcal/100g`}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
                  <span className="text-amber-300">碳 {fmt01(activeStats.per100Carb)}g</span>
                  <span className="text-sky-300">蛋 {fmt01(activeStats.per100Prot)}g</span>
                  <span className="text-rose-300">脂 {fmt01(activeStats.per100Fat)}g</span>
                  <span className="text-orange-200">
                    盐 {mode === 'cn' ? fmt01(cnStats.saltPctOnMain) : fmt01(toastStats.saltPctOnFlour)}%
                  </span>
                  <span className="text-yellow-200">
                    糖 {mode === 'cn' ? fmt01(cnStats.sugarPctOnMain) : fmt01(toastStats.sugarPctOnFlour)}%
                  </span>
                </div>
              </div>

              {/* Toolbar: Ratio Lock + Quick Scale + Save / Reset */}
              <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    mode === 'cn'
                      ? setCnRatioLock((v) => !v)
                      : setToastRatioLock((v) => !v)
                  }
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    (mode === 'cn' ? cnRatioLock : toastRatioLock)
                      ? (mode === 'cn' ? 'bg-[#B0552E] text-white' : 'bg-[#D4940A] text-white')
                      : (mode === 'cn' ? 'bg-[#F0E6D1] text-[#7A6A58]' : 'bg-[#FCEFC7] text-[#7A5205]')
                  }`}
                  title="点按开关比例锁：开启后改任一材料克重，全部材料等比跟着变"
                >
                  {(mode === 'cn' ? cnRatioLock : toastRatioLock) ? (
                    <Lock className="h-3 w-3" />
                  ) : (
                    <Unlock className="h-3 w-3" />
                  )}
                  比例锁{(mode === 'cn' ? cnRatioLock : toastRatioLock) ? '开' : '关'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSaveNameInput(mode === 'cn' ? cnName : toastName);
                    setShowSaveModal(true);
                  }}
                  style={{ backgroundColor: theme.accent }}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs hover:opacity-90 transition-opacity cursor-pointer"
                  title="存为新配方进目录"
                >
                  <BookmarkPlus className="h-3 w-3" />
                  存新配方
                </button>
                <button
                  type="button"
                  onClick={startCoverOldRecipe}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#E4DAC3] bg-[#FFFCF4] px-2.5 py-1.5 text-[11px] font-bold text-[#7A6A58] hover:bg-[#F0E6D1] transition-colors cursor-pointer"
                  title="覆盖老配方：按同名配方覆盖，同名不存在会提示你"
                >
                  <Check className="h-3 w-3" />
                  覆盖老配方
                </button>
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(true)}
                  className="ml-auto shrink-0 rounded-lg p-1.5 text-[#7A6A58] hover:bg-[#F0E6D1] transition-colors cursor-pointer"
                  title="重置为空白配方"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {[0.5, 1.5, 2].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => scaleRecipe(f)}
                      className="rounded-lg border border-[#E4DAC3] bg-[#F7F1E5] px-2.5 py-1 text-xs font-semibold text-[#2E2821] hover:bg-[#F0E6D1] transition-colors cursor-pointer"
                    >
                      {f}×
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={(mode === 'cn' ? cnUndoStack.length : toastUndoStack.length) === 0}
                    onClick={performUndo}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      (mode === 'cn' ? cnUndoStack.length : toastUndoStack.length) > 0
                        ? 'border-[#B0552E]/50 bg-[#FFF3DC] text-[#8C3D1C] hover:bg-[#FFE5D0] cursor-pointer'
                        : 'border-[#E4DAC3] bg-[#F7F1E5] text-[#7A6A58]/50 cursor-not-allowed'
                    }`}
                    title="撤销上一步修改"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    {(mode === 'cn' ? cnUndoStack.length : toastUndoStack.length) > 0
                      ? `撤销 (${mode === 'cn' ? cnUndoStack.length : toastUndoStack.length})`
                      : '撤销'}
                  </button>
                  <div className="flex-1" />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleRestoreInitialRecipe}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E4DAC3] bg-[#F7F1E5] px-2.5 py-1 text-xs font-bold text-[#7A6A58] hover:bg-[#F0E6D1] transition-colors cursor-pointer"
                      title="恢复当前配方为初始数值"
                    >
                      <RotateCcw className="h-3 w-3" />
                      恢复初始
                    </button>
                    <button
                      type="button"
                      onClick={handleTempSaveRecipe}
                      className="inline-flex items-center justify-center rounded-lg bg-[#9E6B06] p-1.5 text-white hover:bg-[#7A5205] transition-colors cursor-pointer"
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
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-[#F0E6D1] p-2.5 text-center">
                      <div className="text-[10px] text-[#7A6A58]">盐当量 (对主料)</div>
                      <div className="text-sm font-bold text-[#2E2821]">{fmt01(cnStats.saltPctOnMain)}%</div>
                    </div>
                    <div className="rounded-xl bg-[#F0E6D1] p-2.5 text-center">
                      <div className="text-[10px] text-[#7A6A58]">钠总量</div>
                      <div className="text-sm font-bold text-[#2E2821]">{fmtInt(cnStats.sodiumMg)} mg</div>
                    </div>
                  </div>

                  {tempCnDraft && (
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#9E6B06]/35 bg-[#FDF4D7] px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-[#9E6B06] px-1.5 py-0.5 text-[9px] font-bold text-white">临时配方</span>
                          <span className="truncate text-xs font-bold text-[#4A3410]">{tempCnDraft.name}</span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#9E6B06]">
                          生重 {fmtInt(tempCnDraft.rawW)}g · 约 {fmtInt(tempCnDraft.kcal)} kcal · {new Date(tempCnDraft.ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={handleLoadTempRecipe}
                          className="rounded-lg bg-[#9E6B06] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          载入
                        </button>
                        <button
                          type="button"
                          onClick={handleClearTempRecipe}
                          className="rounded-lg p-1 text-[#7A6A58] hover:bg-white/70 hover:text-[#9E3A2F] cursor-pointer"
                          title="清除临时配方"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3 space-y-2">
                    <div className="grid grid-cols-4 gap-2 items-center">
                      <label className="block">
                        <span className="text-[10px] font-medium text-[#7A6A58]">熟成率 %</span>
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
                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-sm font-semibold focus:border-[#B0552E] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-medium text-[#7A6A58]">熟重 g</span>
                        <input
                          type="number"
                          value={cnCookedW > 0 ? cnCookedW : ''}
                          placeholder={fmtInt(cnStats.estCookedW)}
                          onChange={(e) => setCnCookedW(Math.max(0, Number(e.target.value) || 0))}
                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-sm font-semibold focus:border-[#B0552E] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-medium text-[#7A6A58]">分装份数</span>
                        <input
                          type="number"
                          min={1}
                          value={cnSplits}
                          onChange={(e) => setCnSplits(Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-sm font-semibold focus:border-[#B0552E] focus:outline-none"
                        />
                      </label>
                      <div className="text-right">
                        <div className="text-[10px] text-[#7A6A58]">每份约</div>
                        <div className="text-xs font-bold text-[#8C3D1C]">
                          {fmtInt(cnStats.totalKcal / cnSplits)}<span className="text-[9px] font-normal"> kcal</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[#E4DAC3]/70 pt-1.5 text-[10px] text-[#7A6A58]">
                      <span>
                        预估熟成 <b className="text-[#8C3D1C]">{fmt01(cnStats.estYieldPct)}%</b>（约 <b className="text-[#262320]">{fmtInt(cnStats.estCookedW)}g</b>）
                        {(cnStats.meatG > 0 || cnStats.vegG > 0) && (
                          <span className="ml-1.5 text-[#9A8B78]">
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
                          className="shrink-0 rounded-md bg-[#F3EFE8] px-2 py-0.5 font-medium text-[#8C3D1C] active:scale-95"
                        >
                          恢复预估
                        </button>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-2">
                    <div className="rounded-xl bg-[#FCEFC7] p-2 text-center">
                      <div className="text-[10px] text-[#9E6B06]">含水率</div>
                      <div className="text-sm font-bold text-[#4A3410]">{fmt01(toastStats.hydrationPct)}%</div>
                    </div>
                    <div className="rounded-xl bg-[#FCEFC7] p-2 text-center">
                      <div className="text-[10px] text-[#9E6B06]">糖比例</div>
                      <div className="text-sm font-bold text-[#4A3410]">{fmt01(toastStats.sugarPctOnFlour)}%</div>
                    </div>
                    <div className="rounded-xl bg-[#FCEFC7] p-2 text-center">
                      <div className="text-[10px] text-[#9E6B06]">油脂比例</div>
                      <div className="text-sm font-bold text-[#4A3410]">{fmt01(toastStats.fatPctOnFlour)}%</div>
                    </div>
                    <div className="rounded-xl bg-[#FCEFC7] p-2 text-center">
                      <div className="text-[10px] text-[#9E6B06]">盐比例</div>
                      <div className="text-sm font-bold text-[#4A3410]">{fmt01(toastStats.saltPctOnFlour)}%</div>
                    </div>
                  </div>

                  {tempToastDraft && (
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#9E6B06]/35 bg-[#FDF4D7] px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-[#9E6B06] px-1.5 py-0.5 text-[9px] font-bold text-white">临时配方</span>
                          <span className="truncate text-xs font-bold text-[#4A3410]">{tempToastDraft.name}</span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#9E6B06]">
                          生重 {fmtInt(tempToastDraft.doughG)}g · 约 {fmtInt(tempToastDraft.kcal)} kcal · {new Date(tempToastDraft.ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={handleLoadTempRecipe}
                          className="rounded-lg bg-[#9E6B06] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          载入
                        </button>
                        <button
                          type="button"
                          onClick={handleClearTempRecipe}
                          className="rounded-lg p-1 text-[#7A6A58] hover:bg-white/70 hover:text-[#9E3A2F] cursor-pointer"
                          title="清除临时配方"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Toast Baking Yield / Baked Weight / Boxes & Total Slices Editor */}
                  <div className="rounded-2xl border border-[#EFDCA3] bg-[#FFFDF7] p-3 space-y-2.5">
                    <div className="grid grid-cols-4 gap-2 items-center">
                      <label className="block">
                        <span className="text-[10px] font-medium text-[#7A6A58]">烘烤得率 %</span>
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
                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-sm font-semibold focus:border-[#9E6B06] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-medium text-[#7A6A58]">熟重 g</span>
                        <input
                          type="number"
                          value={toastBakedW > 0 ? toastBakedW : ''}
                          placeholder={fmtInt(toastStats.doughG * 0.88)}
                          onChange={(e) => setToastBakedW(Math.max(0, Number(e.target.value) || 0))}
                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-sm font-semibold focus:border-[#9E6B06] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-medium text-[#7A6A58]">盒数</span>
                        <input
                          type="number"
                          min={1}
                          value={toastBoxes}
                          onChange={(e) => setToastBoxes(Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-sm font-semibold focus:border-[#9E6B06] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-medium text-[#7A6A58]">总片数</span>
                        <input
                          type="number"
                          min={0.5}
                          step={0.5}
                          value={toastSlices}
                          onChange={(e) => setToastSlices(Math.max(0.5, parseFloat(e.target.value) || 0.5))}
                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-sm font-semibold focus:border-[#9E6B06] focus:outline-none"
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
                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F7F1E5] px-2.5 py-2 text-center">
                          <div>
                            <div className="text-[9px] text-[#7A6A58]">每盒入模量（{safeBoxes}盒）</div>
                            <div className="text-xs font-bold text-[#2E2821]">{fmtInt(perBoxDough)} g</div>
                          </div>
                          <div>
                            <div className="text-[9px] text-[#7A6A58]">单片熟重（共{Number.isInteger(totalSlices) ? totalSlices : fmt01(totalSlices)}片）</div>
                            <div className="text-xs font-bold text-[#2E2821]">{fmt01(perSliceG)} g/片</div>
                          </div>
                          <div>
                            <div className="text-[9px] text-[#7A6A58]">每片热量</div>
                            <div className="text-xs font-bold text-[#8C3D1C]">{fmtInt(perSliceKcal)} kcal</div>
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
                  <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="h-3.5 w-1 rounded-full bg-[#9E6B06]" />
                        <h3 className="text-xs font-bold text-[#4A3410]">种面配比</h3>
                        {toastPrefs.length > 0 && (
                          <span className="rounded-full bg-[#FCEFC7] px-2 py-0.5 text-[10px] font-bold text-[#4A3410]">
                            {toastPrefs.length} 种 · 共 {fmt01(toastStats.prefG)}g
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => addToastPref('tang')}
                        className="rounded-lg bg-[#9E6B06] px-2.5 py-1 text-[11px] font-bold text-white transition-transform active:scale-95 cursor-pointer"
                      >
                        ＋ 添加种面
                      </button>
                    </div>

                    {toastPrefs.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#FCEFC7] bg-[#F7F1E5]/60 p-3 text-center">
                        <p className="text-[11px] text-[#7A6A58]">当前为直接法（无种面），可一键添加：</p>
                        <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                          {(['tang', 'yudane', 'pool', 'biga'] as const).map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => addToastPref(k)}
                              className="rounded-full border border-[#9E6B06]/40 bg-white px-2.5 py-1 text-[11px] font-bold text-[#9E6B06] transition-transform active:scale-95 cursor-pointer"
                            >
                              ＋ {TOAST_KIND_LABEL[k]}
                            </button>
                          ))}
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
                              className={`rounded-xl border p-2.5 transition-colors ${
                                isEditing
                                  ? 'border-[#9E6B06] bg-white'
                                  : 'border-[#E4DAC3] bg-[#F7F1E5]/60'
                              }`}
                            >
                              {/* Header Row */}
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                  <span className="shrink-0 rounded bg-[#FCEFC7] px-1.5 py-0.5 text-[10px] font-bold text-[#4A3410]">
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
                                      className="min-w-0 flex-1 rounded-md border border-[#9E6B06] bg-white px-1.5 py-0.5 text-xs font-bold text-[#2E2821] focus:outline-none"
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingPrefIdx(i);
                                        setRenamingPrefVal(pf.name || '');
                                      }}
                                      className="flex min-w-0 items-center gap-1 truncate text-left text-xs font-bold text-[#2E2821] hover:text-[#9E6B06] transition-colors cursor-pointer"
                                      title="点击修改种面名称"
                                    >
                                      <span className="truncate">{pf.name || '未命名种面'}</span>
                                      <Pencil className="h-3 w-3 shrink-0 text-[#7A6A58]" />
                                    </button>
                                  )}
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <span className="text-[11px] font-bold text-[#9E6B06]">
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
                                        ? 'bg-[#9E6B06] text-white'
                                        : 'bg-[#F0E6D1] text-[#9E6B06]'
                                    }`}
                                  >
                                    {isEditing ? '完成' : '编辑'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteToastPref(i)}
                                    className="rounded-md p-1 text-[#9E3A2F] hover:bg-[#FADAD4]/50 cursor-pointer"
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
                                    badgeColor="#9E6B06"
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
                                    badgeColor="#9E6B06"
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
                                      badgeColor="#9E6B06"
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
                                        badgeColor="#8A6F3E"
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
                                  <div className="flex items-center gap-3 px-1 pt-0.5 text-[10px] text-[#7A6A58]">
                                    <span>占总粉 <strong className="text-[#9E6B06]">{fmt01(flourSharePct)}%</strong></span>
                                    <span>水合率 <strong className="text-[#9E6B06]">{fmt01(r.actualHydroPct)}%</strong></span>
                                    <span className="ml-auto text-[10px]">
                                      {pf.lockF ? '固定克重' : '按主粉比例'} · 长按左右滑调克数
                                    </span>
                                  </div>
                                </div>
                              )}

                              {/* Inline Editor */}
                              {isEditing && (
                                <div className="mt-2.5 space-y-2.5 border-t border-[#E4DAC3] pt-2.5 text-xs">
                                  <div className="grid grid-cols-3 gap-2">
                                    <label className="col-span-2 block">
                                      <span className="text-[10px] text-[#7A6A58]">种面名称</span>
                                      <input
                                        type="text"
                                        value={pf.name}
                                        onChange={(e) => updateToastPref(i, { name: e.target.value })}
                                        className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-xs font-medium focus:border-[#9E6B06] focus:outline-none"
                                      />
                                    </label>
                                    <label className="block">
                                      <span className="text-[10px] text-[#7A6A58]">类型</span>
                                      <select
                                        value={pf.kind}
                                        onChange={(e) => switchToastPrefKind(i, e.target.value)}
                                        className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-1.5 py-1 text-xs font-medium focus:border-[#9E6B06] focus:outline-none"
                                      >
                                        {Object.entries(TOAST_KIND_LABEL).map(([k, lbl]) => (
                                          <option key={k} value={k}>{lbl}</option>
                                        ))}
                                      </select>
                                    </label>
                                  </div>

                                  <div className="text-[10px] text-[#7A6A58]">长按各行空白或标签左右滑动可直接调克数</div>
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
                                      <span className="text-[10px] text-[#7A6A58]">粉类</span>
                                      <select
                                        value={pf.flourKey || 'breadflour'}
                                        onChange={(e) => updateToastPref(i, { flourKey: e.target.value })}
                                        className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-1.5 py-1 text-xs focus:border-[#9E6B06] focus:outline-none"
                                      >
                                        {flourOpts.map((opt) => (
                                          <option key={opt.k_id} value={opt.k_id}>{opt.n}</option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="col-span-4 block">
                                      <span className="text-[10px] text-[#7A6A58]">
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
                                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-xs font-bold focus:border-[#9E6B06] focus:outline-none"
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
                                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-xs font-bold focus:border-[#9E6B06] focus:outline-none"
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
                                      className="col-span-3 rounded-lg border border-[#E4DAC3] bg-[#F7F1E5] px-1.5 py-1 text-[10px] font-bold text-[#9E6B06] cursor-pointer"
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
                                      <span className="text-[10px] text-[#7A6A58]">液体</span>
                                      <select
                                        value={pf.liquidKey || 'water'}
                                        onChange={(e) => updateToastPref(i, { liquidKey: e.target.value })}
                                        className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-1.5 py-1 text-xs focus:border-[#9E6B06] focus:outline-none"
                                      >
                                        {liquidOpts.map((opt) => (
                                          <option key={opt.k_id} value={opt.k_id}>{opt.n}</option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="col-span-4 block">
                                      <span className="text-[10px] text-[#7A6A58]">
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
                                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-xs font-bold focus:border-[#9E6B06] focus:outline-none"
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
                                          className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-xs font-bold focus:border-[#9E6B06] focus:outline-none"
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
                                      className="col-span-3 rounded-lg border border-[#E4DAC3] bg-[#F7F1E5] px-1.5 py-1 text-[10px] font-bold text-[#9E6B06] cursor-pointer"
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
                                      <span className="text-[10px] text-[#7A6A58]">酵母</span>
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
                                        className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-1.5 py-1 text-xs focus:border-[#9E6B06] focus:outline-none"
                                      >
                                        <option value="">无酵母</option>
                                        {yeastOpts.map((opt) => (
                                          <option key={opt.k_id} value={opt.k_id}>{opt.n}</option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="col-span-4 block">
                                      <span className="text-[10px] text-[#7A6A58]">酵母 g</span>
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
                                        className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-xs font-bold disabled:bg-[#F5F0E6] disabled:text-[#A59889] focus:border-[#9E6B06] focus:outline-none"
                                      />
                                    </label>
                                    <div className="col-span-3 pb-1 text-right text-[10px] text-[#7A6A58]">
                                      水合 {fmt01(r.actualHydroPct)}%
                                    </div>
                                  </SlideEditRow>

                                  {/* Extras */}
                                  <div className="space-y-1.5 border-t border-dashed border-[#E4DAC3] pt-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] font-bold text-[#7A6A58]">
                                        附加材料（糖、盐、奶油等）
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => addToastPrefExtra(i)}
                                        className="rounded-md bg-[#F0E6D1] px-2 py-0.5 text-[10px] font-bold text-[#9E6B06] cursor-pointer"
                                      >
                                        ＋ 添加
                                      </button>
                                    </div>
                                    {(pf.extras || []).length === 0 ? (
                                      <div className="text-[10px] text-[#A59889]">暂无附加材料</div>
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
                                            className="min-w-0 flex-1 rounded-lg border border-[#E4DAC3] bg-white px-1.5 py-1 text-xs focus:border-[#9E6B06] focus:outline-none"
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
                                            className="w-20 rounded-lg border border-[#E4DAC3] bg-white px-2 py-1 text-xs font-bold focus:border-[#9E6B06] focus:outline-none"
                                          />
                                          <span className="text-[10px] text-[#7A6A58]">g</span>
                                          <button
                                            type="button"
                                            onClick={() => deleteToastPrefExtra(i, j)}
                                            className="rounded p-1 text-[#9E3A2F] hover:bg-[#FADAD4]/50 cursor-pointer"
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
              <div className="px-1 text-[11px] text-[#7A6A58]">
                食材清单（长按整行左右滑动调克数，或点克数直接输入）
              </div>

              {/* CN Grouped Ingredient List */}
              {mode === 'cn' ? (
                cnItems.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#E4DAC3] bg-[#FFFCF4] p-6 text-center">
                    <p className="text-sm font-medium text-[#7A6A58]">当前配方还没有食材</p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      {CN_QUICK_STAGES.map((sg) => {
                        const c = STAGE_COLOR[sg];
                        return (
                          <button
                            key={sg}
                            type="button"
                            onClick={() => openCnPicker(sg)}
                            style={{ color: c, borderColor: `${c}80`, backgroundColor: `${c}10` }}
                            className="rounded-full border border-dashed px-3.5 py-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
                          >
                            {sg === '主料' ? '＋ 添加主料' : `＋ ${sg}`}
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
                        <div key={sg} className="space-y-1.5">
                          <div className="flex items-center justify-between px-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-3.5 w-1 rounded-full"
                                style={{ backgroundColor: c }}
                              />
                              <span className="text-xs font-bold" style={{ color: c }}>
                                {sg}
                              </span>
                              <span className="text-[11px] text-[#7A6A58]">{fmt01(sumG)}g</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openCnPicker(sg)}
                              style={{ color: c }}
                              className="rounded-md px-2 py-0.5 text-sm font-bold hover:bg-[#F0E6D1] transition-colors cursor-pointer"
                              title={`向${sg}添加材料`}
                            >
                              ＋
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
                      <div className="flex flex-wrap justify-center gap-2 rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3">
                        {missingQuickStages.map((sg) => {
                          const c = STAGE_COLOR[sg];
                          return (
                            <button
                              key={sg}
                              type="button"
                              onClick={() => openCnPicker(sg)}
                              style={{ color: c, borderColor: `${c}80`, backgroundColor: `${c}10` }}
                              className="rounded-full border border-dashed px-3.5 py-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
                            >
                              ＋ {sg}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )
              ) : (
                /* Toast Ingredient List */
                <div className="space-y-1.5">
                  {toastItems.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#E4DAC3] bg-[#FFFCF4] p-6 text-center">
                      <p className="text-sm text-[#7A6A58]">当前吐司配方为空，点击上方「加材料」开始添加</p>
                    </div>
                  ) : (
                    toastItems.map((item, idx) => {
                      const ing = TOAST_LIB[item.key];
                      const kcal = (ingKcalPer100(ing) * item.g) / 100;
                      const pctOnFlour = toastStats.flourG > 0 ? (item.g * 100) / toastStats.flourG : 0;
                      return (
                        <SlideAdjustRow
                          key={`${item.key}_${idx}`}
                          label={item.name || ing?.n || item.key}
                          subtitle={`烘焙百分比 ${fmt01(pctOnFlour)}%${kcal > 0 ? ` · 约 ${fmtInt(kcal)} kcal` : ''}${item.note ? ` · ${item.note}` : ''}`}
                          grams={item.g}
                          badgeText={item.cat || ing?.cat || '配料'}
                          badgeColor="#9E6B06"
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
                    })
                  )}
                </div>
              )}

              {/* CN 配方要点（Tips & Note，默认只读，点编辑切换） */}
              {mode === 'cn' && (
                <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="h-3.5 w-1 rounded-full bg-[#B86B27]" />
                      <h2 className="text-sm font-bold text-[#2E2821]">配方要点与备注</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsEditingCnNote((v) => !v)}
                      className="rounded-lg bg-[#F0E6D1] px-2.5 py-0.5 text-[11px] font-bold text-[#8C3D1C] cursor-pointer"
                    >
                      {isEditingCnNote ? '完成' : '编辑'}
                    </button>
                  </div>
                  {cnTips.length > 0 && (
                    <ul className="space-y-1.5 text-xs leading-relaxed text-[#4A3E32]">
                      {cnTips.map((tip, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B86B27]" />
                          <span>{renderRichText(tip)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {isEditingCnNote ? (
                    <textarea
                      rows={3}
                      value={cnNote}
                      onChange={(e) => setCnNote(e.target.value)}
                      placeholder="记录火候、调料替换或口味微调备注..."
                      className="w-full rounded-xl border border-[#E4DAC3] bg-white p-2.5 text-xs leading-relaxed focus:border-[#B0552E] focus:outline-none"
                    />
                  ) : cnNote ? (
                    <p className="rounded-xl bg-[#F7F1E5] px-3 py-2 text-xs leading-relaxed text-[#4A3E32]">
                      {renderRichText(cnNote)}
                    </p>
                  ) : cnTips.length === 0 ? (
                    <p className="text-xs text-[#7A6A58]">暂无要点备注，点击右上角「编辑」添加</p>
                  ) : null}
                </div>
              )}

              {/* Toast 配方要点与备注（显示原有自带提示与材料备注，默认只读，点编辑切换） */}
              {mode === 'toast' && (() => {
                const matchedToastPreset = TOAST_PRESETS.find((p) => p.name === toastName);
                const builtinItemNotes = toastItems.filter((it) => it.note && it.note.trim());
                return (
                  <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="h-3.5 w-1 rounded-full bg-[#9E6B06]" />
                        <h2 className="text-sm font-bold text-[#2E2821]">配方要点与备注</h2>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {matchedToastPreset && toastNote !== (matchedToastPreset.desc || '') && (
                          <button
                            type="button"
                            onClick={() => {
                              setToastNote(matchedToastPreset.desc || '');
                              showToast('已恢复自带配方提示');
                            }}
                            className="rounded-lg bg-[#F0E6D1] px-2 py-0.5 text-[10px] font-bold text-[#7A6A58] cursor-pointer"
                          >
                            恢复默认
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsEditingToastNote((v) => !v)}
                          className="rounded-lg bg-[#FCEFC7] px-2.5 py-0.5 text-[11px] font-bold text-[#4A3410] cursor-pointer"
                        >
                          {isEditingToastNote ? '完成' : '编辑'}
                        </button>
                      </div>
                    </div>
                    {isEditingToastNote ? (
                      <textarea
                        rows={3}
                        value={toastNote}
                        onChange={(e) => setToastNote(e.target.value)}
                        placeholder={matchedToastPreset?.desc || '记录揉面温度、发酵时间、烤温及风味要点...'}
                        className="w-full rounded-xl border border-[#E4DAC3] bg-white p-2.5 text-xs leading-relaxed focus:border-[#9E6B06] focus:outline-none"
                      />
                    ) : (
                      <p className="rounded-xl bg-[#F7F1E5] px-3 py-2 text-xs leading-relaxed text-[#4A3E32]">
                        {toastNote || matchedToastPreset?.desc || '暂无要点备注'}
                      </p>
                    )}
                    {builtinItemNotes.length > 0 && (
                      <ul className="space-y-1 border-t border-dashed border-[#E4DAC3] pt-2 text-xs leading-relaxed text-[#4A3E32]">
                        {builtinItemNotes.map((it, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#9E6B06]" />
                            <span>
                              <strong className="text-[#4A3410]">{it.name || TOAST_LIB[it.key]?.n || it.key}：</strong>
                              {it.note}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })()}

              {/* CN Steps — Vertical Timeline */}
              {mode === 'cn' && cnSteps.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-sm font-bold text-[#2E2821]">操作步骤时间轴</h2>
                    <span className="text-[10px] font-semibold tracking-wider text-[#7A6A58]">TIMELINE</span>
                  </div>
                  <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5">
                    {cnSteps.map((s, i) => {
                      const isLast = i === cnSteps.length - 1;
                      return (
                        <div key={i} className="relative flex gap-3">
                          {/* Timeline spine & node */}
                          <div className="flex flex-col items-center">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#A8452E] text-[11px] font-bold text-white shadow-xs">
                              {i + 1}
                            </span>
                            {!isLast && <span className="my-1 w-0.5 flex-1 bg-[#E4DAC3]" />}
                          </div>
                          {/* Content */}
                          <div className={`min-w-0 flex-1 ${isLast ? 'pb-0' : 'pb-4'}`}>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-[#2E2821]">{s.title}</span>
                              {s.time && (
                                <span className="rounded-full bg-[#FFE5D0] px-2 py-0.5 text-[10px] font-bold text-[#8C3D1C]">
                                  {s.time}
                                </span>
                              )}
                            </div>
                            {s.desc && (
                              <p className="mt-1 text-xs leading-relaxed text-[#4A3E32]">
                                {renderRichText(s.desc)}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ---------------- TAB: CATALOG ---------------- */}
          {tab === 'catalog' && (
            <div className="space-y-1.5">
              <div className="relative">
                <Search className="absolute left-3 top-2 h-4 w-4 text-[#7A6A58]" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder={mode === 'cn' ? '搜索中餐配方、分类或标签...' : '搜索吐司配方或工艺...'}
                  className="w-full rounded-xl border border-[#E4DAC3] bg-[#FFFCF4] py-1.5 pl-9 pr-3 text-sm focus:border-[#B0552E] focus:outline-none"
                />
              </div>

              {/* Category filter chips */}
              <div className="flex gap-1 overflow-x-auto pb-0.5">
                {(mode === 'cn'
                  ? ['全部', '自建', ...Array.from(new Set([...cnCustom, ...CN_PRESETS.map((p) => cnPresetEdits[p.id] || p)].map((p) => p.seasonName || '其他'))).filter((c) => c !== '自建')]
                  : ['全部', '自建', 'direct', 'tang', 'pool', 'biga']
                ).map((cat) => {
                  const lbl = mode === 'toast' && TOAST_KIND_LABEL[cat] ? TOAST_KIND_LABEL[cat] : cat === 'direct' ? '直接法' : cat;
                  const active = catalogFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCatalogFilter(cat)}
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-[#2C2620] text-[#F4EADA]' : 'bg-[#F0E6D1] text-[#7A6A58]'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>

              {/* Sort bar */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#7A6A58]">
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
                          ? 'bg-[#B0552E] text-white'
                          : 'bg-[#FFFCF4] text-[#7A6A58] border border-[#E4DAC3]'
                      }`}
                      title="再次点击可切换正序/倒序"
                    >
                      {sLbl}{arrow}
                    </button>
                  );
                })}
              </div>

              <div className="px-1 text-[11px] text-[#7A6A58]">
                提示：点按卡片载入配方 · 长按卡片（或点铅笔图标）编辑配方材料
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
                        accentColor="#A8452E"
                        onOpen={() => loadCnRecipe(r)}
                        onEdit={() => {
                          setCatAddKey('');
                          setEditingCatalogCn({
                            ...r,
                            items: r.items.map((it) => ({ ...it })),
                          });
                        }}
                        onDelete={
                          r.isCustom
                            ? () => {
                                setCnCustom((prev) => prev.filter((x) => x.id !== r.id));
                                showToast('已删除自建配方');
                              }
                            : undefined
                        }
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
                        accentColor="#9E6B06"
                        onOpen={() => loadToastRecipe(r)}
                        onEdit={() => {
                          setCatAddKey('');
                          setEditingCatalogToast({
                            ...r,
                            items: r.items.map((it) => ({ ...it })),
                          });
                        }}
                        onDelete={
                          r.isCustom
                            ? () => {
                                setToastCustom((prev) => prev.filter((x) => x.id !== r.id));
                                showToast('已删除自建配方');
                              }
                            : undefined
                        }
                      />
                    ))}
                </div>
              )}

              {/* Bottom Backup / Restore Card */}
              <div className="mt-2 rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="h-3.5 w-1 rounded-full bg-[#9E6B06]" />
                    <h3 className="text-xs font-bold text-[#2E2821]">数据备份与恢复</h3>
                  </div>

                </div>
                <p className="text-[11px] text-[#7A6A58]">
                  包含全部自定义配方（中餐 {cnCustom.length} / 吐司 {toastCustom.length}）、官方配方（{Object.keys(cnPresetEdits).length + Object.keys(toastPresetEdits).length}）、素材营养修改（{Object.keys(cnOverrides).length + Object.keys(toastOverrides).length}）、自定义食材（中餐 {cnLibCustom.length} / 烘焙 {toastLibCustom.length}）及临时配方（{(tempCnDraft ? 1 : 0) + (tempToastDraft ? 1 : 0)}）。官方配方随备份导出，可固化到云端版本让所有设备一致。
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleExportBackupFile}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#B0552E] py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#964623] transition-colors cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    导出备份文件
                  </button>
                  <button
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#9E6B06] py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#7A5205] transition-colors cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    导入备份文件
                  </button>
                </div>
                <div className="mt-1 rounded-xl border border-[#E4DAC3] bg-[#FBF5E9] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <CloudUpload className="h-3.5 w-3.5 text-[#9E6B06]" />
                      <span className="text-[11px] font-bold text-[#2E2821]">云端同步 · GitHub 私有仓库</span>
                    </div>
                    <span className="rounded-full bg-[#EFE3C9] px-2 py-0.5 text-[10px] font-bold text-[#7A5205]">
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
                  <p className="text-[10px] leading-relaxed text-[#7A6A58]">
                    {syncState.text
                      ? `${syncState.text}${syncState.at ? ` · ${new Date(syncState.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}` : ''}`
                      : '保存配方即自动上传到你的仓库；换个手机装 App 后填同样配置，拉取一次就能恢复。Token 只存在本机，不会写进备份文件。'}
                  </p>
                  {syncDiag && (
                    <p className="rounded-lg border border-[#E4DAC3] bg-white/70 px-2 py-1.5 text-[10px] leading-relaxed text-[#B0552E]">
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
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg border border-[#D9C9A6] bg-[#FFFCF4] py-2 text-[10px] font-bold text-[#7A5205] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                      配置
                    </button>
                    <button
                      type="button"
                      onClick={() => void runDiag(syncCfg)}
                      title="按顺序检查令牌、仓库、分支与文件，把失败原因说清楚"
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg border border-[#C9B183] bg-white py-2 text-[10px] font-bold text-[#7A5205] cursor-pointer"
                    >
                      <Search className="h-3 w-3" />
                      自检
                    </button>
                    <button
                      type="button"
                      onClick={() => void runPull(syncCfg)}
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg bg-[#9E6B06] py-2 text-[10px] font-bold text-white cursor-pointer"
                    >
                      <CloudDownload className="h-3 w-3" />
                      拉取
                    </button>
                    <button
                      type="button"
                      onClick={() => void runPush(syncCfg)}
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg bg-[#B0552E] py-2 text-[10px] font-bold text-white cursor-pointer"
                    >
                      <CloudUpload className="h-3 w-3" />
                      上传
                    </button>
                  </div>
                  {syncPanelOpen && (
                    <div className="space-y-1.5 rounded-lg border border-[#E4DAC3] bg-[#FFFCF4] p-2">
                      <p className="text-[10px] font-bold text-[#7A6A58]">仓库（owner/repo）</p>
                      <input
                        type="text"
                        value={syncDraft.repo}
                        onChange={(e) => setSyncDraft({ ...syncDraft, repo: e.target.value })}
                        placeholder="kagamiQAQ/recipe-data"
                        className="w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1.5 text-[11px] focus:border-[#B0552E] focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <p className="text-[10px] font-bold text-[#7A6A58]">文件路径</p>
                          <input
                            type="text"
                            value={syncDraft.path}
                            onChange={(e) => setSyncDraft({ ...syncDraft, path: e.target.value })}
                            placeholder="配方大师备份.json"
                            className="w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1.5 text-[11px] focus:border-[#B0552E] focus:outline-none"
                          />
                        </div>
                        <div>
                          <p className="text-[10px] font-bold text-[#7A6A58]">分支</p>
                          <input
                            type="text"
                            value={syncDraft.branch}
                            onChange={(e) => setSyncDraft({ ...syncDraft, branch: e.target.value })}
                            placeholder="main"
                            className="w-full rounded-lg border border-[#E4DAC3] bg-white px-2 py-1.5 text-[11px] focus:border-[#B0552E] focus:outline-none"
                          />
                        </div>
                      </div>
                      <p className="text-[10px] font-bold text-[#7A6A58]">Token（私有仓库需 repo 权限）</p>
                      <div className="flex items-center gap-1.5">
                        <input
                          type={showToken ? 'text' : 'password'}
                          value={syncDraft.token}
                          onChange={(e) => setSyncDraft({ ...syncDraft, token: e.target.value })}
                          placeholder="ghp_..."
                          autoComplete="off"
                          className="min-w-0 flex-1 rounded-lg border border-[#E4DAC3] bg-white px-2 py-1.5 text-[11px] focus:border-[#B0552E] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowToken((v) => !v)}
                          title={showToken ? '隐藏令牌' : '显示令牌'}
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-[#E4DAC3] bg-white px-2 py-1.5 text-[10px] font-bold text-[#7A6A58] cursor-pointer"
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
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-[#E4DAC3] bg-white px-2 py-1.5 text-[10px] font-bold text-[#7A6A58] cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          复制
                        </button>
                      </div>
                      <div className="flex items-center gap-3 pt-0.5 text-[10px] font-bold text-[#7A6A58]">
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={syncDraft.enabled}
                            onChange={(e) => setSyncDraft({ ...syncDraft, enabled: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#9E6B06]"
                          />
                          开启云端同步
                        </label>
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={syncDraft.autoPush}
                            onChange={(e) => setSyncDraft({ ...syncDraft, autoPush: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#9E6B06]"
                          />
                          保存即上传
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={applySyncDraft}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#9E6B06] py-2 text-[11px] font-bold text-white cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          保存配置
                        </button>
                        <button
                          type="button"
                          onClick={() => setSyncPanelOpen(false)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#D9C9A6] bg-[#FFFCF4] py-2 text-[11px] font-bold text-[#7A6A58] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          取消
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

          {/* ---------------- TAB: PANTRY ---------------- */}
          {tab === 'pantry' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="absolute left-3 top-2 h-4 w-4 text-[#7A6A58]" />
                <input
                  type="text"
                  value={pantrySearch}
                  onChange={(e) => setPantrySearch(e.target.value)}
                  placeholder={mode === 'cn' ? `搜索 ${totalCnCount} 种中餐食材...` : `搜索 ${totalToastCount} 种烘焙原料...`}
                  className="w-full rounded-xl border border-[#E4DAC3] bg-[#FFFCF4] py-1.5 pl-9 pr-3 text-sm focus:border-[#B0552E] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={openCreateIng}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#B0552E] bg-[#FFF3DC] py-2 text-sm font-bold text-[#B0552E] active:scale-[0.99] transition-transform cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                {mode === 'cn' ? '创建食材' : '创建原料'}
              </button>

              <div className="px-1 text-[11px] text-[#7A6A58]">
                提示：点按卡片加入配方 · 长按卡片修改碳蛋脂、添加糖、钠与默认克重（数字为 kcal · 碳/蛋/脂）
              </div>

              {(mode === 'cn' ? CN_CAT_ORDER : TOAST_CAT_ORDER)
                .map((cat) => {
                  const q = pantrySearch.trim().toLowerCase();
                  const list =
                    mode === 'cn'
                      ? Object.values(CN_LIB).filter(
                          (i) => i.cat === cat && (!q || i.n.toLowerCase().includes(q) || cat.includes(q))
                        )
                      : Object.values(TOAST_LIB).filter(
                          (i) => i.cat === cat && (!q || i.n.toLowerCase().includes(q) || cat.includes(q))
                        );
                  if (list.length === 0) return null;
                  return (
                    <div key={cat} className="space-y-1.5">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold text-[#8C3D1C]">{cat}</span>
                        <span className="text-[11px] text-[#7A6A58]">{list.length} 项</span>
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
                            isEdited={mode === 'cn' ? Boolean(cnOverrides[ing.k_id]) : Boolean(toastOverrides[ing.k_id])}
                            onAdd={() =>
                              mode === 'cn'
                                ? addCnItem(ing.k_id, normalizeStage((ing as CnIng).stage, ing as CnIng))
                                : addToastItem(ing.k_id)
                            }
                            onLongEdit={() =>
                              setEditIngTarget({
                                key: ing.k_id,
                                name: ing.n,
                                c: fmt01(ing.c),
                                p: fmt01(ing.p),
                                f: fmt01(ing.f),
                                na: mode === 'cn' ? fmtInt((ing as CnIng).na) : '0',
                                addedSugar: fmt01(getAddedSugarPer100(ing)),
                                g: fmt01(ing.g),
                                hasNa: mode === 'cn',
                              })
                            }
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {/* ---------------- TAB: KCAL ---------------- */}
          {tab === 'kcal' && (
            <div className="space-y-3">
              {/* Calories Header + Editable Cooked/Baked Weight Input */}
              <div className="rounded-2xl bg-[#2C2620] p-4 text-[#F4EADA] space-y-3">
                <div className="text-xs text-[#F4EADA]/75">
                  {mode === 'cn' ? '熟重热量与宏量营养' : '烘烤后热量与宏量营养'}
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-bold tracking-tight">{fmtInt(activeStats.per100Kcal)}</span>
                  <span className="text-sm text-[#F4EADA]/80">kcal / 100g</span>
                </div>
              </div>

              {/* 营养成分表（每 100g，样式对标营养标签，底色与页面一致） */}
              <div>
                <h2 className="px-1 pb-1.5 text-sm font-bold text-[#2E2821]">营养成分表（每 100g）</h2>
                <div
                  className="overflow-hidden rounded-xl border text-[#2E2821]"
                  style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
                >
                  <div
                    className="border-b px-3 py-1.5 text-xs font-bold"
                    style={{ borderColor: theme.border, display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8 }}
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
                      style={{ borderColor: theme.border, display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8 }}
                    >
                      <span className="font-bold">{row.label}</span>
                      <span className="text-right font-semibold">{row.val}</span>
                      <span className="whitespace-nowrap text-right">{row.nrv}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 输入熟重 / 烤重：作为宏量卡片下方的小栏目，底色与页面一致 */}
              <div
                className="rounded-2xl border p-3"
                style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
              >
                <div className="flex items-center gap-2 rounded-xl p-2.5" style={{ backgroundColor: theme.softBg }}>
                  <div className="flex-1">
                    <div className="text-[11px] font-medium text-[#6B5B49]">
                      {mode === 'cn' ? '输入熟重 (g)' : '输入烤重 (g)'}
                    </div>
                    <div className="text-[10px] text-[#7A6A58]">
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
                    className="w-28 rounded-lg border border-[#E4DAC3] bg-white px-3 py-1.5 text-right text-base font-bold text-[#2E2821] focus:border-[#B0552E] focus:outline-none"
                  />
                </div>
              </div>

              {/* RESTORED: 深度测算仪表盘 (咸度与钠 / 含糖量 / 供能结构 / 合理区间) */}
              {mode === 'cn' && (() => {
                const saltLevel = cnStats.saltPctOnMain < 0.6 ? '偏淡' : cnStats.saltPctOnMain <= 1.5 ? '适口' : '偏咸';
                const naLevel = cnStats.sodiumPer100Cooked < 300 ? '偏低' : cnStats.sodiumPer100Cooked <= 600 ? '适中' : '偏高';
                const sugarLevel = cnStats.sugarG <= 0.1 ? '无糖' : cnStats.sugarPctOnMain <= 1.5 ? '微甜提鲜' : cnStats.sugarPctOnMain <= 4 ? '适中甜口' : '偏甜';

                const ranges = [
                  { name: '脂肪供能比', val: cnStats.fatPct, min: 15, max: 30, scaleMax: 60, unit: '%', color: '#A8452E' },
                  { name: '蛋白供能比', val: cnStats.protPct, min: 25, max: 55, scaleMax: 80, unit: '%', color: '#3F6E82' },
                  { name: '碳水供能比', val: cnStats.carbPct, min: 15, max: 50, scaleMax: 80, unit: '%', color: '#D97706' },
                  { name: '咸度 (盐/主料)', val: cnStats.saltPctOnMain, min: 0.8, max: 1.5, scaleMax: 3.0, unit: '%', color: '#8C3D1C' },
                ];

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between px-1 pt-1">
                      <h2 className="text-sm font-bold text-[#2E2821]">深度测算仪表盘</h2>
                      <span className="text-[10px] font-semibold tracking-wider text-[#7A6A58]">LIVE DASHBOARD</span>
                    </div>

                    {/* ① 咸度与钠 */}
                    <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#2E2821]">咸度与钠</span>
                        <span className="text-[11px] font-bold text-[#8C3D1C]">
                          盐当量/主料 {fmt01(cnStats.saltPctOnMain)}% · {saltLevel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7A6A58]">
                        总盐当量 <b className="text-[#2E2821]">{fmt01(cnStats.saltEqG)}g</b>（含食盐 {fmt01(cnStats.saltG)}g）· 盐当量/生料 <b className="text-[#2E2821]">{fmt01(cnStats.saltPctOnRaw)}%</b> · 熟重钠 <b className="text-[#2E2821]">{fmtInt(cnStats.sodiumPer100Cooked)}mg/100g</b>（{naLevel}）
                      </p>
                      <p className="text-[10px] text-[#7A6A58]/80">
                        口径：含生抽、蚝油、鸡精、味精等全部调味钠 ÷ 393.4 折算（不含小苏打钠）
                      </p>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#F0E6D1]">
                        <div
                          className="absolute top-0 bottom-0 bg-[#6C7D47]/30"
                          style={{ left: `${(0.8 / 3.0) * 100}%`, width: `${((1.5 - 0.8) / 3.0) * 100}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-1.5 rounded-full bg-[#A8452E] -translate-x-1/2"
                          style={{ left: `${Math.min(98, Math.max(2, (cnStats.saltPctOnMain / 3.0) * 100))}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[9px] text-[#7A6A58]">
                        <span>0%</span><span>参考区间 0.8%–1.5%</span><span>3%+</span>
                      </div>
                    </div>

                    {/* ② 含糖量 */}
                    <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#2E2821]">含糖量</span>
                        <span className="text-[11px] font-bold text-[#B86B27]">
                          糖/主料 {fmt01(cnStats.sugarPctOnMain)}% · {sugarLevel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7A6A58]">
                        添加糖合计 <b className="text-[#2E2821]">{fmt01(cnStats.sugarG)}g</b> · 糖/生料总重 <b className="text-[#2E2821]">{fmt01(cnStats.sugarPctOnRaw)}%</b> · 熟重含糖 <b className="text-[#2E2821]">{fmt01(cnStats.sugarPer100Cooked)}g/100g</b>
                      </p>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#F0E6D1]">
                        <div
                          className="absolute top-0 bottom-0 rounded-full bg-[#D97706]"
                          style={{ width: `${Math.min(100, (cnStats.sugarPctOnMain / 6.0) * 100)}%` }}
                        />
                      </div>
                    </div>

                    {/* ③ 成分占比 vs 合理区间 */}
                    <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#2E2821]">成分占比 vs 合理区间</span>
                        <span className="text-[10px] text-[#7A6A58]">阴影为推荐区间</span>
                      </div>
                      <div className="space-y-2">
                        {ranges.map((item) => {
                          const status = item.val < item.min ? '偏低' : item.val > item.max ? '偏高' : '合理';
                          const statusColor = status === '合理' ? '#6C7D47' : status === '偏高' ? '#A83A24' : '#B86B27';
                          return (
                            <div key={item.name} className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-[#2E2821]">{item.name}</span>
                                <span className="tabular-nums">
                                  <b style={{ color: item.color }}>{fmt01(item.val)}{item.unit}</b>
                                  <span className="ml-1.5 text-[10px] text-[#7A6A58]">
                                    ({item.min}–{item.max}{item.unit})
                                  </span>
                                  <span
                                    className="ml-1.5 rounded px-1 py-0.5 text-[9px] font-bold text-white"
                                    style={{ backgroundColor: statusColor }}
                                  >
                                    {status}
                                  </span>
                                </span>
                              </div>
                              <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#F0E6D1]">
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

              {/* TOAST: 深度测算仪表盘 (咸度 / 含糖量 / 含水率与出成 / 合理区间) */}
              {mode === 'toast' && (() => {
                const saltLevel = toastStats.saltPctOnFlour < 1.5 ? '偏淡' : toastStats.saltPctOnFlour <= 2.2 ? '适口' : '偏咸';
                const sugarLevel = toastStats.sugarG <= 0.1 ? '无糖' : toastStats.sugarPctOnFlour <= 8 ? '低糖' : toastStats.sugarPctOnFlour <= 15 ? '常规甜度' : '偏甜';
                const hydroLevel = toastStats.hydrationPct < 60 ? '偏干筋强' : toastStats.hydrationPct <= 75 ? '适中柔软' : '高含水湿润';

                const ranges = [
                  { name: '脂肪供能比', val: toastStats.fatPct, min: 10, max: 30, scaleMax: 50, unit: '%', color: '#A8452E' },
                  { name: '蛋白供能比', val: toastStats.protPct, min: 10, max: 20, scaleMax: 40, unit: '%', color: '#3F6E82' },
                  { name: '碳水供能比', val: toastStats.carbPct, min: 50, max: 75, scaleMax: 90, unit: '%', color: '#D97706' },
                  { name: '盐比例 (盐/粉)', val: toastStats.saltPctOnFlour, min: 1.5, max: 2.2, scaleMax: 4.0, unit: '%', color: '#8C3D1C' },
                  { name: '含水率 (水/粉)', val: toastStats.hydrationPct, min: 60, max: 75, scaleMax: 100, unit: '%', color: '#3F6E82' },
                ];

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between px-1 pt-1">
                      <h2 className="text-sm font-bold text-[#2E2821]">深度测算仪表盘</h2>
                      <span className="text-[10px] font-semibold tracking-wider text-[#7A6A58]">LIVE DASHBOARD</span>
                    </div>

                    {/* ① 咸度（盐/总粉） */}
                    <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#2E2821]">咸度（盐/总粉）</span>
                        <span className="text-[11px] font-bold text-[#8C3D1C]">
                          盐比例 {fmt01(toastStats.saltPctOnFlour)}% · {saltLevel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7A6A58]">
                        食盐 <b className="text-[#2E2821]">{fmt01(toastStats.saltG)}g</b> ÷ 总粉 <b className="text-[#2E2821]">{fmtInt(toastStats.flourG)}g</b> · 油脂比例 <b className="text-[#2E2821]">{fmt01(toastStats.fatPctOnFlour)}%</b>
                      </p>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#F0E6D1]">
                        <div
                          className="absolute top-0 bottom-0 bg-[#6C7D47]/30"
                          style={{ left: `${(1.5 / 4.0) * 100}%`, width: `${((2.2 - 1.5) / 4.0) * 100}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-1.5 rounded-full bg-[#A8452E] -translate-x-1/2"
                          style={{ left: `${Math.min(98, Math.max(2, (toastStats.saltPctOnFlour / 4.0) * 100))}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[9px] text-[#7A6A58]">
                        <span>0%</span><span>参考区间 1.5%–2.2%</span><span>4%+</span>
                      </div>
                    </div>

                    {/* ② 含糖量（糖/总粉） */}
                    <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#2E2821]">含糖量（糖/总粉）</span>
                        <span className="text-[11px] font-bold text-[#B86B27]">
                          糖比例 {fmt01(toastStats.sugarPctOnFlour)}% · {sugarLevel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7A6A58]">
                        甜味剂合计 <b className="text-[#2E2821]">{fmt01(toastStats.sugarG)}g</b> · 烤重含糖 <b className="text-[#2E2821]">{fmt01(toastStats.sugarPer100Baked)}g/100g</b>
                      </p>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#F0E6D1]">
                        <div
                          className="absolute top-0 bottom-0 rounded-full bg-[#D97706]"
                          style={{ width: `${Math.min(100, (toastStats.sugarPctOnFlour / 25.0) * 100)}%` }}
                        />
                      </div>
                    </div>

                    {/* ③ 含水率与出成 */}
                    <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#2E2821]">含水率与出成</span>
                        <span className="text-[11px] font-bold text-[#3F6E82]">
                          含水率 {fmt01(toastStats.hydrationPct)}% · {hydroLevel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7A6A58]">
                        水当量 <b className="text-[#2E2821]">{fmt01(toastStats.waterEq)}g</b> ÷ 总粉 <b className="text-[#2E2821]">{fmtInt(toastStats.flourG)}g</b> · 烤重 <b className="text-[#2E2821]">{fmtInt(toastStats.bakedW)}g</b>（出成率 <b className="text-[#2E2821]">{fmt01(toastStats.bakedYieldPct)}%</b>）
                      </p>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#F0E6D1]">
                        <div
                          className="absolute top-0 bottom-0 bg-[#3F6E82]/25"
                          style={{ left: `${(60 / 100) * 100}%`, width: `${((75 - 60) / 100) * 100}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-1.5 rounded-full bg-[#3F6E82] -translate-x-1/2"
                          style={{ left: `${Math.min(98, Math.max(2, toastStats.hydrationPct))}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[9px] text-[#7A6A58]">
                        <span>0%</span><span>参考区间 60%–75%</span><span>100%</span>
                      </div>
                    </div>

                    {/* ④ 成分占比 vs 合理区间 */}
                    <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-3.5 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#2E2821]">成分占比 vs 合理区间</span>
                        <span className="text-[10px] text-[#7A6A58]">阴影为烘焙参考区间</span>
                      </div>
                      <div className="space-y-2">
                        {ranges.map((item) => {
                          const status = item.val < item.min ? '偏低' : item.val > item.max ? '偏高' : '合理';
                          const statusColor = status === '合理' ? '#6C7D47' : status === '偏高' ? '#A83A24' : '#B86B27';
                          return (
                            <div key={item.name} className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-[#2E2821]">{item.name}</span>
                                <span className="tabular-nums">
                                  <b style={{ color: item.color }}>{fmt01(item.val)}{item.unit}</b>
                                  <span className="ml-1.5 text-[10px] text-[#7A6A58]">
                                    ({item.min}–{item.max}{item.unit})
                                  </span>
                                  <span
                                    className="ml-1.5 rounded px-1 py-0.5 text-[9px] font-bold text-white"
                                    style={{ backgroundColor: statusColor }}
                                  >
                                    {status}
                                  </span>
                                </span>
                              </div>
                              <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#F0E6D1]">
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

              {/* Macro Energy Pie Chart */}
              <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-4">
                <h2 className="text-sm font-bold text-[#2E2821]">供能结构（三大营养素供能比）</h2>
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
                <div className="rounded-2xl border border-[#E4DAC3] bg-[#FFFCF4] p-4">
                  <h2 className="mb-2 text-sm font-bold text-[#2E2821]">主要热量来源 (kcal)</h2>
                  <div className="relative h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={topContrib} layout="vertical" margin={{ left: 10, right: 16 }}>
                        <XAxis type="number" fontSize={11} />
                        <YAxis type="category" dataKey="name" width={68} fontSize={11} />
                        <Tooltip formatter={(val: number) => `${val} kcal`} />
                        <Bar dataKey="kcal" fill="#B0552E" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}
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
                { id: 'pantry', label: '素材库', icon: Package },
                { id: 'kcal', label: '热量', icon: Flame },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              const isRecipeBtn = id === 'recipe';
              const isLocked = mode === 'cn' ? cnRatioLock : toastRatioLock;
              return (
                <button
                  key={id}
                  type="button"
                  onPointerDown={
                    isRecipeBtn
                      ? () => {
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
                      : undefined
                  }
                  onPointerUp={
                    isRecipeBtn
                      ? () => {
                          if (recipeTabTimerRef.current !== null) {
                            window.clearTimeout(recipeTabTimerRef.current);
                            recipeTabTimerRef.current = null;
                          }
                        }
                      : undefined
                  }
                  onPointerLeave={
                    isRecipeBtn
                      ? () => {
                          if (recipeTabTimerRef.current !== null) {
                            window.clearTimeout(recipeTabTimerRef.current);
                            recipeTabTimerRef.current = null;
                          }
                        }
                      : undefined
                  }
                  onClick={() => {
                    if (isRecipeBtn && recipeTabLongFiredRef.current) {
                      recipeTabLongFiredRef.current = false;
                      return;
                    }
                    setTab(id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
                  className="relative flex flex-col items-center justify-center gap-1 py-1.5 select-none cursor-pointer"
                  title={isRecipeBtn ? '点按回到配方 · 长按切换比例锁' : label}
                >
                  {isRecipeBtn && (
                    <span
                      style={{
                        backgroundColor: '#A8452E',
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
                      active ? 'bg-[#FFE5D0] text-[#8C3D1C]' : 'text-[#7A6A58]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span
                    className={`text-[11px] leading-none ${
                      active ? 'font-bold text-[#8C3D1C]' : 'font-semibold text-[#7A6A58]'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                const next = mode === 'cn' ? 'toast' : 'cn';
                setMode(next);
                setCatalogFilter('全部');
                setCatalogSearch('');
                setPantrySearch('');
                window.scrollTo({ top: 0, behavior: 'smooth' });
                showToast(next === 'toast' ? '已切换到烘焙室' : '已切换到中餐配方');
              }}
              className="flex flex-col items-center justify-center gap-1 py-1.5 cursor-pointer"
            >
              <span className="rounded-xl px-3.5 py-0.5 text-[#7A6A58] transition-colors">
                {mode === 'cn' ? <Croissant className="h-5 w-5" /> : <Soup className="h-5 w-5" />}
              </span>
              <span className="text-[11px] font-semibold leading-none text-[#7A6A58]">
                {mode === 'cn' ? '烘焙' : '中餐'}
              </span>
            </button>
          </div>
        </nav>

        {/* ---------------- FLOATING SLIDE HUD ---------------- */}
        {hud && hud.visible && (
          <div
            style={{ left: `${hud.x}px`, top: `${hud.y}px` }}
            className="pointer-events-none fixed z-50 -translate-x-1/2 rounded-xl bg-[#2C2620] px-4 py-2 text-center text-[#F4EADA] shadow-xl"
          >
            <div className="text-[10px] text-[#F4EADA]/70">{hud.label}</div>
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

        {/* ---------------- TOAST SNACKBAR ---------------- */}
        {toastMsg && (
          <div className="pointer-events-none fixed bottom-32 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#2C2620] px-4 py-2 text-xs font-semibold text-[#F4EADA] shadow-lg">
            {toastMsg}
          </div>
        )}

        {/* ---------------- MODAL: CN MOVE STAGE SWITCHER ---------------- */}
        {moveStageTarget && (
          <div
            onClick={(e) => { if (e.target === e.currentTarget) setMoveStageTarget(null); }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
          >
            <div className="w-full max-w-xs rounded-2xl bg-[#FFFDFA] p-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#2E2821]">
                  移动「{moveStageTarget.name}」到
                </h3>
                <button
                  type="button"
                  onClick={() => setMoveStageTarget(null)}
                  className="rounded-lg p-1 text-[#7A6A58] hover:bg-[#F3EFE8] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {CN_STAGES.map((sg) => {
                  const isCurrent = moveStageTarget.stage === sg;
                  const c = STAGE_COLOR[sg] || '#B0552E';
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
                              (it, i) => i !== targetIdx && it.key === moving.key && it.stage === sg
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
                      className="rounded-xl border py-2.5 text-xs font-bold active:scale-95 transition-transform cursor-pointer"
                    >
                      {sg}{isCurrent ? ' ✓' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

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
                  <h3 className="text-base font-bold text-[#2E2821]">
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
                  className="rounded-lg p-1 text-[#7A6A58] hover:bg-[#F0E6D1] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <input
                type="text"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="全局搜索全部材料名或分类..."
                className="mb-2 w-full shrink-0 rounded-xl border border-[#E4DAC3] bg-white px-3 py-2 text-sm focus:border-[#B0552E] focus:outline-none"
              />
              {!pickerQuery.trim() && (
                <div className="mb-2 flex shrink-0 items-center gap-1.5 overflow-x-auto pb-1.5">
                  <button
                    type="button"
                    onClick={() => setPickerCat(null)}
                    className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold leading-none cursor-pointer ${
                      pickerCat === null ? 'bg-[#B0552E] text-white' : 'bg-[#F0E6D1] text-[#7A6A58]'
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
                        pickerCat === cat ? 'bg-[#B0552E] text-white' : 'bg-[#F0E6D1] text-[#7A6A58]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
                {pickerList.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#7A6A58]">未找到匹配的材料</div>
                ) : pickerList.map((ing) => {
                  const existingG =
                    pickerStage === 'toast'
                      ? toastItems.filter((it) => it.key === ing.k_id).reduce((s, it) => s + it.g, 0)
                      : cnItems
                          .filter((it) => it.key === ing.k_id && it.stage === pickerStage)
                          .reduce((s, it) => s + it.g, 0);
                  return (
                    <button
                      key={ing.k_id}
                      type="button"
                      onClick={() => {
                        if (pickerStage === 'toast') {
                          addToastItem(ing.k_id);
                        } else {
                          addCnItem(ing.k_id, pickerStage);
                        }
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left hover:bg-[#FFF3DC] active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#2E2821]">{ing.n}</span>
                          <span className="rounded bg-[#F0E6D1] px-1.5 py-0.5 text-[10px] font-bold text-[#6B5B49]">
                            +{fmt01(ing.g)}g
                          </span>
                          {existingG > 0 && (
                            <span
                              style={{ backgroundColor: theme.accent }}
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                            >
                              已加 {fmt01(existingG)}g
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7A6A58]">
                          {ing.cat} · {fmtInt(ingKcalPer100(ing))} kcal/100g
                        </div>
                      </div>
                      <Plus className="h-4 w-4 shrink-0" style={{ color: theme.accent }} />
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 shrink-0 border-t border-[#E7E0D5] pt-2.5">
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

        {/* ---------------- MODAL: CREATE CUSTOM INGREDIENT ---------------- */}
        {createIngTarget && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setCreateIngTarget(null); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="max-h-[88vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-[#FFFCF4] p-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#2E2821]">{mode === 'cn' ? '创建食材' : '创建原料'}</h3>
                <button type="button" onClick={() => setCreateIngTarget(null)} className="cursor-pointer">
                  <X className="h-4 w-4 text-[#7A6A58]" />
                </button>
              </div>
              <p className="text-[11px] text-[#7A6A58]">录入每 100g 营养，保存后即可在素材库点按加入配方</p>

              <label className="block">
                <span className="text-[11px] font-semibold text-[#6B5B49]">名称</span>
                <input
                  type="text"
                  value={createIngTarget.n}
                  onChange={(e) => setCreateIngTarget({ ...createIngTarget, n: e.target.value })}
                  placeholder={mode === 'cn' ? '如：自制鸡胸肉肠' : '如：椰子花糖'}
                  className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-[#6B5B49]">分类</span>
                <select
                  value={createIngTarget.cat}
                  onChange={(e) => setCreateIngTarget({ ...createIngTarget, cat: e.target.value })}
                  className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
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
                  <span className="text-[11px] font-semibold text-[#D97706]">碳水 (g/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.c}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, c: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#3F6E82]">蛋白质 (g/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.p}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, p: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#A8452E]">脂肪 (g/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.f}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, f: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                {mode === 'cn' && (
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[#7A6A58]">钠 (mg/100g)</span>
                    <input
                      type="number"
                      value={createIngTarget.na}
                      onChange={(e) => setCreateIngTarget({ ...createIngTarget, na: e.target.value })}
                      className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                    />
                  </label>
                )}
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#B86B27]">添加糖 (g/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.addedSugar}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, addedSugar: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#7A6A58]">含水率 (%/100g)</span>
                  <input
                    type="number"
                    value={createIngTarget.w}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, w: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#6B5B49]">默认添加克重 (g)</span>
                  <input
                    type="number"
                    value={createIngTarget.g}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, g: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
              </div>

              <div className="rounded-lg bg-[#F0E6D1] px-2.5 py-1.5 text-[11px] font-semibold text-[#7A6A58]">
                按 4/9/4 估算：约 {fmtInt(createIngKcal)} kcal / 100g
              </div>

              {mode === 'cn' && (
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#6B5B49]">默认阶段</span>
                  <select
                    value={createIngTarget.stage}
                    onChange={(e) => setCreateIngTarget({ ...createIngTarget, stage: e.target.value as CnStage })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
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
                <span className="text-[11px] font-semibold text-[#6B5B49]">属性标记</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {mode === 'cn' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, liq: !createIngTarget.liq })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.liq ? 'border-[#B0552E] bg-[#B0552E] text-white' : 'border-[#E4DAC3] bg-[#F0E6D1] text-[#7A6A58]'}`}
                      >
                        液体（计入含水量）
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, salt: !createIngTarget.salt })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.salt ? 'border-[#B0552E] bg-[#B0552E] text-white' : 'border-[#E4DAC3] bg-[#F0E6D1] text-[#7A6A58]'}`}
                      >
                        含盐调味料
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, sugar: !createIngTarget.sugar })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.sugar ? 'border-[#B0552E] bg-[#B0552E] text-white' : 'border-[#E4DAC3] bg-[#F0E6D1] text-[#7A6A58]'}`}
                      >
                        含糖材料
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, flour: !createIngTarget.flour })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.flour ? 'border-[#B0552E] bg-[#B0552E] text-white' : 'border-[#E4DAC3] bg-[#F0E6D1] text-[#7A6A58]'}`}
                      >
                        面粉
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, liq: !createIngTarget.liq })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.liq ? 'border-[#B0552E] bg-[#B0552E] text-white' : 'border-[#E4DAC3] bg-[#F0E6D1] text-[#7A6A58]'}`}
                      >
                        液体
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, sugar: !createIngTarget.sugar })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.sugar ? 'border-[#B0552E] bg-[#B0552E] text-white' : 'border-[#E4DAC3] bg-[#F0E6D1] text-[#7A6A58]'}`}
                      >
                        糖
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, fat: !createIngTarget.fat })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.fat ? 'border-[#B0552E] bg-[#B0552E] text-white' : 'border-[#E4DAC3] bg-[#F0E6D1] text-[#7A6A58]'}`}
                      >
                        脂肪
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, salt: !createIngTarget.salt })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.salt ? 'border-[#B0552E] bg-[#B0552E] text-white' : 'border-[#E4DAC3] bg-[#F0E6D1] text-[#7A6A58]'}`}
                      >
                        盐
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateIngTarget({ ...createIngTarget, yeast: !createIngTarget.yeast })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${createIngTarget.yeast ? 'border-[#B0552E] bg-[#B0552E] text-white' : 'border-[#E4DAC3] bg-[#F0E6D1] text-[#7A6A58]'}`}
                      >
                        酵母
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreateIngTarget(null)}
                  className="rounded-lg bg-[#F0E6D1] px-3 py-1.5 text-xs font-semibold text-[#7A6A58] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={saveCreateIng}
                  className="rounded-lg bg-[#B0552E] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  保存并入库
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- MODAL: EDIT PANTRY NUTRITION (C/P/F/Na/Default g) ---------------- */}
        {editIngTarget && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setEditIngTarget(null); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#FFFCF4] p-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#2E2821]">修改「{editIngTarget.name}」参数</h3>
                <button type="button" onClick={() => setEditIngTarget(null)} className="cursor-pointer">
                  <X className="h-4 w-4 text-[#7A6A58]" />
                </button>
              </div>
              <p className="text-[11px] text-[#7A6A58]">每 100g 营养含量（保存后实时联动所有配方热量计算）</p>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#D97706]">碳水 (g/100g)</span>
                  <input
                    type="number"
                    value={editIngTarget.c}
                    onChange={(e) => setEditIngTarget({ ...editIngTarget, c: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#3F6E82]">蛋白质 (g/100g)</span>
                  <input
                    type="number"
                    value={editIngTarget.p}
                    onChange={(e) => setEditIngTarget({ ...editIngTarget, p: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#A8452E]">脂肪 (g/100g)</span>
                  <input
                    type="number"
                    value={editIngTarget.f}
                    onChange={(e) => setEditIngTarget({ ...editIngTarget, f: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                {editIngTarget.hasNa && (
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[#7A6A58]">钠 (mg/100g)</span>
                    <input
                      type="number"
                      value={editIngTarget.na}
                      onChange={(e) => setEditIngTarget({ ...editIngTarget, na: e.target.value })}
                      className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                    />
                  </label>
                )}
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#B86B27]">添加糖 (g/100g)</span>
                  <input
                    type="number"
                    value={editIngTarget.addedSugar}
                    onChange={(e) => setEditIngTarget({ ...editIngTarget, addedSugar: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-[#6B5B49]">默认添加克重 (g)</span>
                  <input
                    type="number"
                    value={editIngTarget.g}
                    onChange={(e) => setEditIngTarget({ ...editIngTarget, g: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-sm font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between pt-1">
                {editIngTarget.key.startsWith('cn_lib_custom_') || editIngTarget.key.startsWith('toast_lib_custom_') ? (
                  <button
                    type="button"
                    onClick={() => deleteCustomIng(editIngTarget.key, editIngTarget.name)}
                    className="text-xs font-semibold text-[#A83A24] cursor-pointer"
                  >
                    删除该食材
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resetIngOverride}
                    className="text-xs font-semibold text-[#7A6A58] hover:text-[#A83A24] cursor-pointer"
                  >
                    恢复默认
                  </button>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditIngTarget(null)}
                    className="rounded-lg bg-[#F0E6D1] px-3 py-1.5 text-xs font-semibold text-[#7A6A58] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={saveIngEdit}
                    className="rounded-lg bg-[#B0552E] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    保存修改
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- MODAL: DIRECT GRAMS EDIT ---------------- */}
        {editGramsTarget && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setEditGramsTarget(null); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#FFFCF4] p-4 shadow-xl space-y-3">
              <h3 className="text-sm font-bold text-[#2E2821]">修改「{editGramsTarget.label}」克重</h3>
              <input
                type="number"
                autoFocus
                value={editGramsTarget.value}
                onChange={(e) => setEditGramsTarget({ ...editGramsTarget, value: e.target.value })}
                className="w-full rounded-xl border border-[#E4DAC3] bg-white px-3 py-2 text-base font-bold focus:border-[#B0552E] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditGramsTarget(null)}
                  className="rounded-lg bg-[#F0E6D1] px-3 py-1.5 text-xs font-semibold text-[#7A6A58] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const num = parseFloat(editGramsTarget.value);
                    if (Number.isFinite(num) && num > 0) {
                      if (editGramsTarget.onApply) {
                        editGramsTarget.onApply(num);
                      } else if (mode === 'cn') { pushCnUndo(`修改${editGramsTarget.label}`); updateCnGrams(editGramsTarget.idx, num); }
                      else { pushToastUndo(`修改${editGramsTarget.label}`); updateToastGrams(editGramsTarget.idx, num); }
                    }
                    setEditGramsTarget(null);
                  }}
                  className="rounded-lg bg-[#B0552E] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  确定
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- MODAL: SWAP INGREDIENT ---------------- */}
        {swapIdx !== null && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setSwapIdx(null); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="flex max-h-[80vh] w-full max-w-sm flex-col rounded-2xl bg-[#FFFCF4] p-4 shadow-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#2E2821]">
                  替换「{mode === 'cn' ? CN_LIB[cnItems[swapIdx]?.key]?.n : toastItems[swapIdx]?.name}」
                </h3>
                <button type="button" onClick={() => setSwapIdx(null)} className="cursor-pointer">
                  <X className="h-4 w-4 text-[#7A6A58]" />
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
                      swapMode === m ? 'bg-[#9E6B06] text-white' : 'bg-[#F0E6D1] text-[#7A6A58]'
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
                          className="w-full rounded-xl border border-[#E4DAC3]/70 bg-white px-3 py-2 text-left hover:border-[#9E6B06] hover:bg-[#FFF3DC] transition-colors cursor-pointer space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-[#2E2821]">{ing.n}</span>
                            <span className="rounded-md bg-[#F0E6D1] px-2 py-0.5 text-xs font-bold text-[#8C3D1C]">
                              {fmt01(safeG)}g
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px]">
                            <span className="text-[#7A6A58]">{ing.cat}</span>
                            {diffs.length === 0 ? (
                              <span className="text-[#9E6B06] font-medium">与原配方基本一致</span>
                            ) : (
                              diffs.map((d) => (
                                <span
                                  key={d.lbl}
                                  className={`font-semibold ${
                                    d.num > 0 ? 'text-[#B0552E]' : 'text-[#9E6B06]'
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

        {/* ---------------- MODAL: SAVE TO CATALOG ---------------- */}
        {showSaveModal && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setShowSaveModal(false); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#FFFCF4] p-4 shadow-xl space-y-3">
              <h3 className="text-sm font-bold text-[#2E2821]">存为新配方进目录</h3>
              <input
                type="text"
                autoFocus
                value={saveNameInput}
                onChange={(e) => setSaveNameInput(e.target.value)}
                placeholder="输入配方名称"
                className="w-full rounded-xl border border-[#E4DAC3] bg-white px-3 py-2 text-sm focus:border-[#B0552E] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSaveModal(false)}
                  className="rounded-lg bg-[#F0E6D1] px-3 py-1.5 text-xs font-semibold text-[#7A6A58] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={confirmSaveRecipe}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#B0552E] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  保存
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- MODAL: COVER OLD RECIPE (SAME NAME ONLY) ---------------- */}
        {showCoverModal && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setShowCoverModal(false); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#FFFCF4] p-4 shadow-xl space-y-3">
              <h3 className="text-sm font-bold text-[#2E2821]">目录里已有同名配方</h3>
              <p className="text-[11px] leading-relaxed text-[#7A6A58]">
                当前配方名「<span className="font-bold text-[#B0552E]">{mode === 'cn' ? cnName : toastName}</span>」和目录里的配方重名。要覆盖它，还是改个名字另存一份？
              </p>
              {coverRenameOpen ? (
                <>
                  <input
                    type="text"
                    value={coverRenameInput}
                    onChange={(e) => setCoverRenameInput(e.target.value)}
                    placeholder="新名字"
                    className="w-full rounded-xl border border-[#E4DAC3] bg-white px-3 py-2 text-sm focus:border-[#B0552E] focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCoverRenameOpen(false)}
                      className="rounded-lg bg-[#F0E6D1] px-3 py-1.5 text-xs font-semibold text-[#7A6A58] cursor-pointer"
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
                      className="rounded-lg bg-[#9E6B06] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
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
                      className="w-full rounded-xl bg-[#B0552E] py-2.5 text-xs font-bold text-white cursor-pointer"
                    >
                      覆盖这条同名配方
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoverRenameOpen(true)}
                      className="w-full rounded-xl border border-[#D9C9A6] bg-[#FFFCF4] py-2.5 text-xs font-bold text-[#7A5205] cursor-pointer"
                    >
                      改个名字，另存为新配方
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCoverModal(false)}
                      className="w-full rounded-xl bg-[#F0E6D1] py-2 text-xs font-semibold text-[#7A6A58] cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ---------------- MODAL: RESET CONFIRM ---------------- */}
        {showResetConfirm && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setShowResetConfirm(false); }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-xs rounded-2xl bg-[#FFFCF4] p-4 shadow-xl space-y-3">
              <h3 className="text-sm font-bold text-[#2E2821]">重置为空白配方？</h3>
              <p className="text-xs text-[#7A6A58]">当前未保存的修改将被清空，目录中的已存配方不受影响。</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(false)}
                  className="rounded-lg bg-[#F0E6D1] px-3 py-1.5 text-xs font-semibold text-[#7A6A58] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={confirmResetBlank}
                  className="rounded-lg bg-[#A83A24] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  确认重置
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- MODAL: EDIT CN CATALOG RECIPE ---------------- */}
        {editingCatalogCn && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setEditingCatalogCn(null); }} className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4">
            <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-3xl bg-[#FFFCF4] p-4 shadow-xl sm:rounded-3xl space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#2E2821]">编辑中餐配方材料</h3>
                <button type="button" onClick={() => setEditingCatalogCn(null)} className="cursor-pointer">
                  <X className="h-5 w-5 text-[#7A6A58]" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] font-semibold text-[#7A6A58]">菜名</span>
                  <input
                    type="text"
                    value={editingCatalogCn.name}
                    onChange={(e) => setEditingCatalogCn({ ...editingCatalogCn, name: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-xs font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-semibold text-[#7A6A58]">分类</span>
                  <input
                    type="text"
                    value={editingCatalogCn.seasonName}
                    onChange={(e) => setEditingCatalogCn({ ...editingCatalogCn, seasonName: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-xs font-bold focus:border-[#B0552E] focus:outline-none"
                  />
                </label>
              </div>
              <div className="flex gap-1.5">
                <select
                  value={catAddKey}
                  onChange={(e) => setCatAddKey(e.target.value)}
                  className="flex-1 rounded-lg border border-[#E4DAC3] bg-white px-2 py-1.5 text-xs"
                >
                  <option value="">＋ 选择材料添加到此配方...</option>
                  {Object.values(CN_LIB).map((ing) => (
                    <option key={ing.k_id} value={ing.k_id}>{ing.n}（{ing.cat} · {fmt01(ing.g)}g）</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!catAddKey || !CN_LIB[catAddKey]) return;
                    const ing = CN_LIB[catAddKey];
                    setEditingCatalogCn({
                      ...editingCatalogCn,
                      items: [...editingCatalogCn.items, { key: catAddKey, g: ing.g || 10, stage: normalizeStage(ing.stage, ing) }],
                    });
                    setCatAddKey('');
                  }}
                  className="rounded-lg bg-[#9E6B06] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  添加
                </button>
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
                {editingCatalogCn.items.map((it, idx) => {
                  const ing = CN_LIB[it.key];
                  return (
                    <div key={`${it.key}_${idx}`} className="flex items-center gap-2 rounded-xl border border-[#E4DAC3] bg-white px-2.5 py-1.5">
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[#2E2821]">{ing?.n || it.key}</span>
                      <select
                        value={normalizeStage(it.stage, ing)}
                        onChange={(e) => {
                          const next = [...editingCatalogCn.items];
                          next[idx] = { ...it, stage: e.target.value };
                          setEditingCatalogCn({ ...editingCatalogCn, items: next });
                        }}
                        className="rounded border border-[#E4DAC3] bg-[#F7F1E5] px-1.5 py-0.5 text-[10px] font-bold"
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
                        className="w-16 rounded border border-[#E4DAC3] px-1.5 py-0.5 text-right text-xs font-bold"
                      />
                      <span className="text-[10px] text-[#7A6A58]">g</span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingCatalogCn({
                            ...editingCatalogCn,
                            items: editingCatalogCn.items.filter((_, i) => i !== idx),
                          })
                        }
                        className="rounded p-1 text-[#7A6A58] hover:text-[#A83A24] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingCatalogCn(null)}
                    className="rounded-lg bg-[#F0E6D1] px-3 py-1.5 text-xs font-semibold text-[#7A6A58] cursor-pointer"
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
                    }}
                    className="rounded-lg bg-[#B0552E] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    保存
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- MODAL: EDIT TOAST CATALOG RECIPE ---------------- */}
        {editingCatalogToast && (
          <div onClick={(e) => { if (e.target === e.currentTarget) setEditingCatalogToast(null); }} className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4">
            <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-3xl bg-[#FFFCF4] p-4 shadow-xl sm:rounded-3xl space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#2E2821]">编辑吐司配方材料</h3>
                <button type="button" onClick={() => setEditingCatalogToast(null)} className="cursor-pointer">
                  <X className="h-5 w-5 text-[#7A6A58]" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] font-semibold text-[#7A6A58]">名称</span>
                  <input
                    type="text"
                    value={editingCatalogToast.name}
                    onChange={(e) => setEditingCatalogToast({ ...editingCatalogToast, name: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-xs font-bold focus:border-[#9E6B06] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-semibold text-[#7A6A58]">工艺标签</span>
                  <input
                    type="text"
                    value={editingCatalogToast.tag}
                    onChange={(e) => setEditingCatalogToast({ ...editingCatalogToast, tag: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-[#E4DAC3] bg-white px-2.5 py-1.5 text-xs font-bold focus:border-[#9E6B06] focus:outline-none"
                  />
                </label>
              </div>
              <div className="flex gap-1.5">
                <select
                  value={catAddKey}
                  onChange={(e) => setCatAddKey(e.target.value)}
                  className="flex-1 rounded-lg border border-[#E4DAC3] bg-white px-2 py-1.5 text-xs"
                >
                  <option value="">＋ 选择原料添加到此配方...</option>
                  {Object.values(TOAST_LIB).map((ing) => (
                    <option key={ing.k_id} value={ing.k_id}>{ing.n}（{ing.cat} · {fmt01(ing.g)}g）</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!catAddKey || !TOAST_LIB[catAddKey]) return;
                    const ing = TOAST_LIB[catAddKey];
                    setEditingCatalogToast({
                      ...editingCatalogToast,
                      items: [...editingCatalogToast.items, { key: catAddKey, name: ing.n, cat: ing.cat, g: ing.g || 10, note: '' }],
                    });
                    setCatAddKey('');
                  }}
                  className="rounded-lg bg-[#9E6B06] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  添加
                </button>
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
                {editingCatalogToast.items.map((it, idx) => (
                  <div key={`${it.key}_${idx}`} className="flex items-center gap-2 rounded-xl border border-[#E4DAC3] bg-white px-2.5 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[#2E2821]">{it.name || TOAST_LIB[it.key]?.n || it.key}</span>
                    <input
                      type="number"
                      value={it.g}
                      onChange={(e) => {
                        const next = [...editingCatalogToast.items];
                        next[idx] = { ...it, g: Math.max(0.1, Number(e.target.value) || 0.1) };
                        setEditingCatalogToast({ ...editingCatalogToast, items: next });
                      }}
                      className="w-16 rounded border border-[#E4DAC3] px-1.5 py-0.5 text-right text-xs font-bold"
                    />
                    <span className="text-[10px] text-[#7A6A58]">g</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingCatalogToast({
                          ...editingCatalogToast,
                          items: editingCatalogToast.items.filter((_, i) => i !== idx),
                        })
                      }
                      className="rounded p-1 text-[#7A6A58] hover:text-[#A83A24] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingCatalogToast(null)}
                    className="rounded-lg bg-[#F0E6D1] px-3 py-1.5 text-xs font-semibold text-[#7A6A58] cursor-pointer"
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
                    }}
                    className="rounded-lg bg-[#9E6B06] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    保存
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}