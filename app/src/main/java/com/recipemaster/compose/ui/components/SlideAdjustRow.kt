package com.recipemaster.compose.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.recipemaster.compose.data.SlideHudState
import com.recipemaster.compose.data.fmt01
import com.recipemaster.compose.ui.theme.*
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Ingredient row with long-press (260ms) horizontal slide-to-adjust.
 * Right = increase, Left = decrease, min step = 1, min value = 1.
 * Preview HUD is anchored FIXED ~2 row-heights above the sliding row.
 */
@Composable
fun SlideAdjustRow(
    label: String,
    subtitle: String? = null,
    grams: Double,
    badgeText: String? = null,
    unit: String = "g",
    step: Double = 1.0,
    minValue: Double = 1.0,
    onGramsChange: (Double) -> Unit,
    onHudStart: (String, Double, String, Float, Float) -> Unit,
    onHudUpdate: (Double) -> Unit,
    onHudEnd: () -> Unit,
    onSwapClick: (() -> Unit)? = null,
    onDeleteClick: (() -> Unit)? = null
) {
    val haptic = LocalHapticFeedback.current
    var sliding by remember { mutableStateOf(false) }
    var textVal by remember(grams) { mutableStateOf(fmt01(grams)) }
    var rowCenterX by remember { mutableFloatStateOf(0f) }
    var rowTopY by remember { mutableFloatStateOf(0f) }
    var rowHeight by remember { mutableFloatStateOf(120f) }

    val currentGrams by rememberUpdatedState(grams)
    val safeStep = max(1.0, step)

    val bg = if (sliding) SlideHighlight else CardBg
    val borderCol = if (sliding) AmberPrimary.copy(alpha = 0.65f) else LineColor

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .onGloballyPositioned { coords ->
                val pos = coords.positionInRoot()
                rowCenterX = pos.x + coords.size.width / 2f
                rowTopY = pos.y
                rowHeight = coords.size.height.toFloat()
            }
            .clip(RoundedCornerShape(10.dp))
            .background(bg)
            .border(1.dp, borderCol, RoundedCornerShape(10.dp))
            .pointerInput(label, safeStep, minValue) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    val startX = down.position.x
                    val startY = down.position.y
                    var movedBeforeArm = false

                    val longPressed = withTimeoutOrNull(260L) {
                        while (true) {
                            val event = awaitPointerEvent()
                            val change = event.changes.firstOrNull { it.id == down.id } ?: return@withTimeoutOrNull false
                            if (!change.pressed) return@withTimeoutOrNull false
                            val dx = change.position.x - startX
                            val dy = change.position.y - startY
                            if (abs(dx) > 12f || abs(dy) > 12f) {
                                movedBeforeArm = true
                                return@withTimeoutOrNull false
                            }
                        }
                        @Suppress("UNREACHABLE_CODE")
                        false
                    }

                    if (longPressed == null && !movedBeforeArm) {
                        sliding = true
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        val startVal = max(minValue, currentGrams)
                        val hudBottom = max(180f, rowTopY - rowHeight.coerceIn(90f, 150f) * 2f)
                        onHudStart(label, startVal, unit, rowCenterX, hudBottom)
                        var lastVal = startVal

                        while (true) {
                            val event = awaitPointerEvent()
                            val change = event.changes.firstOrNull { it.id == down.id } ?: break
                            if (!change.pressed) break
                            change.consume()
                            val dx = change.position.x - startX
                            val deltaSteps = (dx / 18f).roundToInt()
                            val nextVal = max(minValue, ((startVal + deltaSteps * safeStep) * 10.0).roundToInt() / 10.0)
                            if (nextVal != lastVal) {
                                lastVal = nextVal
                                onGramsChange(nextVal)
                                onHudUpdate(nextVal)
                            }
                        }
                        sliding = false
                        onHudEnd()
                    }
                }
            }
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (!badgeText.isNullOrEmpty()) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(BandBg)
                    .padding(horizontal = 6.dp, vertical = 2.dp)
            ) {
                Text(badgeText, fontSize = 11.sp, color = SoftInk, fontWeight = FontWeight.Medium)
            }
            Spacer(Modifier.width(6.dp))
        }

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = label,
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium,
                color = InkColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (!subtitle.isNullOrEmpty()) {
                Text(
                    text = subtitle,
                    fontSize = 11.sp,
                    color = SoftInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }

        Spacer(Modifier.width(6.dp))

        BasicTextField(
            value = textVal,
            onValueChange = { raw ->
                textVal = raw
                raw.toDoubleOrNull()?.let { v ->
                    if (v >= 0.1) onGramsChange(v)
                }
            },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            textStyle = TextStyle(
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = if (sliding) AmberDeep else InkColor,
                textAlign = TextAlign.End
            ),
            modifier = Modifier
                .width(62.dp)
                .clip(RoundedCornerShape(7.dp))
                .background(if (sliding) Color.White else PaperBg)
                .border(1.dp, borderCol, RoundedCornerShape(7.dp))
                .padding(horizontal = 6.dp, vertical = 5.dp)
        )

        Text(" $unit", fontSize = 12.sp, color = SoftInk)

        if (onSwapClick != null) {
            IconButton(onClick = onSwapClick, modifier = Modifier.size(30.dp)) {
                Icon(Icons.Default.SwapHoriz, contentDescription = "替换", tint = IndigoAccent, modifier = Modifier.size(18.dp))
            }
        }
        if (onDeleteClick != null) {
            IconButton(onClick = onDeleteClick, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Default.Close, contentDescription = "删除", tint = SoftInk, modifier = Modifier.size(16.dp))
            }
        }
    }
}

@Composable
fun FixedSlideHudOverlay(hud: SlideHudState) {
    if (!hud.visible) return
    Box(modifier = Modifier.fillMaxSize()) {
        Surface(
            color = Color(0xF03B2413),
            shape = RoundedCornerShape(16.dp),
            shadowElevation = 10.dp,
            modifier = Modifier.offset {
                IntOffset(
                    x = (hud.centerX - 170f).roundToInt().coerceAtLeast(16),
                    y = (hud.bottomY - 110f).roundToInt().coerceAtLeast(80)
                )
            }
        ) {
            Column(
                modifier = Modifier
                    .widthIn(min = 110.dp, max = 200.dp)
                    .padding(horizontal = 16.dp, vertical = 7.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    hud.label,
                    color = Color(0xFFF3D9B1),
                    fontSize = 11.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        hud.valueText,
                        color = Color(0xFFFFFBF1),
                        fontSize = 26.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                    Spacer(Modifier.width(3.dp))
                    Text(
                        hud.unit,
                        color = Color(0xFFF3D9B1),
                        fontSize = 13.sp,
                        modifier = Modifier.padding(bottom = 4.dp)
                    )
                }
            }
        }
    }
}
