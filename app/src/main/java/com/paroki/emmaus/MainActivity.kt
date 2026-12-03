package com.paroki.emmaus

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.Settings
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.Window
import android.view.WindowManager
import android.widget.Toast
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var pendingAudioRequest: PermissionRequest? = null
    private val executor = Executors.newSingleThreadExecutor()
    private val prefs by lazy { getSharedPreferences("emmaus_updates", Context.MODE_PRIVATE) }
    private var downloadId = -1L
    private var pendingInstallPath: String? = null

    private val downloadReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != DownloadManager.ACTION_DOWNLOAD_COMPLETE) return
            val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
            if (id != downloadId) return
            verifyDownloadedUpdate()
        }
    }

    @Suppress("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestWindowFeature(Window.FEATURE_NO_TITLE)
        window.setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN, WindowManager.LayoutParams.FLAG_FULLSCREEN)
        webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.allowFileAccess = true
        webView.settings.allowContentAccess = false
        webView.webViewClient = WebViewClient()
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val audio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    if (audio && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    } else if (audio) {
                        pendingAudioRequest = request
                        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 501)
                    } else request.deny()
                }
            }
        }
        webView.loadUrl("file:///android_asset/index.html")
        setContentView(webView)
        registerReceiver(downloadReceiver, IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE))
        createUpdateChannel()
        checkForUpdates()
    }

    private fun checkForUpdates() {
        val installed = packageManager.getPackageInfo(packageName, 0).versionCode.toLong()
        val cachedCode = prefs.getLong("update_code", 0L)
        val lastCheck = prefs.getLong("last_check", 0L)
        if (cachedCode > installed) {
            showUpdateDialog(cachedCode)
            if (System.currentTimeMillis() - lastCheck < 6 * 60 * 60 * 1000L) return
        } else if (System.currentTimeMillis() - lastCheck < 6 * 60 * 60 * 1000L) return

        executor.execute {
            try {
                val connection = (URL("https://api.github.com/repos/project10dollar-png/emmaus/releases/latest").openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10000
                    readTimeout = 10000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "EMMAUS-Android-Updater")
                }
                val json = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                connection.disconnect()
                val tag = json.optString("tag_name")
                val code = Regex("(\\d+)$").find(tag)?.groupValues?.get(1)?.toLongOrNull() ?: return@execute
                if (code <= installed) {
                    prefs.edit().putLong("last_check", System.currentTimeMillis()).apply()
                    return@execute
                }
                val assets = json.optJSONArray("assets") ?: return@execute
                var apkUrl = ""
                var checksumUrl = ""
                for (i in 0 until assets.length()) {
                    val asset = assets.getJSONObject(i)
                    when (asset.optString("name")) {
                        "Emmaus.apk" -> apkUrl = asset.optString("browser_download_url")
                        "Emmaus.apk.sha256" -> checksumUrl = asset.optString("browser_download_url")
                    }
                }
                if (!apkUrl.startsWith("https://") || !checksumUrl.startsWith("https://")) return@execute
                val checksumConnection = URL(checksumUrl).openConnection() as HttpURLConnection
                checksumConnection.connectTimeout = 10000
                checksumConnection.readTimeout = 10000
                checksumConnection.setRequestProperty("User-Agent", "EMMAUS-Android-Updater")
                val checksum = checksumConnection.inputStream.bufferedReader().use { it.readText() }.trim().substringBefore(" ").lowercase()
                checksumConnection.disconnect()
                if (!checksum.matches(Regex("[a-f0-9]{64}"))) return@execute
                val notes = json.optString("body", "Pembaruan EMMAUS tersedia.")
                prefs.edit().putLong("update_code", code).putString("update_tag", tag)
                    .putString("update_url", apkUrl).putString("update_sha256", checksum)
                    .putString("update_notes", notes).putLong("last_check", System.currentTimeMillis()).apply()
                runOnUiThread {
                    showUpdateNotification(tag)
                    showUpdateDialog(code)
                }
            } catch (_: Exception) {
                // Private GitHub repositories cannot be checked anonymously; retry on a later launch.
            }
        }
    }

    private fun showUpdateDialog(code: Long) {
        if (isFinishing || isDestroyed) return
        val installed = packageManager.getPackageInfo(packageName, 0).versionCode.toLong()
        if (code <= installed) return
        val tag = prefs.getString("update_tag", "Versi baru") ?: "Versi baru"
        val notes = prefs.getString("update_notes", "Pembaruan EMMAUS tersedia.") ?: "Pembaruan EMMAUS tersedia."
        AlertDialog.Builder(this)
            .setTitle("Pembaruan EMMAUS tersedia")
            .setMessage("$tag\n\n$notes")
            .setNegativeButton("Nanti", null)
            .setPositiveButton("Unduh & pasang") { _, _ -> downloadUpdate() }
            .show()
    }

    private fun createUpdateChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel("emmaus_updates", "Pembaruan EMMAUS", NotificationManager.IMPORTANCE_DEFAULT)
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun showUpdateNotification(tag: String) {
        val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
        val pending = PendingIntent.getActivity(this, 701, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            android.app.Notification.Builder(this, "emmaus_updates")
        } else {
            @Suppress("DEPRECATION")
            android.app.Notification.Builder(this)
        }.setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Pembaruan EMMAUS tersedia")
            .setContentText("Versi $tag siap diunduh.")
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        getSystemService(NotificationManager::class.java).notify(702, notification)
    }

    private fun downloadUpdate() {
        val url = prefs.getString("update_url", null)
        if (url.isNullOrBlank()) {
            Toast.makeText(this, "Tautan pembaruan belum tersedia.", Toast.LENGTH_LONG).show()
            return
        }
        try {
            val request = DownloadManager.Request(Uri.parse(url))
                .setTitle("EMMAUS — pembaruan")
                .setDescription("Mengunduh APK resmi EMMAUS")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, "Emmaus-update.apk")
            downloadId = (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
            Toast.makeText(this, "Pembaruan sedang diunduh.", Toast.LENGTH_LONG).show()
        } catch (_: Exception) {
            Toast.makeText(this, "Unduhan tidak dapat dimulai.", Toast.LENGTH_LONG).show()
        }
    }

    private fun verifyDownloadedUpdate() {
        val file = File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Emmaus-update.apk")
        if (!file.exists()) {
            Toast.makeText(this, "File pembaruan tidak ditemukan.", Toast.LENGTH_LONG).show()
            return
        }
        executor.execute {
            try {
                val digest = MessageDigest.getInstance("SHA-256").digest(file.readBytes())
                    .joinToString("") { "%02x".format(it) }
                val expected = prefs.getString("update_sha256", "") ?: ""
                if (!digest.equals(expected, true)) {
                    file.delete()
                    runOnUiThread { Toast.makeText(this, "Verifikasi keamanan APK gagal. File dihapus.", Toast.LENGTH_LONG).show() }
                    return@execute
                }
                runOnUiThread { installUpdate(file) }
            } catch (_: Exception) {
                runOnUiThread { Toast.makeText(this, "APK tidak dapat diverifikasi.", Toast.LENGTH_LONG).show() }
            }
        }
    }

    private fun installUpdate(file: File) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
            pendingInstallPath = file.absolutePath
            startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
            Toast.makeText(this, "Izinkan EMMAUS memasang pembaruan, lalu kembali ke aplikasi.", Toast.LENGTH_LONG).show()
            return
        }
        try {
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
            val install = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(install)
        } catch (_: Exception) {
            Toast.makeText(this, "Pemasang Android tidak dapat dibuka.", Toast.LENGTH_LONG).show()
        }
    }

    override fun onResume() {
        super.onResume()
        val path = pendingInstallPath ?: return
        pendingInstallPath = null
        val file = File(path)
        if (file.exists() && (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls())) {
            installUpdate(file)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 501) {
            val request = pendingAudioRequest
            pendingAudioRequest = null
            if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) request?.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else request?.deny()
        }
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        try { unregisterReceiver(downloadReceiver) } catch (_: Exception) {}
        executor.shutdown()
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.loadUrl("about:blank")
            webView.destroy()
        }
        super.onDestroy()
    }
}
