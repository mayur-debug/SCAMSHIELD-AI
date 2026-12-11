package ai.scamshield.android.ui

import androidx.activity.compose.BackHandler
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.core.CameraSelector
import androidx.camera.view.PreviewView
import androidx.compose.runtime.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

@Composable
@androidx.annotation.OptIn(androidx.camera.core.ExperimentalGetImage::class)
fun CameraScanner(decoded: (String) -> Unit, error: (String) -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    val previewView = remember { PreviewView(context) }
    val onDecoded by rememberUpdatedState(decoded)
    val onError by rememberUpdatedState(error)
    var cameraReady by remember { mutableStateOf(false) }
    Text("Point the camera at one QR code. Decoded content stays unopened.")
    if (cameraReady) Text("Camera ready")
    AndroidView(factory = { previewView }, modifier = Modifier.fillMaxWidth().height(340.dp))
    DisposableEffect(lifecycle) {
        val executor = Executors.newSingleThreadExecutor()
        val scanner = BarcodeScanning.getClient(BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build())
        val finished = AtomicBoolean(false)
        val future = ProcessCameraProvider.getInstance(context)
        var provider: ProcessCameraProvider? = null
        var preview: Preview? = null
        var analysis: ImageAnalysis? = null
        var disposed = false
        future.addListener({
            if (!disposed) {
                try {
                    val cameras = future.get()
                    provider = cameras
                    val previewUseCase = Preview.Builder().build().apply { setSurfaceProvider(previewView.surfaceProvider) }
                    val analysisUseCase = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
                    preview = previewUseCase
                    analysis = analysisUseCase
                    analysisUseCase.setAnalyzer(executor) { proxy ->
                        val image = proxy.image
                        if (image == null || finished.get()) proxy.close()
                        else scanner.process(InputImage.fromMediaImage(image, proxy.imageInfo.rotationDegrees))
                            .addOnSuccessListener { codes -> codes.firstOrNull()?.rawValue?.let { value -> if (finished.compareAndSet(false, true) && !disposed) onDecoded(value) } }
                            .addOnFailureListener { if (finished.compareAndSet(false, true) && !disposed) onError("The camera frame could not be decoded. Try selecting a QR image.") }
                            .addOnCompleteListener { proxy.close() }
                    }
                    cameras.bindToLifecycle(lifecycle, CameraSelector.DEFAULT_BACK_CAMERA, previewUseCase, analysisUseCase)
                    cameraReady = true
                } catch (_: Exception) { if (!disposed) onError("The camera could not start. Check permission or select a QR image.") }
            }
        }, ContextCompat.getMainExecutor(context))
        onDispose {
            disposed = true
            finished.set(true)
            analysis?.clearAnalyzer()
            val useCases = listOfNotNull(preview, analysis).toTypedArray()
            if (useCases.isNotEmpty()) provider?.unbind(*useCases)
            scanner.close()
            executor.shutdown()
        }
    }
}
