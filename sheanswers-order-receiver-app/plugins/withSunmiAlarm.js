const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withAppBuildGradle,
  withProjectBuildGradle,
} = require('@expo/config-plugins');

const BASE_PACKAGE = 'com.sheanswers.receiver';
const FIREBASE_MESSAGING_DEP = 'implementation("com.google.firebase:firebase-messaging:24.1.1")';

function getAndroidPackage(config) {
  return config.android?.package ?? BASE_PACKAGE;
}

function getPackagePath(androidPackage) {
  return ['app', 'src', 'main', 'java', ...androidPackage.split('.')];
}

function forAndroidPackage(contents, androidPackage) {
  return contents.split(BASE_PACKAGE).join(androidPackage);
}

function ensureUsesPermission(manifest, permission) {
  const usesPermissions = manifest.manifest['uses-permission'] ?? [];
  const exists = usesPermissions.some((entry) => entry.$?.['android:name'] === permission);
  if (!exists) usesPermissions.push({ $: { 'android:name': permission } });
  manifest.manifest['uses-permission'] = usesPermissions;
}

function ensureApplicationEntry(application, tagName, androidName, attrs = {}) {
  const entries = application[tagName] ?? [];
  const existing = entries.find((entry) => entry.$?.['android:name'] === androidName);
  if (existing) {
    existing.$ = { ...existing.$, ...attrs };
    return existing;
  }

  const entry = { $: { 'android:name': androidName, ...attrs } };
  entries.push(entry);
  application[tagName] = entries;
  return entry;
}

function writeFileIfChanged(filePath, contents) {
  if (fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf8') === contents) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

const orderAlarmServiceKt = String.raw`package com.sheanswers.receiver

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.core.content.getSystemService
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

class OrderAlarmService : Service() {
  private var player: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        stopAlarm()
        stopSelf()
        return START_NOT_STICKY
      }
      ACTION_START, null -> startAlarm(intent)
    }
    return START_STICKY
  }

  override fun onDestroy() {
    stopAlarm()
    super.onDestroy()
  }

  private fun startAlarm(intent: Intent?) {
    val orderDocumentId = intent?.getStringExtra(EXTRA_ORDER_DOCUMENT_ID) ?: ""
    val title = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "New order"
    val body = intent?.getStringExtra(EXTRA_BODY)?.takeIf { it.isNotBlank() } ?: "Open SheAnswers to review it."

    ensureChannel()
    acquireWakeLock()
    reportDeliveryAck(intent)

    val notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setSound(null)
      .setVibrate(longArrayOf(0, 350, 250, 350, 250, 700))
      .setContentIntent(mainPendingIntent(orderDocumentId))
      .setFullScreenIntent(alarmPendingIntent(intent), true)
      .addAction(0, "Open", mainPendingIntent(orderDocumentId))
      .addAction(0, "Stop", stopPendingIntent(orderDocumentId))
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ServiceCompat.startForeground(
        this,
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    startSound()
  }

  private fun startSound() {
    if (player?.isPlaying == true) return
    player = MediaPlayer.create(this, R.raw.order_alert)?.apply {
      isLooping = true
      setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build(),
      )
      setVolume(1f, 1f)
      start()
    }
  }

  private fun stopAlarm() {
    player?.let {
      try {
        if (it.isPlaying) it.stop()
        it.release()
      } catch (_: Exception) {
      }
    }
    player = null

    wakeLock?.let {
      if (it.isHeld) it.release()
    }
    wakeLock = null

    stopForeground(STOP_FOREGROUND_REMOVE)
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

    val notificationManager = getSystemService<NotificationManager>() ?: return
    notificationManager.deleteNotificationChannel(OLD_CHANNEL_ID)

    val channel = NotificationChannel(
      CHANNEL_ID,
      "Urgent order alarms",
      NotificationManager.IMPORTANCE_HIGH,
    ).apply {
      description = "Full-screen alerts for new restaurant orders"
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 350, 250, 350, 250, 700)
      setSound(null, null)
      lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
    }
    notificationManager.createNotificationChannel(channel)
  }

  private fun acquireWakeLock() {
    if (wakeLock?.isHeld == true) return
    val powerManager = getSystemService<PowerManager>() ?: return
    wakeLock = powerManager.newWakeLock(
      PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
      "$packageName:OrderAlarm",
    ).apply {
      setReferenceCounted(false)
      acquire(5 * 60 * 1000L)
    }
  }

  private fun alarmPendingIntent(source: Intent?): PendingIntent {
    val activityIntent = Intent(this, OrderAlarmActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtras(source ?: Intent())
    }
    return PendingIntent.getActivity(
      this,
      1001,
      activityIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun mainPendingIntent(orderDocumentId: String): PendingIntent {
    val activityIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtra(EXTRA_ORDER_DOCUMENT_ID, orderDocumentId)
      putExtra("openOrders", true)
    }
    return PendingIntent.getActivity(
      this,
      1002,
      activityIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun stopPendingIntent(orderDocumentId: String): PendingIntent {
    val stopIntent = Intent(this, OrderAlarmService::class.java).apply {
      action = ACTION_STOP
      putExtra(EXTRA_ORDER_DOCUMENT_ID, orderDocumentId)
    }
    return PendingIntent.getService(
      this,
      1003,
      stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun reportDeliveryAck(intent: Intent?) {
    val ackUrl = intent?.getStringExtra(EXTRA_ACK_URL)?.takeIf { it.startsWith("http") } ?: return
    val deliveryId = intent.getStringExtra(EXTRA_DELIVERY_ID) ?: return
    val deliverySecret = intent.getStringExtra(EXTRA_DELIVERY_SECRET) ?: return
    val orderDocumentId = intent.getStringExtra(EXTRA_ORDER_DOCUMENT_ID) ?: ""
    val deviceId = intent.getStringExtra(EXTRA_DEVICE_ID) ?: ""

    Thread {
      try {
        val conn = URL(ackUrl).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.connectTimeout = 5000
        conn.readTimeout = 5000
        conn.setRequestProperty("Content-Type", "application/json")
        conn.doOutput = true
        val body =
          "{" +
            "\"deliveryId\":\"" + escapeJson(deliveryId) + "\"," +
            "\"deliverySecret\":\"" + escapeJson(deliverySecret) + "\"," +
            "\"orderDocumentId\":\"" + escapeJson(orderDocumentId) + "\"," +
            "\"deviceId\":\"" + escapeJson(deviceId) + "\"," +
            "\"source\":\"native_alarm_service\"" +
          "}"
        OutputStreamWriter(conn.outputStream).use { it.write(body) }
        conn.inputStream.close()
        conn.disconnect()
      } catch (_: Exception) {
      }
    }.start()
  }

  private fun escapeJson(value: String): String =
    value.replace("\\", "\\\\").replace("\"", "\\\"")

  companion object {
    const val CHANNEL_ID = "sunmi-order-alarm-silent-v2"
    const val OLD_CHANNEL_ID = "sunmi-order-alarm-v1"
    const val ACTION_START = "com.sheanswers.receiver.ORDER_ALARM_START"
    const val ACTION_STOP = "com.sheanswers.receiver.ORDER_ALARM_STOP"
    const val EXTRA_ORDER_DOCUMENT_ID = "orderDocumentId"
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"
    const val EXTRA_ACK_URL = "ackUrl"
    const val EXTRA_DELIVERY_ID = "deliveryId"
    const val EXTRA_DELIVERY_SECRET = "deliverySecret"
    const val EXTRA_DEVICE_ID = "deviceId"
    private const val NOTIFICATION_ID = 48100

    fun start(context: Context, data: Map<String, String>) {
      val intent = Intent(context, OrderAlarmService::class.java).apply {
        action = ACTION_START
        data.forEach { (key, value) -> putExtra(key, value) }
      }
      ContextCompat.startForegroundService(context, intent)
    }
  }
}
`;

const orderAlarmActivityKt = String.raw`package com.sheanswers.receiver

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class OrderAlarmActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
      )
    }
    window.addFlags(
      WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
        WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD,
    )

    val title = intent.getStringExtra(OrderAlarmService.EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "New order"
    val body = intent.getStringExtra(OrderAlarmService.EXTRA_BODY)?.takeIf { it.isNotBlank() }
      ?: "Open SheAnswers to review the order."

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(40, 40, 40, 40)
      setBackgroundColor(Color.rgb(15, 13, 11))
    }

    val titleView = TextView(this).apply {
      text = title
      textSize = 30f
      setTextColor(Color.WHITE)
      gravity = Gravity.CENTER
    }
    val bodyView = TextView(this).apply {
      text = body
      textSize = 18f
      setTextColor(Color.rgb(232, 168, 56))
      gravity = Gravity.CENTER
      setPadding(0, 24, 0, 32)
    }
    val openButton = Button(this).apply {
      text = "Open orders"
      textSize = 18f
      setOnClickListener {
        stopAlarm()
        openMainApp()
      }
    }
    val stopButton = Button(this).apply {
      text = "Stop sound"
      textSize = 18f
      setOnClickListener {
        stopAlarm()
        finish()
      }
    }

    root.addView(titleView, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    root.addView(bodyView, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    root.addView(openButton, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    root.addView(stopButton, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    setContentView(root)
  }

  private fun stopAlarm() {
    val stopIntent = Intent(this, OrderAlarmService::class.java).apply {
      action = OrderAlarmService.ACTION_STOP
      putExtra(
        OrderAlarmService.EXTRA_ORDER_DOCUMENT_ID,
        intent.getStringExtra(OrderAlarmService.EXTRA_ORDER_DOCUMENT_ID) ?: "",
      )
    }
    startService(stopIntent)
  }

  private fun openMainApp() {
    val appIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtra(
        OrderAlarmService.EXTRA_ORDER_DOCUMENT_ID,
        intent.getStringExtra(OrderAlarmService.EXTRA_ORDER_DOCUMENT_ID) ?: "",
      )
      putExtra("openOrders", true)
    }
    startActivity(appIntent)
    finish()
  }
}
`;

const messagingServiceKt = String.raw`package com.sheanswers.receiver

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

class SunmiOrderMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val data = message.data
    val type = data["type"] ?: data["eventType"] ?: ""
    val orderDocumentId = data["orderDocumentId"] ?: data["bookingDocumentId"] ?: ""
    val shouldAlarm = type == "sunmi_order_alarm" || type == "booking:new" || orderDocumentId.isNotBlank()
    if (!shouldAlarm) {
      super.onMessageReceived(message)
      return
    }

    val alarmData = mutableMapOf<String, String>()
    data.forEach { (key, value) -> alarmData[key] = value }
    alarmData[OrderAlarmService.EXTRA_ORDER_DOCUMENT_ID] = orderDocumentId
    alarmData[OrderAlarmService.EXTRA_TITLE] = data["title"] ?: message.notification?.title ?: "New order"
    alarmData[OrderAlarmService.EXTRA_BODY] =
      data["body"] ?: message.notification?.body ?: "Open SheAnswers to review it."

    OrderAlarmService.start(applicationContext, alarmData)
  }
}
`;

const alarmModuleKt = String.raw`package com.sheanswers.receiver

import android.content.Intent
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class SunmiAlarmModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "SunmiAlarm"

  @ReactMethod
  fun stop(orderDocumentId: String?) {
    val intent = Intent(reactContext, OrderAlarmService::class.java).apply {
      action = OrderAlarmService.ACTION_STOP
      putExtra(OrderAlarmService.EXTRA_ORDER_DOCUMENT_ID, orderDocumentId ?: "")
    }
    reactContext.startService(intent)
  }
}
`;

const alarmPackageKt = String.raw`package com.sheanswers.receiver

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class SunmiAlarmPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(SunmiAlarmModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext,
  ): List<ViewManager<*, *>> = emptyList()
}
`;

function withSunmiAlarm(config) {
  config = AndroidConfig.Permissions.withPermissions(config, [
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.USE_FULL_SCREEN_INTENT',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
    'android.permission.WAKE_LOCK',
  ]);

  config = withAndroidManifest(config, (config) => {
    const manifest = config.modResults;
    manifest.manifest.$ = {
      ...(manifest.manifest.$ ?? {}),
      'xmlns:tools': 'http://schemas.android.com/tools',
    };
    [
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.USE_FULL_SCREEN_INTENT',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'android.permission.WAKE_LOCK',
    ].forEach((permission) => ensureUsesPermission(manifest, permission));

    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    ensureApplicationEntry(application, 'service', '.OrderAlarmService', {
      'android:exported': 'false',
      'android:foregroundServiceType': 'mediaPlayback',
    });
    ensureApplicationEntry(application, 'service', 'expo.modules.notifications.service.ExpoFirebaseMessagingService', {
      'tools:node': 'remove',
    });
    const messagingService = ensureApplicationEntry(application, 'service', '.SunmiOrderMessagingService', {
      'android:exported': 'false',
    });
    messagingService['intent-filter'] = [
      {
        action: [{ $: { 'android:name': 'com.google.firebase.MESSAGING_EVENT' } }],
      },
    ];
    ensureApplicationEntry(application, 'activity', '.OrderAlarmActivity', {
      'android:exported': 'false',
      'android:showWhenLocked': 'true',
      'android:turnScreenOn': 'true',
      'android:theme': '@style/Theme.SunmiOrderAlarm',
    });
    return config;
  });

  config = withAppBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes(FIREBASE_MESSAGING_DEP)) {
      config.modResults.contents = config.modResults.contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n    ${FIREBASE_MESSAGING_DEP}`,
      );
    }
    return config;
  });

  config = withProjectBuildGradle(config, (config) => config);

  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const projectRoot = config.modRequest.platformProjectRoot;
      const androidPackage = getAndroidPackage(config);
      const sourceDir = path.join(projectRoot, ...getPackagePath(androidPackage));
      writeFileIfChanged(
        path.join(sourceDir, 'OrderAlarmService.kt'),
        forAndroidPackage(orderAlarmServiceKt, androidPackage),
      );
      writeFileIfChanged(
        path.join(sourceDir, 'OrderAlarmActivity.kt'),
        forAndroidPackage(orderAlarmActivityKt, androidPackage),
      );
      writeFileIfChanged(
        path.join(sourceDir, 'SunmiOrderMessagingService.kt'),
        forAndroidPackage(messagingServiceKt, androidPackage),
      );
      writeFileIfChanged(
        path.join(sourceDir, 'SunmiAlarmModule.kt'),
        forAndroidPackage(alarmModuleKt, androidPackage),
      );
      writeFileIfChanged(
        path.join(sourceDir, 'SunmiAlarmPackage.kt'),
        forAndroidPackage(alarmPackageKt, androidPackage),
      );

      const mainApplicationPath = path.join(sourceDir, 'MainApplication.kt');
      if (fs.existsSync(mainApplicationPath)) {
        const contents = fs.readFileSync(mainApplicationPath, 'utf8');
        if (!contents.includes('add(SunmiAlarmPackage())')) {
          fs.writeFileSync(
            mainApplicationPath,
            contents.replace(
              '// add(MyReactNativePackage())',
              'add(SunmiAlarmPackage())',
            ),
          );
        }
      }

      const stylesPath = path.join(projectRoot, 'app', 'src', 'main', 'res', 'values', 'styles.xml');
      if (fs.existsSync(stylesPath)) {
        const contents = fs.readFileSync(stylesPath, 'utf8');
        if (!contents.includes('Theme.SunmiOrderAlarm')) {
          fs.writeFileSync(
            stylesPath,
            contents.replace(
              '</resources>',
              `  <style name="Theme.SunmiOrderAlarm" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:windowNoTitle">true</item>
    <item name="android:windowActionBar">false</item>
    <item name="android:windowFullscreen">false</item>
    <item name="android:windowBackground">#0f0d0b</item>
    <item name="android:colorAccent">#e8a838</item>
  </style>
</resources>`,
            ),
          );
        }
      }

      return config;
    },
  ]);

  return config;
}

module.exports = withSunmiAlarm;
