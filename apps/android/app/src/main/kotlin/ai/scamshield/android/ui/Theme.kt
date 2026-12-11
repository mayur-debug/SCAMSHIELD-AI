package ai.scamshield.android.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

@Composable
fun ScamTheme(theme: String, content: @Composable () -> Unit) {
    val dark = theme == "dark" || theme == "system" && isSystemInDarkTheme()
    val colors = if (dark) darkColorScheme(
        primary = Color(0xFF71E3F6), background = Color(0xFF0B1120), surface = Color(0xFF121C2E),
        onBackground = Color(0xFFF1F6FF), onSurface = Color(0xFFF1F6FF), secondary = Color(0xFFA6B6CE)
    ) else lightColorScheme(primary = Color(0xFF00657D), background = Color(0xFFF0F5FB), surface = Color.White, onBackground = Color(0xFF10233C), onSurface = Color(0xFF10233C))
    MaterialTheme(colorScheme = colors, content = content)
}
