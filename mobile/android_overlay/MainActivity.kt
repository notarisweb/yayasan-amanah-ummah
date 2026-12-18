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
import android.os.CancellationSignal
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.MessageDigest
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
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
    private var biometricBusy = false
    private var biometricCancel: CancellationSignal? = null
    private val biometricId = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
    private fun keyStore(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    private fun keyAlias(id:String) = "amanah_staff_biometric_" + id
    private fun base64Url(bytes:ByteArray) = Base64.encodeToString(bytes,Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
    private fun canUseStrongBiometric(): Boolean {
        if(Build.VERSION.SDK_INT<30)return false
        val manager=getSystemService(BiometricManager::class.java)
        return manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)==BiometricManager.BIOMETRIC_SUCCESS
    }
    @Suppress("DEPRECATION")
    private fun signBiometric(id:String,message:String,enroll:Boolean,result:MethodChannel.Result) {
        if(Build.VERSION.SDK_INT<30||!canUseStrongBiometric()){
            result.error("UNSUPPORTED","Biometrik kuat tidak tersedia. Gunakan HP Android 11+ yang mendukung wajah/sidik jari kuat atau hubungi petugas.",null);return
        }
        if(!biometricId.matches(id)||!Regex("^AMANAH_BIO_V1:(enroll:[0-9a-f-]{36}|attendance:[0-9a-f-]{36}:check_(in|out))$").matches(message)||
          (enroll&&message!="AMANAH_BIO_V1:enroll:"+id)||(!enroll&&!message.startsWith("AMANAH_BIO_V1:attendance:"))){
            result.error("BAD_CHALLENGE","Tantangan biometrik tidak valid.",null);return
        }
        if(biometricBusy){result.error("BUSY","Verifikasi lain sedang berlangsung.",null);return}
        biometricBusy=true
        val alias=keyAlias(id)
        var generated=false
        try {
            val ks=keyStore()
            if(enroll&&!ks.containsAlias(alias)){
                val gen=KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA,"AndroidKeyStore")
                gen.initialize(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN)
                    .setKeySize(2048).setDigests(KeyProperties.DIGEST_SHA256)
                    .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1)
                    .setUserAuthenticationRequired(true)
                    .setUserAuthenticationParameters(0,KeyProperties.AUTH_BIOMETRIC_STRONG)
                    .setInvalidatedByBiometricEnrollment(true).build())
                gen.generateKeyPair();generated=true
            }
            val key=ks.getKey(alias,null) as? PrivateKey ?: throw IllegalStateException("Device key missing")
            val info=KeyFactory.getInstance(key.algorithm,"AndroidKeyStore").getKeySpec(key,KeyInfo::class.java)
            if(!info.isInsideSecureHardware||!info.isUserAuthenticationRequirementEnforcedBySecureHardware)throw IllegalStateException("Hardware authentication unavailable")
            val sig=Signature.getInstance("SHA256withRSA")
            sig.initSign(key)
            val cancel=CancellationSignal()
            biometricCancel=cancel
            val pub=if(enroll)base64Url(ks.getCertificate(alias).publicKey.encoded) else null
            val prompt=BiometricPrompt.Builder(this)
                .setTitle(if(enroll)"Daftarkan biometrik perangkat" else "Verifikasi kehadiran")
                .setSubtitle("Gunakan wajah atau sidik jari yang aman di HP")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .setConfirmationRequired(true)
                .setNegativeButton("Batal",mainExecutor){_,_->
                    if(biometricBusy){
                        biometricBusy=false;biometricCancel=null
                        if(generated)try{keyStore().deleteEntry(alias)}catch(_:Exception){}
                        result.error("BIOMETRIC_CANCEL","Verifikasi dibatalkan.",null)
                    }
                    cancel.cancel()
                }
                .build()
            prompt.authenticate(BiometricPrompt.CryptoObject(sig),cancel,mainExecutor,object:BiometricPrompt.AuthenticationCallback(){
                override fun onAuthenticationSucceeded(auth:BiometricPrompt.AuthenticationResult) {
                    if(!biometricBusy||biometricCancel!==cancel)return
                    try {
                        val authorized=auth.cryptoObject?.signature ?: throw IllegalStateException("No authorized key")
                        authorized.update(message.toByteArray(Charsets.UTF_8))
                        val proof=base64Url(authorized.sign())
                        val payload=mutableMapOf("signature" to proof)
                        if(pub!=null)payload["public_key"]=pub
                        result.success(payload)
                    }catch(_:Exception){if(generated)try{keyStore().deleteEntry(alias)}catch(_:Exception){};result.error("SIGN","Verifikasi tidak dapat ditandatangani.",null)}
                    finally{biometricBusy=false;biometricCancel=null}
                }
                override fun onAuthenticationError(errorCode:Int,errString:CharSequence) {
                    if(!biometricBusy||biometricCancel!==cancel)return
                    if(generated)try{keyStore().deleteEntry(alias)}catch(_:Exception){}
                    biometricBusy=false;biometricCancel=null
                    result.error("BIOMETRIC_CANCEL","Verifikasi dibatalkan atau gagal. Ulangi atau hubungi petugas.",null)
                }
            })
        }catch(_:Exception){
            if(generated)try{keyStore().deleteEntry(alias)}catch(_:Exception){}
            biometricBusy=false;biometricCancel=null
            result.error("KEY_UNAVAILABLE","Kunci biometrik HP tidak tersedia atau sudah berubah. Minta petugas mendaftarkan ulang perangkat.",null)
        }
    }

    private var permissionResult: MethodChannel.Result? = null
    override fun configureFlutterEngine(flutterEngine:FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        AmanahNotifications.channels(this)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger,"amanah.smart/biometric").setMethodCallHandler { call,result ->
            when(call.method) {
                "available" -> result.success(canUseStrongBiometric())
                "hasKey" -> try { val id=call.argument<String>("id") ?: "";result.success(biometricId.matches(id)&&keyStore().containsAlias(keyAlias(id))) } catch(_:Exception){result.success(false)}
                "pairingCode" -> try {
                    val id=call.argument<String>("id") ?: ""
                    if(!biometricId.matches(id))result.success(null)
                    else {
                        val key=keyStore().getCertificate(keyAlias(id))?.publicKey?.encoded
                        result.success(key?.let{MessageDigest.getInstance("SHA-256").digest(it).take(6).joinToString(""){b->"%02X".format(b.toInt() and 255)}})
                    }
                } catch(_:Exception){result.success(null)}
                "enroll","sign" -> signBiometric(call.argument<String>("id") ?: "",call.argument<String>("message") ?: "",call.method=="enroll",result)
                else -> result.notImplemented()
            }
        }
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
    override fun onDestroy() { biometricCancel?.cancel();super.onDestroy() }
    override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,grantResults:IntArray) {
        super.onRequestPermissionsResult(requestCode,permissions,grantResults)
        if(requestCode==571){permissionResult?.success(AmanahNotifications.allowed(this));permissionResult=null}
    }
}
