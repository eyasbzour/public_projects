# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# WorkManager instantiates workers reflectively by class name, and Capacitor
# drives the plugins by their registered names: shrinking must keep them.
-keep class app.daftar.timecard.CapWorker { *; }
-keep class app.daftar.timecard.DaftarBackgroundPlugin { *; }
-keep class app.daftar.timecard.NotebookPlugin { *; }
-keep class app.daftar.timecard.DaftarWidgetProvider { *; }

# WorkManager opens its Room database through this constructor as the app starts. Room 2.6's own
# rule keeps the class but not the constructor, and without it the release build crashes on opening.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
