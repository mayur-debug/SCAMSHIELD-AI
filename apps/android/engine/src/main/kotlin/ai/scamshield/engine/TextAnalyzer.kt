package ai.scamshield.engine

import java.text.Normalizer

internal fun normalizeText(value: String): String = Normalizer.normalize(value, Normalizer.Form.NFKC).lowerRoot()
    .replace(Regex("[\u200b-\u200d\u2060\ufeff]"), "")
    .replace(Regex("[’‘]"), "'").replace(Regex("[-\u2010-\u2015]"), " ")

private fun words(value: String): List<String> = Regex("""[a-z0-9]+(?:'[a-z]+)?""").findAll(value).map { it.value }.toList()
private data class CompiledPattern(val rule: TextPattern, val phrases: List<List<String>>, val verbs: List<List<String>>, val targets: List<List<String>>)
internal data class TextAssessment(val ids: List<String>, val limitations: List<String>)

internal class TextAnalyzer(private val spec: RuleSpec, private val urls: UrlAnalyzer) {
    private val patterns = spec.patterns.map { pattern ->
        CompiledPattern(pattern, pattern.phrases.map { words(normalizeText(it)) }, pattern.verbs.map { words(normalizeText(it)) }, pattern.targets.map { words(normalizeText(it)) })
    }
    private fun startsAt(tokens: List<String>, phrase: List<String>, index: Int) = phrase.withIndex().all { (offset, word) -> tokens.getOrNull(index + offset) == word }
    private fun negated(tokens: List<String>, index: Int, end: Int = index) =
        tokens.subList((index - spec.textFeatures.negationWindowWords).coerceAtLeast(0), end.coerceAtMost(tokens.size)).any { it in spec.textFeatures.negations }

    private fun request(tokens: List<String>, pattern: CompiledPattern): Boolean {
        for (verb in pattern.verbs) {
            for (index in tokens.indices) {
                if (!startsAt(tokens, verb, index) || negated(tokens, index)) continue
                val start = index + verb.size
                for (targetIndex in start..minOf(start + pattern.rule.maxGapWords, tokens.size)) {
                    if (negated(tokens, index, targetIndex)) continue
                    for (target in pattern.targets) {
                        if (target == listOf("password") && tokens.getOrNull(targetIndex - 1) == "time" && tokens.getOrNull(targetIndex - 2) == "one") continue
                        if (startsAt(tokens, target, targetIndex)) return true
                    }
                }
            }
        }
        return false
    }

    fun assess(input: ScanInput): TextAssessment {
        val normalized = normalizeText(input.content)
        if (normalized.length > spec.limits.textCharacters * 4) throw InputException("INPUT_TOO_LONG")
        val sentences = normalized.split(Regex("[.!?;,\r\n]+")).map(::words)
        val ids = mutableListOf<String>()
        val limitations = mutableListOf<String>()
        for (pattern in patterns) {
            if (input.scanType !in pattern.rule.scanTypes) continue
            val matched = sentences.any { tokens ->
                if (pattern.phrases.isNotEmpty()) pattern.phrases.any { phrase ->
                    tokens.indices.any { index -> startsAt(tokens, phrase, index) && !negated(tokens, index) }
                } else request(tokens, pattern)
            }
            if (matched) ids += pattern.rule.id
        }
        val links = Regex("""(?:https?://|www\.)[^${jsSpaceCharacters}<>"'\u0000-\u001f]+""", RegexOption.IGNORE_CASE).findAll(input.content).toList()
        if (links.size > spec.limits.linksPerText) throw InputException("TOO_MANY_LINKS")
        for (link in links) {
            try { ids += urls.assess(link.value.replace(Regex("""[),.;!?]+$"""), "")).ids }
            catch (_: InputException) {
                ids += "text-unreadable-link"
                limitations += "At least one extracted link could not be analyzed within the supported URL syntax and limits."
            }
        }
        if (input.scanType == "job-offer") {
            val salary = Regex("""(?:₹|\brs\.?|\binr)[${jsSpaceCharacters}]*([0-9][0-9,]*)[${jsSpaceCharacters}]*(?:/[${jsSpaceCharacters}]*|per[${jsSpaceCharacters}]+)(month|week|day)\b""", RegexOption.IGNORE_CASE)
            if (salary.findAll(Normalizer.normalize(input.content, Normalizer.Form.NFKC)).any { match ->
                val amount = match.groupValues[1].replace(",", "").toDoubleOrNull() ?: Double.POSITIVE_INFINITY
                amount > (spec.textFeatures.salaryInr[match.groupValues[2].lowerRoot()] ?: Int.MAX_VALUE)
            }) ids += "job-salary"
            val addresses = input.content.split(Regex("""[${jsSpaceCharacters}<>()",;:]+""")).filter { "@" in it }
            if (addresses.size > spec.limits.mailboxesPerText) throw InputException("TOO_MANY_MAILBOXES")
            for (address in addresses) {
                try {
                    val mailbox = parseMailbox(address.replace(Regex("""[.!?]+$"""), ""), spec.limits)
                    if (urls.resemblesBrand(mailbox.domain)) ids += "job-recruiter-domain"
                } catch (_: InputException) { /* Unsupported mailboxes are not used for recruiter-domain matching. */ }
            }
        }
        return TextAssessment(ids, limitations)
    }
}
