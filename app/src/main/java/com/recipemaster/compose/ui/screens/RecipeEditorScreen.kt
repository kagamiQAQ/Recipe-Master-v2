package com.recipemaster.compose.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.BookmarkAdd
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.recipemaster.compose.data.*
import com.recipemaster.compose.ui.components.*
import com.recipemaster.compose.ui.theme.*
import com.recipemaster.compose.vm.AppUiState
import com.recipemaster.compose.vm.RecipeViewModel

@Composable
fun RecipeEditorScreen(vm: RecipeViewModel, ui: AppUiState) {
    if (ui.mode == AppMode.CN) {
        CnRecipeEditor(vm, ui)
    } else {
        ToastRecipeEditor(vm, ui)
    }
}

@Composable
private fun CnRecipeEditor(vm: RecipeViewModel, ui: AppUiState) {
    val cur = ui.cnCurrent
    val st = ui.cnStats
    var showAddPicker by remember { mutableStateOf(false) }
    var swapIndex by remember { mutableStateOf<Int?>(null) }
    var showSaveDialog by remember { mutableStateOf(false) }
    var cookedText by remember(cur.cookedW) { mutableStateOf(if (cur.cookedW > 0) fmt01(cur.cookedW) else "") }
    var portionsText by remember(ui.cnPortions) { mutableStateOf(ui.cnPortions.toString()) }

    val pickerOptions = remember(ui.cnLib, ui.cnCatOrder) {
        ui.cnLib.values.sortedBy { ui.cnCatOrder.indexOf(it.cat).takeIf { i -> i >= 0 } ?: 99 }.map {
            PickerOption(it.key, it.name, it.cat, "${fmt01(it.kcalPer100())} kcal/100g")
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        // Hero card
        item {
            Surface(
                color = EspressoColor,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text("RECIPE MASTER · 中餐配方", fontSize = 10.sp, color = CreamColor.copy(alpha = 0.7f))
                    Spacer(Modifier.height(2.dp))
                    Text(cur.name, fontSize = 20.sp, fontWeight = FontWeight.Bold, color = CreamColor)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "主料 ${fmtInt(st.mainG)}g · 生料 ${fmtInt(st.rawW)}g · 熟重 ${fmtInt(st.cookedW)}g · ${fmtInt(st.per100Kcal)} kcal/100g",
                        fontSize = 12.sp,
                        color = CreamColor.copy(alpha = 0.85f)
                    )
                }
            }
        }

        // Toolbar: Ratio buttons + Ratio Lock (default checked) + Save / Reset
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = CardBg),
                shape = RoundedCornerShape(12.dp)
            ) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(
                                checked = ui.cnRatioLock,
                                onCheckedChange = { vm.toggleCnRatioLock(it) }
                            )
                            Text("比例锁（改任一项等比联动）", fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                        Row {
                            IconButton(onClick = { showSaveDialog = true }, modifier = Modifier.size(34.dp)) {
                                Icon(Icons.Default.BookmarkAdd, contentDescription = "存进目录", tint = AmberPrimary)
                            }
                            IconButton(onClick = { vm.resetCnToBlank() }, modifier = Modifier.size(34.dp)) {
                                Icon(Icons.Default.RestartAlt, contentDescription = "重置空白", tint = SoftInk)
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(0.5 to "0.5×", 1.5 to "1.5×", 2.0 to "2×").forEach { (factor, label) ->
                            OutlinedButton(
                                onClick = { vm.scaleCnByFactor(factor) },
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                modifier = Modifier.height(32.dp)
                            ) {
                                Text(label, fontSize = 12.sp)
                            }
                        }
                        Spacer(Modifier.weight(1f))
                        TextButton(
                            onClick = { showAddPicker = true },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            modifier = Modifier.height(32.dp)
                        ) {
                            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(2.dp))
                            Text("加材料", fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        // Cooked weight & portion count
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = CardBg),
                shape = RoundedCornerShape(12.dp)
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = cookedText,
                        onValueChange = {
                            cookedText = it
                            it.toDoubleOrNull()?.let { w -> vm.setCnCookedWeight(w) }
                        },
                        label = { Text("熟重 g", fontSize = 12.sp) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = portionsText,
                        onValueChange = {
                            portionsText = it
                            it.toIntOrNull()?.let { p -> if (p >= 1) vm.setCnPortions(p) }
                        },
                        label = { Text("分装份数", fontSize = 12.sp) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f)
                    )
                    Column(horizontalAlignment = Alignment.End) {
                        Text("每份约", fontSize = 11.sp, color = SoftInk)
                        Text(
                            "${fmtInt(st.totalKcal / ui.cnPortions)} kcal",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = AmberDeep
                        )
                    }
                }
            }
        }

        // Ingredient hint
        item {
            Text(
                "食材清单（长按整行左右滑动调克数，最小步进 1g）",
                fontSize = 12.sp,
                color = SoftInk,
                modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp)
            )
        }

        itemsIndexed(cur.items, key = { idx, it -> "${it.key}_$idx" }) { idx, it ->
            val ing = ui.cnLib[it.key]
            val kcal = (ing?.kcalPer100() ?: 0.0) * it.g / 100.0
            SlideAdjustRow(
                label = it.name,
                subtitle = if (kcal > 0) "约 ${fmtInt(kcal)} kcal" else null,
                grams = it.g,
                badgeText = it.stage,
                onGramsChange = { g -> vm.updateCnItemGrams(idx, g) },
                onHudStart = { lbl, v, u, cx, by -> vm.showHud(lbl, v, u, cx, by) },
                onHudUpdate = { v -> vm.updateHudValue(v) },
                onHudEnd = { vm.hideHud() },
                onSwapClick = { swapIndex = idx },
                onDeleteClick = { vm.removeCnItem(idx) }
            )
        }

        // Steps
        if (cur.steps.isNotEmpty()) {
            item {
                Spacer(Modifier.height(4.dp))
                Text("操作步骤", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = InkColor)
            }
            itemsIndexed(cur.steps) { i, step ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = CardBg),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(10.dp)) {
                        Text(
                            "${i + 1}. ${step.title}" + if (step.time.isNotEmpty()) " · ${step.time}" else "",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = AmberDeep
                        )
                        if (step.desc.isNotEmpty()) {
                            Spacer(Modifier.height(2.dp))
                            Text(step.desc, fontSize = 12.sp, color = InkColor)
                        }
                    }
                }
            }
        }
    }

    if (showAddPicker) {
        CategoryPickerSheet(
            title = "添加食材",
            options = pickerOptions,
            onSelect = { opt -> vm.addCnItem(opt.key, 0.0, ui.cnLib[opt.key]?.stage ?: "后加") },
            onDismiss = { showAddPicker = false }
        )
    }

    swapIndex?.let { idx ->
        val src = cur.items.getOrNull(idx)
        if (src != null) {
            val candKeys = ui.cnSubst[src.key] ?: emptyList()
            val cands = (if (candKeys.isNotEmpty()) candKeys else ui.cnLib.keys.filter { it != src.key }.take(8))
                .mapNotNull { ui.cnLib[it] }
                .map { PickerOption(it.key, it.name, it.cat) }
            SwapSheet(
                sourceName = src.name,
                sourceGrams = src.g,
                candidates = cands,
                onConfirm = { toKey, mode -> vm.swapCnItem(idx, toKey, mode) },
                onDismiss = { swapIndex = null }
            )
        }
    }

    if (showSaveDialog) {
        TextPromptDialog(
            title = "存为新配方进目录",
            label = "配方名称",
            initial = cur.name,
            onConfirm = { vm.saveCurrentCnToCatalog(it) },
            onDismiss = { showSaveDialog = false }
        )
    }
}

@Composable
private fun ToastRecipeEditor(vm: RecipeViewModel, ui: AppUiState) {
    val cur = ui.toastCurrent
    val st = ui.toastStats
    var showAddPicker by remember { mutableStateOf(false) }
    var extraPrefId by remember { mutableStateOf<String?>(null) }
    var swapIndex by remember { mutableStateOf<Int?>(null) }
    var showSaveDialog by remember { mutableStateOf(false) }

    val pickerOptions = remember(ui.toastLib, ui.toastCatOrder) {
        ui.toastLib.values.sortedBy { ui.toastCatOrder.indexOf(it.cat).takeIf { i -> i >= 0 } ?: 99 }.map {
            PickerOption(it.key, it.name, it.cat, "${fmt01(it.kcalPer100())} kcal/100g")
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        // Hero card
        item {
            Surface(
                color = EspressoColor,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text("烘焙室 · 吐司配方 V4", fontSize = 10.sp, color = CreamColor.copy(alpha = 0.7f))
                    Spacer(Modifier.height(2.dp))
                    Text(cur.name, fontSize = 20.sp, fontWeight = FontWeight.Bold, color = CreamColor)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "总粉 ${fmtInt(st.flourG)}g · 面团 ${fmtInt(st.totalDoughG)}g · 含水 ${fmtPct(st.hydrationPct)} · ${fmtInt(st.per100Kcal)} kcal/100g",
                        fontSize = 12.sp,
                        color = CreamColor.copy(alpha = 0.85f)
                    )
                }
            }
        }

        // Toolbar with Ratio Lock default checked
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = CardBg),
                shape = RoundedCornerShape(12.dp)
            ) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(
                                checked = ui.toastRatioLock,
                                onCheckedChange = { vm.toggleToastRatioLock(it) }
                            )
                            Text("比例锁（改任一项整方缩放）", fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                        IconButton(onClick = { showSaveDialog = true }, modifier = Modifier.size(34.dp)) {
                            Icon(Icons.Default.BookmarkAdd, contentDescription = "存进目录", tint = AmberPrimary)
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(0.5 to "0.5×", 1.5 to "1.5×", 2.0 to "2×").forEach { (factor, label) ->
                            OutlinedButton(
                                onClick = { vm.scaleToastByFactor(factor) },
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                modifier = Modifier.height(32.dp)
                            ) { Text(label, fontSize = 12.sp) }
                        }
                        Spacer(Modifier.weight(1f))
                        TextButton(
                            onClick = { showAddPicker = true },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            modifier = Modifier.height(32.dp)
                        ) {
                            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(2.dp))
                            Text("加材料", fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        // Pre-ferments (compact cards with unified top-right × and collapsible ＋添加材料)
        item {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("种面（汤种 / 烫种 / 波兰种 / 中种）", fontSize = 12.sp, color = SoftInk, fontWeight = FontWeight.Bold)
                TextButton(
                    onClick = { vm.addToastPreferment("tangzhong") },
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                    modifier = Modifier.height(28.dp)
                ) { Text("＋ 加种面", fontSize = 12.sp) }
            }
        }

        itemsIndexed(cur.prefs, key = { _, p -> p.id }) { _, pref ->
            Card(
                colors = CardDefaults.cardColors(containerColor = BandBg.copy(alpha = 0.6f)),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth().border(1.dp, LineColor, RoundedCornerShape(10.dp))
            ) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            ui.toastKindLabels[pref.kind] ?: pref.kind,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = AmberDeep
                        )
                        Spacer(Modifier.weight(1f))
                        IconButton(
                            onClick = { vm.removeToastPreferment(pref.id) },
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(Icons.Default.Close, contentDescription = "删除种面", tint = SoftInk, modifier = Modifier.size(16.dp))
                        }
                    }
                    SlideAdjustRow(
                        label = ui.toastLib[pref.flourKey]?.name ?: "粉类",
                        grams = pref.flourG,
                        onGramsChange = { vm.updatePrefermentField(pref.id, "flour", it) },
                        onHudStart = { l, v, u, cx, by -> vm.showHud(l, v, u, cx, by) },
                        onHudUpdate = { vm.updateHudValue(it) },
                        onHudEnd = { vm.hideHud() }
                    )
                    SlideAdjustRow(
                        label = ui.toastLib[pref.liqKey]?.name ?: "液体",
                        grams = pref.liqG,
                        onGramsChange = { vm.updatePrefermentField(pref.id, "liq", it) },
                        onHudStart = { l, v, u, cx, by -> vm.showHud(l, v, u, cx, by) },
                        onHudUpdate = { vm.updateHudValue(it) },
                        onHudEnd = { vm.hideHud() }
                    )
                    if (pref.yeastG > 0.0 || pref.kind == "poolish" || pref.kind == "sponge") {
                        SlideAdjustRow(
                            label = ui.toastLib[pref.yeastKey]?.name ?: "干酵母",
                            grams = pref.yeastG,
                            onGramsChange = { vm.updatePrefermentField(pref.id, "yeast", it) },
                            onHudStart = { l, v, u, cx, by -> vm.showHud(l, v, u, cx, by) },
                            onHudUpdate = { vm.updateHudValue(it) },
                            onHudEnd = { vm.hideHud() }
                        )
                    }
                    pref.extras.forEach { ex ->
                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(CardBg).padding(horizontal = 8.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("${ex.name} ${fmt01(ex.g)}g", fontSize = 12.sp, modifier = Modifier.weight(1f))
                            IconButton(
                                onClick = { vm.removePrefermentExtra(pref.id, ex.id) },
                                modifier = Modifier.size(24.dp)
                            ) {
                                Icon(Icons.Default.Close, contentDescription = "移除", modifier = Modifier.size(14.dp), tint = SoftInk)
                            }
                        }
                    }
                    TextButton(
                        onClick = { extraPrefId = pref.id },
                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp),
                        modifier = Modifier.height(28.dp)
                    ) { Text("＋ 添加材料", fontSize = 12.sp) }
                }
            }
        }

        // Main dough items
        item {
            Text(
                "主面材料（长按整行左右滑动调克数）",
                fontSize = 12.sp,
                color = SoftInk,
                modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp)
            )
        }

        itemsIndexed(cur.items, key = { _, it -> it.id }) { idx, it ->
            val ing = ui.toastLib[it.p]
            val kcal = (ing?.kcalPer100() ?: 0.0) * it.g / 100.0
            SlideAdjustRow(
                label = it.name.ifEmpty { ing?.name ?: it.p },
                subtitle = it.note.ifEmpty { if (kcal > 0) "约 ${fmtInt(kcal)} kcal" else null },
                grams = it.g,
                badgeText = it.cat,
                onGramsChange = { g -> vm.updateToastItemGrams(idx, g) },
                onHudStart = { l, v, u, cx, by -> vm.showHud(l, v, u, cx, by) },
                onHudUpdate = { vm.updateHudValue(it) },
                onHudEnd = { vm.hideHud() },
                onSwapClick = { swapIndex = idx },
                onDeleteClick = { vm.removeToastItem(idx) }
            )
        }
    }

    if (showAddPicker) {
        CategoryPickerSheet(
            title = "添加主面材料",
            options = pickerOptions,
            onSelect = { opt -> vm.addToastItem(opt.key, 10.0) },
            onDismiss = { showAddPicker = false }
        )
    }

    extraPrefId?.let { pid ->
        CategoryPickerSheet(
            title = "种面添加材料",
            options = pickerOptions,
            onSelect = { opt -> vm.addPrefermentExtra(pid, opt.key, 10.0) },
            onDismiss = { extraPrefId = null }
        )
    }

    swapIndex?.let { idx ->
        val src = cur.items.getOrNull(idx)
        if (src != null) {
            val candKeys = ui.toastSubst[src.p] ?: emptyList()
            val cands = (if (candKeys.isNotEmpty()) candKeys else ui.toastLib.keys.filter { it != src.p }.take(8))
                .mapNotNull { ui.toastLib[it] }
                .map { PickerOption(it.key, it.name, it.cat) }
            SwapSheet(
                sourceName = src.name,
                sourceGrams = src.g,
                candidates = cands,
                onConfirm = { toKey, mode -> vm.swapToastItem(idx, toKey, mode) },
                onDismiss = { swapIndex = null }
            )
        }
    }

    if (showSaveDialog) {
        TextPromptDialog(
            title = "存进烘焙室目录",
            label = "配方名称",
            initial = cur.name,
            onConfirm = { vm.saveCurrentToastToCatalog(it) },
            onDismiss = { showSaveDialog = false }
        )
    }
}
