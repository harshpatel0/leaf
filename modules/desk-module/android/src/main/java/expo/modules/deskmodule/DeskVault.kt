package expo.modules.deskmodule

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * A computer this phone is paired with. `may`: what you let it do besides see cards (`DeskPermission` in DeskModule.types.ts). `files`:
 * it may use photos and files without asking you each time.
 */
data class PairedComputer(val key: ByteArray, val name: String, val may: List<String>, val files: Boolean = false) {
  val id: String get() = idOf(key)

  companion object {
    /** Short, for telling computers apart. Not a proof of anything. */
    fun idOf(key: ByteArray): String = key.take(8).joinToString("") { "%02x".format(it) }
  }
}

/**
 * The phone's key and its computers. The key is encrypted by one that can't leave this phone's Keystore, so a copy of
 * these settings (a backup, a restore onto another phone) is worth nothing.
 */
class DeskVault(context: Context) {
  private val prefs = context.getSharedPreferences("leaf-desk", Context.MODE_PRIVATE)

  /** Made the first time. If the old one can't be read here (restored from another phone), nor can any computer be reached with it: start again. */
  @Synchronized
  fun keys(): DeskKeys {
    read()?.let { return it }
    val made = DeskKeys.create()
    val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.ENCRYPT_MODE, wrappingKey()) }
    val sealed = cipher.iv + cipher.doFinal(made.secret + made.public)
    prefs.edit().putString("key", Base64.encodeToString(sealed, Base64.NO_WRAP)).remove("computers").apply()
    return made
  }

  private fun read(): DeskKeys? = try {
    prefs.getString("key", null)?.let { Base64.decode(it, Base64.NO_WRAP) }?.let { sealed ->
      val cipher = Cipher.getInstance(CIPHER)
      cipher.init(Cipher.DECRYPT_MODE, wrappingKey(), GCMParameterSpec(128, sealed, 0, IV_BYTES))
      val both = cipher.doFinal(sealed, IV_BYTES, sealed.size - IV_BYTES)
      DeskKeys(both.copyOfRange(0, 32), both.copyOfRange(32, 64))
    }
  } catch (_: Exception) {
    null
  }

  /** Whether paired computers may call over Bluetooth. Pairing is what lets them, so it's on unless you've switched it off. The same goes for the next two. */
  var nearby: Boolean
    get() = prefs.getBoolean("nearby", true)
    set(on) = prefs.edit().putBoolean("nearby", on).apply()

  /** Whether the WiFi's way in may open by itself, for a computer that's shown it's near. */
  var wifi: Boolean
    get() = prefs.getBoolean("wifi", true)
    set(on) = prefs.edit().putBoolean("wifi", on).apply()

  /** Whether they may have the phone join them over WiFi Direct. */
  var direct: Boolean
    get() = prefs.getBoolean("direct", true)
    set(on) = prefs.edit().putBoolean("direct", on).apply()

  /** Whether they may call by cable. */
  var cable: Boolean
    get() = prefs.getBoolean("cable", true)
    set(on) = prefs.edit().putBoolean("cable", on).apply()

  @get:Synchronized
  val computers: List<PairedComputer>
    get() {
      val saved = JSONArray(prefs.getString("computers", null) ?: return emptyList())
      return (0 until saved.length()).map(saved::getJSONObject).map {
        PairedComputer(Base64.decode(it.getString("key"), Base64.NO_WRAP), it.getString("name"), it.getString("may").split(",").filter(String::isNotEmpty), it.optBoolean("files"))
      }
    }

  @Synchronized
  fun put(computer: PairedComputer) = write(computers.filter { it.id != computer.id } + computer)

  @Synchronized
  fun remove(id: String) = write(computers.filter { it.id != id })

  private fun write(computers: List<PairedComputer>) {
    val saved = JSONArray()
    for (c in computers) saved.put(JSONObject().put("key", Base64.encodeToString(c.key, Base64.NO_WRAP)).put("name", c.name).put("may", c.may.joinToString(",")).put("files", c.files))
    prefs.edit().putString("computers", saved.toString()).apply()
  }

  private fun wrappingKey(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
    val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build()
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(spec) }.generateKey()
  }

  private companion object {
    const val ALIAS = "leaf-desk"
    const val CIPHER = "AES/GCM/NoPadding"
    const val IV_BYTES = 12
  }
}
