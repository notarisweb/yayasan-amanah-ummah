import 'package:flutter/services.dart';
import 'api.dart';

/// The OS handles strong face/fingerprint authentication. The app gets only a
/// cryptographic signature, never a selfie, image, or biometric template.
class StaffBiometrics {
 static const _channel=MethodChannel('amanah.smart/biometric');
 static Future<bool> available() async => await _channel.invokeMethod<bool>('available')??false;
 static Future<String?> pairingCode(String id) async => _channel.invokeMethod<String>('pairingCode',{'id':id});
 static Future<bool> hasKey(String id) async => await _channel.invokeMethod<bool>('hasKey',{'id':id})??false;
 static Future<Map<String,dynamic>> _proof(String method,String id,String message) async {
  try{
   final p=await _channel.invokeMapMethod<String,dynamic>(method,{'id':id,'message':message});
   if(p==null||p['signature'] is! String)throw const ApiError('Bukti biometrik belum tersedia.',409);
   return p;
  }on PlatformException catch(e){throw ApiError(e.message??'Verifikasi biometrik gagal.',409);}
  on MissingPluginException{throw const ApiError('Biometrik perangkat tidak tersedia. Gunakan APK Android terbaru.',409);}
 }
 static Future<Map<String,dynamic>> enroll(AmanahApi api)async{
  if(!await available())throw const ApiError('Biometrik kuat belum tersedia. Aktifkan wajah/sidik jari yang didukung Android 11+ atau hubungi petugas.',409);
  final c=await api.request('/api/mobile/biometric/enroll/start',body:{});
  final id=c['id'] as String;
  final p=await _proof('enroll',id,c['message'] as String);
  return api.request('/api/mobile/biometric/enroll/finish',body:{'id':id,'signature':p['signature'],'public_key':p['public_key']});
 }
 static Future<Map<String,dynamic>> attendance(AmanahApi api,Map<String,dynamic> scan)async{
  final c=await api.request('/api/mobile/biometric/attendance/start',body:scan);
  final id=c['id'] as String,device=c['device_id'] as String;
  if(!await hasKey(device))throw const ApiError('HP ini bukan perangkat yang terdaftar. Hubungi admin untuk mengganti perangkat.',409);
  final p=await _proof('sign',device,c['message'] as String);
  return api.request('/api/mobile/biometric/attendance/finish',body:{'id':id,'signature':p['signature']});
 }
}
