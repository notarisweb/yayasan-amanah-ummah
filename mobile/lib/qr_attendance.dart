import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'api.dart';
import 'design.dart';
import 'staff_biometrics.dart';

const qrModes={'arrived':'Tiba di sekolah','in_class':'Hadir di kelas','ready':'Siap dijemput','picked_up':'Sudah dijemput','check_in':'Masuk kerja','check_out':'Pulang kerja'};
List<String> availableQrModes(Map<String,dynamic>? access){
 if(access==null||access['qr_enabled']!=true)return [];
 final last=access['last_event'];
 return [
  if(last==null&&access['on_leave']!=true)'check_in',
  if(last=='check_in')'check_out',
  if(access['checked_in']==true&&access['on_leave']!=true)...[
   if(access['gate']==true)...['arrived','ready','picked_up'],
   if(access['classes'] is List&&(access['classes'] as List).isNotEmpty)'in_class',
  ],
 ];
}
enum QrAttendanceScope { work, students }
List<String> scopedQrModes(Map<String,dynamic>? access,QrAttendanceScope scope)=>
 availableQrModes(access).where((mode)=>(mode=='check_in'||mode=='check_out')==(scope==QrAttendanceScope.work)).toList();
String? manualWorkMode(Map<String,dynamic>? access){
 if(access==null||access['qr_enabled']!=false)return null;
 if(access['last_event']=='check_in')return 'check_out';
 if(access['last_event']==null&&access['on_leave']!=true)return 'check_in';
 return null;
}
String studentScannerStatus(Map<String,dynamic>? access){
 if(access==null)return 'Status absensi belum tersedia. Muat ulang atau hubungi admin sekolah.';
 if(access['qr_enabled']!=true)return 'QR siswa belum diaktifkan oleh admin sekolah. Hubungi admin untuk mengatur QR dan mencetak kartu siswa.';
 if(access['on_leave']==true)return 'Scan siswa tidak tersedia selama izin/cuti yang disetujui.';
 if(access['last_event']=='check_out')return 'Anda sudah absen pulang. Scan siswa ditutup untuk hari ini.';
 if(access['checked_in']!=true){
  return access['last_event']=='check_in'?'Absensi masuk belum terverifikasi dengan QR atau admin. Hubungi petugas sekolah.':'Absen masuk kerja terlebih dahulu untuk membuka scan siswa.';
 }
 if(scopedQrModes(access,QrAttendanceScope.students).isEmpty)return 'Belum ada kelas mengajar atau tugas piket hari ini. Hubungi admin untuk mengatur jadwal/penugasan.';
 return 'Scan kartu QR siswa sesuai kelas atau penugasan Anda.';
}
String workAttendanceStatus(Map<String,dynamic>? access){
 if(access==null)return 'Status absensi belum tersedia. Muat ulang.';
 if(access['last_event']=='check_out')return 'Absensi masuk dan pulang hari ini sudah tercatat.';
 if(access['on_leave']==true&&access['last_event']==null)return 'Anda sedang izin/cuti yang disetujui.';
 if(access['qr_enabled']!=true)return access['last_event']=='check_in'?'Masuk kerja sudah tercatat secara mandiri. Catat pulang setelah selesai bekerja.':'QR sekolah belum aktif. Gunakan laporan mandiri masuk dan pulang kerja.';
 if(access['last_event']=='check_in')return 'Absensi masuk sudah tercatat. Pindai QR sekolah saat pulang.';
 return 'Pindai QR dinamis di sekolah dan izinkan GPS untuk mencatat masuk kerja.';
}
class QrAttendancePage extends StatefulWidget {
 final AmanahApi api;
 final QrAttendanceScope scope;
 const QrAttendancePage({super.key,required this.api,this.scope=QrAttendanceScope.work});
 @override State<QrAttendancePage> createState()=>_QrAttendancePageState();
}
class _QrAttendancePageState extends State<QrAttendancePage>{
 Map<String,dynamic>? access;
 String? mode,error,success,localPairingCode;
 bool loading=true,busy=false,scanning=false,localKeyPresent=false;
 Position? position;
 bool get biometricRequired=>access?['biometric_required']==true;
 Map<String,dynamic>? get device=>access?['biometric_device'] is Map?Map<String,dynamic>.from(access!['biometric_device'] as Map):null;
 Future<void> enrollDevice()async{
  if(busy||loading)return;
  final agreed=await showDialog<bool>(context:context,builder:(c)=>AlertDialog(title:const Text('Daftarkan perangkat pribadi'),content:const Text('Gunakan HP pribadi dan lakukan pendaftaran di hadapan petugas. Wajah atau sidik jari diverifikasi oleh Android, bukan diunggah ke yayasan. Jangan daftarkan biometrik orang lain ke HP ini. Jika biometrik berubah atau HP diganti, minta admin mencabut perangkat lama.'),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:const Text('Batal')),FilledButton(onPressed:()=>Navigator.pop(c,true),child:const Text('Daftarkan'))]));
  if(agreed!=true||!mounted)return;
  setState((){busy=true;error=null;success=null;});
  try{await StaffBiometrics.enroll(widget.api);if(!mounted)return;setState(()=>success='Pendaftaran dikirim. Tunjukkan kode pasangan kepada petugas.');await load();}
  catch(e){if(mounted)setState(()=>error=e is ApiError?e.message:'Pendaftaran tidak berhasil. Periksa dukungan biometrik HP.');}
  finally{if(mounted)setState(()=>busy=false);}
 }
 DateTime? locatedAt;
 bool get employee=>mode=='check_in'||mode=='check_out';
 @override void initState(){super.initState();load();}
 Future<void> load()async{
  if(mounted)setState(()=>loading=true);
  try{
   final d=await widget.api.request('/api/mobile/qr-attendance/access');
   final a=d['access'] is Map?Map<String,dynamic>.from(d['access'] as Map):null;
   final dev=a?['biometric_device'];
   var hasKey=false;String? code;
   if(dev is Map&&dev['id'] is String){try{hasKey=await StaffBiometrics.hasKey(dev['id'] as String);if(hasKey&&dev['status']=='pending')code=await StaffBiometrics.pairingCode(dev['id'] as String);}catch(_){/* unsupported/old platform */}}
   if(!mounted)return;
   setState((){access=a;error=null;localKeyPresent=hasKey;localPairingCode=code;if(!scopedQrModes(access,widget.scope).contains(mode))mode=null;});
  }
  catch(e){if(mounted)setState((){error=e is ApiError?e.message:'Status absensi belum dapat dimuat.';access=null;});}
  finally{if(mounted)setState(()=>loading=false);}
 }
 Future<Position> locate()async{
  if(!await Geolocator.isLocationServiceEnabled())throw const ApiError('Aktifkan layanan lokasi/GPS di HP.',400);
  var permission=await Geolocator.checkPermission();
  if(permission==LocationPermission.denied)permission=await Geolocator.requestPermission();
  if(permission!=LocationPermission.always&&permission!=LocationPermission.whileInUse)throw const ApiError('Izinkan lokasi saat aplikasi digunakan melalui pengaturan HP.',403);
  final p=await Geolocator.getCurrentPosition(locationSettings:const LocationSettings(accuracy:LocationAccuracy.high,timeLimit:Duration(seconds:15)));
  if(p.isMocked)throw const ApiError('Lokasi tiruan terdeteksi. Gunakan lokasi asli perangkat.',403);
  if(p.accuracy>100||p.accuracy<0)throw const ApiError('GPS belum cukup akurat. Coba di area terbuka.',400);
  position=p;locatedAt=DateTime.now();return p;
 }
 Future<void> begin(String selected)async{
  if(busy||loading||!scopedQrModes(access,widget.scope).contains(selected))return;
  setState((){mode=selected;error=null;success=null;scanning=false;busy=true;});
  try{
   if(employee&&biometricRequired){
    if(device?['status']!='active')throw const ApiError('Daftarkan perangkat dan tunggu verifikasi petugas dahulu.',409);
    if(!await StaffBiometrics.hasKey(device!['id'] as String))throw const ApiError('HP ini bukan perangkat yang terdaftar. Hubungi petugas.',409);
    if(!await StaffBiometrics.available())throw const ApiError('Biometrik kuat tidak tersedia. Aktifkan biometrik HP atau hubungi petugas.',409);
   }
   if(employee)await locate();
   if(mounted)setState(()=>scanning=true);
  }catch(e){if(mounted)setState(()=>error=e is ApiError?e.message:'GPS belum tersedia. Periksa pengaturan lokasi.');}
  finally{if(mounted)setState(()=>busy=false);}
 }
 Future<void> detected(BarcodeCapture capture)async{
  if(!scanning||busy||mode==null)return;
  final values=capture.barcodes.where((b)=>b.format==BarcodeFormat.qrCode&&b.rawValue!=null).map((b)=>b.rawValue!).toList();
  if(values.isEmpty)return;
  final selected=mode!,isEmployee=employee,value=values.first;
  setState((){scanning=false;busy=true;error=null;success=null;});
  try{
   if(!value.startsWith(isEmployee?'AUW1:':'AUS1:'))throw const ApiError('Jenis QR tidak sesuai mode absensi yang dipilih.',400);
   Map<String,dynamic> r;
   if(isEmployee){
    final p=position!=null&&locatedAt!=null&&DateTime.now().difference(locatedAt!)<const Duration(seconds:15)?position!:await locate();
    final scan=<String,dynamic>{'qr':value,'event_type':selected,'latitude':p.latitude,'longitude':p.longitude,'accuracy':p.accuracy,'mocked':p.isMocked};
    r=biometricRequired?await StaffBiometrics.attendance(widget.api,scan):await widget.api.request('/api/mobile/qr-attendance/employee',body:scan);
   }else{
    // A card identifies the pupil, never the authorized person collecting them.
    if(selected=='picked_up'){
     if(!mounted)return;
     final ok=await showDialog<bool>(context:context,builder:(c)=>AlertDialog(title:const Text('Konfirmasi penjemputan'),content:const Text('Pastikan siswa yang dipindai sudah diserahkan kepada penjemput yang berhak. QR kartu siswa bukan bukti identitas penjemput.'),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:const Text('Batal')),FilledButton(onPressed:()=>Navigator.pop(c,true),child:const Text('Sudah diverifikasi'))]));
     if(ok!=true)return;
    }
    r=await widget.api.request('/api/mobile/qr-attendance/student',body:{'qr':value,'event_type':selected,'pickup_confirmed':selected=='picked_up'});
   }
   if(!mounted)return;
   try{await SystemSound.play(SystemSoundType.click);await HapticFeedback.mediumImpact();}catch(_){/* feedback is optional; the server already saved attendance */}
   if(!mounted)return;
   final e=r['event'] as Map?;
   setState(()=>success='${e?['student_name']??qrModes[selected]}${isEmployee?'': ' · ${qrModes[selected]}'}\nTercatat ${wib(e?['created_at'])}');
   await load();
  }catch(e){if(mounted)setState(()=>error=e is ApiError?e.message:'Scan belum tercatat. Periksa koneksi atau ulangi dengan QR baru.');}
  finally{if(mounted)setState(()=>busy=false);}
 }
 Future<void> recordManual(String selected)async{
  if(busy||loading||manualWorkMode(access)!=selected)return;
  final ok=await showDialog<bool>(context:context,builder:(c)=>AlertDialog(title:const Text('Konfirmasi absensi mandiri'),content:Text(selected=='check_in'?'Catat masuk kerja sekarang?':'Catat pulang kerja sekarang?'),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:const Text('Batal')),FilledButton(onPressed:()=>Navigator.pop(c,true),child:const Text('Konfirmasi'))]));
  if(ok!=true||!mounted||busy)return;
  setState((){busy=true;error=null;success=null;});
  try{await widget.api.employeeEvent(selected);if(!mounted)return;setState(()=>success='${qrModes[selected]} tercatat sebagai laporan mandiri.');await load();}
  catch(e){if(mounted)setState(()=>error=e is ApiError?e.message:'Absensi belum tercatat. Periksa koneksi dan muat ulang status.');}
  finally{if(mounted)setState(()=>busy=false);}
 }
 Future<void> openWork()async{
  await Navigator.push(context,MaterialPageRoute(builder:(_)=>QrAttendancePage(api:widget.api,scope:QrAttendanceScope.work)));
  if(mounted)await load();
 }
 @override Widget build(BuildContext context){
  final work=widget.scope==QrAttendanceScope.work;
  final modes=scopedQrModes(access,widget.scope),manual=work?manualWorkMode(access):null;
  return Scaffold(appBar:AppBar(title:Text(work?'Absensi Saya':'Scan QR Siswa'),actions:[IconButton(tooltip:'Muat ulang status',onPressed:busy||loading||scanning?null:load,icon:const Icon(Icons.refresh))]),body:SafeArea(child:ListView(padding:const EdgeInsets.all(16),children:[
   PremiumPanel(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(work?Icons.fingerprint:Icons.qr_code_scanner_rounded,color:silver,size:35),const SizedBox(height:12),Text(work?'Absensi guru & karyawan':'Scan QR siswa',style:const TextStyle(color:Colors.white,fontSize:24,fontWeight:FontWeight.w800)),const SizedBox(height:6),Text(loading?'Memuat status kehadiran…':work?workAttendanceStatus(access):studentScannerStatus(access),style:const TextStyle(color:Color(0xffe1e2e5)))])),
   const SizedBox(height:18),
   if(loading||busy)const LinearProgressIndicator(),
   if(error!=null)...[const SizedBox(height:12),Card(child:Padding(padding:const EdgeInsets.all(15),child:Row(children:[const Icon(Icons.error_outline,color:Colors.red),const SizedBox(width:10),Expanded(child:Text(error!,style:const TextStyle(color:dark)))])))],
   if(success!=null)...[const SizedBox(height:12),Card(child:Padding(padding:const EdgeInsets.all(16),child:Row(children:[const Icon(Icons.check_circle,color:Color(0xff178757),size:32),const SizedBox(width:10),Expanded(child:Text(success!,style:const TextStyle(fontWeight:FontWeight.w700)))])))],
   if(work&&access?['qr_enabled']==true&&!scanning)Card(child:Padding(padding:const EdgeInsets.all(15),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    Row(children:[const Icon(Icons.fingerprint,color:silver,size:25),const SizedBox(width:9),Expanded(child:Text(device!=null&&!localKeyPresent?'Perangkat terdaftar di HP lain':device?['status']=='active'?'Perangkat terdaftar':device?['status']=='pending'?'Menunggu persetujuan petugas':'Daftarkan biometrik perangkat',style:const TextStyle(fontWeight:FontWeight.w700)))]),
    const SizedBox(height:8),Text(biometricRequired?'Wajah/sidik jari aman di HP wajib untuk absensi kerja.':'Pendaftaran perangkat dapat disiapkan sebelum kebijakan biometrik diaktifkan.'),
    if(device!=null&&!localKeyPresent)const Text('Kode dan absensi tidak tersedia di HP ini. Gunakan perangkat yang didaftarkan atau minta petugas mencabut perangkat lama.'),
    if(device?['status']=='pending'&&localKeyPresent)...[
     const SizedBox(height:8),const Text('Tunjukkan kode ini langsung kepada petugas:'),SelectableText(localPairingCode??'—',style:const TextStyle(fontSize:22,fontWeight:FontWeight.w800,letterSpacing:2)),
    ],
    if(device==null)...[const SizedBox(height:10),FilledButton.icon(onPressed:busy||loading?null:enrollDevice,icon:const Icon(Icons.fingerprint),label:const Text('Daftarkan HP'))],
    const SizedBox(height:6),const Text('Tidak ada foto atau data biometrik yang dikirim ke server.',style:TextStyle(fontSize:12,color:secondaryText)),
   ]))),
   if(!loading&&!scanning&&work&&manual!=null)Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
    const Text('Laporan mandiri',style:TextStyle(fontWeight:FontWeight.w800)),
    const SizedBox(height:8),const Text('QR dan GPS belum diwajibkan oleh sekolah. Catatan ini bukan absensi QR terverifikasi.'),
    const SizedBox(height:12),FilledButton.icon(onPressed:busy?null:()=>recordManual(manual),icon:const Icon(Icons.check_circle_outline),label:Text(manual=='check_in'?'Catat masuk kerja':'Catat pulang kerja')),
   ]))),
   if(!loading&&!scanning&&!work&&modes.isEmpty&&access?['qr_enabled']==true&&access?['last_event']==null&&access?['on_leave']!=true)
    FilledButton.icon(onPressed:busy?null:openWork,icon:const Icon(Icons.fingerprint),label:const Text('Absen masuk kerja dahulu')),
   if(!loading&&!scanning&&!work&&modes.isNotEmpty&&access?['classes'] is List&&(access!['classes'] as List).isNotEmpty)
    Card(child:Padding(padding:const EdgeInsets.all(14),child:Text('Kelas hari ini: ${(access!['classes'] as List).join(', ')}',style:const TextStyle(fontWeight:FontWeight.w700)))),
   if(!work&&!scanning&&!loading&&mode!=null&&modes.contains(mode)&&(success!=null||error!=null))
    FilledButton.icon(onPressed:busy?null:()=>begin(mode!),icon:const Icon(Icons.qr_code_scanner_rounded),label:Text(success!=null?'Pindai siswa berikutnya':'Coba scan lagi')),
   if(modes.isNotEmpty&&!scanning)...[
    SectionHeading(title:work?'Masuk / pulang kerja':'Pilih jenis absensi siswa',subtitle:work?'Gunakan QR dinamis sekolah.':'Hanya kelas dan tugas yang diberikan oleh admin.'),
    for(final m in modes)Card(child:ListTile(leading:IconTile(icon:m=='check_in'||m=='check_out'?Icons.fingerprint:Icons.qr_code_scanner),title:Text(m=='in_class'?'Scan hadir di kelas':qrModes[m]!,style:const TextStyle(fontWeight:FontWeight.w700)),subtitle:Text(m=='check_in'||m=='check_out'?(biometricRequired?'QR + GPS + biometrik perangkat':'QR sekolah + GPS'):m=='in_class'?'Kelas yang ditugaskan':'Kartu siswa · petugas piket'),trailing:const Icon(Icons.chevron_right),onTap:busy||loading?null:()=>begin(m))),
   ],
   if(scanning)...[
    SectionHeading(title:qrModes[mode]??'Pindai QR',subtitle:employee?'Arahkan kamera ke QR dinamis di sekolah.':'Arahkan kamera ke QR pada kartu siswa.'),
    ClipRRect(borderRadius:BorderRadius.circular(22),child:AspectRatio(aspectRatio:1,child:Stack(fit:StackFit.expand,children:[MobileScanner(onDetect:detected),IgnorePointer(child:Center(child:Container(width:210,height:210,decoration:BoxDecoration(border:Border.all(color:silver,width:3),borderRadius:BorderRadius.circular(22)))))]))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:()=>setState(()=>scanning=false),icon:const Icon(Icons.close),label:const Text('Batalkan scan')),
   ],
   const SizedBox(height:12),const Text('Kamera digunakan untuk membaca QR. Lokasi hanya diperiksa saat absensi masuk/pulang karyawan, tidak dipantau di latar belakang. Pastikan data yang tercatat sesuai keadaan sebenarnya.',style:TextStyle(color:secondaryText,fontSize:12)),
  ])));
 }
}

