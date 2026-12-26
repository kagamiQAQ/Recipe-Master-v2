package com.recipemaster.compose.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.recipemaster.compose.data.AppMode
import com.recipemaster.compose.data.AppTab
import com.recipemaster.compose.ui.components.FixedSlideHudOverlay
import com.recipemaster.compose.ui.theme.*
import com.recipemaster.compose.vm.RecipeViewModel

@Composable
fun MainScaffold(vm: RecipeViewModel) {
    val ui by vm.ui.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(ui.message) {
        val m = ui.message
        if (!m.isNullOrEmpty()) {
            snackbarHostState.showSnackbar(m, duration = SnackbarDuration.Short)
            vm.clearMessage()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(PaperBg)
    ) {
        Scaffold(
            containerColor = PaperBg,
            snackbarHost = { SnackbarHost(snackbarHostState) },
            topBar = {
                ModeSwitchTopBar(
                    mode = ui.mode,
                    onSelect = { vm.setMode(it) }
                )
            },
            bottomBar = {
                NavigationBar(
                    containerColor = CardBg,
                    tonalElevation = 2.dp
                ) {
                    val items = listOf(
                        Triple(AppTab.RECIPE, "配方", Icons.Default.RestaurantMenu),
                        Triple(AppTab.CATALOG, "目录", Icons.Default.MenuBook),
                        Triple(AppTab.PANTRY, "素材", Icons.Default.Inventory2),
                        Triple(AppTab.STATS, "统计", Icons.Default.BarChart),
                        Triple(AppTab.KCAL, "热量", Icons.Default.LocalFireDepartment),
                        Triple(AppTab.PARAMS, "参数", Icons.Default.Tune)
                    )
                    items.forEach { (tab, label, icon) ->
                        val selected = ui.tab == tab
                        NavigationBarItem(
                            selected = selected,
                            onClick = { vm.setTab(tab) },
                            icon = { Icon(icon, contentDescription = label, modifier = Modifier.size(20.dp)) },
                            label = { Text(label, fontSize = 11.sp, maxLines = 1) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = AmberDeep,
                                selectedTextColor = AmberDeep,
                                indicatorColor = Color(0xFFFFE5D0),
                                unselectedIconColor = SoftInk,
                                unselectedTextColor = SoftInk
                            )
                        )
                    }
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                when (ui.tab) {
                    AppTab.RECIPE -> RecipeEditorScreen(vm = vm, ui = ui)
                    AppTab.CATALOG -> CatalogScreen(vm = vm, ui = ui)
                    AppTab.PANTRY -> PantryScreen(vm = vm, ui = ui)
                    AppTab.STATS -> StatsScreen(ui = ui)
                    AppTab.KCAL -> KcalScreen(ui = ui)
                    AppTab.PARAMS -> ParamsScreen(vm = vm, ui = ui)
                }
            }
        }

        // Fixed floating preview HUD rendered above everything while sliding
        FixedSlideHudOverlay(hud = ui.hud)
    }
}

@Composable
private fun ModeSwitchTopBar(
    mode: AppMode,
    onSelect: (AppMode) -> Unit
) {
    Surface(
        color = PaperBg,
        modifier = Modifier
            .fillMaxWidth()
            .statusBarsPadding()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            AppMode.entries.forEach { item ->
                val active = mode == item
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (active) EspressoColor else BandBg)
                        .clickable { onSelect(item) }
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = item.label,
                        color = if (active) CreamColor else InkColor,
                        fontSize = 14.sp,
                        fontWeight = if (active) FontWeight.Bold else FontWeight.Medium
                    )
                }
            }
        }
    }
}
