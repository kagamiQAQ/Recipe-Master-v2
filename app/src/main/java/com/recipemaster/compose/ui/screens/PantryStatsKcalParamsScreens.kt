package com.recipemaster.compose.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.recipemaster.compose.data.*
import com.recipemaster.compose.ui.components.QuickCnIngredientDialog
import com.recipemaster.compose.ui.theme.*
import com.recipemaster.compose.vm.AppUiState
import com.recipemaster.compose.vm.RecipeViewModel

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun PantryScreen(vm: RecipeViewModel, ui: AppUiState) {
    var editingIng by remember { mutableStateOf<CnIngredient?>(null) }

    Column(modifier = Modifier.fillMaxSize().padding(12.dp)) {
        if (ui.mode == AppMode.CN) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("中餐素材库（${ui.cnLib.size} 种 · 长按编辑）", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                TextButton(onClick = {
                    editingIng = CnIngredient(key = "custom_${System.currentTimeMillis()}", name = "新材料", cat = "调味料")
                }) {
                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Text("新增", fontSize = 12.sp)
                }
            }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                items(ui.cnLib.values.toList(), key = { it.key }) { ing ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = CardBg),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth().combinedClickable(
                            onClick = {},
                            onLongClick = { editingIng = ing }
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(ing.name, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                Text(
                                    "${ing.cat} · 碳 ${fmt01(ing.c)} / 蛋 ${fmt01(ing.p)} / 脂 ${fmt01(ing.f)} / 水 ${fmt01(ing.w)}",
                                    fontSize = 11.sp, color = SoftInk
                                )
                            }
                            Text("${fmtInt(ing.kcalPer100())} kcal", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = AmberDeep)
                        }
                    }
                }
            }
        } else {
            Text("烘焙室素材库（${ui.toastLib.size} 种）", fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 8.dp))
            LazyColumn(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                items(ui.toastLib.values.toList(), key = { it.key }) { ing ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = CardBg),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(ing.name, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                Text(
                                    "${ing.cat} · 水 ${fmt01(ing.water)}% / 油 ${fmt01(ing.fat)}% / 碳 ${fmt01(ing.carb)}% / 蛋 ${fmt01(ing.protein)}%",
                                    fontSize = 11.sp, color = SoftInk
                                )
                            }
                            Text("${fmtInt(ing.kcalPer100())} kcal", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = AmberDeep)
                        }
                    }
                }
            }
        }
    }

    editingIng?.let { ing ->
        QuickCnIngredientDialog(
            ingredient = ing,
            onSave = { vm.saveCnIngredient(it) },
            onDismiss = { editingIng = null }
        )
    }
}

@Composable
fun StatsScreen(ui: AppUiState) {
    Column(modifier = Modifier.fillMaxSize().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (ui.mode == AppMode.CN) {
            val st = ui.cnStats
            Text("中餐配方指标统计", fontSize = 16.sp, fontWeight = FontWeight.Bold)
            StatMetricCard("主料总重", "${fmt01(st.mainG)} g")
            StatMetricCard("生料总重 / 预计熟重", "${fmt01(st.rawW)} g / ${fmt01(st.cookedW)} g")
            StatMetricCard("咸度（盐 / 主料）", fmtPct(st.saltPctOnMain))
            StatMetricCard("打水率（液体 / 主料）", fmtPct(st.waterPctOnMain))
            StatMetricCard("总钠含量", "${fmtInt(st.sodiumMg)} mg")
            MacroEnergyBar(st.carbEnergyPct, st.protEnergyPct, st.fatEnergyPct)
        } else {
            val st = ui.toastStats
            Text("烘焙百分比统计", fontSize = 16.sp, fontWeight = FontWeight.Bold)
            StatMetricCard("总粉量", "${fmt01(st.flourG)} g")
            StatMetricCard("面团总重 / 烘烤熟重", "${fmt01(st.totalDoughG)} g / ${fmt01(st.bakedW)} g")
            StatMetricCard("等水含水量", fmtPct(st.hydrationPct))
            StatMetricCard("含糖率 / 含油率", "${fmtPct(st.sugarPct)} / ${fmtPct(st.fatPct)}")
            StatMetricCard("含盐率", fmtPct(st.saltPct))
            MacroEnergyBar(st.carbEnergyPct, st.protEnergyPct, st.fatEnergyPct)
        }
    }
}

@Composable
fun KcalScreen(ui: AppUiState) {
    val totalKcal = if (ui.mode == AppMode.CN) ui.cnStats.totalKcal else ui.toastStats.totalKcal
    val per100 = if (ui.mode == AppMode.CN) ui.cnStats.per100Kcal else ui.toastStats.per100Kcal
    val carbPct = if (ui.mode == AppMode.CN) ui.cnStats.carbEnergyPct else ui.toastStats.carbEnergyPct
    val protPct = if (ui.mode == AppMode.CN) ui.cnStats.protEnergyPct else ui.toastStats.protEnergyPct
    val fatPct = if (ui.mode == AppMode.CN) ui.cnStats.fatEnergyPct else ui.toastStats.fatEnergyPct
    val contrib = if (ui.mode == AppMode.CN) ui.cnStats.contrib else ui.toastStats.contrib

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Card(colors = CardDefaults.cardColors(containerColor = EspressoColor), modifier = Modifier.weight(1f)) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text("整批总热量", fontSize = 11.sp, color = CreamColor.copy(alpha = 0.7f))
                        Text("${fmtInt(totalKcal)} kcal", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = CreamColor)
                    }
                }
                Card(colors = CardDefaults.cardColors(containerColor = AmberPrimary), modifier = Modifier.weight(1f)) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text("每 100g 熟重", fontSize = 11.sp, color = Color.White.copy(alpha = 0.8f))
                        Text("${fmtInt(per100)} kcal", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = Color.White)
                    }
                }
            }
        }
        item {
            MacroEnergyBar(carbPct, protPct, fatPct)
        }
        item {
            Text("热量贡献明细（前 2 名高亮）", fontSize = 13.sp, fontWeight = FontWeight.Bold)
        }
        items(contrib.indices.toList()) { idx ->
            val c = contrib[idx]
            val isTop = idx < 2
            Card(
                colors = CardDefaults.cardColors(containerColor = if (isTop) SlideHighlight else CardBg),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        "${idx + 1}. ${c.name}",
                        fontSize = 13.sp,
                        fontWeight = if (isTop) FontWeight.Bold else FontWeight.Normal,
                        modifier = Modifier.weight(1f)
                    )
                    Text("${fmt01(c.grams)}g · ", fontSize = 12.sp, color = SoftInk)
                    Text(
                        "${fmtInt(c.kcal)} kcal (${fmtPct(c.pct)})",
                        fontSize = 12.sp,
                        fontWeight = if (isTop) FontWeight.Bold else FontWeight.Medium,
                        color = if (isTop) AmberDeep else InkColor
                    )
                }
            }
        }
    }
}

@Composable
fun ParamsScreen(vm: RecipeViewModel, ui: AppUiState) {
    var editingIng by remember { mutableStateOf<CnIngredient?>(null) }
    Column(modifier = Modifier.fillMaxSize().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("参数与营养表管理", fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Text("数据保存在本机 SharedPreferences，可通过「目录」页导出/导入 JSON 备份。", fontSize = 12.sp, color = SoftInk)
        if (ui.mode == AppMode.CN) {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                items(ui.cnLib.values.toList(), key = { it.key }) { ing ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = CardBg),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(ing.name, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                Text("kcal ${fmt01(ing.kcalPer100())} · 碳 ${fmt01(ing.c)} · 蛋 ${fmt01(ing.p)} · 脂 ${fmt01(ing.f)}", fontSize = 11.sp, color = SoftInk)
                            }
                            TextButton(onClick = { editingIng = ing }) { Text("编辑", fontSize = 12.sp) }
                        }
                    }
                }
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                items(ui.toastLib.values.toList(), key = { it.key }) { ing ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = CardBg),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(ing.name, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                Text("kcal ${fmt01(ing.kcalPer100())} · 水 ${fmt01(ing.water)}% · 油 ${fmt01(ing.fat)}%", fontSize = 11.sp, color = SoftInk)
                            }
                        }
                    }
                }
            }
        }
    }
    editingIng?.let { ing ->
        QuickCnIngredientDialog(
            ingredient = ing,
            onSave = { vm.saveCnIngredient(it) },
            onDismiss = { editingIng = null }
        )
    }
}

@Composable
private fun StatMetricCard(label: String, value: String) {
    Card(colors = CardDefaults.cardColors(containerColor = CardBg), shape = RoundedCornerShape(10.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(label, fontSize = 13.sp, color = SoftInk)
            Text(value, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = InkColor)
        }
    }
}

@Composable
private fun MacroEnergyBar(carbPct: Double, protPct: Double, fatPct: Double) {
    Card(colors = CardDefaults.cardColors(containerColor = CardBg), shape = RoundedCornerShape(10.dp)) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                "供能占比 · 碳水 ${fmtPct(carbPct)} / 蛋白 ${fmtPct(protPct)} / 脂肪 ${fmtPct(fatPct)}",
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                color = InkColor
            )
            Row(modifier = Modifier.fillMaxWidth().height(12.dp).clip(RoundedCornerShape(6.dp))) {
                Box(Modifier.weight(carbPct.toFloat().coerceAtLeast(0.01f)).fillMaxHeight().background(AmberPrimary))
                Box(Modifier.weight(protPct.toFloat().coerceAtLeast(0.01f)).fillMaxHeight().background(IndigoAccent))
                Box(Modifier.weight(fatPct.toFloat().coerceAtLeast(0.01f)).fillMaxHeight().background(MossAccent))
            }
        }
    }
}
