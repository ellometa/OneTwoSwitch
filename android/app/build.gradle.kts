import javax.inject.Inject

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
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("debug") // same key, so it updates installed debug builds
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.12.00"))
    implementation("androidx.compose.material3:material3") // screen widgets
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("com.squareup.okhttp3:okhttp:5.5.1") // WebSocket client
    implementation("org.java-websocket:Java-WebSocket:1.6.1") // hosting phone: Android has no WebSocket server
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20261213") // unit tests run off the phone, where Android's org.json is a stub
}

// The server tells phones which version its APK has.
val writeVersion = tasks.register("writeVersion") {
    val code = android.defaultConfig.versionCode.toString()
    val out = layout.buildDirectory.file("outputs/apk/release/version.txt")
    doLast { out.get().asFile.writeText(code) }
}
tasks.configureEach { if (name == "assembleRelease") finalizedBy(writeVersion) }

// The judge phone shows the laptop's lobby page. Pack it into the app from server/, so there is one copy.
abstract class WebAssets @Inject constructor(private val files: FileSystemOperations, private val exec: ExecOperations) : DefaultTask() {
    @get:InputDirectory abstract val web: DirectoryProperty
    @get:InputDirectory abstract val three: DirectoryProperty
    @get:OutputDirectory abstract val out: DirectoryProperty

    @TaskAction fun pack() {
        files.sync {
            into(out)
            from(web) { into("web"); include("lobby.html", "lobby.css", "stage/*.js") }
            from(three.dir("build")) {
                into("web/vendor")
                include("three.module.min.js", "three.core.min.js")
                rename("three.module.min.js", "three.module.js")
            }
            from(three.dir("examples/jsm")) {
                into("web/vendor/addons")
                include("postprocessing/*.js", "shaders/*.js", "utils/*.js", "geometries/*.js", "objects/*.js", "math/*.js")
            }
        }
        // lobby.ts holds only erasable types: Node strips them, as the laptop server does when serving it.
        exec.exec {
            commandLine(
                "node", "-e",
                "const f=require('fs');f.writeFileSync(process.argv[2],require('module').stripTypeScriptTypes(f.readFileSync(process.argv[1],'utf8')))",
                web.file("lobby.ts").get().asFile.path, out.file("web/lobby.js").get().asFile.path,
            )
        }
    }
}

val webAssets = tasks.register<WebAssets>("webAssets") {
    web.set(rootProject.layout.projectDirectory.dir("../server/web"))
    three.set(rootProject.layout.projectDirectory.dir("../server/node_modules/three"))
}
androidComponents.onVariants { it.sources.assets?.addGeneratedSourceDirectory(webAssets, WebAssets::out) }
