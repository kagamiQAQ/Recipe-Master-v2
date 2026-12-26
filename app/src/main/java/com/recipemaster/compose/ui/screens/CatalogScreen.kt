package com.recipemaster.compose.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Upload
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.recipemaster.compose.data.*
import com.recipemaster.compose.ui.theme.*
import com.recipemaster.compose.vm.AppUiState
import com.recipemaster.compose.vm.RecipeViewModel
import java.nio.charset.StandardCharsets

@Composable
fun CatalogScreen(vm: RecipeViewModel, ui: AppUiState) {
    val context = LocalContext.current

    // Native Android Storage Access Framework Export JSON
    val exportLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        if (uri != null) {
            try {
                context.contentResolver.openOutputStream(uri)?.use { os ->
                    os.write(vm.buildExportJson().toByteArray(StandardCharsets.UTF_8))
                }
                vm.showMessage("已导出 JSON 备份文件")
            } catch (e: Exception) {
                vm.showMessage("导出失败：${e.message}")
            }
        }
    }

    // Native Android Storage Access Framework Import JSON
    val importLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            try {
                val raw = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() } ?: ""
                vm.importBackupJson(raw)
            } catch (e: Exception) {
                vm.showMessage("读取失败：${e.message}")
            }
        }
    }

    if (ui.mode == AppMode.CN) {
        val all = remember(ui.cnPresets, ui.cnCustomRecipes) {
            ui.cnPresets.values.toList() + ui.cnCustomRecipes
        }
        val filters = listOf("全部", "丸滑类", "午餐肉灌肠", "馅料类", "炒菜", "蒸菜", "汤羹", "卤味", "凉拌", "自定义")
        val kw = ui.cnCatSearch.trim().lowercase()
        val list = remember(all, ui.cnCatFilter, ui.cnCatSearch, ui.cnCatSort, ui.cnLib) {
            val base = all.filter { r ->
                val matchCat = when (ui.cnCatFilter) {
                    "全部" -> true
                    "自定义" -> r.isCustom
                    else -> r.seasonName == ui.cnCatFilter
                }
                val matchKw = kw.isEmpty() || (r.name + " " + r.seasonName + " " + r.tag).lowercase().contains(kw)
                matchCat && matchKw
            }.map { r -> r to vm.calcCnStatsFor(r, ui.cnLib) }

            when (ui.cnCatSort) {
                "name_asc" -> base.sortedBy { it.first.name }
                "name_desc" -> base.sortedByDescending { it.first.name }
                "kcal_desc" -> base.sortedByDescending { it.second.per100Kcal }
                "kcal_asc" -> base.sortedBy { it.second.per100Kcal }
                "prot_desc" -> base.sortedByDescending { it.second.per100Prot }
                "fat_desc" -> base.sortedByDescending { it.second.per100Fat }
                else -> base
            }
        }

        Column(modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 8.dp)) {
            OutlinedTextField(
                value = ui.cnCatSearch,
                onValueChange = { vm.setCnCatalogQuery(it) },
                placeholder = { Text("搜索中餐配方...", fontSize = 13.sp) },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(
                    "time_desc" to "默认",
                    "name_asc" to "名称↑",
                    "kcal_desc" to "热量↓",
                    "kcal_asc" to "热量↑",
                    "prot_desc" to "蛋白↓",
                    "fat_desc" to "脂肪↓"
                ).forEach { (id, lbl) ->
                    FilterChip(
                        selected = ui.cnCatSort == id,
                        onClick = { vm.setCnCatalogSort(id) },
                        label = { Text(lbl, fontSize = 11.sp) }
                    )
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                filters.forEach { f ->
                    FilterChip(
                        selected = ui.cnCatFilter == f,
                        onClick = { vm.setCnCatalogFilter(f) },
                        label = { Text(f, fontSize = 11.sp) }
                    )
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = { exportLauncher.launch("中餐配方备份.json") },
                    modifier = Modifier.weight(1f).height(36.dp),
                    contentPadding = PaddingValues(0.dp)
                ) {
                    Icon(Icons.Default.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("导出 JSON", fontSize = 12.sp)
                }
                OutlinedButton(
                    onClick = { importLauncher.launch(arrayOf("application/json", "text/*")) },
                    modifier = Modifier.weight(1f).height(36.dp),
                    contentPadding = PaddingValues(0.dp)
                ) {
                    Icon(Icons.Default.Upload, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("导入 JSON", fontSize = 12.sp)
                }
            }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                items(list, key = { it.first.id }) { (r, st) ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = CardBg),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth().clickable { vm.loadCnRecipe(r) }
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(r.name, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = InkColor, modifier = Modifier.weight(1f))
                                Text(
                                    if (r.isCustom) "自 · ${r.seasonName}" else r.seasonName,
                                    fontSize = 11.sp,
                                    color = AmberDeep
                                )
                            }
                            if (r.tag.isNotEmpty()) {
                                Text(r.tag, fontSize = 11.sp, color = SoftInk)
                            }
                            Spacer(Modifier.height(3.dp))
                            Text(
                                "总热量 ${fmtInt(st.totalKcal)} kcal · 约 ${fmtInt(st.per100Kcal)} kcal/100g · 蛋 ${fmt01(st.per100Prot)}g · 脂 ${fmt01(st.per100Fat)}g · 碳 ${fmt01(st.per100Carb)}g",
                                fontSize = 11.sp,
                                color = IndigoAccent
                            )
                        }
                    }
                }
            }
        }
    } else {
        val all = remember(ui.toastPresets, ui.toastCustomRecipes) {
            ui.toastPresets.values.toList() + ui.toastCustomRecipes
        }
        val kw = ui.toastCatSearch.trim().lowercase()
        val list = remember(all, ui.toastCatSearch, ui.toastCatSort, ui.toastLib) {
            val base = all.filter { r ->
                kw.isEmpty() || (r.name + " " + r.tag + " " + r.desc).lowercase().contains(kw)
            }.map { r -> r to vm.calcToastStatsFor(r, ui.toastLib) }

            when (ui.toastCatSort) {
                "name_asc" -> base.sortedBy { it.first.name }
                "name_desc" -> base.sortedByDescending { it.first.name }
                "fat_desc" -> base.sortedByDescending { it.second.fatPct }
                "fat_asc" -> base.sortedBy { it.second.fatPct }
                "sugar_desc" -> base.sortedByDescending { it.second.sugarPct }
                "sugar_asc" -> base.sortedBy { it.second.sugarPct }
                else -> base
            }
        }
        Column(modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 8.dp)) {
            OutlinedTextField(
                value = ui.toastCatSearch,
                onValueChange = { vm.setToastCatalogQuery(it) },
                placeholder = { Text("搜索吐司配方...", fontSize = 13.sp) },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(
                    "time_desc" to "默认",
                    "name_asc" to "名称↑",
                    "fat_desc" to "含油↓",
                    "fat_asc" to "含油↑",
                    "sugar_desc" to "含糖↓",
                    "sugar_asc" to "含糖↑"
                ).forEach { (id, lbl) ->
                    FilterChip(
                        selected = ui.toastCatSort == id,
                        onClick = { vm.setToastCatalogSort(id) },
                        label = { Text(lbl, fontSize = 11.sp) }
                    )
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = { exportLauncher.launch("吐司配方备份.json") },
                    modifier = Modifier.weight(1f).height(36.dp),
                    contentPadding = PaddingValues(0.dp)
                ) {
                    Icon(Icons.Default.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("导出 JSON", fontSize = 12.sp)
                }
                OutlinedButton(
                    onClick = { importLauncher.launch(arrayOf("application/json", "text/*")) },
                    modifier = Modifier.weight(1f).height(36.dp),
                    contentPadding = PaddingValues(0.dp)
                ) {
                    Icon(Icons.Default.Upload, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("导入 JSON", fontSize = 12.sp)
                }
            }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                items(list, key = { it.first.key }) { (r, st) ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = CardBg),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth().clickable { vm.loadToastRecipe(r) }
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(r.name, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = InkColor, modifier = Modifier.weight(1f))
                                Text(r.tag, fontSize = 11.sp, color = AmberDeep)
                            }
                            if (r.desc.isNotEmpty()) {
                                Text(r.desc, fontSize = 11.sp, color = SoftInk)
                            }
                            Spacer(Modifier.height(3.dp))
                            Text(
                                "总热量 ${fmtInt(st.totalKcal)} kcal · ${fmtInt(st.per100Kcal)} kcal/100g · 糖 ${fmtPct(st.sugarPct)} · 油 ${fmtPct(st.fatPct)}",
                                fontSize = 11.sp,
                                color = IndigoAccent
                            )
                        }
                    }
                }
            }
        }
    }
}
