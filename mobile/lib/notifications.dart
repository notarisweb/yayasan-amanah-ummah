import 'dart:async';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'api.dart';
import 'design.dart';

const _channel = MethodChannel('amanah.smart/notifications');
const _project = String.fromEnvironment('FIREBASE_PROJECT_ID');
const _app = String.fromEnvironment('FIREBASE_APP_ID');
const _key = String.fromEnvironment('FIREBASE_API_KEY');
const _sender = String.fromEnvironment('FIREBASE_SENDER_ID');
const remoteBuildConfigured = _project != '' && _app != '' && _key != '' && _sender != '';

// Plan one-shot reminders for a rolling 7-day horizon, always based on WIB (+07).
List<Map<String,int>> reminderPlan(List<Map<String,dynamic>> schedules, DateTime now) {
  final utc = now.toUtc();
  final wibNow=utc.add(const Duration(hours:7));
  final base=DateTime.utc(wibNow.year,wibNow.month,wibNow.day);
  final times=<int>{};
  for(var day=0;day<7;day++){
    final date=base.add(Duration(days:day));
    for(final s in schedules.where((s)=>s['weekday']==date.weekday)){
      final match=RegExp(r'^(\d{2}):(\d{2})$').firstMatch(s['starts_at']?.toString()??'');
      if(match==null)continue;
      final hour=int.parse(match.group(1)!),minute=int.parse(match.group(2)!);
      if(hour>23||minute>59)continue;
      final start=DateTime.utc(date.year,date.month,date.day,hour,minute).subtract(const Duration(hours:7));
      for(final t in [start.subtract(const Duration(minutes:5)),start]){
        if(t.isAfter(utc))times.add(t.millisecondsSinceEpoch);
      }
    }
  }
  final sorted=times.toList()..sort();
  return [for(var i=0;i<sorted.length&&i<240;i++){'id':1000+i,'millis':sorted[i]}];
}

class NoticeService {
  NoticeService(this.api);
  final AmanahApi api;
  final storage=const FlutterSecureStorage();
  bool _remoteActive=false,_remoteStarting=false;
  String? _lastToken;
  StreamSubscription<String>? _tokenSub;
  StreamSubscription<RemoteMessage>? _messageSub;
  Future<bool> localEnabled()async=>await storage.read(key:'amanah_local_reminder')=='yes';
  Future<bool> remoteEnabled()async=>await storage.read(key:'amanah_remote_notice')=='yes';
  Future<bool> permission()async=>await _channel.invokeMethod<bool>('permission')??false;
  Future<int> syncLocal(List<Map<String,dynamic>> schedules)async{
    if(!await localEnabled())return 0;
    return await _channel.invokeMethod<int>('schedule',reminderPlan(schedules,DateTime.now()))??0;
  }
  Future<int> enableLocal(List<Map<String,dynamic>> schedules)async{
    if(!await permission())throw const ApiError('Izinkan notifikasi Amanah Smart di pengaturan HP.',403);
    final count=await _channel.invokeMethod<int>('schedule',reminderPlan(schedules,DateTime.now()))??0;
    try{await storage.write(key:'amanah_local_reminder',value:'yes');}catch(_){await _channel.invokeMethod<void>('cancel');rethrow;}
    return count;
  }
  Future<void> disableLocal()async{
    await storage.delete(key:'amanah_local_reminder');
    await _channel.invokeMethod<void>('cancel');
  }
  Future<void> showTest()async{
    if(!await permission())throw const ApiError('Notifikasi tidak diizinkan perangkat.',403);
    await _channel.invokeMethod<void>('show',{'teaching':true});
  }
  Future<void> _firebase()async{
    if(!remoteBuildConfigured)throw const ApiError('Build ini belum terhubung ke Firebase.',503);
    // Android's google-services Gradle plugin generates the default native
    // Firebase options too, including for cold-start/background messages.
    final app = Firebase.apps.isEmpty ? await Firebase.initializeApp() : Firebase.app();
    final options = app.options;
    if(options.projectId!=_project||options.appId!=_app||options.messagingSenderId!=_sender||options.apiKey!=_key){
      throw const ApiError('Konfigurasi Firebase tidak cocok dengan aplikasi.',503);
    }
  }
  Future<void> _register(String token)async{
    if(!_remoteActive)return;
    await api.request('/api/mobile/notifications/device',body:{'token':token,'enabled':true});
    _lastToken=token;
  }
  Future<void> enableRemote()async{
    if(!await permission())throw const ApiError('Izinkan notifikasi di pengaturan HP.',403);
    await startRemote();
    await storage.write(key:'amanah_remote_notice',value:'yes');
  }
  Future<void> startRemote()async{
    if(_remoteStarting||_remoteActive)return;
    _remoteStarting=true;
    try{
      await _firebase();
      final messaging=FirebaseMessaging.instance;
      await messaging.setAutoInitEnabled(true);
      _remoteActive=true;
      final token=await messaging.getToken();
      if(token==null)throw const ApiError('Perangkat belum dapat didaftarkan ke Firebase.',503);
      await _register(token);
      _tokenSub=messaging.onTokenRefresh.listen((token){unawaited(_register(token).catchError((_){ }));});
      _messageSub=FirebaseMessaging.onMessage.listen((message){
        if(_remoteActive)unawaited(_channel.invokeMethod<void>('show',{'teaching':false}).catchError((_){ }));
      });
    }catch(_){
      _remoteActive=false;
      if(Firebase.apps.isNotEmpty){try{await FirebaseMessaging.instance.setAutoInitEnabled(false);}catch(_){}}
      rethrow;
    }finally{_remoteStarting=false;}
  }
  Future<void> disableRemote()async{
    _remoteActive=false;
    await storage.delete(key:'amanah_remote_notice');
    await _tokenSub?.cancel();_tokenSub=null;
    await _messageSub?.cancel();_messageSub=null;
    if(Firebase.apps.isNotEmpty){
      final messaging=FirebaseMessaging.instance;
      try{
        final token=_lastToken??await messaging.getToken();
        if(token!=null)await api.request('/api/mobile/notifications/device',body:{'token':token,'enabled':false});
      }catch(_){}
      try{await messaging.setAutoInitEnabled(false);await messaging.deleteToken();}catch(_){}
    }
    _lastToken=null;
  }
  Future<void> clear()async{
    try{await disableLocal();}catch(_){}
    try{await disableRemote();}catch(_){}
  }
  Future<void> sync(Map<String,dynamic> home)async{
    try{
      if(home['member']['role']=='teacher')await syncLocal(rows(home['schedules']));
      else await disableLocal();
    }catch(_){/* Local reminder failure must not block remote push. */}
    try{if(home['pushConfigured']==true&&remoteBuildConfigured&&await remoteEnabled())await startRemote();}catch(_){/* Never block home data if notifications are unavailable. */}
  }
}

class NotificationPage extends StatefulWidget {
  const NotificationPage({super.key,required this.api,required this.notices,required this.home});
  final AmanahApi api;
  final NoticeService notices;
  final Map<String,dynamic> home;
  @override State<NotificationPage> createState()=>_NotificationPageState();
}
class _NotificationPageState extends State<NotificationPage>{
  List<Map<String,dynamic>> items=[];
  String? syncAt,error;
  bool loading=true,local=false,remote=false,busy=false;
  bool get isTeacher=>widget.home['member']['role']=='teacher';
  bool get pushReady=>widget.home['pushConfigured']==true&&remoteBuildConfigured;
  @override void initState(){super.initState();load();}
  Future<void> load()async{
    if(mounted)setState(()=>loading=true);
    try{
      final d=await widget.api.request('/api/mobile/notifications');
      final l=await widget.notices.localEnabled(),r=await widget.notices.remoteEnabled();
      if(mounted)setState((){items=rows(d['notifications']);syncAt=d['syncedAt']?.toString();local=l;remote=r;error=null;});
    }catch(e){if(mounted)setState(()=>error=e is ApiError?e.message:'Belum bisa memuat notifikasi.');}
    finally{if(mounted)setState(()=>loading=false);}
  }
  Future<void> action(Future<void> Function() run)async{
    if(mounted)setState((){busy=true;error=null;});
    try{await run();await load();}
    catch(e){if(mounted)setState(()=>error=e is ApiError?e.message:'Pengaturan belum dapat diubah.');}
    finally{if(mounted)setState(()=>busy=false);}
  }
  String date(dynamic value){
    final v=DateTime.tryParse(value?.toString()??'');
    if(v==null)return '';
    final w=v.toUtc().add(const Duration(hours:7));
    return '${w.day}/${w.month}/${w.year} · ${wib(value)}';
  }
  @override Widget build(BuildContext context)=>Scaffold(
    appBar:AppBar(title:const Text('Pusat Notifikasi')),
    body:RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      if(loading||busy)const LinearProgressIndicator(),
      if(error!=null)Padding(padding:const EdgeInsets.all(8),child:Text(error!,style:const TextStyle(color:Colors.red))),
      const PremiumPanel(child:Row(children:[Icon(Icons.notifications_active_outlined,color:silver,size:34),SizedBox(width:12),Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text('Pusat notifikasi',style:TextStyle(color:Colors.white,fontSize:22,fontWeight:FontWeight.w800)),SizedBox(height:5),Text('Informasi penting dan pengingat jadwal.',style:TextStyle(color:Color(0xffe1e2e5),fontSize:12))]))])),
      const SizedBox(height:20),
      const SectionHeading(title:'Pengaturan'),
      if(isTeacher)Card(child:Column(children:[
        SwitchListTile(value:local,onChanged:busy||loading?null:(v)=>action(()async{
          if(v){await widget.notices.enableLocal(rows(widget.home['schedules']));}else{await widget.notices.disableLocal();}
        }),title:const Text('Bunyi pengingat mengajar'),subtitle:const Text('5 menit sebelum dan saat jadwal mulai; dapat tertunda oleh Android. Sinkronkan jadwal setiap hari.')),
        TextButton.icon(onPressed:busy?null:()=>action(widget.notices.showTest),icon:const Icon(Icons.volume_up_outlined),label:const Text('Uji bunyi notifikasi')),
      ])),
      Card(child:SwitchListTile(value:remote&&pushReady,onChanged:busy||loading||!pushReady?null:(v)=>action(()async{if(v){await widget.notices.enableRemote();}else{await widget.notices.disableRemote();}}),
        title:const Text('Notifikasi ke HP'),subtitle:Text(pushReady?'Terima pemberitahuan baru meski aplikasi tidak terbuka.':'Menunggu konfigurasi Firebase. Informasi tetap tersedia di sini.'))),
      const SizedBox(height:12),
      Row(children:[Expanded(child:Text('Informasi terbaru',style:Theme.of(context).textTheme.titleLarge)),
        TextButton(onPressed:syncAt==null||busy||!items.any((n)=>n['unread']==true)?null:()=>action(()async{await widget.api.request('/api/mobile/notifications/read',body:{'seenThrough':syncAt});}),child:const Text('Tandai dibaca'))]),
      if(!loading&&items.isEmpty)const Card(child:Padding(padding:EdgeInsets.all(20),child:Text('Belum ada informasi baru dari sekolah atau yayasan.'))),
      for(final n in items)Card(child:ListTile(
        leading:IconTile(icon:n['kind']=='student_event'?Icons.school_outlined:Icons.campaign_outlined,size:42,tint:n['unread']==true?ink:secondaryText),
        title:Text(n['title']?.toString()??'Informasi',style:TextStyle(fontWeight:n['unread']==true?FontWeight.bold:FontWeight.normal)),
        subtitle:Text('${n['kind']=='student_event'?labelStatus(n['detail']):n['detail']??''}\n${date(n['created_at'])}'),
        trailing:n['unread']==true?const Icon(Icons.circle,size:9):null,
      )),
    ])),
  );
}
