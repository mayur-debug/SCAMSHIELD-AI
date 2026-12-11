package ai.scamshield.android.data

import java.io.ByteArrayInputStream
import org.junit.Assert.*
import org.junit.Test

class ReadBoundedTest {
    @Test fun acceptsAnExactSizeStreamWithoutTruncating() {
        val bytes = ByteArray(16384) { (it % 251).toByte() }
        assertArrayEquals(bytes, readBounded(ByteArrayInputStream(bytes), bytes.size))
    }
    @Test fun rejectsAnOversizedStreamBeforeReturningData() {
        try { readBounded(ByteArrayInputStream(ByteArray(16385)), 16384); fail("Oversized stream accepted") }
        catch (_: IllegalArgumentException) { }
    }
}
