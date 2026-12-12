package ai.scamshield.engine

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test

class ModelFeaturesTest {
    private fun resource(path: String) = javaClass.classLoader!!.getResource(path)!!.readText()
    private val extractor = ModelFeatures(sharedJson.decodeFromString<ModelFeatureSpec>(resource("ml/features.v1.json")))
    @Test fun matchesPythonSharedFeatureVectors() {
        val fixtures = sharedJson.parseToJsonElement(resource("test-vectors/ml.v1.json")).jsonObject
        fixtures.getValue("vectors").jsonArray.forEach { item ->
            val fixture = item.jsonObject
            val actual = extractor.extract(fixture.getValue("task").jsonPrimitive.content, fixture.getValue("content").jsonPrimitive.content)
            val expected = FloatArray(actual.size)
            fixture.getValue("nonzeroFeatures").jsonArray.forEach { pair -> expected[pair.jsonArray[0].jsonPrimitive.int] = pair.jsonArray[1].jsonPrimitive.float }
            assertArrayEquals(fixture.getValue("id").toString(), expected, actual, fixtures.getValue("featureTolerance").jsonPrimitive.float)
        }
    }
    @Test fun rejectsInputsOverTheCharacterOrTokenBudget() {
        listOf("😀".repeat(4097) to "url-phishing", "x ".repeat(4097) to "sms-spam", " " to "sms-spam").forEach { (value, task) ->
            try { extractor.extract(task, value); fail("Unsupported input accepted") } catch (_: IllegalArgumentException) { }
        }
        assertNull(modelTaskFor("email"))
        assertNull(modelTaskFor("job-offer"))
    }
    @Test fun hybridResultsAndSummariesKeepRuleScoresAndNoRawContent() {
        val spec = sharedJson.decodeFromString<RuleSpec>(resource("fraud-rules/english.v1.json"))
        val engine = FraudEngine(spec) { it }
        val base = engine.analyze("message", "Share your OTP PRIVATE_SENTINEL")
        val result = withModelAssessment(base, ModelAssessment("sms-spam", 0.8, 0.45, true), "0.5.0")
        assertEquals(base.score, result.score)
        assertEquals(base.indicators, result.indicators)
        assertEquals("hybrid", result.method)
        assertFalse(sharedJson.encodeToString(result).contains("PRIVATE_SENTINEL"))
        val policy = HistoryPolicy(engine)
        val summary = policy.summary(result)
        val exported = policy.encode(listOf(summary))
        assertEquals(listOf(summary), policy.decode(exported))
        assertFalse(exported.decodeToString().contains("modelAssessment"))
        assertEquals("0.5.0", summary.modelVersion)
        try { policy.decode(exported.decodeToString().replace("\"modelVersion\":\"0.5.0\"", "\"modelVersion\":null").encodeToByteArray()); fail("Null model metadata accepted") } catch (_: IllegalArgumentException) { }
    }
}
