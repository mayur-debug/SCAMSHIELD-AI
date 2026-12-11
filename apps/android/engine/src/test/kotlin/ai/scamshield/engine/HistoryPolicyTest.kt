package ai.scamshield.engine

import java.time.Instant
import java.util.UUID
import org.junit.Assert.*
import org.junit.Test

class HistoryPolicyTest {
    private val spec = sharedJson.decodeFromString<RuleSpec>(javaClass.classLoader!!.getResource("fraud-rules/english.v1.json")!!.readText())
    private val engine = FraudEngine(spec) { it }
    private val policy = HistoryPolicy(engine)
    private val now = Instant.parse("2026-12-10T12:00:00Z")
    private fun scan(daysAgo: Long = 0) = policy.summary(engine.analyze("message", "Share your OTP PRIVATE_SENTINEL"))
        .copy(analyzedAt = now.minusSeconds(daysAgo * 86400).toString())
    private fun rejects(bytes: ByteArray) {
        try { policy.decode(bytes, now); fail("Unsafe history accepted") } catch (_: Exception) { }
    }
    @Test fun summariesExcludeOriginalContent() {
        val record = scan()
        val bytes = policy.encode(listOf(record))
        assertFalse(bytes.decodeToString().contains("PRIVATE_SENTINEL"))
        assertEquals(listOf(record), policy.decode(bytes, now))
        assertFalse(policy.csv(listOf(record)).contains("PRIVATE_SENTINEL"))
    }
    @Test fun importsRejectUnknownFieldsAndMissingRequiredMetadata() {
        val json = policy.encode(listOf(scan())).decodeToString()
        rejects(json.replace("\"method\":\"rules\"", "\"method\":\"rules\",\"content\":\"private\"").encodeToByteArray())
        rejects(json.replace(",\"method\":\"rules\"", "").encodeToByteArray())
        rejects(json.replace("\"version\":1,", "").encodeToByteArray())
    }
    @Test fun importsRejectInconsistentScoresAndDuplicates() {
        val record = scan()
        rejects(policy.encode(listOf(record.copy(category = "low"))))
        rejects(policy.encode(listOf(record, record)))
        rejects(policy.encode(listOf(record.copy(indicatorIds = listOf("made-up")))))
        rejects(policy.encode(listOf(record.copy(analyzedAt = now.plusSeconds(301).toString()))))
        rejects(policy.encode(listOf(record.copy(method = "ml"))))
    }
    @Test fun importsEnforceByteRecordAndEncodingLimits() {
        rejects(ByteArray(policy.maxBytes + 1))
        rejects(byteArrayOf(0xc3.toByte(), 0x28))
        rejects(policy.encode((0..200).map { scan().copy(id = UUID.randomUUID().toString()) }))
    }
    @Test fun retentionAndMergePreserveExistingSummaries() {
        val old = scan(31)
        val recent = scan(2)
        val current = scan()
        val merged = policy.merge(listOf(old, recent), listOf(recent.copy(score = 100), current), 30, now)
        assertEquals(listOf(current, recent), merged)
        assertEquals(listOf(old), policy.merge(emptyList(), listOf(old), 90, now))
    }
    @Test fun mergeCapsTheNewestTwoHundred() {
        val scans = (0..220).map { scan().copy(analyzedAt = now.minusSeconds(it.toLong()).toString()) }
        assertEquals(scans.take(200), policy.merge(emptyList(), scans.reversed(), 7, now))
    }
}
