package com.paroki.emmaus
import android.app.Activity
import android.os.Bundle
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.Window
import android.view.WindowManager
class MainActivity : Activity() {
 private lateinit var webView: WebView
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
  webView.webChromeClient=WebChromeClient()
  webView.loadUrl("file:///android_asset/index.html")
  setContentView(webView)
 }
 override fun onBackPressed(){if(::webView.isInitialized && webView.canGoBack())webView.goBack() else super.onBackPressed()}
 override fun onDestroy(){if(::webView.isInitialized){webView.stopLoading();webView.loadUrl("about:blank");webView.destroy()};super.onDestroy()}
}