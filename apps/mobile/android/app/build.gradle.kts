import java.net.URI

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.google.devtools.ksp")
}

fun escapeBuildString(value: String): String = value.replace("\\", "\\\\").replace("\"", "\\\"")
fun requiredReleaseProp(
    key: String,
    releaseTaskRequested: Boolean
): String {
    val value = project.findProperty(key)?.toString()?.trim()
    if (!releaseTaskRequested) {
        return value ?: ""
    }
    if (value.isNullOrBlank()) {
        throw GradleException("Missing required release property: $key")
    }
    return value
}

fun optionalIntProp(key: String, defaultValue: Int): Int {
    val rawValue = project.findProperty(key)?.toString()?.trim()
    if (rawValue.isNullOrBlank()) {
        return defaultValue
    }
    return rawValue.toIntOrNull()
        ?: throw GradleException("$key must be an integer, received: $rawValue")
}

fun ensureNoReleasePlaceholder(value: String, fieldName: String) {
    val normalized = value.lowercase()
    if (
        normalized.contains("example.com") ||
        normalized.contains("placeholder") ||
        normalized.contains("localhost") ||
        normalized.contains("127.0.0.1")
    ) {
        throw GradleException("$fieldName contains a forbidden release placeholder value: $value")
    }
}

fun parseReleaseBaseUrlHost(value: String): String {
    val uri = try {
        URI(value)
    } catch (error: Exception) {
        throw GradleException("API_BASE_URL_RELEASE must be a valid URL")
    }
    if (!uri.isAbsolute || uri.scheme?.lowercase() != "https") {
        throw GradleException("API_BASE_URL_RELEASE must use https://")
    }
    return uri.host ?: throw GradleException("API_BASE_URL_RELEASE must include a hostname")
}

val posthogEnabled = (project.findProperty("POSTHOG_ENABLED")?.toString() ?: "false").toBoolean()
val posthogApiKey = project.findProperty("POSTHOG_API_KEY")?.toString() ?: ""
val posthogHost = project.findProperty("POSTHOG_HOST")?.toString() ?: "https://us.i.posthog.com"
val posthogWatchlistFlagKey =
    project.findProperty("POSTHOG_WATCHLIST_FLAG_KEY")?.toString() ?: "m7_watchlist_enabled"
val releaseTaskRequested = gradle.startParameter.taskNames.any { task ->
    task.contains("release", ignoreCase = true)
}
val defaultApplicationId = "com.thesis.mobile"
val androidVersionCode = optionalIntProp("ANDROID_VERSION_CODE", 1)
val androidVersionName =
    project.findProperty("ANDROID_VERSION_NAME")?.toString()?.trim()?.takeIf { it.isNotBlank() }
        ?: "0.1.0"
val apiBaseUrlOverride = project.findProperty("API_BASE_URL")?.toString()?.trim()?.takeIf { it.isNotBlank() }
val apiBaseUrlDebug = apiBaseUrlOverride ?: "http://127.0.0.1:3001"
val apiBaseUrlRelease = requiredReleaseProp(
    "API_BASE_URL_RELEASE",
    releaseTaskRequested = releaseTaskRequested
)
if (releaseTaskRequested) {
    ensureNoReleasePlaceholder(apiBaseUrlRelease, "API_BASE_URL_RELEASE")
    ensureNoReleasePlaceholder(parseReleaseBaseUrlHost(apiBaseUrlRelease), "API_BASE_URL_RELEASE")
}
val googleServicesFile = file("google-services.json")
val googleServicesJsonExists = googleServicesFile.exists()
val googleServicesMatchesApplicationId =
    googleServicesJsonExists &&
        googleServicesFile.readText().contains("\"package_name\": \"$defaultApplicationId\"")

android {
    namespace = "com.thesis.mobile"
    compileSdk = 36

    defaultConfig {
        applicationId = defaultApplicationId
        minSdk = 26
        targetSdk = 36
        versionCode = androidVersionCode
        versionName = androidVersionName

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("boolean", "POSTHOG_ENABLED", posthogEnabled.toString())
        buildConfigField("String", "POSTHOG_API_KEY", "\"${escapeBuildString(posthogApiKey)}\"")
        buildConfigField("String", "POSTHOG_HOST", "\"${escapeBuildString(posthogHost)}\"")
        buildConfigField(
            "String",
            "POSTHOG_WATCHLIST_FLAG_KEY",
            "\"${escapeBuildString(posthogWatchlistFlagKey)}\""
        )
    }

    // CI test builds sign with one fixed debug keystore (secret DEBUG_KEYSTORE_BASE64, written by
    // .github/workflows/rebuild-test-apk.yml) so each test APK installs over the previous one.
    // Without THESIS_DEBUG_KEYSTORE the usual local debug key is used.
    val fixedDebugKeystore = System.getenv("THESIS_DEBUG_KEYSTORE")?.takeIf { it.isNotBlank() }?.let { file(it) }
    if (fixedDebugKeystore != null) {
        check(fixedDebugKeystore.isFile) { "THESIS_DEBUG_KEYSTORE points to a missing file: $fixedDebugKeystore" }
        signingConfigs.getByName("debug") {
            storeFile = fixedDebugKeystore
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    // The store version is signed with the owner's upload key. The key and its passwords come only from the
    // environment, never from a file in this public repository. Without them the bundle is built unsigned.
    val uploadKeystore = System.getenv("THESIS_UPLOAD_KEYSTORE")?.takeIf { it.isNotBlank() }?.let { file(it) }
    val uploadSigning = uploadKeystore?.let { keystore ->
        check(keystore.isFile) { "THESIS_UPLOAD_KEYSTORE points to a missing file: $keystore" }
        fun secret(name: String) =
            System.getenv(name)?.takeIf { it.isNotBlank() } ?: throw GradleException("Missing $name")
        signingConfigs.create("upload") {
            storeFile = keystore
            storePassword = secret("THESIS_UPLOAD_STORE_PASSWORD")
            keyAlias = secret("THESIS_UPLOAD_KEY_ALIAS")
            keyPassword = secret("THESIS_UPLOAD_KEY_PASSWORD")
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("debug")
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            buildConfigField("String", "API_BASE_URL", "\"${escapeBuildString(apiBaseUrlDebug)}\"")
        }
        release {
            signingConfig = uploadSigning
            manifestPlaceholders["usesCleartextTraffic"] = "false"
            buildConfigField("String", "API_BASE_URL", "\"${escapeBuildString(apiBaseUrlRelease)}\"")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }
}

dependencies {
    // 2025.04.00 = Compose 1.7.8 / Material3 1.3.x, the newest BOM on Compose 1.7: it still works with Kotlin 1.9.24
    // and compiler 1.5.14. Never 2025.04.01+ (Compose 1.8) before the Kotlin 2 migration (DESIGN-DIRECTION 4.1).
    val composeBom = platform("androidx.compose:compose-bom:2025.04.00")
    implementation(composeBom)
    androidTestImplementation(composeBom)

    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.3")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.3")
    // androidx.lifecycle.compose.LocalLifecycleOwner (ThesisApp). Compose UI 1.7 already exposes it as an api
    // dependency at 2.8.3; declared so the import does not rely on a transitive edge.
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.3")
    // MainViewModel(Application, SavedStateHandle): the navigator's stacks survive Activity recreation.
    implementation("androidx.lifecycle:lifecycle-viewmodel-savedstate:2.8.3")
    // Launch theme and installSplashScreen() (DESIGN-DIRECTION 5.1).
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.activity:activity-compose:1.9.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")

    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.8.1")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("androidx.room:room-runtime:2.6.1")
    implementation("androidx.room:room-ktx:2.6.1")
    ksp("androidx.room:room-compiler:2.6.1")
    implementation("androidx.biometric:biometric:1.1.0")
    // The recovery code in the phone's own backup (data/BlockStoreBackup).
    implementation("com.google.android.gms:play-services-auth-blockstore:16.4.0")
    // Google Play's payment window for one Deep Dive (docs/rebuild/DECISIONS.md D9). Unused while sales are off.
    implementation("com.android.billingclient:billing:9.2.1")
    implementation(platform("com.google.firebase:firebase-bom:33.9.0"))
    implementation("com.google.firebase:firebase-messaging-ktx")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.8.1")
    // Real SQLite on the JVM for OfflineCacheMigrationTest (src/testDebug); Maven Central.
    testImplementation("org.xerial:sqlite-jdbc:3.46.1.3")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.6.1")
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
}

if (googleServicesJsonExists && googleServicesMatchesApplicationId) {
    apply(plugin = "com.google.gms.google-services")
} else if (googleServicesJsonExists) {
    logger.warn(
        "Skipping Google Services plugin because google-services.json does not contain " +
            "package_name=$defaultApplicationId. Provide a matching Firebase config."
    )
}
