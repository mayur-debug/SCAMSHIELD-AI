package ai.scamshield.engine

import kotlinx.serialization.json.*

class Guidance(private val resource: JsonObject) {
    fun language(code: String): JsonObject = resource.getValue("languages").jsonObject.getValue(code.takeIf { it in listOf("en","hi","gu") } ?: "en").jsonObject
    fun label(code: String, key: String): String = language(code).getValue(key).jsonPrimitive.content
    fun topics(code: String): JsonObject = language(code).getValue("topics").jsonObject
    fun topic(result: AnalysisResult?): String {
        val ids = result?.indicators?.map { it.id }.orEmpty()
        return when {
            ids.any { it in listOf("text-otp-request","text-password-request","text-bank-request","text-identity-request","url-sensitive-query") } -> "credentials"
            result?.scanType == "job-offer" || ids.any { it.startsWith("job-") } -> "job"
            ids.any { it in listOf("text-payment","text-investment") } -> "payment"
            ids.any { it in listOf("text-threat","text-urgency") } -> "pressure"
            ids.any { it.startsWith("url-") || it in listOf("text-attachment","text-remote-access") } -> "links"
            else -> "general"
        }
    }
}
