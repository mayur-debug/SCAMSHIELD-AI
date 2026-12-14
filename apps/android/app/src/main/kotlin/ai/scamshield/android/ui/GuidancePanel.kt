package ai.scamshield.android.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.unit.dp
import ai.scamshield.engine.AnalysisResult
import kotlinx.serialization.json.*

@Composable
fun GuidancePanel(model: ScamViewModel, state: ScanUiState, result: AnalysisResult? = null) {
    val language = state.local.settings.language
    val source = model.guidance
    var topic by remember(result?.id) { mutableStateOf(source.topic(result)) }
    var expanded by remember { mutableStateOf(false) }
    val selected = source.topics(language).getValue(topic).jsonObject
    Panel(source.label(language,"title")) {
        Text(source.label(language,"languageLabel"))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("en" to "English","hi" to "हिन्दी","gu" to "ગુજરાતી").forEach { (code,label) -> FilterChip(language == code,{ model.language(code) },label={ Text(label) }) }
        }
        Text(source.label(language,"topicLabel"))
        Box {
            OutlinedButton(onClick = { expanded = true }) { Text(selected.getValue("title").jsonPrimitive.content) }
            DropdownMenu(expanded,{ expanded = false }) {
                source.topics(language).forEach { (key,value) -> DropdownMenuItem(text={ Text(value.jsonObject.getValue("title").jsonPrimitive.content) },onClick={ topic=key; expanded=false }) }
            }
        }
        for (key in listOf("why","verify","protect")) {
            Text(source.label(language,key),style=MaterialTheme.typography.titleSmall)
            Text(selected.getValue(key).jsonPrimitive.content)
        }
        if (result != null) Text(result.indicators.map { it.id }.ifEmpty { listOf(source.label(language,"noMatch")) }.joinToString(" · "),style=MaterialTheme.typography.bodySmall)
        Text(source.label(language,"reportTitle"),style=MaterialTheme.typography.titleSmall)
        Text(source.label(language,"report"))
        Text(source.label(language,"disclaimer"),style=MaterialTheme.typography.bodySmall)
    }
}
