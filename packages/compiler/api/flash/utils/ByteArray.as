package flash.utils {
    public final dynamic class ByteArray {
        public var endian:String;
        public var length:uint;
        public var position:uint;
        public function get bytesAvailable():uint {throw "native";}
        public function clear():void {throw "native";}
        public function readBytes(bytes:ByteArray, offset:uint=0, length:uint=0):void {throw "native";}
        public function writeBytes(bytes:ByteArray, offset:uint=0, length:uint=0):void {throw "native";}
        public function writeUTF(value:String):void {throw "native";}
        public function writeUTFBytes(value:String):void {throw "native";}
        public function readUTF():String {throw "native";}
        public function readUTFBytes(length:uint):String {throw "native";}
        public function toString():String {throw "native";}
        public function readBoolean():Boolean {throw "native";}
        public function writeBoolean(value:Boolean):void {throw "native";}
        public function readByte():int {throw "native";}
        public function writeByte(value:int):void {throw "native";}
        public function readUnsignedByte():uint {throw "native";}
        public function readShort():int {throw "native";}
        public function writeShort(value:int):void {throw "native";}
        public function readUnsignedShort():uint {throw "native";}
        public function readInt():int {throw "native";}
        public function writeInt(value:int):void {throw "native";}
        public function readUnsignedInt():uint {throw "native";}
        public function writeUnsignedInt(value:uint):void {throw "native";}
        public function readFloat():Number {throw "native";}
        public function writeFloat(value:Number):void {throw "native";}
        public function readDouble():Number {throw "native";}
        public function writeDouble(value:Number):void {throw "native";}
    }
}
