package com.switchlite.app

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import okhttp3.OkHttpClient
import okhttp3.Request
import kotlin.concurrent.thread

/** True when the server's version.txt names a newer build than the installed one. */
fun isNewer(serverText: String, installed: Long): Boolean = serverText.trim().toLongOrNull()?.let { it > installed } ?: false

/** Asks the laptop server for a newer build and installs it from /app.apk. [onText] runs off the main thread. */
class Updater(private val context: Context, private val onText: (String?) -> Unit) {
    private val http = OkHttpClient()
    private fun url(host: String, path: String) = "http://$host:${Config.SERVER_PORT}$path"

    fun check(host: String) = thread(name = "update-check") {
        try {
            val installed = context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode
            val text = http.newCall(Request.Builder().url(url(host, "/version")).build()).execute().use { if (it.isSuccessful) it.body.string() else "" }
            onText(if (isNewer(text, installed)) "Update available" else null)
        } catch (_: Exception) {
            onText(null) // no server, or it has no build to offer
        }
    }

    fun install(host: String) = thread(name = "update-install") {
        try {
            onText("Downloading update…")
            val installer = context.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            // From Android 12 an app that installed itself before can update without a prompt. The first time still asks.
            if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            val id = installer.createSession(params)
            installer.openSession(id).use { session ->
                http.newCall(Request.Builder().url(url(host, "/app.apk")).build()).execute().use { r ->
                    check(r.isSuccessful) { "server has no app to offer" }
                    session.openWrite("app.apk", 0, -1).use { out ->
                        r.body.byteStream().copyTo(out)
                        session.fsync(out)
                    }
                }
                val done = PendingIntent.getBroadcast(
                    context, id, Intent(context, InstallResult::class.java), PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                )
                onText("Installing… the app will close. Open it again after.")
                session.commit(done.intentSender)
            }
        } catch (e: Exception) {
            onText("Update failed: ${e.message}")
        }
    }
}

/** Gets the installer's answer. If Android wants a tap to confirm, shows its screen. */
class InstallResult : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -1) == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            val confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) ?: return
            context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}
