package ai.scamshield.engine

import kotlinx.serialization.json.*
import java.text.Normalizer
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

class FraudEngine(val spec: RuleSpec, val bundledPack: RulePack? = null, toAscii: (String) -> String) {
    private val urls = UrlAnalyzer(spec, toAscii)
    private val texts = TextAnalyzer(spec, urls)
    private val multilingual = bundledPack?.let(::MultilingualAnalyzer)
    init {
        require(spec.indicatorOrder.toSet() == spec.indicators.keys && spec.indicatorOrder.size == spec.indicators.size)
        require(spec.riskBands.last().maxScore == 100 && spec.riskBands.map { it.maxScore } == spec.riskBands.map { it.maxScore }.sorted())
        require(spec.indicators.values.all { it.weight in 0..100 && it.action in spec.actions })
        require(spec.patterns.all { it.id in spec.indicators })
    }
    fun category(score: Int): String = spec.riskBands.first { score <= it.maxScore }.category

    fun analyze(type: String, content: String, sender: String? = null, replyTo: String? = null, rulePack: RulePack? = bundledPack): AnalysisResult =
        analyze(buildJsonObject {
            put("scanType", type); put("content", content)
            if (sender != null) put("sender", sender)
            if (replyTo != null) put("replyTo", replyTo)
        }, rulePack = rulePack)

    fun analyze(value: JsonElement, weights: Map<String, Int> = emptyMap(), rulePack: RulePack? = bundledPack): AnalysisResult {
        val input = readInput(value, spec.limits)
        if (weights.any { (id, weight) -> id !in spec.indicators || weight !in 0..100 }) throw InputException("INVALID_WEIGHTS")
        val effectiveWeights = (rulePack?.weights ?: emptyMap()) + weights
        if (effectiveWeights.any { (id,weight) -> id !in spec.indicators || weight !in 0..100 }) throw InputException("INVALID_WEIGHTS")
        val ids = mutableListOf<String>()
        val limitations = mutableListOf(
            "Rule-based analysis only. No machine-learning model was used.",
            "Scores are uncalibrated heuristics. Low risk does not guarantee safety.",
            "No destination was opened. Domain ownership, live reputation, redirects and sender authenticity have not been verified.",
            "Brand checks use a small reference-domain list and limited ASCII substitutions. They can miss impersonation and match legitimate third-party services."
        )
        if (input.scanType == "url") {
            val assessment = urls.assess(input.content)
            ids += assessment.ids
            if (assessment.assumedScheme) limitations += "No URL scheme was supplied. HTTPS was assumed for parsing only."
        } else {
            val assessment = texts.assess(input)
            ids += assessment.ids
            limitations += assessment.limitations
            if (rulePack != null) ids += (if (rulePack === bundledPack) multilingual!! else MultilingualAnalyzer(rulePack)).assess(input.content,input.scanType)
            limitations += "English, Hindi and Gujarati phrase rules are limited, uncalibrated baselines. Negation, mixed language, transliteration, dialect and context can be missed. Only HTTP(S) and www-prefixed links are extracted from text."
        }
        if (input.scanType == "email") {
            val sender = input.sender?.let { parseMailbox(it, spec.limits) }
            val reply = input.replyTo?.let { parseMailbox(it, spec.limits) }
            if (sender != null && reply != null && sender.address != reply.address) ids += "email-reply-mismatch"
            if (sender != null && urls.resemblesBrand(sender.domain, Normalizer.normalize(sender.displayName, Normalizer.Form.NFKC) + " " + sender.address.substringBefore("@"))) ids += "email-brand-domain"
            limitations += "Sender and reply-to fields are user-supplied and unauthenticated. SPF, DKIM, DMARC and full email headers were not checked."
            if (sender == null || reply == null) limitations += "Sender/reply-to comparison is incomplete because at least one mailbox was not supplied."
        }
        if (input.scanType == "job-offer") limitations += "Recruitment, fee and salary rules cannot verify an employer or offer. Salary thresholds cover explicit INR amounts per day, week or month only."
        val selected = spec.indicatorOrder.filter { it in ids }
        val indicators = selected.map { id ->
            val definition = spec.indicators.getValue(id)
            Indicator(id, definition.severity, definition.explanation, effectiveWeights[id] ?: definition.weight)
        }
        val score = indicators.sumOf { it.weight }.coerceAtMost(100)
        val actions = selected.map { spec.indicators.getValue(it).action }.distinct().map { spec.actions.getValue(it) }
        return AnalysisResult(
            UUID.randomUUID().toString(), input.scanType, score, category(score), indicators, actions,
            Instant.now().truncatedTo(ChronoUnit.MILLIS).toString(), spec.version, limitations = limitations.distinct(), rulePackVersion = rulePack?.version
        )
    }
}
