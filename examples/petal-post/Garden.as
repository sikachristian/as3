package {
    import flash.geom.Point;
    // Fixed 60 Hz simulation. World coordinates are integral art pixels at
    // render time, but velocity, gravity and moving islands keep subpixels.
    public class Garden {
        public var level:int, world:int, age:int, clock:int, lives:int, coins:int;
        public var x:Number, y:Number, dx:Number, dy:Number, face:int;
        public var width:int, finish:int, camera:Number, stampX:int, stampY:int;
        public var powers:int, starTime:int, hurt:int, sprint:int, grace:int;
        public var gateKey:Boolean, needsKey:Boolean, stamped:Boolean, secret:Boolean;
        public var won:Boolean, resting:Boolean, diving:Boolean, lost:int;
        public var islands:Array, items:Array, bugs:Array, shots:Array, fx:Array;
        public var tones:Array=[], notice:String="", ttl:int=0;
        public var boss:*, ground:*;
        public var score:int=0, highest:int=0;
        public var letters:Array=[];
        private var checkpoint:*, start:*;
        private var queued:int, flap:Boolean, lastShot:int, combo:int;
        private var keyX:int;

        public static function wave(a:Number):Number { return Point.polar(1,a).y; }
        public static function cosine(a:Number):Number { return Point.polar(1,a).x; }
        public static function abs(a:Number):Number { return a<0?-a:a; }
        public function say(text:String, ticks:int=115):void {
            notice=text;
            ttl=ticks;
        }
        public function burst(u:Number,v:Number,color:uint,n:int=8):void {
            for(var i:int=0;i<n;i++) {
                var a:Number=6.283*i/n;
                var speed:Number=1+(i*13%7)*.23;
                fx.push({x:u,y:v,dx:cosine(a)*speed,dy:wave(a)*speed-1,c:color,t:18+i%7});
            }
        }
        private function land(u:int,v:int,w:int,kind:String):* {
            var obj:* ={x:u,y:v,w:w,ax:u,ay:v,k:kind,fall:0,solid:true};
            islands.push(obj);
            return obj;
        }
        private function place(k:String,u:Number,v:Number):* {
            var o:* ={k:k,x:u,y:v,gone:false};
            items.push(o);
            return o;
        }
        private function addBug(k:int,u:int,v:int,w:int):void {
            bugs.push({k:k,x:u+w*.52,y:v,ax:u+w*.52,ay:v,l:u+13,r:u+w-13,
                dx:-.56-.095*world,dead:false,shell:false,t:0});
        }
        public function begin(n:int):void {
            level=n; world=int(n/5);
            age=clock=0; coins=0; powers=0; starTime=0;
            stamped=won=resting=secret=gateKey=needsKey=false;
            islands=[]; items=[]; bugs=[]; shots=[]; fx=[]; tones=[];
            boss=null; checkpoint=null;
            var u:int=0, v:int=211;
            start=land(0,v,224,"a");
            place("box",128,v-61).gift=world%2==0?"fire":"wing";
            for(var j:int=0;j<3;j++) place("coin",170+j*19,v-23);
            u=224;
            var route:* =Routes.paths[n];
            for(var i:int=0;i<route.length;i++) {
                var k:String=route.charAt(i);
                var w:int=128;
                var gap:int=32+(i+n)%3*6;
                if(k=="u")v=Math.max(137,v-32);
                if(k=="d")v=Math.min(218,v+30);
                if(k=="a")w=96;
                if(k=="c")w=64;
                if(k=="m"||k=="v")w=96;
                if(k=="g") {w=96;gap=67;}
                if(k=="l"||k=="|"||k=="i"||k=="k"||k=="h")w=192;
                if(k=="p"||k=="x"||k=="r")w=160;
                if(k=="m"||route.charAt(i-1)=="m")gap=47;
                if(k=="v"||route.charAt(i-1)=="v")gap=32;
                if(route.charAt(i-1)=="p")v=Math.max(123,v-42);
                if(k=="@"){
                    // A level floor from the mailbox approach to the gate.
                    for(j=0;j<3;j++)land(u+j*160,v,160,"arena");
                    var hp:int=world==4?5:3;
                    boss={x:u+274,y:v,ax:u+274,ay:v,left:u+15,right:u+410,hp:hp,max:hp,
                        hit:0,t:0,dy:0,awake:false,dx:-1};
                    u+=480;
                    break;
                }
                u+=gap;
                var slab:* =land(u,v,w,k);
                var mid:int=u+w/2;
                if(k=="|") {
                    checkpoint=slab; stampX=mid; stampY=v;
                    place("heart",mid+51,v-30);
                }else if(k=="l"){
                    // A higher optional route. The pink twinkles are the clue.
                    land(u+24,v-47,64,"ledge");
                    land(u+110,v-83,64,"ledge");
                    place("letter",u+142,v-102);
                    place("coin",u+49,v-62);
                    place("coin",u+94,v-88);
                }else if(k=="k"){
                    needsKey=true;keyX=mid;
                    place("key",mid,v-44);
                    place("coin",mid-26,v-32);place("coin",mid+26,v-32);
                }else if(k=="r"){
                    place("spike",mid,v);place("coin",mid,v-56);
                }else if(k=="p"){
                    place("spring",mid+34,v);
                    for(j=0;j<4;j++)place("coin",mid+52+j*18,v-63-10*j);
                }else if(k=="x"||k=="w"||k=="f"||k=="*"){
                    if(k=="x"){
                        place("brick",mid-24,v-58);place("brick",mid+24,v-58);
                    }
                    place("box",mid,v-58).gift=k=="w"?"wing":k=="f"?"fire":k=="*"?"star":"bud";
                }else {
                    var enemies:* ="ebsth";
                    var enemy:int=enemies.indexOf(k);
                    if(enemy>=0)addBug(enemy,u,v,w);
                    for(j=-1;j<=1;j++) {
                        var token:* =place("coin",mid+20*j,v-(enemy>=0?54:26)+abs(j)*8);
                        token.slab=slab;token.ox=token.x-u;token.oy=token.y-v;
                    }
                }
                u+=w;
            }
            if(!boss)u+=32;
            land(u,v,192,"goal");
            finish=u+104;width=u+192;camera=0;
            respawn();
            var tips:Array=["Hit the gold box from below","Leap on soft enemies",
                "Springs launch you higher","Follow the pink sparkles","Jump on the guardian",
                "Wings / click again in air to flap","Ice keeps you sliding",
                "Leap for the gold key","Collect 25 coins for a heart","Dodge the red seeds"];
            say(level<tips.length?tips[level]:Routes.worlds[world],135);
        }
        private function respawn():void {
            var home:* =stamped?checkpoint:start;
            x=stamped?stampX:45;y=home.ay;
            camera=Math.min(width-480,Math.max(0,x-142));
            ground=home;face=1;dx=dy=0;grace=6;
            queued=sprint=lost=combo=lastShot=0;flap=true;diving=false;
            lives=3;hurt=60;shots=[];fx=[];
            for each(var a:* in islands){
                a.x=a.ax;a.y=a.ay;a.solid=true;a.fall=0;
            }
            if(boss && boss.hp>0){
                boss.x=boss.ax;boss.y=boss.ay;boss.dy=0;boss.t=0;
                boss.hit=0;boss.awake=false;
            }
        }
        public function retry():void {
            respawn();say(stamped?"Back at the mailbox":"One more hop!");
        }
        private function damage(from:Number):void {
            if(hurt>0||starTime>0||lost>0)return;
            lives--;hurt=108;
            dx=x<from?-2:2;dy=-3.2;
            powers=0;sprint=0;diving=false;ground=null;
            burst(x,y-16,0xff6a8c);
            tones.push("ouch");
            if(lives<=0)lost=44;
        }
        private function reward(k:String):void {
            if(k=="coin"){
                coins++;score+=10;tones.push("coin");
                if(coins%25==0){
                    if(lives<4){lives++;say("Extra heart!");}
                    else{starTime=350;say("Starlight!");}
                }
            }else if(k=="heart"){
                lives=Math.min(4,lives+1);tones.push("bloom");
            }else if(k=="key"){
                gateKey=true;tones.push("stamp");say("Gate key found");
            }else if(k=="letter"){
                secret=true;resting=true;
                if(!letters[level])score+=500;
                letters[level]=true;tones.push("letter");
            }else if(k=="star"){
                starTime=420;say("Starlight / invincible");tones.push("bloom");
            }else {
                powers=k=="fire"?1:k=="wing"?2:3;
                if(powers==3)lives=4;
                say(powers==1?"Ember / auto fire":powers==2?"Wings / jump again in air":"Rose / full hearts + magnet");
                tones.push("bloom");
            }
        }
        private function fire(u:Number,v:Number,speed:Number,vy:Number,good:Boolean):void {
            shots.push({x:u,y:v,dx:speed,dy:vy,t:164,good:good});
        }
        private function defeat(b:*):void {
            if(b.dead)return;
            b.dead=true;score+=100*(1+Math.min(combo,5));
            burst(b.x,b.y-10,0xffca4a);
            tones.push("pop");
        }
        private function hitBoss():void {
            if(boss.hit>0 || boss.hp<=0)return;
            boss.hp--;boss.hit=62;
            burst(boss.x,boss.y-32,0xffdb63,16);tones.push("pop");score+=250;
            if(boss.hp<=0) {
                shots=[];score+=500;
                say("Gate open!");tones.push("stamp");
            }
        }
        private function sentry():void {
            if(!boss||boss.hp<=0)return;
            if(x>boss.left-22)boss.awake=true;
            if(!boss.awake)return;
            boss.t++;
            if(boss.hit>0)boss.hit--;
            var phase:int=boss.t%(world==4?114:142);
            var speed:Number=.66+world*.16;
            if(phase==1 || phase==83)boss.dx=x<boss.x?-1:1;
            if(phase==66 && (world==0||world==3||world==4))boss.dy=-4.4-world*.34;
            if(phase==46 || (world==2&&phase==71) || (world==4&&phase==94)){
                fire(boss.x,boss.y-13,(x<boss.x?-1:1)*(1.6+.19*world),0,false);
                if(world==3)fire(boss.x,boss.y-62,(x<boss.x?-1:1)*1.5,0,false);
            }
            if(world==1)boss.y=boss.ay-9+9*cosine(boss.t*.04);
            else{
                boss.dy+=.23;boss.y+=boss.dy;
                if(boss.y>=boss.ay){boss.y=boss.ay;boss.dy=0;}
            }
            if(phase<23||phase>54)boss.x+=boss.dx*(phase>95?speed*1.8:speed);
            if(boss.x<boss.left+60||boss.x>boss.right)boss.dx*=-1;
            boss.x=Math.max(boss.left+60,Math.min(boss.right,boss.x));
            if(abs(x-boss.x)<28 && y>boss.y-46 && y<boss.y+27){
                if((dy>0 && y-dy<boss.y-31)||starTime>0){
                    hitBoss();dy=-6.9;flap=true;ground=null;
                }else if(!boss.hit)damage(boss.x);
            }
        }
        private function patrol():void {
            for each(var b:* in bugs) {
                if(b.dead)continue;
                b.t++;
                if(b.k==1){
                    b.y=b.ay-42+wave(b.t*.065)*19;
                    b.x=b.ax+wave(b.t*.025)*44;
                }else if(b.k==4) {
                    if(b.t%132==75 && abs(x-b.x)<282)
                        fire(b.x,b.y-13,x<b.x?-1.6:1.6,0,false);
                }else if(b.shell){
                    if(b.dx!=0){
                        b.x+=b.dx;
                        // Kicked shells skim across gaps to clear the next island.
                        if(b.t>98||b.x<0||b.x>width)b.dead=true;
                        for each(var other:* in bugs)
                            if(other!==b && !other.dead && abs(b.x-other.x)<21 && abs(b.y-other.y)<24)defeat(other);
                        if(boss&&boss.hp>0&&abs(b.x-boss.x)<27&&abs(b.y-boss.y)<38){
                            hitBoss();b.dead=true;
                        }
                        if(b.dead)continue;
                    }
                }else{
                    b.x+=b.dx;
                    if(b.x<b.l||b.x>b.r)b.dx=-b.dx;
                }
                var top:Number=b.y-(b.shell?16:22);
                if(abs(x-b.x)>17||y<top||y>b.y+26)continue;
                if(starTime>0){defeat(b);continue;}
                if(b.k==2&&b.shell&&b.dx==0){
                    b.dx=(x<=b.x?1:-1)*5;
                    b.t=0;tones.push("pop");continue;
                }
                if(b.shell&&b.t<10)continue;
                if(b.k!=3 && dy>0 && y-dy<=top+9){
                    dy=-4.9;flap=true;combo++;ground=null;diving=false;
                    if(b.k==2 && !b.shell){
                        b.shell=true;b.dx=0;b.t=0;score+=50;tones.push("pop");
                    }else defeat(b);
                }else damage(b.x);
            }
            sentry();
            for(var i:int=shots.length-1;i>=0;i--){
                var s:* =shots[i];s.x+=s.dx;s.y+=s.dy;s.t--;
                if(s.good){
                    for each(b in bugs)if(!b.dead&&abs(s.x-b.x)<15&&abs(s.y-b.y+13)<17){
                        defeat(b);s.t=0;break;
                    }
                    if(boss&&boss.hp>0&&abs(s.x-boss.x)<27&&abs(s.y-boss.y+26)<25){
                        hitBoss();
                        if(shots.length==0)return;
                        s.t=0;
                    }
                }else if(abs(s.x-x)<12 && abs(s.y-y+14)<18){
                    damage(s.x);s.t=0;
                }
                if(s.t<=0||abs(s.x-x)>560)shots.splice(i,1);
            }
        }
        private function platforms():void {
            for each(var a:* in islands) {
                var oldX:Number=a.x,oldY:Number=a.y;
                if(a.k=="m")a.x=a.ax+wave(age*.032)*19;
                if(a.k=="v")a.y=a.ay+wave(age*.035)*25;
                if(a.k=="c"&&a.fall>0){
                    a.fall++;
                    if(a.fall>55){a.y+=3;a.solid=false;}
                    if(a.fall>158){a.y=a.ay;a.fall=0;a.solid=true;}
                }
                if(ground===a){
                    x+=a.x-oldX;y+=a.y-oldY;
                    if(!a.solid)ground=null;
                }
            }
        }
        private function contacts(prev:Number):void {
            var floor:* =null;
            for each(var a:* in islands) {
                if(!a.solid || x<a.x-6 || x>a.x+a.w+6)continue;
                if(dy>=0 && prev<=a.y+1.6 && y>=a.y && (!floor||a.y<floor.y))floor=a;
            }
            if(floor){
                ground=floor;y=floor.y;dy=0;grace=6;flap=true;combo=0;
                if(floor.k=="c"&&floor.fall==0)floor.fall=1;
                if(diving){burst(x,y-2,0xffefb8);diving=false;}
            }else ground=null;
            for each(var o:* in items){
                if(o.gone)continue;
                if(o.slab){o.x=o.slab.x+o.ox;o.y=o.slab.y+o.oy;}
                var dist:Number=abs(x-o.x);
                if(dist>64)continue;
                if(o.k=="box"||o.k=="brick"||o.k=="used"){
                    if(dist>18)continue;
                    if(dy<0 && prev-27>=o.y+10 && y-27<=o.y+12){
                        y=o.y+39;dy=1;
                        if(o.k=="box"){o.k="used";reward(o.gift);burst(o.x,o.y,0xffcc36);}
                        else if(o.k=="brick"){o.gone=true;reward("coin");burst(o.x,o.y,0xff9270);}
                    }else if(dy>=0 && prev<=o.y-10 && y>=o.y-12) {
                        if(diving && o.k=="brick"){o.gone=true;burst(o.x,o.y,0xffbd6f);reward("coin");}
                        else {y=o.y-12;dy=0;ground=o;grace=6;flap=true;diving=false;}
                    }
                }else if(o.k=="spike"){
                    if(dist<15&&y>o.y-13&&y<o.y+14)damage(o.x);
                }else if(o.k=="spring"){
                    if(dist<15&&dy>=0&&y>=o.y-13&&y<o.y+14){
                        dy=-7.85;ground=null;diving=false;flap=true;grace=0;
                        burst(o.x,o.y-16,0x7effc6);tones.push("spring");
                    }
                }else{
                    if(o.k=="coin"&&powers==3&&abs(y-14-o.y)<62){
                        o.x+=(x-o.x)*.26;o.y+=(y-14-o.y)*.26;
                        o.slab=null;dist=abs(x-o.x);
                    }
                    // The small key should catch the arc of both a high and a low jump.
                    var reach:int=o.k=="key"?24:16;
                    if(dist<reach && abs(y-14-o.y)<23){
                        o.gone=true;reward(o.k);burst(o.x,o.y,0xffec87);
                    }
                }
            }
        }
        public function step(dir:int,leap:Boolean,run:Boolean,down:Boolean=false,glide:Boolean=false):void {
            if(won||resting)return;
            clock++;
            if(lost>0){if(--lost==0)retry();return;}
            age++;
            if(hurt>0)hurt--;
            if(starTime>0)starTime--;
            if(sprint>0)sprint--;
            if(ttl>0)ttl--;
            if(grace>0)grace--;
            if(queued>0)queued--;
            if(lastShot>0)lastShot--;
            if(leap)queued=8;
            platforms();
            if(dir!=0)face=dir;
            var speed:Number=(run||sprint>0)?3.28:2.05;
            var accel:Number=ground&&ground.k=="i" ? .105 : ground ? .46 : .28;
            dx+=Math.max(-accel,Math.min(accel,dir*speed-dx));
            if(queued>0 && (ground||grace>0||(powers==2 && flap && leap))){
                if(!ground&&grace<=0)flap=false;
                dy=-6.24;ground=null;queued=grace=0;diving=false;
                tones.push("jump");burst(x,y,0xfff4be,5);
            }
            if(!ground&&down&&dy>-.5){dy=7;diving=true;}
            if(powers==1 && lastShot==0 && (dir!=0||boss&&boss.awake)){
                fire(x+face*11,y-15,face*4.85,0,true);
                lastShot=33;
            }
            var prev:Number=y;
            x=Math.max(10,Math.min(width-12,x+dx));
            if(boss && boss.hp>0)x=Math.min(boss.right+20,x);
            dy=Math.min(powers==2&&glide&&!diving?1.4:8,dy+.24);y+=dy;
            contacts(prev);
            if(!stamped && x>=stampX-17 && y<=stampY+3){
                stamped=true;lives=Math.max(lives,3);tones.push("stamp");
                say("Checkpoint / "+Routes.stamps[level]);
                burst(stampX,stampY-33,0xa1ffbf);
            }
            if(y>289){lost=35;tones.push("ouch");}
            else if(!resting)patrol();
            if(x>finish-60 && needsKey&&!gateKey){
                say("Find the gold key / "+int((x-keyX)/10)+" m left",15);
            }
            if(x>=finish-8 && y<265 && !lost && (!needsKey||gateKey) && (!boss||boss.hp<=0)){
                won=true;score+=500;highest=Math.max(highest,Math.min(24,level+1));tones.push("goal");
            }
            camera=Math.max(0,Math.min(width-480,Math.max(x-228,Math.min(x-150,camera))));
            for(var i:int=fx.length-1;i>=0;i--){
                var s:* =fx[i];
                s.x+=s.dx;s.y+=s.dy;s.dy+=.12;
                if(--s.t<=0)fx.splice(i,1);
            }
        }
    }
}
