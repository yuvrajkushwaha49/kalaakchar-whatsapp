package com.pragatiai.pragati_ai

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** The signed-in account, kept so notifications work while the app is closed. */
class PushAccount(val server: String, private val token: String, val isAgent: Boolean) {

    /** Returns the HTTP status, or 0 when the server can't be reached. */
    fun request(method: String, path: String, json: String? = null): Int {
        val connection = try {
            URL("$server/api$path").openConnection() as HttpURLConnection
        } catch (_: Exception) {
            return 0
        }
        return try {
            connection.requestMethod = method
            connection.connectTimeout = 6000
            connection.readTimeout = 6000
            connection.setRequestProperty("Authorization", "Bearer $token")
            if (json != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(json.toByteArray()) }
            }
            connection.responseCode
        } catch (_: Exception) {
            0
        } finally {
            connection.disconnect()
        }
    }

    fun save(context: Context) {
        val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.ENCRYPT_MODE, key()) }
        val sealed = cipher.iv + cipher.doFinal(token.toByteArray())
        prefs(context).edit()
            .putString("server", server)
            .putString("token", Base64.encodeToString(sealed, Base64.NO_WRAP))
            .putBoolean("agent", isAgent)
            .apply()
    }

    companion object {
        private const val CIPHER = "AES/GCM/NoPadding"
        private const val KEY = "push_account"
        private const val IV_BYTES = 12

        fun prefs(context: Context) = context.getSharedPreferences("push", Context.MODE_PRIVATE)

        /** Null when nobody is signed in. */
        fun load(context: Context): PushAccount? {
            val prefs = prefs(context)
            val server = prefs.getString("server", null) ?: return null
            val sealed = Base64.decode(prefs.getString("token", null) ?: return null, Base64.NO_WRAP)
            return try {
                val cipher = Cipher.getInstance(CIPHER)
                cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, IV_BYTES))
                val token = String(cipher.doFinal(sealed, IV_BYTES, sealed.size - IV_BYTES))
                PushAccount(server, token, prefs.getBoolean("agent", true))
            } catch (_: Exception) {
                null // The phone lost its key. Opening the app saves the account again.
            }
        }

        fun clear(context: Context) =
            prefs(context).edit().remove("server").remove("token").remove("agent").remove("ready").apply()

        private fun key(): SecretKey {
            val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            (store.getKey(KEY, null) as? SecretKey)?.let { return it }
            val spec = KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
            return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
                .apply { init(spec) }
                .generateKey()
        }
    }
}
