package com.recipemaster.compose.ui.components

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.recipemaster.compose.ui.theme.*

data class PickerOption(
    val key: String,
    val label: String,
    val group: String,
    val subtitle: String = ""
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun CategoryPickerSheet(
    title: String,
    options: List<PickerOption>,
    selectedKey: String? = null,
    onSelect: (PickerOption) -> Unit,
    onDismiss: () -> Unit
) {
    var query by remember { mutableStateOf("") }
    val filtered = remember(options, query) {
        val kw = query.trim().lowercase()
        if (kw.isEmpty()) options
        else options.filter {
            it.label.lowercase().contains(kw) || it.group.lowercase().contains(kw)
        }
    }
    val grouped = remember(filtered) { filtered.groupBy { it.group } }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = CardBg,
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 520.dp)
                .padding(horizontal = 16.dp)
                .padding(bottom = 16.dp)
        ) {
            Text(title, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = InkColor)
            Spacer(Modifier.height(10.dp))
            if (options.size > 6) {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = { Text("搜索材料或分类...", fontSize = 13.sp) },
                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
            }
            LazyColumn(modifier = Modifier.fillMaxWidth()) {
                grouped.forEach { (group, itemsInGroup) ->
                    stickyHeader {
                        Text(
                            text = group,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = AmberDeep,
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(BandBg)
                                .padding(horizontal = 10.dp, vertical = 5.dp)
                        )
                    }
                    items(itemsInGroup, key = { it.key }) { opt ->
                        val active = opt.key == selectedKey
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (active) SlideHighlight else CardBg)
                                .clickable {
                                    onSelect(opt)
                                    onDismiss()
                                }
                                .padding(horizontal = 12.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    opt.label,
                                    fontSize = 14.sp,
                                    fontWeight = if (active) FontWeight.Bold else FontWeight.Normal,
                                    color = InkColor
                                )
                                if (opt.subtitle.isNotEmpty()) {
                                    Text(opt.subtitle, fontSize = 11.sp, color = SoftInk)
                                }
                            }
                            if (active) {
                                Icon(Icons.Default.Check, contentDescription = null, tint = AmberPrimary)
                            }
                        }
                    }
                }
            }
        }
    }
}
