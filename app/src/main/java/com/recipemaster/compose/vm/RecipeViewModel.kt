package com.recipemaster.compose.vm

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import com.recipemaster.compose.data.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import kotlin.math.max

data class AppUiState(
    val mode: AppMode = AppMode.CN,
    val tab: AppTab = AppTab.RECIPE,
    val message: String? = null,
    val hud: SlideHudState = SlideHudState(),

    // CN State
    val cnLib: Map<String, CnIngredient> = emptyMap(),
    val cnCatOrder: List<String> = emptyList(),
    val cnStages: List<String> = emptyList(),
    val cnSubst: Map<String, List<String>> = emptyMap(),
    val cnYieldMap: Map<String, Double> = emptyMap(),
    val cnPresets: Map<String, CnRecipe> = emptyMap(),
    val cnCustomRecipes: List<CnRecipe> = emptyList(),
    val cnCurrent: CnRecipe = CnRecipe(id = "", name = "空白配方母版"),
    val cnRatioLock: Boolean = true,
    val cnPortions: Int = 1,
    val cnCatSearch: String = "",
    val cnCatFilter: String = "全部",
    val cnCatSort: String = "time_desc",
    val cnStats: CnStats = CnStats(),

    // Toast State
    val toastLib: Map<String, ToastIngredient> = emptyMap(),
    val toastCatOrder: List<String> = emptyList(),
    val toastSubst: Map<String, List<String>> = emptyMap(),
    val toastFlourOpts: List<Pair<String, String>> = emptyList(),
    val toastLiqOpts: List<Pair<String, String>> = emptyList(),
    val toastYeastOpts: List<Pair<String, String>> = emptyList(),
    val toastKindLabels: Map<String, String> = emptyMap(),
    val toastPresets: Map<String, ToastRecipe> = emptyMap(),
    val toastCustomRecipes: List<ToastRecipe> = emptyList(),
    val toastCurrent: ToastRecipe = ToastRecipe(key = "", name = "直接法白吐司"),
    val toastRatioLock: Boolean = true,
    val toastYieldRate: Double = 90.0,
    val toastSlices: Int = 12,
    val toastCatSearch: String = "",
    val toastCatFilter: String = "全部",
    val toastCatSort: String = "time_desc",
    val toastStats: ToastStats = ToastStats()
)

class RecipeViewModel(application: Application) : AndroidViewModel(application) {
    private val repo = RecipeRepository(application)
    private val _ui = MutableStateFlow(AppUiState())
    val ui: StateFlow<AppUiState> = _ui.asStateFlow()

    init {
        val cnBundle = repo.loadCnBundle()
        val toastBundle = repo.loadToastBundle()

        val savedCnLib = loadCnLibOverrides(cnBundle.lib)
        val savedCnCustom = loadCnCustomRecipes()
        val savedToastCustom = loadToastCustomRecipes()
        val savedPortions = max(1, repo.getInt("cn_v2_portions", 1))
        val firstCn = cnBundle.presets.values.firstOrNull() ?: CnRecipe(id = "", name = "空白配方母版")
        val firstToast = toastBundle.presets["straight"] ?: toastBundle.presets.values.firstOrNull()
            ?: ToastRecipe(key = "", name = "直接法白吐司")

        _ui.value = AppUiState(
            cnLib = savedCnLib,
            cnCatOrder = cnBundle.catOrder,
            cnStages = cnBundle.stages,
            cnSubst = cnBundle.subst,
            cnYieldMap = cnBundle.defaultYieldMap,
            cnPresets = cnBundle.presets,
            cnCustomRecipes = savedCnCustom,
            cnCurrent = firstCn,
            cnRatioLock = true,
            cnPortions = savedPortions,
            toastLib = toastBundle.lib,
            toastCatOrder = toastBundle.catOrder,
            toastSubst = toastBundle.subst,
            toastFlourOpts = toastBundle.flourOpts,
            toastLiqOpts = toastBundle.liqOpts,
            toastYeastOpts = toastBundle.yeastOpts,
            toastKindLabels = toastBundle.kindLabels,
            toastPresets = toastBundle.presets,
            toastCustomRecipes = savedToastCustom,
            toastCurrent = firstToast,
            toastRatioLock = true
        )
        recalcCn()
        recalcToast()
    }

    fun setMode(mode: AppMode) {
        _ui.update { it.copy(mode = mode) }
    }

    fun setTab(tab: AppTab) {
        _ui.update { it.copy(tab = tab) }
    }

    fun showMessage(msg: String) {
        _ui.update { it.copy(message = msg) }
    }

    fun clearMessage() {
        _ui.update { it.copy(message = null) }
    }

    fun showHud(label: String, value: Double, unit: String, centerX: Float, bottomY: Float) {
        _ui.update {
            it.copy(
                hud = SlideHudState(
                    visible = true,
                    label = label,
                    valueText = fmt01(value),
                    unit = unit,
                    centerX = centerX,
                    bottomY = bottomY
                )
            )
        }
    }

    fun updateHudValue(value: Double) {
        _ui.update {
            if (!it.hud.visible) it
            else it.copy(hud = it.hud.copy(valueText = fmt01(value)))
        }
    }

    fun hideHud() {
        _ui.update { it.copy(hud = it.hud.copy(visible = false)) }
    }

    // ===================== CN ACTIONS =====================

    fun toggleCnRatioLock(enabled: Boolean) {
        _ui.update { it.copy(cnRatioLock = enabled) }
        showMessage(if (enabled) "比例锁已开：改任一克重，全部等比联动" else "比例锁已关")
    }

    fun setCnRecipeName(name: String) {
        _ui.update { it.copy(cnCurrent = it.cnCurrent.copy(name = name)) }
    }

    fun setCnNote(note: String) {
        _ui.update { it.copy(cnCurrent = it.cnCurrent.copy(note = note)) }
    }

    fun setCnCookedWeight(w: Double) {
        _ui.update { it.copy(cnCurrent = it.cnCurrent.copy(cookedW = max(0.0, w))) }
        recalcCn()
    }

    fun setCnPortions(p: Int) {
        val safe = max(1, p)
        repo.putInt("cn_v2_portions", safe)
        _ui.update { it.copy(cnPortions = safe) }
    }

    fun scaleCnByFactor(factor: Double) {
        if (factor <= 0.0) return
        _ui.update { st ->
            val nextItems = st.cnCurrent.items.map { it.copy(g = trunc01(max(0.1, it.g * factor))) }
            val nextCooked = if (st.cnCurrent.cookedW > 0) trunc01(st.cnCurrent.cookedW * factor) else 0.0
            st.copy(cnCurrent = st.cnCurrent.copy(items = nextItems, cookedW = nextCooked))
        }
        recalcCn()
    }

    fun updateCnItemGrams(index: Int, newG: Double) {
        val safeNew = max(1.0, trunc01(newG))
        _ui.update { st ->
            val items = st.cnCurrent.items
            if (index !in items.indices) return@update st
            val oldG = items[index].g
            val updated = if (st.cnRatioLock && oldG > 0.0) {
                val ratio = safeNew / oldG
                items.mapIndexed { idx, it ->
                    if (idx == index) it.copy(g = safeNew)
                    else it.copy(g = trunc01(max(0.1, it.g * ratio)))
                }
            } else {
                items.mapIndexed { idx, it -> if (idx == index) it.copy(g = safeNew) else it }
            }
            val nextCooked = if (st.cnRatioLock && oldG > 0.0 && st.cnCurrent.cookedW > 0.0) {
                trunc01(st.cnCurrent.cookedW * (safeNew / oldG))
            } else st.cnCurrent.cookedW
            st.copy(cnCurrent = st.cnCurrent.copy(items = updated, cookedW = nextCooked))
        }
        recalcCn()
    }

    fun updateCnItemStage(index: Int, stage: String) {
        _ui.update { st ->
            val updated = st.cnCurrent.items.mapIndexed { i, it ->
                if (i == index) it.copy(stage = stage) else it
            }
            st.copy(cnCurrent = st.cnCurrent.copy(items = updated))
        }
    }

    fun addCnItem(key: String, g: Double, stage: String) {
        val ing = _ui.value.cnLib[key] ?: return
        val safeG = max(1.0, trunc01(if (g > 0) g else ing.defaultG))
        _ui.update { st ->
            st.copy(cnCurrent = st.cnCurrent.copy(
                items = st.cnCurrent.items + CnRecipeItem(key, ing.name, safeG, stage.ifEmpty { ing.stage })
            ))
        }
        recalcCn()
    }

    fun removeCnItem(index: Int) {
        _ui.update { st ->
            val updated = st.cnCurrent.items.filterIndexed { i, _ -> i != index }
            st.copy(cnCurrent = st.cnCurrent.copy(items = updated))
        }
        recalcCn()
    }

    fun swapCnItem(index: Int, toKey: String, mode: String) {
        _ui.update { st ->
            val items = st.cnCurrent.items
            if (index !in items.indices) return@update st
            val old = items[index]
            val fromIng = st.cnLib[old.key] ?: return@update st
            val toIng = st.cnLib[toKey] ?: return@update st
            val newG = when (mode) {
                "water" -> if (toIng.w > 0) old.g * (fromIng.w / toIng.w) else old.g
                "fat" -> if (toIng.f > 0) old.g * (fromIng.f / toIng.f) else old.g
                "carb" -> if (toIng.c > 0) old.g * (fromIng.c / toIng.c) else old.g
                "prot" -> if (toIng.p > 0) old.g * (fromIng.p / toIng.p) else old.g
                else -> old.g
            }.let { max(1.0, trunc01(it)) }
            val updated = items.mapIndexed { i, it ->
                if (i == index) CnRecipeItem(toKey, toIng.name, newG, it.stage) else it
            }
            st.copy(cnCurrent = st.cnCurrent.copy(items = updated))
        }
        recalcCn()
        showMessage("已完成替换换算")
    }

    fun loadCnRecipe(recipe: CnRecipe) {
        _ui.update { it.copy(cnCurrent = recipe, tab = AppTab.RECIPE) }
        recalcCn()
        showMessage("已载入：${recipe.name}")
    }

    fun resetCnToBlank() {
        _ui.update {
            it.copy(
                cnCurrent = CnRecipe(id = "", name = "空白配方母版", seasonName = "丸滑类"),
                cnRatioLock = true
            )
        }
        recalcCn()
        showMessage("已恢复空白母版")
    }

    fun saveCurrentCnToCatalog(newName: String) {
        val name = newName.trim().ifEmpty { return }
        val cur = _ui.value.cnCurrent
        val id = "custom_rec_${System.currentTimeMillis()}"
        val saved = cur.copy(id = id, name = name, isCustom = true, updatedAt = System.currentTimeMillis())
        val list = listOf(saved) + _ui.value.cnCustomRecipes
        saveCnCustomRecipes(list)
        _ui.update { it.copy(cnCustomRecipes = list, cnCurrent = saved) }
        showMessage("已存进目录：$name")
    }

    fun deleteCnCustomRecipe(id: String) {
        val list = _ui.value.cnCustomRecipes.filterNot { it.id == id }
        saveCnCustomRecipes(list)
        _ui.update { it.copy(cnCustomRecipes = list) }
        showMessage("已删除自定义配方")
    }

    fun setCnCatalogQuery(q: String) { _ui.update { it.copy(cnCatSearch = q) } }
    fun setCnCatalogFilter(f: String) { _ui.update { it.copy(cnCatFilter = f) } }
    fun setCnCatalogSort(s: String) { _ui.update { it.copy(cnCatSort = s) } }

    fun saveCnIngredient(ing: CnIngredient) {
        val map = _ui.value.cnLib.toMutableMap()
        map[ing.key] = ing
        saveCnLibOverrides(map)
        _ui.update { st ->
            val items = st.cnCurrent.items.map {
                if (it.key == ing.key) it.copy(name = ing.name) else it
            }
            st.copy(cnLib = map, cnCurrent = st.cnCurrent.copy(items = items))
        }
        recalcCn()
        showMessage("已保存材料：${ing.name}")
    }

    fun calcCnStatsFor(recipe: CnRecipe, lib: Map<String, CnIngredient> = _ui.value.cnLib): CnStats {
        var rawW = 0.0; var mainG = 0.0; var saltG = 0.0; var sugarG = 0.0
        var starchG = 0.0; var liquidG = 0.0; var sodiumMg = 0.0
        var totalKcal = 0.0; var totalCarb = 0.0; var totalProt = 0.0; var totalFat = 0.0; var totalWater = 0.0
        val contribs = mutableListOf<KcalContrib>()

        recipe.items.forEach { it ->
            val p = lib[it.key] ?: return@forEach
            if (it.g <= 0.0) return@forEach
            rawW += it.g
            if (p.isMain) mainG += it.g
            if (p.isSalt) saltG += it.g
            if (p.isSugar) sugarG += it.g
            if (p.isStarch) starchG += it.g
            if (p.isLiquid) liquidG += it.g
            sodiumMg += it.g * p.na / 100.0
            val kc = it.g * p.kcalPer100() / 100.0
            totalKcal += kc
            totalCarb += it.g * p.c / 100.0
            totalProt += it.g * p.p / 100.0
            totalFat += it.g * p.f / 100.0
            totalWater += it.g * p.w / 100.0
            if (kc > 0.0) contribs.add(KcalContrib(it.key, it.name, it.g, kc, 0.0))
        }
        val defaultYield = _ui.value.cnYieldMap[recipe.seasonName] ?: 0.85
        val cooked = if (recipe.cookedW > 0.0) recipe.cookedW else rawW * defaultYield
        val macroKcal = max(1e-6, totalCarb * 4.0 + totalProt * 4.0 + totalFat * 9.0)
        val sortedContrib = contribs.sortedByDescending { it.kcal }.map {
            it.copy(pct = if (totalKcal > 0.0) it.kcal / totalKcal * 100.0 else 0.0)
        }
        return CnStats(
            rawW = rawW,
            mainG = mainG,
            cookedW = cooked,
            saltG = saltG,
            sugarG = sugarG,
            starchG = starchG,
            liquidG = liquidG,
            sodiumMg = sodiumMg,
            totalKcal = totalKcal,
            totalCarb = totalCarb,
            totalProt = totalProt,
            totalFat = totalFat,
            totalWater = totalWater,
            per100Kcal = if (cooked > 0.0) totalKcal / cooked * 100.0 else 0.0,
            per100Carb = if (cooked > 0.0) totalCarb / cooked * 100.0 else 0.0,
            per100Prot = if (cooked > 0.0) totalProt / cooked * 100.0 else 0.0,
            per100Fat = if (cooked > 0.0) totalFat / cooked * 100.0 else 0.0,
            saltPctOnMain = if (mainG > 0.0) saltG / mainG * 100.0 else 0.0,
            waterPctOnMain = if (mainG > 0.0) liquidG / mainG * 100.0 else 0.0,
            carbEnergyPct = totalCarb * 4.0 / macroKcal * 100.0,
            protEnergyPct = totalProt * 4.0 / macroKcal * 100.0,
            fatEnergyPct = totalFat * 9.0 / macroKcal * 100.0,
            contrib = sortedContrib
        )
    }

    private fun recalcCn() {
        _ui.update { it.copy(cnStats = calcCnStatsFor(it.cnCurrent, it.cnLib)) }
    }

    // ===================== TOAST ACTIONS =====================

    fun toggleToastRatioLock(enabled: Boolean) {
        _ui.update { it.copy(toastRatioLock = enabled) }
        showMessage(if (enabled) "比例锁已开：改任一克重，整方等比缩放" else "比例锁已关")
    }

    fun setToastYieldRate(rate: Double) {
        _ui.update { it.copy(toastYieldRate = rate.coerceIn(50.0, 100.0)) }
        recalcToast()
    }

    fun setToastSlices(slices: Int) {
        _ui.update { it.copy(toastSlices = max(1, slices)) }
    }

    fun loadToastRecipe(r: ToastRecipe) {
        _ui.update { it.copy(toastCurrent = r, tab = AppTab.RECIPE) }
        recalcToast()
        showMessage("已载入：${r.name}")
    }

    fun scaleToastByFactor(factor: Double) {
        if (factor <= 0.0) return
        _ui.update { st ->
            val items = st.toastCurrent.items.map { it.copy(g = trunc01(max(0.1, it.g * factor))) }
            val prefs = st.toastCurrent.prefs.map { pr ->
                pr.copy(
                    flourG = trunc01(pr.flourG * factor),
                    liqG = trunc01(pr.liqG * factor),
                    yeastG = trunc01(pr.yeastG * factor),
                    extras = pr.extras.map { ex -> ex.copy(g = trunc01(ex.g * factor)) }
                )
            }
            st.copy(toastCurrent = st.toastCurrent.copy(items = items, prefs = prefs))
        }
        recalcToast()
    }

    fun updateToastItemGrams(index: Int, newG: Double) {
        val safeNew = max(1.0, trunc01(newG))
        _ui.update { st ->
            val items = st.toastCurrent.items
            if (index !in items.indices) return@update st
            val oldG = items[index].g
            if (st.toastRatioLock && oldG > 0.0) {
                val factor = safeNew / oldG
                val updatedItems = items.mapIndexed { i, it ->
                    if (i == index) it.copy(g = safeNew) else it.copy(g = trunc01(max(0.1, it.g * factor)))
                }
                val updatedPrefs = st.toastCurrent.prefs.map { pr ->
                    pr.copy(
                        flourG = trunc01(pr.flourG * factor),
                        liqG = trunc01(pr.liqG * factor),
                        yeastG = trunc01(pr.yeastG * factor),
                        extras = pr.extras.map { ex -> ex.copy(g = trunc01(ex.g * factor)) }
                    )
                }
                st.copy(toastCurrent = st.toastCurrent.copy(items = updatedItems, prefs = updatedPrefs))
            } else {
                val updatedItems = items.mapIndexed { i, it -> if (i == index) it.copy(g = safeNew) else it }
                st.copy(toastCurrent = st.toastCurrent.copy(items = updatedItems))
            }
        }
        recalcToast()
    }

    fun addToastItem(key: String, g: Double) {
        val ing = _ui.value.toastLib[key] ?: return
        val safeG = max(1.0, trunc01(g))
        _ui.update { st ->
            val item = ToastRecipeItem(UUID.randomUUID().toString(), ing.cat, ing.name, safeG, key)
            st.copy(toastCurrent = st.toastCurrent.copy(items = st.toastCurrent.items + item))
        }
        recalcToast()
    }

    fun removeToastItem(index: Int) {
        _ui.update { st ->
            st.copy(toastCurrent = st.toastCurrent.copy(items = st.toastCurrent.items.filterIndexed { i, _ -> i != index }))
        }
        recalcToast()
    }

    fun swapToastItem(index: Int, toKey: String, mode: String) {
        _ui.update { st ->
            val items = st.toastCurrent.items
            if (index !in items.indices) return@update st
            val old = items[index]
            val f = st.toastLib[old.p] ?: return@update st
            val t = st.toastLib[toKey] ?: return@update st
            val newG = when (mode) {
                "water" -> if (t.water > 0) old.g * (f.water / t.water) else old.g
                "fat" -> if (t.fat > 0) old.g * (f.fat / t.fat) else old.g
                "carb" -> if (t.carb > 0) old.g * (f.carb / t.carb) else old.g
                else -> old.g
            }.let { max(1.0, trunc01(it)) }
            val updated = items.mapIndexed { i, it ->
                if (i == index) it.copy(name = t.name, p = toKey, g = newG) else it
            }
            st.copy(toastCurrent = st.toastCurrent.copy(items = updated))
        }
        recalcToast()
        showMessage("已完成替换换算")
    }

    fun addToastPreferment(kind: String) {
        _ui.update { st ->
            val pref = ToastPreferment(
                id = UUID.randomUUID().toString(),
                kind = kind,
                flourG = 50.0,
                liqG = if (kind == "tangzhong") 250.0 else 50.0,
                yeastG = if (kind == "poolish" || kind == "sponge") 0.5 else 0.0
            )
            st.copy(toastCurrent = st.toastCurrent.copy(prefs = st.toastCurrent.prefs + pref))
        }
        recalcToast()
    }

    fun removeToastPreferment(prefId: String) {
        _ui.update { st ->
            st.copy(toastCurrent = st.toastCurrent.copy(prefs = st.toastCurrent.prefs.filterNot { it.id == prefId }))
        }
        recalcToast()
    }

    fun togglePrefermentExpand(prefId: String) {
        _ui.update { st ->
            st.copy(toastCurrent = st.toastCurrent.copy(
                prefs = st.toastCurrent.prefs.map {
                    if (it.id == prefId) it.copy(expanded = !it.expanded) else it
                }
            ))
        }
    }

    fun updatePrefermentField(prefId: String, field: String, value: Double) {
        val safe = max(0.0, trunc01(value))
        _ui.update { st ->
            st.copy(toastCurrent = st.toastCurrent.copy(
                prefs = st.toastCurrent.prefs.map { pr ->
                    if (pr.id != prefId) pr else when (field) {
                        "flour" -> pr.copy(flourG = safe)
                        "liq" -> pr.copy(liqG = safe)
                        "yeast" -> pr.copy(yeastG = safe)
                        else -> pr
                    }
                }
            ))
        }
        recalcToast()
    }

    fun addPrefermentExtra(prefId: String, key: String, g: Double) {
        val ing = _ui.value.toastLib[key] ?: return
        val safeG = max(1.0, trunc01(g))
        _ui.update { st ->
            st.copy(toastCurrent = st.toastCurrent.copy(
                prefs = st.toastCurrent.prefs.map { pr ->
                    if (pr.id != prefId) pr
                    else pr.copy(extras = pr.extras + ToastPrefExtra(UUID.randomUUID().toString(), ing.name, key, safeG))
                }
            ))
        }
        recalcToast()
    }

    fun removePrefermentExtra(prefId: String, extraId: String) {
        _ui.update { st ->
            st.copy(toastCurrent = st.toastCurrent.copy(
                prefs = st.toastCurrent.prefs.map { pr ->
                    if (pr.id != prefId) pr
                    else pr.copy(extras = pr.extras.filterNot { it.id == extraId })
                }
            ))
        }
        recalcToast()
    }

    fun setToastCatalogQuery(q: String) { _ui.update { it.copy(toastCatSearch = q) } }
    fun setToastCatalogFilter(f: String) { _ui.update { it.copy(toastCatFilter = f) } }
    fun setToastCatalogSort(s: String) { _ui.update { it.copy(toastCatSort = s) } }

    fun saveCurrentToastToCatalog(newName: String) {
        val name = newName.trim().ifEmpty { return }
        val cur = _ui.value.toastCurrent
        val key = "custom_toast_${System.currentTimeMillis()}"
        val saved = cur.copy(key = key, name = name, isCustom = true)
        val list = listOf(saved) + _ui.value.toastCustomRecipes
        saveToastCustomRecipes(list)
        _ui.update { it.copy(toastCustomRecipes = list, toastCurrent = saved) }
        showMessage("已存进烘焙室目录：$name")
    }

    fun calcToastStatsFor(recipe: ToastRecipe, lib: Map<String, ToastIngredient> = _ui.value.toastLib): ToastStats {
        var flourG = 0.0; var doughG = 0.0; var waterEqG = 0.0
        var fatG = 0.0; var sugarG = 0.0; var saltG = 0.0; var yeastG = 0.0
        var kcal = 0.0; var carb = 0.0; var prot = 0.0; var fatTot = 0.0
        val contribs = mutableMapOf<String, KcalContrib>()

        fun addOne(key: String, name: String, g: Double) {
            if (g <= 0.0) return
            val p = lib[key] ?: return
            doughG += g
            if (p.isFlour) flourG += g
            waterEqG += g * p.water / 100.0
            if (p.isFat) fatG += g * (if (key == "cream") 0.35 else 1.0)
            if (p.isSugar) sugarG += g * (if (key == "lianru" || key == "condensed") 0.55 else 1.0)
            if (p.isSalt) saltG += g
            if (p.isYeast) yeastG += g
            val kc = g * p.kcalPer100() / 100.0
            kcal += kc
            carb += g * p.carb / 100.0
            prot += g * p.protein / 100.0
            fatTot += g * p.fat / 100.0
            val prev = contribs[key]
            contribs[key] = KcalContrib(
                key = key,
                name = name.ifEmpty { p.name },
                grams = (prev?.grams ?: 0.0) + g,
                kcal = (prev?.kcal ?: 0.0) + kc,
                pct = 0.0
            )
        }

        recipe.items.forEach { addOne(it.p, it.name, it.g) }
        recipe.prefs.forEach { pr ->
            addOne(pr.flourKey, lib[pr.flourKey]?.name ?: pr.flourKey, pr.flourG)
            addOne(pr.liqKey, lib[pr.liqKey]?.name ?: pr.liqKey, pr.liqG)
            addOne(pr.yeastKey, lib[pr.yeastKey]?.name ?: pr.yeastKey, pr.yeastG)
            pr.extras.forEach { ex -> addOne(ex.p, ex.name, ex.g) }
        }

        val baked = doughG * (_ui.value.toastYieldRate / 100.0)
        val macroKcal = max(1e-6, carb * 4.0 + prot * 4.0 + fatTot * 9.0)
        val sortedContrib = contribs.values.filter { it.kcal > 0.0 }.sortedByDescending { it.kcal }.map {
            it.copy(pct = if (kcal > 0.0) it.kcal / kcal * 100.0 else 0.0)
        }

        return ToastStats(
            flourG = flourG,
            totalDoughG = doughG,
            bakedW = baked,
            waterEqG = waterEqG,
            fatG = fatG,
            sugarG = sugarG,
            saltG = saltG,
            yeastG = yeastG,
            hydrationPct = if (flourG > 0.0) waterEqG / flourG * 100.0 else 0.0,
            fatPct = if (flourG > 0.0) fatTot / flourG * 100.0 else 0.0,
            sugarPct = if (flourG > 0.0) sugarG / flourG * 100.0 else 0.0,
            saltPct = if (flourG > 0.0) saltG / flourG * 100.0 else 0.0,
            totalKcal = kcal,
            per100Kcal = if (baked > 0.0) kcal / baked * 100.0 else 0.0,
            carbG = carb,
            protG = prot,
            fatTotalG = fatTot,
            carbEnergyPct = carb * 4.0 / macroKcal * 100.0,
            protEnergyPct = prot * 4.0 / macroKcal * 100.0,
            fatEnergyPct = fatTot * 9.0 / macroKcal * 100.0,
            contrib = sortedContrib
        )
    }

    private fun recalcToast() {
        _ui.update { it.copy(toastStats = calcToastStatsFor(it.toastCurrent, it.toastLib)) }
    }

    // ===================== BACKUP EXPORT / IMPORT =====================

    fun buildExportJson(): String = repo.exportAllAsJson(_ui.value.mode)

    fun importBackupJson(raw: String) {
        try {
            val count = repo.importFromJson(raw)
            val cnBundle = repo.loadCnBundle()
            _ui.update {
                it.copy(
                    cnLib = loadCnLibOverrides(cnBundle.lib),
                    cnCustomRecipes = loadCnCustomRecipes(),
                    toastCustomRecipes = loadToastCustomRecipes()
                )
            }
            recalcCn()
            recalcToast()
            showMessage("已导入备份（$count 项）")
        } catch (e: Exception) {
            showMessage("导入失败：${e.message}")
        }
    }

    // ===================== PERSISTENCE HELPERS =====================

    private fun loadCnLibOverrides(base: Map<String, CnIngredient>): Map<String, CnIngredient> {
        val raw = repo.getString("cn_v2_lib_override")
        if (raw.isEmpty()) return base
        return try {
            val map = base.toMutableMap()
            val obj = JSONObject(raw)
            obj.keys().forEach { k ->
                val o = obj.getJSONObject(k)
                map[k] = CnIngredient(
                    key = k,
                    name = o.optString("n", k),
                    cat = o.optString("cat", "调味料"),
                    w = o.optDouble("w", 0.0),
                    f = o.optDouble("f", 0.0),
                    c = o.optDouble("c", 0.0),
                    p = o.optDouble("p", 0.0),
                    k = o.optDouble("k", 0.0),
                    na = o.optDouble("na", 0.0),
                    defaultG = o.optDouble("g", 10.0),
                    stage = o.optString("stage", "后加"),
                    isMain = o.optBoolean("main", false),
                    isSalt = o.optBoolean("salt", false),
                    isSugar = o.optBoolean("sugar", false),
                    isStarch = o.optBoolean("starch", false),
                    isLiquid = o.optBoolean("liquid", false),
                    isSoda = o.optBoolean("soda", false)
                )
            }
            map
        } catch (_: Exception) { base }
    }

    private fun saveCnLibOverrides(map: Map<String, CnIngredient>) {
        val obj = JSONObject()
        map.values.forEach { it ->
            obj.put(it.key, JSONObject().apply {
                put("n", it.name); put("cat", it.cat)
                put("w", it.w); put("f", it.f); put("c", it.c); put("p", it.p)
                put("k", it.k); put("na", it.na); put("g", it.defaultG); put("stage", it.stage)
                put("main", it.isMain); put("salt", it.isSalt); put("sugar", it.isSugar)
                put("starch", it.isStarch); put("liquid", it.isLiquid); put("soda", it.isSoda)
            })
        }
        repo.putString("cn_v2_lib_override", obj.toString())
    }

    private fun loadCnCustomRecipes(): List<CnRecipe> {
        val raw = repo.getString("cn_v2_custom")
        if (raw.isEmpty()) return emptyList()
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<CnRecipe>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val items = mutableListOf<CnRecipeItem>()
                o.optJSONArray("items")?.let { ia ->
                    for (j in 0 until ia.length()) {
                        val io = ia.getJSONObject(j)
                        items.add(CnRecipeItem(io.optString("key"), io.optString("name"), io.optDouble("g"), io.optString("stage")))
                    }
                }
                list.add(CnRecipe(
                    id = o.optString("id"),
                    name = o.optString("name"),
                    seasonName = o.optString("seasonName", "其他"),
                    tag = o.optString("tag"),
                    cookedW = o.optDouble("cookedW", 0.0),
                    note = o.optString("note"),
                    items = items,
                    isCustom = true,
                    updatedAt = o.optLong("updatedAt", 0L)
                ))
            }
            list
        } catch (_: Exception) { emptyList() }
    }

    private fun saveCnCustomRecipes(list: List<CnRecipe>) {
        val arr = JSONArray()
        list.forEach { r ->
            val ia = JSONArray()
            r.items.forEach { it ->
                ia.put(JSONObject().apply {
                    put("key", it.key); put("name", it.name); put("g", it.g); put("stage", it.stage)
                })
            }
            arr.put(JSONObject().apply {
                put("id", r.id); put("name", r.name); put("seasonName", r.seasonName)
                put("tag", r.tag); put("cookedW", r.cookedW); put("note", r.note)
                put("updatedAt", r.updatedAt); put("items", ia)
            })
        }
        repo.putString("cn_v2_custom", arr.toString())
    }

    private fun loadToastCustomRecipes(): List<ToastRecipe> = emptyList()
    private fun saveToastCustomRecipes(list: List<ToastRecipe>) {
        val arr = JSONArray()
        list.forEach { r ->
            arr.put(JSONObject().apply {
                put("key", r.key); put("name", r.name); put("tag", r.tag)
            })
        }
        repo.putString("toast_custom", arr.toString())
    }
}
