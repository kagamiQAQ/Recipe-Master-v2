package com.recipemaster.compose.data

import kotlin.math.truncate

enum class AppMode(val label: String) {
    CN("中餐配方"),
    TOAST("烘焙室")
}

enum class AppTab(val label: String) {
    RECIPE("配方"),
    CATALOG("目录"),
    PANTRY("素材"),
    STATS("统计"),
    KCAL("热量"),
    PARAMS("参数")
}

/**
 * Truncate to 0.1 without rounding, and omit trailing ".0" on integers.
 */
fun trunc01(v: Double): Double {
    if (!v.isFinite()) return 0.0
    val eps = if (v >= 0) 1e-9 else -1e-9
    return truncate(v * 10.0 + eps) / 10.0
}

fun fmt01(v: Double): String {
    val t = trunc01(v)
    val s = String.format(java.util.Locale.US, "%.1f", t)
    return if (s.endsWith(".0")) s.dropLast(2) else s
}

fun fmtInt(v: Double): String {
    return if (!v.isFinite()) "0" else truncate(v + (if (v >= 0) 1e-9 else -1e-9)).toLong().toString()
}

fun fmtPct(v: Double): String = fmt01(v) + "%"

// ===================== CN MODELS =====================

data class CnIngredient(
    val key: String,
    val name: String,
    val cat: String,
    val w: Double = 0.0,
    val f: Double = 0.0,
    val c: Double = 0.0,
    val p: Double = 0.0,
    val k: Double = 0.0,
    val na: Double = 0.0,
    val defaultG: Double = 10.0,
    val stage: String = "后加",
    val isMain: Boolean = false,
    val isSalt: Boolean = false,
    val isSugar: Boolean = false,
    val isStarch: Boolean = false,
    val isLiquid: Boolean = false,
    val isSoda: Boolean = false,
    val isUnverified: Boolean = false
) {
    fun kcalPer100(): Double = if (k > 0.0) k else (c * 4.0 + p * 4.0 + f * 9.0)
}

data class CnRecipeItem(
    val key: String,
    val name: String,
    val g: Double,
    val stage: String
)

data class CnStep(
    val time: String = "",
    val title: String = "",
    val desc: String = ""
)

data class CnRecipe(
    val id: String,
    val name: String,
    val seasonName: String = "其他",
    val tag: String = "",
    val cookedW: Double = 0.0,
    val splits: Int = 3,
    val targetSalt: Double = 1.2,
    val targetWater: Double = 20.0,
    val note: String = "",
    val items: List<CnRecipeItem> = emptyList(),
    val steps: List<CnStep> = emptyList(),
    val isCustom: Boolean = false,
    val isEdited: Boolean = false,
    val updatedAt: Long = 0L
)

data class CnStats(
    val rawW: Double = 0.0,
    val mainG: Double = 0.0,
    val cookedW: Double = 0.0,
    val saltG: Double = 0.0,
    val sugarG: Double = 0.0,
    val starchG: Double = 0.0,
    val liquidG: Double = 0.0,
    val sodiumMg: Double = 0.0,
    val totalKcal: Double = 0.0,
    val totalCarb: Double = 0.0,
    val totalProt: Double = 0.0,
    val totalFat: Double = 0.0,
    val totalWater: Double = 0.0,
    val per100Kcal: Double = 0.0,
    val per100Carb: Double = 0.0,
    val per100Prot: Double = 0.0,
    val per100Fat: Double = 0.0,
    val saltPctOnMain: Double = 0.0,
    val waterPctOnMain: Double = 0.0,
    val carbEnergyPct: Double = 0.0,
    val protEnergyPct: Double = 0.0,
    val fatEnergyPct: Double = 0.0,
    val contrib: List<KcalContrib> = emptyList()
)

data class KcalContrib(
    val key: String,
    val name: String,
    val grams: Double,
    val kcal: Double,
    val pct: Double
)

// ===================== TOAST MODELS =====================

data class ToastIngredient(
    val key: String,
    val name: String,
    val cat: String,
    val water: Double = 0.0,
    val fat: Double = 0.0,
    val carb: Double = 0.0,
    val protein: Double = 0.0,
    val kcal: Double = 0.0,
    val isFlour: Boolean = false,
    val isLiquid: Boolean = false,
    val isSugar: Boolean = false,
    val isFat: Boolean = false,
    val isYeast: Boolean = false,
    val isSalt: Boolean = false,
    val isUnverified: Boolean = false
) {
    fun kcalPer100(): Double = if (kcal > 0.0) kcal else (carb * 4.0 + protein * 4.0 + fat * 9.0)
}

data class ToastRecipeItem(
    val id: String,
    val cat: String,
    val name: String,
    val g: Double,
    val p: String,
    val note: String = ""
)

data class ToastPrefExtra(
    val id: String,
    val name: String,
    val p: String,
    val g: Double
)

data class ToastPreferment(
    val id: String,
    val kind: String,       // tangzhong, tang, poolish, sponge, levain
    val flourKey: String = "breadflour",
    val flourG: Double = 0.0,
    val liqKey: String = "water",
    val liqG: Double = 0.0,
    val yeastKey: String = "yeastDry",
    val yeastG: Double = 0.0,
    val note: String = "",
    val extras: List<ToastPrefExtra> = emptyList(),
    val expanded: Boolean = false
)

data class ToastCatalogMeta(
    val key: String,
    val name: String,
    val cat: String,
    val tag: String,
    val boxes: Int = 2,
    val flour: Double = 500.0,
    val desc: String = "",
    val isCustom: Boolean = false,
    val isEdited: Boolean = false,
    val updatedAt: Long = 0L
)

data class ToastRecipe(
    val key: String,
    val name: String,
    val cat: String = "direct",
    val tag: String = "直接法",
    val desc: String = "",
    val boxes: Int = 2,
    val items: List<ToastRecipeItem> = emptyList(),
    val prefs: List<ToastPreferment> = emptyList(),
    val isCustom: Boolean = false,
    val isEdited: Boolean = false
)

data class ToastStats(
    val flourG: Double = 0.0,
    val totalDoughG: Double = 0.0,
    val bakedW: Double = 0.0,
    val waterEqG: Double = 0.0,
    val fatG: Double = 0.0,
    val sugarG: Double = 0.0,
    val saltG: Double = 0.0,
    val yeastG: Double = 0.0,
    val hydrationPct: Double = 0.0,
    val fatPct: Double = 0.0,
    val sugarPct: Double = 0.0,
    val saltPct: Double = 0.0,
    val totalKcal: Double = 0.0,
    val per100Kcal: Double = 0.0,
    val carbG: Double = 0.0,
    val protG: Double = 0.0,
    val fatTotalG: Double = 0.0,
    val carbEnergyPct: Double = 0.0,
    val protEnergyPct: Double = 0.0,
    val fatEnergyPct: Double = 0.0,
    val contrib: List<KcalContrib> = emptyList()
)

data class SlideHudState(
    val visible: Boolean = false,
    val label: String = "",
    val valueText: String = "",
    val unit: String = "g",
    val centerX: Float = 0f,
    val bottomY: Float = 0f
)

data class CnBundle(
    val lib: Map<String, CnIngredient>,
    val catOrder: List<String>,
    val stages: List<String>,
    val subst: Map<String, List<String>>,
    val presets: Map<String, CnRecipe>,
    val defaultYieldMap: Map<String, Double>
)

data class ToastBundle(
    val lib: Map<String, ToastIngredient>,
    val catOrder: List<String>,
    val subst: Map<String, List<String>>,
    val flourOpts: List<Pair<String, String>>,
    val liqOpts: List<Pair<String, String>>,
    val yeastOpts: List<Pair<String, String>>,
    val kindLabels: Map<String, String>,
    val catalog: List<ToastCatalogMeta>,
    val presets: Map<String, ToastRecipe>
)
