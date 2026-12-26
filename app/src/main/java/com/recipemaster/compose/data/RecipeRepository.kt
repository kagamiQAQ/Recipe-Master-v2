package com.recipemaster.compose.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

class RecipeRepository(private val context: Context) {
    private val prefs = context.getSharedPreferences("recipe_master_compose_v2", Context.MODE_PRIVATE)

    fun loadCnBundle(): CnBundle {
        val raw = context.assets.open("cn_data.json").bufferedReader().use { it.readText() }
        val root = JSONObject(raw)

        val catOrder = mutableListOf<String>()
        root.optJSONArray("CAT_ORDER")?.let { arr ->
            for (i in 0 until arr.length()) catOrder.add(arr.getString(i))
        }

        val stages = mutableListOf<String>()
        root.optJSONArray("STAGES")?.let { arr ->
            for (i in 0 until arr.length()) stages.add(arr.getString(i))
        }

        val yieldMap = mutableMapOf<String, Double>()
        root.optJSONObject("DEFAULT_YIELD_MAP")?.let { obj ->
            obj.keys().forEach { k -> yieldMap[k] = obj.optDouble(k, 0.85) }
        }

        val lib = linkedMapOf<String, CnIngredient>()
        root.optJSONObject("BASE_LIB")?.let { obj ->
            obj.keys().forEach { key ->
                val it = obj.getJSONObject(key)
                lib[key] = CnIngredient(
                    key = key,
                    name = it.optString("n", key),
                    cat = it.optString("cat", "调味料"),
                    w = it.optDouble("w", 0.0),
                    f = it.optDouble("f", 0.0),
                    c = it.optDouble("c", 0.0),
                    p = it.optDouble("p", 0.0),
                    k = it.optDouble("k", 0.0),
                    na = it.optDouble("na", 0.0),
                    defaultG = it.optDouble("g", 10.0),
                    stage = it.optString("stage", "后加"),
                    isMain = it.optInt("main", 0) == 1,
                    isSalt = it.optInt("salt", 0) == 1,
                    isSugar = it.optInt("sugar", 0) == 1,
                    isStarch = it.optInt("starch", 0) == 1,
                    isLiquid = it.optInt("liquid", 0) == 1,
                    isSoda = it.optInt("soda", 0) == 1,
                    isUnverified = it.optInt("uv", 0) == 1
                )
            }
        }

        val subst = mutableMapOf<String, List<String>>()
        root.optJSONObject("SUBST")?.let { obj ->
            obj.keys().forEach { k ->
                val arr = obj.optJSONArray(k) ?: return@forEach
                val list = mutableListOf<String>()
                for (i in 0 until arr.length()) list.add(arr.getString(i))
                subst[k] = list
            }
        }

        val presets = linkedMapOf<String, CnRecipe>()
        root.optJSONObject("PRESETS")?.let { obj ->
            obj.keys().forEach { id ->
                val p = obj.getJSONObject(id)
                val items = mutableListOf<CnRecipeItem>()
                p.optJSONArray("items")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        val row = arr.optJSONArray(i) ?: continue
                        val k = row.optString(0)
                        val g = row.optDouble(1, 0.0)
                        val st = if (row.length() > 2) row.optString(2) else (lib[k]?.stage ?: "后加")
                        items.add(CnRecipeItem(k, lib[k]?.name ?: k, g, st))
                    }
                }
                val steps = mutableListOf<CnStep>()
                p.optJSONArray("steps")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        val s = arr.optJSONObject(i) ?: continue
                        val cleanDesc = s.optString("desc").replace(Regex("<[^>]+>"), "")
                        steps.add(CnStep(s.optString("t"), s.optString("title"), cleanDesc))
                    }
                }
                presets[id] = CnRecipe(
                    id = id,
                    name = p.optString("name", id),
                    seasonName = p.optString("seasonName", "其他"),
                    tag = p.optString("tag", ""),
                    cookedW = p.optDouble("cookedW", 0.0),
                    splits = p.optInt("splits", 3),
                    targetSalt = p.optDouble("targetSalt", 1.2),
                    targetWater = p.optDouble("targetWater", 20.0),
                    note = p.optString("note", ""),
                    items = items,
                    steps = steps
                )
            }
        }

        return CnBundle(lib, catOrder, stages, subst, presets, yieldMap)
    }

    fun loadToastBundle(): ToastBundle {
        val raw = context.assets.open("toast_data.json").bufferedReader().use { it.readText() }
        val root = JSONObject(raw)

        val catOrder = mutableListOf<String>()
        root.optJSONArray("CAT_ORDER")?.let { arr ->
            for (i in 0 until arr.length()) catOrder.add(arr.getString(i))
        }

        val uvSet = mutableSetOf<String>()
        root.optJSONObject("UV")?.keys()?.forEach { uvSet.add(it) }

        val pantryMeta = mutableMapOf<String, Pair<String, String>>()
        root.optJSONArray("PANTRY")?.let { groups ->
            for (gi in 0 until groups.length()) {
                val grp = groups.optJSONObject(gi) ?: continue
                val catName = grp.optString("cat", "其他")
                grp.optJSONArray("items")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        val it = arr.optJSONObject(i) ?: continue
                        val key = it.optString("p", it.optString("key"))
                        val name = it.optString("name", key)
                        if (key.isNotEmpty()) pantryMeta[key] = name to catName
                    }
                }
            }
        }

        val lib = linkedMapOf<String, ToastIngredient>()
        root.optJSONObject("LIB")?.let { obj ->
            obj.keys().forEach { key ->
                val it = obj.getJSONObject(key)
                val meta = pantryMeta[key]
                val name = meta?.first ?: guessToastName(key)
                val cat = meta?.second ?: guessToastCat(key, it)
                lib[key] = ToastIngredient(
                    key = key,
                    name = name,
                    cat = cat,
                    water = it.optDouble("water", 0.0),
                    fat = it.optDouble("fat", 0.0),
                    carb = it.optDouble("carb", 0.0),
                    protein = it.optDouble("protein", 0.0),
                    kcal = it.optDouble("kcal", 0.0),
                    isFlour = it.optBoolean("flour", false),
                    isLiquid = key in listOf("water", "milk", "cream", "egg", "yolk", "condensed", "lianru", "buttermilk"),
                    isSugar = key in listOf("sugar", "honey", "malt", "condensed", "lianru", "brownsugar"),
                    isFat = key in listOf("butter", "oil", "oliveoil", "cream", "lardo"),
                    isYeast = key in listOf("yeastDry", "yeastFresh", "yeastGold"),
                    isSalt = key == "salt",
                    isUnverified = key in uvSet
                )
            }
        }

        val subst = mutableMapOf<String, List<String>>()
        root.optJSONObject("SUBST")?.let { obj ->
            obj.keys().forEach { k ->
                val arr = obj.optJSONArray(k) ?: return@forEach
                val list = mutableListOf<String>()
                for (i in 0 until arr.length()) list.add(arr.getString(i))
                subst[k] = list
            }
        }

        fun parseOpts(key: String): List<Pair<String, String>> {
            val out = mutableListOf<Pair<String, String>>()
            root.optJSONArray(key)?.let { arr ->
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val k = o.optString("p", o.optString("key", o.optString("v")))
                    val n = o.optString("name", o.optString("label", lib[k]?.name ?: k))
                    if (k.isNotEmpty()) out.add(k to n)
                }
            }
            return out
        }

        val kindLabels = mutableMapOf<String, String>()
        root.optJSONObject("KIND_LABEL")?.let { obj ->
            obj.keys().forEach { k -> kindLabels[k] = obj.optString(k, k) }
        }

        val catalog = mutableListOf<ToastCatalogMeta>()
        val catalogMap = mutableMapOf<String, ToastCatalogMeta>()
        root.optJSONArray("CATALOG")?.let { arr ->
            for (i in 0 until arr.length()) {
                val c = arr.optJSONObject(i) ?: continue
                val meta = ToastCatalogMeta(
                    key = c.optString("key"),
                    name = c.optString("name"),
                    cat = c.optString("cat", "direct"),
                    tag = c.optString("tag", "直接法"),
                    boxes = c.optInt("boxes", 2),
                    flour = c.optDouble("flour", 500.0),
                    desc = c.optString("desc", "")
                )
                catalog.add(meta)
                catalogMap[meta.key] = meta
            }
        }

        val presets = linkedMapOf<String, ToastRecipe>()
        root.optJSONObject("PRESETS")?.let { obj ->
            obj.keys().forEach { key ->
                val p = obj.getJSONObject(key)
                val meta = catalogMap[key]
                val items = mutableListOf<ToastRecipeItem>()
                p.optJSONArray("items")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        val it = arr.optJSONObject(i) ?: continue
                        items.add(
                            ToastRecipeItem(
                                id = UUID.randomUUID().toString(),
                                cat = it.optString("cat", "粉类"),
                                name = it.optString("name", ""),
                                g = it.optDouble("g", 0.0),
                                p = it.optString("p", "breadflour"),
                                note = it.optString("note", "")
                            )
                        )
                    }
                }
                val prefsList = mutableListOf<ToastPreferment>()
                p.optJSONArray("prefs")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        val pr = arr.optJSONObject(i) ?: continue
                        val extras = mutableListOf<ToastPrefExtra>()
                        pr.optJSONArray("extras")?.let { earr ->
                            for (j in 0 until earr.length()) {
                                val ex = earr.optJSONObject(j) ?: continue
                                extras.add(
                                    ToastPrefExtra(
                                        id = UUID.randomUUID().toString(),
                                        name = ex.optString("name", ""),
                                        p = ex.optString("p", "water"),
                                        g = ex.optDouble("g", 0.0)
                                    )
                                )
                            }
                        }
                        prefsList.add(
                            ToastPreferment(
                                id = UUID.randomUUID().toString(),
                                kind = pr.optString("kind", "tangzhong"),
                                flourKey = pr.optString("flourKey", pr.optString("flourP", "breadflour")),
                                flourG = pr.optDouble("flourG", pr.optDouble("flour", 0.0)),
                                liqKey = pr.optString("liqKey", pr.optString("liqP", "water")),
                                liqG = pr.optDouble("liqG", pr.optDouble("liq", 0.0)),
                                yeastKey = pr.optString("yeastKey", pr.optString("yeastP", "yeastDry")),
                                yeastG = pr.optDouble("yeastG", pr.optDouble("yeast", 0.0)),
                                note = pr.optString("note", ""),
                                extras = extras,
                                expanded = false
                            )
                        )
                    }
                }
                presets[key] = ToastRecipe(
                    key = key,
                    name = meta?.name ?: key,
                    cat = meta?.cat ?: "direct",
                    tag = meta?.tag ?: "直接法",
                    desc = meta?.desc ?: "",
                    boxes = meta?.boxes ?: 2,
                    items = items,
                    prefs = prefsList
                )
            }
        }

        return ToastBundle(
            lib = lib,
            catOrder = catOrder,
            subst = subst,
            flourOpts = parseOpts("FLOUR_OPTS"),
            liqOpts = parseOpts("LIQ_OPTS"),
            yeastOpts = parseOpts("YEAST_OPTS"),
            kindLabels = kindLabels,
            catalog = catalog,
            presets = presets
        )
    }

    private fun guessToastName(key: String): String = when (key) {
        "water" -> "水"
        "breadflour" -> "高筋面粉"
        "milk" -> "牛奶"
        "cream" -> "淡奶油"
        "egg" -> "全蛋液"
        "yolk" -> "蛋黄"
        "sugar" -> "细砂糖"
        "lianru", "condensed" -> "炼乳"
        "honey" -> "蜂蜜"
        "butter" -> "无盐黄油"
        "salt" -> "盐"
        "yeastDry" -> "干酵母"
        "yeastFresh" -> "鲜酵母"
        "milkpowder" -> "奶粉"
        "glutflour" -> "糯米粉"
        else -> key
    }

    private fun guessToastCat(key: String, it: JSONObject): String = when {
        it.optBoolean("flour", false) -> "粉类"
        key in listOf("water", "milk", "cream", "egg", "yolk") -> "液体"
        key in listOf("sugar", "honey", "lianru", "condensed") -> "糖与甜味"
        key in listOf("butter", "oil") -> "油脂"
        key in listOf("salt", "yeastDry", "yeastFresh", "yeastGold") -> "盐与酵母"
        else -> "其他"
    }

    fun getString(key: String, def: String = ""): String = prefs.getString(key, def) ?: def
    fun putString(key: String, value: String) = prefs.edit().putString(key, value).apply()
    fun getInt(key: String, def: Int): Int = prefs.getInt(key, def)
    fun putInt(key: String, value: Int) = prefs.edit().putInt(key, value).apply()
    fun getAll(): Map<String, *> = prefs.all

    fun exportAllAsJson(mode: AppMode): String {
        val data = JSONObject()
        val prefix = if (mode == AppMode.CN) "cn_" else "toast_"
        prefs.all.forEach { (k, v) ->
            if (k.startsWith(prefix) || k == "app_mode") {
                data.put(k, v?.toString() ?: "")
            }
        }
        return JSONObject().apply {
            put("app", if (mode == AppMode.CN) "cn_recipe" else "toast_recipe")
            put("exportedAt", System.currentTimeMillis())
            put("data", data)
        }.toString(2)
    }

    fun importFromJson(raw: String): Int {
        val obj = JSONObject(raw)
        val data = obj.optJSONObject("data") ?: obj
        val editor = prefs.edit()
        var count = 0
        data.keys().forEach { k ->
            editor.putString(k, data.optString(k))
            count++
        }
        editor.apply()
        return count
    }
}
