package ai.scamshield.android.ui

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import ai.scamshield.android.ScamApplication
import ai.scamshield.android.data.*
import ai.scamshield.engine.*
import java.net.URI
import java.net.URLDecoder
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*

data class ScanUiState(
    val type: String = "url", val content: String = "", val sender: String = "", val replyTo: String = "",
    val context: String = "message", val extracted: Boolean = false, val details: String = "",
    val limitations: List<String> = emptyList(), val result: AnalysisResult? = null,
    val processing: Boolean = false, val cameraOpen: Boolean = false, val message: String = "",
    val error: String? = null, val local: LocalState = LocalState(), val sharedNonce: Int = 0,
    val modelEnabled: Boolean = false,
    val ruleStatus: String = "Bundled rules active."
)
val scanNames = linkedMapOf("url" to "URL", "message" to "Message", "email" to "Email", "job-offer" to "Job offer", "screenshot" to "Screenshot", "qr" to "QR code", "pdf" to "PDF")
class ScamViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as ScamApplication
    val engine = app.engine
    val guidance = app.guidance
    private val repository = app.repository
    private val files = app.fileProcessor
    private val mutableState = MutableStateFlow(ScanUiState())
    val state: StateFlow<ScanUiState> = mutableState.asStateFlow()
    private var operation: Job? = null
    private var generation = 0
    private var pendingUri: Uri? = null
    init {
        viewModelScope.launch { repository.state.collect { local -> mutableState.update { it.copy(local = local) } } }
        refresh()
    }
    fun refresh() { viewModelScope.launch { runCatching { repository.refresh(); val rules = app.ruleRepository.active(); mutableState.update { it.copy(ruleStatus="${rules.status} Pack ${rules.pack.version} · sequence ${rules.sequence ?: "unavailable"}") } } } }
    fun content(value: String) { if (value.length <= if (state.value.type in listOf("url", "qr")) 8192 else 20000) mutableState.update { it.copy(content = value, result = null) } }
    fun sender(value: String) { if (value.length <= 320) mutableState.update { it.copy(sender = value) } }
    fun reply(value: String) { if (value.length <= 320) mutableState.update { it.copy(replyTo = value) } }
    fun context(value: String) { mutableState.update { it.copy(context = value) } }
    fun modelEnabled(enabled: Boolean) { mutableState.update { it.copy(modelEnabled = enabled, result = null) } }
    fun selectType(type: String) {
        require(type in scanNames)
        cancel()
        if (type !in listOf("qr", "screenshot")) pendingUri = null
        mutableState.update { ScanUiState(type = type, local = it.local, sharedNonce = it.sharedNonce) }
    }
    fun clear() {
        cancel(); pendingUri = null
        mutableState.update { ScanUiState(type = it.type, local = it.local, sharedNonce = it.sharedNonce) }
    }
    fun cancel() { generation++; operation?.cancel(); mutableState.update { it.copy(processing = false, cameraOpen = false, message = "Processing cancelled.") } }
    fun camera(open: Boolean) { mutableState.update { it.copy(cameraOpen = open, error = null) } }
    fun notify(message: String) { mutableState.update { it.copy(message = message) } }
    fun decodedQr(text: String) {
        try {
            require(text.isNotBlank() && text.length <= 8192)
            val details = qrDetails(text)
            mutableState.update { it.copy(type = "qr", content = text, cameraOpen = false, extracted = true, details = details, result = null, limitations = listOf("A QR payload was decoded locally. Its destination and recipient have not been verified."), message = "Review the decoded content before analysis.") }
        } catch (_: Exception) { mutableState.update { it.copy(cameraOpen = false, error = "The QR payload is unsupported or too long.") } }
    }
    fun loadFile(uri: Uri) {
        pendingUri = uri
        cancel()
        val request = generation
        val type = state.value.type
        mutableState.update { it.copy(processing = true, error = null, message = "Extracting locally…", result = null, content = "", extracted = false) }
        operation = viewModelScope.launch {
            try {
                val extracted = withContext(Dispatchers.IO) { app.fileProcessor.extract(type, uri) }
                if (request != generation) return@launch
                if (type == "qr") decodedQr(extracted.text)
                mutableState.update { it.copy(content = extracted.text, extracted = true, limitations = extracted.limitations, message = "Extraction complete. Review the text before analysis.") }
            } catch (_: CancellationException) { /* Explicit cancellation clears UI ownership. */ }
            catch (_: Exception) { if (request == generation) mutableState.update { it.copy(error = "The file could not be processed. Check its format, size and readability.", message = "") } }
            finally { if (request == generation) mutableState.update { it.copy(processing = false) } }
        }
    }
    fun extractShared() { pendingUri?.let(::loadFile) ?: notify("Choose a file first.") }
    fun analyze() {
        val input = state.value
        if (input.content.jsTrim().isEmpty()) return
        cancel()
        val request = generation
        mutableState.update { it.copy(processing = true, error = null, message = "", result = null) }
        operation = viewModelScope.launch {
            try {
                val source = if (input.type == "qr") {
                    if (Regex("""^(?:https?://|www\.)""", RegexOption.IGNORE_CASE).containsMatchIn(input.content)) "url" else "message"
                } else if (input.type in listOf("pdf", "screenshot")) input.context else input.type
                val rules = app.ruleRepository.active()
                var analysis = withContext(Dispatchers.Default) { engine.analyze(source, input.content, input.sender.takeIf { input.type == "email" && it.isNotBlank() }, input.replyTo.takeIf { input.type == "email" && it.isNotBlank() }, rules.pack) }
                if (rules.sequence == null) analysis = analysis.copy(limitations=analysis.limitations+rules.status)
                val unsupportedModelLanguage = modelTaskFor(source) == "sms-spam" && Regex("[\u0900-\u097f\u0a80-\u0aff]").containsMatchIn(input.content)
                if (input.modelEnabled && unsupportedModelLanguage) analysis = analysis.copy(limitations=analysis.limitations+"The optional SMS model was not run for Hindi/Gujarati script; multilingual phrase rules were used.")
                if (input.modelEnabled && modelTaskFor(source) != null && !unsupportedModelLanguage) {
                    analysis = try {
                        val assessment = withTimeout(10000) { app.localModels.assess(modelTaskFor(source)!!, input.content) }
                        withModelAssessment(analysis, assessment, app.localModels.manifest.modelVersion)
                    } catch (_: TimeoutCancellationException) { analysis.copy(limitations = analysis.limitations + "The local model timed out. Rules-only analysis was used.") }
                    catch (error: CancellationException) { throw error }
                    catch (_: LinkageError) { analysis.copy(limitations = analysis.limitations + "The local model runtime is unsupported on this device. Rules-only analysis was used.") }
                    catch (_: Exception) { analysis.copy(limitations = analysis.limitations + "The local model was unavailable. Rules-only analysis was used.") }
                }
                val result = analysis
                    .let { it.copy(scanType = input.type, limitations = (it.limitations + input.limitations + if (input.type == "qr") listOf("QR payment metadata and encoded text do not establish authenticity.") else emptyList()).distinct()) }
                if (request != generation) return@launch
                mutableState.update { it.copy(result = result, content = if (input.type in listOf("pdf", "screenshot", "qr")) it.content else "", sender = "", replyTo = "") }
                val saved = try { repository.save(result) } catch (_: Exception) { false }
                if (request == generation) mutableState.update { it.copy(message = if (saved) "Summary saved locally." else "Analysis complete. Summary storage is off or unavailable.") }
            } catch (_: CancellationException) { }
            catch (error: Exception) { if (request == generation) mutableState.update { it.copy(error = if (error is InputException) error.message else "Analysis could not be completed.") } }
            finally { if (request == generation) mutableState.update { it.copy(processing = false) } }
        }
    }
    @Suppress("DEPRECATION")
    fun receive(intent: Intent) {
        if (intent.action != Intent.ACTION_SEND) return
        clear()
        val type = intent.type.orEmpty()
        val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
        val uri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
        when {
            type == "text/plain" && text != null && text.length <= 20000 -> mutableState.update { it.copy(type = if (Regex("""^https?://""", RegexOption.IGNORE_CASE).containsMatchIn(text)) "url" else "message", content = text, message = "Shared text is ready for review.", sharedNonce = it.sharedNonce + 1) }
            type in listOf("image/png", "image/jpeg", "application/pdf") && uri?.scheme == "content" -> {
                pendingUri = uri
                mutableState.update { it.copy(type = if (type == "application/pdf") "pdf" else "screenshot", message = "A shared file is ready. Tap Extract shared file to process it locally.", sharedNonce = it.sharedNonce + 1) }
            }
            else -> mutableState.update { it.copy(error = "This shared content is unsupported or exceeds the input limit.", sharedNonce = it.sharedNonce + 1) }
        }
    }
    private fun dataAction(action: suspend () -> Unit) {
        viewModelScope.launch {
            try { action(); mutableState.update { it.copy(message = "Local data updated.", error = null) } }
            catch (_: Exception) { mutableState.update { it.copy(error = "Local data could not be updated. Check the file, storage permissions and available space.") } }
        }
    }
    fun settings(enabled: Boolean, days: Int, theme: String) = dataAction { repository.configure(enabled, days, theme) }
    fun language(code: String) = dataAction { repository.language(code) }
    fun importRules(uri: Uri) = dataAction { app.ruleRepository.import(files.readUri(uri,MAX_RULE_FILE_BYTES)); refresh() }
    fun restoreRules() = dataAction { app.ruleRepository.restore(); refresh() }
    fun delete(id: String) = dataAction { repository.delete(id) }
    fun clearHistory() = dataAction { repository.clearHistory() }
    fun clearAll() {
        val pending = operation
        clear()
        dataAction { pending?.cancelAndJoin(); app.ruleRepository.clear(); repository.clearAll(); files.clearTemporary(); refresh() }
    }
    fun import(uri: Uri) = dataAction { repository.import(app.fileProcessor.readUri(uri, 256 * 1024)) }
    fun export(uri: Uri, csv: Boolean, result: Boolean = false) = dataAction {
        val bytes = if (result) sharedJson.encodeToString(state.value.result ?: error("No result")).encodeToByteArray() else repository.export(csv)
        withContext(Dispatchers.IO) { app.contentResolver.openOutputStream(uri, "wt")?.use { it.write(bytes) } ?: error("Export destination unavailable.") }
    }
    private fun qrDetails(text: String): String {
        if (!text.startsWith("upi:", true)) return "Decoded QR content. Links remain unopened."
        val uri = URI(text)
        require(uri.host == "pay")
        val params = uri.rawQuery.orEmpty().split("&").associate { URLDecoder.decode(it.substringBefore("="), "UTF-8") to URLDecoder.decode(it.substringAfter("=", ""), "UTF-8") }
        return "UPI payment request\nPayee: " + params["pa"].orEmpty() + "\nName: " + params["pn"].orEmpty() + "\nAmount: " + params["am"].orEmpty() + " " + params["cu"].orEmpty() + "\nRecipient and authenticity are unverified."
    }
}
