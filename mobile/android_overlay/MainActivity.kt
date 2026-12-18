package id.yayasanamanahummah.amanah_smart

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

private const val CHANNEL = "amanah.smart/notifications"
private const val UPDATES = "amanah_updates"
private const val TEACHING = "amanah_teaching"
private const val PREFS = "amanah_teaching_alarms"

object AmanahNotifications {
    fun channels(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(UPDATES, "Informasi sekolah", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Pembaruan sekolah dan kehadiran"
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            })
            manager.createNotificationChannel(NotificationChannel(TEACHING, "Pengingat mengajar", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Bunyi pengingat sebelum dan saat mulai mengajar"
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            })
        }
    }
    fun allowed(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
        return if (Build.VERSION.SDK_INT >= 24) context.getSystemService(NotificationManager::class.java).areNotificationsEnabled() else true
    }
    private fun intent(context: Context, id: Int): PendingIntent =
        PendingIntent.getBroadcast(context,id,Intent(context,TeachingAlarmReceiver::class.java).putExtra("alarm_id",id),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    fun cancel(context: Context) {
        val settings = context.getSharedPreferences(PREFS,Context.MODE_PRIVATE)
        val alarms = context.getSystemService(AlarmManager::class.java)
        for (key in settings.getStringSet("ids",emptySet()) ?: emptySet()) {
            key.toIntOrNull()?.let { id -> val pi=intent(context,id); alarms.cancel(pi);pi.cancel() }
        }
        settings.edit().remove("ids").apply()
    }
    fun schedule(context: Context, times: List<Map<*,*>>): Int {
        cancel(context)
        if (!allowed(context)) return 0
        val manager = context.getSystemService(AlarmManager::class.java)
        val settings = context.getSharedPreferences(PREFS,Context.MODE_PRIVATE)
        val ids = mutableSetOf<String>()
        val now=System.currentTimeMillis()
        for (item in times.take(240)) {
            val id=(item["id"] as? Number)?.toInt() ?: continue
            val time=(item["millis"] as? Number)?.toLong() ?: continue
            if (time<=now || time>now+8L*24*60*60*1000) continue
            // Inexact delivery avoids requiring exact-alarm special access; Android may delay it.
            if(Build.VERSION.SDK_INT>=23)manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,time,intent(context,id))
            else manager.set(AlarmManager.RTC_WAKEUP,time,intent(context,id))
            ids.add(id.toString())
        }
        settings.edit().putStringSet("ids",ids).apply()
        return ids.size
    }
    fun show(context: Context, id: Int, teaching: Boolean) {
        if(!allowed(context))return
        channels(context)
        val channel=if(teaching)TEACHING else UPDATES
        val launch=PendingIntent.getActivity(context,0,Intent(context,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val builder=if(Build.VERSION.SDK_INT>=26)Notification.Builder(context,channel) else Notification.Builder(context)
        builder.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(if(teaching)"Pengingat mengajar" else "Amanah Smart")
            .setContentText(if(teaching)"Periksa jadwal mengajar Anda sekarang." else "Ada pembaruan. Buka aplikasi untuk melihat informasi.")
            .setContentIntent(launch).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE)
        if(Build.VERSION.SDK_INT<26)builder.setDefaults(Notification.DEFAULT_SOUND or Notification.DEFAULT_VIBRATE).setPriority(Notification.PRIORITY_HIGH)
        context.getSystemService(NotificationManager::class.java).notify(id,builder.build())
    }
}
class TeachingAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context,intent: Intent) {
        val id=intent.getIntExtra("alarm_id",-1)
        if(id>=0 && context.getSharedPreferences(PREFS,Context.MODE_PRIVATE).getStringSet("ids",emptySet())?.contains(id.toString())==true)AmanahNotifications.show(context,id,true)
    }
}
class MainActivity : FlutterActivity() {
    private var permissionResult: MethodChannel.Result? = null
    override fun configureFlutterEngine(flutterEngine:FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        AmanahNotifications.channels(this)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger,CHANNEL).setMethodCallHandler { call,result ->
            when(call.method) {
                "allowed" -> result.success(AmanahNotifications.allowed(this))
                "permission" -> {
                    if(AmanahNotifications.allowed(this))result.success(true)
                    else if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) {
                        if(permissionResult!=null)result.success(false)
                        else { permissionResult=result;requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),571) }
                    } else result.success(false)
                }
                "schedule" -> try { result.success(AmanahNotifications.schedule(this,call.arguments as? List<Map<*,*>> ?: emptyList())) } catch(_:Exception) { result.error("REMINDER","Pengingat belum dapat dijadwalkan",null) }
                "cancel" -> { AmanahNotifications.cancel(this);result.success(null) }
                "show" -> { AmanahNotifications.show(this,49001,call.argument<Boolean>("teaching")==true);result.success(null) }
                else -> result.notImplemented()
            }
        }
    }
    override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,grantResults:IntArray) {
        super.onRequestPermissionsResult(requestCode,permissions,grantResults)
        if(requestCode==571){permissionResult?.success(AmanahNotifications.allowed(this));permissionResult=null}
    }
}
