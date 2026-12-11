package ai.scamshield.engine

import kotlinx.serialization.Serializable
import java.time.Instant
import java.util.UUID

@Serializable
data class ScanSummary(
    val id: String, val scanType: String, val score: Int, val category: String,
    val indicatorIds: List<String>, val analyzedAt: String, val engineVersion: String, val method: String
)
@Serializable
data class HistoryEnvelope(val version: Int, val scans: List<ScanSummary>)

class HistoryPolicy(private val engine: FraudEngine) {
    val maxRecords = 200
    val maxBytes = 256 * 1024
    fun summary(result: AnalysisResult) = ScanSummary(result.id, result.scanType, result.score, result.category, result.indicators.map { it.id }, result.analyzedAt, result.engineVersion, result.method)
    fun decode(bytes: ByteArray, now: Instant = Instant.now()): List<ScanSummary> {
        require(bytes.size <= maxBytes) { "History import exceeds 256 KB." }
        val envelope = sharedJson.decodeFromString<HistoryEnvelope>(bytes.decodeToString(throwOnInvalidSequence = true))
        require(envelope.version == 1 && envelope.scans.size <= maxRecords)
        require(envelope.scans.map { it.id }.distinct().size == envelope.scans.size)
        envelope.scans.forEach { record ->
            require(UUID.fromString(record.id).toString() == record.id)
            require(record.scanType in listOf("url", "message", "email", "job-offer", "screenshot", "qr", "pdf"))
            require(record.score in 0..100 && engine.category(record.score) == record.category)
            require(record.indicatorIds.size <= engine.spec.indicators.size && record.indicatorIds.distinct() == record.indicatorIds)
            require(record.indicatorIds.all { it in engine.spec.indicators })
            require(record.method == "rules" && Regex("""^\d+\.\d+\.\d+$""").matches(record.engineVersion) && record.engineVersion.length <= 32)
            require(Regex("""^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$""").matches(record.analyzedAt))
            require(!Instant.parse(record.analyzedAt).isAfter(now.plusSeconds(300)))
        }
        return envelope.scans
    }
    fun merge(existing: List<ScanSummary>, incoming: List<ScanSummary>, retentionDays: Int, now: Instant = Instant.now()): List<ScanSummary> {
        require(retentionDays in listOf(7, 30, 90))
        return (existing + incoming).distinctBy { it.id }.filter { !Instant.parse(it.analyzedAt).isBefore(now.minusSeconds(retentionDays * 86400L)) }
            .sortedByDescending { Instant.parse(it.analyzedAt) }.take(maxRecords)
    }
    fun encode(scans: List<ScanSummary>): ByteArray = sharedJson.encodeToString(HistoryEnvelope(1, scans)).encodeToByteArray()
    fun csv(scans: List<ScanSummary>): String {
        val rows = listOf(listOf("id", "scanType", "score", "category", "analyzedAt", "engineVersion", "method", "indicatorIds")) +
            scans.map { listOf(it.id, it.scanType, it.score.toString(), it.category, it.analyzedAt, it.engineVersion, it.method, it.indicatorIds.joinToString(" ")) }
        return rows.joinToString("\r\n") { row -> row.joinToString(",") { "\"" + it.replace("\"", "\"\"") + "\"" } }
    }
}
