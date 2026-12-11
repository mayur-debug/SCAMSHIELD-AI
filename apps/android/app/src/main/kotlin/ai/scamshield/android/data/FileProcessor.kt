package ai.scamshield.android.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.ByteArrayOutputStream
import java.io.InputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CompletableDeferred
import com.google.android.gms.tasks.Task
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

const val maxFileBytes = 5 * 1024 * 1024
data class Extraction(val text: String, val limitations: List<String>)
fun readBounded(input: InputStream, limit: Int): ByteArray {
    val output = ByteArrayOutputStream()
    val buffer = ByteArray(8192)
    while (true) {
        val count = input.read(buffer)
        if (count < 0) break
        require(output.size() + count <= limit) { "The file exceeds its processing limit." }
        output.write(buffer, 0, count)
    }
    return output.toByteArray()
}

class FileProcessor(private val context: Context) {
    private val mutex = Mutex()
    private var modelIdle = CompletableDeferred(Unit)
    init { removeTemporaryFiles() }
    private fun removeTemporaryFiles() {
        context.cacheDir.listFiles()?.filter { it.name.startsWith("scan-pdf-") && it.extension == "pdf" }?.forEach { it.delete() }
    }
    suspend fun clearTemporary() = withContext(Dispatchers.IO) { mutex.withLock { removeTemporaryFiles() } }
    suspend fun readUri(uri: Uri, limit: Int): ByteArray = withContext(Dispatchers.IO) {
        require(uri.scheme == "content") { "Choose a file through the Android document picker or a permitted share." }
        context.contentResolver.openInputStream(uri)?.use { readBounded(it, limit) } ?: error("The selected file is unavailable.")
    }
    suspend fun extract(type: String, uri: Uri): Extraction = mutex.withLock {
        withTimeout(90000) {
            // Cancelling await() cannot interrupt ML Kit's native task. Wait for
            // its completion before allocating another selected-file task.
            modelIdle.await()
            require(type in listOf("screenshot", "qr", "pdf"))
            val bytes = readUri(uri, maxFileBytes)
            require(bytes.isNotEmpty()) { "The selected file is empty." }
            if (type == "pdf") {
                require(bytes.take(5).toByteArray().decodeToString() == "%PDF-") { "Select a PDF with a valid signature." }
                PdfClient(context).extract(bytes, ::recognize)
            } else {
                val png = bytes.size >= 8 && bytes.take(8) == listOf(137,80,78,71,13,10,26,10).map { it.toByte() }
                val jpeg = bytes.size >= 3 && bytes[0] == 0xff.toByte() && bytes[1] == 0xd8.toByte() && bytes[2] == 0xff.toByte()
                require(png || jpeg) { "Only PNG and JPEG images are supported." }
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                require(bounds.outWidth in 1..4096 && bounds.outHeight in 1..4096 && bounds.outWidth.toLong() * bounds.outHeight <= 8_000_000) { "Images are limited to 4096 pixels per side and 8 megapixels." }
                val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: error("This image could not be decoded.")
                if (type == "qr") {
                    val scanner = BarcodeScanning.getClient(BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build())
                    val task = scanner.process(InputImage.fromBitmap(bitmap, 0))
                    val text = awaitModel(task) { bitmap.recycle(); scanner.close() }.firstOrNull()?.rawValue ?: error("No readable QR code was found.")
                    require(text.length <= 8192) { "QR payloads are limited to 8192 characters." }
                    Extraction(text, listOf("One QR code was decoded. Its destination or recipient has not been verified."))
                } else {
                    val text = recognize(bitmap)
                    require(text.isNotBlank()) { "No readable English text was found." }
                    require(text.length <= 20000) { "Extracted text exceeds 20,000 characters." }
                    Extraction(text, listOf("Local English OCR can misread text and amounts. Review the extracted content. Aggregate OCR confidence is unavailable."))
                }
            }
        }
    }
    private suspend fun recognize(bitmap: Bitmap): String {
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        val task = recognizer.process(InputImage.fromBitmap(bitmap, 0))
        return awaitModel(task) { bitmap.recycle(); recognizer.close() }.text
    }
    private suspend fun <T> awaitModel(task: Task<T>, release: () -> Unit): T {
        val finished = CompletableDeferred<Unit>()
        modelIdle = finished
        task.addOnCompleteListener {
            try { release() } finally { finished.complete(Unit) }
        }
        return task.await()
    }
}
