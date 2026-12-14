package com.switchlite.app.net

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiManager

/** Keeps this app on the Wi-Fi network (even with no internet) with low-latency mode on. */
class WifiBinding(context: Context, private val onChange: (Boolean) -> Unit) {
    private val connectivity = context.getSystemService(ConnectivityManager::class.java)
    private val lock = context.applicationContext.getSystemService(WifiManager::class.java)
        .createWifiLock(WifiManager.WIFI_MODE_FULL_LOW_LATENCY, "switchlite")

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            onChange(connectivity.bindProcessToNetwork(network))
        }

        override fun onLost(network: Network) {
            connectivity.bindProcessToNetwork(null)
            onChange(false)
        }
    }

    fun start() {
        lock.acquire()
        val request = NetworkRequest.Builder()
            .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
            .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        connectivity.requestNetwork(request, callback)
    }

    fun stop() {
        connectivity.unregisterNetworkCallback(callback)
        connectivity.bindProcessToNetwork(null)
        if (lock.isHeld) lock.release()
    }
}
