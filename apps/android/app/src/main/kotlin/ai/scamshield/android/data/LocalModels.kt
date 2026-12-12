package ai.scamshield.android.data

import android.content.Context
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtLoggingLevel
import ai.onnxruntime.OrtSession
import ai.scamshield.engine.*
import java.nio.FloatBuffer
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlin.coroutines.coroutineContext

class LocalModels(private val context: Context) {
    private val mutex = Mutex()
    private val features by lazy {
        ModelFeatures(sharedJson.decodeFromString<ModelFeatureSpec>(context.assets.open("ml/features.v1.json").use { readBounded(it, 65536) }.decodeToString()))
    }
    val manifest: ModelManifest by lazy {
        sharedJson.decodeFromString<ModelManifest>(context.assets.open("models/manifest.json").use { readBounded(it, 65536) }.decodeToString()).also { manifest ->
            require(manifest.version == 1 && manifest.featureVersion == features.spec.version && manifest.maxModelBytes == 2097152)
            require(manifest.modelVersion == "0.5.0" && manifest.models.size == 2 && manifest.models.map { it.task }.toSet() == setOf("url-phishing", "sms-spam"))
            manifest.models.forEach { model ->
                require(model.version == manifest.modelVersion && model.file == model.task + ".onnx" && model.bytes in 1..manifest.maxModelBytes)
                require(Regex("[a-f0-9]{64}").matches(model.sha256) && model.threshold > 0 && model.threshold < 1)
                require(model.inputSize == if (model.task == "url-phishing") 25 else 2048)
            }
        }
    }
    private val environment by lazy { OrtEnvironment.getEnvironment(OrtLoggingLevel.ORT_LOGGING_LEVEL_FATAL, "ScamShield-local").also { it.setTelemetry(false) } }
    private val sessions = mutableMapOf<String, OrtSession>()
    private fun session(descriptor: ModelDescriptor): OrtSession = sessions.getOrPut(descriptor.task) {
        val bytes = context.assets.open("models/" + descriptor.file).use { readBounded(it, manifest.maxModelBytes) }
        require(bytes.size == descriptor.bytes)
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        require(digest == descriptor.sha256)
        OrtSession.SessionOptions().use { options ->
            options.setIntraOpNumThreads(1)
            options.setInterOpNumThreads(1)
            options.setSessionLogLevel(OrtLoggingLevel.ORT_LOGGING_LEVEL_FATAL)
            environment.createSession(bytes, options)
        }
    }
    suspend fun assess(task: String, content: String): ModelAssessment = withContext(Dispatchers.Default) {
        mutex.withLock {
            coroutineContext.ensureActive()
            val descriptor = manifest.models.single { it.task == task }
            val vector = features.extract(task, content)
            try {
                val runtime = session(descriptor)
                OnnxTensor.createTensor(environment, FloatBuffer.wrap(vector), longArrayOf(1, vector.size.toLong())).use { tensor ->
                    runtime.run(mapOf(descriptor.inputName to tensor)).use { output ->
                        val value = output.get(descriptor.outputName).orElseThrow().value as Array<*>
                        val probabilities = value.single() as FloatArray
                        require(probabilities.size == 2 && probabilities.all { it.isFinite() && it in -0.000001f..1.000001f })
                        coroutineContext.ensureActive()
                        val signal = probabilities[1].toDouble().coerceIn(0.0, 1.0)
                        ModelAssessment(task, signal, descriptor.threshold, signal >= descriptor.threshold)
                    }
                }
            } finally { vector.fill(0f) }
        }
    }
}
