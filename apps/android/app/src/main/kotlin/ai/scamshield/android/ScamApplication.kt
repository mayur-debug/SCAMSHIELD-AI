package ai.scamshield.android

import android.app.Application
import ai.scamshield.android.data.*

class ScamApplication : Application() {
    val engine by lazy { createEngine(this) }
    val repository by lazy { LocalRepository(this, engine) }
    val ruleRepository by lazy { RuleRepository(this,engine) }
    val guidance by lazy { ai.scamshield.engine.Guidance(assets.open("translations/guidance.v1.json").bufferedReader().use { ai.scamshield.engine.sharedJson.parseToJsonElement(it.readText()) } as kotlinx.serialization.json.JsonObject) }
    val fileProcessor by lazy { FileProcessor(this) }
    val localModels by lazy { LocalModels(this) }
}
