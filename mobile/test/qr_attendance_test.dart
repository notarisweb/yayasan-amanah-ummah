import 'package:flutter_test/flutter_test.dart';
import 'package:amanah_smart/qr_attendance.dart';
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
}
