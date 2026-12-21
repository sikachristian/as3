// Petal Post, frame 1. Every picture, sound and class travels in the document.
import flash.display.MovieClip;
import flash.events.Event;
import flash.events.KeyboardEvent;
import flash.events.MouseEvent;
import flash.media.Sound;
import flash.media.SoundChannel;
import flash.net.URLRequest;
import flash.utils.getTimer;

stop();
if(game)return;
game=new Garden();
var hud:Ink=new Ink(dial.graphics),paint:Ink=new Ink(sheet.graphics),dust:Ink=new Ink(sparkles.graphics);
var mode:String="title",code:* ="",codeHint:String="";
var keys:Array=[],sprites:* ={},active:Array=[],used:* ={},soundBank:* ={};
var music:SoundChannel,track:int=-1,muted:Boolean=false,seenEnding:Boolean=false;
var mx:Number=240,my:Number=130,steer:Boolean=false,lastDown:int=-1000;
var holding:Boolean=false,pressY:Number=0,liftY:Number=0;
var tick:int=0,age:int=0,held:Boolean=false,leap:Boolean=false;
var flag:String="";
var dedication:String="Christian LOVES Sarah";
var palette:Array=[0xff6186,0xffec7d,0x8fffe6,0xb896ff,0xffb0cd];
var rolls:Array=["PETAL POST","A letter for the princess","","Starring","Briar the courier","Princess Poppy","",
    "For Sarah","My favorite adventure","is the one we share.","","With all my love","Christian","","",
    "Made in flashERAS","ActionScript 3","","Twenty five gardens","One delivery",""];
var layers:Array=[heavens,horizon,briar,poppy,ensemble];
for each(var frozen:MovieClip in layers)frozen.stop();
for(var slot:int=0;slot<ensemble.numChildren;slot++){
    var part:MovieClip=ensemble.getChildAt(slot) as MovieClip;
    part.stop();part.visible=false;
    sprites[part.name]=part;
}
ensemble.alpha=1;
var ids:Array=["jump","coin","pop","ouch","spring","bloom","letter","stamp","goal","boom",
    "song0","song1","song2","song3","song4","song5"];
for each(var id:String in ids)soundBank[id]=new Sound(new URLRequest(id));

function chime(key:String):void {
    if(!muted)soundBank[key].play();
}
function tune(song:int):void {
    if(song==track && music)return;
    if(music){music.stop();music=null;}
    track=song;
    if(!muted && song>=0)music=soundBank["song"+song].play(0,999);
}
function silence():void {
    muted=!muted;
    var n:int=track;
    if(music){music.stop();music=null;}
    if(!muted){tune(n);chime("coin");}
    flag="";
}
function frame(mc:MovieClip,n:int):void {
    if(mc.currentFrame!=n)mc.gotoAndStop(n);
}
function clearCast():void {
    for each(var piece:MovieClip in active)piece.visible=false;
    active=[];used={};
}
function put(id:String,x:Number,y:Number,f:int=1,zoom:Number=1):MovieClip {
    var i:int=used[id]?used[id]:0;
    var mc:MovieClip=sprites[id+i];
    if(!mc)return null;
    used[id]=i+1;
    frame(mc,f);
    mc.visible=true;mc.x=Math.round(x);mc.y=Math.round(y);
    mc.alpha=1;mc.scaleX=mc.scaleY=zoom;active.push(mc);
    return mc;
}
function pose(actor:MovieClip,x:Number,y:Number,s:Number,dir:int,f:int):void {
    actor.visible=true;
    actor.scaleX=s*2*dir;actor.scaleY=s*2;
    actor.x=Math.round(x-dir*18*s)*2;actor.y=Math.round(y-48*s)*2;
    frame(actor,f);
}
function announce(text:String):void {
    if(readout.text!=text)readout.text=text;
}
function change(next:String):void {
    mode=next;age=0;flag="";
    leap=held=steer=holding=false;lastDown=-1000;keys=[];
    hud.clear();paint.clear();dust.clear();
    var title:Boolean=mode=="title";
    briar.visible=title||mode=="play"||mode=="finale"||mode=="pause"||mode=="letter"||mode=="clear";
    poppy.visible=title||next=="finale";
    west.visible=east.visible=mast.visible=choices.visible=mail.visible=title;
    if(title||next=="finale"){
        liftY=ensemble.y=sparkles.y=horizon.y=0;
        briar.alpha=1;
    }
    if(title){
        clearCast();tune(-1);game.resting=false;
        frame(heavens,1);frame(horizon,1);horizon.x=0;
        announce("Petal Post. Play, Route map or How to.");
    }else if(next=="play"){
        tune(game.world);
        frame(heavens,game.world+1);frame(horizon,game.world+1);
        announce(Routes.names[game.level]);
    }else if(next=="finale"){
        clearCast();tune(5);frame(heavens,5);frame(horizon,5);horizon.x=-240;
        announce("Fireworks for Sarah");
    }else{
        if(next=="pause"||next=="map"||next=="code"||next=="help")tune(-1);
        announce(next=="letter"||next=="note"?dedication:next);
    }
}
function launch(n:int):void {
    game.begin(n);
    change("play");chime("stamp");
}
function back():void {
    if(mode=="pause"||mode=="letter"){game.resting=false;change("play");}
    else if(mode=="code")change("map");
    else if(mode=="clear")launch(game.level+1);
    else if(mode=="play")change("pause");
    else if(mode!="finale")change("title");
}
function inside(x:int,y:int,w:int,h:int):Boolean {
    return mx>=x&&my>=y&&mx<x+w&&my<y+h;
}
function digit(d:int):void {
    code+=String(d);codeHint="";
    if(code.length==4){
        var n:int=Routes.stamps.indexOf(code);
        if(n<0){code="";codeHint="Try a different stamp";chime("ouch");}
        else{game.highest=Math.max(game.highest,n);launch(n);}
    }
}
function point(e:MouseEvent):void {mx=e.stageX/2;my=e.stageY/2;}
function down(e:MouseEvent):void {
    point(e);
    if((mode=="play"||mode=="title")&&inside(411,3,34,28)){silence();return;}
    if(mode=="play"){
        if(inside(445,3,34,28)){change("pause");return;}
        var now:int=getTimer();
        holding=true;pressY=my;
        if(now-lastDown<=335){
            game.sprint=132;held=true;lastDown=-1000;
            game.burst(game.x,game.y-8,Ink.gold);
        }else {leap=true;lastDown=now;}
        steer=true;
    }else if(mode=="title"){
        if(inside(167,140,146,36))launch(game.highest);
        else if(inside(160,181,79,25))change("map");
        else if(inside(241,181,79,25))change("help");
        else if(inside(218,108,44,32)){change("note");chime("letter");}
        else if(seenEnding&&inside(168,211,144,24))change("finale");
    }else if(mode=="map"){
        for(var i:int=0;i<25;i++){
            if(i<=game.highest&&inside(224+i%5*36,64+int(i/5)*27,31,22)){launch(i);return;}
        }
        if(inside(90,210,100,25))change("title");
        else if(inside(205,210,185,25)){code=codeHint="";change("code");}
    }else if(mode=="code"){
        if(inside(142,100,196,73)){
            var col:int=int((mx-142)/40),row:int=int((my-100)/39);
            if((mx-142)%40<36 && (my-100)%39<33)digit((row*5+col+1)%10);
        }
        if(inside(142,203,90,23))change("map");
        else if(inside(248,203,90,23))code="";
    }else if(mode=="pause"){
        if(inside(159,115,162,24))back();
        else if(inside(159,145,162,24)){game.retry();back();}
        else if(inside(159,175,162,24))change("map");
        else if(inside(159,205,162,24))change("title");
    }else if(mode=="clear"){
        if(inside(145,166,190,26))back();
        else if(inside(164,199,152,24))change("map");
    }else if(mode=="thanks"){
        if(inside(113,187,121,27))change("finale");
        else if(inside(246,187,121,27))change("title");
    }else if(mode!="finale" && age>10)back();
}
function motion(e:MouseEvent):void {
    if(mode=="play"&&e.stageY<60){steer=false;return;}
    point(e);
    if(mode=="play" && my>30)steer=true;
}
function up(e:MouseEvent):void {held=holding=false;}
function leave(e:MouseEvent):void {held=steer=holding=false;}
function keyDown(e:KeyboardEvent):void {
    var k:int=e.keyCode;
    if(k==32||k>=37&&k<=40)e.preventDefault();
    if(keys[k])return;
    keys[k]=true;
    if(k==77){silence();return;}
    if(mode=="code"){
        if(k>=48&&k<=57)digit(k-48);
        else if(k>=96&&k<=105)digit(k-96);
        else if(k==8)code="";
        else if(k==27)change("map");
        return;
    }
    if(k==27||k==80){if(mode=="play"||mode=="pause"||k==27)back();return;}
    if(mode=="play"){
        if(k==37||k==39||k==65||k==68)steer=false;
        if(k==32||k==38||k==87)leap=true;
    }else if(mode=="title"&&k==72)change("help");
    else if(mode=="title"&&k==82)change("map");
    else if(k==13||k==32){
        if(mode=="title")launch(game.highest);
        else if(mode=="map")launch(game.highest);
        else if(mode!="finale")back();
    }
}
function keyUp(e:KeyboardEvent):void {keys[e.keyCode]=false;}
function weather():void {
    for(var i:int=0;i<23;i++){
        var u:int=(505+i*131-int(tick*(.14+.08*(i%4))))%505;
        if(u<0)u+=505;
        var v:int=6+int(i*71+tick*(.14+.06*(i%5)))%257;
        u+=int(Garden.wave((tick+21*i)/45)*7);
        if(i%4==0)dust.spark(u,v,Ink.cream,1);
        else {
            dust.rect(u,v,3,1,0xff7196);
            dust.rect(u+(i%2),v-1,2,1,0xffd6cb);
        }
    }
}
function switches(paused:Boolean):void {
    hud.panel(415,6,27,21,Ink.ink,Ink.cream);
    hud.rect(421,15,4,4,Ink.cream);
    for(var i:int=0;i<4;i++)hud.rect(425+i,15-i,1,4+i*2,Ink.cream);
    if(muted)hud.words("X",434,13,Ink.rose);
    else {hud.rect(431,14,1,6,Ink.mint);hud.rect(434,12,1,10,Ink.mint);}
    if(paused){
        hud.panel(446,6,27,21,Ink.ink,Ink.cream);
        hud.rect(455,12,3,9,Ink.cream);hud.rect(461,12,3,9,Ink.cream);
    }
}
function home():void {
    pose(briar,102,227,2,1,tick%190<8?2:1);
    pose(poppy,382,227,2,-1,(tick+91)%211<8?2:1);
    var lift:int=int(2*Garden.wave(tick*.06));
    mail.y=226+lift*2;
    dust.heart(207,123+lift,Ink.rose);dust.heart(263,123-lift,Ink.rose);
    hud.clear();switches(false);
    var y:int=inside(160,181,79,25)||inside(241,181,79,25)?192:157;
    var right:Boolean=y==192&&mx>=240;
    var x:int=y==157?187:right?231:150;
    hud.words(">",x+lift,y-3,Ink.gold);
    if(game.highest>0){
        hud.rect(180,148,120,18,0xdb3156);
        hud.words("CONTINUE",240,150,Ink.cream,2);
    }
    if(seenEnding)hud.action(168,211,144,22,"Replay ending");
}
function landscape():void {
    clearCast();
    var cam:int=Math.round(game.camera);
    // Pan up for elevated mail routes. Keep the HUD fixed to the glass.
    var eye:Number=Math.max(0,Math.min(94,100-game.y));
    liftY+=.24*(eye-liftY);
    var shift:int=Math.round(liftY);
    ensemble.y=sparkles.y=2*shift;
    horizon.x=-Math.round(cam*.104)*2;
    horizon.y=Math.round(liftY*.12)*2;
    for each(var a:* in game.islands) {
        if(a.x+a.w<cam||a.x>cam+480||a.y>280)continue;
        var n:int=game.world*6+int(a.w/32)-1;
        var u:int=Math.round(a.x)-cam;
        var v:int=Math.round(a.y);
        if(a.k=="c"&&a.fall>0)u+=(game.age%4)<2?-1:1;
        put("land",u,v-24,n);
        if(a.k=="i"){
            dust.rect(u+1,v,a.w-2,5,0x7cedff);
            dust.rect(u+2,v,a.w-4,2,0xe7fffa);
            for(var j:int=6;j<a.w-8;j+=18)dust.rect(u+j,v+3,5,1,0x4380e1);
        }
        if(a.k=="c"){
            for(j=9;j<a.w;j+=12){
                dust.rect(u+j,v,2,5,Ink.ink);dust.rect(u+j-2,v+4,3,4,Ink.ink);
            }
        }
        if(a.k=="m"||a.k=="v"){
            for(j=0;j<4;j++)dust.spark(u+17+j*20,v+25+(game.age+j*7)%17,Ink.mint,1);
        }
    }
    if(game.finish-cam<520){
        put("door",game.finish-cam-30,game.islands[game.islands.length-1].y-79);
        if(game.needsKey&&!game.gateKey)put("key",game.finish-cam-12,game.islands[game.islands.length-1].y-45);
    }
    if(Garden.abs(game.stampX-cam-240)<270)put("stamp",game.stampX-cam-16,game.stampY-47,game.stamped?2:1);
    for each(var item:* in game.items){
        if(item.gone || item.x<cam-25 || item.x>cam+505)continue;
        u=Math.round(item.x)-cam;v=Math.round(item.y);
        if(item.k=="letter"){
            if(Garden.abs(game.x-item.x)>98||game.y-item.y>70){
                dust.spark(u-7,v+2,Ink.rose,3);
                dust.spark(u+5,v+5,Ink.cream,2);
                dust.spark(u,v-4,0xff6194,2+int(tick/12)%2);
                continue;
            }
        }
        if(item.k=="spring"||item.k=="spike")v-=11;
        else if(item.k!="box"&&item.k!="used"&&item.k!="brick")v+=int(Garden.wave(u*.01+tick*.11)*2);
        put(item.k,u-12,v-12);
    }
    for each(var b:* in game.bugs){
        if(b.dead||b.x<cam-30||b.x>cam+510)continue;
        if(b.shell)put("shell",b.x-cam-12,b.y-22);
        else {
            var mob:MovieClip=put("bandit",b.x-cam-14,b.y-25,b.k*2+1+(int(tick/10)%2));
            if(mob&&b.dx>0){mob.x+=28;mob.scaleX=-1;}
            if(b.k==4&&b.t%132>49&&b.t%132<75)dust.words("!",b.x-cam,b.y-36,Ink.rose);
        }
    }
    var boss:* =game.boss;
    if(boss&&boss.hp>0){
        var guard:MovieClip=put("guard",boss.x-cam-30,boss.y-53,game.world*2+1+int(tick/10)%2);
        if(boss.hit>0 && tick%8<4)guard.alpha=.45;
        if(boss.awake && boss.t%(game.world==4?114:142)>=23 && boss.t%(game.world==4?114:142)<46)
            dust.words("!",boss.x-cam,boss.y-65,Ink.gold,2);
    }
    for each(var s:* in game.shots){
        u=s.x-cam;v=s.y;
        dust.rect(u-4,v-4,9,9,Ink.ink);
        dust.rect(u-3,v-3,7,7,s.good?0xff922a:Ink.rose);dust.spark(u,v,Ink.cream,2);
    }
    for each(s in game.fx)dust.rect(s.x-cam,s.y,2,2,s.c);
    u=game.x-cam;v=game.y;
    var step:int=!game.ground?5:Garden.abs(game.dx)>.15?3+(int(tick/7)%2):tick%135<6?2:1;
    pose(briar,u,v+shift,1,game.face,step);
    if(game.diving){briar.scaleY=1.7;briar.y+=14;}
    briar.alpha=game.hurt>60 && tick%6<3 ? .48 : 1;
    if(game.starTime>0||game.sprint>0) {
        for(j=0;j<6;j++)dust.spark(u-17+(j*17+tick)%34,v-4-(j*11+tick)%34,game.starTime>0?Ink.gold:Ink.cream,1);
    }
    if(game.powers==2&&!game.ground){
        for(j=0;j<3;j++)dust.rect(u-game.face*(19+j*2),v-14-j*3,6+j*2,2,Ink.mint);
    }
    if(game.starTime>0||game.powers>0)put("badge",100,30-shift,game.starTime>0?4:game.powers);
}
function dashboard():void {
    var guard:* =game.boss;
    var duel:Boolean=guard&&guard.hp>0&&guard.awake;
    var text:String=duel?Routes.guards[game.world]:Routes.names[game.level];
    var token:String=(game.world+1)+"-"+(game.level%5+1);
    var msg:String=game.ttl>0?game.notice:game.sprint>0?"Running":"";
    if(game.level==0&&game.x<188&&game.ttl==0)msg="Point right to walk / click to jump";
    if(game.lost>0)msg="Try again";
    var signature:String=text+"/"+game.lives+"/"+game.coins+"/"+msg+"/"+game.powers+
        "/"+game.gateKey+"/"+game.secret+"/"+muted+"/"+(duel?guard.hp:0)+"/"+int(game.starTime/60);
    if(signature!=flag){
        flag=signature;hud.clear();switches(true);
        announce(token+" "+text+" / "+game.lives+" hearts / "+game.coins+" coins / "+msg);
        hud.panel(6,6,91,21,Ink.ink,Ink.cream);
        for(var i:int=0;i<4;i++)hud.heart(12+12*i,12,i<game.lives?Ink.rose:Ink.berry);
        hud.spark(66,16,Ink.gold,3);
        hud.words((game.coins<10?"0":"")+game.coins,82,13,Ink.gold);
        hud.panel(156,6,168,21,Ink.ink,Ink.cream);
        hud.words(token,177,13,Ink.gold);hud.words(text,255,13);
        if(duel){
            hud.panel(191,29,98,13,Ink.ink,Ink.cream);
            hud.rect(196,33,int(88*guard.hp/guard.max),5,Ink.rose);
        }
        if(game.starTime||game.powers){
            hud.panel(6,31,91,18,Ink.ink,Ink.mint);
            hud.words(game.starTime?"Star "+int(game.starTime/60+1):game.powers==1?"Ember":game.powers==2?"Wings":"Rose",51,37,Ink.mint);
        }
        if(game.needsKey||game.secret){
            hud.panel(331,6,77,21,Ink.ink,Ink.cream);
            hud.words(game.needsKey?(game.gateKey?"Key found":"Find key"):"* Letter",370,13,Ink.gold);
        }
        if(msg!=""){
            var length:* =msg;
            var width:int=length.length*6+22;
            hud.panel(240-width/2,241,width,21,Ink.ink,Ink.cream);
            hud.words(msg,240,248,Ink.gold);
        }
    }
    var bar:int=28-Math.round(liftY);
    dust.rect(159,bar,162,2,Ink.berry);
    dust.rect(159,bar,Math.min(162,int(162*game.x/game.finish)),2,Ink.mint);
}

function overlay():void {
    var state:String=mode+code+codeHint;
    if(flag==state)return;
    flag=state;paint.clear();paint.cover();
    if(mode=="map"){
        paint.panel(61,21,358,227);
        paint.words("Route map",240,35,Ink.gold,2);
        for(var r:int=0;r<5;r++){
            paint.words(Routes.worlds[r],141,72+27*r,Ink.cream);
            for(var j:int=0;j<5;j++){
                var n:int=r*5+j;
                paint.action(224+j*36,64+r*27,31,22,n<=game.highest?String(n+1):"-",n==game.highest);
                if(game.letters[n])paint.heart(246+j*36,61+r*27,Ink.rose);
            }
        }
        paint.action(90,210,100,25,"Back");
        paint.action(205,210,185,25,"Enter route code",true);
    }else if(mode=="code"){
        paint.panel(99,23,282,221);
        paint.words("Route code",240,40,Ink.gold,2);
        paint.words("Use the four digits on the pause screen",240,65);
        paint.words(code+["----","---","--","-",""][code.length],240,79,Ink.mint,2);
        for(j=0;j<10;j++)paint.action(142+j%5*40,100+int(j/5)*39,36,33,String((j+1)%10),true);
        paint.words(codeHint,240,184,Ink.gold);
        paint.action(142,203,90,23,"Back");paint.action(248,203,90,23,"Clear");
    }else if(mode=="pause"){
        paint.panel(113,29,254,209);
        paint.words("Post break",240,47,Ink.gold,2);
        paint.words(Routes.names[game.level],240,75);
        paint.words("Route code "+Routes.stamps[game.level],240,92,Ink.mint);
        paint.action(159,115,162,24,"Continue",true);
        paint.action(159,145,162,24,"Retry checkpoint");
        paint.action(159,175,162,24,"Route map");
        paint.action(159,205,162,24,"Title");
    }else if(mode=="help"){
        paint.panel(43,16,394,238);
        paint.words("How to play",240,30,Ink.gold,2);
        var tips:Array=[
            "Point left or right of Briar to walk. Point at him to stop.",
            "Click to jump. Double click for a running leap.",
            "Hold to glide with wings. Drag down in the air to dive.",
            "Land on soft enemies. Avoid thorns and red seeds.",
            "Hit gold boxes from below. Try a second jump with wings.",
            "Embers shoot. Roses attract coins. Stars protect you.",
            "Mailboxes save your spot. Find keys to open locked gates.",
            "Follow pink sparkles above the trail for secret letters.",
            "Jump on each guardian or hit it with ember shots.",
            "Arrows to steer / Space to jump / Shift to run / Down to dive",
            "P to pause and see a route code / M toggles music and sounds"
        ];
        for(j=0;j<tips.length;j++)paint.words(tips[j],240,59+j*14,j<3?Ink.mint:Ink.cream);
        paint.action(169,218,142,22,"Back to title",true);
    }else if(mode=="letter"||mode=="note"){
        paint.panel(65,58,350,154,0xffedc4,Ink.rose);
        paint.words(mode=="note"?"For my wife":"Hidden letter "+(game.level+1)+" / 25",240,79,Ink.berry);
        paint.words(dedication,240,104,0xb42b57,2,true);
        paint.words(mode=="note"?"For all the gardens we have yet to find.":Routes.messages[game.level],240,140,Ink.ink);
        paint.heart(235,157,Ink.rose);
        paint.words("Click to close",240,187,Ink.berry);
    }else if(mode=="clear"){
        paint.panel(109,41,262,197);
        paint.words("Delivered!",240,59,Ink.gold,2);
        paint.words(Routes.names[game.level],240,87);
        paint.words(game.coins+" coins    "+game.score+" points",240,104,Ink.mint);
        paint.words(game.secret?"* Secret letter found":"Find the pink sparkles next time",240,121);
        paint.words("Next code "+Routes.stamps[game.level+1],240,143,Ink.gold);
        paint.action(145,166,190,26,"Next / "+Routes.names[game.level+1],true);
        paint.action(164,199,152,24,"Route map");
    }else if(mode=="thanks"){
        paint.panel(70,52,340,177);
        paint.words("For Sarah",240,72,Ink.gold,2);
        paint.words(dedication,240,104,Ink.cream,2,true);
        var count:int=0;
        for(j=0;j<25;j++)if(game.letters[j])count++;
        paint.words("25 deliveries / "+count+" secret letters",240,139,Ink.mint);
        paint.words("Forever yours",240,160);
        paint.action(113,187,121,27,"Watch again",true);
        paint.action(246,187,121,27,"Title");
    }
}
function fireworks():void {
    for(var i:int=0;i<6;i++){
        var cycle:int=age+47*i;
        var life:int=cycle%163;
        var x:int=34+(i*167+int(cycle/163)*211)%414;
        var y:int=26+(i*67+int(cycle/163)*77)%100;
        var color:uint=palette[(i+int(cycle/163))%5];
        if(life<22){
            dust.rect(x,int(214-(214-y)*life/22),2,6,Ink.gold);
        }else if(life<98){
            var t:int=life-22;
            if(t==0&&i%3==0)chime("boom");
            for(var j:int=0;j<36;j++){
                if(t>57&&j%4<t%4)continue;
                var a:Number=j*6.283/36;
                var s:Number=(1.7-(t*.012))*(j%2 ? .61 : 1);
                var u:Number=x+Garden.cosine(a)*t*s;
                var v:Number=y+Garden.wave(a)*t*s+t*t*.009;
                dust.rect(u,v,2,2,color);
                if(t<55){
                    dust.rect(u-3*Garden.cosine(a),v-3*Garden.wave(a)-1,1,1,Ink.cream);
                    dust.rect(u-6*Garden.cosine(a),v-6*Garden.wave(a)-2,1,1,color);
                }
            }
        }
    }
    // Twin heart shells open over the garden when the couriers meet.
    if(age<167)return;
    var phase:int=(age-167)%129;
    if(phase==33)chime("letter");
    for(i=0;i<2;i++){
        var cx:int=i==0?96:384;
        if(phase<33){
            dust.spark(cx,224-4*phase,Ink.gold,3);
            dust.rect(cx,228-4*phase,1,10,Ink.cream);
        }else if(phase<116){
            var radius:Number=2.8*(1-(1-Math.min(1,(phase-33)/48))*(1-Math.min(1,(phase-33)/48)));
            for(j=0;j<64;j++){
                a=j*6.283/64;
                var sn:Number=Garden.wave(a);
                u=cx+radius*16*sn*sn*sn;
                v=92-radius*(13*Garden.cosine(a)-5*Garden.cosine(2*a)-2*Garden.cosine(3*a)-Garden.cosine(4*a));
                if(phase>95)v+=(phase-95)*(phase-95)*.05;
                if(j%8==0)dust.spark(u,v,Ink.cream,phase<100?3:1);
                else if(phase<=95||j%2==0)dust.rect(u,v,3,3,j%3==0?Ink.gold:0xff4f7c);
            }
        }
    }
}
function curtain():void {
    clearCast();put("land",128,201,30);
    fireworks();
    var walk:int=Math.max(0,86-int(age*.43));
    var f:int=walk>0?3+int(age/9)%2:6;
    pose(briar,215-walk,226,2,1,f);
    pose(poppy,265+walk,226,2,-1,f);
    if(age<190){
        mail.visible=true;mail.x=2*(170+int(age*134/190));mail.y=2*(128-int(34*Garden.wave(age*3.14159/190)));
    }else mail.visible=false;
    if(!walk){
        if(age==200)chime("letter");
        for(var j:int=0;j<3;j++){
            var t:int=(age-200+39*j)%117;
            dust.heart(235+int(7*Garden.wave(t*.1)),141-int(t*.64),Ink.rose);
        }
    }
    paint.clear();
    if(age<520){
        paint.panel(89,21,302,33);
        paint.words(age<200?"Special delivery":dedication,240,30,Ink.cream,2,age>=200);
    }else{
        paint.cover();
        for(j=0;j<rolls.length;j++){
            var y:int=270-int((age-520)*.48)+j*28;
            if(y< -14||y>270)continue;
            var heading:Boolean=j==0||j==7||j==12||j==15;
            paint.words(rolls[j],240,y,heading?Ink.gold:Ink.cream,heading?2:1);
        }
        if(age>520+(270+rolls.length*28)/.48){
            seenEnding=true;change("thanks");overlay();
        }
    }
}
function advance(e:Event):void {
    tick++;age++;dust.clear();
    if(mode=="title"){weather();home();return;}
    if(mode=="finale"){curtain();return;}
    if(mode!="play"){overlay();return;}
    var dir:int=0;
    if(steer){
        var delta:Number=mx-(game.x-game.camera);
        if(Garden.abs(delta)>13)dir=delta>0?1:-1;
    }else dir=(keys[39]||keys[68]?1:0)-(keys[37]||keys[65]?1:0);
    game.step(dir,leap,held||keys[16],keys[40]||keys[83]||(holding&&my-pressY>45),holding||keys[32]);
    leap=false;
    for each(var cue:String in game.tones)chime(cue);
    game.tones.length=0;
    weather();landscape();dashboard();
    if(game.resting)change("letter");
    else if(game.won)change(game.level==24?"finale":"clear");
}
addEventListener(MouseEvent.MOUSE_DOWN,down);
addEventListener(MouseEvent.MOUSE_MOVE,motion);
addEventListener(MouseEvent.MOUSE_UP,up);
pointerPad.addEventListener(MouseEvent.ROLL_OUT,leave);
addEventListener(KeyboardEvent.KEY_DOWN,keyDown);
addEventListener(KeyboardEvent.KEY_UP,keyUp);
addEventListener(Event.ENTER_FRAME,advance);
change("title");home();
