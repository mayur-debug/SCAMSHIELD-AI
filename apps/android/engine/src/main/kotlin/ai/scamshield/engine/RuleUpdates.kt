package ai.scamshield.engine

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.X509EncodedKeySpec
import java.time.Instant
import java.util.Base64

const val MAX_RULE_FILE_BYTES = 128 * 1024
const val MAX_RULE_PAYLOAD_BYTES = 64 * 1024
@Serializable data class TrustedRuleKey(val id: String, val spki: String)
@Serializable data class RuleTrust(val format: Int, val keys: List<TrustedRuleKey>)
@Serializable data class SignedRules(val format: Int, val keyId: String, val payload: String, val sha256: String, val signature: String)
@Serializable data class RuleUpdateState(val format: Int = 1, val highestSequence: Long = 0, val highestDigest: String = "", val active: SignedRules? = null)
data class VerifiedRules(val envelope: SignedRules, val sequence: Long, val expiresAt: String, val pack: RulePack)

class RuleVerifier(private val spec: RuleSpec, private val bundled: RulePack, private val trusted: List<TrustedRuleKey>) {
    private fun shallowJson(raw: String): JsonElement {
        var depth = 0; var quoted = false; var escaped = false
        for (char in raw) {
            if (quoted) {
                if (escaped) escaped = false else if (char == '\\') escaped = true else if (char == '"') quoted = false
            } else when (char) {
                '"' -> quoted = true
                '{', '[' -> { depth++; require(depth <= 16) }
                '}', ']' -> { depth--; require(depth >= 0) }
            }
        }
        require(depth == 0 && !quoted)
        return sharedJson.parseToJsonElement(raw)
    }
    private fun obj(value: JsonElement, keys: Set<String>): JsonObject = value.jsonObject.also { require(it.keys == keys) }
    private fun str(value: JsonElement): String = value.jsonPrimitive.also { require(it.isString) }.content
    private fun number(value: JsonElement, min: Long, max: Long): Long {
        val primitive = value.jsonPrimitive; require(!primitive.isString)
        val n = primitive.double; require(n.isFinite() && n >= min && n <= max && n == n.toLong().toDouble()); return n.toLong()
    }
    private fun version(value: String) = Regex("""^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})$""").matches(value)
    private fun strings(value: JsonElement, max: Int): List<String> {
        val items = value.jsonArray; require(items.size in 1..max)
        return items.map { str(it).also { s -> require(s.length in 1..80 && Regex("""[\p{L}\p{M}\p{N} '’-]+""").matches(s) && unicodeWords(s).size in 1..6) } }.also { require(it.distinct().size == it.size) }
    }
    fun pack(value: JsonElement): RulePack {
        val data = obj(value,setOf("version","weights","languages")); val name = str(data.getValue("version")); require(version(name))
        val weights = data.getValue("weights").jsonObject; require(weights.size <= spec.indicators.size)
        val mapped = weights.mapValues { (key,v) -> require(key in spec.indicators); number(v,0,100).toInt() }
        val langs = obj(data.getValue("languages"),setOf("hi","gu"))
        val languages = langs.mapValues { (_,v) ->
            val lang = obj(v,setOf("negations","patterns")); val patterns = lang.getValue("patterns").jsonArray; require(patterns.size in 1..32)
            LanguageRules(strings(lang.getValue("negations"),12),patterns.map { p ->
                val source = p.jsonObject; val id = str(source.getValue("id")); val kind = str(source.getValue("kind"))
                require(id in spec.indicators && (id.startsWith("text-") || id.startsWith("job-")) && id != "text-unreadable-link")
                if (kind == "phrase") {
                    obj(p,setOf("id","kind","phrases")); LocalPattern(id,kind,phrases=strings(source.getValue("phrases"),12))
                } else {
                    obj(p,setOf("id","kind","targets","verbs","gap")); require(kind == "request")
                    LocalPattern(id,kind,targets=strings(source.getValue("targets"),12),verbs=strings(source.getValue("verbs"),12),gap=number(source.getValue("gap"),0,4).toInt())
                }
            })
        }
        return RulePack(name,languages,mapped)
    }
    private fun base64(value: String, max: Int): ByteArray {
        require(value.length <= ((max+2)/3)*4 && Regex("""(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?""").matches(value))
        return Base64.getDecoder().decode(value).also { require(it.size <= max && Base64.getEncoder().encodeToString(it) == value) }
    }
    private fun der(raw: ByteArray): ByteArray {
        require(raw.size == 64)
        fun integer(start: Int): ByteArray {
            val bytes = raw.copyOfRange(start,start+32); val nonzero = bytes.dropWhile { it == 0.toByte() }; val trimmed = if (nonzero.isEmpty()) byteArrayOf(0) else nonzero.toByteArray()
            val positive = if (trimmed[0].toInt() and 0x80 != 0) byteArrayOf(0)+trimmed else trimmed
            return byteArrayOf(2,positive.size.toByte())+positive
        }
        val body = integer(0)+integer(32); return byteArrayOf(0x30,body.size.toByte())+body
    }
    fun verify(bytes: ByteArray, now: Instant = Instant.now()): VerifiedRules {
        require(bytes.size <= MAX_RULE_FILE_BYTES)
        val source = obj(shallowJson(bytes.decodeToString(throwOnInvalidSequence=true)),setOf("format","keyId","payload","sha256","signature"))
        require(number(source.getValue("format"),1,1) == 1L)
        val id = str(source.getValue("keyId")); require(Regex("[a-z0-9-]{1,64}").matches(id))
        val envelope = SignedRules(1,id,str(source.getValue("payload")),str(source.getValue("sha256")),str(source.getValue("signature")))
        val key = trusted.firstOrNull { it.id == id } ?: throw IllegalArgumentException("Untrusted signer")
        val payload = base64(envelope.payload,MAX_RULE_PAYLOAD_BYTES)
        require(!(payload.size >= 3 && payload[0] == 0xef.toByte() && payload[1] == 0xbb.toByte() && payload[2] == 0xbf.toByte()))
        val digest = MessageDigest.getInstance("SHA-256").digest(payload).joinToString("") { "%02x".format(it.toInt() and 255) }
        require(Regex("[a-f0-9]{64}").matches(envelope.sha256) && digest == envelope.sha256)
        val publicKey = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(base64(key.spki,256))) as ECPublicKey
        require(publicKey.params.order.toString(16) == "ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551")
        val verifier = Signature.getInstance("SHA256withECDSA"); verifier.initVerify(publicKey); verifier.update("ScamShield AI offline rules v1\n".encodeToByteArray()); verifier.update(payload)
        require(verifier.verify(der(base64(envelope.signature,64))))
        val data = obj(shallowJson(payload.decodeToString(throwOnInvalidSequence=true)),setOf("format","engineVersion","sequence","issuedAt","expiresAt","pack"))
        require(number(data.getValue("format"),1,1) == 1L && str(data.getValue("engineVersion")) == spec.version)
        val sequence = number(data.getValue("sequence"),1,1_000_000_000)
        fun date(value: JsonElement): Instant {
            val raw = str(value)
            require(Regex("""\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z""").matches(raw))
            val parsed = Instant.parse(raw)
            require(parsed.toString() == raw.replace(".000Z","Z"))
            return parsed
        }
        val issued = date(data.getValue("issuedAt")); val expires = date(data.getValue("expiresAt"))
        require(!issued.isAfter(now.plusSeconds(300)) && expires.isAfter(now) && expires.isAfter(issued) && !expires.isAfter(issued.plusSeconds(366L*86400)))
        val pack = pack(data.getValue("pack")); require(pack.version != bundled.version)
        return VerifiedRules(envelope,sequence,str(data.getValue("expiresAt")),pack)
    }
    fun state(bytes: ByteArray?): RuleUpdateState {
        if (bytes == null) return RuleUpdateState()
        require(bytes.size <= MAX_RULE_FILE_BYTES+1024)
        val value = shallowJson(bytes.decodeToString(throwOnInvalidSequence=true))
        val source = obj(value,setOf("format","highestSequence","highestDigest","active"))
        val state = sharedJson.decodeFromJsonElement<RuleUpdateState>(source)
        require(state.format == 1 && state.highestSequence in 0..1_000_000_000 && if (state.highestSequence == 0L) state.highestDigest == "" else Regex("[a-f0-9]{64}").matches(state.highestDigest))
        return state
    }
    fun accept(previous: RuleUpdateState, release: VerifiedRules): RuleUpdateState {
        require(release.sequence > previous.highestSequence) { "Use a newer release sequence. Restoring bundled rules preserves rollback protection." }
        return RuleUpdateState(highestSequence=release.sequence,highestDigest=release.envelope.sha256,active=release.envelope)
    }
    fun active(state: RuleUpdateState, now: Instant = Instant.now()): RulePack {
        val envelope = state.active ?: return bundled
        val release = verify(sharedJson.encodeToString(envelope).encodeToByteArray(),now)
        require(release.sequence == state.highestSequence && envelope.sha256 == state.highestDigest)
        return release.pack
    }
}
