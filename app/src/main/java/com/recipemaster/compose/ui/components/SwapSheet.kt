package com.recipemaster.compose.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.recipemaster.compose.ui.theme.*

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SwapSheet(
    sourceName: String,
    sourceGrams: Double,
    candidates: List<PickerOption>,
    onConfirm: (toKey: String, mode: String) -> Unit,
    onDismiss: () -> Unit
) {
    var mode by remember { mutableStateOf("water") }
    var picked by remember { mutableStateOf(candidates.firstOrNull()?.key ?: "") }
    val modes = listOf(
        "water" to "等水",
        "fat" to "等脂",
        "carb" to "等糖/碳",
        "weight" to "等重"
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = CardBg,
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 22.dp)
        ) {
            Text("替换材料：$sourceName", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = InkColor)
            Text("当前克重：${com.recipemaster.compose.data.fmt01(sourceGrams)}g", fontSize = 12.sp, color = SoftInk)
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                modes.forEach { (id, lbl) ->
                    FilterChip(
                        selected = mode == id,
                        onClick = { mode = id },
                        label = { Text(lbl, fontSize = 12.sp) }
                    )
                }
            }
            Spacer(Modifier.height(10.dp))
            candidates.take(10).forEach { opt ->
                val sel = picked == opt.key
                OutlinedButton(
                    onClick = { picked = opt.key },
                    modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = if (sel) SlideHighlight else CardBg
                    )
                ) {
                    Text("${opt.label}（${opt.group}）", color = InkColor, fontSize = 13.sp)
                }
            }
            Spacer(Modifier.height(12.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onDismiss) { Text("取消") }
                Spacer(Modifier.width(8.dp))
                Button(
                    enabled = picked.isNotEmpty(),
                    onClick = {
                        onConfirm(picked, mode)
                        onDismiss()
                    }
                ) { Text("确认替换") }
            }
        }
    }
}
