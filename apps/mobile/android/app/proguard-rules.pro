# The age range plugin reaches parts of Google's library by name. Without this a release build would quietly stop asking.
-keep class com.google.android.play.agesignals.** { *; }
