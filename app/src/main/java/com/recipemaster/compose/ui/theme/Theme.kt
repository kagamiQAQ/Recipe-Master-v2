package com.recipemaster.compose.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val PaperBg = Color(0xFFF7F1E5)
val CardBg = Color(0xFFFFFCF4)
val BandBg = Color(0xFFF0E6D1)
val InkColor = Color(0xFF2E2821)
val SoftInk = Color(0xFF7A6A58)
val LineColor = Color(0xFFE4DAC3)
val EspressoColor = Color(0xFF2C2620)
val CreamColor = Color(0xFFF4EADA)
val AmberPrimary = Color(0xFFB0552E)
val AmberDeep = Color(0xFF8C3D1C)
val IndigoAccent = Color(0xFF3E5A54)
val MossAccent = Color(0xFF6C7D47)
val WarnColor = Color(0xFFA83A24)
val SlideHighlight = Color(0xFFFFF3DC)

private val RecipeLightColorScheme = lightColorScheme(
    primary = AmberPrimary,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFE5D0),
    onPrimaryContainer = Color(0xFF3A1A0A),
    secondary = IndigoAccent,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFD6E4E0),
    onSecondaryContainer = Color(0xFF142724),
    tertiary = MossAccent,
    background = PaperBg,
    onBackground = InkColor,
    surface = CardBg,
    onSurface = InkColor,
    surfaceVariant = BandBg,
    onSurfaceVariant = SoftInk,
    outline = LineColor,
    error = WarnColor
)

@Composable
fun RecipeMasterTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = RecipeLightColorScheme,
        content = content
    )
}
