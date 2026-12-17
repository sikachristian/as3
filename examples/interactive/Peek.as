// Layout and interaction study after Animated Login Character by animatedom — https://rive.app/community/files/8696-16648-animated-login-character/ (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/). New vector artwork, controls and AS3 implementation.
import flash.events.MouseEvent;
import flash.events.Event;

import flash.display.MovieClip;
import flash.media.Sound;
import flash.net.URLRequest;
import flash.events.KeyboardEvent;
stop();

var voice:Sound=new Sound(new URLRequest("welcome"));
var hiddenEyes:Boolean=false,showing:Boolean=false,done:Boolean=false,special:Boolean=false;
var elapsed:int=0,nod:int=0;
var hands:Array=[hand0,hand1],eyes:Array=[eye0,eye1];
function refresh():void{
 masked.visible=!showing;revealed.visible=showing;
 greeting.visible=special;success.visible=done && !special;
 actionText.visible=!done;resetText.visible=done;
}
function edit(e:Event):void{
 done=false;hiddenEyes=false;warning.visible=false;
 var match:Boolean=address.text=="info@sikahaus.com";
 if(match && !special){voice.play();nod=55;}
 special=match;
 refresh();
}
function submit():void{
 if(done){address.text="";showing=false;edit(null);return;}
 if(address.length==0){warning.visible=true;return;}
 done=true;hiddenEyes=false;nod=42;refresh();
}
function press(e:MouseEvent):void{
 if(e.stageX<312 || e.stageX>688)return;
 if(e.stageY>=498 && e.stageY<=552){submit();return;}
 hiddenEyes=e.stageY>=425 && e.stageY<=477;
 if(hiddenEyes && e.stageX>600)showing=!showing;
 refresh();
}
function key(e:KeyboardEvent):void{if(e.keyCode==13)submit();}
function tick(e:Event):void{
 elapsed++;if(nod>0)nod--;
 var lift:Number=nod>0?Math.min(nod,55-nod)*.55:0;
 var bob:Number=3-Math.max(75-elapsed%150,elapsed%150-75)/12.5;
 face.y+=(144+bob-lift-face.y)*.18;
 var gaze:Number=done || special?0:Math.min(12,address.length-9);
 face.rotation+=(gaze*.45-face.rotation)*.14;
 for(var i:int=0;i<2;i++){
  var eye:MovieClip=eyes[i];
  eye.x=464+i*72+gaze;eye.y=face.y+(special || done?-4:7)+(i-.5)*gaze*.5;
  eye.scaleY=elapsed%221<7 ? 0.15:1;
  var targetY:Number=hiddenEyes && !showing?face.y+6:257;
  hands[i].y+=(targetY-hands[i].y)*(.18+i*.03);
  hands[i].rotation=(i==0?1:-1)*(hands[i].y-148)*.14;
 }
 grin.y=face.y+25;grin.x=500+gaze;
 grin.scaleY=warning.visible?-.65:(done || special?1.45:.75);
}
warning.visible=false;refresh();
address.addEventListener(Event.CHANGE,edit);
addEventListener(MouseEvent.MOUSE_DOWN,press);
stage.addEventListener(KeyboardEvent.KEY_DOWN,key);
addEventListener(Event.ENTER_FRAME,tick);
