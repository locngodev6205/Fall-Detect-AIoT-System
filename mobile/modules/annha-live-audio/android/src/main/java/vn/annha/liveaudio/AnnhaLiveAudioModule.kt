package vn.annha.liveaudio

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaFormat
import android.media.MediaRecorder
import android.os.Process
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicBoolean

class AnnhaLiveAudioModule : Module() {
  private val running = AtomicBoolean(false)
  private var recorder: AudioRecord? = null
  private var worker: Thread? = null

  override fun definition() = ModuleDefinition {
    Name("AnnhaLiveAudio")
    Events("onChunk", "onStopped")
    AsyncFunction("start") { startCapture() }
    AsyncFunction("stop") { stopCapture() }
    OnActivityEntersBackground { stopCapture() }
    OnDestroy { stopCapture() }
  }

  @Synchronized
  private fun startCapture() {
    check(!running.get() && worker?.isAlive != true) { "Microphone is already active" }
    val context = appContext.reactContext ?: error("No active application")
    check(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
      "Microphone permission is required"
    }
    val minimum = AudioRecord.getMinBufferSize(48000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    check(minimum > 0) { "Microphone format is unavailable" }
    val encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_OPUS)
    var source: AudioRecord? = null
    try {
      val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_OPUS, 48000, 1)
      format.setInteger(MediaFormat.KEY_BIT_RATE, 24000)
      encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      encoder.start()
      val input = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 48000,
        AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(minimum * 2, 7680))
      source = input
      check(input.state == AudioRecord.STATE_INITIALIZED) { "Microphone initialization failed" }
      input.startRecording()
      check(input.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "Microphone could not start" }
    } catch (error: Exception) {
      source?.release()
      try { encoder.stop() } catch (_: Exception) { }
      encoder.release()
      throw error
    }
    val input = source!!
    recorder = input
    running.set(true)
    worker = Thread({
      Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
      val pcm = ByteArray(1920) // 20 ms at 48 kHz, mono, signed 16-bit PCM.
      val deadline = android.os.SystemClock.elapsedRealtime() + 55000
      var samples = 0L
      var failed = false
      val ogg = OggOpusStream { data ->
        if (running.get()) sendEvent("onChunk", mapOf("data" to Base64.encodeToString(data, Base64.NO_WRAP)))
      }
      val info = MediaCodec.BufferInfo()
      fun drain() {
        while (running.get()) {
          val index = encoder.dequeueOutputBuffer(info, 0)
          if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
            val header = encoder.outputFormat.getByteBuffer("csd-0") ?: error("Missing Opus configuration")
            val data = ByteArray(header.remaining()); header.get(data)
            ogg.header(data)
          } else if (index >= 0) {
            try {
              val buffer = encoder.getOutputBuffer(index) ?: error("Missing encoded audio")
              buffer.position(info.offset); buffer.limit(info.offset + info.size)
              val data = ByteArray(info.size); buffer.get(data)
              if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) {
                if (data.isNotEmpty()) ogg.header(data)
              } else if (data.isNotEmpty()) ogg.packet(data)
            } finally { encoder.releaseOutputBuffer(index, false) }
          } else break
        }
      }
      try {
        while (running.get() && android.os.SystemClock.elapsedRealtime() < deadline) {
          var offset = 0
          while (running.get() && offset < pcm.size) {
            val size = input.read(pcm, offset, pcm.size - offset)
            if (size <= 0) {
              if (running.get()) error("Microphone read failed")
              break
            }
            offset += size
          }
          if (!running.get()) break
          var index = encoder.dequeueInputBuffer(10000)
          if (index < 0) { drain(); index = encoder.dequeueInputBuffer(10000) }
          check(index >= 0) { "Encoder cannot keep up" }
          val buffer = encoder.getInputBuffer(index) ?: error("Missing audio input")
          buffer.clear(); buffer.put(pcm, 0, offset)
          encoder.queueInputBuffer(index, 0, offset, samples * 1000000 / 48000, 0)
          samples += offset / 2
          drain()
        }
      } catch (_: Exception) {
        failed = running.get()
      } finally {
        running.set(false)
        try { input.stop() } catch (_: Exception) { }
        input.release()
        try { encoder.stop() } catch (_: Exception) { }
        encoder.release()
        sendEvent("onStopped", mapOf("failed" to failed))
      }
    }, "annha-live-microphone").also { it.start() }
  }

  @Synchronized
  private fun stopCapture() {
    running.set(false)
    try { recorder?.stop() } catch (_: Exception) { }
    worker?.join(2000)
    recorder = null
  }
}
