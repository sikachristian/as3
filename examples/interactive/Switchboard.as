// Layout and interaction study after Interactive UI Motion Showcase by robin-islam — https://www.rive.app/marketplace/28467-53824-interactive-ui-motion-showcase-rive-components-collection/ (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/). New vector artwork, controls and AS3 implementation.
import flash.events.MouseEvent;
import flash.events.Event;

import flash.media.Sound;
import flash.media.SoundChannel;
import flash.net.URLRequest;
stop();
var song:Sound=new Sound(new URLRequest("song0"));
var stream:SoundChannel;
var offset:Number=0;
var quiet:Boolean=false,paid:Boolean=false,opened:Boolean=false;
var dragMode:int=0,step:int=1;
var spin:Number=0,amount:Number=5;
var chips:Array=[pill0,pill1,pill2,pill3],files:Array=[doc0,doc1,doc2],nums:Array=[num0,num1,num2,num3,num4];
var dots:Array=[seg0,seg1,seg2,seg3,seg4,seg5,seg6,seg7,seg8,seg9,seg10,seg11,seg12,seg13,seg14,seg15,seg16,seg17,seg18,seg19];
function ended(e:Event):void{stream=null;offset=0;}
function move(e:MouseEvent):void{
 if(dragMode==1)payHandle.x=Math.min(566,Math.max(434,e.stageX));
 if(dragMode==2)spin=Math.min(1,Math.max(0,(e.stageX-730)/184));
}
function up(e:MouseEvent):void{
 if(dragMode==1){paid=payHandle.x<475;payHandle.x=566;}
 dragMode=0;
}
function down(e:MouseEvent):void{
 var x:Number=e.stageX,y:Number=e.stageY;
 if(y<305){
  if(x<332)quiet=!quiet;
  else if(x>668){
   if(stream){offset=stream.position;stream.stop();stream=null;}
   else{stream=song.play(offset);stream.addEventListener(Event.SOUND_COMPLETE,ended);}
  }else if(y>199 && y<260 && x>410 && x<594){
   if(paid)paid=false;else if(x>542)dragMode=1;
  }
 }else if(x<332)step=(step+1)%5;
 else if(x<661)opened=!opened;
 else if(y>502){dragMode=2;move(e);}
 else spin=(spin+.25)%1;
}
function tick(e:Event):void{
 toggleBall.x+=((quiet?196:160)-toggleBall.x)*.23;
 receipt.visible=paid;
 if(stream)offset=stream.position;
 playIcon.visible=!stream;pauseIcon.visible=stream!=null;
 songLine.scaleX=offset/8000;
 amount+=(step*5-amount)*.14;
 for(var j:int=0;j<20;j++)dots[j].alpha=j<Math.round(amount)?1:0.08;
 for(var i:int=0;i<5;i++){
  nums[i].visible=i==step;
  if(i<4)chips[i].alpha+=((quiet?0.15:1)-chips[i].alpha)*.18;
  if(i<3)files[i].y+=((opened?385+i*49:438+i*9)-files[i].y)*(.13+i*.04);
 }
 handle.x=730+spin*184;colorDisc.rotation+=(spin*360-colorDisc.rotation)*.17;
}
addEventListener(MouseEvent.MOUSE_DOWN,down);
addEventListener(MouseEvent.MOUSE_UP,up);
addEventListener(MouseEvent.MOUSE_MOVE,move);
addEventListener(Event.ENTER_FRAME,tick);
