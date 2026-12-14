package ai.scamshield.android.data

import android.content.Context
import android.util.AtomicFile
import ai.scamshield.engine.*
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json

data class ActiveRules(val pack: RulePack, val status: String, val sequence: Long?)
class RuleRepository(context: Context, private val engine: FraudEngine) {
    private val mutex = Mutex()
    // `active: null` is required by the portable update-state contract.
    private val stateJson = Json(sharedJson) { explicitNulls = true }
    private val file = AtomicFile(File(context.filesDir,"rule-updates-v1.json"))
    private val trust = context.assets.open("updates/trusted-keys.v1.json").bufferedReader().use { sharedJson.decodeFromString<RuleTrust>(it.readText()) }
    private val verifier = RuleVerifier(engine.spec,requireNotNull(engine.bundledPack),trust.keys)
    private fun read(): RuleUpdateState = verifier.state(if (file.baseFile.exists() || File(file.baseFile.path+".bak").exists()) file.openRead().use { readBounded(it,MAX_RULE_FILE_BYTES+1024) } else null)
    private fun write(state: RuleUpdateState) {
        val stream = file.startWrite()
        try { stream.write(stateJson.encodeToString(state).encodeToByteArray()); file.finishWrite(stream) }
        catch (error: Exception) { file.failWrite(stream); throw error }
    }
    suspend fun active(): ActiveRules = withContext(Dispatchers.IO) { mutex.withLock {
        try { val state = read(); ActiveRules(verifier.active(state),if (state.active == null) "Bundled rules active." else "Verified local update active.",state.highestSequence) }
        catch (_: Exception) { ActiveRules(requireNotNull(engine.bundledPack),"Saved update is invalid or expired. Bundled rules are being used.",null) }
    } }
    suspend fun import(bytes: ByteArray) = withContext(Dispatchers.IO) { mutex.withLock { write(verifier.accept(read(),verifier.verify(bytes))) } }
    suspend fun restore() = withContext(Dispatchers.IO) { mutex.withLock { write(read().copy(active=null)) } }
    suspend fun clear() = withContext(Dispatchers.IO) { mutex.withLock { file.delete() } }
}
