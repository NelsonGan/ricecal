package expo.modules.ricecalwidgets

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import java.io.File
import java.net.URL
import org.json.JSONArray

/**
 * The drawings and the photograph the widgets show, one file each, named by the key
 * the document uses. The Kotlin half of the store's art in Swift.
 *
 * Copied out of the app because a widget is often drawn with no JS running, and the
 * key is all it has: the address of a picture moves with every over-the-air update.
 */
object ArtStore {
  private const val FOLDER = "widget-art"
  private const val TIMEOUT_MS = 15_000

  /** Moved on by a sign-out. A picture asked for before it is not written after it. */
  private var generation = 0

  /**
   * What was last drawn, kept decoded. A page of widgets draws the month's dishes on
   * the main thread on every scroll back to it, and a home screen of them on every
   * meal.
   */
  private val decoded = object : LruCache<String, Bitmap>(8 * 1024 * 1024) {
    override fun sizeOf(key: String, value: Bitmap) = value.byteCount
  }

  private fun folder(context: Context) = File(context.applicationContext.filesDir, FOLDER)

  fun read(context: Context, key: String): Bitmap? {
    if (!safe(key)) return null
    decoded.get(key)?.let { return it }
    val file = File(folder(context), key)
    if (file.exists()) {
      // Kept under the lock a sign-out clears it with, and only if it was not cleared
      // while this was being read.
      val started = synchronized(this) { generation }
      val picture = BitmapFactory.decodeFile(file.path) ?: return null
      synchronized(this) { if (started == generation) decoded.put(key, picture) }
      return picture
    }
    // The placeholder's, drawn when the store is empty: before the first launch, and
    // after a sign-out has cleared it.
    if (key == "food__rice-bowl") {
      return BitmapFactory.decodeResource(context.resources, R.drawable.rc_widget_mark)
    }
    return null
  }

  /** A key is a file name, so one that could climb out of the folder is not one. */
  private fun safe(key: String) = key.isNotEmpty() && !key.contains('/') && !key.startsWith(".")

  /**
   * Copies in the pictures not already here and, with `prune`, deletes the ones not
   * named. Answers whether anything was added. Reads the network, so never on the
   * main thread.
   */
  fun write(context: Context, json: String, prune: Boolean): Boolean {
    val folder = folder(context)
    val started = synchronized(this) { generation }
    val items = JSONArray(json)
    val keys = mutableSetOf<String>()
    var added = false

    for (index in 0 until items.length()) {
      val item = items.getJSONObject(index)
      val key = item.getString("key")
      if (!safe(key)) continue
      keys += key
      val file = File(folder, key)
      if (file.exists()) continue
      val small = runCatching { shrink(bytes(context, item.getString("uri")), item.getInt("px"), item.optDouble("aspect")) }
        .getOrNull() ?: continue
      synchronized(this) {
        if (started != generation) return false
        folder.mkdirs()
        // Written beside it and moved, so a widget never reads half a picture.
        val part = File(folder, ".$key")
        val format =
          if (small.hasAlpha()) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG
        part.outputStream().use { small.compress(format, 82, it) }
        if (part.renameTo(file)) added = true
      }
    }

    if (prune) {
      synchronized(this) {
        if (started != generation) return false
        folder.listFiles()?.filter { it.name !in keys }?.forEach {
          decoded.remove(it.name)
          it.delete()
        }
      }
    }
    return added
  }

  fun clear(context: Context) = synchronized(this) {
    generation += 1
    decoded.evictAll()
    folder(context).deleteRecursively()
    Unit
  }

  /**
   * A bundled drawing is a resource's name in a store build, a file after an
   * over-the-air update and an address on Metro in development.
   */
  @SuppressLint("DiscouragedApi")
  private fun bytes(context: Context, uri: String): ByteArray {
    if (uri.contains("://")) {
      val connection = URL(uri).openConnection()
      // Android's own default is to wait for ever, and the copies run in turn.
      connection.connectTimeout = TIMEOUT_MS
      connection.readTimeout = TIMEOUT_MS
      return connection.getInputStream().use { it.readBytes() }
    }
    val id = context.resources.getIdentifier(uri, "drawable", context.packageName)
    return context.resources.openRawResource(id).use { it.readBytes() }
  }

  /**
   * Halved while decoding, so a photograph is never in memory at its full size. With an
   * `aspect` (NaN without one), the middle is cut out at that shape.
   */
  private fun shrink(bytes: ByteArray, pixels: Int, aspect: Double): Bitmap? {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
    if (size.outWidth <= 0 || size.outHeight <= 0) return null
    // Of the piece that is kept: measured on the whole, an upright photograph left a strip
    // half as sharp as it is drawn.
    val kept =
      if (aspect > 0) minOf(size.outWidth.toDouble(), size.outHeight * aspect).toInt()
      else maxOf(size.outWidth, size.outHeight)
    var sample = 1
    while (kept / (sample * 2) >= pixels) sample *= 2
    val whole = BitmapFactory.decodeByteArray(
      bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample },
    ) ?: return null
    val picture = if (aspect > 0) cut(whole, aspect) else whole
    val scale = pixels.toFloat() / maxOf(picture.width, picture.height)
    if (scale >= 1) return picture
    return Bitmap.createScaledBitmap(
      picture,
      (picture.width * scale).toInt().coerceAtLeast(1),
      (picture.height * scale).toInt().coerceAtLeast(1),
      true,
    )
  }

  private fun cut(whole: Bitmap, aspect: Double): Bitmap {
    val width = minOf(whole.width.toDouble(), whole.height * aspect).toInt().coerceAtLeast(1)
    val height = (width / aspect).toInt().coerceIn(1, whole.height)
    return Bitmap.createBitmap(
      whole, (whole.width - width) / 2, (whole.height - height) / 2, width, height,
    )
  }
}
