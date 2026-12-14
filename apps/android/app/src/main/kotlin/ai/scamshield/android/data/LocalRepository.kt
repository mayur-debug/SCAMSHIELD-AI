package ai.scamshield.android.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import androidx.datastore.preferences.core.*
import androidx.datastore.preferences.preferencesDataStore
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import ai.scamshield.engine.*
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

private val Context.privacyStore by preferencesDataStore(name = "scamshield_preferences", corruptionHandler = ReplaceFileCorruptionHandler { emptyPreferences() })
data class Settings(val historyEnabled: Boolean = false, val retentionDays: Int = 30, val theme: String = "system", val language: String = "en")
data class LocalState(val settings: Settings = Settings(), val history: List<ScanSummary> = emptyList(), val error: String? = null)

class LocalRepository(private val context: Context, engine: FraudEngine) {
    private val policy = HistoryPolicy(engine)
    private val mutex = Mutex()
    private val historyFile = AtomicFile(File(context.filesDir, "scan-summaries.enc"))
    private val keyAlias = "scamshield-history-v1"
    private val enabled = booleanPreferencesKey("history_enabled")
    private val retention = intPreferencesKey("retention_days")
    private val theme = stringPreferencesKey("theme")
    private val language = stringPreferencesKey("guidance_language")
    private val pendingReset = booleanPreferencesKey("pending_reset")
    private val mutableState = MutableStateFlow(LocalState())
    val state: StateFlow<LocalState> = mutableState.asStateFlow()

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(keyAlias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(keyAlias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    private fun readHistory(): List<ScanSummary> {
        if (!historyFile.baseFile.exists() && !File(historyFile.baseFile.path + ".bak").exists()) return emptyList()
        val bytes = historyFile.openRead().use { input -> readBounded(input, policy.maxBytes + 28) }
        require(bytes.size in 29..policy.maxBytes + 28)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
        return policy.decode(cipher.doFinal(bytes.copyOfRange(12, bytes.size)))
    }
    private fun writeHistory(scans: List<ScanSummary>) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val bytes = cipher.iv + cipher.doFinal(policy.encode(scans))
        val stream = historyFile.startWrite()
        try { stream.write(bytes); historyFile.finishWrite(stream) }
        catch (error: Exception) { historyFile.failWrite(stream); throw error }
    }
    private suspend fun loadLocked(): LocalState {
        val prefs = context.privacyStore.data.first()
        if (prefs[pendingReset] == true) {
            historyFile.delete()
            val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            store.deleteEntry(keyAlias)
            context.privacyStore.edit { it.clear() }
            return LocalState()
        }
        val settings = Settings(prefs[enabled] ?: false, (prefs[retention] ?: 30).takeIf { it in listOf(7,30,90) } ?: 30, prefs[theme] ?: "system", prefs[language]?.takeIf { it in listOf("en","hi","gu") } ?: "en")
        val previous = readHistory()
        val kept = policy.merge(emptyList(), previous, settings.retentionDays)
        if (kept != previous) writeHistory(kept)
        return LocalState(settings, kept)
    }
    private suspend fun transaction(change: suspend (LocalState) -> LocalState) = withContext(Dispatchers.IO) {
        mutex.withLock {
            try { mutableState.value = change(loadLocked()) }
            catch (error: Exception) {
                mutableState.value = mutableState.value.copy(error = "Local data could not be read or updated. Check available storage, or clear application data.")
                throw error
            }
        }
    }
    suspend fun refresh() { transaction { it } }
    suspend fun configure(historyEnabled: Boolean, days: Int, appearance: String) {
        require(days in listOf(7,30,90) && appearance in listOf("system", "dark", "light"))
        transaction { state ->
            context.privacyStore.edit { prefs -> prefs[enabled] = historyEnabled; prefs[retention] = days; prefs[theme] = appearance }
            val kept = policy.merge(emptyList(), state.history, days)
            if (kept != state.history) writeHistory(kept)
            state.copy(settings = state.settings.copy(historyEnabled=historyEnabled,retentionDays=days,theme=appearance), history = kept, error = null)
        }
    }
    suspend fun language(code: String) {
        require(code in listOf("en","hi","gu"))
        transaction { state -> context.privacyStore.edit { it[language] = code }; state.copy(settings=state.settings.copy(language=code)) }
    }
    suspend fun save(result: AnalysisResult): Boolean {
        var saved = false
        transaction { state ->
            if (!state.settings.historyEnabled) state else {
                val merged = policy.merge(state.history, listOf(policy.summary(result)), state.settings.retentionDays)
                writeHistory(merged); saved = true
                state.copy(history = merged, error = null)
            }
        }
        return saved
    }
    suspend fun delete(id: String) { transaction { state -> val kept = state.history.filterNot { it.id == id }; writeHistory(kept); state.copy(history = kept, error = null) } }
    suspend fun clearHistory() { transaction { state -> historyFile.delete(); state.copy(history = emptyList(), error = null) } }
    suspend fun import(bytes: ByteArray) {
        val incoming = policy.decode(bytes)
        transaction { state ->
            require(state.settings.historyEnabled) { "Enable history before importing." }
            val merged = policy.merge(state.history, incoming, state.settings.retentionDays)
            writeHistory(merged); state.copy(history = merged, error = null)
        }
    }
    fun export(csv: Boolean): ByteArray = if (csv) policy.csv(state.value.history).encodeToByteArray() else policy.encode(state.value.history)
    suspend fun clearAll() = withContext(Dispatchers.IO) {
        mutex.withLock {
            context.privacyStore.edit { it[enabled] = false; it[pendingReset] = true }
            historyFile.delete()
            KeyStore.getInstance("AndroidKeyStore").apply { load(null); deleteEntry(keyAlias) }
            context.privacyStore.edit { it.clear() }
            mutableState.value = LocalState()
        }
    }
}
