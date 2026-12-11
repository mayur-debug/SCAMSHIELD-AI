package ai.scamshield.engine

import com.ibm.icu.text.IDNA
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test

class EngineParityTest {
    private fun resource(path: String) = javaClass.classLoader!!.getResource(path)!!.readText()
    private val spec = sharedJson.decodeFromString<RuleSpec>(resource("fraud-rules/english.v1.json"))
    private val engine = FraudEngine(spec) { host ->
        val info = IDNA.Info()
        val output = StringBuilder()
        IDNA.getUTS46Instance(IDNA.USE_STD3_RULES or IDNA.CHECK_BIDI or IDNA.CHECK_CONTEXTJ or IDNA.NONTRANSITIONAL_TO_ASCII).nameToASCII(host, output, info)
        require(!info.hasErrors())
        output.toString()
    }
    private val fixtures = sharedJson.parseToJsonElement(resource("test-vectors/analysis.v1.json")).jsonObject

    @Test fun acceptedSharedVectors() {
        fixtures.getValue("vectors").jsonArray.forEach { fixture ->
            val item = fixture.jsonObject
            val name = item.getValue("id").jsonPrimitive.content
            val expected = item.getValue("expected").jsonObject
            val result = engine.analyze(item.getValue("input"))
            assertEquals(name, expected.getValue("score").jsonPrimitive.int, result.score)
            assertEquals(name, expected.getValue("category").jsonPrimitive.content, result.category)
            assertEquals(name, expected.getValue("indicatorIds").jsonArray.map { it.jsonPrimitive.content }, result.indicators.map { it.id })
            assertEquals("rules", result.method)
            assertTrue(result.limitations.isNotEmpty())
        }
    }
    @Test fun rejectedSharedVectors() {
        fixtures.getValue("invalidVectors").jsonArray.forEach { fixture ->
            val item = fixture.jsonObject
            try { engine.analyze(item.getValue("input")); fail(item.getValue("id").toString()) }
            catch (error: InputException) { assertEquals(item.getValue("id").toString(), item.getValue("errorCode").jsonPrimitive.content, error.code) }
        }
    }
    @Test fun privateInputIsExcluded() {
        val result = engine.analyze("message", "Share your OTP PRIVATE_SENTINEL")
        assertFalse(sharedJson.encodeToString(result).contains("PRIVATE_SENTINEL"))
        assertNotEquals(result.id, engine.analyze("message", "Hello").id)
    }
    @Test fun scoreOverridesAreBoundedAndIsolated() {
        val input = buildJsonObject { put("scanType", "url"); put("content", "http://example.com") }
        assertEquals(80, engine.analyze(input, mapOf("url-http" to 80)).score)
        assertEquals(5, engine.analyze(input).score)
        try { engine.analyze(input, mapOf("unknown" to 2)); fail() } catch (error: InputException) { assertEquals("INVALID_WEIGHTS", error.code) }
    }
    @Test fun inputLimitsAndNegation() {
        try { engine.analyze("message", "x".repeat(20001)); fail() } catch (error: InputException) { assertEquals("INPUT_TOO_LONG", error.code) }
        assertEquals(0, engine.analyze("message", "Never share your OTP.").score)
        assertEquals(40, engine.analyze("message", "S\u200bhare your OTP.").score)
    }
}
