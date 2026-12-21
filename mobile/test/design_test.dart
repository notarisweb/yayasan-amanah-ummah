import 'package:amanah_smart/api.dart';
import 'package:amanah_smart/design.dart';
import 'package:amanah_smart/main.dart';
import 'package:amanah_smart/notifications.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Map<String,dynamic> fixture(String role)=>{
  'member':{'name':'Pengguna Uji Tampilan Amanah Smart','role':role},
  'date':'2026-12-18','weekday':5,
  'children':role=='parent'?[{'id':'child-1','name':'Siswa Contoh','class_name':'Kelas 3','school_name':'Sekolah Contoh Amanah Ummah'}]:[],
  'schedules':[{'student_id':'child-1','subject':'Matematika','class_name':'Kelas 3','room':'Ruang 2','weekday':5,'starts_at':'07:00','ends_at':'08:00','teacher_name':'Guru Contoh'}],
  'studentEvents':role=='parent'?[{'student_id':'child-1','event_type':'in_class','created_at':'2026-12-18T00:00:00Z'}]:[],
  'employeeEvents':[],
  'qrAttendance':role=='parent'?null:{'qr_enabled':false,'checked_in':false,'on_leave':false,'classes':['Kelas 3']},
  'roster':role=='teacher'?[{'id':'child-1','name':'Siswa Contoh','class_name':'Kelas 3'}]:[],
  'posts':[{'id':'news-1','title':'Agenda sekolah','summary':'Informasi kegiatan sekolah.','category':'Pengumuman'}],
};

Future<void> mount(WidgetTester tester,Widget child,Size size)async{
  tester.view.devicePixelRatio=1;
  tester.view.physicalSize=size;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(MaterialApp(theme:amanahTheme(),home:child));
  await tester.pumpAndSettle();
}
Dashboard dashboard(String role,{Future<void> Function(Future<void> Function())? onMutate}){
  final api=AmanahApi();
  return Dashboard(data:fixture(role),api:api,notices:NoticeService(api),busy:false,error:null,
     onRefresh:()async{},onLogout:()async{},onMutate:onMutate??((_)async{}));
}

void main(){
  testWidgets('premium login fits a compact phone and validates input',(tester)async{
    await mount(tester,LoginPage(busy:false,error:null,onLogin:(_,__)async{}),const Size(320,640));
    expect(find.text('Amanah\nSmart'),findsOneWidget);
    await tester.ensureVisible(find.widgetWithText(FilledButton,'Masuk'));
    await tester.tap(find.widgetWithText(FilledButton,'Masuk'));
    await tester.pumpAndSettle();
    expect(find.text('Masukkan email yang valid'),findsOneWidget);
    expect(tester.takeException(),isNull);
  });
  testWidgets('parent dashboard shows linked child and real schedules; navigation works',(tester)async{
    await mount(tester,dashboard('parent'),const Size(360,800));
    expect(find.text('Anak terhubung'),findsOneWidget);
    expect(find.text('Siswa Contoh'),findsWidgets);
    expect(find.text('Hadir di kelas'),findsWidgets);
    expect(tester.takeException(),isNull);
    await tester.tap(find.widgetWithText(NavigationDestination,'Jadwal'));
    await tester.pumpAndSettle();
    expect(find.text('Jadwal pelajaran'),findsOneWidget);
    expect(find.text('Matematika'),findsOneWidget);
    expect(tester.takeException(),isNull);
    await tester.tap(find.widgetWithText(NavigationDestination,'Informasi'));
    await tester.pumpAndSettle();
    expect(find.text('Agenda sekolah'),findsOneWidget);
    expect(tester.takeException(),isNull);
  });
  testWidgets('teacher attendance requires confirmation before mutation',(tester)async{
    var mutations=0;
    await mount(tester,dashboard('teacher',onMutate:(_)async{mutations++;}),const Size(412,892));
    expect(find.text('Absensi saya'),findsOneWidget);
    expect(find.text('Scan QR Siswa'),findsWidgets);
    expect(find.text('Absen Saya'),findsOneWidget);
    final clockIn=find.widgetWithText(FilledButton,'Catat masuk kerja');
    await Scrollable.ensureVisible(tester.element(clockIn),alignment:0.5);
    await tester.pumpAndSettle();
    expect(clockIn.hitTestable(),findsOneWidget);
    await tester.tap(clockIn);
    await tester.pumpAndSettle();
    expect(find.text('Laporkan bahwa Anda telah masuk kerja?'),findsOneWidget);
    expect(mutations,0);
    await tester.tap(find.widgetWithText(FilledButton,'Konfirmasi'));
    await tester.pumpAndSettle();
    expect(mutations,1);
    expect(tester.takeException(),isNull);
  });
  testWidgets('Humas AI has public information warning and contact action',(tester)async{
    await mount(tester,HumasPage(api:AmanahApi()),const Size(360,800));
    expect(find.text('Asisten Amanah Ummah'),findsOneWidget);
    expect(find.byTooltip('WhatsApp petugas Humas'),findsOneWidget);
    expect(tester.takeException(),isNull);
  });
}

