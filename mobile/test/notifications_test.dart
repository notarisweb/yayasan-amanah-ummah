import 'package:flutter_test/flutter_test.dart';
import 'package:amanah_smart/notifications.dart';

void main(){
 test('Reminder uses WIB even if device clock is UTC',(){
  final plan=reminderPlan([{'weekday':5,'starts_at':'07:00'}],DateTime.utc(2026,12,17,23,0));
  expect(plan[0]['millis'],DateTime.utc(2026,12,17,23,55).millisecondsSinceEpoch);
  expect(plan[1]['millis'],DateTime.utc(2026,12,18,0,0).millisecondsSinceEpoch);
 });
 test('Skip expired prompts and malformed schedule',(){
  final plan=reminderPlan([{'weekday':5,'starts_at':'07:00'},{'weekday':5,'starts_at':'99:00'},{'weekday':5,'starts_at':'not time'}],DateTime.utc(2026,12,18,1));
  expect(plan,isEmpty);
 });
 test('Duplicate reminder times are consolidated',(){
  final plan=reminderPlan([{'weekday':5,'starts_at':'07:00'},{'weekday':5,'starts_at':'07:00'}],DateTime.utc(2026,12,17,22));
  expect(plan.length,2);
 });
}
