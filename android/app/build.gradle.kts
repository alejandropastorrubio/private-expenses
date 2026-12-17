// No dependencies on purpose: only Android's own APIs, nothing third-party to trust.
plugins {
    id("com.android.application")
}

android {
    namespace = "app.expenses.capture"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.expenses.capture"
        minSdk = 29 // Android 10
        targetSdk = 36
        versionCode = 3
        versionName = "1.2"

        // Set both in android/gradle.properties (or with -PbankPackage=… -PexpensesHost=…).
        buildConfigField("String", "BANK_PACKAGE", "\"${property("bankPackage")}\"")
        buildConfigField("String", "APP_HOST", "\"${property("expensesHost")}\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Personal sideloaded app: signed with the local debug key (~/.android/debug.keystore).
            // Keep that file: updates must be signed with the same key to install over the old version.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
