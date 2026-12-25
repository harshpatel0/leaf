package expo.modules.deskmodule

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

/** Longer lists than this aren't sent whole. */
private const val MOST = 5000
private const val HALF = ".leafdesk-"
private const val DAY_MS = 86_400_000L
private const val GONE = "That’s no longer on your phone"

/**
 * The files under one folder, by their path within it. Nothing outside it can be reached, by `..` or by a link. Nothing here
 * is Android's own.
 */
class DeskFolder(root: File, private val added: (File) -> Unit) {
  private val root = root.canonicalFile

  private fun at(path: String): File {
    val file = File(root, path).canonicalFile
    if (file != root && !file.path.startsWith(root.path + File.separator)) throw DeskRefusal(GONE)
    return file
  }

  /** What's in a folder, except hidden things. In no order. */
  fun list(path: String): JSONObject {
    val inside = at(path).listFiles() ?: throw DeskRefusal("Leaf can’t open that folder")
    val shown = inside.filter { !it.name.startsWith(".") }
    val items = JSONArray()
    for (file in shown.take(MOST)) {
      val folder = file.isDirectory
      items.put(JSONObject().put("name", file.name).put("folder", folder).put("size", if (folder) 0 else file.length()).put("time", file.lastModified()))
    }
    return JSONObject().put("items", items).put("more", shown.size > MOST)
  }

  /** For a list of files from all over, with its path. Null for one that's gone, hidden, or in a hidden folder. */
  fun describe(file: File): JSONObject? {
    val here = file.canonicalFile
    if (!here.path.startsWith(root.path + File.separator) || !here.isFile) return null
    val path = here.path.removePrefix(root.path + File.separator)
    if (path.split(File.separator).any { it.startsWith(".") }) return null
    return JSONObject().put("name", here.name).put("path", path).put("folder", false).put("size", here.length()).put("time", here.lastModified())
  }

  fun seek(path: String): File = at(path).also { if (!it.isFile) throw DeskRefusal(GONE) }

  fun open(path: String): DeskStore.Source {
    val file = at(path)
    if (!file.isFile) throw DeskRefusal(GONE)
    return DeskStore.Source(file.name, file.length(), file.inputStream())
  }

  fun create(path: String, name: String, size: Long): DeskStore.Sink {
    val folder = at(path)
    // Only the folder everything goes to by default is made if it's missing.
    if (path == DOWNLOADS) folder.mkdirs()
    if (!folder.isDirectory) throw DeskRefusal("That folder is no longer on your phone")
    if (folder.usableSpace <= size) throw DeskRefusal("There isn’t enough space on your phone")
    // Left behind if the phone was turned off half-way through one.
    folder.listFiles { file -> file.name.startsWith(HALF) && file.name.endsWith(".part") && System.currentTimeMillis() - file.lastModified() > DAY_MS }?.forEach { it.delete() }
    val part = File(folder, "$HALF${UUID.randomUUID()}.part")
    return object : DeskStore.Sink {
      override val stream = FileOutputStream(part)

      override fun keep() {
        val file = reserve(folder, tidy(name))
        if (!part.renameTo(file)) {
          file.delete()
          throw DeskRefusal("Your phone couldn’t save that file")
        }
        added(file)
      }

      override fun drop() {
        stream.close()
        part.delete()
      }
    }
  }

  /** Takes a name nothing has yet, so nothing is ever replaced. */
  private fun reserve(folder: File, name: String): File {
    val dot = name.lastIndexOf('.').takeIf { it > 0 } ?: name.length
    var file = File(folder, name)
    var n = 1
    while (!file.createNewFile()) file = File(folder, "${name.substring(0, dot)} (${n++})${name.substring(dot)}")
    return file
  }

  companion object {
    const val DOWNLOADS = "Download"

    /** A name from elsewhere, made safe: no folders in it, not hidden, and not too long. */
    fun tidy(name: String): String {
      val plain = name.filter { !it.isISOControl() && it !in "/\\:*?\"<>|" }.trim().trimStart('.')
      if (plain.isEmpty()) return "File"
      val dot = plain.lastIndexOf('.').takeIf { it > 0 && plain.length - it <= 12 } ?: plain.length
      return plain.substring(0, minOf(dot, 60)) + plain.substring(dot)
    }
  }
}
