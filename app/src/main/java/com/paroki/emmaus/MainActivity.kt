package com.paroki.emmaus
import android.app.Activity
import android.os.Bundle
import android.webkit.WebChromeClient
import android.webkit.PermissionRequest
import android.content.pm.PackageManager
import android.Manifest
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.Window
import android.view.WindowManager
class MainActivity : Activity() {
 private lateinit var webView: WebView
 private var pendingAudioRequest: PermissionRequest? = null
 @Suppress("SetJavaScriptEnabled")
 override fun onCreate(savedInstanceState: Bundle?) {
  super.onCreate(savedInstanceState)
  requestWindowFeature(Window.FEATURE_NO_TITLE)
  window.setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN,WindowManager.LayoutParams.FLAG_FULLSCREEN)
  webView=WebView(this)
  webView.settings.javaScriptEnabled=true
  webView.settings.domStorageEnabled=true
  webView.settings.allowFileAccess=true
  webView.settings.allowContentAccess=false
  webView.webViewClient=WebViewClient()
  webView.webChromeClient=object:WebChromeClient(){ override fun onPermissionRequest(request:PermissionRequest){ runOnUiThread { val audio= request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE); if(audio && ContextCompat.checkSelfPermission(this@MainActivity,Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED){ request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) } else if(audio){ pendingAudioRequest=request; ActivityCompat.requestPermissions(this@MainActivity,arrayOf(Manifest.permission.RECORD_AUDIO),501) } else request.deny() } } }
  webView.loadUrl("file:///android_asset/index.html")
  setContentView(webView)
 }
 override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,grantResults:IntArray){ super.onRequestPermissionsResult(requestCode,permissions,grantResults); if(requestCode==501){ val request=pendingAudioRequest; pendingAudioRequest=null; if(grantResults.isNotEmpty() && grantResults[0]==PackageManager.PERMISSION_GRANTED) request?.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else request?.deny() } }
 override fun onBackPressed(){if(::webView.isInitialized && webView.canGoBack())webView.goBack() else super.onBackPressed()}
 override fun onDestroy(){if(::webView.isInitialized){webView.stopLoading();webView.loadUrl("about:blank");webView.destroy()};super.onDestroy()}
}