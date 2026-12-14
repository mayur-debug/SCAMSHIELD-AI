package ai.scamshield.engine

import kotlinx.serialization.Serializable

@Serializable data class LocalPattern(val id: String, val kind: String, val phrases: List<String> = emptyList(), val targets: List<String> = emptyList(), val verbs: List<String> = emptyList(), val gap: Int = 0)
@Serializable data class LanguageRules(val negations: List<String>, val patterns: List<LocalPattern>)
@Serializable data class RulePack(val version: String, val languages: Map<String, LanguageRules>, val weights: Map<String, Int> = emptyMap())
fun unicodeWords(value: String): List<String> = Regex("""[\p{L}\p{M}\p{N}]+""").findAll(normalizeText(value)).map { it.value }.toList()

class MultilingualAnalyzer(pack: RulePack) {
    private data class Pattern(val id: String, val kind: String, val phrases: List<List<String>>, val targets: List<List<String>>, val verbs: List<List<String>>, val gap: Int)
    private val compiled = pack.languages.values.map { language -> language.negations.map(::unicodeWords) to language.patterns.map { p -> Pattern(p.id,p.kind,p.phrases.map(::unicodeWords),p.targets.map(::unicodeWords),p.verbs.map(::unicodeWords),p.gap) } }
    fun assess(content: String, type: String): List<String> {
        if (!Regex("[\u0900-\u097f\u0a80-\u0aff]").containsMatchIn(content)) return emptyList()
        var work = 0
        fun starts(words: List<String>, phrase: List<String>, at: Int): Boolean {
            work += phrase.size.coerceAtLeast(1)
            if (work > 1_000_000) throw InputException("INPUT_TOO_LONG")
            return phrase.isNotEmpty() && phrase.withIndex().all { (i,w) -> words.getOrNull(at+i) == w }
        }
        val sentences = content.split(Regex("[.!?;,\r\n।॥]+")).map(::unicodeWords)
        val ids = linkedSetOf<String>()
        for ((negations,patterns) in compiled) for (p in patterns) {
            if (p.id.startsWith("job-") && type != "job-offer") continue
            for (words in sentences) {
                fun negated(start: Int, end: Int) = negations.any { neg -> (maxOf(0,start-4)..minOf(words.lastIndex,end+3)).any { starts(words,neg,it) } }
                if (p.kind == "phrase") {
                    if (words.indices.any { i -> p.phrases.any { phrase -> starts(words,phrase,i) && !negated(i,i+phrase.size-1) } }) ids += p.id
                } else for (i in words.indices) for (target in p.targets) if (starts(words,target,i)) {
                    for (j in maxOf(0,i-p.gap-4) until minOf(words.size,i+target.size+p.gap+1)) for (verb in p.verbs) {
                        val separate = j >= i+target.size || j+verb.size <= i
                        val gap = if (j >= i) j-i-target.size else i-j-verb.size
                        if (separate && gap <= p.gap && starts(words,verb,j) && !negated(minOf(i,j),maxOf(i+target.size,j+verb.size)-1)) ids += p.id
                    }
                }
            }
        }
        return ids.toList()
    }
}
