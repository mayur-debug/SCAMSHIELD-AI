package ai.scamshield.engine

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.util.Locale

val sharedJson = Json { ignoreUnknownKeys = false; explicitNulls = false; encodeDefaults = true }

@Serializable
data class Indicator(val id: String, val severity: String, val explanation: String, val weight: Int)

@Serializable
data class AnalysisResult(
    val id: String,
    val scanType: String,
    val score: Int,
    val category: String,
    val indicators: List<Indicator>,
    val recommendedActions: List<String>,
    val analyzedAt: String,
    val engineVersion: String,
    val method: String = "rules",
    val modelVersion: String? = null,
    val modelAssessment: ModelAssessment? = null,
    val limitations: List<String>,
    val rulePackVersion: String? = null
)

@Serializable
data class RuleSpec(
    val version: String, val language: String, val indicatorOrder: List<String>,
    val limits: Limits, val riskBands: List<RiskBand>, val urlFeatures: UrlFeatures,
    val textFeatures: TextFeatures, val actions: Map<String, String>,
    val indicators: Map<String, RuleDefinition>, val patterns: List<TextPattern>
)
@Serializable
data class Limits(val textCharacters: Int, val urlCharacters: Int, val emailCharacters: Int, val linksPerText: Int, val mailboxesPerText: Int)
@Serializable
data class RiskBand(val maxScore: Int, val category: String)
@Serializable
data class UrlFeatures(
    val longUrlCharacters: Int, val manyHostLabels: Int, val manyHyphens: Int,
    val shorteners: List<String>, val sensitiveQueryKeys: List<String>, val brands: List<Brand>,
    val asciiLookalikes: Map<String, String>
)
@Serializable
data class Brand(val name: String, val domains: List<String>)
@Serializable
data class TextFeatures(val negationWindowWords: Int, val negations: List<String>, val salaryInr: Map<String, Int>)
@Serializable
data class RuleDefinition(val weight: Int, val severity: String, val explanation: String, val action: String)
@Serializable
data class TextPattern(
    val id: String, val scanTypes: List<String>, val kind: String,
    val phrases: List<String> = emptyList(), val verbs: List<String> = emptyList(),
    val targets: List<String> = emptyList(), val maxGapWords: Int = 0
)

class InputException(val code: String) : IllegalArgumentException(
    when (code) {
        "INPUT_TOO_LONG" -> "The submitted input exceeds an analysis limit."
        "INVALID_URL" -> "Provide a valid HTTP or HTTPS URL or bare hostname."
        "UNSUPPORTED_SCHEME" -> "Only HTTP and HTTPS destinations are supported."
        "INVALID_EMAIL" -> "Provide one ASCII mailbox, optionally with a display name."
        "TOO_MANY_LINKS" -> "The text contains more links than this analysis supports."
        "TOO_MANY_MAILBOXES" -> "The text contains more email addresses than this analysis supports."
        "INVALID_WEIGHTS" -> "Weights must use known IDs and integers from 0 through 100."
        else -> "Provide a supported scan type and nonempty text using the documented fields."
    }
)

fun jsWhitespace(char: Char): Boolean = char in '\u0009'..'\u000d' || char == ' ' ||
    char == '\u00a0' || char == '\u1680' || char in '\u2000'..'\u200a' ||
    char == '\u2028' || char == '\u2029' || char == '\u202f' || char == '\u205f' ||
    char == '\u3000' || char == '\ufeff'

fun String.jsTrim(): String = trim(::jsWhitespace)
fun String.lowerRoot(): String = lowercase(Locale.ROOT)

// Java's default regex whitespace omits several ECMAScript whitespace characters.
internal const val jsSpaceCharacters = """\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"""
