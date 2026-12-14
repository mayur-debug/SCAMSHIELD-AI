package ai.scamshield.android.ui

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.BackHandler
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.compose.*
import ai.scamshield.engine.AnalysisResult
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScamApp(model: ScamViewModel, state: ScanUiState) {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val destination = entry?.destination?.route ?: "home"
    val lifecycle = LocalLifecycleOwner.current
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (isActive) { model.refresh(); delay(60000) }
        }
    }
    LaunchedEffect(state.sharedNonce) { if (state.sharedNonce > 0) nav.navigate("scan") { launchSingleTop = true } }
    Scaffold(
        topBar = { TopAppBar(title = { Column { Text("ScamShield AI"); Text("Local EN / हिन्दी / ગુજરાતી rules · " + model.engine.spec.version, style = MaterialTheme.typography.labelMedium) } }) },
        bottomBar = {
            NavigationBar {
                listOf("home" to Icons.Default.Home, "scan" to Icons.Default.Search, "history" to Icons.AutoMirrored.Filled.List, "learn" to Icons.Default.Info, "settings" to Icons.Default.Settings).forEach { (route, icon) ->
                    NavigationBarItem(selected = destination == route, onClick = { model.camera(false); nav.navigate(route) { launchSingleTop = true; popUpTo("home") { saveState = true }; restoreState = true } },
                        icon = { Icon(icon, contentDescription = null) }, label = { Text(route.replaceFirstChar { it.uppercase() }) })
                }
            }
        }
    ) { padding ->
        NavHost(nav, startDestination = "home", modifier = Modifier.padding(padding).fillMaxSize()) {
            composable("home") { Screen {
                Text("Detect Scams. Protect Privacy. Stay Secure.", style = MaterialTheme.typography.headlineMedium)
                Text("Analyze selected content on this device. Scores are heuristic warning indicators.")
                Panel("Your saved activity") {
                    Text("Saved scans: " + state.local.history.size)
                    Text("High / very high: " + state.local.history.count { it.category in listOf("high", "very-high") })
                    Text(if (state.local.settings.historyEnabled) "Summary history enabled" else "Summary history off")
                }
                Panel("Quick scan") {
                    scanNames.forEach { (type, name) -> OutlinedButton(onClick = { model.selectType(type); nav.navigate("scan") { launchSingleTop = true } }, modifier = Modifier.fillMaxWidth()) { Text(name) } }
                }
                Panel("Risk distribution") {
                    listOf("low", "moderate", "high", "very-high").forEach { risk -> Text(risk.replace("-", " ") + ": " + state.local.history.count { it.category == risk }) }
                }
                Panel("Scan categories") { scanNames.forEach { (type, name) -> Text(name + ": " + state.local.history.count { it.scanType == type }) } }
                Panel("Recent summaries") { state.local.history.take(5).forEach { Text((scanNames[it.scanType] ?: it.scanType) + " · " + it.score + "/100 · " + it.category) }; if (state.local.history.isEmpty()) Text("Enable history in Settings to populate local analytics.") }
                Notice(state)
            } }
            composable("scan") { ScanScreen(model, state) }
            composable("history") { HistoryScreen(model, state) }
            composable("learn") { Screen {
                GuidancePanel(model,state)
                Text("Fraud awareness", style = MaterialTheme.typography.headlineMedium)
                listOf(
                    "Protect credentials" to "Keep passwords, one-time codes, UPI PINs and banking credentials private.",
                    "Verify recruitment" to "Confirm the vacancy and recruiter using independently found employer contact details. Examine fees and guaranteed-selection claims.",
                    "Check links and payments" to "Read the actual destination or payee before acting. HTTPS and recognizable branding provide limited evidence.",
                    "Pause under pressure" to "Verify urgent requests and threats through an independent trusted channel.",
                    "Review extracted text" to "OCR can misread characters and amounts. Text analysis cannot authenticate signatures, companies or documents.",
                    "Reporting" to "Use the affected service's reporting option and independently find your country's official cybercrime reporting channel."
                ).forEach { (title, text) -> Panel(title) { Text(text) } }
                Text("This guidance uses educational templates. Detection accuracy has not been measured.")
            } }
            composable("settings") { SettingsScreen(model, state) }
        }
    }
}

@Composable
fun Screen(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp), content = content)
}
@Composable
fun Panel(title: String, content: @Composable ColumnScope.() -> Unit) {
    Card(Modifier.fillMaxWidth()) { Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) { Text(title, style = MaterialTheme.typography.titleLarge); content() } }
}
@Composable
fun Notice(state: ScanUiState) {
    if (state.processing) LinearProgressIndicator(Modifier.fillMaxWidth())
    if (state.message.isNotEmpty()) Text(state.message, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive }) }
    state.local.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
}

@Composable
fun ScanScreen(model: ScamViewModel, state: ScanUiState) {
    val context = LocalContext.current
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let(model::loadFile) }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { it?.let { uri -> model.export(uri, csv = false, result = true) } }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        model.camera(granted)
        if (!granted) model.notify("Camera access was denied. You can select a QR image instead.")
    }
    if (state.cameraOpen) {
        BackHandler { model.camera(false) }
        Screen { CameraScanner(model::decodedQr, { model.notify(it); model.camera(false) }); OutlinedButton(onClick = { model.camera(false) }) { Text("Close camera") } }
        return
    }
    Screen {
        Text("Scan content", style = MaterialTheme.typography.headlineMedium)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            scanNames.forEach { (type, name) -> FilterChip(selected = state.type == type, onClick = { model.selectType(type) }, label = { Text(name) }) }
        }
        Panel(scanNames.getValue(state.type) + " analysis") {
            Text("Processing stays on this device. Review extracted content before analysis.")
            val fileType = state.type in listOf("screenshot", "qr", "pdf")
            if (fileType) {
                OutlinedButton(onClick = { picker.launch(if (state.type == "pdf") arrayOf("application/pdf") else arrayOf("image/png", "image/jpeg")) }, enabled = !state.processing) { Text("Choose local file") }
                Text("Up to 5 MB. Images up to 4096 px per side / 8 MP. PDFs up to 20 pages.", style = MaterialTheme.typography.bodySmall)
                TextButton(onClick = model::extractShared, enabled = !state.processing) { Text("Extract shared file") }
            }
            if (state.type == "qr") OutlinedButton(onClick = {
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) model.camera(true)
                else permission.launch(Manifest.permission.CAMERA)
            }) { Text("Scan QR with camera") }
            if (state.type == "email") {
                OutlinedTextField(state.sender, model::sender, label = { Text("Sender mailbox (optional)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                OutlinedTextField(state.replyTo, model::reply, label = { Text("Reply-to mailbox (optional)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
            }
            if (!fileType || state.extracted || state.content.isNotEmpty()) OutlinedTextField(
                value = state.content, onValueChange = model::content,
                label = { Text(if (fileType) "Extracted content" else "Content to analyze") },
                minLines = if (state.type == "url") 2 else 5, maxLines = 10,
                modifier = Modifier.fillMaxWidth(), enabled = !state.processing, readOnly = state.type == "qr",
                keyboardOptions = KeyboardOptions(autoCorrectEnabled = false)
            )
            if (state.type in listOf("screenshot", "pdf") && state.extracted) {
                Text("Check extracted text as")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(state.context == "message", { model.context("message") }, label = { Text("General message") })
                    FilterChip(state.context == "job-offer", { model.context("job-offer") }, label = { Text("Job offer") })
                }
            }
            if (state.details.isNotEmpty()) Text(state.details)
            if (state.type !in listOf("email", "job-offer") && state.context != "job-offer") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Add local ML assessment", modifier = Modifier.weight(1f))
                    Switch(state.modelEnabled, model::modelEnabled, enabled = !state.processing, modifier = Modifier.semantics { contentDescription = "Add local ML assessment" })
                }
                Text("Experimental URL-phishing and English SMS-spam classifiers. The rule score stays unchanged. Spam does not establish fraud.", style = MaterialTheme.typography.bodySmall)
            }
            Button(onClick = model::analyze, enabled = !state.processing && state.content.isNotBlank(), modifier = Modifier.fillMaxWidth()) { Text("Analyze content") }
            if (state.processing) OutlinedButton(onClick = model::cancel) { Text("Cancel processing") }
            TextButton(onClick = model::clear) { Text("Clear inputs and result") }
            Notice(state)
        }
        state.result?.let { result ->
            ResultPanel(result)
            GuidancePanel(model,state,result)
            OutlinedButton(onClick = { export.launch("scamshield-result.json") }) { Text("Export result JSON") }
        }
    }
}
@Composable
fun ResultPanel(result: AnalysisResult) {
    Panel("Analysis result") {
        Text(result.score.toString() + "/100 · " + result.category.replace("-", " ") + " risk indicators", style = MaterialTheme.typography.headlineSmall)
        Text("Heuristic rule-based assessment. Low risk does not guarantee safety.")
        result.modelAssessment?.let { assessment ->
            Text("Local ML assessment", style = MaterialTheme.typography.titleMedium)
            Text(if (assessment.positive) (if (assessment.task == "url-phishing") "Phishing-like URL signal" else "Spam-like SMS signal") else "Below the model alert threshold")
            Text("Experimental classification; neither a safety verdict nor a calibrated fraud probability. Model " + result.modelVersion, style = MaterialTheme.typography.bodySmall)
        }
        if (result.indicators.isEmpty()) Text("The current rules found no matching indicators.")
        result.indicators.forEach { indicator ->
            HorizontalDivider()
            Text(indicator.id.replace("-", " "), style = MaterialTheme.typography.titleMedium)
            Text(indicator.severity.replace("-", " ") + " · +" + indicator.weight)
            Text(indicator.explanation)
        }
        Text("Recommended precautions", style = MaterialTheme.typography.titleMedium)
        (result.recommendedActions.ifEmpty { listOf("Verify unexpected requests through independently found contact details.") }).forEach { Text("• " + it) }
        Text("Limitations", style = MaterialTheme.typography.titleMedium)
        result.limitations.forEach { Text("• " + it, style = MaterialTheme.typography.bodySmall) }
        Text("Engine " + result.engineVersion + " · " + result.analyzedAt, style = MaterialTheme.typography.bodySmall)
        Text("Rule pack " + (result.rulePackVersion ?: "legacy"), style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
fun HistoryScreen(model: ScamViewModel, state: ScanUiState) {
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let(model::import) }
    val json = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { it?.let { uri -> model.export(uri, false) } }
    val csv = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { it?.let { uri -> model.export(uri, true) } }
    var confirming by remember { mutableStateOf(false) }
    Screen {
        Text("Scan history", style = MaterialTheme.typography.headlineMedium)
        Text("Only minimal summaries are saved. " + if (state.local.settings.historyEnabled) "Saving is enabled." else "Saving is off.")
        Text("Retention: " + state.local.settings.retentionDays + " days, applied when the app opens or is active. Up to 200 records.")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { json.launch("scamshield-history.json") }, enabled = state.local.history.isNotEmpty()) { Text("Export JSON") }
            OutlinedButton(onClick = { csv.launch("scamshield-history.csv") }, enabled = state.local.history.isNotEmpty()) { Text("Export CSV") }
        }
        OutlinedButton(onClick = { import.launch(arrayOf("application/json")) }, enabled = state.local.settings.historyEnabled) { Text("Import history JSON") }
        Text("Imports are limited to 256 KB. Unknown fields, duplicate IDs and invalid scores are rejected.", style = MaterialTheme.typography.bodySmall)
        TextButton(onClick = { confirming = true }, enabled = state.local.history.isNotEmpty()) { Text("Clear history") }
        if (state.local.history.isEmpty()) Text("No saved summaries.")
        state.local.history.forEach { scan -> Panel(scanNames[scan.scanType] ?: scan.scanType) {
            Text(scan.score.toString() + "/100 · " + scan.category.replace("-", " "))
            Text(scan.analyzedAt, style = MaterialTheme.typography.bodySmall)
            Text(scan.indicatorIds.joinToString(", ").ifEmpty { "No matching indicators" }, style = MaterialTheme.typography.bodySmall)
            TextButton(onClick = { model.delete(scan.id) }) { Text("Delete scan") }
        } }
        Notice(state)
    }
    if (confirming) AlertDialog(onDismissRequest = { confirming = false }, title = { Text("Clear saved history?") }, text = { Text("This deletes the saved summaries on this device.") },
        confirmButton = { TextButton(onClick = { model.clearHistory(); confirming = false }) { Text("Delete history") } },
        dismissButton = { TextButton(onClick = { confirming = false }) { Text("Cancel") } })
}
@Composable
fun SettingsScreen(model: ScamViewModel, state: ScanUiState) {
    val settings = state.local.settings
    var confirming by remember { mutableStateOf(false) }
    val rulesImport = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let(model::importRules) }
    Screen {
        Text("Privacy settings", style = MaterialTheme.typography.headlineMedium)
        Panel("Signed offline rule updates") {
            Text(state.ruleStatus)
            Text("Import a signed rule file (128 KiB maximum). Signature, integrity, compatibility, dates and release sequence are verified locally. No download or upload occurs.")
            OutlinedButton(onClick = { rulesImport.launch(arrayOf("application/json", "application/octet-stream")) }) { Text("Import signed rule file") }
            OutlinedButton(onClick = model::restoreRules) { Text("Restore bundled rules") }
            Text("Restoring bundled rules preserves rollback protection. Full data deletion removes the update and sequence record.", style = MaterialTheme.typography.bodySmall)
        }
        Panel("Local history") {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Save future summaries", modifier = Modifier.weight(1f))
                Switch(settings.historyEnabled, { model.settings(it, settings.retentionDays, settings.theme) }, modifier = Modifier.semantics { contentDescription = "Save future summaries" })
            }
            Text("History starts off. Turning it off stops new saves and keeps existing summaries until deletion or expiry.")
            Text("Retention")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(7,30,90).forEach { days -> FilterChip(settings.retentionDays == days, { model.settings(settings.historyEnabled, days, settings.theme) }, label = { Text(days.toString() + " days") }) }
            }
            Text("History uses an Android Keystore key and encrypted internal JSON files. Device backups are disabled.", style = MaterialTheme.typography.bodySmall)
        }
        Panel("Appearance") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("system","dark","light").forEach { theme -> FilterChip(settings.theme == theme, { model.settings(settings.historyEnabled, settings.retentionDays, theme) }, label = { Text(theme.replaceFirstChar { it.uppercase() }) }) }
            }
        }
        Panel("Clear application data") {
            Text("Delete summaries, preferences, the history encryption key and temporary documents. Current scan content is cleared.")
            OutlinedButton(onClick = { confirming = true }) { Text("Clear all application data") }
        }
        Panel("About") {
            Text("ScamShield AI · Android MVP")
            Text("Engine " + model.engine.spec.version + " uses English rules and initial Hindi/Gujarati phrase rules with uncalibrated scores. OCR is English only. Optional URL/SMS classifiers are bundled for local use.")
            Text("Android native code has no network permission. Detection accuracy and multilingual performance have not been measured.")
        }
        Notice(state)
    }
    if (confirming) AlertDialog(onDismissRequest = { confirming = false }, title = { Text("Delete application data?") }, text = { Text("Export any summaries you want to keep first.") },
        confirmButton = { TextButton(onClick = { model.clearAll(); confirming = false }) { Text("Delete application data") } },
        dismissButton = { TextButton(onClick = { confirming = false }) { Text("Cancel") } })
}
