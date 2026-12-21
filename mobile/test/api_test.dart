import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:amanah_smart/api.dart';
void main(){
 test('Unknown attendance is not interpreted as absence',(){expect(labelStatus(null),'Belum tercatat');expect(labelStatus('in_class'),'Hadir di kelas');});
 test('Event times are displayed in WIB',(){expect(wib('2026-12-18T00:15:00Z'),'07:15 WIB');});
 test('Missing data is safe',(){expect(rows(null),isEmpty);});
 test('Non-JSON expired session preserves status',()async{
  final api=AmanahApi(client:MockClient((_)async=>http.Response('<html>expired</html>',401)));
  await expectLater(api.home(),throwsA(isA<ApiError>().having((e)=>e.status,'status',401)));
 });
 test('Malformed successful response has a friendly service error',()async{
  final api=AmanahApi(client:MockClient((_)async=>http.Response('not JSON',200)));
  await expectLater(api.home(),throwsA(isA<ApiError>().having((e)=>e.status,'status',503)));
 });
 test('UTF-8 JSON retains Indonesian and Arabic characters',()async{
  const name='Amanah – السَّلام';
  final api=AmanahApi(client:MockClient((_)async=>http.Response.bytes(utf8.encode(jsonEncode({'name':name})),200)));
  expect((await api.home())['name'],name);
 });
}
