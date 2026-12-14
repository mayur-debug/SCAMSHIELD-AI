package ai.scamshield.android

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import ai.scamshield.android.data.RuleRepository
import ai.scamshield.engine.*
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class RuleDeviceTest {
    private val app get() = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as ScamApplication
    @Test fun signedImportPersistsAcrossRepositoryRestartAndRestoresWithoutRollback() = runBlocking {
        val repository = app.ruleRepository
        repository.clear()
        try {
            val bytes = app.assets.open("test-vectors/signed-rules.v1.json").use { it.readBytes() }
            repository.import(bytes)
            val restarted = RuleRepository(app,app.engine)
            val active = restarted.active()
            assertEquals("1.0.1",active.pack.version)
            assertEquals(6,app.engine.analyze("url","http://example.com",rulePack=active.pack).score)
            restarted.restore()
            assertEquals("1.0.0",restarted.active().pack.version)
            var blocked = false
            try { restarted.import(bytes) } catch (_: Exception) { blocked=true }
            assertTrue(blocked)
            assertEquals(1L,restarted.active().sequence)
        } finally { repository.clear() }
    }
    @Test fun sharedMultilingualCasesRunOnAndroidIcuAndKeepSummariesMinimal() {
        val cases = sharedJson.parseToJsonElement(app.assets.open("test-vectors/multilingual.v1.json").bufferedReader().use { it.readText() }) as kotlinx.serialization.json.JsonObject
        val vectors = cases.getValue("vectors") as kotlinx.serialization.json.JsonArray
        for (value in vectors) {
            val v = value as kotlinx.serialization.json.JsonObject
            fun text(key: String) = (v.getValue(key) as kotlinx.serialization.json.JsonPrimitive).content
            val result = app.engine.analyze(text("scanType"),text("content"))
            assertEquals(text("score").toInt(),result.score)
            assertEquals("1.0.0",result.rulePackVersion)
            assertFalse(sharedJson.encodeToString(HistoryPolicy(app.engine).summary(result)).contains(text("content")))
        }
    }
}
