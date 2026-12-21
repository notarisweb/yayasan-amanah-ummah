import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'api.dart';
import 'notifications.dart';
import 'leave_requests.dart';
import 'design.dart';
import 'qr_attendance.dart';

void main(){WidgetsFlutterBinding.ensureInitialized();runApp(const AmanahSmart());}
class AmanahSmart extends StatelessWidget {
  const AmanahSmart({super.key});
  @override Widget build(BuildContext context)=>MaterialApp(
    title:'Amanah Smart',
    debugShowCheckedModeBanner:false,
    theme:amanahTheme(),
    home:const RootPage(),
  );
}
class RootPage extends StatefulWidget {const RootPage({super.key});@override State<RootPage> createState()=>_RootPageState();}
class _RootPageState extends State<RootPage> with WidgetsBindingObserver{
 final api=AmanahApi();late final notices=NoticeService(api);Map<String,dynamic>? data;bool boot=true,busy=false;String? error;bool session=false;
 @override void initState(){super.initState();WidgetsBinding.instance.addObserver(this);restore();}
 @override void dispose(){WidgetsBinding.instance.removeObserver(this);super.dispose();}
 @override void didChangeAppLifecycleState(AppLifecycleState state){if(state==AppLifecycleState.resumed&&session&&!busy)refresh();}
 void update(VoidCallback fn){if(mounted)setState(fn);}
 Future<void> restore()async{try{session=await api.restore();if(session){await refresh();}else{await notices.clear();}}catch(_){session=false;error='Sesi belum dapat dimuat. Coba masuk kembali.';}finally{update(()=>boot=false);}}
 // Only one authenticated operation may change root state at a time.
 Future<void> refresh()async{
  if(busy||!session)return;
  update(()=>busy=true);
  try{await loadHome();}finally{update(()=>busy=false);}
 }
 Future<void> loadHome()async{
  try{final d=await api.home();update((){data=d;error=null;session=true;});await notices.sync(d);}
  on ApiError catch(e){if(e.status==401||e.status==403){update((){data=null;session=false;error=e.message;});try{await notices.clear();}catch(_){}try{await api.clear();}catch(_){}}else{update(()=>error=e.message);}}
  catch(_){update(()=>error='Tidak dapat terhubung. Periksa koneksi internet.');}
 }
 Future<void> login(String email,String password)async{
  if(busy)return;
  update((){busy=true;error=null;});
  try{await api.login(email,password);session=true;await loadHome();}
  catch(e){update(()=>error=e is ApiError?e.message:'Tidak dapat masuk. Periksa koneksi.');}
  finally{update(()=>busy=false);}
 }
 Future<void> logout()async{
  if(busy)return;
  update(()=>busy=true);
  try{try{await notices.clear();}catch(_){}await api.logout();}
  catch(_){}finally{update((){session=false;data=null;error=null;busy=false;});}
 }
 Future<void> mutate(Future<void> Function() run)async{
  if(busy||!session)return;
  update(()=>busy=true);
  try{await run();await loadHome();}on ApiError catch(e){if(e.status==401){await loadHome();}else{update(()=>error=e.message);}}catch(_){update(()=>error='Gagal menyimpan. Coba lagi.');}
  finally{update(()=>busy=false);}
 }
 @override Widget build(BuildContext context){
  if(boot)return const Scaffold(body:Center(child:CircularProgressIndicator()));
  if(data!=null)return Dashboard(data:data!,api:api,notices:notices,busy:busy,error:error,onRefresh:refresh,onLogout:logout,onMutate:mutate);
  if(session)return Scaffold(body:Center(child:Padding(padding:const EdgeInsets.all(24),child:Column(mainAxisSize:MainAxisSize.min,children:[const Icon(Icons.cloud_off,size:48),Text(error??'Menyiapkan akun…'),FilledButton(onPressed:busy?null:refresh,child:const Text('Muat ulang')),TextButton(onPressed:busy?null:logout,child:const Text('Keluar'))]))));
  return LoginPage(busy:busy,error:error,onLogin:login);
 }
}
class LoginPage extends StatefulWidget {
 final bool busy;final String? error;final Future<void> Function(String,String) onLogin;
 const LoginPage({super.key,required this.busy,required this.error,required this.onLogin});
 @override State<LoginPage> createState()=>_LoginPageState();
}
class _LoginPageState extends State<LoginPage>{
 final email=TextEditingController(),password=TextEditingController();
 final form=GlobalKey<FormState>();
 bool obscure=true;
 @override void dispose(){email.dispose();password.dispose();super.dispose();}
 @override Widget build(BuildContext context)=>Scaffold(
   body:SafeArea(child:Center(child:SingleChildScrollView(
     keyboardDismissBehavior:ScrollViewKeyboardDismissBehavior.onDrag,
     padding:const EdgeInsets.fromLTRB(20,20,20,24),
     child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:460),child:Column(
       crossAxisAlignment:CrossAxisAlignment.stretch,
       children:[
         PremiumPanel(
           padding:const EdgeInsets.all(24),
           child:SizedBox(width:double.infinity,child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
             const Row(children:[BrandMark(size:52),SizedBox(width:12),Expanded(child:Text('YAYASAN AMANAH UMMAH',style:TextStyle(color:Color(0xffe7e7e9),fontSize:11,fontWeight:FontWeight.w700,letterSpacing:1.5)))]),
             const SizedBox(height:29),
             Text('Amanah\nSmart',style:Theme.of(context).textTheme.headlineLarge?.copyWith(color:Colors.white,fontSize:39,height:1.02)),
             const SizedBox(height:12),
             const Text('Portal pendidikan untuk guru, karyawan, dan wali murid.',style:TextStyle(color:Color(0xffdfdfe2),fontSize:14,height:1.45)),
             const SizedBox(height:18),
             const Row(children:[Icon(Icons.lock_outline,color:silver,size:17),SizedBox(width:8),Expanded(child:Text('Akses dengan akun resmi',style:TextStyle(color:silver,fontSize:12,fontWeight:FontWeight.w700)))]),
           ])),
         ),
         const SizedBox(height:20),
         Card(child:Padding(padding:const EdgeInsets.all(20),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
           const SectionHeading(title:'Masuk ke akun',subtitle:'Gunakan akun yang diaktifkan oleh administrator.'),
           const SizedBox(height:6),
           AutofillGroup(child:Form(key:form,child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
             TextFormField(controller:email,keyboardType:TextInputType.emailAddress,textInputAction:TextInputAction.next,autofillHints:const [AutofillHints.email],decoration:const InputDecoration(labelText:'Email',prefixIcon:Icon(Icons.email_outlined)),validator:(v)=>v==null||!v.contains('@')?'Masukkan email yang valid':null),
             const SizedBox(height:14),
             TextFormField(controller:password,obscureText:obscure,autofillHints:const [AutofillHints.password],decoration:InputDecoration(labelText:'Kata sandi',prefixIcon:const Icon(Icons.lock_outline),suffixIcon:IconButton(tooltip:obscure?'Tampilkan kata sandi':'Sembunyikan kata sandi',onPressed:()=>setState(()=>obscure=!obscure),icon:Icon(obscure?Icons.visibility_outlined:Icons.visibility_off_outlined))),validator:(v)=>v==null||v.length<12?'Minimal 12 karakter':null),
             if(widget.error!=null)...[const SizedBox(height:12),Text(widget.error!,style:TextStyle(color:Theme.of(context).colorScheme.error,fontWeight:FontWeight.w600))],
             const SizedBox(height:19),
             FilledButton(onPressed:widget.busy?null:()async{
               if(form.currentState!.validate()){await widget.onLogin(email.text,password.text);if(mounted)password.clear();}
             },child:widget.busy?const SizedBox(width:22,height:22,child:CircularProgressIndicator(strokeWidth:2,color:dark)):const Row(mainAxisAlignment:MainAxisAlignment.center,children:[Text('Masuk'),SizedBox(width:10),Icon(Icons.arrow_forward,size:18)])),
           ]))),
         ]))),
         TextButton.icon(onPressed:()=>launchUrl(Uri.parse('https://wa.me/6285700700135'),mode:LaunchMode.externalApplication),icon:const Icon(Icons.support_agent),label:const Text('Hubungi Humas')),
       ],
     )),
   ))),
 );
}
class Dashboard extends StatefulWidget{
 final Map<String,dynamic> data;
 final AmanahApi api;
 final NoticeService notices;
 final bool busy;
 final String? error;
 final Future<void> Function() onRefresh,onLogout;
 final Future<void> Function(Future<void> Function()) onMutate;
 const Dashboard({super.key,required this.data,required this.api,required this.notices,required this.busy,required this.error,required this.onRefresh,required this.onLogout,required this.onMutate});
 @override State<Dashboard> createState()=>_DashboardState();
}
class _DashboardState extends State<Dashboard>{
 int page=0;
 int? day;
 Map<String,dynamic> get d=>widget.data;
 List<Map<String,dynamic>> get children=>rows(d['children']);
 List<Map<String,dynamic>> get schedules=>rows(d['schedules']);
 List<Map<String,dynamic>> get events=>rows(d['studentEvents']);
 List<Map<String,dynamic>> get roster=>rows(d['roster']);
 List<Map<String,dynamic>> get todaySchedule=>schedules.where((j)=>j['weekday']==d['weekday']).toList();
 String get role=>d['member']['role'].toString();
 String get name=>d['member']['name']?.toString()??'Pengguna';
 String get roleName=>role=='parent'?'Wali murid':role=='teacher'?'Guru':'Karyawan';
 bool get parent=>role=='parent';
 Map<String,dynamic>? get qrAccess=>d['qrAttendance'] is Map?Map<String,dynamic>.from(d['qrAttendance'] as Map):null;
 bool get qrEnabled=>qrAccess?['qr_enabled']==true;
 bool get qrUnlocked=>qrAccess?['checked_in']==true&&qrAccess?['on_leave']!=true;
 bool get canViewStudentScanner=>role=='teacher'||qrAccess?['gate']==true;
 Future<void> openQr(QrAttendanceScope scope)async{await Navigator.push(context,MaterialPageRoute(builder:(_)=>QrAttendancePage(api:widget.api,scope:scope)));if(mounted)await widget.onRefresh();}
 void openWorkAttendance()=>openQr(QrAttendanceScope.work);
 void openStudentAttendance()=>openQr(QrAttendanceScope.students);
 Map<String,dynamic>? latest(String id)=>events.where((e)=>e['student_id']==id).firstSafe;
 Map<String,dynamic>? get employeeLast=>rows(d['employeeEvents']).firstSafe;
 String get dateName {
   final dt=DateTime.tryParse(d['date']?.toString()??'');
   if(dt==null)return 'WIB';
   const months=['','Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
   return '${weekdays[dt.weekday]}, ${dt.day} ${months[dt.month]} ${dt.year}';
 }
 Color accentFor(int i)=>[const Color(0xff353639),const Color(0xff9a5b20),const Color(0xff424448),const Color(0xff28292c)][i%4];
 void jump(int index)=>setState(()=>page=index);
 void openNotifications()=>Navigator.push(context,MaterialPageRoute(builder:(_)=>NotificationPage(api:widget.api,notices:widget.notices,home:widget.data)));
 void openHumas()=>Navigator.push(context,MaterialPageRoute(builder:(_)=>HumasPage(api:widget.api)));
 void openLeave()=>Navigator.push(context,MaterialPageRoute(builder:(_)=>LeaveRequestsPage(api:widget.api,home:widget.data)));
 Future<void> confirm(String title,Future<void> Function() action)async{
  final ok=await showDialog<bool>(context:context,builder:(context)=>AlertDialog(title:const Text('Konfirmasi'),content:Text(title),actions:[TextButton(onPressed:()=>Navigator.pop(context,false),child:const Text('Batal')),FilledButton(onPressed:()=>Navigator.pop(context,true),child:const Text('Konfirmasi'))]));
  if(ok==true&&mounted&&!widget.busy)await widget.onMutate(action);
 }
 Future<void> signOut()async{
   final ok=await showDialog<bool>(context:context,builder:(c)=>AlertDialog(title:const Text('Keluar dari akun?'),content:const Text('Anda perlu masuk kembali untuk melihat data pribadi.'),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:const Text('Batal')),FilledButton(onPressed:()=>Navigator.pop(c,true),child:const Text('Keluar'))]));
   if(ok==true&&mounted)await widget.onLogout();
 }
 Widget metric(String label,String value,IconData icon)=>Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
   Row(children:[Icon(icon,color:silver,size:15),const SizedBox(width:6),Expanded(child:Text(label,style:const TextStyle(color:Color(0xffdedfe1),fontSize:11,fontWeight:FontWeight.w500)))]),
   const SizedBox(height:8),
   Text(value,style:const TextStyle(color:Colors.white,fontSize:21,fontWeight:FontWeight.w800,letterSpacing:-.65,height:1.1),maxLines:2,overflow:TextOverflow.ellipsis),
 ]));
 Widget hero()=>PremiumPanel(
  child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    Row(children:[
      Expanded(child:Text(dateName,style:const TextStyle(color:Color(0xffdedfe1),fontSize:12,fontWeight:FontWeight.w600))),
      Container(padding:const EdgeInsets.symmetric(horizontal:10,vertical:6),decoration:BoxDecoration(color:const Color(0x3effffff),borderRadius:BorderRadius.circular(20)),child:Text(roleName,style:const TextStyle(color:Colors.white,fontSize:11,fontWeight:FontWeight.w700))),
    ]),
    const SizedBox(height:15),
    const Text('Assalamu’alaikum,',style:TextStyle(fontSize:14,color:Color(0xffdedfe1))),
    const SizedBox(height:5),
    Text(name,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w800,letterSpacing:-.8,color:Colors.white,height:1.12),maxLines:2,overflow:TextOverflow.ellipsis),
    const SizedBox(height:20),
    Container(height:1,color:const Color(0x48ffffff)),
    const SizedBox(height:15),
    Row(crossAxisAlignment:CrossAxisAlignment.start,children:[
      if(parent)metric('Anak terhubung','${children.length}',Icons.school_outlined) else metric('Jadwal hari ini','${todaySchedule.length}',Icons.calendar_today_outlined),
      Container(height:48,width:1,color:const Color(0x48ffffff),margin:const EdgeInsets.symmetric(horizontal:12)),
      if(parent)metric('Pelajaran hari ini','${todaySchedule.length}',Icons.menu_book_outlined) else metric('Absensi hari ini',employeeLast==null?'Belum tercatat':employeeLast!['event_type']=='check_in'?'Masuk':'Pulang',Icons.fingerprint),
    ]),
  ]),
 );
 Widget quickAction(String label,IconData icon,VoidCallback tap,int index)=>Material(
   color:Colors.transparent,child:InkWell(onTap:tap,borderRadius:BorderRadius.circular(16),child:Padding(
     padding:const EdgeInsets.symmetric(vertical:7,horizontal:2),
     child:Column(mainAxisSize:MainAxisSize.min,children:[
       Container(width:49,height:49,decoration:BoxDecoration(
         gradient:LinearGradient(colors:[accentFor(index).withValues(alpha:.9),accentFor(index)],begin:Alignment.topLeft,end:Alignment.bottomRight),
         borderRadius:BorderRadius.circular(16),
         boxShadow:[BoxShadow(color:accentFor(index).withValues(alpha:.17),blurRadius:10,offset:const Offset(0,5))],
       ),child:Icon(icon,color:Colors.white,size:24)),
       const SizedBox(height:8),
       Text(label,textAlign:TextAlign.center,style:const TextStyle(fontSize:12,fontWeight:FontWeight.w700,color:dark),maxLines:2),
     ]),
   )),
 );
 Widget quickMenu()=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    const SectionHeading(title:'Akses cepat'),
    Card(margin:EdgeInsets.zero,child:Padding(padding:const EdgeInsets.all(10),child:LayoutBuilder(builder:(context,constraints){
      final columns=constraints.maxWidth<260 || MediaQuery.textScalerOf(context).scale(12)>15 ? 2 : parent?4:3;
      final items=[
        if(!parent)quickAction('Absen Saya',Icons.fingerprint,openWorkAttendance,1),
        if(!parent&&canViewStudentScanner)quickAction('Scan QR Siswa',Icons.qr_code_scanner_rounded,openStudentAttendance,1),
        quickAction('Jadwal',Icons.calendar_month_outlined,()=>jump(1),0),
        quickAction('Perizinan',Icons.assignment_outlined,openLeave,1),
        quickAction('Notifikasi',Icons.notifications_outlined,openNotifications,2),
        quickAction('Humas AI',Icons.auto_awesome_outlined,openHumas,3),
      ];
      return Wrap(children:[for(final item in items)SizedBox(width:constraints.maxWidth/columns,child:item)]);
    }))),
 ]);
 Widget status(String? state){
   final positive=['arrived','in_class','ready','picked_up','check_in','check_out'].contains(state);
   return StatusTag(text:labelStatus(state),positive:positive,caution:state=='absent');
 }
 Widget personCard(Map<String,dynamic> child){
   final e=latest(child['id'].toString());
   return Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
     Row(children:[
       const IconTile(icon:Icons.school_outlined),
       const SizedBox(width:12),
       Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
         Text(child['name']?.toString()??'Siswa',style:const TextStyle(fontWeight:FontWeight.w800,fontSize:15)),
         const SizedBox(height:3),
         Text('${child['school_name']??''} · ${child['class_name']??''}',style:const TextStyle(color:secondaryText,fontSize:12)),
       ])),
     ]),
     const SizedBox(height:13),
     const Divider(height:1),
     const SizedBox(height:12),
     Wrap(spacing:9,runSpacing:6,crossAxisAlignment:WrapCrossAlignment.center,children:[status(e?['event_type']?.toString()),if(e!=null)Text(wib(e['created_at']),style:const TextStyle(color:secondaryText,fontSize:12))]),
   ])));
 }
 Widget timelineCard()=>Card(child:Padding(padding:const EdgeInsets.symmetric(horizontal:15,vertical:7),child:Column(children:[
    for(var index=0;index<events.length;index++)...[
      if(index>0)const Divider(height:1),
      Padding(padding:const EdgeInsets.symmetric(vertical:12),child:Row(crossAxisAlignment:CrossAxisAlignment.start,children:[
        IconTile(icon:events[index]['event_type']=='ready'||events[index]['event_type']=='picked_up'?Icons.directions_car_outlined:Icons.check_circle_outline,size:39),
        const SizedBox(width:10),
        Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Text(labelStatus(events[index]['event_type']),style:const TextStyle(fontWeight:FontWeight.w700)),
          Text(children.where((s)=>s['id']==events[index]['student_id']).map((s)=>s['name']).firstSafe?.toString()??'',style:const TextStyle(color:secondaryText,fontSize:12)),
        ])),
        const SizedBox(width:6),
        Text(wib(events[index]['created_at']),style:const TextStyle(color:secondaryText,fontSize:11)),
      ])),
    ],
 ])));
 Widget attendanceCard(){
   final last=employeeLast;
   final canRecord=last==null||last['event_type']=='check_in';
   return Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
     Row(children:[const IconTile(icon:Icons.fingerprint),const SizedBox(width:12),Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
       Text(labelStatus(last?['event_type']),style:const TextStyle(fontWeight:FontWeight.w800,fontSize:16)),
       Text(last==null?'Belum ada absensi hari ini':'${wib(last['created_at'])} · ${last['source']=='self_report'?'Laporan mandiri':last['source']=='qr'?'QR + GPS':'Dikonfirmasi admin'}',style:const TextStyle(color:secondaryText,fontSize:12)),
     ]))]),
     if(qrEnabled)...[const SizedBox(height:14),FilledButton.icon(onPressed:widget.busy?null:openWorkAttendance,icon:const Icon(Icons.qr_code_scanner_rounded),label:Text(qrAccess?['last_event']=='check_in'?'Pindai QR pulang':qrAccess?['last_event']=='check_out'?'Lihat absensi hari ini':'Pindai QR masuk'))] else if(canRecord&&manualWorkMode(qrAccess)!=null)...[const SizedBox(height:14),FilledButton.icon(onPressed:widget.busy?null:()=>confirm(last==null?'Laporkan bahwa Anda telah masuk kerja?':'Laporkan bahwa Anda telah selesai bekerja?',()=>widget.api.employeeEvent(last==null?'check_in':'check_out')),icon:const Icon(Icons.check_circle_outline,size:18),label:Text(last==null?'Catat masuk kerja':'Catat pulang kerja'))],
     const SizedBox(height:10),
     Text(workAttendanceStatus(qrAccess),style:const TextStyle(color:secondaryText,fontSize:11)),
   ])));
 }
 Widget studentScannerCard()=>Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
   Row(children:[const IconTile(icon:Icons.qr_code_scanner_rounded),const SizedBox(width:12),Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    const Text('Scan QR Siswa',style:TextStyle(fontSize:16,fontWeight:FontWeight.w800)),
    const SizedBox(height:4),Text(studentScannerStatus(qrAccess),style:const TextStyle(color:secondaryText,fontSize:12)),
   ]))]),
   const SizedBox(height:12),FilledButton.icon(onPressed:widget.busy?null:openStudentAttendance,icon:const Icon(Icons.qr_code_scanner),label:Text(scopedQrModes(qrAccess,QrAttendanceScope.students).isEmpty?'Lihat status scan siswa':'Mulai scan kartu siswa')),
 ])));
 Widget scheduleCard(Map<String,dynamic> lesson)=>Card(child:Padding(padding:const EdgeInsets.all(15),child:Row(crossAxisAlignment:CrossAxisAlignment.start,children:[
   Container(width:80,padding:const EdgeInsets.symmetric(horizontal:7,vertical:13),decoration:BoxDecoration(gradient:const LinearGradient(colors:[Color(0xff26272b),Color(0xff48494e)],begin:Alignment.topLeft,end:Alignment.bottomRight),borderRadius:BorderRadius.circular(16)),
     child:Column(children:[
       Text(lesson['starts_at']?.toString()??'—',style:const TextStyle(color:Colors.white,fontWeight:FontWeight.w800,fontSize:17)),
       const SizedBox(height:3),
       Text('s.d. ${lesson['ends_at']??'—'}',style:const TextStyle(color:Color(0xffe4e4e7),fontSize:11)),
       const SizedBox(height:4),const Text('WIB',style:TextStyle(color:Color(0xffdddddf),fontSize:9,fontWeight:FontWeight.w600)),
     ]),
   ),
   const SizedBox(width:14),
   Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
     Text(lesson['subject']?.toString()??'Pelajaran',style:const TextStyle(fontWeight:FontWeight.w800,fontSize:16)),
     const SizedBox(height:4),
     Text('${lesson['class_name']??''}${(lesson['room']?.toString()??'').isEmpty?'':'  ·  ${lesson['room']}'}',style:const TextStyle(color:secondaryText,fontSize:12)),
     if(parent)...[
       const SizedBox(height:7),
       Text(children.where((c)=>c['id']==lesson['student_id']).map((c)=>c['name']).firstSafe?.toString()??'',style:const TextStyle(fontWeight:FontWeight.w600,fontSize:12,color:ink)),
       if((lesson['teacher_name']?.toString()??'').isNotEmpty)Text(lesson['teacher_name'].toString(),style:const TextStyle(color:secondaryText,fontSize:12)),
     ],
   ])),
 ])));
 Widget rosterCard(Map<String,dynamic> s){
   final e=latest(s['id'].toString());
   return Card(child:Padding(padding:const EdgeInsets.all(15),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
     Row(children:[
       const IconTile(icon:Icons.person_outline,size:39),const SizedBox(width:10),
       Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(s['name'].toString(),style:const TextStyle(fontWeight:FontWeight.w800)),Text(s['class_name']?.toString()??'',style:const TextStyle(color:secondaryText,fontSize:12))])),
     ]),
     const SizedBox(height:10),
     status(e?['event_type']?.toString()),
     if(e==null||e['event_type']=='arrived')...[
       const SizedBox(height:7),
       Wrap(spacing:8,runSpacing:6,children:[
         if(!qrEnabled)FilledButton(onPressed:widget.busy?null:()=>confirm('Konfirmasi siswa hadir di kelas?',()=>widget.api.studentEvent(s['id'].toString(),'in_class')),child:const Text('Hadir')),
         if(e==null&&(!qrEnabled||qrUnlocked))OutlinedButton(onPressed:widget.busy?null:()=>confirm('Konfirmasi siswa tidak hadir?',()=>widget.api.studentEvent(s['id'].toString(),'absent')),child:const Text('Tidak hadir')),
       ]),
     ],
   ])));
 }
 Widget overview()=>Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
   hero(),const SizedBox(height:24),quickMenu(),const SizedBox(height:24),
   if(parent)...[
     const SectionHeading(title:'Anak saya',subtitle:'Status kehadiran dari petugas sekolah.'),
     if(children.isEmpty)const EmptyState(text:'Belum ada data anak yang dihubungkan oleh administrator.',icon:Icons.school_outlined),
     for(final child in children)personCard(child),
     const SizedBox(height:10),
     const SectionHeading(title:'Aktivitas hari ini'),
     if(events.isEmpty)const EmptyState(text:'Belum ada pembaruan kehadiran hari ini.',icon:Icons.history) else timelineCard(),
   ]else...[
     const SectionHeading(title:'Absensi saya'),attendanceCard(),
     if(canViewStudentScanner)...[const SizedBox(height:10),studentScannerCard()],
     const SizedBox(height:10),
     SectionHeading(title:'Jadwal hari ini',action:'Lihat semua',onAction:()=>jump(1)),
     if(todaySchedule.isEmpty)const EmptyState(text:'Tidak ada jadwal mengajar hari ini.',icon:Icons.calendar_today_outlined),
     for(final j in todaySchedule)scheduleCard(j),
     if(role=='teacher')...[
       const SizedBox(height:10),
       const SectionHeading(title:'Kehadiran kelas',subtitle:'Siswa pada kelas yang ditugaskan hari ini.'),
       if(roster.isEmpty)const EmptyState(text:'Belum ada siswa pada jadwal kelas Anda hari ini.'),
       for(final s in roster)rosterCard(s),
     ],
   ],
 ]);
 Widget schedulePage(){
   final today=(d['weekday'] is int?d['weekday'] as int:1).clamp(1,7).toInt();
   final selected=day??today;
   final filtered=schedules.where((j)=>j['weekday']==selected).toList();
   return Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
     PremiumPanel(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
       const Icon(Icons.calendar_month_outlined,color:silver,size:29),
       const SizedBox(height:12),
       const Text('Jadwal pelajaran',style:TextStyle(color:Colors.white,fontSize:25,fontWeight:FontWeight.w800,letterSpacing:-.6)),
       const SizedBox(height:4),
       Text('${weekdays[selected]} · ${filtered.length} pelajaran',style:const TextStyle(color:Color(0xffe1e2e5))),
     ])),
     const SizedBox(height:19),
     SingleChildScrollView(scrollDirection:Axis.horizontal,child:Row(children:[
       for(var i=1;i<=7;i++)Padding(padding:const EdgeInsets.only(right:7),child:ChoiceChip(label:Text(weekdays[i]),selected:i==selected,onSelected:(_)=>setState(()=>day=i))),
     ])),
     const SizedBox(height:19),
     SectionHeading(title:selected==today?'Hari ini':weekdays[selected],subtitle:'Jam pelajaran mengikuti WIB.'),
     if(filtered.isEmpty)const EmptyState(text:'Belum ada jadwal pada hari ini.',icon:Icons.event_available_outlined),
     for(final s in filtered)scheduleCard(s),
   ]);
 }
 Widget news(){
   final posts=rows(d['posts']);
   return Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
     PremiumPanel(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
       const Icon(Icons.campaign_outlined,color:silver,size:29),const SizedBox(height:12),
       const Text('Informasi yayasan',style:TextStyle(color:Colors.white,fontSize:25,fontWeight:FontWeight.w800,letterSpacing:-.6)),
       const SizedBox(height:4),const Text('Pengumuman resmi dari sekolah dan yayasan.',style:TextStyle(color:Color(0xffe1e2e5))),
     ])),
     const SizedBox(height:20),
     const SectionHeading(title:'Informasi terbaru'),
     if(posts.isEmpty)const EmptyState(text:'Belum ada pengumuman yang dipublikasikan.',icon:Icons.campaign_outlined),
     for(final p in posts)Card(child:Padding(padding:const EdgeInsets.all(17),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
       Row(children:[const IconTile(icon:Icons.newspaper_outlined,size:37),const SizedBox(width:10),Expanded(child:Text(p['category']?.toString()??'Berita',style:const TextStyle(color:accent,fontWeight:FontWeight.w700,fontSize:12)))]),
       const SizedBox(height:11),
       Text(p['title'].toString(),style:Theme.of(context).textTheme.titleLarge),
       const SizedBox(height:8),Text(p['summary'].toString(),style:const TextStyle(color:secondaryText)),
       const SizedBox(height:7),
       TextButton.icon(onPressed:()=>launchUrl(Uri.parse('$origin/berita/${p['id']}/'),mode:LaunchMode.externalApplication),icon:const Icon(Icons.arrow_outward,size:16),label:const Text('Baca selengkapnya')),
     ]))),
   ]);
 }
 Widget leavePage()=>Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
   PremiumPanel(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
     const Icon(Icons.assignment_outlined,color:silver,size:32),const SizedBox(height:13),
     Text(parent?'Perizinan siswa':'Izin dan cuti',style:const TextStyle(color:Colors.white,fontSize:25,fontWeight:FontWeight.w800,letterSpacing:-.6)),
     const SizedBox(height:8),
     const Text('Ajukan permohonan dan pantau keputusan administrator.',style:TextStyle(color:Color(0xffe1e2e5))),
   ])),
   const SizedBox(height:20),
   Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
     const Row(children:[IconTile(icon:Icons.event_note_outlined),SizedBox(width:12),Expanded(child:Text('Pengajuan dan riwayat izin',style:TextStyle(fontWeight:FontWeight.w800,fontSize:16)))]),
     const SizedBox(height:14),
     FilledButton.icon(onPressed:openLeave,icon:const Icon(Icons.arrow_forward_rounded),label:const Text('Buka perizinan')),
   ]))),
 ]);
 @override Widget build(BuildContext context)=>Scaffold(
   appBar:AppBar(
     toolbarHeight:70,
     titleSpacing:16,
     title:const Row(children:[BrandMark(size:40),SizedBox(width:9),Flexible(child:Text('Amanah Smart',overflow:TextOverflow.ellipsis))]),
     actions:[
       IconButton(tooltip:'Notifikasi',onPressed:openNotifications,icon:const Icon(Icons.notifications_outlined)),
       PopupMenuButton<String>(
         tooltip:'Akun',
         onSelected:(value){if(value=='logout')signOut();if(value=='humas')openHumas();},
         itemBuilder:(_)=>[
           PopupMenuItem<String>(enabled:false,child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(name,style:const TextStyle(fontWeight:FontWeight.w800,color:dark)),Text(roleName,style:const TextStyle(color:secondaryText,fontSize:12))])),
           const PopupMenuDivider(),
           const PopupMenuItem(value:'humas',child:ListTile(dense:true,leading:Icon(Icons.auto_awesome_outlined),title:Text('Humas AI'))),
           PopupMenuItem(value:'logout',enabled:!widget.busy,child:const ListTile(dense:true,leading:Icon(Icons.logout),title:Text('Keluar'))),
         ],
         icon:const CircleAvatar(radius:18,backgroundColor:Color(0xffffe4bf),foregroundColor:ink,child:Icon(Icons.person_outline,size:20)),
       ),
       const SizedBox(width:6),
     ],
   ),
   body:RefreshIndicator(onRefresh:widget.onRefresh,child:ListView(
     key:PageStorageKey('dashboard-page-$page'),
     physics:const AlwaysScrollableScrollPhysics(),
     padding:const EdgeInsets.fromLTRB(18,6,18,22),
     children:[
       if(widget.busy)const Padding(padding:EdgeInsets.only(bottom:8),child:LinearProgressIndicator()),
       if(widget.error!=null)Padding(padding:const EdgeInsets.only(bottom:10),child:Text(widget.error!,style:TextStyle(color:Theme.of(context).colorScheme.error))),
       if(page==0)overview() else if(page==1)schedulePage() else if(page==2)news() else leavePage(),
     ],
   )),
   bottomNavigationBar:Container(
     decoration:const BoxDecoration(color:Colors.white,border:Border(top:BorderSide(color:line))),
     child:NavigationBar(
       selectedIndex:page,onDestinationSelected:jump,
       destinations:const [
         NavigationDestination(icon:Icon(Icons.home_outlined),selectedIcon:Icon(Icons.home_rounded),label:'Beranda'),
         NavigationDestination(icon:Icon(Icons.calendar_month_outlined),selectedIcon:Icon(Icons.calendar_month_rounded),label:'Jadwal'),
         NavigationDestination(icon:Icon(Icons.campaign_outlined),selectedIcon:Icon(Icons.campaign),label:'Informasi'),
         NavigationDestination(icon:Icon(Icons.assignment_outlined),selectedIcon:Icon(Icons.assignment),label:'Izin'),
       ],
     ),
   ),
 );
}
class HumasPage extends StatefulWidget {
  final AmanahApi api;
  const HumasPage({super.key,required this.api});
  @override State<HumasPage> createState()=>_HumasPageState();
}
class _HumasPageState extends State<HumasPage> {
  final input=TextEditingController();
  final scroll=ScrollController();
  final messages=<Map<String,String>>[{'role':'assistant','text':'Assalamu’alaikum. Apa yang ingin Bapak/Ibu ketahui mengenai yayasan?'}];
  bool busy=false;
  @override void dispose(){input.dispose();scroll.dispose();super.dispose();}
  void scrollToEnd(){WidgetsBinding.instance.addPostFrameCallback((_) {if(mounted&&scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:250),curve:Curves.easeOut);});}
  Future<void> send()async {
    final text=input.text.trim();if(text.isEmpty||busy)return;
    input.clear();setState((){messages.add({'role':'user','text':text});busy=true;});scrollToEnd();
    try{final r=await widget.api.chat(messages.length>8?messages.sublist(messages.length-8):messages);if(mounted)setState(()=>messages.add({'role':'assistant','text':r['answer']?.toString()??'Layanan belum tersedia.'}));}
    catch(_){if(mounted)setState(()=>messages.add({'role':'assistant','text':'Layanan AI belum tersedia. Hubungi petugas Humas.'}));}
    finally{if(mounted){setState(()=>busy=false);scrollToEnd();}}
  }
  @override Widget build(BuildContext context)=>Scaffold(
    appBar:AppBar(title:const Text('Humas AI'),actions:[IconButton(tooltip:'WhatsApp petugas Humas',onPressed:()=>launchUrl(Uri.parse('https://wa.me/6285700700135'),mode:LaunchMode.externalApplication),icon:const Icon(Icons.support_agent_rounded))]),
    body:SafeArea(child:Column(children:[
      Padding(padding:const EdgeInsets.fromLTRB(16,0,16,6),child:PremiumPanel(padding:const EdgeInsets.all(16),radius:20,child:Row(children:[
        const BrandMark(size:44),const SizedBox(width:12),
        Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          const Text('Asisten Amanah Ummah',style:TextStyle(color:Colors.white,fontWeight:FontWeight.w800,fontSize:16)),
          const SizedBox(height:4),const Text('Informasi publik yayasan dan sekolah.',style:TextStyle(color:Color(0xffe1e2e5),fontSize:12)),
        ])),
      ]))),
      const Padding(padding:EdgeInsets.fromLTRB(20,4,20,6),child:Text('Jangan masukkan data pribadi. Jawaban AI dapat keliru.',style:TextStyle(color:secondaryText,fontSize:11))),
      Expanded(child:ListView.builder(controller:scroll,padding:const EdgeInsets.fromLTRB(16,8,16,12),itemCount:messages.length,itemBuilder:(_,i){
        final m=messages[i],user=m['role']=='user';
        return Align(alignment:user?Alignment.centerRight:Alignment.centerLeft,child:Container(constraints:const BoxConstraints(maxWidth:320),margin:const EdgeInsets.only(bottom:12),padding:const EdgeInsets.all(15),decoration:BoxDecoration(color:user?ink:Colors.white,border:Border.all(color:user?ink:line),borderRadius:BorderRadius.only(topLeft:const Radius.circular(18),topRight:const Radius.circular(18),bottomLeft:Radius.circular(user?18:4),bottomRight:Radius.circular(user?4:18))),child:Text(m['text']!,style:TextStyle(color:user?Colors.white:dark,height:1.45))));
      })),
      if(busy)const LinearProgressIndicator(),
      Container(color:Colors.white,padding:const EdgeInsets.fromLTRB(12,10,12,10),child:Row(children:[
        Expanded(child:TextField(controller:input,maxLength:600,textInputAction:TextInputAction.send,onSubmitted:(_)=>send(),decoration:const InputDecoration(hintText:'Tulis pertanyaan Anda…',counterText:''))),
        const SizedBox(width:8),IconButton.filled(onPressed:busy?null:send,tooltip:'Kirim',style:IconButton.styleFrom(backgroundColor:actionOrange,foregroundColor:dark,minimumSize:const Size(48,48)),icon:const Icon(Icons.send_rounded,size:21)),
      ])),
    ])),
  );
}

