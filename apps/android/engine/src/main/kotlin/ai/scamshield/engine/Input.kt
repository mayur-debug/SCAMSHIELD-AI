package ai.scamshield.engine

import kotlinx.serialization.json.*

data class ScanInput(val scanType: String, val content: String, val sender: String? = null, val replyTo: String? = null)
data class Mailbox(val address: String, val domain: String, val displayName: String)

internal fun readInput(value: JsonElement, limits: Limits): ScanInput {
    val obj = value as? JsonObject ?: throw InputException("INVALID_INPUT")
    val type = (obj["scanType"] as? JsonPrimitive)?.takeIf { it.isString }?.content
    val content = (obj["content"] as? JsonPrimitive)?.takeIf { it.isString }?.content
    if (type !in listOf("url", "message", "email", "job-offer") || content == null) throw InputException("INVALID_INPUT")
    val allowed = if (type == "email") setOf("scanType", "content", "sender", "replyTo") else setOf("scanType", "content")
    if (obj.keys.any { it !in allowed }) throw InputException("INVALID_INPUT")
    if (content.length > if (type == "url") limits.urlCharacters else limits.textCharacters) throw InputException("INPUT_TOO_LONG")
    if (content.jsTrim().isEmpty()) throw InputException("INVALID_INPUT")
    fun optionalMailbox(field: String): String? {
        if (field !in obj) return null
        val text = (obj[field] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: throw InputException("INVALID_EMAIL")
        if (text.length > limits.emailCharacters || text.jsTrim().isEmpty()) throw InputException("INVALID_EMAIL")
        return text
    }
    return ScanInput(type!!, content, if (type == "email") optionalMailbox("sender") else null, if (type == "email") optionalMailbox("replyTo") else null)
}

internal fun parseMailbox(value: String, limits: Limits): Mailbox {
    if (value.length > limits.emailCharacters || value.any { it.code in 0..31 || it.code in 127..159 }) throw InputException("INVALID_EMAIL")
    val display = Regex("""^([^<>]*)<([^<>]+)>$""").matchEntire(value.jsTrim())
    val address = (display?.groupValues?.get(2) ?: value).jsTrim().lowerRoot()
    val match = Regex("""^([a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+)@([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)$""", RegexOption.IGNORE_CASE).matchEntire(address)
        ?: throw InputException("INVALID_EMAIL")
    val local = match.groupValues[1]
    val domain = match.groupValues[2]
    if (local.length > 64 || domain.length > 253 || local.startsWith(".") || local.endsWith(".") || ".." in local ||
        "." !in domain || domain.split(".").any { !Regex("""^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$""", RegexOption.IGNORE_CASE).matches(it) }) throw InputException("INVALID_EMAIL")
    return Mailbox(address, domain, display?.groupValues?.get(1)?.jsTrim()?.lowerRoot() ?: "")
}
