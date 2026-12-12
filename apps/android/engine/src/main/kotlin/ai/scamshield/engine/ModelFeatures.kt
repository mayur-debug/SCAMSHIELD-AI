package ai.scamshield.engine

import kotlinx.serialization.Serializable

@Serializable data class ModelFeatureCount(val name: String, val character: String, val cap: Int)
@Serializable data class ModelFeatureSpec(
    val version: String, val maxUrlCharacters: Int, val maxTextCharacters: Int,
    val textDimensions: Int, val maxTokens: Int, val hash: String,
    val textPreprocessing: String, val urlPreprocessing: String,
    val urlCounts: List<ModelFeatureCount>, val urlFeatureOrder: List<String>,
    val urlKeywords: List<String>, val tasks: List<String>
)

class ModelFeatures(val spec: ModelFeatureSpec) {
    init {
        require(spec.version == "1.0.0" && spec.textDimensions == 2048 && spec.maxTokens == 4096)
        require(spec.maxTextCharacters == 20000 && spec.maxUrlCharacters == 8192 && spec.urlFeatureOrder.size == 25)
    }
    private fun checked(value: String, limit: Int): String {
        require(value.jsTrim().isNotEmpty() && value.length <= limit)
        return value.trim { it in " \t\n\r\u000c\u000b" }.map { if (it in 'A'..'Z') it + 32 else it }.joinToString("")
    }
    fun extract(task: String, value: String): FloatArray {
        if (task == "url-phishing") {
            val raw = checked(value, spec.maxUrlCharacters)
            val length = raw.length.toDouble()
            val rest = raw.replace(Regex("^https?://"), "")
            val authorityEnd = rest.indexOfAny(charArrayOf('/', '?', '#')).let { if (it < 0) rest.length else it }
            val authority = rest.take(authorityEnd)
            val remainder = rest.drop(authorityEnd).substringBefore('#')
            val path = remainder.substringBefore('?')
            val query = remainder.substringAfter('?', "")
            val host = authority.substringAfterLast('@').substringBefore(':')
            val numbers = mutableListOf(
                length / spec.maxUrlCharacters,
                raw.count { it in '0'..'9' } / length,
                raw.count { it in 'a'..'z' } / length,
                raw.count { it.code >= 128 } / length
            )
            spec.urlCounts.forEach { item -> numbers += raw.count { it.toString() == item.character }.coerceAtMost(item.cap).toDouble() / item.cap }
            numbers += listOf(
                if (raw.startsWith("http://")) 1.0 else 0.0,
                if (raw.startsWith("https://")) 1.0 else 0.0,
                authority.length.coerceAtMost(256) / 256.0,
                authority.count { it == '.' }.coerceAtMost(16) / 16.0,
                path.length.coerceAtMost(8192) / 8192.0,
                query.length.coerceAtMost(8192) / 8192.0,
                (Regex("[0-9]+").findAll(raw).maxOfOrNull { it.value.length } ?: 0).coerceAtMost(64) / 64.0,
                spec.urlKeywords.count { it in raw }.toDouble() / spec.urlKeywords.size,
                if (Regex("[0-9]+(?:\\.[0-9]+){3}").matches(host)) 1.0 else 0.0,
                if ("xn--" in authority) 1.0 else 0.0
            )
            return numbers.map { it.toFloat() }.toFloatArray()
        }
        require(task == "sms-spam")
        val raw = checked(value, spec.maxTextCharacters)
            .replace(Regex("""(?:https?://|www\.)[^\x09-\x0d\x20<>]+"""), " <url> ")
            .replace(Regex("[0-9]+"), " <num> ").replace(Regex("[’‘]"), "'")
        val tokens = Regex("""<url>|<num>|[a-z]+(?:'[a-z]+)?""").findAll(raw).map { it.value }.toList()
        require(tokens.isNotEmpty() && tokens.size <= spec.maxTokens)
        val vector = FloatArray(spec.textDimensions)
        fun add(key: String) {
            var hash = 2166136261L
            key.forEach { hash = ((hash xor it.code.toLong()) * 16777619L) and 0xffffffffL }
            vector[(hash % vector.size).toInt()] += 1f
        }
        tokens.forEachIndexed { index, token ->
            add("u:" + token)
            if (index > 0) add("b:" + tokens[index - 1] + " " + token)
        }
        return vector
    }
}

@Serializable data class ModelAssessment(val task: String, val signal: Double, val threshold: Double, val positive: Boolean)
@Serializable data class ModelDescriptor(
    val task: String, val version: String, val file: String, val bytes: Int,
    val sha256: String, val inputSize: Int, val inputName: String, val outputName: String,
    val threshold: Double, val positiveLabel: String
)
@Serializable data class ModelManifest(
    val version: Int, val featureVersion: String, val modelVersion: String,
    val runtimeVersion: String, val maxModelBytes: Int, val models: List<ModelDescriptor>
)

fun modelTaskFor(scanType: String): String? = when (scanType) { "url" -> "url-phishing"; "message" -> "sms-spam"; else -> null }
fun withModelAssessment(result: AnalysisResult, assessment: ModelAssessment, version: String): AnalysisResult {
    require(Regex("""\d+\.\d+\.\d+""").matches(version) && version.length <= 32)
    require(assessment.task in listOf("url-phishing", "sms-spam") && assessment.signal.isFinite() && assessment.signal in 0.0..1.0)
    require(assessment.threshold > 0 && assessment.threshold < 1 && assessment.positive == (assessment.signal >= assessment.threshold))
    return result.copy(method = "hybrid", modelVersion = version, modelAssessment = assessment, limitations = result.limitations.filterNot { it == "Rule-based analysis only. No machine-learning model was used." } + listOf(
        "A local experimental model supplied a separate classification. The 0–100 score and indicator weights still come entirely from rules.",
        "Model signals are uncalibrated classifier outputs, not real-world fraud probabilities. Historical dataset performance does not establish current safety.",
        if (assessment.task == "sms-spam") "The English SMS model learned spam/ham labels. Spam is not synonymous with fraud; email, recruitment and other languages are outside its evaluated scope." else "The URL model uses lexical text only. It cannot verify a website or its current contents."
    ))
}
