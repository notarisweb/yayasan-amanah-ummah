import 'package:flutter_test/flutter_test.dart';
import 'package:amanah_smart/api.dart';
void main(){
 test('Unknown attendance is not interpreted as absence',(){expect(labelStatus(null),'Belum tercatat');expect(labelStatus('in_class'),'Hadir di kelas');});
 test('Event times are displayed in WIB',(){expect(wib('2026-12-18T00:15:00Z'),'07:15 WIB');});
 test('Missing data is safe',(){expect(rows(null),isEmpty);});
}
