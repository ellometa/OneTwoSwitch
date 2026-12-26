plugins {
    id("com.android.application") // AGP 9 includes Kotlin support
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.switchlite.app"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "com.switchlite.app"
        minSdk = 29 // low-latency Wi-Fi lock
        targetSdk = 37
        versionCode = (System.currentTimeMillis() / 60000).toInt() // minutes since 1970: every build is newer
        versionName = "0.1"
    }
    buildFeatures { compose = true }
    buildTypes {
        release { // the build the server hands to phones: shrunk, about a tenth of the debug size
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName("debug") // same key, so it updates installed debug builds
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.12.00"))
    implementation("androidx.compose.material3:material3") // screen widgets
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("com.squareup.okhttp3:okhttp:5.5.1") // WebSocket client
    testImplementation("junit:junit:4.13.2")
}

// The server tells phones which version its APK has.
val writeVersion = tasks.register("writeVersion") {
    val code = android.defaultConfig.versionCode.toString()
    val out = layout.buildDirectory.file("outputs/apk/release/version.txt")
    doLast { out.get().asFile.writeText(code) }
}
tasks.configureEach { if (name == "assembleRelease") finalizedBy(writeVersion) }
