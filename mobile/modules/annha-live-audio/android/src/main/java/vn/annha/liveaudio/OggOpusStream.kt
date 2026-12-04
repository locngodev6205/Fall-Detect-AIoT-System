package vn.annha.liveaudio

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Random

/** RFC 7845 pages, emitted during capture rather than waiting for a saved file. */
internal class OggOpusStream(private val emit: (ByteArray) -> Unit) {
  private val serial = Random().nextInt()
  private var sequence = 0
  private var granule = 0L
  private var headers = false
  private val packets = mutableListOf<ByteArray>()

  fun header(data: ByteArray) {
    if (headers) return
    val magic = "OpusHead".toByteArray(Charsets.US_ASCII)
    val offset = (0..(data.size - magic.size)).firstOrNull { index ->
      magic.indices.all { data[index + it] == magic[it] }
    } ?: error("Missing Opus identification header")
    require(data.size >= offset + 19 && data[offset + 9].toInt() == 1) { "Expected mono Opus" }
    page(listOf(data.copyOfRange(offset, offset + 19)), 2, 0)
    val vendor = "AnNha".toByteArray(Charsets.UTF_8)
    val tags = ByteBuffer.allocate(16 + vendor.size).order(ByteOrder.LITTLE_ENDIAN)
      .put("OpusTags".toByteArray(Charsets.US_ASCII)).putInt(vendor.size).put(vendor).putInt(0).array()
    page(listOf(tags), 0, 0)
    headers = true
  }

  fun packet(packet: ByteArray) {
    check(headers) { "Missing Opus headers" }
    require(packet.isNotEmpty() && packet.size <= 1275 * 3) { "Invalid Opus packet" }
    val toc = packet[0].toInt() and 255
    val config = toc ushr 3
    val samples = when {
      config >= 16 -> 120 shl (config and 3)
      config >= 12 -> 480 shl (config and 1)
      config and 3 == 3 -> 2880
      else -> 480 shl (config and 3)
    }
    val count = when (toc and 3) {
      0 -> 1
      3 -> { require(packet.size >= 2); packet[1].toInt() and 63 }
      else -> 2
    }
    require(count > 0 && samples * count <= 5760)
    granule += samples * count
    packets.add(packet)
    if (packets.size >= 10) flush() // Usually 200 ms; well within the relay idle timeout.
  }

  private fun flush() {
    if (packets.isEmpty()) return
    page(packets, 0, granule)
    packets.clear()
  }

  private fun page(packets: List<ByteArray>, flags: Int, position: Long) {
    val lacing = packets.flatMap { packet -> List(packet.size / 255) { 255 } + (packet.size % 255) }
    require(lacing.size <= 255)
    val size = 27 + lacing.size + packets.sumOf { it.size }
    require(size <= 32768)
    val bytes = ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN)
      .put("OggS".toByteArray(Charsets.US_ASCII)).put(0.toByte()).put(flags.toByte())
      .putLong(position).putInt(serial).putInt(sequence++).putInt(0).put(lacing.size.toByte())
    lacing.forEach { bytes.put(it.toByte()) }
    packets.forEach { bytes.put(it) }
    val raw = bytes.array()
    var crc = 0
    raw.forEach { byte ->
      crc = crc xor ((byte.toInt() and 255) shl 24)
      repeat(8) { crc = if (crc and Int.MIN_VALUE != 0) (crc shl 1) xor 0x04c11db7 else crc shl 1 }
    }
    ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN).putInt(22, crc)
    emit(raw)
  }
}
