import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'api.dart';
import 'notifications.dart';
import 'leave_requests.dart';

void main(){WidgetsFlutterBinding.ensureInitialized();runApp(const AmanahSmart());}
const ink=Color(0xff123e34),green=Color(0xff246750),gold=Color(0xffd9b16d),paper=Color(0xfff5f7f4);
class AmanahSmart extends StatelessWidget {
  const AmanahSmart({super.key});
  @override Widget build(BuildContext context)=>MaterialApp(
    title:'Amanah Smart',debugShowCheckedModeBanner:false,
    theme:ThemeData(useMaterial3:true,colorScheme:ColorScheme.fromSeed(seedColor:green,primary:ink),scaffoldBackgroundColor:paper,
      appBarTheme:const AppBarTheme(backgroundColor:paper,foregroundColor:ink),
      cardTheme:const CardThemeData(color:Colors.white,elevation:0,margin:EdgeInsets.only(bottom:12)),
      inputDecorationTheme:InputDecorationTheme(filled:true,fillColor:Colors.white,border:OutlineInputBorder(borderRadius:BorderRadius.circular(14))),
      navigationBarTheme:const NavigationBarThemeData(backgroundColor:Colors.white,indicatorColor:Color(0xffcee6d9))),
    home:const RootPage());
}
class RootPage extends StatefulWidget {const RootPage({super.key});@override State<RootPage> createState()=>_RootPageState();}
class _RootPageState extends State<RootPage> with WidgetsBindingObserver{
 final api=AmanahApi();late final notices=NoticeService(api);Map<String,dynamic>? data;bool boot=true,busy=false;String? error;bool session=false;
 @override void initState(){super.initState();WidgetsBinding.instance.addObserver(this);restore();}
 @override void dispose(){WidgetsBinding.instance.removeObserver(this);super.dispose();}
 @override void didChangeAppLifecycleState(AppLifecycleState state){if(state==AppLifecycleState.resumed&&session&&!busy)refresh();}
 void update(VoidCallback fn){if(mounted)setState(fn);}
 Future<void> restore()async{try{session=await api.restore();if(session)await refresh();else await notices.clear();}catch(_){error='Sesi belum dapat dimuat. Coba masuk kembali.';}finally{update(()=>boot=false);}}
 Future<void> refresh()async{
  update(()=>busy=true);
  try{final d=await api.home();update((){data=d;error=null;session=true;});await notices.sync(d);}
  on ApiError catch(e){if(e.status==401||e.status==403){await notices.clear();await api.clear();update((){data=null;session=false;error=e.message;});}else{update(()=>error=e.message);}}
  catch(_){update(()=>error='Tidak dapat terhubung. Periksa koneksi internet.');}
  finally{update(()=>busy=false);}
 }
 Future<void> login(String email,String password)async{
  update((){busy=true;error=null;});
  try{await api.login(email,password);session=true;await refresh();}
  catch(e){update(()=>error=e is ApiError?e.message:'Tidak dapat masuk. Periksa koneksi.');}
  finally{update(()=>busy=false);}
 }
 Future<void> logout()async{update(()=>busy=true);try{await notices.clear();await api.logout();}catch(_){}finally{update((){session=false;data=null;error=null;busy=false;});}}
 Future<void> mutate(Future<void> Function() run)async{update(()=>busy=true);try{await run();await refresh();}catch(e){update(()=>error=e is ApiError?e.message:'Gagal menyimpan. Coba lagi.');}finally{update(()=>busy=false);}}
 @override Widget build(BuildContext context){
  if(boot)return const Scaffold(body:Center(child:CircularProgressIndicator()));
  if(data!=null)return Dashboard(data:data!,api:api,notices:notices,busy:busy,error:error,onRefresh:refresh,onLogout:logout,onMutate:mutate);
  if(session)return Scaffold(body:Center(child:Padding(padding:const EdgeInsets.all(24),child:Column(mainAxisSize:MainAxisSize.min,children:[const Icon(Icons.cloud_off,size:48),Text(error??'Menyiapkan akun…'),FilledButton(onPressed:busy?null:refresh,child:const Text('Muat ulang')),TextButton(onPressed:logout,child:const Text('Keluar'))]))));
  return LoginPage(busy:busy,error:error,onLogin:login);
 }
}
class LoginPage extends StatefulWidget {
 final bool busy;final String? error;final Future<void> Function(String,String) onLogin;
 const LoginPage({super.key,required this.busy,required this.error,required this.onLogin});
 @override State<LoginPage> createState()=>_LoginPageState();
}
class _LoginPageState extends State<LoginPage>{
 final email=TextEditingController(),password=TextEditingController();final form=GlobalKey<FormState>();bool obscure=true;
 @override void dispose(){email.dispose();password.dispose();super.dispose();}
 @override Widget build(BuildContext context)=>Scaffold(body:SafeArea(child:Center(child:SingleChildScrollView(padding:const EdgeInsets.all(24),child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:440),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
  Container(width:64,height:64,decoration:BoxDecoration(color:ink,borderRadius:BorderRadius.circular(19)),child:const Icon(Icons.school_outlined,color:gold,size:34)),
  const SizedBox(height:20),Text('Amanah Smart',style:Theme.of(context).textTheme.headlineLarge?.copyWith(color:ink,fontWeight:FontWeight.w800)),const SizedBox(height:6),const Text('Yayasan Amanah Ummah · Portal pendidikan'),
  const SizedBox(height:28),Form(key:form,child:Column(children:[
   TextFormField(controller:email,keyboardType:TextInputType.emailAddress,autofillHints:const [AutofillHints.email],decoration:const InputDecoration(labelText:'Email',prefixIcon:Icon(Icons.email_outlined)),validator:(v)=>v==null||!v.contains('@')?'Masukkan email yang valid':null),
   const SizedBox(height:14),TextFormField(controller:password,obscureText:obscure,autofillHints:const [AutofillHints.password],decoration:InputDecoration(labelText:'Kata sandi',prefixIcon:const Icon(Icons.lock_outline),suffixIcon:IconButton(onPressed:()=>setState(()=>obscure=!obscure),icon:Icon(obscure?Icons.visibility_outlined:Icons.visibility_off_outlined))),validator:(v)=>v==null||v.length<12?'Minimal 12 karakter':null),
   const SizedBox(height:16),if(widget.error!=null)Text(widget.error!,style:const TextStyle(color:Colors.redAccent)),const SizedBox(height:8),SizedBox(width:double.infinity,height:52,child:FilledButton(onPressed:widget.busy?null:()async{if(form.currentState!.validate()){await widget.onLogin(email.text,password.text);if(mounted)password.clear();}},child:widget.busy?const SizedBox(width:22,height:22,child:CircularProgressIndicator(strokeWidth:2,color:Colors.white)):const Text('Masuk'))),
  ])),const SizedBox(height:18),const Text('Gunakan akun undangan dari administrator yayasan. Pendaftaran akun publik tidak tersedia.'),const SizedBox(height:14),TextButton.icon(onPressed:()=>launchUrl(Uri.parse('https://wa.me/6285700700135'),mode:LaunchMode.externalApplication),icon:const Icon(Icons.support_agent),label:const Text('Hubungi Humas')),
 ]))))));
}
class Dashboard extends StatefulWidget{
 final Map<String,dynamic> data;final AmanahApi api;final NoticeService notices;final bool busy;final String? error;final Future<void> Function() onRefresh,onLogout;final Future<void> Function(Future<void> Function()) onMutate;
 const Dashboard({super.key,required this.data,required this.api,required this.notices,required this.busy,required this.error,required this.onRefresh,required this.onLogout,required this.onMutate});
 @override State<Dashboard> createState()=>_DashboardState();
}
class _DashboardState extends State<Dashboard>{
 int page=0;int? day;
 Map<String,dynamic> get d=>widget.data;
 List<Map<String,dynamic>> get children=>rows(d['children']);
 List<Map<String,dynamic>> get schedules=>rows(d['schedules']);
 List<Map<String,dynamic>> get events=>rows(d['studentEvents']);
 String get role=>d['member']['role'].toString();
 Map<String,dynamic>? latest(String id)=>events.where((e)=>e['student_id']==id).firstSafe;
 Future<void> confirm(String title,Future<void> Function() action)async{
  final ok=await showDialog<bool>(context:context,builder:(context)=>AlertDialog(title:const Text('Konfirmasi'),content:Text(title),actions:[TextButton(onPressed:()=>Navigator.pop(context,false),child:const Text('Batal')),FilledButton(onPressed:()=>Navigator.pop(context,true),child:const Text('Konfirmasi'))]));
  if(ok==true&&mounted)await widget.onMutate(action);
 }
 Widget heading(String title,String subtitle)=>Padding(padding:const EdgeInsets.only(bottom:14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(title,style:Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight:FontWeight.w800,color:ink)),const SizedBox(height:4),Text(subtitle)]));
 Widget empty(String text)=>Card(child:Padding(padding:const EdgeInsets.all(20),child:Row(children:[const Icon(Icons.info_outline,color:green),const SizedBox(width:12),Expanded(child:Text(text))])));
 Widget card(String title,String sub,IconData icon,{Widget? trailing})=>Card(child:ListTile(contentPadding:const EdgeInsets.symmetric(horizontal:16,vertical:9),leading:CircleAvatar(backgroundColor:const Color(0xffe2efe7),foregroundColor:ink,child:Icon(icon)),title:Text(title,style:const TextStyle(fontWeight:FontWeight.w700)),subtitle:Text(sub),trailing:trailing));
 Widget overview(){
  final name=d['member']['name'];final ep=rows(d['employeeEvents']);final last=ep.firstSafe;
  return Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
   Container(width:double.infinity,padding:const EdgeInsets.all(21),decoration:BoxDecoration(color:ink,borderRadius:BorderRadius.circular(22)),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Text('AMANAH SMART',style:TextStyle(color:gold,letterSpacing:2,fontWeight:FontWeight.w700,fontSize:12)),const SizedBox(height:12),Text('Assalamu’alaikum, $name',style:const TextStyle(color:Colors.white,fontSize:25,fontWeight:FontWeight.w800)),const SizedBox(height:8),Text('${d['date']} · WIB',style:const TextStyle(color:Color(0xffd1e3d9)))])),
   const SizedBox(height:22),
   if(role=='parent')...[
    heading('Anak saya','Status berdasarkan konfirmasi petugas sekolah.'),
    if(children.isEmpty)empty('Belum ada data anak yang dihubungkan oleh admin yayasan.'),
    for(final child in children)card(child['name'].toString(),"${child['school_name']} · ${child['class_name']}\n${labelStatus(latest(child['id'])?['event_type'])}${latest(child['id'])==null?'':' · '+wib(latest(child['id'])?['created_at'])}",Icons.school_outlined),
    const SizedBox(height:12),heading('Pembaruan hari ini','Geser ke bawah untuk memuat status terbaru.'),
    if(events.isEmpty)empty('Belum ada pembaruan kehadiran hari ini.'),
    for(final e in events)card(labelStatus(e['event_type']),"${children.where((s)=>s['id']==e['student_id']).map((s)=>s['name']).firstSafe??''} · ${wib(e['created_at'])}",Icons.notifications_none),
   ]else...[
    heading('Absensi saya','Laporan mandiri; belum diverifikasi melalui QR.'),
    card(labelStatus(last?['event_type']),last==null?'Belum ada absensi hari ini':"${wib(last['created_at'])} · ${last['source']=='self_report'?'Laporan mandiri':'Dikonfirmasi admin'}",Icons.fingerprint),
    if(last==null||last['event_type']=='check_in')SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:widget.busy?null:()=>confirm(last==null?'Laporkan bahwa Anda telah masuk kerja?':'Laporkan bahwa Anda telah selesai bekerja?',()=>widget.api.employeeEvent(last==null?'check_in':'check_out')),icon:const Icon(Icons.check_circle_outline),label:Text(last==null?'Catat masuk kerja':'Catat pulang kerja'))),
    const SizedBox(height:18),heading('Jadwal hari ini','Jam mengikuti waktu WIB.'),
    if(schedules.where((j)=>j['weekday']==d['weekday']).isEmpty)empty('Tidak ada jadwal mengajar hari ini.'),
    for(final j in schedules.where((j)=>j['weekday']==d['weekday']))card(j['subject'].toString(),"${j['starts_at']}–${j['ends_at']} · ${j['class_name']} · ${j['room']??''}",Icons.calendar_today_outlined),
    if(role=='teacher')...[
     const SizedBox(height:20),heading('Kehadiran kelas hari ini','Hanya kelas yang ditugaskan kepada Anda.'),
     if(rows(d['roster']).isEmpty)empty('Belum ada siswa pada jadwal kelas Anda hari ini.'),
     for(final s in rows(d['roster']))Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(s['name'].toString(),style:const TextStyle(fontWeight:FontWeight.bold)),Text("${s['class_name']} · ${labelStatus(latest(s['id'])?['event_type'])}"),if(latest(s['id'])==null||latest(s['id'])?['event_type']=='arrived')Wrap(spacing:8,children:[OutlinedButton(onPressed:widget.busy?null:()=>confirm('Konfirmasi siswa hadir di kelas?',()=>widget.api.studentEvent(s['id'],'in_class')),child:const Text('Hadir')),if(latest(s['id'])==null)OutlinedButton(onPressed:widget.busy?null:()=>confirm('Konfirmasi siswa tidak hadir?',()=>widget.api.studentEvent(s['id'],'absent')),child:const Text('Tidak hadir'))])]))),
    ]
   ]
  ]);
 }
 Widget schedulePage(){final selected=day??(d['weekday'] as int? ??1);final filtered=schedules.where((j)=>j['weekday']==selected).toList();return Column(crossAxisAlignment:CrossAxisAlignment.start,children:[heading('Jadwal Pelajaran','Pilih hari untuk melihat jadwal kelas.'),Wrap(spacing:8,runSpacing:6,children:[for(var i=1;i<=7;i++)ChoiceChip(label:Text(weekdays[i]),selected:selected==i,onSelected:(_)=>setState(()=>day=i))]),const SizedBox(height:18),if(filtered.isEmpty)empty('Belum ada jadwal pada hari ini.'),for(final s in filtered)card(s['subject'].toString(),"${s['starts_at']}–${s['ends_at']} WIB · ${s['class_name']}\n${role=='parent'?children.where((c)=>c['id']==s['student_id']).map((c)=>c['name']).firstSafe??'':''} ${s['teacher_name']??''} ${s['room']??''}",Icons.calendar_month_outlined)]);}
 Widget news(){final posts=rows(d['posts']);return Column(crossAxisAlignment:CrossAxisAlignment.start,children:[heading('Informasi Yayasan','Berita publik dari website yayasan dan unit pendidikan terkait.'),if(posts.isEmpty)empty('Belum ada pengumuman yang dipublikasikan melalui CMS.'),for(final p in posts)Card(child:Padding(padding:const EdgeInsets.all(17),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(p['category']?.toString()??'Berita',style:const TextStyle(color:green,fontSize:12,fontWeight:FontWeight.bold)),const SizedBox(height:8),Text(p['title'].toString(),style:Theme.of(context).textTheme.titleLarge),const SizedBox(height:8),Text(p['summary'].toString()),TextButton.icon(onPressed:()=>launchUrl(Uri.parse('$origin/berita/${p['id']}/'),mode:LaunchMode.externalApplication),icon:const Icon(Icons.open_in_new,size:16),label:const Text('Baca selengkapnya'))])))]);}
 Widget leavePage()=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[heading(role=='parent'?'Perizinan siswa':'Izin dan cuti','Ajukan dan pantau keputusan administrator.'),SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:()=>Navigator.push(context,MaterialPageRoute(builder:(_)=>LeaveRequestsPage(api:widget.api,home:widget.data))),icon:const Icon(Icons.calendar_month_outlined),label:const Text('Buka perizinan')))]);
 @override Widget build(BuildContext context)=>Scaffold(appBar:AppBar(title:const Text('Amanah Smart'),actions:[IconButton(tooltip:'Notifikasi',onPressed:()=>Navigator.push(context,MaterialPageRoute(builder:(_)=>NotificationPage(api:widget.api,notices:widget.notices,home:widget.data))),icon:const Icon(Icons.notifications_outlined)),IconButton(tooltip:'Humas AI',onPressed:()=>Navigator.push(context,MaterialPageRoute(builder:(_)=>HumasPage(api:widget.api))),icon:const Icon(Icons.support_agent)),IconButton(tooltip:'Keluar',onPressed:widget.busy?null:widget.onLogout,icon:const Icon(Icons.logout))]),body:RefreshIndicator(onRefresh:widget.onRefresh,child:ListView(padding:const EdgeInsets.all(18),children:[if(widget.busy)const LinearProgressIndicator(),if(widget.error!=null)Padding(padding:const EdgeInsets.all(12),child:Text(widget.error!,style:const TextStyle(color:Colors.redAccent))),if(page==0)overview() else if(page==1)schedulePage() else if(page==2)news() else leavePage()])),bottomNavigationBar:NavigationBar(selectedIndex:page,onDestinationSelected:(index)=>setState(()=>page=index),destinations:const [NavigationDestination(icon:Icon(Icons.home_outlined),selectedIcon:Icon(Icons.home),label:'Beranda'),NavigationDestination(icon:Icon(Icons.calendar_month_outlined),label:'Jadwal'),NavigationDestination(icon:Icon(Icons.campaign_outlined),label:'Informasi'),NavigationDestination(icon:Icon(Icons.assignment_outlined),label:'Izin')]));
}
class HumasPage extends StatefulWidget{final AmanahApi api;const HumasPage({super.key,required this.api});@override State<HumasPage> createState()=>_HumasPageState();}
class _HumasPageState extends State<HumasPage>{final input=TextEditingController();final messages=<Map<String,String>>[{'role':'assistant','text':'Assalamu’alaikum. Apa yang ingin Bapak/Ibu ketahui mengenai yayasan?'}];bool busy=false;@override void dispose(){input.dispose();super.dispose();}
 Future<void> send()async{final text=input.text.trim();if(text.isEmpty||busy)return;input.clear();setState((){messages.add({'role':'user','text':text});busy=true;});try{final r=await widget.api.chat(messages.length>8?messages.sublist(messages.length-8):messages);if(mounted)setState(()=>messages.add({'role':'assistant','text':r['answer']?.toString()??'Layanan belum tersedia.'}));}catch(_){if(mounted)setState(()=>messages.add({'role':'assistant','text':'Layanan AI belum tersedia. Hubungi petugas Humas.'}));}finally{if(mounted)setState(()=>busy=false);}}
 @override Widget build(BuildContext context)=>Scaffold(appBar:AppBar(title:const Text('Humas Amanah Ummah')),body:SafeArea(child:Column(children:[const Padding(padding:EdgeInsets.all(12),child:Text('Informasi publik saja. Jangan masukkan data pribadi.')),Expanded(child:ListView.builder(padding:const EdgeInsets.all(14),itemCount:messages.length,itemBuilder:(_,i){final m=messages[i];return Align(alignment:m['role']=='user'?Alignment.centerRight:Alignment.centerLeft,child:Container(constraints:const BoxConstraints(maxWidth:320),margin:const EdgeInsets.only(bottom:10),padding:const EdgeInsets.all(14),decoration:BoxDecoration(color:m['role']=='user'?green:Colors.white,borderRadius:BorderRadius.circular(15)),child:Text(m['text']!,style:TextStyle(color:m['role']=='user'?Colors.white:ink))));})),if(busy)const LinearProgressIndicator(),Padding(padding:const EdgeInsets.all(12),child:Row(children:[Expanded(child:TextField(controller:input,maxLength:600,decoration:const InputDecoration(hintText:'Tanya Humas',counterText:''))),IconButton(onPressed:busy?null:send,icon:const Icon(Icons.send))])),TextButton.icon(onPressed:()=>launchUrl(Uri.parse('https://wa.me/6285700700135'),mode:LaunchMode.externalApplication),icon:const Icon(Icons.support_agent),label:const Text('WhatsApp petugas Humas'))])));}
