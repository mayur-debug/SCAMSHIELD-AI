package ai.scamshield.android.data

import android.content.Context
import android.icu.text.IDNA
import ai.scamshield.engine.*

fun createEngine(context: Context): FraudEngine {
    val spec = context.assets.open("fraud-rules/english.v1.json").bufferedReader().use { sharedJson.decodeFromString<RuleSpec>(it.readText()) }
    val pack = context.assets.open("fraud-rules/multilingual.v1.json").bufferedReader().use { sharedJson.decodeFromString<RulePack>(it.readText()) }
    val idna = IDNA.getUTS46Instance(IDNA.USE_STD3_RULES or IDNA.CHECK_BIDI or IDNA.CHECK_CONTEXTJ or IDNA.NONTRANSITIONAL_TO_ASCII)
    return FraudEngine(spec,pack) { host ->
        val info = IDNA.Info()
        val output = StringBuilder()
        idna.nameToASCII(host, output, info)
        require(!info.hasErrors())
        output.toString()
    }
}
