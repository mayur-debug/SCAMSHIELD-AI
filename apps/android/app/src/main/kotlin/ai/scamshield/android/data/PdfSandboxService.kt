package ai.scamshield.android.data

import android.app.Service
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.*
import androidx.core.graphics.createBitmap
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit

internal const val pdfStart = 1
internal const val pdfAck = 2
internal const val pdfCancel = 3
internal const val pdfText = 10
internal const val pdfImage = 11
internal const val pdfDone = 12
internal const val pdfError = 13

class PdfSandboxService : Service() {
    private val executor = Executors.newSingleThreadExecutor()
    private val acknowledgement = Semaphore(0)
    private val messenger = Messenger(Handler(Looper.getMainLooper()) { message ->
        when (message.what) {
            pdfStart -> {
                val request = Message.obtain(message)
                executor.execute { try { render(request) } finally { request.recycle() } }
            }
            pdfAck -> acknowledgement.release()
            pdfCancel -> android.os.Process.killProcess(android.os.Process.myPid())
        }
        true
    })
    override fun onBind(intent: Intent): IBinder = messenger.binder
    @Suppress("DEPRECATION")
    private fun render(message: Message) {
        val reply = message.replyTo ?: return
        val descriptor = message.data.getParcelable<ParcelFileDescriptor>("document") ?: return
        fun send(what: Int, data: Bundle = Bundle()) { reply.send(Message.obtain(null, what).apply { this.data = data }) }
        try {
            descriptor.use { fd ->
                PdfRenderer(fd).use { renderer ->
                    require(renderer.pageCount <= 20)
                    for (number in 0 until renderer.pageCount) {
                        renderer.openPage(number).use { page ->
                            val text = if (Build.VERSION.SDK_INT >= 35) page.textContents.joinToString("\n") { it.text } else ""
                            val links = if (Build.VERSION.SDK_INT >= 35) page.linkContents.map { it.uri.toString() } else emptyList()
                            require(text.length <= 20000 && links.size <= 20 && links.all { it.length <= 8192 })
                            if (text.isNotBlank()) {
                                send(pdfText, Bundle().apply { putString("text", text); putStringArrayList("links", ArrayList(links)) })
                            } else {
                                val scale = minOf(1600.0 / maxOf(page.width, page.height), 2.0)
                                val width = (page.width * scale).toInt().coerceAtLeast(1)
                                val height = (page.height * scale).toInt().coerceAtLeast(1)
                                val bitmap = createBitmap(width, height)
                                try {
                                    bitmap.eraseColor(Color.WHITE)
                                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                                    val pipe = ParcelFileDescriptor.createPipe()
                                    try {
                                        send(pdfImage, Bundle().apply { putParcelable("image", pipe[0]); putStringArrayList("links", ArrayList(links)) })
                                        pipe[0].close()
                                        ParcelFileDescriptor.AutoCloseOutputStream(pipe[1]).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
                                    } finally { pipe.forEach { runCatching { it.close() } } }
                                } finally { bitmap.recycle() }
                            }
                        }
                        check(acknowledgement.tryAcquire(45, TimeUnit.SECONDS))
                    }
                }
            }
            send(pdfDone)
        } catch (_: Exception) {
            runCatching { send(pdfError) }
        }
    }
    override fun onDestroy() {
        executor.shutdownNow()
        super.onDestroy()
        android.os.Process.killProcess(android.os.Process.myPid())
    }
}
