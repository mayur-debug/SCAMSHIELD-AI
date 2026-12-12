package ai.scamshield.android

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import ai.scamshield.engine.*
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import android.os.SystemClock

@RunWith(AndroidJUnit4::class)
class ModelDeviceTest {
    @Test fun bundledAndroidOnnxOutputsMatchPythonAndWasmFixtures() = runBlocking {
        val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as ScamApplication
        val fixtures = sharedJson.parseToJsonElement(app.assets.open("test-vectors/ml.v1.json").bufferedReader().use { it.readText() }).jsonObject
        val tolerance = fixtures.getValue("signalTolerance").jsonPrimitive.double
        val timings = mutableMapOf<String, MutableList<Double>>()
        fixtures.getValue("vectors").jsonArray.forEach { item ->
            val fixture = item.jsonObject
            val task = fixture.getValue("task").jsonPrimitive.content
            val start = SystemClock.elapsedRealtimeNanos()
            val assessment = app.localModels.assess(task, fixture.getValue("content").jsonPrimitive.content)
            timings.getOrPut(task) { mutableListOf() } += (SystemClock.elapsedRealtimeNanos() - start) / 1e6
            assertEquals(fixture.getValue("id").toString(), fixture.getValue("signal").jsonPrimitive.double, assessment.signal, tolerance)
            assertEquals(fixture.getValue("positive").jsonPrimitive.boolean, assessment.positive)
        }
        // Aggregate timings contain no input, URLs, tokens or per-user data.
        timings.forEach { (task, values) -> println("MODEL_BENCHMARK $task firstMs=${values.first()} subsequentMeanMs=${values.drop(1).average()} samples=${values.size}") }
    }
}
