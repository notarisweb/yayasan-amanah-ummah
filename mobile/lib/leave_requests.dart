import 'package:flutter/material.dart';
import 'api.dart';
import 'design.dart';

const leaveKinds={'izin':'Izin','sakit':'Sakit','cuti':'Cuti'};
const leaveStatuses={'pending':'Menunggu tinjauan','approved':'Disetujui','rejected':'Ditolak'};
String leaveDate(DateTime d)=>'${d.year.toString().padLeft(4,'0')}-${d.month.toString().padLeft(2,'0')}-${d.day.toString().padLeft(2,'0')}';

class LeaveRequestsPage extends StatefulWidget {
  final AmanahApi api;
  final Map<String,dynamic> home;
  const LeaveRequestsPage({super.key,required this.api,required this.home});
  @override State<LeaveRequestsPage> createState()=>_LeaveRequestsPageState();
}
class _LeaveRequestsPageState extends State<LeaveRequestsPage> {
  final note=TextEditingController();
  List<Map<String,dynamic>> requests=[];
  bool loading=true,busy=false;
  String? error,success,studentId;
  String kind='izin';
  late DateTime start,end,today;
  bool get parent=>widget.home['member']['role']=='parent';
  List<Map<String,dynamic>> get children=>rows(widget.home['children']);
  @override void initState(){
    super.initState();
    final serverDate=DateTime.tryParse(widget.home['date']?.toString()??'');
    final wibNow=DateTime.now().toUtc().add(const Duration(hours:7));
    today=serverDate??DateTime(wibNow.year,wibNow.month,wibNow.day);
    start=today;end=today;
    if(parent&&children.isNotEmpty) studentId=children.first['id'].toString();
    load();
  }
  @override void dispose(){note.dispose();super.dispose();}
  Future<void> load()async{
    if(mounted)setState((){loading=true;error=null;});
    try{
      final d=await widget.api.request('/api/mobile/leave-requests');
      if(mounted)setState(()=>requests=rows(d['requests']));
    }catch(e){if(mounted)setState(()=>error=e is ApiError?e.message:'Tidak dapat memuat permohonan.');}
    finally{if(mounted)setState(()=>loading=false);}
  }
  Future<void> pick(bool beginning)async{
    final date=await showDatePicker(context:context,initialDate:beginning?start:end,firstDate:beginning?today:start,lastDate:beginning?today.add(const Duration(days:90)):start.add(const Duration(days:30)));
    if(date!=null&&mounted)setState((){if(beginning){start=date;if(end.isBefore(start)||end.difference(start).inDays>30)end=start;}else{end=date;}});
  }
  Future<void> submit()async{
    if(busy||parent&&studentId==null)return;
    final confirmed=await showDialog<bool>(context:context,builder:(c)=>AlertDialog(title:const Text('Kirim permohonan?'),content:Text('${leaveKinds[kind]} · ${leaveDate(start)} sampai ${leaveDate(end)}. Administrator unit akan meninjau permohonan ini.'),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:const Text('Batal')),FilledButton(onPressed:()=>Navigator.pop(c,true),child:const Text('Kirim'))]));
    if(confirmed!=true||!mounted)return;
    setState((){busy=true;error=null;success=null;});
    try{
      await widget.api.request('/api/mobile/leave-requests',body:{'student_id':parent?studentId:null,'kind':kind,'starts_on':leaveDate(start),'ends_on':leaveDate(end),'note':note.text.trim()});
      if(mounted){note.clear();setState(()=>success='Permohonan berhasil dikirim. Tunggu tinjauan administrator.');await load();}
    }catch(e){if(mounted)setState(()=>error=e is ApiError?e.message:'Permohonan belum tersimpan. Coba lagi.');}
    finally{if(mounted)setState(()=>busy=false);}
  }
  Widget dateButton(String label,DateTime date,bool beginning)=>Expanded(child:OutlinedButton(onPressed:busy?null:()=>pick(beginning),style:OutlinedButton.styleFrom(padding:const EdgeInsets.symmetric(vertical:10,horizontal:4)),child:Column(children:[const Icon(Icons.calendar_today_outlined,size:16),const SizedBox(height:4),Text(label),Text(leaveDate(date),textAlign:TextAlign.center,style:const TextStyle(fontSize:12,fontWeight:FontWeight.bold))])));
  @override Widget build(BuildContext context)=>Scaffold(
    appBar:AppBar(title:Text(parent?'Izin siswa':'Izin & cuti')),
    body:RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      if(loading||busy)const LinearProgressIndicator(),
      if(error!=null)Padding(padding:const EdgeInsets.all(8),child:Text(error!,style:TextStyle(color:Theme.of(context).colorScheme.error))),
      if(success!=null)Card(child:Padding(padding:const EdgeInsets.all(14),child:Text(success!))),
      const PremiumPanel(child:Row(children:[Icon(Icons.assignment_outlined,color:silver,size:34),SizedBox(width:12),Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text('Perizinan online',style:TextStyle(color:Colors.white,fontSize:22,fontWeight:FontWeight.w800)),SizedBox(height:5),Text('Kirim permohonan kepada administrator.',style:TextStyle(color:Color(0xffe1e2e5),fontSize:12))]))])),
      const SizedBox(height:20),
      const SectionHeading(title:'Ajukan permohonan'),
      const SizedBox(height:10),
      if(parent&&children.isEmpty)const Card(child:Padding(padding:EdgeInsets.all(16),child:Text('Hubungi administrator untuk menghubungkan data anak.'))),
      if(!parent||children.isNotEmpty)Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        if(parent)...[
          DropdownButtonFormField<String>(initialValue:studentId,decoration:const InputDecoration(labelText:'Pilih anak'),items:children.map((c)=>DropdownMenuItem(value:c['id'].toString(),child:Text(c['name'].toString(),overflow:TextOverflow.ellipsis))).toList(),onChanged:busy?null:(v)=>setState(()=>studentId=v),isExpanded:true),
          const SizedBox(height:12),
        ],
        DropdownButtonFormField<String>(initialValue:kind,decoration:const InputDecoration(labelText:'Jenis permohonan'),items:leaveKinds.entries.where((e)=>!parent||e.key!='cuti').map((e)=>DropdownMenuItem(value:e.key,child:Text(e.value))).toList(),onChanged:busy?null:(v){if(v!=null)setState(()=>kind=v);}),
        const SizedBox(height:12),
        Row(children:[dateButton('Mulai',start,true),const SizedBox(width:8),dateButton('Selesai',end,false)]),
        const SizedBox(height:12),
        TextField(controller:note,maxLength:300,maxLines:3,enabled:!busy,decoration:const InputDecoration(labelText:'Catatan (opsional)',hintText:'Informasi singkat; jangan masukkan data medis rinci.')),
        const SizedBox(height:8),
        FilledButton.icon(onPressed:busy?null:submit,icon:const Icon(Icons.send_outlined),label:const Text('Kirim permohonan')),
        const SizedBox(height:8),const Text('Keputusan ditinjau administrator. Izin tidak otomatis mengubah absensi.'),
      ]))),
      const SizedBox(height:14),Text('Riwayat permohonan',style:Theme.of(context).textTheme.titleLarge),
      const SizedBox(height:10),
      if(!loading&&requests.isEmpty)const Card(child:Padding(padding:EdgeInsets.all(16),child:Text('Belum ada permohonan.'))),
      for(final r in requests)Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[Expanded(child:Text('${leaveKinds[r['kind']]??'Izin'} · ${r['subject_name']??''}',style:const TextStyle(fontWeight:FontWeight.bold))),Chip(label:Text(leaveStatuses[r['status']]??'Status tidak tersedia'),visualDensity:VisualDensity.compact)]),
        Text('${r['starts_on']} – ${r['ends_on']}'),Text(r['school_name']?.toString()??''),
        if((r['note']?.toString()??'').isNotEmpty)Padding(padding:const EdgeInsets.only(top:8),child:Text(r['note'].toString())),
        if((r['review_note']?.toString()??'').isNotEmpty)Padding(padding:const EdgeInsets.only(top:8),child:Text('Catatan admin: ${r['review_note']}')),
      ]))),
    ])),
  );
}
