package ai.scamshield.android

import android.content.ContentValues
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.os.Build
import android.provider.MediaStore
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import ai.scamshield.android.data.*
import ai.scamshield.engine.*
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.File

@RunWith(AndroidJUnit4::class)
class OfflineDeviceTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val app get() = instrumentation.targetContext.applicationContext as ScamApplication

    @After fun cleanup() = runBlocking { app.repository.clearAll(); app.fileProcessor.clearTemporary() }

    @Test fun androidIcuMatchesAllSharedVectors() {
        val fixtures = sharedJson.parseToJsonElement(app.assets.open("test-vectors/analysis.v1.json").bufferedReader().use { it.readText() }).jsonObject
        fixtures.getValue("vectors").jsonArray.forEach { fixture ->
            val item = fixture.jsonObject
            val expected = item.getValue("expected").jsonObject
            val result = app.engine.analyze(item.getValue("input"))
            assertEquals(item["id"].toString(), expected.getValue("score").jsonPrimitive.int, result.score)
            assertEquals(expected.getValue("category").jsonPrimitive.content, result.category)
            assertEquals(expected.getValue("indicatorIds").jsonArray.map { it.jsonPrimitive.content }, result.indicators.map { it.id })
        }
        fixtures.getValue("invalidVectors").jsonArray.forEach { fixture ->
            val item = fixture.jsonObject
            try { app.engine.analyze(item.getValue("input")); fail(item["id"].toString()) }
            catch (error: InputException) { assertEquals(item.getValue("errorCode").jsonPrimitive.content, error.code) }
        }
    }

    @Test fun encryptedHistoryRequiresConsentAndCanBeDeleted() = runBlocking {
        val repository = app.repository
        repository.clearAll()
        repository.refresh()
        val result = app.engine.analyze("message", "Share your OTP PRIVATE_SENTINEL")
        assertFalse(repository.state.value.settings.historyEnabled)
        assertFalse(repository.save(result))
        assertFalse(File(app.filesDir, "scan-summaries.enc").exists())
        repository.configure(true, 7, "dark")
        assertTrue(repository.save(result))
        val bytes = File(app.filesDir, "scan-summaries.enc").readBytes()
        assertFalse(bytes.decodeToString().contains(result.id))
        assertFalse(bytes.decodeToString().contains("PRIVATE_SENTINEL"))
        val restarted = LocalRepository(app, app.engine)
        restarted.refresh()
        assertEquals(result.id, restarted.state.value.history.single().id)
        assertFalse(repository.export(false).decodeToString().contains("PRIVATE_SENTINEL"))
        repository.configure(false, 7, "dark")
        assertFalse(repository.save(app.engine.analyze("message", "Hi")))
        assertEquals(1, repository.state.value.history.size)
        repository.delete(result.id)
        assertTrue(repository.state.value.history.isEmpty())
        repository.clearAll()
        assertFalse(File(app.filesDir, "scan-summaries.enc").exists())
        assertEquals(Settings(), repository.state.value.settings)
    }

    @Test fun manifestHasNoNetworkOrPrivateMessagePermissions() {
        @Suppress("DEPRECATION")
        val permissions = app.packageManager.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions.orEmpty()
        listOf("android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE", "android.permission.READ_SMS", "android.permission.READ_CONTACTS", "android.permission.READ_EXTERNAL_STORAGE").forEach { assertFalse(it, it in permissions) }
        assertTrue("android.permission.CAMERA" in permissions)
    }

    private suspend fun withImage(bytes: ByteArray, type: String): Extraction {
        check(Build.VERSION.SDK_INT >= 29)
        val resolver = app.contentResolver
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, "scamshield-synthetic-test.png")
            put(MediaStore.MediaColumns.MIME_TYPE, "image/png")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        })!!
        try {
            resolver.openOutputStream(uri)!!.use { it.write(bytes) }
            return withTimeout(60000) { app.fileProcessor.extract(type, uri) }
        } finally { resolver.delete(uri, null, null) }
    }

    private fun textBitmap() = Bitmap.createBitmap(1200, 500, Bitmap.Config.ARGB_8888).also { bitmap ->
        Canvas(bitmap).apply {
            drawColor(Color.WHITE)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK; textSize = 64f }
            drawText("Share your OTP now", 60f, 160f, paint)
            drawText("Pay a registration fee", 60f, 300f, paint)
        }
    }

    @Test fun bundledQrDecodesWithoutOpeningDestination() = runBlocking {
        val bytes = instrumentation.context.assets.open("qr.png").use { it.readBytes() }
        assertEquals("https://example.com", withImage(bytes, "qr").text)
    }

    @Test fun bundledEnglishOcrExtractsAndScoresSyntheticImage() = runBlocking {
        val bytes = ByteArrayOutputStream().also { output -> textBitmap().let { it.compress(Bitmap.CompressFormat.PNG, 100, output); it.recycle() } }.toByteArray()
        val extracted = withImage(bytes, "screenshot")
        assertTrue(extracted.text, extracted.text.contains("OTP", true))
        assertTrue(app.engine.analyze("message", extracted.text).indicators.any { it.id == "text-otp-request" })
    }

    private fun pdf(scanned: Boolean, pages: Int = 1): ByteArray {
        val document = PdfDocument()
        try {
            repeat(pages) { number ->
                val page = document.startPage(PdfDocument.PageInfo.Builder(1200, 500, number + 1).create())
                if (scanned) textBitmap().let { page.canvas.drawBitmap(it, 0f, 0f, null); it.recycle() }
                else page.canvas.drawText("Share your OTP now", 60f, 160f, Paint().apply { color = Color.BLACK; textSize = 64f })
                document.finishPage(page)
            }
            return ByteArrayOutputStream().also { document.writeTo(it) }.toByteArray()
        } finally { document.close() }
    }

    @Test fun isolatedPdfExtractsNativeTextAndCleansTemporaryFile() = runBlocking {
        val result = PdfClient(app).extract(pdf(false)) { error("Native text should not need OCR on Android 15+") }
        assertTrue(result.text, result.text.contains("OTP"))
        assertTrue(app.cacheDir.listFiles().orEmpty().none { it.name.startsWith("scan-pdf-") })
    }

    @Test fun imageOnlyPdfUsesBundledOcr() = runBlocking {
        val resolver = app.contentResolver
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, "scamshield-synthetic-test.pdf")
            put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        })!!
        try {
            resolver.openOutputStream(uri)!!.use { it.write(pdf(true)) }
            val result = app.fileProcessor.extract("pdf", uri)
            assertTrue(result.text, result.text.contains("OTP", true))
            assertTrue(result.limitations.any { it.contains("used English OCR") })
        } finally { resolver.delete(uri, null, null) }
    }

    @Test fun oversizedPdfIsRejectedAndTemporaryFileRemoved() = runBlocking {
        try { PdfClient(app).extract(pdf(false, 21)) { error("Unexpected OCR") }; fail("Too many pages accepted") }
        catch (_: IllegalStateException) { }
        assertTrue(app.cacheDir.listFiles().orEmpty().none { it.name.startsWith("scan-pdf-") })
    }
}
