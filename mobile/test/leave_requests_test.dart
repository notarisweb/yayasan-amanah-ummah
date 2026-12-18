import 'package:flutter_test/flutter_test.dart';
import 'package:amanah_smart/leave_requests.dart';

void main(){
  test('leave dates are ISO dates and status labels are Indonesian',(){
    expect(leaveDate(DateTime(2026,1,5)),'2026-01-05');
    expect(leaveStatuses['approved'],'Disetujui');
    expect(leaveKinds['cuti'],'Cuti');
  });
}
