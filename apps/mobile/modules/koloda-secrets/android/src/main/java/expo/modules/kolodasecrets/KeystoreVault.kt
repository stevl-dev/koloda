package expo.modules.kolodasecrets

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import uniffi.koloda_mobile_vault.VaultException
import uniffi.koloda_mobile_vault.SecretVault

private const val KEYSTORE = "AndroidKeyStore"
private const val KEY_ALIAS = "koloda-secrets"
private const val PREFERENCES = "koloda-secrets"
private const val TRANSFORMATION = "AES/GCM/NoPadding"
private const val TAG_BITS = 128

// WHY: file-level, not per instance — JS registers a new vault on every start, and the Keystore key is process-wide.
private val keyLock = Any()

// The app's secrets, each encrypted under an AES key that never leaves the Android Keystore.
// Stored as "<iv>:<ciphertext>", both Base64, in private shared preferences.
class KeystoreVault(context: Context) : SecretVault {
  private val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  override fun get(key: String): String? = guard {
    val stored = preferences.getString(key, null) ?: return@guard null
    val (iv, ciphertext) = stored.split(":", limit = 2).map { Base64.decode(it, Base64.NO_WRAP) }
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(TAG_BITS, iv))
    // WHY: some phones copy the app's data to a new phone in spite of `allowBackup`, but never the Keystore key, so a
    // value another phone encrypted is as good as gone. Only a failed tag proves that; any other failure may pass, and
    // read as a missing secret it would send the user to pair again for nothing.
    try {
      String(cipher.doFinal(ciphertext), Charsets.UTF_8)
    } catch (error: AEADBadTagException) {
      null
    }
  }

  override fun set(key: String, value: String) = guard {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.ENCRYPT_MODE, key())
    val ciphertext = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
    val stored = Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ciphertext, Base64.NO_WRAP)
    // WHY: commit, not apply — Rust reads the secret back as soon as this returns.
    if (!preferences.edit().putString(key, stored).commit()) throw IllegalStateException("could not store $key")
  }

  override fun remove(key: String) = guard {
    if (!preferences.edit().remove(key).commit()) throw IllegalStateException("could not remove $key")
  }

  fun clear() = guard {
    if (!preferences.edit().clear().commit()) throw IllegalStateException("could not remove every secret")
  }

  // INVARIANT: the read and the generation run under one lock; two first calls racing would each generate a key,
  // and the second would replace the first, losing whatever the first encrypted.
  private fun key(): SecretKey = synchronized(keyLock) {
    val keyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
    (keyStore.getKey(KEY_ALIAS, null) as SecretKey?)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
    generator.init(
      KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .build()
    )
    generator.generateKey()
  }

  // WHY: Rust expects failures as the `VaultError` it declared; any other exception would abort the call.
  private fun <T> guard(block: () -> T): T =
    try {
      block()
    } catch (error: VaultException) {
      throw error
    } catch (error: Exception) {
      throw VaultException.App("secret-store", error.message ?: error.toString())
    }
}
