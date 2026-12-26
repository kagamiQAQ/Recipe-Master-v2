package com.recipemaster.compose.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.recipemaster.compose.data.CnIngredient
import com.recipemaster.compose.data.fmt01

@Composable
fun TextPromptDialog(
    title: String,
    label: String,
    initial: String = "",
    onConfirm: (String) -> Unit,
    onDismiss: () -> Unit
) {
    var value by remember { mutableStateOf(initial) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            OutlinedTextField(
                value = value,
                onValueChange = { value = it },
                label = { Text(label) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        },
        confirmButton = {
            Button(onClick = {
                onConfirm(value)
                onDismiss()
            }) { Text("确定") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("取消") }
        }
    )
}

@Composable
fun QuickCnIngredientDialog(
    ingredient: CnIngredient,
    onSave: (CnIngredient) -> Unit,
    onDismiss: () -> Unit
) {
    var name by remember { mutableStateOf(ingredient.name) }
    var carb by remember { mutableStateOf(fmt01(ingredient.c)) }
    var prot by remember { mutableStateOf(fmt01(ingredient.p)) }
    var fat by remember { mutableStateOf(fmt01(ingredient.f)) }
    var water by remember { mutableStateOf(fmt01(ingredient.w)) }
    var kcal by remember { mutableStateOf(fmt01(ingredient.k)) }
    var sodium by remember { mutableStateOf(fmt01(ingredient.na)) }

    fun autoKcal() {
        val c = carb.toDoubleOrNull() ?: 0.0
        val p = prot.toDoubleOrNull() ?: 0.0
        val f = fat.toDoubleOrNull() ?: 0.0
        kcal = fmt01(c * 4.0 + p * 4.0 + f * 9.0)
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("编辑材料：${ingredient.name}") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("名称") }, singleLine = true)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = carb,
                        onValueChange = { carb = it; autoKcal() },
                        label = { Text("碳水") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f), singleLine = true
                    )
                    OutlinedTextField(
                        value = prot,
                        onValueChange = { prot = it; autoKcal() },
                        label = { Text("蛋白") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f), singleLine = true
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = fat,
                        onValueChange = { fat = it; autoKcal() },
                        label = { Text("脂肪") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f), singleLine = true
                    )
                    OutlinedTextField(
                        value = water,
                        onValueChange = { water = it },
                        label = { Text("水分") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f), singleLine = true
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = kcal,
                        onValueChange = { kcal = it },
                        label = { Text("kcal/100g") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f), singleLine = true
                    )
                    OutlinedTextField(
                        value = sodium,
                        onValueChange = { sodium = it },
                        label = { Text("钠 mg") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f), singleLine = true
                    )
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                onSave(
                    ingredient.copy(
                        name = name.trim().ifEmpty { ingredient.name },
                        c = carb.toDoubleOrNull() ?: ingredient.c,
                        p = prot.toDoubleOrNull() ?: ingredient.p,
                        f = fat.toDoubleOrNull() ?: ingredient.f,
                        w = water.toDoubleOrNull() ?: ingredient.w,
                        k = kcal.toDoubleOrNull() ?: ingredient.k,
                        na = sodium.toDoubleOrNull() ?: ingredient.na
                    )
                )
                onDismiss()
            }) { Text("保存") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("取消") }
        }
    )
}
