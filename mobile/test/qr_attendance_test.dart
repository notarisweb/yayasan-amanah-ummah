import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';
import 'package:amanah_smart/api.dart';
import 'package:amanah_smart/design.dart';
import 'package:amanah_smart/qr_attendance.dart';
class FakeAttendanceApi extends AmanahApi{
 final Map<String,dynamic> access;
 FakeAttendanceApi(this.access);
 @override Future<Map<String,dynamic>> request(String path,{Map<String,dynamic>? body,bool authenticated=true})async=>{'access':access};
}
void main(){
 test('scanner unlocks only verified active check-in and authorized duty',(){
  expect(availableQrModes(null),isEmpty);
  expect(availableQrModes({'qr_enabled':false,'checked_in':true,'gate':true}),isEmpty);
  final base={'qr_enabled':true,'checked_in':false,'gate':true,'classes':['A']};
  expect(availableQrModes(base),['check_in']);
  expect(availableQrModes({...base,'last_event':'check_in'}),['check_out']);
  expect(availableQrModes({...base,'last_event':'check_in','checked_in':true}),['check_out','arrived','ready','picked_up','in_class']);
  expect(availableQrModes({...base,'last_event':'check_in','checked_in':true,'on_leave':true}),['check_out']);
  expect(availableQrModes({...base,'last_event':'check_out'}),isEmpty);
  expect(availableQrModes({...base,'last_event':'check_in','checked_in':true,'gate':false,'classes':[]}),['check_out']);
 });

 test('employee and student screens keep modes separate',(){
  final access={'qr_enabled':true,'checked_in':true,'last_event':'check_in','gate':true,'classes':['A']};
  expect(scopedQrModes(access,QrAttendanceScope.work),['check_out']);
  expect(scopedQrModes(access,QrAttendanceScope.students),['arrived','ready','picked_up','in_class']);
  expect(scopedQrModes({...access,'checked_in':false},QrAttendanceScope.students),isEmpty);
  expect(manualWorkMode(access),isNull);
  expect(manualWorkMode({'qr_enabled':false}), 'check_in');
  expect(manualWorkMode({'qr_enabled':false,'last_event':'check_in'}),'check_out');
  expect(manualWorkMode({'qr_enabled':false,'on_leave':true}),isNull);
  expect(manualWorkMode(null),isNull);
 });
 test('student scanner status identifies disabled QR, missing verified check-in and assignments',(){
  expect(studentScannerStatus({'qr_enabled':false}),contains('belum diaktifkan'));
  expect(studentScannerStatus({'qr_enabled':true}),contains('Absen masuk'));
  expect(studentScannerStatus({'qr_enabled':true,'last_event':'check_in','checked_in':false}),contains('belum terverifikasi'));
  expect(studentScannerStatus({'qr_enabled':true,'last_event':'check_in','checked_in':true}),contains('Belum ada kelas'));
 });
 testWidgets('teacher can open student screen even when school QR is disabled',(tester)async{
  await tester.pumpWidget(MaterialApp(theme:amanahTheme(),home:QrAttendancePage(api:FakeAttendanceApi({'qr_enabled':false}),scope:QrAttendanceScope.students)));
  await tester.pumpAndSettle();
  expect(find.text('Scan QR Siswa'),findsOneWidget);
  expect(find.textContaining('QR siswa belum diaktifkan'),findsWidgets);
  expect(find.text('Catat masuk kerja'),findsNothing);
  expect(tester.takeException(),isNull);
 });
 testWidgets('work screen exposes self-report when QR is not set up',(tester)async{
  await tester.pumpWidget(MaterialApp(theme:amanahTheme(),home:QrAttendancePage(api:FakeAttendanceApi({'qr_enabled':false}),scope:QrAttendanceScope.work)));
  await tester.pumpAndSettle();
  expect(find.text('Catat masuk kerja'),findsOneWidget);
  expect(find.text('Scan hadir di kelas'),findsNothing);
  expect(tester.takeException(),isNull);
 });
 testWidgets('verified teacher with a class has a dedicated scan action',(tester)async{
  await tester.pumpWidget(MaterialApp(theme:amanahTheme(),home:QrAttendancePage(api:FakeAttendanceApi({'qr_enabled':true,'checked_in':true,'last_event':'check_in','classes':['Kelas A']}),scope:QrAttendanceScope.students)));
  await tester.pumpAndSettle();
  expect(find.text('Scan hadir di kelas'),findsOneWidget);
  expect(find.text('Kelas hari ini: Kelas A'),findsOneWidget);
  expect(find.text('Pulang kerja'),findsNothing);
  expect(tester.takeException(),isNull);
 });
}
