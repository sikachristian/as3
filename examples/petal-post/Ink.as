package {
    import flash.display.Graphics;

    // HUD, menus and effects share a 480 by 270 logical pixel grid.
    public class Ink {
        public static const ink:uint=0x23183e,cream:uint=0xfff4d4,rose:uint=0xec4264;
        public static const gold:uint=0xffdb66,mint:uint=0x66f3ca,berry:uint=0x543562;
        public var g:Graphics;
        public function Ink(graphics:Graphics){ g=graphics; }
        public function clear():void { g.clear(); }
        public function rect(x:int,y:int,w:int,h:int,c:uint,opacity:Number=1):void {
            g.beginFill(c,opacity);g.drawRect(x,y,w,h);g.endFill();
        }
        public function spark(x:int,y:int,c:uint,r:int=2):void {
            rect(x-r,y,r*2+1,1,c);rect(x,y-r,1,r*2+1,c);
        }
        public function panel(x:int,y:int,w:int,h:int,fill:uint=0x291e47,edge:uint=0xffc465):void {
            rect(x+3,y,w-6,h+2,ink);rect(x,y+3,w,h-4,ink);
            rect(x+2,y+2,w-4,h-4,edge);rect(x+3,y+3,w-6,h-6,fill);
            rect(x+4,y+3,w-8,1,berry);
        }
        public function words(value:String,cx:int,py:int,c:uint=0xfff4d4,s:int=1,proper:Boolean=false):void {
            var text:* =value;
            if(!proper)text=text.toUpperCase();
            var px:int=cx-int((text.length*6-1)*s/2);
            g.beginFill(c);
            for(var i:int=0;i<text.length;i++){
                var rows:* =Glyphs.bits[text.charAt(i)];
                if(rows)for(var j:int=0;j<7;j++){
                    var v:int=rows[j],k:int=0;
                    while(k<5){
                        if(!(v&(16>>k))){k++;continue;}
                        var a:int=k++;
                        while(k<5 && (v&(16>>k)))k++;
                        g.drawRect(px+(i*6+a)*s,py+j*s,(k-a)*s,s);
                    }
                }
            }
            g.endFill();
        }
        public function action(x:int,y:int,w:int,h:int,label:String,active:Boolean=false):void {
            panel(x,y,w,h,active?0xc92f58:berry,active?gold:cream);
            words(label,x+int(w/2),y+int((h-7)*.5));
        }
        public function heart(x:int,y:int,c:uint):void {
            rect(x+1,y,3,1,c);rect(x+6,y,3,1,c);rect(x,y+1,10,4,c);
            for(var j:int=1;j<=4;j++)rect(x+j,y+j+4,10-2*j,1,c);
            if(c==rose)rect(x+1,y+1,2,2,cream);
        }
        public function cover():void {rect(0,0,480,270,ink,.63);}
    }
}
