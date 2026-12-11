package ai.scamshield.engine

import java.net.URI
import java.net.URLDecoder

internal data class UrlAssessment(val ids: List<String>, val assumedScheme: Boolean)
internal fun referenceDomain(host: String, domains: List<String>) = domains.any { host == it || host.endsWith("." + it) }

internal class UrlAnalyzer(private val spec: RuleSpec, private val toAscii: (String) -> String) {
    fun resemblesBrand(host: String, claimed: String = ""): Boolean {
        val candidates = host.split(Regex("[.-]")).map { label ->
            label.map { spec.urlFeatures.asciiLookalikes[it.toString()] ?: it.toString() }.joinToString("")
        }
        return spec.urlFeatures.brands.any { brand ->
            !referenceDomain(host, brand.domains) && (candidates.any { brand.name in it } || brand.name in claimed)
        }
    }

    fun assess(value: String): UrlAssessment {
        if (value.length > spec.limits.urlCharacters) throw InputException("INPUT_TOO_LONG")
        val raw = value.jsTrim()
        if (raw.isEmpty() || raw.any { jsWhitespace(it) || it.code in 0..31 || it.code in 127..159 || it == '\\' }) throw InputException("INVALID_URL")
        val scheme = Regex("""^([a-z][a-z0-9+.-]*):""", RegexOption.IGNORE_CASE).find(raw)?.groupValues?.get(1)?.lowerRoot()
        val barePort = Regex("""^(?:[^/:?#]+\.[^/:?#]+|localhost|\[[^\]]+\]):\d+(?:[/?#]|$)""", RegexOption.IGNORE_CASE).containsMatchIn(raw)
        if (scheme != null && !barePort && scheme !in listOf("http", "https")) throw InputException("UNSUPPORTED_SCHEME")
        val supplied = Regex("""^https?://""", RegexOption.IGNORE_CASE).containsMatchIn(raw)
        val destination = if (supplied) raw.substringAfter("://") else raw
        if (destination.firstOrNull() in listOf('/', '?', '#') || scheme != null && !barePort && !supplied) throw InputException("INVALID_URL")
        try {
            val authority = destination.split(Regex("[/?#]"), limit = 2).first()
            val userinfo = authority.substringBeforeLast("@", "")
            val originalHost = authority.substringAfterLast("@").replace(Regex(""":\d+$"""), "")
            val hostPort = authority.substringAfterLast("@")
            if (hostPort.startsWith("[") && ("]" !in hostPort || hostPort.substringAfter("]").let { it.isNotEmpty() && !it.startsWith(":") })) throw InputException("INVALID_URL")
            val portText = if (hostPort.startsWith("[")) hostPort.substringAfter("]", "").removePrefix(":") else hostPort.substringAfter(":", "")
            if (portText.isNotEmpty() && (portText.any { it !in '0'..'9' } || portText.toIntOrNull() !in 0..65535)) throw InputException("INVALID_URL")
            val port = portText.toIntOrNull()
            val hostRaw = if (hostPort.startsWith("[")) hostPort.substringBefore("]") + "]" else hostPort.substringBefore(":")
            var host = if (hostRaw.startsWith("[")) {
                if ("%" in hostRaw || URI("https://" + hostRaw).host == null) throw InputException("INVALID_URL")
                hostRaw.lowerRoot()
            } else toAscii(decode(hostRaw.replace("+", "%2B"))).lowerRoot().removeSuffix(".")
            if (!host.startsWith("[")) host = normalizeIpv4(host)
            val ip = host.startsWith("[") || Regex("""^\d+\.\d+\.\d+\.\d+$""").matches(host)
            if (host.isEmpty() || host.length > 253 || !ip && host.split(".").any { !Regex("""^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$""").matches(it) }) throw InputException("INVALID_URL")
            val query = destination.substringBefore("#").substringAfter("?", "").split("&").filter { it.isNotEmpty() }.map { entry ->
                decode(entry.substringBefore("=")) to decode(entry.substringAfter("=", ""))
            }
            val features = spec.urlFeatures
            val checks = linkedMapOf(
                "url-http" to (scheme == "http"),
                "url-long" to (raw.length > features.longUrlCharacters),
                "url-many-labels" to (!ip && host.split(".").size >= features.manyHostLabels),
                "url-ip-host" to ip,
                "url-punycode" to host.split(".").any { it.startsWith("xn--") },
                "url-mixed-script" to (Regex("""\p{IsLatin}""").containsMatchIn(originalHost) && Regex("""[\p{IsCyrillic}\p{IsGreek}]""").containsMatchIn(originalHost)),
                "url-shortener" to referenceDomain(host, features.shorteners),
                "url-userinfo" to (userinfo.substringBefore(":").isNotEmpty() || userinfo.substringAfter(":", "").isNotEmpty()),
                "url-encoded" to (Regex("""%[a-f0-9]{2}""", RegexOption.IGNORE_CASE).findAll(raw).count() >= 4 || Regex("""%(?:25|2f|40|3a|5c)""", RegexOption.IGNORE_CASE).containsMatchIn(raw)),
                "url-sensitive-query" to query.any { (key, _) -> normalizeText(key).replace(Regex("[^a-z0-9]"), "") in features.sensitiveQueryKeys },
                "url-nested-destination" to query.any { (_, value) -> Regex("""^https?://""", RegexOption.IGNORE_CASE).containsMatchIn(value.jsTrim()) },
                "url-brand-lookalike" to resemblesBrand(host),
                "url-structure" to (host.split(".").filterNot { it.startsWith("xn--") }.sumOf { label -> label.count { it == '-' } } >= features.manyHyphens || port != null && port !in listOf(80, 443))
            )
            return UrlAssessment(checks.filterValues { it }.keys.toList(), !supplied)
        } catch (error: InputException) { throw error }
        catch (_: Exception) { throw InputException("INVALID_URL") }
    }

    private fun decode(value: String): String = URLDecoder.decode(value.replace(Regex("%(?![0-9a-fA-F]{2})"), "%25"), "UTF-8")

    private fun normalizeIpv4(host: String): String {
        val parts = host.split(".")
        val last = parts.last()
        if (!Regex("""^[0-9]+$""").matches(last) && !Regex("""^0x[0-9a-f]*$""", RegexOption.IGNORE_CASE).matches(last)) return host
        if (parts.size > 4) throw InputException("INVALID_URL")
        val numbers = parts.map { part ->
            val radix = if (part.startsWith("0x", true)) 16 else if (part.length > 1 && part.startsWith("0")) 8 else 10
            val digits = if (radix == 16) part.drop(2) else if (radix == 8) part.drop(1) else part
            if (digits.isEmpty()) 0L else digits.toLongOrNull(radix) ?: throw InputException("INVALID_URL")
        }
        if (numbers.dropLast(1).any { it !in 0..255 } || numbers.last() < 0 || numbers.last() >= (1L shl (8 * (5 - numbers.size)))) throw InputException("INVALID_URL")
        var total = numbers.last()
        numbers.dropLast(1).forEachIndexed { index, number -> total += number shl (8 * (3 - index)) }
        return (3 downTo 0).joinToString(".") { ((total shr (it * 8)) and 255).toString() }
    }
}
