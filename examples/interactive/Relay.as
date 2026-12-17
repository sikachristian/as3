// Layout and interaction study after Audio Player by RiottersDesign — https://rive.app/community/files/28160-53178-audio-player/ (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/). New vector artwork, controls and AS3 implementation.
import flash.events.MouseEvent;
import flash.events.Event;

import flash.media.Sound;
import flash.media.SoundChannel;
import flash.media.SoundTransform;
import flash.net.URLRequest;
stop();
var tunes:Array=[new Sound(new URLRequest("song0")),new Sound(new URLRequest("song1")),new Sound(new URLRequest("song2"))];
var strips:Array=[track0,track1,track2];
var track:int=0,dragMode:int=0;
var channel:SoundChannel;
var pos:Number=0,volume:Number=.7,origin:Number=0;
var resume:Boolean=false;
function pause():void{
 if(channel){pos=channel.position;channel.stop();channel=null;}
}
function end(e:Event):void{channel=null;pos=0;}
function start():void{
 pause();
 channel=tunes[track].play(pos,0,new SoundTransform(volume));
 channel.addEventListener(Event.SOUND_COMPLETE,end);
}
function adjust(e:MouseEvent):void{
 if(dragMode==1)pos=Math.min(7999,Math.max(0,(e.stageX-140)*8000/720));
 if(dragMode==2){
  volume=Math.max(0,Math.min(1,origin+(e.stageX-e.stageY)/220));
  if(channel)channel.soundTransform=new SoundTransform(volume);
 }
}
function release(e:MouseEvent):void{
 if(dragMode==1 && resume)start();
 dragMode=0;
}
function press(e:MouseEvent):void{
 var x:Number=e.stageX,y:Number=e.stageY;
 if(x>430 && x<570 && y>333 && y<469){dragMode=2;origin=volume-(x-y)/220;}
 else if(x>=120 && x<=880 && y>=154 && y<=356){dragMode=1;resume=channel!=null;pause();adjust(e);}
 else if(y>=379 && y<=433 && x>130 && x<395){
  var btn:int=int((x-128)/54);
  if(btn==1){if(!channel)start();}
  else {
   pause();
   if(btn!=2)pos=0;
   if(btn==0 || btn==4){track=(track+(btn==0?2:1))%3;start();}
  }
 }
}
function tick(e:Event):void{
 if(channel)pos=channel.position;
 needle.x=140+pos*.09;dial.rotation=volume*270-135;
 for(var i:int=0;i<3;i++)strips[i].visible=i==track;
 playLamp.visible=channel!=null;
 level0.scaleX=channel?volume*(1-pos%250/300):0;
 level1.scaleX=channel?volume*(1-pos%500/550):0;
}
addEventListener(Event.ENTER_FRAME,tick);
addEventListener(MouseEvent.MOUSE_DOWN,press);
addEventListener(MouseEvent.MOUSE_MOVE,adjust);
addEventListener(MouseEvent.MOUSE_UP,release);
