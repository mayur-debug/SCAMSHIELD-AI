package ai.scamshield.android.data

import android.content.*
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.*
import java.io.File
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import java.util.UUID

class PdfClient(private val context: Context) {
    @Suppress("DEPRECATION")
    suspend fun extract(bytes: ByteArray, recognize: suspend (Bitmap) -> String): Extraction = withContext(Dispatchers.IO) {
        val file = File.createTempFile("scan-pdf-", ".pdf", context.cacheDir)
        val connected = CompletableDeferred<Messenger>()
        val events = Channel<Message>(Channel.BUFFERED, onUndeliveredElement = { event -> event.data.getParcelable<ParcelFileDescriptor>("image")?.close() })
        val response = Messenger(Handler(Looper.getMainLooper()) { message ->
            val copy = Message.obtain(message)
            if (!events.trySend(copy).isSuccess) copy.data.getParcelable<ParcelFileDescriptor>("image")?.close()
            true
        })
        var remote: Messenger? = null
        var bound = false
        val connection = object : ServiceConnection {
            override fun onServiceConnected(name: ComponentName, binder: IBinder) { connected.complete(Messenger(binder)) }
            override fun onServiceDisconnected(name: ComponentName) { events.trySend(Message.obtain(null, pdfError)) }
            override fun onNullBinding(name: ComponentName) { connected.completeExceptionally(IllegalStateException("The PDF service is unavailable.")) }
        }
        try {
            file.writeBytes(bytes)
            val intent = Intent(context, PdfSandboxService::class.java)
            bound = if (Build.VERSION.SDK_INT >= 29) context.bindIsolatedService(intent, Context.BIND_AUTO_CREATE, "pdf_" + UUID.randomUUID().toString().replace("-", ""), context.mainExecutor, connection)
                else context.bindService(intent, connection, Context.BIND_AUTO_CREATE)
            check(bound)
            withTimeout(60000) {
                val service = connected.await()
                remote = service
                ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
                    service.send(Message.obtain(null, pdfStart).apply { replyTo = response; data = Bundle().apply { putParcelable("document", descriptor) } })
                }
                val text = StringBuilder()
                val links = mutableListOf<String>()
                var usedOcr = false
                while (true) {
                    val event = events.receive()
                    when (event.what) {
                        pdfText -> {
                            val pageText = event.data.getString("text") ?: error("The PDF text is unavailable.")
                            require(pageText.length <= 20000)
                            text.append(pageText).append('\n')
                            links += event.data.getStringArrayList("links").orEmpty()
                        }
                        pdfImage -> {
                            usedOcr = true
                            links += event.data.getStringArrayList("links").orEmpty()
                            val descriptor = event.data.getParcelable<ParcelFileDescriptor>("image") ?: error("The PDF page is unavailable.")
                            val imageBytes = ParcelFileDescriptor.AutoCloseInputStream(descriptor).use { readBounded(it, maxFileBytes) }
                            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                            BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.size, bounds)
                            require(bounds.outWidth in 1..1600 && bounds.outHeight in 1..1600)
                            val bitmap = BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.size) ?: error("The PDF page is unreadable.")
                            text.append(recognize(bitmap)).append('\n')
                        }
                        pdfDone -> break
                        else -> error("The PDF is unreadable, password-protected, or exceeds processing limits.")
                    }
                    require(text.length <= 20000 && links.size <= 20)
                    service.send(Message.obtain(null, pdfAck))
                }
                require(text.isNotBlank()) { "This PDF has no extractable text." }
                val combined = text.toString() + if (links.isNotEmpty()) "\nEmbedded links\n" + links.distinct().joinToString("\n") else ""
                require(combined.length <= 20000)
                Extraction(combined, listOf(
                    "PDF text order and link extraction can be incomplete. Document authenticity and attachments were not verified.",
                    if (usedOcr) "This device used English OCR for some PDF pages. Review characters and amounts. Embedded links require Android 15 or later." else "This device extracted selectable PDF text and supported links."
                ))
            }
        } finally {
            runCatching { remote?.send(Message.obtain(null, pdfCancel)) }
            if (bound) context.unbindService(connection)
            events.cancel()
            file.delete()
        }
    }
}
