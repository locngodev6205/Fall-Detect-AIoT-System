package vn.annha.liveaudio

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

class OggOpusStreamTest {
  @Test fun streamHasHeadersAndDecodableSilencePagesBeforeStop() {
    val pages = mutableListOf<ByteArray>()
    val stream = OggOpusStream { pages.add(it) }
    val header = ByteBuffer.allocate(19).order(ByteOrder.LITTLE_ENDIAN)
      .put("OpusHead".toByteArray()).put(1.toByte()).put(1.toByte())
      .putShort(312.toShort()).putInt(48000).putShort(0.toShort()).put(0.toByte()).array()
    stream.header(header)
    assertEquals(2, pages.size)
    repeat(200) { stream.packet(byteArrayOf(0xf8.toByte(), 0xff.toByte(), 0xfe.toByte())) }
    assertEquals(22, pages.size)
    pages.forEachIndexed { index, page ->
      assertEquals("OggS", String(page.copyOfRange(0, 4)))
      assertTrue(page.size <= 32768)
      assertEquals(index, ByteBuffer.wrap(page).order(ByteOrder.LITTLE_ENDIAN).getInt(18))
    }
    assertEquals(192000L, ByteBuffer.wrap(pages.last()).order(ByteOrder.LITTLE_ENDIAN).getLong(6))
    System.getenv("ANNHA_OGG_FIXTURE")?.let { name ->
      File(name).outputStream().use { output -> pages.forEach { output.write(it) } }
    }
  }

  @Test fun wrappedAndroidCodecHeaderIsRecognized() {
    val pages = mutableListOf<ByteArray>()
    val stream = OggOpusStream { pages.add(it) }
    val header = "OpusHead".toByteArray() + byteArrayOf(1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0)
    stream.header(ByteArray(16) + header)
    stream.header(header) // Some codecs also return BUFFER_FLAG_CODEC_CONFIG.
    assertEquals(2, pages.size)
  }
}
