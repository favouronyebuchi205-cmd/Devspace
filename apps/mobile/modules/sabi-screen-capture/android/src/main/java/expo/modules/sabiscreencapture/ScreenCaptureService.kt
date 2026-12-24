package expo.modules.sabiscreencapture

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.util.concurrent.atomic.AtomicBoolean

class ScreenCaptureService : Service() {
  private var projection: MediaProjection? = null
  private var virtualDisplay: VirtualDisplay? = null
  private var imageReader: ImageReader? = null
  private var worker: HandlerThread? = null
  private var workerHandler: Handler? = null
  private val processing = AtomicBoolean(false)
  private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }
  private var lastTextAt = 0L
  @Volatile private var stopping = false

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> stopCapture()
      ACTION_START -> startCapture(intent)
    }
    return START_NOT_STICKY
  }

  private fun startCapture(intent: Intent) {
    if (projection != null) return
    stopping = false
    val notification = buildNotification()
    if (Build.VERSION.SDK_INT >= 29) {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification,
        android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, 0)
    val resultData = if (Build.VERSION.SDK_INT >= 33) {
      intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(EXTRA_RESULT_DATA)
    }
    if (resultData == null) {
      publishState("error")
      stopCapture()
      return
    }

    try {
      val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      projection = manager.getMediaProjection(resultCode, resultData)
      val metrics = DisplayMetrics()
      @Suppress("DEPRECATION")
      (getSystemService(Context.WINDOW_SERVICE) as WindowManager).defaultDisplay.getRealMetrics(metrics)
      val width = metrics.widthPixels.coerceAtLeast(1)
      val height = metrics.heightPixels.coerceAtLeast(1)
      val density = metrics.densityDpi
      worker = HandlerThread("SabiScreenOCR").also { it.start() }
      workerHandler = Handler(worker!!.looper)
      imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
      imageReader!!.setOnImageAvailableListener({ reader -> processLatestFrame(reader.acquireLatestImage()) }, workerHandler)
      projection!!.registerCallback(object : MediaProjection.Callback() {
        override fun onStop() { stopCapture() }
      }, workerHandler)
      virtualDisplay = projection!!.createVirtualDisplay(
        "SABI AI screen understanding", width, height, density,
        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
        imageReader!!.surface, null, workerHandler
      )
      publishState("active")
    } catch (error: Exception) {
      publishState("error")
      stopCapture()
    }
  }

  private fun processLatestFrame(image: Image?) {
    if (image == null) return
    if (!processing.compareAndSet(false, true)) {
      image.close()
      return
    }
    var bitmap: Bitmap? = null
    var padded: Bitmap? = null
    try {
      val plane = image.planes.firstOrNull() ?: return
      val buffer = plane.buffer
      val pixelStride = plane.pixelStride
      val rowStride = plane.rowStride
      val rowPadding = rowStride - pixelStride * image.width
      val paddedWidth = image.width + rowPadding / pixelStride
      val paddedBitmap = Bitmap.createBitmap(paddedWidth, image.height, Bitmap.Config.ARGB_8888)
      padded = paddedBitmap
      paddedBitmap.copyPixelsFromBuffer(buffer)
      bitmap = Bitmap.createBitmap(paddedBitmap, 0, 0, image.width, image.height)
    } catch (_: Exception) {
      bitmap?.recycle()
      bitmap = null
    } finally {
      padded?.recycle()
      image.close()
    }

    val frame = bitmap
    if (frame == null) {
      processing.set(false)
      return
    }
    val now = System.currentTimeMillis()
    if (now - lastTextAt < 1200L) {
      frame.recycle()
      processing.set(false)
      return
    }
    lastTextAt = now
    recognizer.process(InputImage.fromBitmap(frame, 0))
      .addOnSuccessListener { result ->
        val text = result.text.trim()
        if (text.isNotEmpty()) {
          sendBroadcast(Intent(ACTION_TEXT).setPackage(packageName).putExtra(EXTRA_TEXT, text.take(12000)))
        }
      }
      .addOnCompleteListener {
        frame.recycle()
        processing.set(false)
      }
  }

  private fun stopCapture() {
    if (stopping) return
    stopping = true
    try { virtualDisplay?.release() } catch (_: Exception) { }
    virtualDisplay = null
    try { imageReader?.close() } catch (_: Exception) { }
    imageReader = null
    try { projection?.stop() } catch (_: Exception) { }
    projection = null
    try { recognizer.close() } catch (_: Exception) { }
    worker?.quitSafely()
    worker = null
    workerHandler = null
    processing.set(false)
    publishState("stopped")
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun publishState(state: String) {
    sendBroadcast(Intent(ACTION_STATE).setPackage(packageName).putExtra(EXTRA_STATE, state))
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= 26) {
      val manager = getSystemService(NotificationManager::class.java)
      manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "SABI screen sharing", NotificationManager.IMPORTANCE_LOW))
    }
  }

  private fun buildNotification(): Notification {
    val stopIntent = PendingIntent.getService(
      this, 1, Intent(this, ScreenCaptureService::class.java).setAction(ACTION_STOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_menu_view)
      .setContentTitle("SABI AI screen sharing is active")
      .setContentText("On-device text recognition is running. Tap Stop to end sharing.")
      .setOngoing(true)
      .addAction(android.R.drawable.ic_media_pause, "Stop", stopIntent)
      .build()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    if (projection != null) stopCapture()
    super.onDestroy()
  }

  companion object {
    const val ACTION_START = "expo.modules.sabiscreencapture.START"
    const val ACTION_STOP = "expo.modules.sabiscreencapture.STOP"
    const val ACTION_TEXT = "expo.modules.sabiscreencapture.TEXT"
    const val ACTION_STATE = "expo.modules.sabiscreencapture.STATE"
    const val EXTRA_RESULT_CODE = "resultCode"
    const val EXTRA_RESULT_DATA = "resultData"
    const val EXTRA_TEXT = "recognizedText"
    const val EXTRA_STATE = "captureState"
    private const val CHANNEL_ID = "sabi-screen-sharing"
    private const val NOTIFICATION_ID = 7843
  }
}
