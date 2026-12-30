package expo.modules.ricecalwidgets

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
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

  /** Moved on by a sign-out. A picture asked for before it is not written after it. */
  private var generation = 0

  private fun folder(context: Context) = File(context.applicationContext.filesDir, FOLDER)

  fun read(context: Context, key: String): Bitmap? {
    if (!safe(key)) return null
    val file = File(folder(context), key)
    if (file.exists()) return BitmapFactory.decodeFile(file.path)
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
      val small = runCatching { shrink(bytes(context, item.getString("uri")), item.getInt("px")) }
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
        folder.listFiles()?.filter { it.name !in keys }?.forEach { it.delete() }
      }
    }
    return added
  }

  fun clear(context: Context) = synchronized(this) {
    generation += 1
    folder(context).deleteRecursively()
    Unit
  }

  /**
   * A bundled drawing is a resource's name in a store build, a file after an
   * over-the-air update and an address on Metro in development.
   */
  @SuppressLint("DiscouragedApi")
  private fun bytes(context: Context, uri: String): ByteArray {
    if (uri.contains("://")) return URL(uri).openStream().use { it.readBytes() }
    val id = context.resources.getIdentifier(uri, "drawable", context.packageName)
    return context.resources.openRawResource(id).use { it.readBytes() }
  }

  /** Halved while decoding, so a photograph is never in memory at its full size. */
  private fun shrink(bytes: ByteArray, pixels: Int): Bitmap? {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
    val longest = maxOf(size.outWidth, size.outHeight)
    if (longest <= 0) return null
    var sample = 1
    while (longest / (sample * 2) >= pixels) sample *= 2
    val decoded = BitmapFactory.decodeByteArray(
      bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample },
    ) ?: return null
    val scale = pixels.toFloat() / maxOf(decoded.width, decoded.height)
    if (scale >= 1) return decoded
    return Bitmap.createScaledBitmap(
      decoded,
      (decoded.width * scale).toInt().coerceAtLeast(1),
      (decoded.height * scale).toInt().coerceAtLeast(1),
      true,
    )
  }
}
