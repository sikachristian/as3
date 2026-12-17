// Layout and interaction study after Interactive Character Rig by aln.omrv — https://rive.app/marketplace/28370-53642-interactive-character-rig-bones-joysticks-and-data-binding/ (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/). New vector artwork, controls and AS3 implementation.
import flash.events.MouseEvent;
import flash.events.Event;

stop();
var hx:Number=0,hy:Number=0,px:Number=0,py:Number=0;
var ex:Number=0,ey:Number=0,gx:Number=0,gy:Number=0;
var active:int=-1;
var follow:Boolean=true;
var timer:int=0,blink:int=0;
var values:Array=[0,1,.5];
var sliders:Array=[slider0,slider1,slider2];
var eyes:Array=[iris0,iris1],whites:Array=[socket0,socket1],arches:Array=[brow0,brow1],spots:Array=[cheek0,cheek1];
function clamp(v:Number):Number{return Math.max(-1,Math.min(1,v));}
function adjust(e:MouseEvent):void{
 var x:Number=e.stageX,y:Number=e.stageY;
 if(active>=2){values[active-2]=Math.max(0,Math.min(1,(x-768)/180));return;}
 if(active>=0){
  var dx:Number=clamp((x-805-active*105)/34);
  var dy:Number=clamp((y-149)/34);
  if(active==0){hx=dx;hy=dy;}else{px=dx;py=dy;}
 }else if(follow && x<736){hx=clamp((x-398)/320);hy=clamp((y-342)/250);px=hx;py=hy;}
}
function press(e:MouseEvent):void{
 var x:Number=e.stageX,y:Number=e.stageY;
 if(x<736){blink=12;return;}
 if(y>99 && y<200){active=x<858?0:1;follow=false;}
 else if(y>252 && y<450){active=2+int((y-252)/68);}
 else if(y>=464 && y<512)follow=!follow;
 else if(y>=524 && y<568){values=[0,1,.5];hx=hy=px=py=0;follow=true;blink=0;}
 adjust(e);
 trace("Pose",active,follow);
}
function move(e:MouseEvent):void{if(!e.buttonDown)active=-1;adjust(e);}
function release(e:MouseEvent):void{active=-1;}
function tick(e:Event):void{
 timer++;
 if(timer%219==0)blink=12;
 if(blink>0)blink--;
 var shut:Number=Math.max(values[0],1-Math.max(6-blink,blink-6)/6);
 var lid:Number=Math.max(.045,(.2+.8*values[1])*(1-shut));
 var breath:Number=2-Math.max(90-timer%180,timer%180-90)/22.5;
 ex+=(hx-ex)*.14;ey+=(hy-ey)*.14;gx+=(px-gx)*.25;gy+=(py-gy)*.25;
 head.x=398+ex*19;head.y=354+ey*13+breath;head.rotation=ex*6;
 var cx:Number=head.x+ex*28,cy:Number=head.y+ey*21;
 for(var i:int=0;i<2;i++){
  var x:Number=cx+112*i-56;
  var y:Number=cy-5+(i-.5)*ex*9;
  whites[i].x=x;whites[i].y=y;whites[i].scaleY=lid;
  eyes[i].x=x+gx*9;eyes[i].y=y+gy*11*lid;eyes[i].scaleY=lid;
  arches[i].x=x;arches[i].y=y-68+(values[2]-.5)*19;arches[i].rotation=(i==0?1:-1)*(values[2]-.5)*55;
  spots[i].x=x+(i==0?-14:14);spots[i].y=y+63;
 }
 smile.x=cx;smile.y=cy+63;smile.scaleY=1.35-values[2];
 leaf0.x=head.x-10;leaf1.x=head.x+10;leaf2.x=head.x+25;
 leaf0.y=leaf1.y=leaf2.y=head.y-131;
 leaf0.rotation+=(-23+ex*24+breath-leaf0.rotation)*.09;
 leaf1.rotation+=(29+ex*16-breath-leaf1.rotation)*.12;
 leaf2.rotation+=(63+ex*22+breath-leaf2.rotation)*.07;
 joy0.x=805+hx*30;joy0.y=149+hy*30;joy1.x=910+px*30;joy1.y=149+py*30;
 tracking.alpha=follow?1:.15;
 for(var j:int=0;j<3;j++)sliders[j].x=768+values[j]*180;
}
addEventListener(MouseEvent.MOUSE_DOWN,press);
addEventListener(MouseEvent.MOUSE_MOVE,move);
addEventListener(MouseEvent.MOUSE_UP,release);
addEventListener(Event.ENTER_FRAME,tick);
