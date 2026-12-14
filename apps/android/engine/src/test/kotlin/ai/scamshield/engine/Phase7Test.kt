package ai.scamshield.engine

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class Phase7Test {
    private fun bytes(path: String) = javaClass.classLoader!!.getResourceAsStream(path)!!.use { it.readBytes() }
    private val spec = sharedJson.decodeFromString<RuleSpec>(bytes("fraud-rules/english.v1.json").decodeToString())
    private val pack = sharedJson.decodeFromString<RulePack>(bytes("fraud-rules/multilingual.v1.json").decodeToString())
    private val trust = sharedJson.decodeFromString<RuleTrust>(bytes("updates/trusted-keys.v1.json").decodeToString())
    private val engine = FraudEngine(spec,pack) { it }
    private val verifier = RuleVerifier(spec,pack,trust.keys)
    private val now = Instant.parse("2026-12-15T12:00:00Z")
    private fun rejected(block: () -> Unit) { try { block(); fail("Expected rejection") } catch (_: IllegalArgumentException) {} catch (_: java.security.SignatureException) {} }
    @Test fun multilingualPortableCases() {
        val cases = sharedJson.parseToJsonElement(bytes("test-vectors/multilingual.v1.json").decodeToString()).jsonObject.getValue("vectors").jsonArray
        cases.forEach { value ->
            val v = value.jsonObject; val result = engine.analyze(v.getValue("scanType").jsonPrimitive.content,v.getValue("content").jsonPrimitive.content)
            assertEquals(v.getValue("id").jsonPrimitive.content,v.getValue("ids").jsonArray.map { it.jsonPrimitive.content },result.indicators.map { it.id })
            assertEquals(v.getValue("score").jsonPrimitive.int,result.score)
            assertEquals("1.0.0",result.rulePackVersion)
        }
    }
    @Test fun verifiesPortableP1363SignatureAndKeepsWatermark() {
        val release = verifier.verify(bytes("test-vectors/signed-rules.v1.json"),now)
        assertEquals(6,release.pack.weights["url-http"])
        val state = verifier.accept(RuleUpdateState(),release)
        assertEquals("1.0.1",verifier.active(state,now).version)
        val restored = state.copy(active=null)
        assertEquals("1.0.0",verifier.active(restored,now).version)
        rejected { verifier.accept(restored,release) }
        rejected { verifier.active(state.copy(highestSequence=2),now) }
        rejected { verifier.active(state,Instant.parse("2028-01-01T00:00:00Z")) }
        val result = engine.analyze("url","http://example.com",rulePack=release.pack)
        assertEquals(6,result.score)
        val history = HistoryPolicy(engine); val summary = history.summary(result)
        assertEquals("1.0.1",history.decode(history.encode(listOf(summary)))[0].rulePackVersion)
        assertTrue(history.csv(listOf(summary)).contains("rulePackVersion"))
    }
    @Test fun rejectsTamperedUnknownAndOversizedFiles() {
        rejected { verifier.verify(("[".repeat(1000)+"0"+"]".repeat(1000)).encodeToByteArray(),now) }
        rejected { verifier.state(("[".repeat(1000)+"0"+"]".repeat(1000)).encodeToByteArray()) }
        val original = sharedJson.parseToJsonElement(bytes("test-vectors/signed-rules.v1.json").decodeToString()).jsonObject
        for ((key,value) in listOf("keyId" to JsonPrimitive("unknown"),"sha256" to JsonPrimitive("0".repeat(64)),"signature" to JsonPrimitive(java.util.Base64.getEncoder().encodeToString(ByteArray(64))),"format" to JsonPrimitive(2),"content" to JsonPrimitive("raw"))) {
            val changed = JsonObject(original + (key to value)); rejected { verifier.verify(changed.toString().encodeToByteArray(),now) }
        }
        rejected { verifier.verify(ByteArray(MAX_RULE_FILE_BYTES+1),now) }
        rejected { verifier.state("{\"format\":1,\"content\":\"raw\"}".encodeToByteArray()) }
    }
    @Test fun guidanceSupportsEveryLanguageAndTopicWithoutInputRetention() {
        val guidance = Guidance(sharedJson.parseToJsonElement(bytes("translations/guidance.v1.json").decodeToString()).jsonObject)
        for (language in listOf("en","hi","gu")) {
            assertTrue(guidance.label(language,"disclaimer").length > 10)
            assertEquals(6,guidance.topics(language).size)
        }
        assertEquals("credentials",guidance.topic(engine.analyze("message","ओटीपी भेजें")))
    }
    @Test fun processingLimitStopsAnExcessiveButSchemaBoundedPack() {
        val expanded = pack.copy(languages=pack.languages + ("hi" to pack.languages.getValue("hi").copy(patterns=List(32) { pack.languages.getValue("hi").patterns[0] })))
        rejected { engine.analyze("message","ओटीपी ".repeat(3000),rulePack=expanded) }
    }
}
