import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

const origin = 'https://amanah-ummah-preview.nhawari71.workers.dev';
class ApiError implements Exception {
  final String message;
  final int status;
  const ApiError(this.message, this.status);
  @override
  String toString() => message;
}
class AmanahApi {
  final _storage = const FlutterSecureStorage();
  String? _token;
  Future<bool> restore() async {
    _token = await _storage.read(key: 'amanah_session');
    return _token != null;
  }
  Future<void> clear() async {
    _token = null;
    await _storage.delete(key: 'amanah_session');
  }
  Future<Map<String,dynamic>> request(String path,{Map<String,dynamic>? body,bool authenticated=true}) async {
    final url=Uri.parse('$origin$path');
    final headers=<String,String>{'Accept':'application/json','Content-Type':'application/json'};
    if(authenticated && _token!=null) headers['Authorization']='Bearer $_token';
    final response=await (body==null?http.get(url,headers:headers):http.post(url,headers:headers,body:jsonEncode(body))).timeout(const Duration(seconds:25));
    Map<String,dynamic> data;
    try{data=Map<String,dynamic>.from(jsonDecode(response.body) as Map);}
    catch(_){throw const ApiError('Layanan belum merespons dengan benar.',503);}
    if(response.statusCode<200||response.statusCode>=300) {
      throw ApiError(data['error']?.toString()??'Layanan tidak tersedia.',response.statusCode);
    }
    return data;
  }
  Future<void> login(String email,String password) async {
    final data=await request('/api/mobile/login',body:{'email':email.trim(),'password':password},authenticated:false);
    final token=data['token'];
    if(token is! String||token.isEmpty)throw const ApiError('Sesi belum dapat dibuat.',503);
    _token=token;
    await _storage.write(key:'amanah_session',value:token);
  }
  Future<void> logout() async {
    try{await request('/api/mobile/logout',body:{});}finally{await clear();}
  }
  Future<Map<String,dynamic>> home()=>request('/api/mobile/home');
  Future<void> studentEvent(String id,String event) async {await request('/api/mobile/student-event',body:{'student_id':id,'event_type':event});}
  Future<void> employeeEvent(String event) async {await request('/api/mobile/employee-event',body:{'event_type':event});}
  Future<Map<String,dynamic>> chat(List<Map<String,String>> messages)=>request('/api/public/chat',authenticated:false,body:{'messages':messages});
}
List<Map<String,dynamic>> rows(dynamic v)=>(v is List?v.whereType<Map>().map((r)=>Map<String,dynamic>.from(r)).toList():[]);
String labelStatus(dynamic value)=>const {'arrived':'Tiba di sekolah','in_class':'Hadir di kelas','ready':'Siap dijemput','picked_up':'Sudah dijemput','absent':'Tidak hadir','check_in':'Masuk kerja','check_out':'Pulang kerja'}[value]??'Belum tercatat';
const weekdays=['','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Ahad'];
String wib(dynamic time){
  final d=DateTime.tryParse(time?.toString()??'');
  if(d==null)return '—';
  final t=d.toUtc().add(const Duration(hours:7));
  return '${t.hour.toString().padLeft(2,'0')}:${t.minute.toString().padLeft(2,'0')} WIB';
}

extension FirstSafe<T> on Iterable<T> {
  T? get firstSafe => isEmpty ? null : first;
}
