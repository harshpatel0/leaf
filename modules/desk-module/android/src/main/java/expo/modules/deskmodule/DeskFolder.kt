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
 * is Android's own. `changed` hears of every file that's new, or gone.
 */
class DeskFolder(root: File, private val changed: (List<File>) -> Unit) {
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
        changed(listOf(file))
      }

      override fun drop() {
        stream.close()
        part.delete()
      }
    }
  }

  /** Something in here that may be changed: not the whole of it, nor what Android keeps for apps. */
  private fun mine(path: String): File {
    val file = at(path)
    if (!file.exists()) throw DeskRefusal(GONE)
    if (file == root || file == File(root, "Android")) throw DeskRefusal("Android needs that folder")
    return file
  }

  private fun into(path: String): File = at(path).also { if (!it.isDirectory) throw DeskRefusal("That folder is no longer on your phone") }

  private fun pathOf(file: File): String = file.path.removePrefix(root.path + File.separator)

  /** The path of a file that Android named. */
  fun pathTo(file: File): String {
    val here = file.canonicalFile
    if (!here.path.startsWith(root.path + File.separator)) throw DeskRefusal("LeafDesk can’t change what’s on a memory card yet")
    return pathOf(here)
  }

  private fun filesIn(file: File): List<File> = if (file.isDirectory) file.walk().filter { it.isFile }.toList() else listOf(file)

  fun makeFolder(path: String, name: String): String {
    val folder = File(into(path), checked(name))
    if (folder.exists()) throw DeskRefusal(TAKEN)
    if (!folder.mkdir()) throw DeskRefusal("Your phone couldn’t make that folder")
    return pathOf(folder)
  }

  fun rename(path: String, name: String): String {
    val from = mine(path)
    val to = File(from.parentFile, checked(name))
    if (to.name == from.name) return path
    // Shared storage doesn't tell capitals apart: then it's the same file, and only its name changes.
    if (to.exists() && !to.name.equals(from.name, ignoreCase = true)) throw DeskRefusal(TAKEN)
    shift(from, to)
    return pathOf(to)
  }

  private fun shift(from: File, to: File) {
    val before = filesIn(from)
    if (!from.renameTo(to)) throw DeskRefusal("Your phone couldn’t move “${from.name}”")
    changed(before + before.map { File(to, it.path.removePrefix(from.path)) })
  }

  /** Each keeps its name, or gets a number after it if that's taken. Gives where they are now. */
  fun move(paths: List<String>, to: String): List<String> {
    val folder = into(to)
    val files = paths.map(::mine)
    files.forEach { if (folder.isWithin(it)) throw DeskRefusal("A folder can’t go inside itself") }
    return files.map { from ->
      if (from.parentFile == folder) return@map pathOf(from)
      pathOf(free(folder, from.name).also { shift(from, it) })
    }
  }

  fun copy(paths: List<String>, to: String): List<String> {
    val folder = into(to)
    val files = paths.map(::mine)
    files.forEach { if (folder.isWithin(it)) throw DeskRefusal("A folder can’t go inside itself") }
    if (folder.usableSpace <= files.sumOf { file -> filesIn(file).sumOf { it.length() } }) throw DeskRefusal("There isn’t enough space on your phone")
    return files.map { from ->
      val made = free(folder, from.name)
      val done = try {
        from.copyRecursively(made)
      } catch (_: Exception) {
        false
      }
      if (!done) {
        made.deleteRecursively()
        throw DeskRefusal("Your phone couldn’t copy “${from.name}”")
      }
      // As old as what it's a copy of: some galleries go by that.
      if (made.isFile) made.setLastModified(from.lastModified())
      changed(filesIn(made))
      pathOf(made)
    }
  }

  /** For good: Android has no bin for files. */
  fun delete(paths: List<String>) {
    for (file in paths.map(::mine)) {
      val before = filesIn(file)
      val gone = file.deleteRecursively()
      changed(before)
      if (!gone) throw DeskRefusal("Your phone couldn’t delete all of “${file.name}”")
    }
  }

  private fun File.isWithin(folder: File) = this == folder || path.startsWith(folder.path + File.separator)

  /** A name nothing has yet, so nothing is ever replaced. */
  private fun free(folder: File, name: String): File {
    val dot = name.lastIndexOf('.').takeIf { it > 0 } ?: name.length
    return generateSequence(0) { it + 1 }.map { n -> File(folder, if (n == 0) name else "${name.substring(0, dot)} ($n)${name.substring(dot)}") }.first { !it.exists() }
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
    private const val TAKEN = "There’s already something with that name"

    /** A name you typed: used as it is or not at all. */
    private fun checked(typed: String): String {
      val name = typed.trim()
      if (name.isEmpty()) throw DeskRefusal("It needs a name")
      if (name.startsWith(".")) throw DeskRefusal("A name that starts with a full stop would be hidden")
      if (name.any { it.isISOControl() || it in "/\\:*?\"<>|" }) throw DeskRefusal("A name can’t have any of / \\ : * ? \" < > |")
      if (name.toByteArray().size > 200) throw DeskRefusal("That name is too long")
      return name
    }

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
