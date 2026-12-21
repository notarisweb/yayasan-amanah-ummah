import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

const ink = Color(0xff292a2e);
const actionOrange = Color(0xffedab55);
const accent = Color(0xff98591b);
const silver = Color(0xffdadadd);
const paper = Color(0xfff1f2f4);
const dark = Color(0xff202124);
const secondaryText = Color(0xff62656a);
const line = Color(0xffe1e2e5);

ThemeData amanahTheme() {
  final colors = ColorScheme.fromSeed(
    seedColor: accent,
    primary: actionOrange,
    onPrimary: dark,
    secondary: accent,
    onSecondary: Colors.white,
    surface: Colors.white,
    onSurface: dark,
    error: const Color(0xffb42335),
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: colors,
    scaffoldBackgroundColor: paper,
    fontFamily: 'Roboto',
    textTheme: const TextTheme(
      displaySmall: TextStyle(fontWeight: FontWeight.w800, letterSpacing: -1.4),
      headlineLarge: TextStyle(fontWeight: FontWeight.w800, letterSpacing: -1.1),
      headlineMedium: TextStyle(fontWeight: FontWeight.w800, letterSpacing: -.8),
      headlineSmall: TextStyle(fontWeight: FontWeight.w800, letterSpacing: -.6),
      titleLarge: TextStyle(fontWeight: FontWeight.w800, letterSpacing: -.4),
      titleMedium: TextStyle(fontWeight: FontWeight.w700),
      bodyMedium: TextStyle(height: 1.35),
      labelLarge: TextStyle(fontWeight: FontWeight.w700),
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: paper,
      foregroundColor: dark,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(color: dark, fontSize: 20, fontWeight: FontWeight.w800, letterSpacing: -.5),
      systemOverlayStyle: SystemUiOverlayStyle.dark,
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 12),
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22), side: const BorderSide(color: line)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: const Color(0xfff8f8fa),
      contentPadding: const EdgeInsets.symmetric(vertical: 17, horizontal: 16),
      labelStyle: const TextStyle(color: secondaryText),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(17), borderSide: const BorderSide(color: line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(17), borderSide: const BorderSide(color: line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(17), borderSide: const BorderSide(color: accent, width: 1.5)),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(
      backgroundColor: actionOrange,foregroundColor: dark,
      minimumSize: const Size(44, 52),padding: const EdgeInsets.symmetric(horizontal: 20,vertical: 13),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(17)),
      textStyle: const TextStyle(fontWeight: FontWeight.w800,fontSize: 14),
    )),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(
      foregroundColor: ink,side: const BorderSide(color: line),
      minimumSize: const Size(44, 46),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
    )),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: accent)),
    navigationBarTheme: const NavigationBarThemeData(
      backgroundColor: Colors.white,indicatorColor: Color(0xffffe7c4),
      height: 72, elevation: 0,
      labelTextStyle: WidgetStatePropertyAll(TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
    ),
    dividerTheme: const DividerThemeData(color: line, thickness: 1),
    chipTheme: ChipThemeData(
      backgroundColor: const Color(0xffeff0f2),
      selectedColor: const Color(0xffffe3ba),
      side: const BorderSide(color: line),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
  );
}

class BrandMark extends StatelessWidget {
  final double size;
  const BrandMark({super.key,this.size=44});
  @override Widget build(BuildContext context)=>Container(
    width:size,height:size,
    decoration: BoxDecoration(
      gradient:const LinearGradient(colors:[Color(0xffffe0a8),Color(0xfff7bd71),Color(0xffdb9138)],begin:Alignment.topLeft,end:Alignment.bottomRight),
      borderRadius:BorderRadius.circular(size*.29),
    ),
    child:Icon(Icons.school_outlined,size:size*.59,color:dark),
  );
}

/// Original, abstract linework: visually rich without imitating a named bank.
class OrbitPainter extends CustomPainter {
  const OrbitPainter();
  @override void paint(Canvas canvas,Size size){
    final c=Offset(size.width*.94,size.height*.14);
    final p=Paint()..style=PaintingStyle.stroke..strokeWidth=1;
    for(var i=0;i<7;i++){
      p.color=Color.fromRGBO(255,195,115,i.isEven ? 0.17 : 0.08);
      canvas.drawCircle(c,size.shortestSide*.34+i*18,p);
    }
    final glow=Paint()..shader=const RadialGradient(colors:[Color(0x50ecad55),Color(0x00ecad55)]).createShader(Rect.fromCircle(center:c,radius:size.shortestSide*.70));
    canvas.drawCircle(c,size.shortestSide*.70,glow);
    final highlightLine=Paint()..color=const Color(0x60ffd08b)..strokeWidth=1.4..style=PaintingStyle.stroke;
    canvas.drawArc(Rect.fromCircle(center:c,radius:size.shortestSide*.52),1.18,1.72,false,highlightLine);
  }
  @override bool shouldRepaint(covariant CustomPainter oldDelegate)=>false;
}

class PremiumPanel extends StatelessWidget {
 final Widget child;
 final EdgeInsetsGeometry padding;
 final double radius;
 const PremiumPanel({super.key,required this.child,this.padding=const EdgeInsets.all(20),this.radius=26});
 @override Widget build(BuildContext context)=>Container(
   clipBehavior:Clip.antiAlias,
   decoration:BoxDecoration(borderRadius:BorderRadius.circular(radius),
     gradient:const LinearGradient(colors:[Color(0xff191a1d),Color(0xff303135),Color(0xff494a4f)],begin:Alignment.topLeft,end:Alignment.bottomRight),
     boxShadow:const [BoxShadow(color:Color(0x25212124),blurRadius:22,offset:Offset(0,10))]),
   child:Stack(children:[
     const Positioned.fill(child:IgnorePointer(child:CustomPaint(painter:OrbitPainter()))),
     Padding(padding:padding,child:child),
   ]),
 );
}
class SectionHeading extends StatelessWidget {
 final String title;
 final String? subtitle;
 final String? action;
 final VoidCallback? onAction;
 const SectionHeading({super.key,required this.title,this.subtitle,this.action,this.onAction});
 @override Widget build(BuildContext context)=>Padding(
   padding:const EdgeInsets.only(bottom:12),
   child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
     Row(children:[Expanded(child:Text(title,style:Theme.of(context).textTheme.titleLarge)),if(action!=null&&onAction!=null)TextButton(onPressed:onAction,child:Text(action!))]),
     if(subtitle!=null)Text(subtitle!,style:const TextStyle(color:secondaryText,fontSize:13)),
   ]),
 );
}
class IconTile extends StatelessWidget{
 final IconData icon;
 final Color tint;
 final Color background;
 final double size;
 const IconTile({super.key,required this.icon,this.tint=ink,this.background=const Color(0xffeceef0),this.size=46});
 @override Widget build(BuildContext context)=>Container(width:size,height:size,decoration:BoxDecoration(color:background,borderRadius:BorderRadius.circular(size*.32)),child:Icon(icon,color:tint,size:size*.49));
}
class StatusTag extends StatelessWidget{
 final String text;
 final bool positive;
 final bool caution;
 const StatusTag({super.key,required this.text,this.positive=false,this.caution=false});
 @override Widget build(BuildContext context){
   final color=positive?const Color(0xff076b54):caution?const Color(0xff93611a):secondaryText;
   final bg=positive?const Color(0xffe0f7ed):caution?const Color(0xfffff0d5):const Color(0xffeeeeF3);
   return Container(padding:const EdgeInsets.symmetric(horizontal:10,vertical:6),decoration:BoxDecoration(color:bg,borderRadius:BorderRadius.circular(20)),
     child:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:6,height:6,decoration:BoxDecoration(color:color,shape:BoxShape.circle)),const SizedBox(width:6),Flexible(child:Text(text,style:TextStyle(color:color,fontWeight:FontWeight.w700,fontSize:11)))])
   );
 }
}
class EmptyState extends StatelessWidget {
 final String text;
 final IconData icon;
 const EmptyState({super.key,required this.text,this.icon=Icons.info_outline});
 @override Widget build(BuildContext context)=>Card(child:Padding(padding:const EdgeInsets.all(16),child:Row(children:[IconTile(icon:icon),const SizedBox(width:12),Expanded(child:Text(text,style:const TextStyle(color:secondaryText)))])));
}
