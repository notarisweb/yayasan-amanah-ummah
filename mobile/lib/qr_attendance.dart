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
class QrAttendancePage extends StatefulWidget {
 final AmanahApi api;
 const QrAttendancePage({super.key,required this.api});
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
   setState((){access=a;error=null;localKeyPresent=hasKey;localPairingCode=code;if(!availableQrModes(access).contains(mode))mode=null;});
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
  if(busy||loading)return;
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
 @override Widget build(BuildContext context){
  final modes=availableQrModes(access),blocked=access?['on_leave']==true;
  return Scaffold(appBar:AppBar(title:const Text('Absensi QR Code'),actions:[IconButton(tooltip:'Muat ulang status',onPressed:busy||loading||scanning?null:load,icon:const Icon(Icons.refresh))]),body:SafeArea(child:ListView(padding:const EdgeInsets.all(16),children:[
   PremiumPanel(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.qr_code_scanner_rounded,color:silver,size:35),const SizedBox(height:12),const Text('Absensi terverifikasi',style:TextStyle(color:Colors.white,fontSize:24,fontWeight:FontWeight.w800)),const SizedBox(height:6),Text(blocked?'Cuti / izin disetujui. Scanner siswa terkunci.':access?['checked_in']==true?'Sudah absen masuk. Pilih mode sesuai penugasan.':access?['last_event']=='check_out'?'Sudah absen pulang. Scanner siswa terkunci.':'Absen masuk dahulu untuk membuka scanner siswa.',style:const TextStyle(color:Color(0xffe1e2e5)))])),
   const SizedBox(height:18),
   if(loading||busy)const LinearProgressIndicator(),
   if(error!=null)...[const SizedBox(height:12),Card(child:Padding(padding:const EdgeInsets.all(15),child:Row(children:[const Icon(Icons.error_outline,color:Colors.red),const SizedBox(width:10),Expanded(child:Text(error!,style:const TextStyle(color:dark)))])))],
   if(success!=null)...[const SizedBox(height:12),Card(child:Padding(padding:const EdgeInsets.all(16),child:Row(children:[const Icon(Icons.check_circle,color:Color(0xff178757),size:32),const SizedBox(width:10),Expanded(child:Text(success!,style:const TextStyle(fontWeight:FontWeight.w700)))])))],
   if(access!=null&&!scanning)Card(child:Padding(padding:const EdgeInsets.all(15),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    Row(children:[const Icon(Icons.fingerprint,color:silver,size:25),const SizedBox(width:9),Expanded(child:Text(device!=null&&!localKeyPresent?'Perangkat terdaftar di HP lain':device?['status']=='active'?'Perangkat terdaftar':device?['status']=='pending'?'Menunggu persetujuan petugas':'Daftarkan biometrik perangkat',style:const TextStyle(fontWeight:FontWeight.w700)))]),
    const SizedBox(height:8),Text(biometricRequired?'Wajah/sidik jari aman di HP wajib untuk absensi kerja.':'Pendaftaran perangkat dapat disiapkan sebelum kebijakan biometrik diaktifkan.'),
    if(device!=null&&!localKeyPresent)const Text('Kode dan absensi tidak tersedia di HP ini. Gunakan perangkat yang didaftarkan atau minta petugas mencabut perangkat lama.'),
    if(device?['status']=='pending'&&localKeyPresent)...[
     const SizedBox(height:8),const Text('Tunjukkan kode ini langsung kepada petugas:'),SelectableText(localPairingCode??'—',style:const TextStyle(fontSize:22,fontWeight:FontWeight.w800,letterSpacing:2)),
    ],
    if(device==null)...[const SizedBox(height:10),FilledButton.icon(onPressed:busy||loading?null:enrollDevice,icon:const Icon(Icons.fingerprint),label:const Text('Daftarkan HP'))],
    const SizedBox(height:6),const Text('Tidak ada foto atau data biometrik yang dikirim ke server.',style:TextStyle(fontSize:12,color:secondaryText)),
   ]))),
   if(!loading&&modes.isEmpty&&!scanning)EmptyState(text:access?['qr_enabled']!=true?'Absensi QR belum diaktifkan oleh administrator sekolah.':blocked?'Tidak ada mode absensi yang tersedia selama izin/cuti.':'Tidak ada mode yang tersedia. Hubungi petugas sekolah bila perlu.'),
   if(modes.isNotEmpty&&!scanning)...[
    const SectionHeading(title:'Pilih mode pemindaian',subtitle:'Hanya mode yang diizinkan oleh server ditampilkan.'),
    for(final m in modes)Card(child:ListTile(leading:IconTile(icon:m=='check_in'||m=='check_out'?Icons.fingerprint:Icons.qr_code_scanner),title:Text(qrModes[m]!,style:const TextStyle(fontWeight:FontWeight.w700)),subtitle:Text(m=='check_in'||m=='check_out'?(biometricRequired?'QR + GPS + biometrik perangkat':'QR sekolah + GPS'):m=='in_class'?'Kelas yang ditugaskan':'Kartu siswa · petugas piket'),trailing:const Icon(Icons.chevron_right),onTap:busy||loading?null:()=>begin(m))),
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
