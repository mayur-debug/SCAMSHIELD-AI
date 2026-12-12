package ai.scamshield.android

import android.app.Application
import ai.scamshield.android.data.*

class ScamApplication : Application() {
    val engine by lazy { createEngine(this) }
    val repository by lazy { LocalRepository(this, engine) }
    val fileProcessor by lazy { FileProcessor(this) }
    val localModels by lazy { LocalModels(this) }
}
